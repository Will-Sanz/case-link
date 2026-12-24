import { setTimeout as delay } from "node:timers/promises";
import { runOneParentAssistantTurn } from "./assistant";
import { FOOD_DESCRIPTION_FINGERPRINT, foodDescriptionCatalogReady, foodDescriptionProjectIdSchema, runOneFoodDescriptionTurn } from "./food-description-runtime";
import { runOneParentNotification } from "./notification-runtime";
import { runOneParentJob, type WorkerRuntimeOptions } from "./worker-runtime";

/** The browser never drives this loop. Database leases and budgets bound each authorized turn. */
export async function runParentWorkerService(
  options: WorkerRuntimeOptions & {
    foodDescriptionProjectId?: string;
    watch?: boolean;
    additionalDatabases?: WorkerRuntimeOptions["database"][];
    signal?: AbortSignal;
    notifications?: Omit<
      Parameters<typeof runOneParentNotification>[0],
      "database"
    >;
  },
): Promise<void> {
  const { database, apiKey, signal } = options;
  const connections = [database, ...(options.additionalDatabases ?? [])];
  if (connections.length > 4 || new Set(connections).size !== connections.length)
    throw new Error("Each worker requires a separate scoped connection, up to four.");
  let planningReady = false,
    healthFailed = false;
  let heartbeat: Promise<void> | null = null;
  const reportHealth = async () => {
    planningReady = false;
    if (apiKey) {
      try {
        const response = await (options.fetcher ?? fetch)(
          new URL("/health", options.brokerOrigin),
          {
            headers: { authorization: `Bearer ${options.brokerSecret}` },
            redirect: "error",
            signal: AbortSignal.timeout(3000),
          },
        );
        planningReady = response.ok && (await response.json()).ready === true;
      } catch {
        planningReady = false;
      }
    }
    await database.query(
      "select parent_private.parent_record_worker_health($1,$2,$3)",
      [planningReady, Boolean(apiKey), true],
    );
    await database.query("select parent_private.parent_record_food_description_health($1,$2,$3)", [Boolean(apiKey) && foodDescriptionProjectIdSchema.safeParse(options.foodDescriptionProjectId).success && foodDescriptionCatalogReady(options.now?.() ?? new Date()), FOOD_DESCRIPTION_FINGERPRINT, options.foodDescriptionProjectId ?? null]);
  };
  await reportHealth();
  const timer = options.watch
    ? setInterval(() => {
        if (heartbeat) return;
        heartbeat = reportHealth()
          .catch(() => {
            healthFailed = true;
          })
          .finally(() => {
            heartbeat = null;
          });
      }, 20000)
    : null;
  // A single heartbeat owns readiness for this process. Each connection claims
  // one turn at a time under PostgreSQL leases and the shared model budget.
  async function consume(database: WorkerRuntimeOptions["database"]) {
    do {
      if (signal?.aborted || healthFailed) break;
      const plan = await runOneParentJob({ ...options, database, continuationOnly: !planningReady });
      if (signal?.aborted || healthFailed) break;
      const model = { database, apiKey, fetcher: options.fetcher, now: options.now };
      const assistant = apiKey ? await runOneParentAssistantTurn(model) : undefined;
      if (signal?.aborted || healthFailed) break;
      const description = apiKey
        ? await runOneFoodDescriptionTurn({ ...model, projectId: options.foodDescriptionProjectId })
        : undefined;
      if (signal?.aborted || healthFailed) break;
      const notification = options.notifications
        ? await runOneParentNotification({ ...options.notifications, database })
        : undefined;
      if (!options.watch || signal?.aborted || healthFailed) break;
      // Bound busy polling per connection and back off on uncertain outcomes.
      const states = [plan.state, assistant?.state, description, notification];
      const busy = states.includes("saved") || states.includes("sent");
      const backoff = plan.usageComplete === false || states.includes("failed") || states.includes("delivery_unknown");
      try {
        await delay(busy && !backoff ? 250 : 5000, undefined, { signal });
      } catch (error) {
        if (!signal?.aborted) throw error;
      }
    } while (!signal?.aborted);
  }
  try {
    await Promise.all(connections.map(consume));
    if (healthFailed)
      throw new Error("The private worker health connection was lost.");
  } finally {
    healthFailed = true;
    if (timer) clearInterval(timer);
    await heartbeat;
    await database.query("select parent_private.parent_record_food_description_health(false,$1,$2)", [FOOD_DESCRIPTION_FINGERPRINT, options.foodDescriptionProjectId ?? null]).catch(() => {});
    await database
      .query("select parent_private.parent_record_worker_health(false,false,false)")
      .catch(() => {});
  }
}
