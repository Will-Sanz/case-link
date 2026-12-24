import assert from "node:assert/strict";
import { parentAppBind } from "./parent-app-bind.mjs";

// Local build only. Never send load to a hosted site or a scheduling service.
// Warm one real City listing, then verify provenance on every concurrent hit.
const { origin } = parentAppBind();
const workers = 32;
const total = 3000;
const routes = [
  ["/", "What do you"],
  ["/get-support?need=food-today", "Food today"],
  ["/get-support?need=groceries", "SNAP"],
  ["/get-support?need=utilities", "Utility bills"],
  ["/get-support?need=jobs", "CareerLink"],
  ["/api/parent/food-sites?zip=19139", null],
];
const times = routes.map(() => []);
const failures = routes.map(() => 0);
let checkedAt;
async function visit(index) {
  const [path, expected] = routes[index];
  const start = performance.now();
  const response = await fetch(origin + path, { redirect: "error", signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, path);
  if (expected) {
    assert.match(response.headers.get("content-type") ?? "", /^text\/html/);
    assert.ok((await response.text()).includes(expected), path);
  } else {
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    const directory = await response.json();
    assert.equal(directory.ok, true);
    assert.equal(directory.availability, "city_listed_unconfirmed");
    assert.ok(directory.sites.length > 0 && directory.sites.every(site => site.zip === "19139"));
    const age = Date.now() - Date.parse(directory.checkedAt);
    assert.ok(age >= 0 && age < 305000, "Directory timestamp out of range");
    checkedAt ??= directory.checkedAt;
    assert.equal(directory.checkedAt, checkedAt, "City directory refreshed inside the short load window");
  }
  return performance.now() - start;
}

for (const i of routes.keys()) await visit(i);
const started = performance.now();
let next = 0;
await Promise.all(Array.from({ length: workers }, async () => {
  while (next < total) {
    const index = next++ % routes.length;
    try { times[index].push(await visit(index)); }
    catch { failures[index]++; }
  }
}));
const seconds = (performance.now() - started) / 1000;
const results = times.map((list, i) => {
  list.sort((a,b) => a-b);
  const percentile = fraction => list.length ? Math.round(list[Math.ceil(list.length * fraction) - 1]) : null;
  return { path: routes[i][0], passed: list.length, failures: failures[i], p50ms: percentile(.50), p95ms: percentile(.95), p99ms: percentile(.99) };
});
console.log(JSON.stringify({ total, workers, seconds, requestsPerSecond: Math.round(total / seconds), results }));
assert.equal(times.flat().length, total, "Public route checks failed");
