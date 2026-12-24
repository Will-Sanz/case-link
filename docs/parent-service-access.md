# CaseLink operating partner decisions

December 23, 2026 · Philadelphia

**No operating partner is confirmed.** Work with a school on design confers no right to read school records, reserve food or book for an adult. A software vendor may provide tools. The organization delivering the service controls its capacity. This record is public-source research. No one has been contacted and no place has been taken.

## First conversations

| Priority | Verified public route | Decision and question for the operator |
| --- | --- | --- |
| 1. West Philadelphia food | The [Salvation Army West Philadelphia Corps](https://easternusa.salvationarmy.org/eastern-pennsylvania/west-philadelphia/alleviate-hunger/) encourages pantry appointments by phone at 215-474-1010 and also accepts walk-ins. | Ask the pantry manager if an appointment reserves groceries for an eligible household or only sets an arrival time. Request a test allocation separate from public supply, a stable lookup reference and the ability to release and record collection. If they offer queue priority only, preserve that distinction. |
| 2. Adult coaching | [PA CareerLink Philadelphia West](https://pacareerlinkphl.org/contact-us/), 5548 Chestnut St, 215-473-3630, links to its [Calendly page](https://calendly.com/wcl-1/). [Employment services](https://pacareerlinkphl.org/employment-services/) describes individualized career planning. | Ask for the West center’s adult services manager and the calendar administrator. Verify a no-fee, one-to-one service, eligibility, whether registration or orientation comes first, location and supported languages. Ask who can authorize access and attest attendance. A generic calendar event cannot be relabeled as a coaching session. |
| 3. Local food distribution | The City lists [Jared Beck as Community School Coordinator](https://www.phila.gov/programs/community-schools/alain-locke-school/), 215-400-7670. A [2024 account](https://www.phila.gov/2024-09-20-harvesting-hope-connecting-community-school-families-to-fresh-produce/) describes students helping distribute produce at Locke. The current school page showed no upcoming events when checked. | Ask the development contact to identify the adult responsible for the next distribution and whether any inventory is reservable. Do not route household data through students, import school rosters, or treat a historical event as an active schedule. |
| 4. Coaching backup | [Urban League of Greater Philadelphia](https://www.urbanleaguephila.org/workforcedevelopment) describes one-to-one coaching and a public intake channel. | Ask Workforce Development for an adult coaching host and a controlled test calendar. Verify the service, cost and response semantics. Intake alone is insufficient for a confirmed booking. |

The [City's produce project](https://www.phila.gov/2025-11-06-city-of-philadelphia-expands-one-philly-produce-project-to-all-extended-day-extended-year-schools-thanks-to-donation-from-aramark/) and [Food Connect](https://www.foodconnectgroup.org/locations/philadelphia/philadephia---overview) describe the supply chain. Sharing Excess supplies produce and Food Connect handles logistics. Neither page establishes that either organization runs a household reservation ledger at Locke. A school distribution administrator is the first person to ask who owns that decision.

## What to build against

| System | Publicly documented capability | What CaseLink must verify |
| --- | --- | --- |
| [Calendly Scheduling API](https://developer.calendly.com/docs/api-guides/schedule-events-with-ai-agents) | An approved integration can retrieve times and create an invitee inside another product. Authorization on behalf of other users requires OAuth. | Obtain the actual host’s authorization, correct event type, required fields, availability limits, cancellation rules and test account. Keep provider credentials out of the browser and model. A public booking link grants no API rights. |
| [Calendly event changes](https://developer.calendly.com/docs/api-guides/see-how-webhook-payloads-change-when-invitees-reschedule-events) and [FAQ](https://developer.calendly.com/docs/getting-started/frequently-asked-questions) | A reschedule emits cancellation and creation events linked across two bookings. The FAQ does not offer a direct reschedule API. | Preserve both references. Require a host-approved move protocol before promising an in-app move. Never cancel the old booking to try a new one without an explicit decision about the loss risk. A [no-show flag](https://developer.calendly.com/api-docs/calendly-api/scheduled-events/create-invitee-no-show) is distinct from positive attendance evidence. |
| [PantrySoft](https://pantrysoft.com/api-and-integration-services/) | The vendor lists API access for appointments and other data objects by arrangement. | First establish the operator’s actual software. Check write permissions, per-household allocation semantics, deduplication, stock races and release/collection receipts. No local installation or write access has been established. |
| [Plentiful](https://www.plentiful.org/how-it-works) | Reservations and onsite check-in are supported features. | No evidence connects these specific West Philadelphia sites to an authorized CaseLink interface. Confirm local coverage and whether check-in means collection. |
| [Feast of Justice](https://www.feastofjustice.org/guestappointments) | Its booking, cancellation and missed-visit rules are useful design examples. | [Registration](https://www.feastofjustice.org/registration) lists eleven Northeast Philadelphia ZIP codes. It excludes 19139. Do not present it as the Locke solution. |
| [Share community fridge](https://www.sharefoodprogram.org/community-fridges/) and [City food finder](https://www.phila.gov/food/) | Public access information can help immediately, without an account or model. | Preserve the distinction between a public option, a reservation and food collected. Stock remains unknown. |

## Minimum operating record for each route

1. Record the adult operator, scope, named program, location, service area, hours, supported languages, accessibility and exact service. Document any genuine personal steps. Verify price is zero and record the definition of a confirmed result.
2. Identify the operator's approved interface, account owner, test destination, support escalation and response expectations. A mutually agreed secure channel can carry a manually verified receipt. Count that work as human effort. Do not use a consumer form, an invented integration or browser automation to claim unattended fulfillment.
3. Freeze the permitted fields, recipient, data use, deletion and retention, authentication and revocation. Store only needed references. A parent permission and provider access are separate prerequisites. Never ask for a student list or operational credentials by email.
4. Obtain a designated test identity and isolated capacity. Simulate a double tap, last slot, rejection, lost response after commit, wrong subject, duplicate callback, late change, expiry, pause and cancellation. Reconcile the provider’s own counts against the CaseLink record. Recheck when authority expires or a family changes its instructions.
5. Verify actual pickup or attendance separately, including a missing or disputed report. Confirm how to stop reminders, support bilingual follow-up and close the request without inventing success. Rehearse the combined journey with one leg unavailable.
6. Enable exactly the verified operations once identical-release privacy, accessibility, model, role, recovery, monitoring and family-observation checks pass. Disable just the affected route on loss of evidence. Keep public urgent help accessible.

## Unsent introductions

**To the pantry manager**

We’re building CaseLink, a free service for families in West Philadelphia. Could we speak with the person who manages pantry appointments? We want to understand whether a time can be held for a household, whether it includes groceries, and how a pickup or cancellation is recorded. We’d like to try one example with made-up information and a test slot that takes nothing away from a family. We can work with your existing process.

**To the West center**

We’re building a free service that helps adults in West Philadelphia arrange career support. Could you introduce us to the person who manages individual coaching and your appointment calendar? We’d like to understand eligibility, available languages and how an authorized request could be booked, changed and confirmed as attended. Our first test would use an isolated calendar and made-up details. No job applications or employer contact are involved.

**To the school development contact**

Could you introduce us to the adult who manages food distribution at Locke? We’d like to understand the next distribution, whether an eligible family can set food aside and how pickup is recorded. We’re looking for a process walkthrough with a hypothetical household. We don’t need student information or a real allocation.
