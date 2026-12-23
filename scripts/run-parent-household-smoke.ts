import { basename } from "node:path";
import { chromium } from "@playwright/test";
import { parentLiveSmokeConfig } from "./run-parent-live-smoke";
import { verifyHouseholdRehearsal } from "./parent-household-rehearsal";

// The opt-in test costs at most one model request. The page itself stays offline.
export function householdExchange(args: string[], env: Record<string, string | undefined>, send = fetch) {
  if (!args.length) return undefined;
  if (args.length !== 1 || args[0] !== "--live-model") throw new Error("Unexpected rehearsal arguments.");
  const apiKey = parentLiveSmokeConfig(env);
  let used = false;
  return async (body: object) => {
    if (used) throw new Error("Rehearsal request already used.");
    used = true;
    const response = await send("https://api.openai.com/v1/responses", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error("Rehearsal model unavailable.");
    return response.json();
  };
}

async function main() {
  const exchange = householdExchange(process.argv.slice(2), process.env);
  const browser = await chromium.launch({ headless: true, env: {
    HOME: process.env.HOME, PATH: process.env.PATH, TMPDIR: process.env.TMPDIR,
  } });
  try { await verifyHouseholdRehearsal(browser, exchange); }
  finally { await browser.close(); }
}

if (basename(process.argv[1] ?? "") === "run-parent-household-smoke.ts") {
  main().catch(() => { console.error("Household rehearsal did not pass."); process.exitCode = 1; });
}
