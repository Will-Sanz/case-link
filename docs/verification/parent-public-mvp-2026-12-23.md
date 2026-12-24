# Public service MVP and form rehearsal, December 23, 2026

The current milestone helps Philadelphia families use published resources independently. Keep the existing site available during review. Do not contact providers, reserve capacity, turn on sending or begin new family processing. The confirmed food and adult booking cycles in R1 still need separate evidence.

## What a family can do

| Starting point | Work CaseLink removes | What still needs a person and why | Evidence of the result |
| --- | --- | --- | --- |
| Food today | Search City listings by ZIP and prioritize listed windows for the Philadelphia weekday. Separate delivery contacts, suppress disputed sites and offer another location after a failed visit. | Choose a ZIP, check eligibility and stock, and visit. The directory has no live inventory or allocation authority. | A dated directory result. An optional visit answer is a page-only family report. |
| Help buying groceries | Choose new, renewal, pending or problem help for SNAP, or first and continuing WIC help. See the relevant official action while account access is being checked. | Choose the correct journey. Complete official verification, declarations and any required contact with the program. | An official link or the existing authorized request record. A handoff supplies no application receipt. |
| Utility bills | Route by electricity, gas or water. Show a direct call for interrupted service, the official assistance path and what to gather. | Choose the service and contact the provider for urgent restoration or a binding agreement. | Direct access and preparation. The provider decides whether service changes. |
| Job support | Match a goal to a suggested conversation, four centers and their public calendars, workshops or job search. Offer another choice after a missed visit. | Choose a goal and center, then schedule, move or cancel with the host. Only the host controls its calendar. | Open scheduling information. A page-only attendance report does not establish host confirmation. |

No operator performs an unreported action in these public flows. Calendar files are created in the browser, include the displayed location details and contain no invitation or booking command. Answers do not persist or trigger follow-up. The major remaining family work is checking availability and completing the provider transaction.

## Why these models and tools

- [GPT-6.2 Sol](https://developers.openai.com/api/docs/models/gpt-6.2-sol) handles routing and request questions through Responses. Strict candidate validation, current recipient authority, usage checks and the existing budgets still apply. The coordinator stops once all requested needs have valid selections.
- [GPT-6.3 Astra](https://developers.openai.com/api/docs/models/gpt-6.3-astra) handles the existing minimized document extraction request. Only permitted financial lines reach that request. The model change grants no additional document access. The separate form rehearsal uses image input on an empty synthetic page.
- [OpenAI computer use](https://developers.openai.com/api/docs/guides/tools-computer-use) supports browser harnesses. Use [a strict function](https://developers.openai.com/api/docs/guides/function-calling) for the known form. CaseLink owns the browser, selectors, values and readback. A model has no arbitrary code, click, credential or submit tool.
- Keep the earlier model evidence and the frozen food corpus intact. A current catalog fingerprint, quality evaluation, cost check and processor terms are needed before activation. Passing a simulated model response does not evaluate a live model.

## Reproduce the browser check

Updated December 24. For one paid proposal, install Playwright Chromium and run `node --import tsx scripts/run-parent-household-smoke.ts --live-model` with the existing-key controls below. The browser stays offline. Only the blank fictional page is sent to Responses. The action can ask for two names without supplying their values. CaseLink checks both fields before typing and reads them back afterward. A declined, incomplete or unexpected reply stops the test. CI exercises the browser policy directly, including withdrawal after the first entry, without a model call. Neither check establishes provider permission or delivery.

## Live checks and capacity, December 24

- Run `node --import tsx scripts/check-parent-public-sources.ts` without credentials. It checks review dates, the real City fridge match, the two state PDFs and four calendar identities. Add `--require-private-forms` for a release that needs protected preparation. The current clock correctly blocks that release. Both SNAP templates, WIC, PECO, PGW and Philadelphia water need renewed private source reviews. Unchanged public files do not extend review or collection windows.
- With the built family app on loopback, set `CASELINK_PARENT_APP_BIND_ORIGIN` to its HTTP origin and run `node scripts/test-parent-public-load.mjs`. A local run with 32 concurrent clients completed 3,000 requests across five pages and one warm directory lookup in 4.87 seconds. There were zero failures. The slowest route had an 88 ms p95. This run excludes authentication, cold provider requests and hosted contention.
- For the paid queue check, set `CASELINK_PARENT_RUN_LIVE_SMOKE=1`, `CASELINK_PARENT_LIVE_SMOKE_APPROVED_EXISTING_KEY=1`, `OPENAI_API_KEY` and the absolute path to the installed PGlite module in `CASELINK_PARENT_SQL_FIXTURE_MODULE`. Use a protected local shell. Run `node --import tsx scripts/test-parent-live-queue.ts`. It makes two real Responses requests and reads City data using invented inputs. It verifies saved plans, cancellation and an empty operations table in disposable PostgreSQL. It never connects to hosted Auth or Storage.
- Separate live routing and request-question checks passed 16 and 8 cases respectively. Two routing cases stopped before calling a model. Eight English and Spanish food-description turns covered immediate food with first-time SNAP, pending applications, renewals and denials. Two minimized document checks also passed. All examples used invented households. A vision call on the blank browser capture proposed just the permitted action. Model and browser execution were checked separately.
- The native database job starts 2,000 requests from separate test identities and runs four concurrent claim loops. A separate transaction first holds a job lock to verify that another worker can skip it. After rollback the test requires all 2,000 polls to claim distinct requests on their first attempt before any five-minute lease expires. These are database claims only. The hosted worker uses one connection by default and accepts up to four through its scoped profile.

In an additional short local run, SQL statements shared one embedded PostgreSQL session while worker turns overlapped real model calls. Each family read back only its own plan. Elapsed time includes a 250 ms pause after each turn. No provider operations were created.

| Requests | Concurrent turns | Elapsed | Longest start to readback |
| ---: | ---: | ---: | ---: |
| 1 | 1 | 4.98 s | 4.73 s |
| 5 | 2 | 6.64 s | 6.39 s |
| 8 | 4 | 4.08 s | 3.83 s |

A second public test ran four groups of 1,000 three-request sequences on loopback. Each sequence fetched the home page, a service page and a warm City lookup. With 8, 32, 64 and 128 concurrent clients, p95 for a complete sequence measured 48, 131, 236 and 614 ms respectively. All 12,000 responses passed. None of these requests performed private application work.

Two additional model calls tested interruption. A cancellation before saving rejected the result. After a 15-second test lease expired, another worker prepared the request and the stale token could no longer change it.

The samples are too small to set an enrollment limit. Measure sustained mixed load, backlog recovery, per-service health, cost, provider quotas and safe shutdown on the actual hosted topology before opening enrollment. An embedded database cannot establish networked database concurrency.

`npm run parent:test:ux` checks the built local app with fictional records in Chromium. It covers English and Spanish at 320, 390, 768 and 1280 CSS pixels, public link destinations, no off-site requests, calendar downloads, recovery, reflow and automated accessibility. Keep the original school and private account suites alongside it.

## What the service evaluation could not prove

On December 23 the deterministic service exercise ran 60 synthetic cases over 240 turns with no live calls. Of 50 cases expecting a service outcome, 40 reached a simulated receipt of support. The 16 unmet critical checks span ten cases involving SNAP renewal or a first WIC appointment. These routes stop at preparation because no verified initial operation exists. That leaves outcome, lost-response and personal-step checks unresolved. The two additional revocation cases correctly stayed closed.

Keep these cases in the denominator. The regression tests require the service to decline unsupported dispatch. Their success does not mean all outcome checks passed. The separate mobile check verifies access to COMPASS renewal and the Pennsylvania WIC appointment page without a CaseLink login or personal intake.

## Remaining proof

The next smallest automation step is to replay a permitted test form against a designated provider test account with an agreed readback. Check scope before typing because fields can autosave. Pause for required authentication, verification, signatures or a new choice. Stop on page drift, withdrawal or an unknown result. Reconcile with a matching receipt before any retry. Keep the live COMPASS worker at the public boundary until this route is approved.

The local reservation rehearsal proves duplicate, last-place and lost-reply handling against fictional receivers. Real capacity, changes, provider receipts, durable follow-up, collection, attendance, family observation and coordinated release remain unverified. Count these unresolved steps in autonomy measurements. No production outcome is established here.
