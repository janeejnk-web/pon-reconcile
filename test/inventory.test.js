const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { inspect, reconcile, reportCSV, isFinding } = require('../src/inventory.js');
const { parse } = require('../src/csv.js');
const fixture = name => parse(fs.readFileSync(path.join(__dirname, '../examples', name+'.csv'), 'utf8'));

test('fictional migration covers all seven classifications', () => {
  const {counts, results} = reconcile(fixture('before'),fixture('after'));
  assert.deepEqual(counts, {missing:1,added:1,moved:1,invalid:1,duplicate:1,unchanged:3,matched:1});
  assert.equal(results.filter(r => isFinding(r.status)).length, 5);
  const report = parse(reportCSV(results));
  assert.equal(report.rows.length,11);
  const duplicates = report.rows.filter(r=>r[0]==='duplicate');
  assert.deepEqual(duplicates.map(r=>[r[2],r[5]]), [['5',''],['','4'],['','5']]);
  assert.equal(report.rows[0][6], '44454D4F00000001');
});

test('ambiguous auto-selection requires explicit serial mapping and skips ambiguous locations', () => {
  const table = parse('SN,ONT SN,Location,Port\nDEMOFFFFFFFF,DEMO00000001,a,b');
  assert.deepEqual(inspect(table.headers),{serial:'',location:''});
  assert.throws(()=>reconcile(table,table), /Before.*serial/);
  const left = {serial:'SN',location:'Port'};
  const right = {serial:'SN',location:'Location'};
  assert.equal(reconcile(table,table,left,right).counts.moved,1);
  assert.throws(()=>reconcile(table,table,left,{serial:'SN',location:'SN'}), /different columns/);
  assert.throws(()=>reconcile(table,table,left,{serial:'SN',location:'None'}), /not found/);
  assert.deepEqual(inspect(['GPON_SN', 'F/S/P']),{serial:'GPON_SN',location:'F/S/P'});
  assert.deepEqual(inspect(['MAC', 'Customer ID']),{serial:'',location:''});
});

test('unused columns stay out of exports and expressions are escaped', () => {
  const table = parse('serial,location,comment\nDEMO00000000,=1+2,private\n+bad,unit,private');
  const {results} = reconcile(table,table);
  assert.doesNotMatch(JSON.stringify(results),/private/);
  const report = reportCSV(results);
  assert.doesNotMatch(report,/private/);
  assert.match(report,/'=1\+2/);
  assert.match(report,/'\+bad/);
  assert.equal(reportCSV([]).trim().split('\n').length,1);
});
