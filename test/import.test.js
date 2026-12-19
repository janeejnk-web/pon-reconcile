'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parse } = require('../src/csv.js');

test('Excel sep= on the first nonblank line overrides delimiter inference', () => {
  for (const delimiter of [',', ';', '\t']) {
    for (const eol of ['\n', '\r\n', '\r']) {
      const nested = delimiter === ',' ? ';' : ',';
      const name = 'Site' + nested + 'Port';
      const input = [
        '\uFEFF', '  ', 'SeP=' + delimiter, '', 'SN' + delimiter + name,
        '0007' + delimiter + 'East' + nested + '0/1/3',
      ].join(eol);
      assert.deepEqual(parse(input), {
        headers: ['SN', name],
        rows: [['0007', 'East' + nested + '0/1/3']],
        delimiter,
      });
    }
  }
});

test('the directive must be an entire unquoted line before the header', () => {
  assert.deepEqual(parse('sep=,Port\n0001,East').headers, ['sep=', 'Port']);
  assert.deepEqual(parse('"sep=;"\n0001').headers, ['sep=;']);
  assert.deepEqual(parse('SN,Port\nsep=,\n0001,"East\nsep=;\nEnd"').rows,
    [['sep=', ''], ['0001', 'East\nsep=;\nEnd']]);
  assert.deepEqual(parse('SN\nsep=;\nsep=|\nsep=\t').rows, [['sep=;'], ['sep=|'], ['sep=\t']]);
});

test('unsupported Excel separators fail clearly without echoing input', () => {
  for (const separator of ['', '|', ':', '\\t', 'private-separator']) {
    assert.throws(() => parse('SEP=' + separator + '\nSN\n0007'), error =>
      /unsupported sep= directive.*comma.*semicolon.*tab/i.test(error.message) &&
      !error.message.includes('private-separator'));
  }
});

test('Excel directives neither replace required records nor bypass header checks', () => {
  for (const input of ['sep=;', '\uFEFFSEP=,\r\n  ', 'sep=\t\n\n']) {
    assert.throws(() => parse(input), /header.*sep=/i);
  }
  assert.throws(() => parse('sep=;\nSN;Location\n  \n'), /no data/i);
  assert.throws(() => parse('sep=\t\n\tPort\n0007\t1'), /name/i);
  assert.throws(() => parse('sep=,\nSN, sn\n0007,0008'), /duplicate/i);
  assert.throws(() => parse('sep=;\nSN;Location\n"0007";"A\nB"\n0008'), /record 3.*1 field.*2/i);
  assert.throws(() => parse('sep=;\nSN;Location\n"0007";"A\0B"'), /NUL/i);
});

test('spaces after closing quotes are padding, while spaces inside fields are data', () => {
  const input = '"SN"   ,"Port"   \r\n" 0007 "   ,"Zone ""A"" "    \n0008  ,"Line\nTwo"   ';
  assert.deepEqual(parse(input).rows, [[' 0007 ', 'Zone "A" '], ['0008  ', 'Line\nTwo']]);
  assert.deepEqual(parse('sep=;\nSN;Port\n"1"  ;""   \r"2" ;  ').rows, [['1', ''], ['2', '  ']]);
});

test('quoted TSV padding preserves adjacent tabs, trailing tabs and quoted tabs', () => {
  for (const prefix of ['', 'sep=\t\n']) {
    const table = parse(prefix + '"SN"  \t"Site"\t"Port"\n"0007" \t\t"1\t2" \n"0008"\t"East"  \t');
    assert.deepEqual(table.rows, [['0007', '', '1\t2'], ['0008', 'East', '']]);
    assert.throws(() => parse(prefix + 'SN\tPort\n"0007" \t\tEast'), /record 2.*3 fields/i);
  }
});

test('padding does not excuse malformed quotes or unexpected delimiters', () => {
  for (const tail of ['oops', ' "another"', '\t', '\u00a0', ' ;']) {
    assert.throws(() => parse('sep=,\nSN,Port\n"0007"  ' + tail + ',1'), /record 2.*closing quote/i);
  }
  assert.throws(() => parse('sep=;\nSN;Port\n"0007" ;"abc'), /record 2.*unclosed/i);
  assert.throws(() => parse('sep=;\nSN;Port\n00"07;1'), /record 2.*unquoted/i);
});

test('the 512-character bound counts trimmed, decoded Unicode names only', () => {
  const wide = '🌐'.repeat(512);
  const escaped = '""'.repeat(512);
  const longData = 'x'.repeat(3000);
  assert.deepEqual(parse('  ' + wide + '  ,"' + escaped + '" \n0007,' + longData), {
    headers: [wide, '"'.repeat(512)],
    rows: [['0007', longData]],
    delimiter: ',',
  });
  for (const name of ['a'.repeat(513), wide + 'a', '"' + escaped + 'z"', '"' + '""'.repeat(100000) + '"']) {
    assert.throws(() => parse('SN,' + name + '\n1,2'), /header.*512 characters/i);
  }
});
