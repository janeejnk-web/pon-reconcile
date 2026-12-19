'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { compare } = require('../src/compare.js');
const { parse } = require('../src/csv.js');
const { reconcile } = require('../src/inventory.js');
const { summarize, toHTML } = require('../src/summary.js');

test('the example summary covers every group, including unchanged and matched', () => {
  const load = name => parse(fs.readFileSync(path.join(__dirname, '..', 'examples', name), 'utf8'));
  const { results } = reconcile(load('before.csv'), load('after.csv'));
  assert.deepEqual(summarize(results), {
    beforeRows: 7, afterRows: 9, groups: 9, findings: 5,
    counts: { missing: 1, added: 1, moved: 1, duplicate: 1, invalid: 1, unchanged: 3, matched: 1 },
  });
  const html = toHTML(results);
  assert.match(html, /<dt>Before rows<\/dt><dd>7<\/dd>/);
  assert.match(html, /<dt>Findings<\/dt><dd>5<\/dd>/);
  assert.match(html, /PON Reconcile/);
  assert.ok(html.includes('v' + require('../package.json').version));
  assert.doesNotMatch(html, /DEMO|North|South|before\.csv|after\.csv/);
});

test('duplicates contribute all source records to row totals but only one finding', () => {
  const row = { serial: 'DEMO00000001', location: 'Room A' };
  const results = compare([row, row], [row, row, row]);
  const summary = summarize(results);
  assert.equal(summary.beforeRows, 2);
  assert.equal(summary.afterRows, 3);
  assert.equal(summary.groups, 1);
  assert.equal(summary.findings, 1);
  assert.equal(summary.counts.duplicate, 1);
});

test('identical counts give byte-identical reports regardless of identifiers and markup', () => {
  const sensitive = 'RESTRICTED-LOCATION,inventory.csv</td><script>alert(999)</script>';
  const results = compare([{ serial: 'TEST01234567', location: sensitive }], []);
  results[0].extra = { text: sensitive };
  results[0].before[0].filename = 'PRIVATE-SOURCE.csv';
  const other = compare([{ serial: 'FAKE76543210', location: 'Second site' }], []);
  assert.deepEqual(summarize(results), summarize(other));
  assert.equal(toHTML(results), toHTML(other));
  assert.doesNotMatch(toHTML(results), /TEST01234567|PRIVATE-SOURCE|RESTRICTED|inventory\.csv|alert|999/);
  const invalid = compare([{ serial: sensitive }], []);
  assert.equal(toHTML(invalid), toHTML(compare([{ serial: '' }], [])));
  const hidden = { get serial() { throw new Error('Value must stay unread'); } };
  assert.equal(toHTML([{ status: 'missing', before: [hidden], after: [] }]), toHTML(other));
});

test('the standalone report is printable and has no active or external content', () => {
  const html = toHTML([]);
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /<\s*(script|a|img|link|iframe|object|embed|form|input|button)\b|\b(?:src|href)\s*=|@import|url\s*\(/i);
  const css = html.match(/<style media="all">([\s\S]*?)<\/style>/)[1];
  const hash = createHash('sha256').update(css).digest('base64');
  assert.ok(html.includes(`default-src 'none'; style-src 'sha256-${hash}';`),
    `After editing the report styles, update the stylesheet hash to sha256-${hash}`);
});

test('malformed or unknown groups fail without printing input values', () => {
  const good = { status: 'added', before: [], after: [{}] };
  for (const input of [
    null, {}, [null], [0], [{}], [{ ...good, before: 'SENSITIVE' }],
    [{ ...good, status: '__proto__' }], [{ ...good, status: 'constructor' }],
    [{ ...good, status: '<script>SENSITIVE</script>' }], [{ ...good, status: ['added'] }],
    [{ ...good, status: 'duplicate' }], [{ ...good, before: [{}] }],
    [{ ...good, after: [] }], [{ ...good, after: [null] }], [{ ...good, after: [1] }],
  ]) {
    for (const fn of [summarize, toHTML]) {
      assert.throws(() => fn(input), error => error instanceof TypeError && !error.message.includes('SENSITIVE'));
    }
  }
});

test('the classic browser script and CommonJS module generate identical output', () => {
  const sandbox = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../src/summary.js'), 'utf8'), sandbox);
  const results = compare([], [{ serial: 'DEMO00000001' }]);
  assert.equal(sandbox.PonSummary.toHTML(results), toHTML(results));
});
