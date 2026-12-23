// @vitest-environment jsdom
import type { Page } from "@playwright/test";
import { afterEach, expect, it, vi } from "vitest";
import { fixtureSnapSnapshot } from "../src/lib/parent/test-fixtures";
import { fillHouseholdRehearsal, householdFixture, householdToolCall } from "./parent-household-rehearsal";

function setup() {
  document.body.innerHTML = householdFixture;
  const fill = vi.fn((el: HTMLInputElement, value: string) => { el.value = value; });
  const page = {
    url: () => "about:blank",
    getByRole: () => ({ isVisible: () => true }),
    locator: (selector: string) => {
      const matches = [...document.querySelectorAll<HTMLInputElement>(selector)];
      const el = matches[0];
      return {
        evaluateAll: (fn: (nodes: Element[]) => unknown) => fn(matches),
        count: () => matches.length,
        isVisible: () => !!el && !el.hidden,
        isEditable: () => !el.disabled && !el.readOnly,
        inputValue: () => el.value,
        fill: (value: string) => fill(el, value),
      };
    },
  } as unknown as Page;
  const current = vi.fn(async () => fixtureSnapSnapshot());
  return { page, fill, current };
}
afterEach(() => { document.body.replaceChildren(); });

it("fills only the two allowed names from a fixture and stops without submitting", async () => {
  const { page, fill, current } = setup();
  expect(await fillHouseholdRehearsal(page, householdToolCall, current)).toBe("prepared");
  expect(fill.mock.calls.map(([field]) => field.id)).toEqual(["firstName", "lastName"]);
  expect(JSON.stringify(householdToolCall)).not.toContain("Private Canary");
  expect(document.querySelector<HTMLInputElement>("#dob-datepicker-date")!.value).toBe("");
});

it.each(["wrong site", "changed form", "duplicate", "prefilled", "hidden", "protected", "unknown call", "extra values", "expired"])("stops before filling on %s", async reason => {
  const { page, current, fill } = setup();
  const call = { ...householdToolCall };
  if (reason === "wrong site") page.url = () => "https://example.invalid/";
  if (reason === "changed form") document.querySelector("#lastName")!.removeAttribute("required");
  if (reason === "duplicate") document.querySelector("main")!.insertAdjacentHTML("beforeend", '<input id="firstName" type="text" required>');
  if (reason === "prefilled") document.querySelector<HTMLInputElement>("#lastName")!.value = "A correction";
  if (reason === "hidden") document.querySelector<HTMLElement>("#lastName")!.hidden = true;
  if (reason === "protected") document.querySelector("main")!.insertAdjacentHTML("beforeend", '<input type="password">');
  if (reason === "unknown call") call.name = "submit";
  if (reason === "extra values") call.arguments = '{"firstName":"Untrusted"}';
  if (reason === "expired") current.mockRejectedValue(new Error("expired"));
  expect(await fillHouseholdRehearsal(page, call, current)).toBe("blocked");
  expect(fill).not.toHaveBeenCalled();
});

it("does not continue after revocation, correction or a changed page during input", async () => {
  for (const reason of ["withdrawn", "revision", "changed", "lost value"]) {
    const { page, fill, current } = setup();
    fill.mockImplementationOnce((el, value) => {
      if (reason !== "lost value") el.value = value;
      if (reason === "withdrawn") current.mockRejectedValue(new Error());
      if (reason === "revision") current.mockResolvedValue({ ...fixtureSnapSnapshot(), revision: 2 });
      if (reason === "changed") document.getElementById("lastName")!.id = "other";
    });
    expect(await fillHouseholdRehearsal(page, householdToolCall, current)).toBe("blocked");
    expect(fill).toHaveBeenCalledOnce();
  }
});

it("preserves a correction that arrives while permission is checked", async () => {
  const { page, fill, current } = setup();
  const input = document.querySelector<HTMLInputElement>("#firstName")!;
  current.mockImplementationOnce(async () => { input.value = "Corrected"; return fixtureSnapSnapshot(); });
  expect(await fillHouseholdRehearsal(page, householdToolCall, current)).toBe("blocked");
  expect(input.value).toBe("Corrected");
  expect(fill).not.toHaveBeenCalled();
});

it("rejects completion if a later field erases an earlier entry", async () => {
  const { page, fill, current } = setup();
  fill.mockImplementation((input, value) => {
    input.value = value;
    if (input.id === "lastName") document.querySelector<HTMLInputElement>("#firstName")!.value = "";
  });
  expect(await fillHouseholdRehearsal(page, householdToolCall, current)).toBe("blocked");
  expect(fill).toHaveBeenCalledTimes(2);
});
