import { describe, expect, it } from "vitest";
import {
  publicResourceIsCurrent,
  getProgram,
  getProgramsForNeeds,
  programRoutingIssue,
  SNAP_NEW_APPLICATION_URL,
} from "./programs";
import { SHARE_FOOD_ACCESS_PROGRAM } from "./food-access";
import { fixtureNow } from "./test-fixtures";

describe("verified SNAP public application entry", () => {
  it("offers the initialized public COMPASS entry without requiring account creation", () => {
    const snap = getProgram("snap-pa")!;
    expect(SNAP_NEW_APPLICATION_URL).toBe(
      "https://www.compass.dhs.pa.gov/intake/#/getstarted",
    );
    expect(snap.description).toContain(
      "A new application can begin without creating a COMPASS account",
    );
    expect(snap.personalSteps.join(" ")).not.toMatch(
      /own account|required account/,
    );
    expect(snap.personalSteps.join(" ")).toMatch(/provider verification/i);
    expect(snap.personalSteps.join(" ")).toMatch(/directly with DHS/);
  });

  it("preserves continuing-SNAP routing without claiming a submission connector", () => {
    for (const need of [
      "snap_new",
      "snap_renewal",
      "snap_pending",
      "snap_problem",
    ] as const) {
      expect(
        getProgramsForNeeds([need]).find((program) => program.id === "snap-pa"),
      ).toMatchObject({
        officialUrl:
          "https://www.pa.gov/services/dhs/apply-for-the-supplemental-nutrition-assistance-program-snap",
        execution: "not_configured",
      });
    }
  });
});

describe("source review before current service-area facts are available", () => {
  it("names the Share walk-up program separately without changing old City-finder permission or claiming transport", () => {
    expect(getProgram(SHARE_FOOD_ACCESS_PROGRAM)).toMatchObject({ needs: ["food_now"], sourceCheckedAt: "2026-11-17", execution: "not_configured" });
    expect(getProgram("philly-food")).toMatchObject({ name: "Philadelphia food and meal finder", officialUrl: "https://www.phila.gov/food/" });
    expect(getProgram(SHARE_FOOD_ACCESS_PROGRAM)!.description).toContain("stock is unknown");
  });
  it("permits source review and preparation without inventing a ZIP or a coverage decision", () => {
    expect(programRoutingIssue(getProgram("peco-cap")!, undefined, fixtureNow)).toBeNull();
  });

  it("still requires current program information when ZIP is unavailable", () => {
    const program = { ...getProgram("peco-cap")!, sourceCheckedAt: "2026-08-01" };
    expect(programRoutingIssue(program, undefined, fixtureNow)).toMatch(/current source review/);
    expect(programRoutingIssue({ ...program, sourceCheckedAt: "not-a-date" }, undefined, fixtureNow))
      .toMatch(/current source review/);
  });
});

describe("dated public information reviews", () => {
  const reviewed = new Date("2026-12-23T15:00:00Z");
  it("limits public service details to their own verified month", () => {
    expect(publicResourceIsCurrent(new Date("2026-12-22T23:59:59Z"))).toBe(false);
    expect(publicResourceIsCurrent(reviewed)).toBe(true);
    expect(publicResourceIsCurrent(new Date("2027-01-22T00:00:00.001Z"))).toBe(false);
    expect(publicResourceIsCurrent(new Date(NaN))).toBe(false);
  });

  it.each(["philly-food", SHARE_FOOD_ACCESS_PROGRAM, "snap-pa", "wic-pa",
    "uesf-utilities", "peco-cap", "pgw-crp", "pwd-tap"])("constrains %s to its reviewed source and window", id => {
    const program = getProgram(id)!;
    expect(programRoutingIssue(program, "19139", new Date("2026-12-21"))).toMatch(/current source review/);
    expect(programRoutingIssue(program, "19139", reviewed)).toBeNull();
    expect(programRoutingIssue(program, "19139", new Date("2027-01-20"))).toBeNull();
    expect(programRoutingIssue(program, "19139", new Date("2027-01-22T00:00:00.001Z"))).toMatch(/current source review/);
    expect(programRoutingIssue(program, "94103", reviewed)).toMatch(/Philadelphia/);
    expect(programRoutingIssue({ ...program, sourceUrl: "https://example.org/" }, "19139", reviewed)).toMatch(/current source review/);
    expect(program.execution).toBe("not_configured");
  });

  it("keeps unverified benefits navigation, invalid clocks and future or invalid reviews closed", () => {
    const program = getProgram("uesf-benefits")!;
    expect(programRoutingIssue(program, undefined, reviewed)).toMatch(/current source review/);
    expect(programRoutingIssue(program, undefined, new Date(NaN))).toMatch(/current source review/);
    expect(programRoutingIssue({ ...program, sourceCheckedAt: "2027-01-01" }, undefined, reviewed)).toMatch(/current source review/);
    expect(programRoutingIssue({ ...program, sourceCheckedAt: "2026-11-31" }, undefined, reviewed)).toMatch(/current source review/);
  });
});
