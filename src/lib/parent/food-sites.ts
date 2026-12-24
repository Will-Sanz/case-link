import "server-only";

import { FOOD_DIRECTORY_CACHE_SECONDS, findFoodSites, type FoodSiteResult } from "./food-sites-core";
export { FOOD_SOURCE_URL, findFoodSites, findShareFoodAccessObservation } from "./food-sites-core";

// Only the signed-out directory uses this cache. A worker checking a specific
// site for a family always makes a fresh request. 191xx bounds this to 100 keys.
const directory = new Map<string, { expires: number; result: Promise<FoodSiteResult> }>();

export function publicFoodSites(zip: string): Promise<FoodSiteResult> {
  if (!/^191\d{2}$/.test(zip)) return Promise.reject(new Error("invalid_zip"));
  const now = performance.now();
  const existing = directory.get(zip);
  if (existing && existing.expires > now) return existing.result;
  const result = findFoodSites(zip).catch(error => {
    // Briefly share failures too, so an outage cannot trigger a retry storm.
    if (directory.get(zip)?.result === result)
      directory.set(zip, { expires: performance.now() + 5000, result });
    throw error;
  });
  directory.set(zip, { expires: now + FOOD_DIRECTORY_CACHE_SECONDS * 1000, result });
  return result;
}
export type { FoodSite, FoodSiteResult } from "./food-sites-core";
