import type { Page } from "@playwright/test";

export const COMPASS_HOUSEHOLD_ENTRY =
  "https://www.compass.dhs.pa.gov/intake/#/applynow/household/householdDetails";
export const COMPASS_HOUSEHOLD_HEADING =
  "Let's start by filling out details for the first person in the household.";

/** Recognizes the observed blank entry screen, never identity verification or a completed application. */
export async function compassHouseholdEntryObserved(
  page: Page,
): Promise<boolean> {
  return page.url() === COMPASS_HOUSEHOLD_ENTRY &&
    await householdFieldsObserved(page) && page.url() === COMPASS_HOUSEHOLD_ENTRY;
}

/** Layout check only. The caller must separately verify destination and authority. */
export async function householdFieldsObserved(page: Page) {
  if (
    !(await page
      .getByRole("heading", { name: COMPASS_HOUSEHOLD_HEADING, exact: true })
      .isVisible())
  )
    return false;
  // Only public field definitions cross this boundary; never read values or hidden inputs.
  const fields = await page
    .locator('main input:not([type="hidden"])')
    .evaluateAll((elements) =>
      elements.map((element) => ({
        id: element.id,
        type: element.getAttribute("type"),
        required: element.hasAttribute("required"),
      })),
    );
  return [
    ["firstName", "text"],
    ["lastName", "text"],
    ["dob-datepicker-date", "text"],
    ["gender_male", "radio"],
    ["gender_female", "radio"],
  ].every(([id, type]) => {
    const matches = fields.filter(field => field.id === id);
    return matches.length === 1 && matches[0].type === type && matches[0].required;
  });
}
