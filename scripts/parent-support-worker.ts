import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runParentWorkerService } from "../src/lib/parent/worker-service";
import { createParentServiceDatabase, validateParentServiceDatabaseTarget } from "../src/lib/parent/service-database";
import { createUtilityProtectedPreparationClient } from "../src/lib/parent/utility-preparation-worker-client";
import { createSnapProtectedSubmissionClient } from "../src/lib/parent/snap-sender-worker-client";

export async function runParentSupportWorker(env: Record<string, string | undefined> = process.env, watch = process.argv.includes("--watch")) {
  const target = validateParentServiceDatabaseTarget(env, "worker");
  const { projectUrl: supabaseOrigin, brokerOrigin } = target;
  const brokerSecret = env.CASELINK_PARENT_STORAGE_BROKER_SECRET;
  if (!brokerSecret || brokerSecret.length < 32)
    throw new Error(
      "A scoped worker database, isolated parent origin and storage broker are required.",
    );
  // Live expansion is explicit. One-shot maintenance keeps its one-pass guarantee.
  const concurrency = env.CASELINK_PARENT_WORKER_CONCURRENCY ?? "1";
  if (!/^[1-4]$/.test(concurrency)) throw new Error("Worker concurrency must be 1 through 4.");
  const services = Array.from({ length: watch ? Number(concurrency) : 1 }, () => createParentServiceDatabase(target));
  const stop = () => { for (const service of services) service.close(); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  try {
    await Promise.all(services.map(service => service.connect()));
    await Promise.race([runParentWorkerService({
      database: services[0].database,
      additionalDatabases: services.slice(1).map(service => service.database),
      apiKey: env.OPENAI_API_KEY,
      foodDescriptionProjectId: env.CASELINK_PARENT_FOOD_DESCRIPTION_OPENAI_PROJECT_ID,
      brokerOrigin,
      brokerSecret,
      supabaseOrigin,
      watch,
      signal: AbortSignal.any(services.map(service => service.signal)),
      protectedSnapSubmission: env.CASELINK_PARENT_SNAP_SENDER_ORIGIN || env.CASELINK_PARENT_SNAP_SENDER_SECRET
        ? createSnapProtectedSubmissionClient({ origin: env.CASELINK_PARENT_SNAP_SENDER_ORIGIN ?? "", secret: env.CASELINK_PARENT_SNAP_SENDER_SECRET ?? "" }) : undefined,
      protectedUtilityPreparation: env.CASELINK_PARENT_UTILITY_PREPARATION_ORIGIN || env.CASELINK_PARENT_UTILITY_PREPARATION_SECRET
        ? createUtilityProtectedPreparationClient({ origin: env.CASELINK_PARENT_UTILITY_PREPARATION_ORIGIN ?? "", secret: env.CASELINK_PARENT_UTILITY_PREPARATION_SECRET ?? "" }) : undefined,
      notifications:
        env.CASELINK_PARENT_NOTIFICATIONS_APPROVED === "1" &&
        env.RESEND_API_KEY &&
        env.CASELINK_PARENT_EMAIL_FROM &&
        env.NEXT_PUBLIC_SITE_URL
          ? {
              apiKey: env.RESEND_API_KEY,
              from: env.CASELINK_PARENT_EMAIL_FROM,
              siteOrigin: env.NEXT_PUBLIC_SITE_URL,
              approved: true,
            }
          : undefined,
    }), ...services.map(service => service.stopped)]);
    process.stdout.write(
      "The private support and assistant worker stopped. Only recorded receipts establish external delivery.\n",
    );
  } finally {
    process.removeListener("SIGINT", stop); process.removeListener("SIGTERM", stop);
    stop();
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void runParentSupportWorker().catch(() => {
  process.stderr.write(
    "The isolated parent worker could not run. Inspect its protected configuration and current authority.\n",
  );
  process.exitCode = 1;
});
