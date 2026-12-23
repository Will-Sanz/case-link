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

const response = {
  model: "gpt-6.3-astra", service_tier: "default", status: "completed",
  output: [{ type: "reasoning" }, { ...householdToolCall, call_id: "call_fixture" }],
  usage: { input_tokens: 700, output_tokens: 20, total_tokens: 720 },
};

it("proposes one strict field action from an empty test image without exposing the applicant or selectors", async () => {
  const { proposeHouseholdAction } = await import("./parent-household-rehearsal");
  const exchange = vi.fn<(body: object) => Promise<typeof response>>().mockResolvedValue(response);
  const call = await proposeHouseholdAction(Buffer.from("empty fictional form"), exchange);
  expect(exchange).toHaveBeenCalledOnce();
  const body = exchange.mock.calls[0][0];
  expect(body).toMatchObject({
    model: "gpt-6.3-astra", store: false, service_tier: "default", parallel_tool_calls: false, max_output_tokens: 768,
    tools: [{ type: "function", name: "prepare_applicant_name", strict: true,
      parameters: { type: "object", additionalProperties: false, properties: {}, required: [] } }],
  });
  expect(JSON.stringify(body)).toContain("data:image/png;base64,");
  expect(JSON.stringify(body)).not.toMatch(/Private Canary|firstName|lastName|compass\.dhs|#signature/);
  const { page, current } = setup();
  expect(await fillHouseholdRehearsal(page, call, current)).toBe("prepared");
});

it.each([
  { output: [{ ...response.output[1], status: "incomplete" }] },
  { output: [{ ...response.output[1], status: "in_progress" }] },
  { status: "incomplete" }, { service_tier: "priority" }, { model: "unexpected" }, { usage: null },
  { usage: { input_tokens: 130, output_tokens: 777 } }, { output: [] }, { output: [...response.output, response.output[1]] },
  { output: [{ ...response.output[1], arguments: '{"value":"Untrusted"}' }] },
  { output: [{ ...response.output[1], name: "submit" }] },
  { output: [{ type: "computer_call", action: { type: "click" } }, response.output[1]] },
  { output: [{ type: "message", content: [{ type: "refusal" }] }, response.output[1]] },
])("rejects untrusted or unaccounted Responses output before entry %#", async patch => {
  const { proposeHouseholdAction } = await import("./parent-household-rehearsal");
  expect(await proposeHouseholdAction(Buffer.from("blank"), async () => ({ ...response, ...patch }))).toBeNull();
});

it("stops on model unavailability without attempts to retry or fall back to an assumed action", async () => {
  const { proposeHouseholdAction } = await import("./parent-household-rehearsal");
  const exchange = vi.fn(async () => { throw new Error("offline"); });
  expect(await proposeHouseholdAction(Buffer.from("blank"), exchange)).toBeNull();
  expect(exchange).toHaveBeenCalledOnce();
});

it("keeps the browser offline by default and bounds a separately approved model test to one request", async () => {
  const { householdExchange } = await import("./run-parent-household-smoke");
  const send = vi.fn<typeof fetch>().mockResolvedValue({ ok: true, json: async () => response } as Response);
  const env = { CASELINK_PARENT_RUN_LIVE_SMOKE: "1", CASELINK_PARENT_LIVE_SMOKE_APPROVED_EXISTING_KEY: "1", OPENAI_API_KEY: "test" };
  expect(householdExchange([], env, send)).toBeUndefined();
  expect(() => householdExchange(["--live-model"], { OPENAI_API_KEY: "test" }, send)).toThrow();
  expect(() => householdExchange(["--live-model", "https://example.invalid"], env, send)).toThrow();
  expect(send).not.toHaveBeenCalled();
  const exchange = householdExchange(["--live-model"], env, send)!;
  expect(await exchange({})).toEqual(response);
  await expect(exchange({})).rejects.toThrow();
  expect(send).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledWith("https://api.openai.com/v1/responses", expect.objectContaining({ method: "POST", redirect: "error" }));
});
