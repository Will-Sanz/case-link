import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { verifyPublicServices } from "./public-services.mjs";
import * as household from "../../scripts/parent-household-rehearsal.ts";
import * as fixtures from "../../src/lib/parent/test-fixtures.ts";
import * as planning from "../../src/lib/parent/planning.ts";
const { fixtureRequest, fixtureIntake, fixtureMandate, fixtureNow } =
  fixtures.default ?? fixtures;
const { buildSupportPlan, requiredActions } = planning.default ?? planning;
const origin = process.env.PARENT_TEST_ORIGIN ?? "http://127.0.0.1:3200",
  directory = "tmp/parent-verification/production-ux";
assert.ok(["127.0.0.1", "localhost"].includes(new URL(origin).hostname), "UX verification is local and synthetic only.");
mkdirSync(directory, { recursive: true });
const intake = fixtureIntake({ accountAuthority: "not_sure" }),
  mandate = fixtureMandate();
const request = fixtureRequest({
  intake,
  mandate,
  plan: buildSupportPlan(fixtureRequest({ intake, mandate }), fixtureNow),
  required_actions: [...requiredActions(intake, mandate), {
    id: "synthetic-amount", need: "electricity", reason: "missing_fact", resolver: "parent",
    field: "amountDue", title: "Electric bill amount due",
    explanation: "Synthetic factual question for this interaction check, not a live provider requirement.",
  }],
  events: [],
  documents: [],
});
const savedProgress = {
  state: "needs_parent",
  summary:
    "Your answer is needed for the electric account. Other recorded work remains separate.",
  updatedAt: fixtureNow.toISOString(),
  nextRunAt: null,
  canContinueAfterClosing: false,
};
const answeredConversation = {
  available: true,
  unavailableReason: null,
  historyLimited: false,
  messages: [
    {
      id: "synthetic-question",
      question: "Has an application been sent?",
      status: "answered",
      error: null,
      created_at: fixtureNow.toISOString(),
      updated_at: fixtureNow.toISOString(),
      answer: {
        intro: "No application has been sent for this request.",
        paragraphs: [
          {
            text: "An answer about your utility account is still needed. Your food options are recorded separately.",
            sourceLabel: "Your saved request",
            recordedAt: fixtureNow.toISOString(),
          },
        ],
        actionIds: [],
      },
    },
  ],
};
const browser = await chromium.launch({ headless: true }),
  results = [],
  deletionResults = [];
async function capture(page, name, label, target) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  });
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => resolve())),
  );
  const file = `${directory}/${name}-${label}.png`;
  // Chromium can stitch the offscreen fixed skip link into tall captures.
  const captureStyle =
    'a[href="#main-content"]:not(:focus) { visibility: hidden !important; }';
  if (target) await target.screenshot({ path: file, style: captureStyle });
  else
    await page.screenshot({
      path: file,
      fullPage: true,
      style: captureStyle,
    });
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  await page.waitForFunction(() => document.title.trim().length > 0);
  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  results.push({
    viewport: name,
    state: label,
    file,
    overflow,
    violations: axe.violations.map((item) => ({
      id: item.id,
      nodes: item.nodes.map((node) => node.target),
    })),
  });
}
try {
  const blank = await (household.default ?? household).verifyHouseholdRehearsal(browser);
  writeFileSync(directory + "/public-blank-household.png", blank, { mode: 0o600 });
  await verifyPublicServices(browser, origin, capture);
  for (const [name, width, height] of [
    ["laptop", 1440, 1000],
    ["phone", 390, 844],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    let rejectAnswer = false,
      activeRequest = request,
      assistantConversation = answeredConversation,
      receiptReads = 0;
    const ownerId = "11111111-1111-4111-8111-111111111111", receipts = new Map(), answerAttempts = [];
    await page.route("**/api/parent/**", async (route) => {
      const url = new URL(route.request().url()),
        method = route.request().method();
      let status = 200,
        body = { ok: true, request: activeRequest, progress: savedProgress, reviewedProgramIds: activeRequest.mandate.recipientIds };
      if (url.pathname === `/api/parent/requests/${request.id}` && method === "GET" && url.searchParams.has("updateKey")) {
        const key = url.searchParams.get("updateKey");
        assert.match(key, /^[0-9a-f-]{36}$/i);
        const receipt = receipts.get(key)?.receipt ?? null;
        if (receipt) receiptReads++;
        body = { ok: true, request: activeRequest, update: { ownerId, receipt,
          issuedAt: receipt ? null : new Date().toISOString(),
          expiresAt: receipt ? null : new Date(Date.now() + 86400000).toISOString() } };
      } else if (url.pathname.endsWith("/account"))
        body = {
          ok: true,
          account: {
            id: "11111111-1111-4111-8111-111111111111",
            email: "family@example.test",
            preferences: {
              contactPreference: "in_app",
              language: "en",
              quietHoursStart: 19,
              quietHoursEnd: 9,
            },
          },
        };
      else if (url.pathname === "/api/parent/requests" && method === "GET")
        body = { ok: true, requests: [activeRequest] };
      else if (url.pathname.endsWith("/authorization-window"))
        body = {
          ok: true,
          authorization: {
            issuedAt: "2026-10-26T12:00:00.000Z",
            expiresAt: "2026-11-25T12:00:00.000Z",
          },
        };
      else if (url.pathname.endsWith("/capabilities"))
        body = {
          ok: true,
          capabilities: [
            { programId: "philly-food", enabled: true, actions: ["share"] },
            { programId: "peco-cap", enabled: true, actions: ["submit"] },
          ],
        };
      else if (url.pathname.endsWith("/food-assessment") && method === "POST") {
        assert.deepEqual(route.request().postDataJSON().needs, ["food_now"]);
        body = { ok: true, ownerId, candidates: [{ need: "food_now", reason: "immediate",
          programs: [{ programId: "philly-food", actions: [] }] }] };
      }
      else if (url.pathname.endsWith("/food-sites"))
        body = {
          ok: true,
          sites: [],
          checkedAt: fixtureNow.toISOString(),
          sourceUrl: "https://www.phila.gov/food/",
          availability: "city_listed_unconfirmed",
          moreSitesAvailable: false,
        };
      else if (url.pathname.endsWith("/partners"))
        body = { ok: true, partners: [] };
      else if (url.pathname.endsWith("/browser"))
        body = {
          ok: true,
          available: false,
          reason:
            "The synthetic browser fixture has no application connection. No application is being filled or submitted.",
          session: null,
        };
      else if (url.pathname.endsWith("/assistant")) {
        if (method === "POST") {
          const submitted = route.request().postDataJSON();
          assert.equal(submitted.consented, true);
          assistantConversation = {
            ...assistantConversation,
            messages: [
              ...assistantConversation.messages,
              {
                id: "synthetic-pending",
                question: submitted.question,
                status: "queued",
                answer: null,
                error: null,
                created_at: fixtureNow.toISOString(),
                updated_at: fixtureNow.toISOString(),
              },
            ],
          };
          body = { ok: true, id: "synthetic-pending" };
          status = 202;
        } else if (method === "DELETE") {
          assert.equal(
            route.request().postDataJSON().messageId,
            "synthetic-pending",
          );
          assistantConversation = {
            ...assistantConversation,
            messages: assistantConversation.messages.map((message) =>
              message.id === "synthetic-pending"
                ? {
                    ...message,
                    status: "failed",
                    error: "You cancelled this question.",
                  }
                : message,
            ),
          };
          body = { ok: true };
        } else body = { ok: true, ...assistantConversation };
      } else if (url.pathname.endsWith("/operations"))
        body = { ok: true, operations: [], historyLimited: false };
      else if (url.pathname.endsWith("/requests") && method === "GET")
        body = {
          ok: true,
          requests: [activeRequest],
          progress: { [activeRequest.id]: savedProgress },
        };
      else if (url.pathname.endsWith("/auth")) {
        body = { ok: true };
        if (
          ["verify_code", "sign_in"].includes(
            route.request().postDataJSON().action,
          )
        ) {
          status = 400;
          body = {
            ok: false,
            error:
              route.request().postDataJSON().action === "verify_code"
                ? "That code expired. Request a new one."
                : "Check your email and password, then try again.",
          };
        }
      } else if (method === "POST" && route.request().postDataJSON().action === "answer_facts") {
        const payload = route.request().postDataJSON(), key = route.request().headers()["idempotency-key"];
        assert.match(key, /^[0-9a-f-]{36}$/i);
        answerAttempts.push({ key, body: route.request().postData(), version: payload.version });
        const known = receipts.get(key);
        if (known) {
          assert.equal(known.body, route.request().postData());
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, update: { ownerId, receipt: known.receipt } }) });
        }
        assert.equal(payload.version, activeRequest.version);
        assert.equal(payload.answers.length, 2);
        assert.ok(payload.answers.some((answer) => answer.field === "accountAuthority" && answer.value === "self"));
        assert.ok(payload.answers.some((answer) => answer.field === "amountDue" && answer.value === 45));
        if (rejectAnswer) {
          status = 409;
          body = { ok: false, error: "This request changed. Refresh it before saving your answer." };
        } else {
          activeRequest = { ...activeRequest, version: activeRequest.version + 2,
            required_actions: activeRequest.required_actions.map((action) =>
              payload.answers.some((answer) => answer.need === action.need && answer.field === action.field)
                ? { ...action, resolved: true } : action),
          };
          const receipt = { id: randomUUID(), key, requestId: activeRequest.id, action: payload.action,
            baseVersion: payload.version, resultVersion: activeRequest.version, recordedAt: new Date().toISOString() };
          receipts.set(key, { body: route.request().postData(), receipt });
          body = { ok: true, update: { ownerId, receipt } };
        }
      } else if (method === "POST" && rejectAnswer) {
        status = 409;
        body = {
          ok: false,
          error: "This request changed. Refresh it before saving your answer.",
        };
      }
      await route.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    const snapshot = (label, target) => capture(page, name, label, target);
    await page.goto(origin, { waitUntil: "networkidle" });
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("href")),
      "#main-content",
    );
    await page.keyboard.press("Enter");
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "main-content",
    );
    await snapshot("home");
    await page.goto(`${origin}/get-support`, {
      waitUntil: "networkidle",
    });
    await snapshot("start");
    await page.getByRole("radio", { name: "Yes", exact: true }).check();
    await page.getByLabel("ZIP code", { exact: true }).fill("19129");
    await page.getByRole("button", { name: "Find support", exact: true }).click();
    await page.getByRole("button", { name: "Food or SNAP", exact: true }).click();
    await page.locator('#food-guide-enough input[value="no"]').check();
    await page.getByRole("button", { name: "See my options", exact: true }).click();
    await page.getByRole("button", { name: "Food for now", exact: true }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "See other support options", exact: true }).click();
    await page.getByRole("button", { name: "Back to Get support", exact: true }).click();
    await page.getByLabel("ZIP code", { exact: true }).fill("19104");
    await page.getByRole("button", { name: "Find support", exact: true }).click();
    await page.getByRole("button", { name: "Food or SNAP", exact: true }).click();
    await page.getByRole("button", { name: "See my options", exact: true }).click();
    await page.getByRole("button", { name: "Food for now", exact: true }).click();
    assert.equal(await page.getByLabel("Household ZIP code").inputValue(), "19104");
    assert.equal(await page.getByLabel("Electric bill", { exact: true }).count(), 0);
    await page.getByLabel(/18 or older/).check();
    const zipBox = await page.getByLabel("Household ZIP code").boundingBox();
    assert.ok(zipBox && zipBox.height >= 48, "The ZIP field must have a usable target height.");
    await snapshot("details");
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await page.getByRole("checkbox", { name: /^I authorize research and preparation only/ }).waitFor();
    await snapshot("permission-review");
    await page.goto(`${origin}/support/${request.id}`, {
      waitUntil: "networkidle",
    });
    await snapshot("support-detail");
    const launcher = page.getByRole("button", {
      name: "Ask CaseLink for assistance",
    });
    await launcher.click();
    const chat = page.getByRole("dialog", {
      name: "Ask CaseLink",
      exact: true,
    });
    await chat.waitFor();
    await page
      .getByText("No application has been sent for this request.", {
        exact: true,
      })
      .waitFor();
    const question = chat.getByLabel("Your question about this request");
    await question.fill("A draft about this request");
    await page.keyboard.press("Escape");
    assert.equal(
      await chat.isVisible(),
      false,
      "Escape must minimize the chat.",
    );
    assert.equal(
      await launcher.evaluate((element) => document.activeElement === element),
      true,
      "Minimizing chat must return focus to its launcher.",
    );
    await launcher.click();
    assert.equal(
      await question.inputValue(),
      "A draft about this request",
      "Minimizing must preserve the unsent draft.",
    );
    assert.equal(await chat.getByRole("checkbox").count(), 0);
    await chat.getByText(/By sending, you agree/).waitFor();
    assert.equal(await chat.getByRole("combobox").inputValue(), request.id);
    if (width < 600) {
      await chat.getByRole("button", { name: "Minimize chat" }).focus();
      await page.keyboard.press("Shift+Tab");
      assert.equal(
        await chat.evaluate((element) =>
          element.contains(document.activeElement),
        ),
        true,
        "Phone chat must retain keyboard focus inside its native modal.",
      );
      await page.setViewportSize({ width, height: 480 });
      await page.waitForFunction(() => {
        const bounds = document
          .querySelector("#caselink-assistant")
          ?.getBoundingClientRect();
        return (
          bounds && bounds.y >= 0 && bounds.bottom <= window.innerHeight + 1
        );
      });
      const compactBounds = await chat.boundingBox();
      assert.ok(
        compactBounds &&
          compactBounds.y >= 0 &&
          compactBounds.y + compactBounds.height <= 481,
        "The phone chat must fit the shortened viewport without covering its close control.",
      );
      await page.setViewportSize({ width, height });
    }
    await snapshot("assistant-answer", chat);
    await page
      .getByLabel("Your question about this request")
      .fill("What happens next?");
    await chat.getByRole("button", { name: "Send", exact: true }).click();
    await page
      .getByText("Question saved. Waiting for the assistant to begin.")
      .waitFor();
    await page.waitForFunction(() => {
      const history = document.querySelector(
        'ol[aria-label="Conversation about this request"]',
      );
      return (
        history &&
        history.scrollHeight - history.scrollTop - history.clientHeight < 2
      );
    });
    await snapshot(
      "assistant-queued",
      page.getByRole("dialog", { name: "Ask CaseLink", exact: true }),
    );
    await page
      .getByRole("button", { name: "Cancel question", exact: true })
      .click();
    await page.getByText("You cancelled this question.").waitFor();
    await snapshot(
      "assistant-cancelled",
      page.getByRole("dialog", { name: "Ask CaseLink", exact: true }),
    );
    assistantConversation = {
      ...answeredConversation,
      messages: [
        {
          ...answeredConversation.messages[0],
          answer: {
            ...answeredConversation.messages[0].answer,
            paragraphs: [
              {
                text: "Earlier recorded context remains available for review. ".repeat(
                  40,
                ),
                sourceLabel: "Synthetic request history",
              },
            ],
          },
        },
        {
          ...answeredConversation.messages[0],
          id: "synthetic-long-history",
          question: "Latest history question",
          status: "queued",
          answer: null,
        },
      ],
    };
    await page
      .getByRole("button", { name: "Refresh assistant conversation" })
      .click();
    await page.getByText("Latest history question").waitFor();
    await page.waitForFunction(() => {
      const history = document.querySelector(
        'ol[aria-label="Conversation about this request"]',
      );
      return (
        history &&
        history.scrollHeight > history.clientHeight &&
        history.scrollHeight - history.scrollTop - history.clientHeight < 2
      );
    });
    const history = page.getByRole("list", {
      name: "Conversation about this request",
    });
    await history.evaluate((element) => {
      element.scrollTop = 0;
      element.dispatchEvent(new Event("scroll"));
    });
    const historyReload = page.waitForResponse(
      (response) =>
        response.url().endsWith("/assistant") &&
        response.request().method() === "GET",
    );
    await page
      .getByRole("button", { name: "Refresh assistant conversation" })
      .click();
    await historyReload;
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    assert.equal(
      await history.evaluate((element) => element.scrollTop),
      0,
      "Refreshing must preserve a parent reading earlier answers.",
    );
    assistantConversation = {
      ...answeredConversation,
      available: false,
      unavailableReason:
        "An active assistant connection is unavailable. No new question will be sent.",
    };
    await page
      .getByRole("button", { name: "Refresh assistant conversation" })
      .click();
    await page
      .getByText(
        "An active assistant connection is unavailable. No new question will be sent.",
      )
      .waitFor();
    await snapshot(
      "assistant-offline",
      page.getByRole("dialog", { name: "Ask CaseLink", exact: true }),
    );
    await chat.getByRole("button", { name: "Minimize chat" }).click();
    assert.equal(
      await chat.isVisible(),
      false,
      "Close chat before returning to the application controls.",
    );
    const checklist = page.getByRole("navigation", { name: "Your application checklist" });
    await checklist.getByRole("link", { name: /Your next steps/ }).click();
    rejectAnswer = true;
    await page
      .getByLabel("How are you connected to the account?")
      .selectOption("self");
    await page.locator("#answer-synthetic-amount").fill("45");
    await page
      .getByRole("button", { name: "Save all answers and continue", exact: true })
      .click();
    await page.getByRole("main").getByRole("alert").waitFor();
    assert.equal(answerAttempts.length, 1, "The intended conflict must come from the answer POST, after owned preflight.");
    assert.equal(receipts.size, 0, "A rejected answer must not create a receipt.");
    await snapshot("answer-error");
    rejectAnswer = false;
    activeRequest = { ...request, version: 2 };
    await page.getByRole("button", { name: "Review latest questions" }).click();
    await page.getByText(/latest saved answers and questions are loaded/).waitFor();
    await snapshot("answer-recovered");
    await page.getByLabel("How are you connected to the account?").selectOption("self");
    await page.locator("#answer-synthetic-amount").fill("45");
    await page.getByRole("button", { name: "Save all answers and continue", exact: true }).click();
    await page.getByText("All your answers are saved. Permitted work can continue.").waitFor();
    assert.deepEqual(answerAttempts.map(attempt => attempt.version), [1, 2]);
    assert.notEqual(answerAttempts[0].key, answerAttempts[1].key, "Reviewed newer questions start a distinct accepted update.");
    assert.equal(receipts.size, 1);
    assert.ok(receiptReads > 0, "Show success only after the owned saved receipt is read back.");
    assert.equal(await page.getByRole("button", { name: "Save all answers and continue", exact: true }).count(), 0);
    await snapshot("answers-saved");
    await checklist.getByRole("link", { name: /Details & controls/ }).click();
    await page
      .getByRole("button", { name: "Change or renew permission" })
      .click();
    await snapshot(
      "permission-editor",
      page
        .getByRole("heading", { name: "Your permission", exact: true })
        .locator(".."),
    );
    await checklist.getByRole("link", { name: /Your documents/ }).click();
    await page
      .getByText("Add a document or take a photo", { exact: true })
      .click();
    await snapshot(
      "document-consent",
      page.getByRole("heading", { name: "Bills & documents" }).locator(".."),
    );
    const combinedIntake = fixtureIntake({
        needs: ["electricity", "gas"],
        accountAuthority: "not_sure",
      }),
      combinedMandate = fixtureMandate({
        recipientIds: ["peco-cap", "pgw-crp"],
      });
    activeRequest = fixtureRequest({
      intake: combinedIntake,
      mandate: combinedMandate,
      plan: buildSupportPlan(fixtureRequest({ intake: combinedIntake, mandate: combinedMandate }), fixtureNow),
      required_actions: [
        ...combinedIntake.needs.map((need) => ({
          id: `authority-${need}`,
          need,
          reason: "missing_fact",
          resolver: "parent",
          field: "accountAuthority",
          title: "Can you act for this utility account?",
          explanation: "Your answer applies only to this utility account.",
        })),
        ...requiredActions(combinedIntake, combinedMandate).filter(
          (action) => action.resolver === "operator",
        ),
      ],
      documents: [],
      events: [],
    });
    await page.goto(`${origin}/support/${request.id}`, {
      waitUntil: "networkidle",
    });
    await checklist.getByRole("link", { name: /Your next steps/ }).click();
    assert.equal(
      await page
        .getByRole("region", {
          name: /bill Can you act for this utility account/,
        })
        .count(),
      2,
    );
    await snapshot("combined-accounts");
    activeRequest = {
      ...activeRequest,
      required_actions: [
        {
          id: "missing-scope",
          need: "electricity",
          reason: "expanded_permission",
          resolver: "parent",
          title: "Allow required income information",
          explanation:
            "This named program requires income information. Review your permission before it is used.",
        },
      ],
    };
    await page.reload({ waitUntil: "networkidle" });
    await page
      .getByRole("link", { name: "Review permission", exact: true })
      .click();
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("type")),
      "checkbox",
    );
    await snapshot(
      "permission-handoff",
      page
        .getByRole("heading", { name: "Your permission", exact: true })
        .locator(".."),
    );
    activeRequest = request;
    await page.goto(`${origin}/account`, { waitUntil: "networkidle" });
    await snapshot("account");
    await page.goto(`${origin}/sign-in`, { waitUntil: "networkidle" });
    await page.getByLabel("Your email address").fill("family@example.test");
    const codeOption = page.getByRole("button", {
      name: "Use an email code instead",
    });
    if (await codeOption.count()) {
      await codeOption.click();
      await page.getByRole("button", { name: "Email me a code" }).click();
      await page.getByLabel("Email code").fill("123456");
    } else {
      await page
        .getByLabel("Password", { exact: true })
        .fill("synthetic-wrong-password");
    }
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await page.getByRole("main").getByRole("alert").waitFor();
    await snapshot("sign-in-recovery");

    // This journey uses only synthetic rights API replies; it does not authenticate or erase real data.
    const deletionOwner = "11111111-1111-4111-8111-111111111111";
    const rightsCalls = [], outsideOrigins = [];
    let rightsSignedIn = false, deletionRecorded = false, deletionReply;
    let recoveryChecked = false;
    const localOnly = async (route) => {
      const requestedOrigin = new URL(route.request().url()).origin;
      if (requestedOrigin !== new URL(origin).origin) {
        outsideOrigins.push(requestedOrigin);
        await route.abort();
      } else await route.fallback();
    };
    const deletionRoute = async (route) => {
      const path = new URL(route.request().url()).pathname, method = route.request().method();
      const payload = method === "POST" ? route.request().postDataJSON() : null;
      rightsCalls.push({ path, method, ...(payload ? { action: payload.action } : {}) });
      let status = 200, body;
      if (path === "/api/parent/account" && method === "GET") {
        status = 503; body = { ok: false, error: "Synthetic processing closure: support work is closed." };
      } else if (path === "/api/parent/account/deletion" && method === "GET") {
        status = rightsSignedIn ? 200 : 401;
        body = rightsSignedIn ? { ok: true, ownerId: deletionOwner, status: deletionRecorded ? "deletion_requested" : "active" }
          : { ok: false, error: "Sign in again." };
      } else if (path === "/api/parent/auth" && method === "POST") {
        if (payload.action === "sign_in_for_deletion") {
          assert.deepEqual(payload, { action: "sign_in_for_deletion", email: "family@example.test", password: "synthetic-deletion-password" });
          rightsSignedIn = true;
        } else {
          assert.deepEqual(payload, { action: "sign_out" });
          assert.equal(deletionRecorded, true, "A rejected deletion must not sign out.");
          rightsSignedIn = false;
        }
        body = { ok: true };
      } else if (path === "/api/parent/account" && method === "POST") {
        assert.equal(rightsSignedIn, true);
        assert.equal(deletionRecorded, false, "Recorded deletion must not be submitted again.");
        assert.deepEqual(payload, { action: "delete", confirmation: "DELETE", expectedOwnerId: deletionOwner });
        assert.ok(deletionReply);
        const reply = deletionReply; deletionReply = undefined;
        await route.fulfill(await reply);
        return; // The browser check releases this reply only after collapsing the pending form.
      } else assert.fail(`Unexpected rights API request: ${method} ${path}`);
      await route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    };
    await page.route("**/api/parent/**", deletionRoute);
    await page.route("**/*", localOnly);
    try {
      async function signInForDeletion() {
        const link = page.getByRole("link", { name: "Sign in for deletion", exact: true });
        await link.waitFor(); assert.equal(await link.getAttribute("href"), "/sign-in?purpose=delete-parent-data");
        await link.focus(); await page.keyboard.press("Enter");
        await page.waitForURL(new URL("/sign-in?purpose=delete-parent-data", origin).href);
        await page.getByRole("heading", { name: "Sign in to manage deletion" }).waitFor();
        assert.equal(await page.getByRole("button", { name: "Use an email code instead" }).count(), 0);
        assert.equal(await page.getByLabel("Email code", { exact: true }).count(), 0);
        const recovery = page.getByRole("link", { name: "Forgot your password?", exact: true });
        if (process.env.CASELINK_PARENT_ACCOUNT_MODE === "existing") assert.equal(await recovery.count(), 1, "Existing-account runtime must expose its original recovery link.");
        if (await recovery.count()) {
          assert.equal(await recovery.getAttribute("href"), "https://www.thecaselink.com/forgot-password");
          await page.getByText("Reset on the existing CaseLink site, then return here to sign in.", { exact: false }).waitFor();
          recoveryChecked = true; // Inspect only: never navigate to or invoke account recovery.
        }
        await snapshot(deletionRecorded ? "deletion-return-password-sign-in" : "deletion-password-sign-in");
        const email = page.getByLabel("Your email address"), password = page.getByLabel("Password", { exact: true });
        await email.fill("family@example.test"); await email.focus(); await page.keyboard.press("Tab");
        assert.equal(await password.evaluate(element => document.activeElement === element), true);
        await password.fill("synthetic-deletion-password");
        await page.getByRole("button", { name: "Sign in", exact: true }).focus(); await page.keyboard.press("Enter");
        await page.waitForURL(new URL("/account?delete=1", origin).href);
      }
      await page.goto(`${origin}/account`, { waitUntil: "networkidle" });
      await page.getByRole("link", { name: "Sign in for deletion", exact: true }).waitFor();
      await snapshot("deletion-processing-closed");
      await signInForDeletion();
      const confirmation = page.getByLabel("Type DELETE to confirm");
      await confirmation.waitFor();
      assert.equal(await page.getByRole("link", { name: "Download my information" }).count(), 0);
      assert.equal(await page.getByLabel("Support updates", { exact: true }).count(), 0);
      await snapshot("deletion-confirmation");
      for (const status of [409, 500, 200]) {
        let releaseReply;
        deletionReply = new Promise(resolve => { releaseReply = resolve; });
        const delivered = page.waitForResponse(response => new URL(response.url()).pathname === "/api/parent/account" && response.request().method() === "POST");
        void delivered.catch(() => {});
        await confirmation.fill("DELETE");
        await page.getByRole("button", { name: "Delete parent-support data & stop work", exact: true }).focus();
        await page.keyboard.press("Enter");
        await page.getByRole("button", { name: "Recording deletion…", exact: true }).waitFor();
        const summary = page.locator("summary").filter({ hasText: "Delete my parent-support data & stop future work" });
        await summary.focus(); await page.keyboard.press("Enter");
        assert.equal(await summary.evaluate(element => element.closest("details").open), false);
        if (status === 409) await snapshot("deletion-pending-collapsed");
        const error = status === 409 ? "Your signed-in account changed. Reload before confirming deletion."
          : "We couldn’t record your deletion request. Please try again.";
        const signedOut = status === 200 ? page.waitForResponse(response => new URL(response.url()).pathname === "/api/parent/auth"
          && response.request().method() === "POST" && response.request().postDataJSON().action === "sign_out") : null;
        if (status === 200) deletionRecorded = true;
        releaseReply({ status, contentType: "application/json", body: JSON.stringify(status === 200 ? { ok: true } : { ok: false, error }) });
        assert.equal((await delivered).status(), status);
        if (signedOut) await signedOut;
        if (status !== 200) {
          const alert = page.getByRole("main").getByRole("alert"); await alert.waitFor();
          assert.equal(await alert.innerText(), error); assert.equal(await alert.isVisible(), true);
          assert.equal(await alert.evaluate(element => element.closest("details") === null), true);
          assert.equal(await summary.evaluate(element => element.closest("details").open), false);
          assert.equal(await page.getByRole("heading", { name: "Your deletion request is recorded" }).count(), 0);
          assert.equal(rightsCalls.filter(call => call.action === "sign_out").length, 0);
          await snapshot(`deletion-rejected-${status}`);
          await page.reload({ waitUntil: "networkidle" }); await confirmation.waitFor();
          assert.equal(await confirmation.inputValue(), "", "Reload requires a fresh deletion confirmation.");
        }
      }
      const recorded = page.getByRole("heading", { name: "Your deletion request is recorded" });
      await recorded.waitFor();
      await page.waitForFunction(() => document.activeElement?.textContent === "Your deletion request is recorded");
      await page.getByText(/Private files and eligible parent records enter the deletion process/).waitFor();
      assert.equal(rightsCalls.filter(call => call.action === "sign_out").length, 1);
      await snapshot("deletion-recorded");
      await page.getByRole("link", { name: "Return home", exact: true }).focus(); await page.keyboard.press("Enter");
      await page.waitForURL(new URL("/", origin).href);
      await page.goto(`${origin}/account?delete=1`, { waitUntil: "networkidle" });
      await signInForDeletion(); await recorded.waitFor();
      await page.reload({ waitUntil: "networkidle" }); await recorded.waitFor();
      assert.equal(await confirmation.count(), 0);
      assert.equal(rightsCalls.filter(call => call.action === "delete").length, 3);
      assert.equal(rightsCalls.filter(call => call.action === "sign_in_for_deletion").length, 2);
      assert.equal(rightsCalls.filter(call => call.action === "sign_out").length, 1);
      assert.equal(rightsCalls.filter(call => call.path === "/api/parent/account" && call.method === "GET").length, 1);
      await snapshot("deletion-recorded-reload");
      assert.deepEqual(outsideOrigins, []);
      deletionResults.push({ viewport: name, api: "explicitly synthetic; no actual authentication or erasure", recovery: recoveryChecked ? "canonical_existing_site_verified" : "absent_in_runtime_configuration", rejectedStatuses: [409, 500], recordedAfterSignInAndReload: true, outsideRequests: outsideOrigins.length });
    } finally {
      await page.unroute("**/api/parent/**", deletionRoute);
      await page.unroute("**/*", localOnly);
    }
    await page.goto(`${origin}/support/help`, { waitUntil: "networkidle" });
    await snapshot("help");
    await context.close();
  }
} finally {
  await browser.close();
}
writeFileSync(
  `${directory}/results.json`,
  JSON.stringify(
    {
      notice:
        "Actual production UI with explicitly synthetic API fixtures. No live Auth, model, partner or family data used.",
      results,
      deletionResults,
    },
    null,
    2,
  ),
);
console.log(
  JSON.stringify({
    screens: results.length,
    deletionResults,
    overflow: results.filter((item) => item.overflow),
    accessibility: results.filter((item) => item.violations.length),
  }),
);
assert.equal(
  results.some((item) => item.overflow || item.violations.length),
  false,
  "Fix production UI accessibility/reflow findings.",
);
