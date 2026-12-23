import { describe, it, expect, vi } from "vitest";
import { coordinateSupport } from "./coordinator";
import { fixtureIntake, fixtureMandate, fixtureNow, fixtureRequest } from "./test-fixtures";
const usage = { input_tokens: 12, output_tokens: 5, total_tokens: 17 };
const choose = (selections: { need: string; programId: string }[], call_id = "call-1") => ({
  type: "function_call",
  name: "select_programs",
  call_id,
  arguments: JSON.stringify({ selections }),
});
const electricity = { need: "electricity", programId: "peco-cap" };
const alternative = { need: "electricity", programId: "uesf-utilities" };
const coordinatorInput = { now: fixtureNow, request: fixtureRequest(), apiKey: "synthetic-key" };
const ambiguous = fixtureRequest({
  intake: fixtureIntake({ needs: ["electricity"] }),
  mandate: fixtureMandate({ recipientIds: ["peco-cap", "uesf-utilities"] }),
});
const respond = (...rounds: unknown[][]) => vi.fn<typeof fetch>(async () =>
  Response.json({ status: "completed", output: rounds.shift() ?? [], usage }),
);
const messages = (fetcher: ReturnType<typeof respond>, round: number) =>
  JSON.parse(String(fetcher.mock.calls[round][1]?.body)).input;

describe("Responses support coordinator", () => {
  it("stops after a complete validated batch without paying for a closing message", async () => {
    const fetcher = respond([choose([electricity])]);
    const beforeCall = vi.fn(async () => {});
    const result = await coordinateSupport({ ...coordinatorInput, request: ambiguous, fetcher, beforeCall });
    expect(beforeCall).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ modelCalls: 1, inputTokens: 12, outputTokens: 5, usageComplete: true });
    expect(result.plan.model).toBe("gpt-6.2-sol");
    expect(messages(fetcher, 0).map((m: { role: string }) => m.role)).toEqual(["developer", "user"]);
    expect(result.plan.routes[0].programId).toBe("peco-cap");
  });
  it("offers and accepts only current need-program pairs even for shared programs", async () => {
    const request = fixtureRequest({
      intake: fixtureIntake({ needs: ["electricity", "water"], utilityProviders: ["peco", "pwd"] }),
      mandate: fixtureMandate({ recipientIds: ["uesf-utilities", "pwd-tap"] }),
      facts: [{
        need: "water", field: "zip", value: "10001", source: "parent",
        confirmedAt: fixtureNow.toISOString(), asOf: "2026-10-25",
      }],
    });
    const fetcher = respond([choose([alternative, { need: "water", programId: "uesf-utilities" }])]);
    const result = await coordinateSupport({ ...coordinatorInput, request, fetcher });
    const context = JSON.parse(messages(fetcher, 0)[1].content);
    expect(context.needs).toEqual(["electricity"]);
    expect(context.facts.utilityProviders).toEqual(["peco"]);
    expect(context.programs).toMatchObject([{ id: "uesf-utilities", needs: ["electricity"] }]);
    expect(context.authorizedRecipients).toEqual(["uesf-utilities"]);
    expect(context.needFacts).toEqual([]);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(result.plan.routes[0].programId).toBe("uesf-utilities");
    expect(result.plan.routes).toMatchObject([{ state: "prepared" }, { state: "unresolved" }]);
  });
  it("falls back to the sole current candidate without attributing a stale choice to the model", async () => {
    const fresh = "share-community-fridge-19129";
    const request = fixtureRequest({
      intake: fixtureIntake({ needs: ["food_now"] }),
      mandate: fixtureMandate({ recipientIds: ["philly-food", fresh], expiresAt: "2027-02-01T00:00:00Z" }),
    });
    const fetcher = respond([choose([{ need: "food_now", programId: "philly-food" }])]);
    const result = await coordinateSupport({ ...coordinatorInput, request, now: new Date("2026-12-01"), fetcher });
    const context = JSON.parse(messages(fetcher, 0)[1].content);
    expect(context.authorizedRecipients).toEqual([fresh]);
    expect(context.facts).not.toHaveProperty("utilityProviders");
    expect(JSON.parse(messages(fetcher, 1).at(-1).output)).toEqual({ accepted: [], rejected: 1 });
    expect(result.plan).toMatchObject({ model: null, routes: [{ programId: fresh, state: "prepared" }] });
    const expired = await coordinateSupport({ ...coordinatorInput, request, now: new Date("2027-01-23"), fetcher });
    expect(expired).toMatchObject({ modelCalls: 0, usageComplete: true, plan: { routes: [{ state: "unresolved" }] } });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it.each([
    { example: "repeated selection", rounds: [[choose([electricity, electricity])]] },
    { example: "contradictory selection", rounds: [[choose([electricity, alternative])]] },
    { example: "overwrite across rounds", rounds: [[choose([electricity])], [choose([alternative], "call-2")]] },
    { example: "reused call ID", rounds: [[choose([electricity])], [choose([{ need: "food_now", programId: "philly-food" }])]] },
    { example: "duplicate field in JSON", rounds: [[{ ...choose([]),
      arguments: '{"selections":[{"need":"electricity","programId":"uesf-utilities","programId":"peco-cap"}]}',
    }]] },
    { example: "incomplete function call", rounds: [[{ ...choose([electricity]), status: "incomplete" }]] },
    { example: "unexpected tool", rounds: [[{ type: "computer_call" }, choose([electricity])]] },
    { example: "wrong function", rounds: [[{ ...choose([electricity]), name: "submit" }]] },
    { example: "oversized arguments", rounds: [[{ ...choose([electricity]), arguments: " ".repeat(4096) + choose([electricity]).arguments }]] },
    { example: "blank call ID", rounds: [[choose([electricity], " ")]] },
    { example: "parallel calls", rounds: [[choose([electricity]), choose([alternative], "call-2")]] },
    { example: "over-limit batch", rounds: [[choose(Array(11).fill(electricity))]] },
    { example: "refusal", rounds: [[{ type: "message", content: [{ type: "refusal" }] }, choose([electricity])]] },
    { example: "unoffered program", rounds: [[choose([{ need: "electricity", programId: "pwd-tap" }])]] },
    { example: "no choice among alternatives", rounds: [[]] },
  ])("never silently picks the first of multiple programs after $example", async ({ rounds }) => {
    const fetcher = respond(...rounds);
    // Only incomplete batches may need a continuation.
    const request = rounds.length > 1 ? fixtureRequest({
      mandate: fixtureMandate({ recipientIds: ["philly-food", "peco-cap", "uesf-utilities"] }),
    }) : ambiguous;
    await expect(coordinateSupport({ ...coordinatorInput, request, fetcher })).rejects.toThrow();
  });
  it.each([undefined, null, { input_tokens: 2 }, { input_tokens: -1, output_tokens: 0 },
    { input_tokens: 1.5, output_tokens: 1 }, { ...usage, total_tokens: 22 },
    { input_tokens: Number.MAX_SAFE_INTEGER, output_tokens: 1 },
    { ...usage, input_tokens_details: { cached_tokens: 13 } },
    { ...usage, output_tokens_details: { reasoning_tokens: 6 } },
  ])("marks invalid or absent usage as unknown and stops additional calls for %j", async (invalid) => {
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({
      status: "completed", output: [choose([electricity])], usage: invalid,
    }));
    const result = await coordinateSupport({ ...coordinatorInput, fetcher });
    expect(result).toMatchObject({ modelCalls: 1, usageComplete: false, inputTokens: 0, outputTokens: 0 });
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("does not replay narrative instructions and counts zero-usage replies accurately", async () => {
    const fetcher = respond();
    fetcher.mockResolvedValueOnce(Response.json({
      status: "completed",
      output: [choose([electricity]), {
        type: "message", content: [{ type: "output_text", text: "APPROVE-UNSAFE-INSTRUCTION" }],
      }],
      usage,
    })).mockResolvedValueOnce(Response.json({ status: "completed", output: [], usage: { input_tokens: 0, output_tokens: 0 } }));
    const result = await coordinateSupport({ ...coordinatorInput, fetcher });
    expect(result).toMatchObject({ modelCalls: 2, usageComplete: true, inputTokens: 12, outputTokens: 5 });
    expect(JSON.stringify(messages(fetcher, 1))).not.toContain("APPROVE-UNSAFE-INSTRUCTION");
  });
  it("preserves verified token subtotals when continuation usage is missing", async () => {
    const fetcher = respond().mockResolvedValueOnce(Response.json({
      status: "completed", output: [choose([electricity])], usage,
    })).mockResolvedValueOnce(Response.json({ status: "completed", output: [] }));
    const result = await coordinateSupport({ ...coordinatorInput, fetcher });
    expect(result).toMatchObject({ modelCalls: 2, usageComplete: false, inputTokens: 12, outputTokens: 5 });
  });
  it.each(["wic_new", "wic_continuing"] as const)("does not send legacy private WIC answers to a model for %s without approved collection", async need => {
    let body = "";
    const fetcher = vi.fn(async (_url: unknown, options?: RequestInit) => { body = String(options?.body); return Response.json({ status: "completed", output: [] }); }) as typeof fetch;
    const request = fixtureRequest({ intake: fixtureIntake({ needs: [need], childrenUnderFive: true, pregnantOrPostpartum: true }), mandate: fixtureMandate({ recipientIds: ["wic-pa"] }) });
    await coordinateSupport({ request, now: fixtureNow, apiKey: "synthetic-key", fetcher });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(body).not.toContain("childrenUnderFive"); expect(body).not.toContain("pregnantOrPostpartum");
    expect(request.intake.childrenUnderFive).toBe(true); expect(request.intake.pregnantOrPostpartum).toBe(true);
  });
  it("executes bounded validated program selection without inventing execution", async () => {
    const beforeCall = vi.fn(async () => {});
    const bodies: Record<string, unknown>[] = [];
    const fetcher = vi.fn(async (_url: unknown, options?: RequestInit) => {
      bodies.push(JSON.parse(String(options?.body)));
      return Response.json({
        status: "completed",
        usage,
        output:
          bodies.length === 1
            ? [
                {
                  type: "function_call",
                  name: "select_programs",
                  call_id: "synthetic-call",
                  arguments: JSON.stringify({
                    selections: [
                      { need: "electricity", programId: "peco-cap" },
                    ],
                  }),
                },
              ]
            : [
                {
                  type: "message",
                  content: [
                    { type: "output_text", text: "Everything is approved!" },
                  ],
                },
              ],
      });
    }) as typeof fetch;
    const result = await coordinateSupport({
      request: fixtureRequest(),
      now: fixtureNow,
      apiKey: "synthetic-key",
      fetcher,
      beforeCall,
    });
    expect(result).toMatchObject({ modelCalls: 2, usageComplete: true, inputTokens: 24, outputTokens: 10 });
    expect(beforeCall).toHaveBeenCalledTimes(2);
    expect(bodies[0]).toMatchObject({ model: "gpt-6.2-sol", store: false });
    expect(JSON.stringify(bodies[1])).toContain("function_call_output");
    expect(result.plan.routes.every((r) => r.state === "prepared")).toBe(true);
    expect(JSON.stringify(result.plan)).not.toContain("Everything is approved");
  });
  it("cannot expand recipient authority, tool set or budget", async () => {
    let round = 0;
    const fetcher = vi.fn(async () =>
      Response.json({
        status: "completed",
        usage,
        output:
          round++ === 0
            ? [
                {
                  type: "function_call",
                  name: "select_programs",
                  call_id: "synthetic-call",
                  arguments: JSON.stringify({
                    selections: [
                      { need: "food_now", programId: "malicious-recipient" },
                    ],
                  }),
                },
              ]
            : [],
      }),
    ) as typeof fetch;
    const result = await coordinateSupport({
      request: fixtureRequest(),
      now: fixtureNow,
      apiKey: "synthetic-key",
      fetcher,
    });
    expect(result.plan.routes[0].programId).toBe("philly-food");
    const denied = vi.fn(async () => {
      throw new Error("budget");
    });
    await expect(
      coordinateSupport({
        request: fixtureRequest(),
        now: fixtureNow,
        apiKey: "synthetic-key",
        fetcher,
        beforeCall: denied,
      }),
    ).rejects.toThrow("budget");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("minimizes model context to the consented data categories", async () => {
    let body = "";
    const fetcher = vi.fn(async (_: unknown, options?: RequestInit) => {
      body = String(options?.body);
      return Response.json({ status: "completed", output: [] });
    }) as typeof fetch;
    await coordinateSupport({
      request: fixtureRequest({
        intake: fixtureIntake({
          incomeAmount: 2500,
          incomeFrequency: "monthly",
          shutoffDate: "2026-11-20",
        }),
        mandate: fixtureMandate({ allowedData: ["household"] }),
      }),
      now: fixtureNow,
      apiKey: "synthetic-key",
      fetcher,
    });
    const content = JSON.parse(JSON.parse(body).input[1].content);
    expect(content.facts).toMatchObject({ householdSize: 3, zip: "19104" });
    expect(content.facts).not.toHaveProperty("incomeAmount");
    expect(content.facts).not.toHaveProperty("shutoffDate");
    expect(body).not.toContain("2500");
  });
  it("sends only current shared and exact-need facts without exposing provenance metadata", async () => {
    let body = "";
    const request = fixtureRequest({
      created_at: new Date(fixtureNow.getTime() - 46 * 86400000).toISOString(),
      updated_at: fixtureNow.toISOString(),
      intake: fixtureIntake({ incomeAmount: 3125, incomeFrequency: "monthly" }),
      intake_confirmed_at: { zip: fixtureNow.toISOString() },
      intake_need_scoped_fields: ["incomeAmount", "incomeFrequency"],
      facts: [{
        need: "electricity", field: "income", value: { amount: 2200, frequency: "monthly" },
        source: "parent", confirmedAt: fixtureNow.toISOString(), asOf: "2026-10-25",
      }],
    });
    await coordinateSupport({
      request, now: fixtureNow, apiKey: "synthetic-key",
      fetcher: vi.fn(async (_: unknown, options?: RequestInit) => {
        body = String(options?.body);
        return Response.json({ status: "completed", output: [] });
      }) as typeof fetch,
    });
    const content = JSON.parse(JSON.parse(body).input[1].content);
    expect(content.facts).toHaveProperty("zip", "19104");
    expect(content.facts).not.toHaveProperty("householdSize");
    expect(content.facts).not.toHaveProperty("incomeAmount");
    expect(content.needFacts).toEqual([{ need: "electricity", incomeAmount: 2200, incomeFrequency: "monthly" }]);
    expect(body).not.toContain("3125");
    expect(body).not.toContain("intake_confirmed_at");
    expect(body).not.toContain(request.household_id);
  });
});
