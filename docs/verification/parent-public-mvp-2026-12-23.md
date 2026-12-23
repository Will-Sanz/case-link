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

Run `node --import tsx scripts/run-parent-household-smoke.ts` with Playwright Chromium installed. It uses a simulated model response and starts a fresh offline browser with scripts and service workers disabled. It draws a blank fictional page, including a malicious instruction, and checks the two name fields against the synthetic source. It also exercises withdrawal after the first entry. No account, provider URL, credential, or user profile is required.

The optional `--live-model` mode additionally requires the existing synthetic model-test approvals and an approved key. It sends one image of the freshly created blank fixture to Responses, never a filled page. The browser stays offline and the model cannot propose an arbitrary value. A declined, incomplete, unaccounted or unexpected reply stops the test. CI uses the offline mode exclusively.

`npm run parent:test:ux` checks the built local app with fictional records in Chromium. It covers English and Spanish at 320, 390, 768 and 1280 CSS pixels, public link destinations, no off-site requests, calendar downloads, recovery, reflow and automated accessibility. Keep the original school and private account suites alongside it.

## What the service evaluation could not prove

On December 23 the deterministic service exercise ran 60 synthetic cases over 240 turns with no live calls. Of 50 cases expecting a service outcome, 40 reached a simulated receipt of support. The 16 unmet critical checks span ten cases involving SNAP renewal or a first WIC appointment. These routes stop at preparation because no verified initial operation exists. That leaves outcome, lost-response and personal-step checks unresolved. The two additional revocation cases correctly stayed closed.

Keep these cases in the denominator. The regression tests require the service to decline unsupported dispatch. Their success does not mean all outcome checks passed. The separate mobile check verifies access to COMPASS renewal and the Pennsylvania WIC appointment page without a CaseLink login or personal intake.

## Remaining proof

The next smallest automation step is to replay a permitted test form against a designated provider test account with an agreed readback. Check scope before typing because fields can autosave. Pause for required authentication, verification, signatures or a new choice. Stop on page drift, withdrawal or an unknown result. Reconcile with a matching receipt before any retry. Keep the live COMPASS worker at the public boundary until this route is approved.

The local reservation rehearsal proves duplicate, last-place and lost-reply handling against fictional receivers. Real capacity, changes, provider receipts, durable follow-up, collection, attendance, family observation and coordinated release remain unverified. Count these unresolved steps in autonomy measurements. No production outcome is established here.
