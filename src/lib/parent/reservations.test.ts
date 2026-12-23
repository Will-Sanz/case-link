import { describe, expect, it } from "vitest";
import { reduceReservation, reservationView, type ReservationGrant, type ReservationState } from "./reservations";

const at = "2027-01-08T12:00:00Z";
const now = new Date(at);
const first = { id: "slot-1", startsAt: "2027-01-10T14:00:00Z", endsAt: "2027-01-10T15:00:00Z",
  timeZone: "America/New_York", mode: "phone", language: "en", feeCents: 0 } as const;
const second = { ...first, id: "slot-2", startsAt: "2027-01-11T14:00:00Z", endsAt: "2027-01-11T15:00:00Z" };
const grant: ReservationGrant = {
  ownerId: "owner-1", subjectId: "adult-1", requestId: "request-1", recipientId: "host-1",
  need: "career_support", version: 1, status: "active", expiresAt: "2027-01-20T00:00:00Z",
  actions: ["reserve", "move", "cancel", "report", "remind"], maxAttempts: 3, occurrences: [first, second],
};
const distribution = { ...first, mode: "pickup" as const };
const food: ReservationGrant = { ...grant, need: "food_now", occurrences: [distribution] };
const service = { kind: "service", id: "caselink" } as const;
const provider = { kind: "provider", id: grant.recipientId } as const;
const parent = { kind: "parent", id: grant.ownerId } as const;
const base = { requestId: grant.requestId, subjectId: grant.subjectId, recipientId: grant.recipientId,
  occurrenceId: first.id, operationId: "op-1", at };
const reserve = { ...base, id: "reserve", kind: "reserve", grantVersion: 1 };
const accepted = { ...base, id: "confirmation", kind: "confirmed", sequence: 3, reference: "receipt-1", occurrence: first };
const ack = { ...base, id: "ack", kind: "acknowledged", sequence: 1 };
const move = { ...reserve, id: "move", operationId: "op-2", kind: "move", occurrenceId: second.id, reference: accepted.reference, atomic: true };
const cancel = { ...reserve, id: "cancel", operationId: "op-3", kind: "cancel", reference: accepted.reference };
const after = "2027-01-10T16:00:00Z";
const attended = { ...base, at: after, id: "report", kind: "attended", reference: accepted.reference };

function apply(state: ReservationState | null, event: unknown, source: Parameters<typeof reduceReservation>[0]["source"] = provider,
  authority = grant, clock = now) {
  return reduceReservation({ state, grant: authority, event, source, now: clock });
}
function start(authority = grant) { return apply(null, reserve, service, authority); }
function confirmed() { return apply(start(), accepted); }
const view = (state: ReservationState, clock = now, authority = grant) => reservationView({ state, now: clock, grant: authority });

describe("attributed reservation receipts", () => {
  it("reconciles a lost response on the original operation across restarts, exactly once", () => {
    const sent = start();
    const uncertain = apply(sent, { ...base, id: "lost", kind: "lost_reply" }, service);
    expect(uncertain).toMatchObject({ status: "unknown", current: null, pending: { operationId: "op-1" } });
    expect(view(uncertain).next).toBe("reconcile");
    expect(() => apply(uncertain, { ...reserve, id: "retry", operationId: "op-2", occurrenceId: second.id }, service)).toThrow();
    const saved = apply(JSON.parse(JSON.stringify(uncertain)), accepted);
    expect(saved).toMatchObject({ status: "confirmed", current: { reference: accepted.reference }, pending: null });
    expect(view(saved)).toMatchObject({ usable: true, reminders: true });
    expect(apply(saved, accepted)).toEqual(saved);
    expect(apply(saved, reserve, service)).toEqual(saved);
    expect(() => apply(saved, { ...accepted, reference: "forged" })).toThrow();
    expect(() => apply(saved, { ...accepted, id: "another", reference: "forged" })).toThrow();
    expect(uncertain.current).toBeNull();
  });
  it("separates receipt, hold, confirmation, expired windows and actual collection", () => {
    const received = apply(apply(start(food), ack, provider, food), { ...base, id: "received", kind: "received", sequence: 2 }, provider, food);
    expect(received).toMatchObject({ status: "received", current: null });
    const holdUntil = "2027-01-08T12:20:00Z";
    const held = apply(received, { ...base, id: "hold", kind: "held", sequence: 3, holdUntil }, provider, food);
    expect(view(held, now, food)).toMatchObject({ usable: false, next: "check_hold" });
    expect(view(held, new Date(holdUntil), food)).toMatchObject({ usable: false, next: "reconcile" });
    const allocated = apply(held, { ...accepted, occurrence: distribution, sequence: 5 }, provider, food);
    const delayed = apply(allocated, { ...ack, sequence: 4, id: "delayed" }, provider, food);
    expect(delayed.status).toBe("confirmed");
    expect(view(delayed, new Date(after), food)).toMatchObject({ usable: false, next: "check_outcome" });
    const collected = { ...attended, kind: "collected", sequence: 6 };
    expect(apply(delayed, collected, provider, food, new Date(after))).toMatchObject({ status: "collected" });
    expect(() => apply(delayed, { ...collected, kind: "attended" }, provider, food, new Date(after))).toThrow();
  });
  it("allows a new compatible time only after explicit noncommitment and within limits", () => {
    const denied = apply(start(), { ...base, kind: "declined", id: "no-slot", sequence: 2 });
    const next = { ...reserve, occurrenceId: second.id, id: "next", operationId: "op-2" };
    expect(apply(denied, next, service).pending?.occurrence.id).toBe(second.id);
    expect(() => apply(denied, next, service, { ...grant, maxAttempts: 1, version: 2 })).toThrow();
    expect(() => apply(denied, { ...next, grantVersion: 2 }, service, { ...grant, maxAttempts: 1, version: 2 })).toThrow();
    expect(() => apply(confirmed(), next, service)).toThrow();
    expect(() => apply(denied, { ...next, operationId: reserve.operationId }, service)).toThrow();
  });
  it("retains the old appointment until an atomic move is proven and fences late cancellations", () => {
    const ready = confirmed();
    expect(() => apply(ready, { ...move, atomic: false }, service)).toThrow();
    const requested = apply(ready, move, service);
    expect(requested.current?.reference).toBe(accepted.reference);
    const answer = { ...base, id: "move-reply", operationId: move.operationId, sequence: 1, occurrenceId: second.id };
    const declined = apply(requested, { ...answer, kind: "declined" });
    expect(declined).toMatchObject({ status: "confirmed", current: ready.current, pending: null });
    const moved = apply(requested, { ...answer, kind: "confirmed", reference: "receipt-2", occurrence: second });
    const late = apply(moved, { ...base, id: "old-cancel", kind: "cancelled", reference: accepted.reference, sequence: 4 });
    expect(late).toMatchObject({ status: "confirmed", current: { reference: "receipt-2", occurrence: second } });
    expect(late.history.length).toBe(5);
  });
  it("keeps cancellation pending until confirmed and never revives cancelled events", () => {
    const requested = apply(confirmed(), cancel, service);
    const waiting = apply(requested, { ...ack, operationId: cancel.operationId });
    expect(waiting.status).toBe("cancelling");
    expect(view(waiting)).toMatchObject({ usable: false, reminders: false, next: "reconcile" });
    const closed = apply(waiting, { ...base, id: "closed", operationId: cancel.operationId,
      kind: "cancelled", reference: accepted.reference, sequence: 2 });
    expect(closed).toMatchObject({ status: "cancelled", current: null, pending: null });
    expect(apply(closed, { ...accepted, id: "late", sequence: 2 }).status).toBe("cancelled");
    expect(() => apply(closed, { ...reserve, id: "again", operationId: "new" }, service)).toThrow();
  });
  it("accepts a verified host change only within exact terms and retires outdated instructions", () => {
    const change = { ...accepted, kind: "changed", id: "host-move", sequence: 4, occurrence: second,
      occurrenceId: second.id, previousReference: accepted.reference, reference: "receipt-2" };
    expect(apply(confirmed(), change).current?.occurrence).toEqual(second);
    expect(() => apply(confirmed(), { ...change, occurrence: { ...second, language: "es" } })).toThrow();
    expect(() => apply(confirmed(), { ...change, previousReference: "wrong" })).toThrow();
  });
  it("preserves parent reports, corroboration and discrepancies without declaring employment", () => {
    const reported = apply(confirmed(), attended, parent, grant, new Date(after));
    expect(reported.status).toBe("reported");
    const host = { ...attended, id: "host-report", sequence: 4 };
    const verified = apply(reported, host, provider, grant, new Date(after));
    expect(verified.status).toBe("attended");
    expect(verified.history.slice(-2).map((entry) => entry.source.kind)).toEqual(["parent", "provider"]);
    const disputed = apply(reported, { ...host, kind: "missed" }, provider, grant, new Date(after));
    expect(view(disputed, new Date(after))).toMatchObject({ status: "disputed", next: "review", usable: false });
    expect(() => apply(disputed, { ...reserve, id: "again", operationId: "new", occurrenceId: second.id }, service, grant, new Date(after))).toThrow();
  });
  it("permits a bounded rebooking after host-supported absence, not from a parent report alone", () => {
    const missed = { ...attended, kind: "missed" };
    const reported = apply(confirmed(), missed, parent, grant, new Date(after));
    const rebook = { ...reserve, id: "replacement", at: after, operationId: "next", occurrenceId: second.id };
    expect(() => apply(reported, rebook, service, grant, new Date(after))).toThrow();
    const closed = apply(reported, { ...missed, sequence: 4, id: "host-miss" }, provider, grant, new Date(after));
    expect(apply(closed, rebook, service, grant, new Date(after)).pending?.occurrence.id).toBe(second.id);
  });
});

describe("reservation authority", () => {
  it.each([
    { subjectId: "wrong" }, { requestId: "another" }, { recipientId: "elsewhere" },
    { operationId: "other" }, { occurrenceId: "unapproved" }, { id: "https://untrusted.example" },
    { at: after }, { sequence: 0 }, { privateNote: "do not store this" },
    { occurrence: { ...first, feeCents: 100 } }, { occurrence: { ...first, language: "es" } },
    { occurrence: { ...first, startsAt: "2027-01-10T14:30:00Z" } },
    { occurrence: { ...first, instructions: "untrusted.example" } },
  ])("rejects a receipt that fails binding or strict validation %j", (change) => {
    expect(() => apply(start(), { ...accepted, ...change })).toThrow(/^reservation_/);
  });
  it("checks the authenticated actor and immutable owner before every callback, replay and report", () => {
    const state = confirmed();
    for (const source of [parent, service, { ...provider, id: "other" }])
      expect(() => apply(state, accepted, source)).toThrow();
    expect(() => apply(state, accepted, provider, { ...grant, ownerId: "other" })).toThrow();
    expect(() => apply(state, { ...attended, at }, parent)).toThrow();
    expect(() => apply(state, { ...attended, reference: "wrong" }, parent, grant, new Date(after))).toThrow();
    expect(() => apply(state, { ...attended, kind: "collected" }, parent, grant, new Date(after))).toThrow();
    expect(() => apply(state, accepted, provider, food)).toThrow();
    expect(() => apply(start(), { ...ack, id: "service-spoof" }, service)).toThrow();
  });
  it("requires live exact rights, never interprets a stop as cancellation and limits late evidence", () => {
    const sent = start(), live = confirmed();
    for (const status of ["paused", "revoked"] as const) {
      const stopped = { ...grant, status };
      expect(() => apply(live, cancel, service, stopped)).toThrow();
      expect(() => apply(sent, accepted, provider, stopped)).toThrow();
      expect(view(live, now, stopped)).toMatchObject({ status: "confirmed", next: "none", reminders: false });
      const separate = { ...stopped, receiptUntil: "2027-01-09T00:00:00Z" };
      const historical = apply(sent, accepted, provider, separate);
      expect(view(historical, now, separate)).toMatchObject({ next: "none", reminders: false });
      expect(() => apply(sent, accepted, provider, separate, new Date(separate.receiptUntil))).toThrow();
    }
    expect(() => apply(live, move, service, { ...grant, actions: ["reserve"] })).toThrow();
    expect(() => apply(live, { ...cancel, grantVersion: 2 }, service)).toThrow();
    expect(() => apply(live, cancel, service, grant, new Date(grant.expiresAt))).toThrow();
    expect(() => apply(null, reserve, service, grant, new Date("invalid"))).toThrow();
    expect(() => apply(null, reserve, service, grant, new Date(first.startsAt))).toThrow();
  });
  it("requires an unambiguous instant and host zone, even when the hour repeats or does not exist", () => {
    const calendar = (startsAt: string, endsAt: string, timeZone = first.timeZone as string) => {
      const occurrence = { ...first, startsAt, endsAt, timeZone };
      return start({ ...grant, expiresAt: "2028-01-01T00:00:00Z", occurrences: [occurrence] });
    };
    const end = "2027-11-07T02:00:00-05:00";
    for (const offset of ["-04:00", "-05:00"])
      expect(calendar("2027-11-07T01:30:00" + offset, end).status).toBe("sending");
    expect(() => calendar("2027-11-07T01:30:00", end)).toThrow();
    expect(() => calendar("2027-03-14T02:30:00-05:00", "2027-03-14T03:45:00-04:00")).toThrow();
    expect(() => calendar(first.startsAt, first.endsAt, "invalid/zone")).toThrow();
  });
});

describe("reordered provider evidence and durable replay safety", () => {
  it("retains late authenticated cancellation before the corresponding confirmation and no stale pass", () => {
    const cancelled = apply(start(), { ...base, kind: "cancelled", reference: accepted.reference, id: "closed", sequence: 5 });
    const historical = apply(cancelled, accepted);
    expect(historical).toMatchObject({ current: null, pending: null, status: "cancelled" });
    expect(view(historical)).toMatchObject({ usable: false, reminders: false, next: "none" });
  });
  it("does not expose a superseded pass or silently close a contradictory commitment after a decline", () => {
    const declined = apply(start(), { ...base, kind: "declined", id: "decline", sequence: 1 });
    const backup = apply(declined, { ...reserve, occurrenceId: second.id, operationId: "op-2", id: "backup" }, service);
    const disputed = apply(backup, accepted);
    expect(view(disputed)).toMatchObject({ status: "disputed", usable: false, next: "review" });
    const other = apply(disputed, { ...accepted, id: "backup-confirmation", operationId: "op-2",
      occurrenceId: second.id, occurrence: second, reference: "other" });
    expect(view(other)).toMatchObject({ status: "disputed", reminders: false });
  });
  it("supports host read-back after callback and ignores a delayed release of the old host revision", () => {
    const readBack = apply(confirmed(), { ...accepted, id: "readback", sequence: 4 });
    expect(readBack.current?.reference).toBe(accepted.reference);
    const change = { ...accepted, kind: "changed", id: "host-move", sequence: 5, occurrence: second,
      occurrenceId: second.id, previousReference: accepted.reference, reference: "receipt-2" };
    const updated = apply(readBack, change);
    const old = { ...base, id: "release", reference: accepted.reference, sequence: 6, kind: "cancelled" };
    expect(apply(updated, old).current?.reference).toBe("receipt-2");
    expect(() => apply(updated, { ...old, reference: "wrong" })).toThrow();
    expect(() => apply(updated, { ...old, kind: "collected" })).toThrow();
  });
  it("links cancellation on the original operation as well as the cancellation request", () => {
    const waiting = apply(confirmed(), cancel, service);
    const cancelled = apply(waiting, { ...base, id: "released", kind: "cancelled", reference: accepted.reference, sequence: 4 });
    expect(cancelled).toMatchObject({ status: "cancelled", pending: null, current: null });
  });
  it("does not treat a revised scope as permission to issue instructions about old commitments", () => {
    const changed = { ...grant, version: 2, occurrences: [second] };
    const observed = apply(start(), accepted, provider, changed);
    expect(view(observed, now, changed)).toMatchObject({ status: "confirmed", next: "review", reminders: false, usable: false });
    expect(() => apply(observed, move, service)).toThrow();
    const silent: ReservationGrant = { ...grant, actions: ["reserve", "report"] };
    expect(view(apply(start(silent), accepted, provider, silent), now, silent).reminders).toBe(false);
  });
  it("retains original replay keys at capacity and blocks new work instead of evicting them", () => {
    let full = start();
    for (let sequence = 1; sequence <= 127; sequence++)
      full = apply(full, { ...ack, sequence, id: "ack-" + sequence });
    expect(full.history).toHaveLength(128);
    expect(apply(full, reserve, service)).toEqual(full);
    expect(() => apply(full, { ...accepted, sequence: 128 })).toThrow("reservation_history_full");
  });
});

describe("exact opportunity and action limits", () => {
  it("attempts the selected window before permitted backups and never repeats a declined one", () => {
    expect(() => apply(null, { ...reserve, occurrenceId: second.id }, service)).toThrow();
    const denied = apply(start(), { ...base, id: "declined", sequence: 1, kind: "declined" });
    expect(view(denied).next).toBe("check_alternative");
    expect(() => apply(denied, { ...reserve, id: "retry", operationId: "retry" }, service)).toThrow();
    const limit = { ...grant, maxAttempts: 1 };
    const last = apply(start(limit), { ...base, id: "declined", sequence: 1, kind: "declined" }, provider, limit);
    expect(view(last, now, limit).next).toBe("review");
  });
  it("requires the current occurrence in scope to release or move an existing commitment", () => {
    const replacement = { ...grant, version: 2, occurrences: [second] };
    for (const command of [cancel, move])
      expect(() => apply(confirmed(), { ...command, grantVersion: 2 }, service, replacement)).toThrow();
  });
  it("does not downgrade a hold to a late acknowledgment carrying a higher sequence", () => {
    const held = apply(start(), { ...base, kind: "held", id: "held", sequence: 1, holdUntil: "2027-01-08T12:15:00Z" });
    const later = apply(held, { ...ack, sequence: 2 });
    expect(later.status).toBe("held");
    expect(view(later)).toMatchObject({ next: "check_hold" });
  });
  it("releases an expired food hold before seeking the next authorized distribution", () => {
    const alternative = { ...second, mode: "pickup" as const };
    const permit = { ...food, occurrences: [distribution, alternative] };
    const held = apply(start(permit), { ...base, kind: "held", id: "held", sequence: 1, holdUntil: "2027-01-08T12:15:00Z" }, provider, permit);
    const expiredAt = "2027-01-08T12:16:00Z";
    const released = apply(held, { ...base, kind: "expired", id: "no-longer-held", sequence: 2, at: expiredAt }, provider, permit, new Date(expiredAt));
    const next = apply(released, { ...reserve, at: expiredAt, operationId: "backup", id: "next", occurrenceId: second.id }, service, permit, new Date(expiredAt));
    expect(next).toMatchObject({ current: null, pending: { occurrence: alternative }, status: "sending" });
  });
});

describe("post-closure evidence", () => {
  it("keeps a report disagreeing with a cancelled commitment in dispute", () => {
    const cancelled = apply(confirmed(), { ...base, kind: "cancelled", id: "closed", sequence: 5, reference: accepted.reference });
    const reported = apply(cancelled, attended, parent, grant, new Date(after));
    expect(view(reported, new Date(after))).toMatchObject({ status: "disputed", next: "review", usable: false });
  });
  it("discards local commands prepared before the previous attempt was resolved", () => {
    const time = new Date("2027-01-08T12:01:00Z");
    const declined = apply(start(), { ...base, kind: "declined", sequence: 1, id: "lost-slot" }, provider, grant, time);
    const outdated = { ...reserve, id: "backup", operationId: "new", occurrenceId: second.id };
    expect(() => apply(declined, outdated, service, grant, time)).toThrow();
    expect(apply(declined, { ...outdated, at: time.toISOString() }, service, grant, time).status).toBe("sending");
  });
});
