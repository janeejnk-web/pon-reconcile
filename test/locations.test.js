'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parse } = require('../src/csv.js');
const { inspect, suggestLocations, validateLocations, reconcile, reportCSV } = require('../src/inventory.js');

const inputs = ['sites-before', 'sites-after'].map(name => path.join(__dirname, '..', 'examples', name+'.csv'));
const [before, after] = inputs.map(file => parse(fs.readFileSync(file, 'utf8')));
const mapped = (location, autoLocation = false) => ({serial: 'SN', location, autoLocation});

function run(...args) {
  const cli = path.join(__dirname, '..', 'src', 'cli.js');
  const result = spawnSync(process.execPath, [cli, ...inputs, ...args], { encoding: 'utf8' });
  if (result.error) throw result.error;
  return result;
}

test('suggestions follow network order, preserve exact spellings and leave inspect unchanged', () => {
  const headers = ['SN', 'Slot ID', 'PON_Port', 'OLT Name', 'Frame No'];
  assert.deepEqual(inspect(headers), {serial: 'SN', location: 'PON_Port'});
  assert.deepEqual(suggestLocations(headers), ['OLT Name', 'Frame No', 'Slot ID', 'PON_Port']);
  assert.deepEqual(suggestLocations(['Location']), ['Location']);
  assert.deepEqual(suggestLocations(['F/S/P', 'Site']), ['Site', 'F/S/P']);
  assert.deepEqual(suggestLocations(['Port', 'Slot']), ['Slot', 'Port']);
  assert.deepEqual(suggestLocations(['Location', 'OLT']), ['OLT', 'Location']);
});

test('auto-detection skips incomplete and ambiguous paths', () => {
  for (const headers of [
    [], ['SN'], ['OLT', 'Slot'], ['OLT', 'Port', 'PON'],
    ['OLT Name', 'Site', 'F/S/P'], ['Slot', 'F/S/P'], ['Slot', 'Slot ID', 'Port']
  ]) assert.deepEqual(suggestLocations(headers), []);
});

test('a changed OLT on the same port is moved and an incomplete tuple has no location', () => {
  const { results } = reconcile(before, after);
  assert.deepEqual(results.map(r => r.status), ['moved', 'unchanged', 'matched']);
  assert.equal(results[0].before[0].location, 'North / 0 / 1 / 07');
  assert.equal(results[0].after[0].location, 'South / 0 / 1 / 07');
  assert.equal(results[2].after[0].location, '');
  const { rows } = parse(reportCSV(results));
  assert.equal(rows[0][4], 'North / 0 / 1 / 07');
  assert.equal(rows[0][7], 'South / 0 / 1 / 07');
});

test('single-column mapping preserves raw values and ignoring one side skips comparison', () => {
  const table = parse('SN,Location\nDEMO00000001,  A / 1  ');
  const single = reconcile(table, table, mapped('Location'), mapped(['Location'])).results[0];
  assert.equal(single.status, 'unchanged');
  assert.equal(single.before[0].location, '  A / 1  ');
  assert.equal(single.after[0].location, '  A / 1  ');
  assert.equal(reconcile(table, table, mapped([]), mapped(['Location'])).counts.matched, 1);
});

test('component matching trims only edges, ignores incomplete paths, and preserves compact ports', () => {
  const first = parse('SN,OLT,F/S/P\nDEMO00000001, North , 0/2/4 ');
  for (const [node, port, status] of [
    ['North', '0/2/4', 'unchanged'], ['north', '0/2/4', 'moved'],
    ['North', '0/2/04', 'moved'], ['North', '  ', 'matched'], ['', '0/2/4', 'matched']
  ]) {
    const second = parse('SN,OLT,F/S/P\nDEMO00000001,' + node + ',' + port);
    const [group] = reconcile(first, second).results;
    assert.equal(group.status, status);
    assert.equal(group.before[0].location, 'North / 0/2/4');
  }
});

test('literal component separators and pre-existing escapes cannot merge different paths', () => {
  const table = (a, b) => ({headers: ['SN', 'OLT', 'Port'], rows: [['DEMO00000001', a, b]]});
  for (const [a, b] of [
    [['A / B', 'C'], ['A', 'B / C']],
    [['A /', 'B'], ['A', '/ B']],
    [['A / / B', 'C'], ['A', '/ B / C']],
    [['A \\/ B', 'C'], ['A / B', 'C']]
  ]) {
    const [group] = reconcile(table(...a), table(...b)).results;
    assert.equal(group.status, 'moved');
    assert.notEqual(group.before[0].location, group.after[0].location);
  }
});

test('mappings detect repeated, missing, overlapping or incompatible components', () => {
  const file = parse('SN,Site,Port\nDEMO00000001,A,1');
  const pair = mapped(['Site', 'Port']);
  assert.throws(() => reconcile(file, file, pair, mapped(['Site', 'Site'])), /distinct/);
  assert.throws(() => reconcile(file, file, pair, mapped(['Site', 'port'])), /not found/);
  assert.throws(() => reconcile(file, file, pair, mapped(['Site', 'SN'])), /different columns/);
  assert.throws(() => reconcile(file, file, pair, mapped(['Site'])), /same number/);
  assert.throws(() => validateLocations(pair, mapped(['A', 'B', 'C', 'D', 'E'])), /four/);
  const other = parse('SN,Slot,Port\nDEMO00000001,A,1');
  assert.throws(() => reconcile(file, other), /different location fields/);
  assert.throws(() => validateLocations(mapped(['Site', 'Port'], true),
    mapped(['Slot', 'Port'], true)), /different location fields/);
  assert.equal(reconcile(file, other, pair, mapped(['Slot', 'Port'])).counts.unchanged, 1);
});

test('CLI defaults detect multi-site moves and explicit ordered overrides control output', () => {
  const auto = run('--format', 'json', '--fail-on-changes');
  assert.equal(auto.status, 2);
  assert.equal(JSON.parse(auto.stdout).counts.moved, 1);
  const custom = run('--before-location', 'Port', '--before-location', 'OLT',
    '--after-location', 'Port', '--after-location', 'Site');
  assert.equal(custom.status, 0);
  assert.equal(parse(custom.stdout).rows[0][4], '07 / North');
  const single = run('--before-location', 'Port', '--after-location', 'Port');
  assert.equal(single.status, 0);
  assert.match(single.stderr, /unchanged=3/);
  const ignored = run('--no-location', '--fail-on-changes');
  assert.equal(ignored.status, 0);
  assert.match(ignored.stderr, /matched=3/);
});

test('CLI errors suggest corrections without printing input data', () => {
  for (const [args, pattern] of [
    [['--before-location', 'Port'], /same number/],
    [['--before-location', 'Port', '--before-location', 'Port'], /distinct/],
    [['--after-location', 'Port', '--after-location', 'missing-name'], /--after-location/],
    [['--format', 'summary', '--changes-only'], /--changes-only/],
    [['--format', 'summary', '--format=csv'], /only once/]
  ]) {
    const result = run(...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, pattern);
    assert.doesNotMatch(result.stderr, /DEMO|South|North|missing-name/);
  }
});

test('CLI summary reports all counts without serials or location labels', () => {
  const result = run('--format=summary', '--fail-on-changes');
  assert.equal(result.status, 2);
  const totals = JSON.parse(result.stdout);
  assert.deepEqual(totals, {
    beforeRows: 3, afterRows: 3, groups: 3, findings: 1,
    counts: {missing: 0, added: 0, moved: 1, duplicate: 0, invalid: 0, unchanged: 1, matched: 1}
  });
  assert.doesNotMatch(result.stdout + result.stderr, /DEMO|44454D4F|North|South/);
});

test('automatic F/S/P vs bare port needs explicit comparable mappings', () => {
  for (const prefix of [[], ['OLT']]) {
    assert.throws(() => validateLocations(mapped([...prefix, 'F/S/P'], true),
      mapped([...prefix, 'Port'], true)), /different location fields/);
  }
});
