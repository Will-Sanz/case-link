import { expect, it, vi } from "vitest";
import { catalogSnapshot, evaluateCurrentCatalog } from "./food-description-current-catalog";
import { FOOD_DESCRIPTION_FINGERPRINT } from "../src/lib/parent/food-description-runtime";

it("checks all five food journeys in each language without measuring or approving a model", () => {
  const fetch = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("network forbidden"));
  try {
    const report = evaluateCurrentCatalog();
    expect(fetch).not.toHaveBeenCalled();
    expect(report).toMatchObject({
      fingerprint: FOOD_DESCRIPTION_FINGERPRINT, modelCalls: 0, modelQualityMeasured: false, activationEvidence: false,
    });
    for (const locale of ["en", "es"]) {
      const cases = report.results.filter(item => item.locale === locale);
      expect(cases.map(item => item.needs)).toEqual([
        ["food_now", "snap_new"], ["snap_pending"], ["snap_renewal"], ["snap_problem"],
      ]);
      expect(cases.map(item => item.questions)).toEqual([[], ["foodForTwoDays"], ["foodForTwoDays"], ["foodForTwoDays"]]);
    }
  } finally {
    fetch.mockRestore();
  }
});

it("compares actual projected choices at the historical replay, launch target and review boundary", () => {
  const replay = catalogSnapshot("2026-11-18T12:00:00Z");
  const current = catalogSnapshot("2026-12-23T12:00:00Z");
  expect(replay.combinations).toBe(10);
  expect(replay.programs).toContain("uesf-benefits");
  expect(current.combinations).toBe(6);
  expect(current.programs).toEqual(["philly-food", "share-community-fridge-19129", "snap-pa"]);
  expect(current.reviewDates).toEqual(["2026-12-23"]);
  expect(catalogSnapshot("2027-01-20T17:00:00Z")).toMatchObject({ catalogCurrent: true, combinations: 6 });
  expect(catalogSnapshot("2027-01-22T00:00:00Z").catalogCurrent).toBe(true);
  expect(catalogSnapshot("2027-01-22T00:00:00.001Z")).toMatchObject({ catalogCurrent: false, combinations: 0 });
});
