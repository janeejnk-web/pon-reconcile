#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { parseArgs } = require('node:util');
const csv = require('./csv.js');
const inventory = require('./inventory.js');

const MAX_BYTES = 10 * 1024 * 1024;

const HELP = `Usage: node src/cli.js BEFORE.csv AFTER.csv [options]

Compare two local UTF-8 inventory files (up to 10 MiB each). Serial and
location columns are detected separately in each file. To override a
column, use its exact header, quoting names that contain spaces.
Repeat each location flag up to four times in comparable order, e.g.
--before-location OLT --before-location Port --after-location Site --after-location Port.

  --before-serial NAME     Serial column in BEFORE.csv
  --after-serial NAME      Serial column in AFTER.csv
  --before-location NAME   Location component in BEFORE.csv (repeatable)
  --after-location NAME    Location component in AFTER.csv (repeatable)
  --no-location            Ignore all location columns
  --format csv|json|summary
                           Report format (default csv). Summary produces
                           counts-only JSON and excludes device identifiers.
  --changes-only           Show only added, missing, moved, duplicate
                           and invalid results. Totals still cover all groups.
  --fail-on-changes        Exit with code 2 if any of those findings exist
  -h, --help               Show help

The report goes to stdout and totals go to stderr. No files are written.
Use -- before filenames starting with a dash. Exit codes are 0 for success,
1 for errors and 2 for findings when --fail-on-changes is enabled.
`;

class InputError extends Error {}

function optionsFor(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      tokens: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        format: { type: 'string', default: 'csv' },
        'changes-only': { type: 'boolean' },
        'fail-on-changes': { type: 'boolean' },
        'no-location': { type: 'boolean' },
        'before-serial': { type: 'string' },
        'after-serial': { type: 'string' },
        'before-location': { type: 'string', multiple: true },
        'after-location': { type: 'string', multiple: true },
      },
    });
  } catch {
    throw new InputError('Invalid option or missing option value. See --help.');
  }
  const { values, positionals } = parsed;
  if (values.help) return values;
  if (parsed.tokens.filter(t => t.kind === 'option' && t.name === 'format').length > 1) {
    throw new InputError('Specify --format only once.');
  }
  if (positionals.length !== 2) {
    throw new InputError('Provide a before file and an after file. See --help.');
  }
  if (!['csv', 'json', 'summary'].includes(values.format)) {
    throw new InputError('Choose --format csv, json or summary.');
  }
  if (values.format === 'summary' && values['changes-only']) {
    throw new InputError('Remove --changes-only because --format summary counts all groups.');
  }
  if (values['no-location'] &&
      (values['before-location'] !== undefined || values['after-location'] !== undefined)) {
    throw new InputError('Use --no-location alone or specify location columns.');
  }
  return { ...values, before: positionals[0], after: positionals[1] };
}

function readTable(path, side) {
  // Do not include OS paths, header values or CSV fields in diagnostics.
  let bytes;
  try {
    const stat = fs.statSync(path);
    if (!stat.isFile()) throw new InputError(`The ${side} input must be a regular file.`);
    if (stat.size > MAX_BYTES) throw new InputError(`The ${side} file exceeds 10 MiB.`);
    bytes = fs.readFileSync(path);
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError(`Cannot read the ${side} file. Check the path and permissions.`);
  }
  if (bytes.length > MAX_BYTES) throw new InputError(`The ${side} file exceeds 10 MiB.`);
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    throw new InputError(`The ${side} file must use UTF-8 encoding.`);
  }
  try {
    return csv.parse(text);
  } catch (error) {
    // csv.parse supplies safe diagnostics containing only record and field counts.
    throw new InputError(`Invalid ${side} CSV. ${error.message}`);
  }
}

function columns(headers, side, options) {
  const auto = inventory.inspect(headers);
  const serial = options[`${side}-serial`] ?? auto.serial;
  const explicitLocation = options[`${side}-location`];
  const location = options['no-location'] ? [] : explicitLocation ?? inventory.suggestLocations(headers);
  if (!headers.includes(serial)) {
    throw new InputError(`Choose a valid serial column with --${side}-serial.`);
  }
  if (location.some(name => !headers.includes(name))) {
    throw new InputError(`Choose a valid location column with --${side}-location.`);
  }
  if (location.includes(serial)) {
    throw new InputError(`Choose distinct ${side} columns or use --no-location.`);
  }
  return { serial, location, autoLocation: explicitLocation === undefined };
}

function main(args) {
  const options = optionsFor(args);
  if (options.help) {
    process.stdout.write(HELP);
    return;
  }
  const before = readTable(options.before, 'before');
  const after = readTable(options.after, 'after');
  const left = columns(before.headers, 'before', options);
  const right = columns(after.headers, 'after', options);
  if (Boolean(left.location.length) !== Boolean(right.location.length)) {
    if (!left.autoLocation || !right.autoLocation) {
      throw new InputError('Map a location on both sides with --before-location and --after-location.');
    }
    process.stderr.write('Location detected in only one file. Comparing serial numbers only.\n');
  }
  const { counts, results } = inventory.reconcile(before, after, left, right);
  const findings = results.filter(row => inventory.isFinding(row.status));
  const selected = options['changes-only'] ? findings : results;
  let report;
  if (options.format === 'summary') {
    report = JSON.stringify(require('./summary.js').summarize(results));
  } else if (options.format === 'json') {
    report = JSON.stringify({ counts, results: selected });
  } else {
    report = inventory.reportCSV(selected);
  }

  process.stdout.write(report.endsWith('\n') ? report : report + '\n');
  process.stderr.write(Object.entries(counts).map(([key, value]) => `${key}=${value}`).join(' ') + '\n');
  if (options['fail-on-changes'] && findings.length) process.exitCode = 2;
}

try {
  main(process.argv.slice(2));
} catch (error) {
  let message = 'Could not compare the inventories.';
  if (error instanceof InputError) message = error.message;
  if (error instanceof inventory.MappingError) {
    message = error.message + ' Set --before-location and --after-location or use --no-location.';
  }
  process.stderr.write(`pon-reconcile: ${message}\n`);
  process.exitCode = 1;
}
