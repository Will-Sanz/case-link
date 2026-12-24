// A bounded, paid acceptance test. Uses migrated in-memory PostgreSQL and an
// isolated test identity. No hosted database, provider transport or fallback.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { foodAccessPlanSchema } from "../src/lib/parent/food-access";
import { PARENT_MODEL } from "../src/lib/parent/constants";
import { fixtureIntake, fixtureMandate } from "../src/lib/parent/test-fixtures";
import { runOneParentJob, type WorkerDatabase } from "../src/lib/parent/worker-runtime";
import { createParentSqlFixture } from "./parent-sql-fixture";
import { parentLiveSmokeConfig } from "./run-parent-live-smoke";

async function main() {
  const apiKey = parentLiveSmokeConfig(process.env);
  const { admin } = await createParentSqlFixture(process.env.CASELINK_PARENT_SQL_FIXTURE_MODULE ?? "");
  const owner = randomUUID(), session = randomUUID();
  const asRole = (role: "authenticated" | "parent_worker"): WorkerDatabase["query"] =>
    async (text, values) => {
      await admin.query("set role " + role);
      try {
        const identity = role === "authenticated" ? { sub: owner, session_id: session, amr: [{ method: "otp" }] } : {};
        await admin.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ role, ...identity })]);
        return await admin.query(text, values);
      } finally {
        await admin.query("reset role");
      }
    };
  const family = asRole("authenticated");
  let responses = 0, directoryReads = 0;
  const fetcher: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const isModel = url.href === "https://api.openai.com/v1/responses";
    if (isModel) {
      assert.ok(++responses <= 2);
      const body = JSON.parse(String(init?.body));
      assert.equal(body.store, false);
      assert.equal(body.model, PARENT_MODEL);
    } else {
      assert.equal(url.origin, "https://services.arcgis.com");
      assert.equal(new Headers(init?.headers).has("authorization"), false);
      assert.ok(++directoryReads <= 3);
    }
    const response = await fetch(input, { ...init, redirect: "error" });
    assert.equal(response.status, 200);
    if (isModel) {
      const result = await response.clone().json();
      assert.equal(result.status, "completed");
      assert.ok(result.usage.input_tokens > 0 && result.usage.output_tokens > 0);
    }
    return response;
  };
  const options = {
    database: { query: asRole("parent_worker") }, apiKey, fetcher,
    brokerOrigin: "http://127.0.0.1:3310", brokerSecret: randomUUID(), supabaseOrigin: "http://127.0.0.1:55321",
  };
  try {
    await admin.query(`update parent_private.processing_controls set enabled=true,
      approval_reference='isolated acceptance test',approved_until=now()+interval '30 minutes',
      model_budget_started_at=now()-interval '1 hour',model_call_limit=2`);
    await admin.query("insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())", [owner, owner+"@example.invalid"]);
    await admin.query("insert into auth.sessions(id,user_id,not_after) values($1,$2,now()+interval '30 minutes')", [session, owner]);
    await family("select public.parent_ensure_account()");
    for (const need of ["food_now", "snap_renewal", "wic_new"] as const) {
      const food = need === "food_now";
      const recipientIds = food ? ["philly-food", "share-community-fridge-19129"] : [need === "wic_new" ? "wic-pa" : "snap-pa"];
      const intake = fixtureIntake({ needs: [need], zip: food ? "19129" : "19139", householdSize: null, utilityProviders: [] });
      const mandate = fixtureMandate({ mode: "prepare_only", recipientIds, allowedActions: ["research","prepare"],
        allowedData: ["household"], expiresAt: new Date(Date.now()+86400000).toISOString() });
      const { id } = (await family("select public.parent_start_request($1,$2,$3) id",
        [JSON.stringify(intake), JSON.stringify(mandate), randomUUID()])).rows[0];
      assert.equal((await runOneParentJob(options)).state, "saved");
      const record = (await family("select plan from public.parent_requests where id=$1", [id])).rows[0];
      const plan = record.plan as {model: unknown; routes: {need: string; state: string; foodAccess?: unknown}[]};
      const route = plan.routes[0];
      assert.equal(route.need, need);
      assert.equal(route.state, "prepared");
      if (food) {
        const report = foodAccessPlanSchema.parse(route.foodAccess);
        assert.equal(report.requestId, id);
        assert.equal(report.cityObservation?.state, "listed_unconfirmed");
        assert.equal(report.site.stock, "unknown");
        assert.equal(report.site.reservation, "none");
      } else assert.equal(plan.model, PARENT_MODEL);
      await family("select public.parent_control_request($1,'cancel')", [id]);
      assert.equal((await runOneParentJob(options)).state, "idle");
    }
    assert.equal(responses, 2);
    assert.ok(directoryReads > 0);
    assert.equal((await admin.query("select count(*)::int n from public.parent_operations")).rows[0].n, 0);
    console.log(JSON.stringify({ prepared: 3, cancelled: 3, responses, directoryReads, dispatches: 0 }));
  } finally {
    await admin.end();
  }
}
main().catch(error => {
  console.error("Live queue acceptance failed", error.code ?? error.name, error.stack?.split("\n").find((line:string) => line.includes("test-parent-live-queue")));
  process.exitCode = 1;
});
