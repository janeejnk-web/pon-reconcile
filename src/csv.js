// Shared by the browser and CLI. No file or network access.
(function () {
  'use strict';

  const DELIMITERS = [',', ';', '\t'];
  const MAX_HEADER_LENGTH = 512;
  const MAX_COLUMNS = 100;
  const MAX_ROWS = 50000;

  function newline(ch) {
    return ch === '\r' || ch === '\n';
  }

  // Return the start of the whole line, including any leading TSV delimiter.
  function firstNonblankLine(text, offset = 0) {
    const first = text.slice(offset).search(/\S/u);
    if (first < 0) return -1;
    const at = offset + first;
    return Math.max(text.lastIndexOf('\n', at), text.lastIndexOf('\r', at)) + 1;
  }

  // Look only at the first logical record. A quoted header can contain any
  // delimiter, escaped quotes, or a newline without affecting the counts.
  function detectDelimiter(text, start) {
    const counts = new Map(DELIMITERS.map(ch => [ch, 0]));
    let quoted = false;
    for (let i = start; i < text.length; i++) {
      const ch = text[i];
      if (ch === '"') {
        if (quoted && text[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted) {
        if (newline(ch)) break;
        if (counts.has(ch)) counts.set(ch, counts.get(ch) + 1);
      }
    }
    const highest = Math.max(...counts.values());
    if (!highest) return ','; // One column.
    const winners = [...counts.keys()].filter(ch => counts.get(ch) === highest);
    if (winners.length > 1) {
      throw new Error('Ambiguous CSV header. Quote any column names containing commas, tabs or semicolons.');
    }
    return winners[0];
  }

  function decodeField(raw, quoted, header) {
    if (!header) return quoted ? raw.replace(/""/g, '"') : raw;
    const trimmed = raw.trim();
    // Each Unicode code point takes at most two UTF-16 units, even when
    // escaped as a doubled quote. Bound allocations before unescaping.
    if (trimmed.length <= 2 * MAX_HEADER_LENGTH) {
      const name = quoted ? trimmed.replace(/""/g, '"') : trimmed;
      if ([...name].length <= MAX_HEADER_LENGTH) return name;
    }
    throw new Error(`CSV header names cannot exceed ${MAX_HEADER_LENGTH} characters.`);
  }

  function parse(text) {
    if (typeof text !== 'string') throw new TypeError('Expected CSV text.');
    if (text.includes('\0')) throw new Error('File contains NUL bytes. Export it as UTF-8 CSV.');
    if (text.startsWith('\uFEFF')) text = text.slice(1);

    let pos = firstNonblankLine(text);
    if (pos === -1) throw new Error('The CSV file is empty.');

    // Excel's optional sep= line precedes the header. Do not trim the
    // separator: in a TSV it is a literal tab. Quoted values are ordinary data.
    const directive = /^sep=([^\r\n]*)(?:\r\n?|\n|$)/i.exec(text.slice(pos));
    let delimiter;
    if (directive && DELIMITERS.includes(directive[1])) {
      delimiter = directive[1];
      pos = firstNonblankLine(text, pos + directive[0].length);
      if (pos === -1) throw new Error('The CSV needs a header after the sep= directive.');
    } else if (directive && !DELIMITERS.some(ch => directive[1].includes(ch))) {
      // A line like "sep=,Port" is a regular multi-column header.
      throw new Error('Unsupported sep= directive. Use a comma, semicolon or literal tab.');
    } else {
      delimiter = detectDelimiter(text, pos);
    }
    const rows = [];
    let headers;

    while (pos < text.length) {
      const record = headers ? rows.length + 2 : 1;
      const row = [];
      let blank = true;
      while (true) {
        if (row.length === MAX_COLUMNS) {
          throw new Error(`Record ${record} exceeds the limit of ${MAX_COLUMNS} columns.`);
        }
        if (text[pos] === '"') {
          blank = false;
          const start = ++pos;
          let end = text.indexOf('"', pos);
          while (end !== -1 && text[end + 1] === '"') {
            end = text.indexOf('"', end + 2);
          }
          if (end === -1) throw new Error(`Record ${record} has an unclosed quote.`);
          row.push(decodeField(text.slice(start, end), true, !headers));
          pos = end + 1;
          // Some exports pad closed quotes with spaces. A tab is never padding.
          while (text[pos] === ' ') pos++;
          if (pos < text.length && text[pos] !== delimiter && !newline(text[pos])) {
            throw new Error(`Record ${record} has unexpected text after a closing quote.`);
          }
        } else {
          const start = pos;
          while (pos < text.length && text[pos] !== delimiter && !newline(text[pos])) {
            if (text[pos] === '"') throw new Error(`Record ${record} has a quote in an unquoted field.`);
            pos++;
          }
          const value = text.slice(start, pos);
          if (value.trim()) blank = false;
          row.push(decodeField(value, false, !headers));
        }
        if (text[pos] !== delimiter) break;
        blank = false; // Explicit empty cells are data, even if all are empty.
        pos++;
      }

      if (text[pos] === '\r') pos++;
      if (text[pos] === '\n') pos++;
      if (blank) continue;
      if (!headers) {
        headers = row;
        if (headers.includes('')) throw new Error('Each CSV header column needs a name.');
        if (new Set(headers.map(h => h.toLowerCase())).size !== headers.length) {
          throw new Error('Duplicate CSV header names. Give each column a unique name.');
        }
      } else {
        if (rows.length === MAX_ROWS) throw new Error('The CSV exceeds the limit of 50,000 data rows.');
        if (row.length !== headers.length) {
          const unit = row.length === 1 ? 'field' : 'fields';
          throw new Error(`Record ${record} has ${row.length} ${unit}. Expected ${headers.length}.`);
        }
        rows.push(row);
      }
    }
    if (!rows.length) throw new Error('The CSV has a header but no data rows.');
    return { headers, rows, delimiter };
  }

  function encodeCell(value) {
    let cell = String(value);
    if (cell.includes('\0')) throw new Error('Cannot export a cell containing NUL bytes.');
    // Quoting alone does not stop spreadsheet applications evaluating formulas.
    // Check past whitespace and invisible characters, including a pasted BOM.
    if (/^[\s\p{Cf}\p{Cc}]*[=+@\-＝＋＠－]|^\p{Cc}/u.test(cell)) {
      cell = "'" + cell;
    }
    if (!cell || /[,;"\r\n\t]|^\s|\s$/u.test(cell)) {
      return '"' + cell.replace(/"/g, '""') + '"';
    }
    return cell;
  }

  function stringify(rows) {
    return rows.map(row => row.map(encodeCell).join(',') + '\r\n').join('');
  }

  const api = { parse, stringify };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.PonCSV = api;
})();
