// Read-only release check. Run against the actual clock without any credentials.
// It does not change the catalog, renew a private approval or interact with a slot.
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { findShareFoodAccessObservation } from "../src/lib/parent/food-sites-core";
import { readBoundedBody } from "../src/lib/parent/http";
import { PECO_APPLICATION_SOURCE } from "../src/lib/parent/peco-application-fields";
import { PGW_APPLICATION_SOURCE } from "../src/lib/parent/pgw-application-fields";
import { getProgram, programRoutingIssue, publicInformationReview } from "../src/lib/parent/programs";
import { WATER_APPLICATION_REFERENCE } from "../src/lib/parent/water-application-fields";
import { WIC_APPLICATION_SOURCE } from "../src/lib/parent/wic-application-fields";
import english from "../data/verified-forms/snap-pa600fs-2019.json";
import spanish from "../data/verified-forms/snap-pa600fs-es-2019.json";

async function publicFile(url: string, type: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== type)
    throw new Error("Unexpected public source response");
  return Buffer.from(await readBoundedBody(response, 650000));
}

async function main() {
  const now = new Date();
  const sources = { snapEn: english, snapEs: spanish, wic: WIC_APPLICATION_SOURCE,
    electricity: PECO_APPLICATION_SOURCE, gas: PGW_APPLICATION_SOURCE, water: WATER_APPLICATION_REFERENCE };
  const expiredPrivateForms = Object.entries(sources).filter(([, source]) =>
    !(now.getTime() >= Date.parse(source.sourceCheckedAt) && now.getTime() < Date.parse(source.verifiedUntil))
  ).map(([name]) => name);
  const failedPublicChecks = publicInformationReview.programs.filter(id => {
    const program = getProgram(id);
    return !program || !!programRoutingIssue(program, "19139", now);
  });
  const city = await findShareFoodAccessObservation();
  if (city.state !== "listed_unconfirmed") failedPublicChecks.push("fridge-directory-match");
  const checks: Record<string, () => Promise<boolean>> = {};
  for (const [name, source] of [["snap-pa600fs-2019", english], ["snap-pa600fs-es-2019", spanish]] as const) {
    checks[name] = async () => {
      const current = await publicFile(source.sourceUrl, "application/pdf");
      return current.length === source.byteLength && createHash("sha256").update(current).digest("hex") === source.sha256
        && current.equals(await readFile("data/verified-forms/" + name + ".pdf"));
    };
  }
  const centers = { "wcl-1": "West", "ncl-1": "North", nwcl: "Northwest", sscl: "Suburban Station" };
  for (const [slug, location] of Object.entries(centers)) {
    checks["calendar-" + slug] = async () => {
      const html = await publicFile("https://calendly.com/" + slug + "/", "text/html");
      return html.toString("utf8").includes("PA CareerLink® " + location + '"');
    };
  }
  await Promise.all(Object.entries(checks).map(async ([name, check]) => {
    if (!await check().catch(() => false)) failedPublicChecks.push(name);
  }));
  console.log(JSON.stringify({ checkedAt: now.toISOString(), cityRecord: city.recordId, cityStatus: city.state,
    failedPublicChecks: failedPublicChecks.sort(), expiredPrivateForms, delegatedDeliveryChecked: false }));
  if (failedPublicChecks.length || (process.argv.includes("--require-private-forms") && expiredPrivateForms.length))
    process.exitCode = 1;
}
void main();
