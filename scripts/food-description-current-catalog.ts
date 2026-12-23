// Run with node --import tsx scripts/food-description-current-catalog.ts.
// These are authored interpretations. Only the server projection and validation run.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { buildFoodDescriptionProjection, validateFoodDescriptionSelection, type FoodDescriptionContext } from "../src/lib/parent/food-description";
import { FOOD_DESCRIPTION_FINGERPRINT, foodDescriptionCatalogReady } from "../src/lib/parent/food-description-runtime";

const owner = "00000000-0000-4000-8000-000000000001";
const context: FoodDescriptionContext = {
  ownerId: owner, expectedOwnerId: owner, revision: 1, expectedRevision: 1,
  catalogVersion: FOOD_DESCRIPTION_FINGERPRINT, capabilityVersion: "synthetic-no-execution",
  programIds: ["philly-food", "share-community-fridge-19129", "snap-pa", "uesf-benefits"],
  facts: {}, history: [], capabilities: [], excludedNeedIds: [],
};
const review = "2026-12-23T12:00:00Z";
const examples = [
  {
    clauses: [
      { questionId: "foodForTwoDays", value: "no", en: "We need groceries today.", es: "Necesitamos comida para hoy." },
      { questionId: "benefitHistory", value: "never", en: "I've never applied for SNAP.", es: "Nunca he solicitado SNAP." },
    ],
    choices: [["food_now", "philly-food", "immediate"], ["snap_new", "snap-pa", "new"]],
  },
  {
    clauses: [{ questionId: "benefitHistory", value: "applied", en: "I applied for SNAP and I'm still waiting.", es: "Solicité SNAP y aún espero una respuesta." }],
    choices: [["snap_pending", "snap-pa", "pending"]],
  },
  {
    clauses: [
      { questionId: "benefitHistory", value: "receiving", en: "I get SNAP.", es: "Recibo SNAP." },
      { questionId: "existingIssue", value: "renewal", en: "It's time to renew it.", es: "Me toca renovarlo." },
    ],
    choices: [["snap_renewal", "snap-pa", "renewal"]],
  },
  {
    clauses: [{ questionId: "benefitHistory", value: "denied", en: "My SNAP application was denied.", es: "Me denegaron la solicitud de SNAP." }],
    choices: [["snap_problem", "snap-pa", "problem"]],
  },
] as const;

export function catalogSnapshot(at: string) {
  const now = new Date(at);
  const { candidates } = buildFoodDescriptionProjection({ screenLocale: "en", description: examples[0].clauses[0].en }, context, now);
  assert.ok(candidates.every(item => item.actions.length === 0));
  return {
    at, catalogCurrent: foodDescriptionCatalogReady(now), combinations: candidates.length,
    programs: [...new Set(candidates.map(item => item.programId))],
    reviewDates: [...new Set(candidates.map(item => item.sourceCheckedAt))],
  };
}

export function evaluateCurrentCatalog() {
  const now = new Date(review);
  const results = (["en", "es"] as const).flatMap(locale => examples.map(({ clauses, choices }) => {
    const description = clauses.map(clause => clause[locale]).join(" ");
    const projection = buildFoodDescriptionProjection({ screenLocale: locale, description }, context, now);
    const selections = choices.map(([need, programId, reason]) => ({ need, programId, reason }));
    const assertions = clauses.map(clause => {
      const text = clause[locale], start = description.indexOf(text);
      return { questionId: clause.questionId, value: clause.value, span: { text, start, end: start + text.length } };
    });
    const selection = { needIds: selections.map(item => item.need), selections, assertions, exclusions: [], questionIds: [], outOfScope: null };
    const result = validateFoodDescriptionSelection({ projection, selection, currentContext: context, now });
    assert.deepEqual(result.needIds, selection.needIds);
    assert.deepEqual(result.selections, selections);
    return { locale, needs: result.needIds, questions: result.questionIds, state: result.state };
  }));
  return {
    scope: "Synthetic server checks only", fingerprint: FOOD_DESCRIPTION_FINGERPRINT,
    modelCalls: 0, modelQualityMeasured: false, activationEvidence: false,
    snapshots: ["2026-11-18T12:00:00Z", review, "2027-01-20T17:00:00Z", "2027-01-22T00:00:00Z", "2027-01-22T00:00:00.001Z"].map(catalogSnapshot),
    results,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(JSON.stringify(evaluateCurrentCatalog(), null, 2));
}
