import "server-only";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

// A server-normalized receipt contract. The authenticated sender and latest
// grant come from the caller's locked records, never the callback body.
const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/);
const version = z.int().positive();
const instant = z.iso.datetime({ offset: true }).max(35).refine((s) => Number.isFinite(Date.parse(s)));
const occurrence = z.strictObject({
  id, startsAt: instant, endsAt: instant, timeZone: z.string().min(1).max(64),
  mode: z.enum(["pickup", "delivery", "phone", "video", "in_person"]),
  language: z.enum(["en", "es"]), feeCents: z.literal(0),
}).refine(({ startsAt, endsAt, timeZone }) => {
  if (Date.parse(startsAt) >= Date.parse(endsAt)) return false;
  try {
    const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" });
    return [startsAt, endsAt].every((s) => {
      if (s.endsWith("Z")) return true;
      const offset = zone.formatToParts(new Date(s)).find((part) => part.type === "timeZoneName")?.value;
      return offset === "GMT" + s.slice(-6) || (offset === "GMT" && s.endsWith("+00:00"));
    });
  } catch { return false; }
});
const grantSchema = z.strictObject({
  ownerId: id, requestId: id, subjectId: id, recipientId: id,
  need: z.enum(["food_now", "career_support"]), version, expiresAt: instant,
  status: z.enum(["active", "paused", "revoked"]),
  receiptUntil: instant.optional(), // independent retention authority after a stop
  actions: z.array(z.enum(["reserve", "move", "cancel", "report", "remind"])).min(1).max(5),
  maxAttempts: version.max(12), occurrences: z.array(occurrence).min(1).max(12),
}).refine(({ occurrences, need, actions }) =>
  new Set(actions).size === actions.length &&
  new Set(occurrences.map((o) => o.id)).size === occurrences.length &&
  occurrences.every((o) => (need === "food_now") === (o.mode === "pickup" || o.mode === "delivery")));
const sourceSchema = z.strictObject({ kind: z.enum(["service", "provider", "parent"]), id });
const base = { id, operationId: id, requestId: id, subjectId: id, recipientId: id, occurrenceId: id, at: instant };
const receipt = { ...base, sequence: version };
const historyLimit = 128;
const report = z.strictObject({ ...base, kind: z.enum(["collected", "not_collected", "attended", "missed"]),
  reference: id, sequence: version.optional() });
const eventSchema = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("reserve"), grantVersion: version }),
  z.strictObject({ ...base, kind: z.literal("move"), grantVersion: version, reference: id, atomic: z.literal(true) }),
  z.strictObject({ ...base, kind: z.literal("cancel"), grantVersion: version, reference: id }),
  z.strictObject({ ...base, kind: z.literal("lost_reply") }),
  z.strictObject({ ...receipt, kind: z.enum(["acknowledged", "received", "declined"]) }),
  z.strictObject({ ...receipt, kind: z.literal("held"), holdUntil: instant }),
  z.strictObject({ ...receipt, kind: z.literal("confirmed"), occurrence, reference: id }),
  z.strictObject({ ...receipt, kind: z.literal("changed"), occurrence, reference: id, previousReference: id }),
  z.strictObject({ ...receipt, kind: z.literal("cancelled"), reference: id }),
  z.strictObject({ ...receipt, kind: z.literal("expired"), reference: id.optional() }),
  report,
]);

export type ReservationGrant = z.infer<typeof grantSchema>;
type Source = z.infer<typeof sourceSchema>;
type Event = z.infer<typeof eventSchema>;
const isOutcome = (e: Event): e is z.infer<typeof report> => report.shape.kind.safeParse(e.kind).success;
type Occurrence = z.infer<typeof occurrence>;
type Pending = {
  operationId: string;
  action: "reserve" | "move" | "cancel";
  occurrence: Occurrence;
  holdUntil?: string;
};
export type ReservationState = {
  grant: ReservationGrant;
  status: "sending" | "unknown" | "acknowledged" | "received" | "held" | "confirmed" |
    "moving" | "cancelling" | "cancelled" | "declined" | "expired" | "reported" | "disputed" |
    z.infer<typeof report>["kind"];
  pending: Pending | null;
  current: { operationId: string; occurrence: Occurrence; reference: string } | null;
  history: { event: Event; source: Source; observedAt: string; grantVersion: number }[];
};
type Context = { state: ReservationState | null; grant: ReservationGrant; now: Date };

function requireValid(condition: unknown, reason = "invalid"): asserts condition {
  if (!condition) throw new Error("reservation_" + reason);
}

function authority({ state, grant, now }: Context) {
  const parsed = grantSchema.safeParse(grant);
  requireValid(parsed.success && now instanceof Date && Number.isFinite(now.getTime()));
  if (state) {
    const prior = state.grant;
    requireValid(prior.ownerId === grant.ownerId && prior.requestId === grant.requestId &&
      prior.subjectId === grant.subjectId && prior.recipientId === grant.recipientId &&
      prior.need === grant.need && prior.version <= grant.version, "scope");
    if (prior.version === grant.version) {
      requireValid(prior.status !== "revoked" || grant.status === "revoked", "revoked");
      requireValid(isDeepStrictEqual({ ...prior, status: grant.status, receiptUntil: grant.receiptUntil },
        { ...grant, receiptUntil: grant.receiptUntil }), "terms");
    }
    requireValid(now.getTime() >= Date.parse(state.history.at(-1)!.observedAt), "clock");
  }
  return { grant: parsed.data, active: grant.status === "active" && Date.parse(grant.expiresAt) > now.getTime() };
}

function attempts(history: ReservationState["history"]) {
  return history.filter(({ event }) => event.kind === "reserve" || event.kind === "move");
}

// The server supplies the accepted selection first, then explicitly permitted backups.
function nextOccurrence(grant: ReservationGrant, history: ReservationState["history"], now: Date) {
  const tried = attempts(history);
  if (!grant.actions.includes("reserve") || tried.length >= grant.maxAttempts) return;
  return grant.occurrences.find((slot) =>
    Date.parse(grant.need === "food_now" ? slot.endsAt : slot.startsAt) > now.getTime() &&
    !tried.some((item) => item.grantVersion === grant.version && item.event.occurrenceId === slot.id));
}

/** Persist the returned state under a single request lock before dispatch.
 * Replays do not authorize another write. An uncertain attempt is read back by operationId.
 */
export function reduceReservation(input: Context & { source: Source; event: unknown }): ReservationState {
  const { state, now } = input;
  const { grant, active } = authority(input);
  const sender = sourceSchema.safeParse(input.source);
  const parsed = eventSchema.safeParse(input.event);
  requireValid(sender.success && parsed.success);
  const source = sender.data, event = parsed.data;
  requireValid(event.requestId === grant.requestId && event.subjectId === grant.subjectId &&
    event.recipientId === grant.recipientId && Date.parse(event.at) <= now.getTime(), "scope");
  const command = "grantVersion" in event;
  const outcome = isOutcome(event);
  if (command || event.kind === "lost_reply") {
    requireValid(source.kind === "service" && source.id === "caselink" && active, "authority");
    if (command) requireValid(event.grantVersion === grant.version && grant.actions.includes(event.kind), "authority");
  } else if (source.kind === "parent") {
    requireValid(active && source.id === grant.ownerId && grant.actions.includes("report") &&
      outcome && !("sequence" in event), "authority");
  } else {
    requireValid(source.kind === "provider" && source.id === grant.recipientId &&
      "sequence" in event && event.sequence !== undefined, "source");
    requireValid(active || (grant.receiptUntil && Date.parse(grant.receiptUntil) > now.getTime()), "authority");
  }

  const history = state?.history ?? [];
  const prior = history.find((item) => item.event.id === event.id && item.source.kind === source.kind);
  if (state && prior) {
    requireValid(isDeepStrictEqual(prior.event, event) && isDeepStrictEqual(prior.source, source), "replay_conflict");
    return state;
  }
  // Never trim a key and thereby permit a previously consumed event again.
  requireValid(history.length < historyLimit, "history_full");
  const next: ReservationState = {
    grant, status: state?.status ?? "sending", current: state?.current ?? null, pending: state?.pending ?? null,
    history: [...history, { event, source, observedAt: now.toISOString(), grantVersion: grant.version }],
  };
  const { current, pending } = next;
  const operation = history.filter((item) => item.event.operationId === event.operationId);
  const target = grant.occurrences.find((o) => o.id === event.occurrenceId);

  if (command) {
    requireValid(!pending && !operation.length && next.status !== "disputed", "unsettled");
    const last = history.at(-1);
    requireValid(!last || Date.parse(event.at) >= Date.parse(last.observedAt), "stale_command");
    if (event.kind === "reserve") {
      requireValid(!state || ["declined", "expired", "missed", "not_collected"].includes(next.status) ||
        (next.status === "cancelled" && grant.version > state.grant.version), "already_committed");
      requireValid(nextOccurrence(grant, history, now)?.id === event.occurrenceId, "selection");
      next.current = null;
    } else {
      requireValid(current && current.reference === event.reference && next.status === "confirmed" &&
        Date.parse(current.occurrence.endsAt) > now.getTime(), "current");
      requireValid(grant.occurrences.some((slot) => isDeepStrictEqual(slot, current.occurrence)), "scope");
      requireValid((event.kind === "cancel") === (current.occurrence.id === event.occurrenceId), "target");
    }
    requireValid(target, "target");
    if (event.kind === "move") {
      requireValid(attempts(history).length < grant.maxAttempts, "limit");
      requireValid(Date.parse(grant.need === "food_now" ? target.endsAt : target.startsAt) > now.getTime(), "window");
    }
    next.pending = { operationId: event.operationId, occurrence: target, action: event.kind };
    next.status = event.kind === "cancel" ? "cancelling" : event.kind === "move" ? "moving" : "sending";
    return next;
  }

  const first = operation[0]?.event;
  requireValid(first && "grantVersion" in first && Date.parse(event.at) >= Date.parse(first.at), "operation");
  const waiting = pending?.operationId === event.operationId;
  const live = current?.operationId === event.operationId;
  requireValid(event.kind === "changed" || operation.some((item) => item.event.occurrenceId === event.occurrenceId), "occurrence");
  if (event.kind === "lost_reply") {
    if (waiting && pending.action === "reserve" && next.status === "sending") next.status = "unknown";
    return next;
  }
  const priorReceipt = operation.map((record) => record.event)
    .filter((e) => "occurrence" in e).findLast((e) => e.occurrenceId === event.occurrenceId);
  if (outcome) {
    requireValid((grant.need === "food_now") === (event.kind === "collected" || event.kind === "not_collected"), "purpose");
    requireValid(priorReceipt && priorReceipt.reference === event.reference, "reference");
    const positive = event.kind === "collected" || event.kind === "attended";
    requireValid(Date.parse(event.at) >= Date.parse(positive ? priorReceipt.occurrence.startsAt : priorReceipt.occurrence.endsAt), "too_early");
    if (positive && (!live || current.occurrence.id !== event.occurrenceId)) next.status = "disputed";
  }
  if (event.kind === "confirmed") {
    const slot = waiting ? pending.occurrence : priorReceipt?.occurrence ?? target;
    requireValid(event.occurrence.id === event.occurrenceId && isDeepStrictEqual(event.occurrence, slot), "terms");
  }
  if (event.kind === "cancelled" || event.kind === "expired") {
    if (priorReceipt) requireValid(priorReceipt.reference === event.reference, "reference");
    if (first.kind === "cancel") requireValid(first.reference === event.reference, "reference");
  }
  if (event.kind === "changed") {
    requireValid(event.occurrenceId === event.occurrence.id && isDeepStrictEqual(event.occurrence, target), "terms");
    requireValid(operation.some(({ event: e }) => "occurrence" in e && e.reference === event.previousReference), "reference");
  }
  if (event.sequence !== undefined) {
    const sequences = operation.map(({ event: e }) => "sequence" in e ? e.sequence ?? 0 : 0);
    requireValid(!sequences.includes(event.sequence), "sequence_conflict");
    if (event.sequence < Math.max(...sequences) && !outcome) return next;
  }
  // Keep evidence about replaced events without allowing it to revive a pass.
  // A commitment after a definitive decline is a conflict, not another booking.
  if (next.status === "disputed") return next;
  if (event.kind === "confirmed" && !waiting) {
    if (priorReceipt?.reference !== event.reference) next.status = "disputed";
    return next;
  }
  if (!waiting && (!live || (event.kind !== "changed" && current.occurrence.id !== event.occurrenceId)))
    return next;

  switch (event.kind) {
    case "acknowledged":
    case "received":
    case "held":
      if (!waiting || pending.action === "cancel") return next;
      if (event.kind === "held") {
        requireValid(Date.parse(event.holdUntil) > Date.parse(event.at) &&
          Date.parse(event.holdUntil) <= Date.parse(pending.occurrence.endsAt), "hold");
        next.pending = { ...pending, holdUntil: event.holdUntil };
      }
      if (pending.action === "reserve" && (event.kind === "held" ||
        (!pending.holdUntil && !(next.status === "received" && event.kind === "acknowledged"))))
        next.status = event.kind;
      return next;
    case "declined":
      if (!waiting) return { ...next, status: "disputed" };
      next.pending = null;
      next.status = current ? "confirmed" : "declined";
      return next;
    case "confirmed":
    case "changed": {
      if (event.kind === "changed") {
        requireValid(active && live && !pending && current.reference === event.previousReference &&
          grant.actions.includes("move") && next.status === "confirmed", "change");
      } else requireValid(waiting && pending.action !== "cancel", "confirmation");
      next.current = { operationId: event.operationId, occurrence: event.occurrence, reference: event.reference };
      next.pending = null;
      next.status = "confirmed";
      return next;
    }
    case "expired":
    case "cancelled":
      if (waiting && pending.action !== "cancel") {
        next.pending = null;
        next.status = current ? "confirmed" : event.kind;
      } else {
        requireValid(current && event.reference === current.reference && event.occurrenceId === current.occurrence.id, "reference");
        if (next.status !== "confirmed" && next.status !== "cancelling") {
          next.status = "disputed";
          return next;
        }
        next.current = null;
        next.pending = null;
        next.status = event.kind;
      }
      return next;
    default: {
      requireValid(live && event.reference === current.reference && event.occurrenceId === current.occurrence.id, "reference");
      const reports = next.history.filter(({ event: e }) =>
        e.operationId === event.operationId && e.occurrenceId === event.occurrenceId &&
        isOutcome(e));
      next.status = pending || reports.some(({ event: e }) => e.kind !== event.kind) ? "disputed" :
        reports.some((item) => item.source.kind === "provider") ? event.kind : "reported";
      return next;
    }
  }
}

/** Recompute at read/send time. Eligibility never supplies an approved contact channel. */
export function reservationView(input: Context & { state: ReservationState }) {
  const { active, grant } = authority(input);
  const { state: { current, pending, status, history }, now } = input;
  const inScope = current && grant.occurrences.some((o) => isDeepStrictEqual(o, current.occurrence));
  const usable = active && status === "confirmed" && !!inScope && Date.parse(current.occurrence.endsAt) > now.getTime();
  let next: "none" | "review" | "check_hold" | "reconcile" | "check_outcome" | "check_alternative" = "none";
  if (active) {
    if (status === "disputed" || (status === "confirmed" && !inScope) || history.length >= historyLimit) next = "review";
    else if (pending) next = pending.holdUntil && Date.parse(pending.holdUntil) > now.getTime() ? "check_hold" : "reconcile";
    else if (status === "reported" || (status === "confirmed" && !usable)) next = "check_outcome";
    else if (["expired", "declined", "missed", "not_collected"].includes(status))
      next = nextOccurrence(grant, history, now) ? "check_alternative" : "review";
  }
  return { status, usable, reminders: usable && next !== "review" && grant.actions.includes("remind"), next };
}
