"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { compare, normalizeSerial } = require("../src/compare.js");

const ont = (serial, location = "") => ({ serial, location });

test("printed codes and four vendor bytes share a canonical serial", () => {
  for (const serial of [
    "XY9Z0000ABCD", "  xy9Z-0000AbcD\n",
    "XY9Z:0000abcd", "5859395a0000abcd"
  ]) {
    assert.equal(normalizeSerial(serial), "XY9Z0000ABCD");
  }
  assert.equal(normalizeSerial("3030303000000001"), "000000000001");
  assert.equal(normalizeSerial("ffff0000aabbccdd"), "FFFF0000AABBCCDD");
  assert.equal(normalizeSerial("41422D4400000001"), "41422D4400000001");
});

test("encoded vendor bytes preserve case distinctions", () => {
  const rows = compare(
    [ont("616263640000abcd"), ont("414243440000abcd")],
    [ont("abcd-0000abcd"), ont("616263640000ABCD")]
  );
  assert.deepEqual(rows.map(row => [row.serial, row.status, row.after[0].record]), [
    ["616263640000ABCD", "matched", 2],
    ["ABCD0000ABCD", "matched", 1]
  ]);
});

test("invalid values cannot be rescued by Unicode folding, truncation or wildcard matching", () => {
  for (const serial of [
    undefined, null, 123456789012, "", "   ", "TEST-1234567", "TEST123456789",
    "TEST--12345678", "TEST 12345678", "TEST1234zzzz", "TE*T12345678",
    "TEST1234567*", "TEſT12345678", "ßST12345678", "123456789ABCDEFX",
    "TEST-00000000-extra", "12345678:90ABCDEF"
  ]) {
    assert.equal(normalizeSerial(serial), null, String(serial));
  }
});

test("exact keys are ordered by first appearance and keep distinct vendor codes", () => {
  const result = compare(
    [ont("TEST00000001"), ont("TEST00000002"), ont("TEST00000003")],
    [ont("DEMO00000001"), ont("TEST00000003"), ont("test-00000002"), ont("TEST00000004")]
  );
  assert.deepEqual(result.map(r => [r.serial, r.status]), [
    ["TEST00000001", "missing"], ["TEST00000002", "matched"],
    ["TEST00000003", "matched"], ["DEMO00000001", "added"],
    ["TEST00000004", "added"]
  ]);
  assert.deepEqual(compare([], []), []);
});

test("location comparison trims edges only, and needs two nonblank values", () => {
  for (const [from, to, status] of [
    ["  A 1\t", "A 1", "unchanged"], ["A 1", "A  1", "moved"],
    ["A 1", "a 1", "moved"], ["01", "1", "moved"],
    ["", "A", "matched"], ["A", "\t", "matched"], ["", "", "matched"]
  ]) {
    const [row] = compare([ont("TEST11223344", from)], [ont("TEST11223344", to)]);
    assert.equal(row.status, status);
    assert.equal(row.before[0].location, from);
    assert.equal(row.after[0].location, to);
  }
});

test("ambiguous serials retain all original records and data row numbers", () => {
  const before = Object.freeze([
    Object.freeze(ont("test-00000001", "A")),
    Object.freeze(ont("  TEST:00000002  ", " D ")),
    Object.freeze(ont("5445535400000001", "B"))
  ]);
  const after = Object.freeze([
    Object.freeze(ont("TEST00000002", "E")),
    Object.freeze(ont(" TEST00000001 ", "A")),
    Object.freeze(ont("test:00000001", "C"))
  ]);
  const [duplicate, moved] = compare(before, after);
  assert.deepEqual(duplicate, {
    status: "duplicate", serial: "TEST00000001",
    before: [{ ...before[0], record: 1 }, { ...before[2], record: 3 }],
    after: [{ ...after[1], record: 2 }, { ...after[2], record: 3 }]
  });
  assert.deepEqual(moved, {
    status: "moved", serial: "TEST00000002",
    before: [{ ...before[1], record: 2 }], after: [{ ...after[0], record: 1 }]
  });
  moved.before[0].location = "changed";
  assert.equal(before[1].location, " D ");
});

test("duplicates override added, missing and matched", () => {
  const one = [ont("TESTAAAAAAAA")];
  const two = [...one, ...one];
  for (const [before, after] of [[two, []], [[], two], [one, two], [two, one]]) {
    const rows = compare(before, after);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].status, "duplicate");
    assert.equal(rows[0].before.length, before.length);
    assert.equal(rows[0].after.length, after.length);
  }
});

test("each invalid instance stays separate and in position", () => {
  const rows = compare(
    [ont(" ?? "), ont("TEST00000001"), ont("??"), ont("")],
    [ont("??"), ont("test00000001"), ont(" ")]
  );
  assert.deepEqual(rows.map(r => [r.status, r.serial, r.before[0]?.record, r.after[0]?.record]), [
    ["invalid", "??", 1, undefined], ["matched", "TEST00000001", 2, 2],
    ["invalid", "??", 3, undefined], ["invalid", "", 4, undefined],
    ["invalid", "??", undefined, 1], ["invalid", "", undefined, 3]
  ]);
  assert.equal(rows[0].before[0].serial, " ?? ");
});

test("the classic script exposes the same API without Node globals", () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync(require.resolve("../src/compare.js"), "utf8"), context);
  assert.equal(context.PonCompare.normalizeSerial("test:00000001"), "TEST00000001");
  assert.equal(context.PonCompare.compare([], [ont("TEST00000001")])[0].status, "added");
});
