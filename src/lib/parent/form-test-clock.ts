import { beforeAll, vi } from "vitest";

// The reviewed English and Spanish forms and food evidence overlap on this date.
export const fixtureFormTime = "2026-11-19T17:00:00Z";

/** Embedded PostgreSQL derives now() and clock_timestamp() from this process's Date. */
export function useFormFixtureClock() {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(fixtureFormTime) });
    return () => { vi.useRealTimers(); };
  });
}
