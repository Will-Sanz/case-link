import { expect, it } from "vitest";
import { safeLocalStackOutput, startDisposableStack } from "./parent-local-stack.mjs";

it("keeps service progress while suppressing structured and tabular local credentials", () => {
  const output = safeLocalStackOutput(
    'Starting local services\n{"API_URL":"http://127.0.0.1:55321","SERVICE_ROLE_KEY":"private-canary"}\nSecret key: private-second-canary\npostgresql://postgres:private-third-canary@127.0.0.1:55322/postgres\nReady',
  );
  expect(output).toBe("Starting local services\nReady");
  expect(output).not.toContain("private-");
});
it("also suppresses unlabeled bearer and modern secret keys", () => {
  expect(
    safeLocalStackOutput(
      "eyJhbGci.fakepayload.fakesignature\nsb_secret_private-canary\nApplying migration safe.sql",
    ),
  ).toBe("Applying migration safe.sql");
});

it("retries only a throttled disposable startup, after cleanup, without logging credential output", async () => {
  const events: string[] = [];
  const start = () => {
    events.push("start");
    if (events.length === 1) throw { stderr: "error from registry: Rate exceeded\nSecret key: private-canary" };
  };
  await startDisposableStack(start, () => events.push("stop"), async (ms: number) => { events.push("wait " + ms); });
  expect(events).toEqual(["start", "stop", "wait 30000", "start"]);
});

it.each([["permission denied", 1], ["error from registry: Rate exceeded", 2]] as const)(
  "keeps platform failures fatal after %s", async (reason, attempts) => {
    let starts = 0;
    await expect(startDisposableStack(() => {
      starts++;
      throw { stderr: reason + "\nprivate-canary" };
    }, () => {}, async () => {})).rejects.toThrow(/^Disposable stack startup failed\.$/);
    expect(starts).toBe(attempts);
  },
);
