'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { parse } = require('../src/csv.js');

const cli = path.join(__dirname, '..', 'src', 'cli.js');
const file = 'serial,location\nTEST00000001,Rack A\n';

function files(t, first = file, second = file) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pon-compare-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const before = path.join(dir, 'input one.csv');
  const after = path.join(dir, 'input two.csv');
  fs.writeFileSync(before, first);
  fs.writeFileSync(after, second);
  return [before, after];
}

function run(...args) {
  const { status, stdout, stderr, error } = spawnSync(process.execPath, [cli, ...args], {
    encoding: 'utf8',
  });
  if (error) throw error;
  return { status, stdout, stderr };
}

function fails(args, expected) {
  const result = run(...args);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, expected);
  assert.doesNotMatch(result.stderr, /DO_NOT_PRINT|\bat .*\.js:\d+/);
}

test('help needs no input files and explains the script exit codes', () => {
  const result = run('-h');
  assert.equal(result.status, 0);
  assert.match(result.stdout, /--fail-on-changes/);
  assert.match(result.stdout, /--no-location/);
  assert.match(result.stdout, /code 2/);
  assert.equal(result.stderr, '');
});

test('default output is CSV, sends counts to stderr and leaves inputs untouched', t => {
  const inputs = files(t, file, file.replace('Rack A', 'Rack B'));
  const result = run(...inputs);
  assert.equal(result.status, 0);
  const table = parse(result.stdout);
  assert.equal(table.rows.length, 1);
  assert.equal(table.rows[0][table.headers.indexOf('status')], 'moved');
  assert.match(result.stderr, /\bmoved=1\b/);
  assert.doesNotMatch(result.stderr, /TEST00000001|Rack/);
  assert.equal(fs.readFileSync(inputs[0], 'utf8'), file);
  assert.equal(fs.readdirSync(path.dirname(inputs[0])).length, 2);
});

test('JSON filters by status and retains unfiltered totals even on exit 2', t => {
  const first = file + 'TEST00000002,X\nTEST00000003,X\nTEST00000004,Y\nTEST00000004,Z\nTEST00000006,\n';
  const second = file + 'TEST00000002,Y\nTEST00000005,Z\nTEST00000006,Y\nbroken,Z\n';
  const inputs = files(t, first, second);
  const result = run(...inputs, '--format', 'json', '--changes-only', '--fail-on-changes');
  assert.equal(result.status, 2);
  const { counts, results } = JSON.parse(result.stdout);
  assert.deepEqual(results.map(row => row.status).sort(),
    ['added', 'duplicate', 'invalid', 'missing', 'moved']);
  for (const key of ['added', 'duplicate', 'invalid', 'missing', 'moved', 'unchanged', 'matched']) {
    assert.equal(counts[key], 1);
  }
});

test('custom headers handle different separators on each side', t => {
  const inputs = files(t, 'ID One;Cabinet\nTEST00000001;North\n', 'Code\tBox\nTEST00000001\tSouth\n');
  const result = run(...inputs, '--format=json', '--before-serial', 'ID One',
    '--after-serial', 'Code', '--before-location', 'Cabinet', '--after-location', 'Box');
  assert.equal(result.status, 0);
  assert.equal(JSON.parse(result.stdout).counts.moved, 1);
});

test('missing location values and unchanged records never trigger exit 2', t => {
  const inputs = files(t);
  const same = run(...inputs, '--changes-only', '--fail-on-changes');
  assert.equal(same.status, 0);
  assert.equal(same.stdout.trim().split('\n').length, 1);
  assert.match(same.stderr, /\bunchanged=1\b/);
  fs.writeFileSync(inputs[1], file.replace('Rack A', 'Rack B'));
  const ignored = run('--no-location', ...inputs, '--format=json', '--fail-on-changes');
  assert.equal(ignored.status, 0);
  const { counts, results } = JSON.parse(ignored.stdout);
  assert.equal(counts.matched, 1);
  assert.equal(results[0].before[0].location, '');
});

test('option and mapping errors never echo untrusted arguments', t => {
  const inputs = files(t);
  fails([], /before file/);
  fails([...inputs, '--DO_NOT_PRINT'], /option/);
  fails([...inputs, '--format', 'DO_NOT_PRINT'], /--format/);
  fails([...inputs, '--before-serial', 'DO_NOT_PRINT'], /--before-serial/);
  fails([...inputs, '--after-location', 'DO_NOT_PRINT'], /--after-location/);
  fails([...inputs, '--before-location', 'serial'], /distinct/);
  fails([...inputs, '--no-location', '--after-location', 'location'], /--no-location/);
});

test('missing, malformed, non-UTF-8 and oversized files fail without partial reports', t => {
  const inputs = files(t, file, 'serial,location\nDO_NOT_PRINT\n');
  fails([inputs[0], path.join(path.dirname(inputs[1]), 'DO_NOT_PRINT')], /read the after/);
  fails([path.dirname(inputs[0]), inputs[1]], /regular file/);
  fails(inputs, /Invalid after CSV/);
  fs.writeFileSync(inputs[1], Buffer.from([0xff, 0x81]));
  fails(inputs, /UTF-8/);
  fs.truncateSync(inputs[1], 10 * 1024 * 1024 + 1);
  fails(inputs, /10 MiB/);
});

test('explicit location comparison never silently falls back to serial-only matching', t => {
  const inputs = files(t, file, 'serial,Cabinet\nTEST00000001,Room B\n');
  fails([...inputs, '--before-location', 'location', '--fail-on-changes'], /both sides/);
  const automatic = run(...inputs);
  assert.equal(automatic.status, 0);
  assert.match(automatic.stderr, /serial numbers only/);
});
