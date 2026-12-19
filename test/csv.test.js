'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const { parse, stringify } = require('../src/csv.js');

test('classic script exposes the same API without CommonJS', () => {
  const browser = {};
  runInNewContext(readFileSync(require.resolve('../src/csv.js'), 'utf8'), browser);
  assert.equal(browser.PonCSV.parse('SN\n1').rows[0][0], '1');
  assert.equal(browser.PonCSV.stringify([['name'], ['one']]), 'name\r\none\r\n');
});

test('detects each delimiter independently and preserves data as text', () => {
  for (const d of [',', ';', '\t']) {
    const input = '\uFEFF\r\n  \n SN ' + d + '" Port "\r\n0007' + d + ' 0/1/9 \r\n';
    assert.deepEqual(parse(input), {
      headers: ['SN', 'Port'],
      rows: [['0007', ' 0/1/9 ']],
      delimiter: d,
    });
  }
});

test('quoted punctuation and newlines never act as separators', () => {
  const input = '"Serial, ""No""\r\n(ONT)";Location\r"AB;CD";"Zone ""A""\nRack, 1"\rEND;';
  assert.deepEqual(parse(input), {
    headers: ['Serial, "No"\r\n(ONT)', 'Location'],
    rows: [['AB;CD', 'Zone "A"\nRack, 1'], ['END', '']],
    delimiter: ';',
  });
});

test('ignores blank lines but retains explicitly empty fields and records', () => {
  assert.deepEqual(parse('a,b,c\r\n   \r\n,,\n"",,\r,2,\n\n').rows,
    [['', '', ''], ['', '', ''], ['', '2', '']]);
  assert.deepEqual(parse('a\tb\tc\n\t\t').rows, [['', '', '']]);
  assert.deepEqual(parse('SN\n\n""\n004\n').rows, [[''], ['004']]);
});

test('rejects invalid text and headers without echoing field values', () => {
  assert.throws(() => parse(null), TypeError);
  for (const input of ['', '\n \t', '\uFEFF']) assert.throws(() => parse(input), /empty/i);
  assert.throws(() => parse('a\0,b\n1,2'), /NUL/);
  assert.throws(() => parse('SN,LOCATION\n\n  '), /no data/i);
  for (const input of [',b\n1,2', '\tb\n1\t2', 'SN; \n1;2', 'SN,""\n1,2']) {
    assert.throws(() => parse(input), /name/i);
  }
  assert.throws(() => parse('SN, sn \n1,2'), /duplicate/i);
  assert.throws(() => parse('a,b;c\n1,2;3'), /ambiguous/i);
  assert.throws(() => parse('a,b\n"private","name"extratext'), error =>
    /record 2/i.test(error.message) && !/private|name|extratext/i.test(error.message));
});

test('rejects malformed rows and quotes using logical record numbers', () => {
  assert.throws(() => parse('"a,b\n1,2'), /record 1.*unclosed/i);
  assert.throws(() => parse('a,b\n1,"abc""'), /record 2.*unclosed/i);
  assert.throws(() => parse('a,b\n1,a"b'), /record 2.*unquoted/i);
  assert.throws(() => parse('a,b\n1,"a"z'), /record 2.*closing/i);
  assert.throws(() => parse('a,b\n\n1,"x\ny"\n2'), /record 3.*1 field.*2/i);
  assert.throws(() => parse('a,b\n1,2,3'), /record 2.*3 fields.*2/i);
});

test('row and column limits include the boundary', () => {
  const header = Array.from({ length: 100 }, (_, i) => 'field' + i).join(',');
  assert.equal(parse(header + '\n' + ','.repeat(99)).headers.length, 100);
  assert.throws(() => parse(header + ',extra\n'), /100 columns/);
  assert.throws(() => parse(header + '\n' + ','.repeat(100)), /record 2.*100 columns/i);
  const file = 'SN\n' + '001\n'.repeat(50000);
  assert.equal(parse(file + '\n').rows.length, 50000);
  assert.throws(() => parse(file + '002'), /50,000/);
});

test('exports UTF-8-compatible CSV with CRLF, escaped quotes and explicit empty cells', () => {
  const rows = [['serial', 'port', 'description'], [112, '0/1/2', 'വീട്, "A"'], ['1', '', 'x\r\ny']];
  const output = stringify(rows);
  assert.equal(output, 'serial,port,description\r\n112,0/1/2,"വീട്, ""A"""\r\n1,"","x\r\ny"\r\n');
  assert.deepEqual(parse(output).rows, rows.slice(1).map(row => row.map(String)));
  assert.equal(stringify([]), '');
  assert.throws(() => stringify([['a\0b']]), /NUL/);
});

test('prefixes formula-like values and leading controls with an apostrophe before escaping', () => {
  const suspicious = ['=2+2', '+cmd', '-3', '@call', '\tvalue', '\rvalue', '\nvalue',
    ' \u200B =HYPERLINK("a","b")', '\uFEFF@x', '  \t +x', '＝4', '＠x', '－3', '＋3'];
  const normal = ['0/2/12', 'A=1', 'zone-3', 'name@site', ' 00002 ', "'=1", ''];
  const values = [...suspicious, ...normal];
  const output = stringify([['value'], ...values.map(value => [value])]);
  assert.deepEqual(parse(output).rows.flat(), [...suspicious.map(value => "'" + value), ...normal]);
});
