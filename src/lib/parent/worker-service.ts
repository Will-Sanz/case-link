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
    signal?: AbortSignal;
    notifications?: Omit<
      Parameters<typeof runOneParentNotification>[0],
      "database"
    >;
  },
): Promise<void> {
  const { database, apiKey, signal } = options;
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
  try {
    do {
      if (signal?.aborted || healthFailed) break;
      const plan = await runOneParentJob({ ...options, continuationOnly: !planningReady });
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
      // One serial turn per queue. Cap busy polling at four passes per second.
      const states = [plan.state, assistant?.state, description, notification];
      const busy = states.includes("saved") || states.includes("sent");
      const backoff = plan.usageComplete === false || states.includes("failed") || states.includes("delivery_unknown");
      try {
        await delay(busy && !backoff ? 250 : 5000, undefined, { signal });
      } catch (error) {
        if (!signal?.aborted) throw error;
      }
    } while (!signal?.aborted);
    if (healthFailed)
      throw new Error("The private worker health connection was lost.");
  } finally {
    if (timer) clearInterval(timer);
    await heartbeat;
    await database.query("select parent_private.parent_record_food_description_health(false,$1,$2)", [FOOD_DESCRIPTION_FINGERPRINT, options.foodDescriptionProjectId ?? null]).catch(() => {});
    await database
      .query("select parent_private.parent_record_worker_health(false,false,false)")
      .catch(() => {});
  }
}
