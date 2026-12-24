import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test, expect, onTestFinished } from "vitest";
import {
  reduceReservation, reservationView, type ReservationGrant, type ReservationState,
} from "./reservations";

// Test-only databases. The receiver knows only its slot and opaque operation
// reference. Reopen both files after a simulated crash to rule out memory-only recovery.
const at = "2027-01-08T12:00:00Z";
const now = new Date(at);
function scenario(need: ReservationGrant["need"], owner: string) {
  const occurrence: ReservationGrant["occurrences"][number] = {
    id: "last-place", startsAt: "2027-01-10T14:00:00Z", endsAt: "2027-01-10T15:00:00Z",
    mode: need === "food_now" ? "pickup" : "phone", timeZone: "America/New_York",
    language: "es", feeCents: 0,
  };
  const scope = { requestId: owner + "-request", subjectId: owner + "-adult", recipientId: need + "-host" };
  const grant: ReservationGrant = {
    ...scope, ownerId: owner, need, version: 1, status: "active",
    expiresAt: "2027-01-19T00:00:00Z", actions: ["reserve", "cancel", "report", "remind"],
    maxAttempts: 1, occurrences: [occurrence],
  };
  const base = { ...scope, operationId: "operation-" + owner, occurrenceId: occurrence.id, at };
  const command = { ...base, kind: "reserve", id: "start", grantVersion: 1 };
  const service = { kind: "service", id: "caselink" } as const;
  const provider = { kind: "provider", id: grant.recipientId } as const;
  const start = (state: ReservationState | null) =>
    reduceReservation({ state, grant, source: service, event: command, now });
  return { grant, occurrence, base, service, provider, command, start };
}

test.each(["food_now", "career_support"] as const)(
  "%s survives a commit with no reply and an unrelated household competing for the last place",
  need => {
    const directory = mkdtempSync(join(tmpdir(), "caselink-reservation-"));
    const journalPath = join(directory, "journal.sqlite");
    const providerPath = join(directory, "provider.sqlite");
    let journal = new DatabaseSync(journalPath);
    let host = new DatabaseSync(providerPath);
    onTestFinished(() => {
      journal.close();
      host.close();
      rmSync(directory, { recursive: true });
    });
    journal.exec("create table requests (id text primary key, snapshot text not null)");
    host.exec("create table places (slot text primary key, operation text unique, confirmation text unique)");
    host.prepare("insert into places(slot) values (?)").run("last-place");
    const first = scenario(need, "a"), other = scenario(need, "b");
    const load = (id: string): ReservationState => {
      const row = journal.prepare("select snapshot from requests where id=?").get(id);
      return JSON.parse(String(row?.snapshot));
    };
    const save = (s: ReservationState) => journal.prepare(
      "update requests set snapshot=? where id=?",
    ).run(JSON.stringify(s), s.grant.requestId);
    const claim = (s: ReservationState) => {
      const pending = s.pending!;
      return host.prepare("update places set operation=?, confirmation=? where slot=? and operation is null")
        .run(pending.operationId, "receipt-" + pending.operationId, pending.occurrence.id).changes;
    };
    // Two callers both saw an empty journal. Only the committed intent wins.
    const a = first.start(null), b = other.start(null);
    const insert = journal.prepare("insert into requests values (?,?) on conflict do nothing");
    expect(insert.run(a.grant.requestId, JSON.stringify(a)).changes).toBe(1);
    expect(insert.run(a.grant.requestId, JSON.stringify(first.start(null))).changes).toBe(0);
    expect(insert.run(b.grant.requestId, JSON.stringify(b)).changes).toBe(1);
    expect(claim(a)).toBe(1);
    expect(claim(b)).toBe(0);
    // The provider committed. No receipt has reached CaseLink.
    journal.close();
    host.close();
    journal = new DatabaseSync(journalPath);
    host = new DatabaseSync(providerPath);
    const recovered = load(a.grant.requestId);
    expect(first.start(recovered)).toBe(recovered);
    expect(reservationView({ state: recovered, grant: first.grant, now })).toMatchObject({
      next: "reconcile", reminders: false, usable: false,
    });
    const lookup = (operationId: string) =>
      host.prepare("select confirmation from places where operation=? and slot=?").get(operationId, "last-place");
    expect(lookup(other.base.operationId)).toBeUndefined();
    const reference = lookup(first.base.operationId)!.confirmation;
    const event = { ...first.base, id: "confirmed", kind: "confirmed", sequence: 1,
      reference, occurrence: first.occurrence };
    const accept = (state: ReservationState) =>
      reduceReservation({ state, grant: first.grant, now, source: first.provider, event });
    expect(() => accept(load(other.grant.requestId))).toThrow("reservation_scope");
    const confirmed = accept(recovered);
    save(confirmed);
    const replay = load(a.grant.requestId);
    expect(accept(replay)).toBe(replay);
    expect(reservationView({ state: replay, grant: first.grant, now })).toMatchObject({
      status: "confirmed", usable: true, reminders: true,
    });
    const denial = reduceReservation({
      state: load(other.grant.requestId), grant: other.grant, now, source: other.provider,
      event: { ...other.base, id: "full", kind: "declined", sequence: 1 },
    });
    expect(denial.current).toBeNull();
    expect(JSON.stringify(denial)).not.toContain(reference);
    const result = need === "food_now" ? "collected" : "attended";
    const outcomeAt = first.occurrence.endsAt;
    const outcome = reduceReservation({
      state: replay, grant: first.grant, now: new Date(outcomeAt), source: first.provider,
      event: { ...first.base, at: outcomeAt, id: "outcome", kind: result, sequence: 2, reference },
    });
    save(outcome);
    expect(load(a.grant.requestId).status).toBe(result);
    expect(host.prepare("select count(operation) as n from places").get()?.n).toBe(1);
  },
);
