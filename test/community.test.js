'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('../src/csv.js');
const { inspect, suggestLocations, reconcile, isFinding } = require('../src/inventory.js');

const root = path.join(__dirname, '../examples/community');
const cases = fs.readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory());
assert.ok(cases.length, 'At least one community example is required.');

// Catch accidentally pasted identifiers before printing any comparison results.
// These checks cannot establish provenance. Review every sample before sharing.
const demoSerial = /^(?:(?:DEMO[:-]?|44454D4F)[0-9A-F]{8}|INVALID)?$/i;
const demoLocation = /^(?:Lab-[A-Z]|\d{1,3}(?:\/\d{1,3}){0,2})?$/;

for (const entry of cases) {
  test('community import: ' + entry.name, () => {
    function read(name) {
      const file = path.join(root, entry.name, name);
      const info = fs.lstatSync(file);
      assert.ok(info.isFile() && info.size <= 8192, name + ' must be a regular file up to 8 KiB');
      return fs.readFileSync(file, 'utf8');
    }

    const expected = JSON.parse(read('expected.json'));
    function load(side) {
      const table = parse(read(side + '.csv'));
      const { headers, rows, delimiter } = table;
      const serial = inspect(headers).serial;
      const location = suggestLocations(headers);
      assert.ok(serial && headers.length === location.length + 1,
        side + ' needs one recognized serial and only recognized location columns');
      assert.deepEqual({ delimiter, serial, location }, expected[side], side + ' column detection');
      assert.ok(rows.length <= 10, side + ' must have at most 10 data rows');
      const key = headers.indexOf(serial);
      rows.forEach((row, index) => {
        const fictional = row.every((value, i) => (i === key ? demoSerial : demoLocation).test(value.trim()));
        assert.ok(fictional, side + ' row ' + (index + 1) + ' must use the fictional formats in the guide');
      });
      return table;
    }

    const { results } = reconcile(load('before'), load('after'));
    assert.deepEqual(results.map(group => [group.serial, group.status]), expected.groups);
    assert.equal(results.filter(group => isFinding(group.status)).length, expected.findings);
  });
}
