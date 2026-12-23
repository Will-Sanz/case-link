import assert from "node:assert/strict";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { resolve, sep } from "node:path";

import { shiftFixtureSnapContract, shiftFixtureSnapSql } from "./parent-snap-fixture-window.mjs";

// Shift source windows only in the archived source used by the native synthetic stack.
const checkout = realpathSync(resolve(import.meta.dirname, ".."));
const fixture = realpathSync(process.argv[2]);
assert.ok(fixture !== checkout && !fixture.startsWith(checkout + sep) &&
  !checkout.startsWith(fixture + sep), "Use a separate archive for native form fixtures.");

const paths = [
  "data/verified-forms/snap-pa600fs-2019.json",
  "data/verified-forms/snap-pa600fs-es-2019.json",
  "supabase/migrations/20261104012940_parent_snap_application_details.sql",
  "supabase/migrations/20261104021316_parent_snap_application_previews.sql",
  "supabase/migrations/20261104190911_parent_snap_encrypted_packets.sql",
  "supabase/migrations/20261104212630_parent_snap_protected_capture_authority.sql",
  "supabase/migrations/20261105011520_parent_snap_capture_context.sql",
  "supabase/migrations/20261105203600_parent_snap_direct_acquisition.sql",
  "supabase/migrations/20261105211853_parent_snap_linked_packet_authority.sql",
  "supabase/migrations/20261105220209_parent_snap_verified_completion_route.sql",
  "supabase/migrations/20261118080328_parent_public_food_snap_continuation.sql",
  "supabase/migrations/20261118121715_parent_snap_document_sources.sql",
  "data/verified-forms/wic-pa-preapplication-2026-11-13.json",
  "data/verified-forms/pgw-crp-2026-11-13.json",
  "src/lib/parent/peco-application-fields.ts",
  "src/lib/parent/water-application-fields.ts",
  "supabase/migrations/20261113192838_parent_wic_private_application_details.sql",
  "supabase/migrations/20261113200717_parent_peco_private_application_details.sql",
  "supabase/migrations/20261113220718_parent_utility_preparation_document_scope.sql",
  "supabase/migrations/20261113221224_parent_water_private_application_details.sql",
  "supabase/migrations/20261113222134_parent_pgw_private_application_details.sql",
  "supabase/migrations/20261118035851_parent_wic_application_reaffirmation.sql",
];
const reviewedDates = /2026-11-(?:13|20)T(?:18:57:45\.283|20:06:00(?:\.000)?|21:39:43(?:\.000)?|22:09:11\.918)Z/g;
const offset = Date.now() - Date.parse("2026-11-19T12:00:00.000Z");
const changes = paths.map(path => {
  const input = readFileSync(resolve(checkout, path), "utf8");
  const output = realpathSync(resolve(fixture, path));
  assert.ok(output.startsWith(fixture + sep), "Fixture files must stay within the archive.");
  assert.equal(statSync(output).nlink, 1, "The native test archive must use independent files.");
  assert.equal(readFileSync(output, "utf8"), input, "Archive must contain the original source.");
  if (path.includes("snap")) return { output, staged: path.endsWith(".sql") ? shiftFixtureSnapSql(input) : shiftFixtureSnapContract(input) };
  const dates = [...input.matchAll(reviewedDates)].map(([date]) => date);
  assert.ok(dates.some(date => date.startsWith("2026-11-13")) &&
    dates.some(date => date.startsWith("2026-11-20")), `Missing the reviewed source window in ${path}`);
  const staged = input.replace(reviewedDates, date => new Date(Date.parse(date) + offset).toISOString());
  return { output, staged };
});

for (const { output, staged } of changes) writeFileSync(output, staged);
console.log("Staged current synthetic form windows with unchanged lengths in the native test archive.");
