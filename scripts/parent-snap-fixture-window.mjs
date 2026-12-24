import assert from "node:assert/strict";

// Only the disposable native tests use a real wall clock. Move both ends by
// whole UTC days so the date-only form contract matches PostgreSQL exactly.
const offset = Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse("2026-11-19");
const shift = date => new Date(Date.parse(date) + offset).toISOString();

export function shiftFixtureSnapSql(sql) {
  assert.ok(sql.includes("'2026-12-03T05:00:00Z'"), "Missing historical SNAP source window");
  return sql.replace(/'(2026-11-(?:03|18)T00:00:00Z|2026-12-03T05:00:00Z)'/g,
    (_, date) => "'" + shift(date).replace(".000Z", "Z") + "'");
}

export function shiftFixtureSnapContract(source) {
  const form = JSON.parse(source);
  assert.match(form.sourceCheckedAt, /^2026-11-(03|18)$/);
  assert.equal(form.verifiedUntil, "2026-12-03T05:00:00.000Z");
  form.sourceCheckedAt = shift(form.sourceCheckedAt).slice(0, 10);
  form.verifiedUntil = shift(form.verifiedUntil);
  return JSON.stringify(form);
}
