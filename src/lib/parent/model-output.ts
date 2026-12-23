import { z } from "zod";

export const completedResponse = z.object({
  status: z.literal("completed"),
  error: z.null().optional(),
  incomplete_details: z.null().optional(),
});

const status = z.literal("completed").optional();

// Structured responses may include reasoning. Never splice a partial message,
// a refusal, or tool data into a single apparently valid JSON answer.
export const structuredReply = completedResponse.extend({
  output: z.array(z.discriminatedUnion("type", [
    z.object({ type: z.literal("reasoning"), status }),
    z.object({
      type: z.literal("message"), status,
      content: z.tuple([z.object({ type: z.literal("output_text"), text: z.string().min(1) })]),
    }),
  ])).max(20).transform(items => items.flatMap(item =>
    item.type === "message" ? [item.content[0].text] : [],
  )).pipe(z.tuple([z.string()])).transform(([text]) => text),
  usage: z.object({ input_tokens: z.int().nonnegative(), output_tokens: z.int().nonnegative() }).optional(),
});
