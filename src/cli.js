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

  --before-serial NAME     Serial column in BEFORE.csv
  --after-serial NAME      Serial column in AFTER.csv
  --before-location NAME   Location column in BEFORE.csv
  --after-location NAME    Location column in AFTER.csv
  --no-location            Ignore both location columns
  --format csv|json        Report format (default csv)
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
      options: {
        help: { type: 'boolean', short: 'h' },
        format: { type: 'string', default: 'csv' },
        'changes-only': { type: 'boolean' },
        'fail-on-changes': { type: 'boolean' },
        'no-location': { type: 'boolean' },
        'before-serial': { type: 'string' },
        'after-serial': { type: 'string' },
        'before-location': { type: 'string' },
        'after-location': { type: 'string' },
      },
    });
  } catch {
    throw new InputError('Invalid option or missing option value. See --help.');
  }
  const { values, positionals } = parsed;
  if (values.help) return values;
  if (positionals.length !== 2) {
    throw new InputError('Provide a before file and an after file. See --help.');
  }
  if (!['csv', 'json'].includes(values.format)) {
    throw new InputError('Choose --format csv or --format json.');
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
  const location = options['no-location'] ? '' : explicitLocation ?? auto.location;
  if (!headers.includes(serial)) {
    throw new InputError(`Choose a valid serial column with --${side}-serial.`);
  }
  if (explicitLocation !== undefined && !headers.includes(explicitLocation)) {
    throw new InputError(`Choose a valid location column with --${side}-location.`);
  }
  if (serial === location) {
    throw new InputError(`Choose distinct ${side} columns or use --no-location.`);
  }
  return { serial, location };
}

function main(args) {
  const options = optionsFor(args);
  if (options.help) {
    process.stdout.write(HELP);
    return;
  }
  const before = readTable(options.before, 'before');
  const after = readTable(options.after, 'after');
  const { counts, results } = inventory.reconcile(
    before, after,
    columns(before.headers, 'before', options),
    columns(after.headers, 'after', options),
  );
  const findings = results.filter(row => inventory.isFinding(row.status));
  const selected = options['changes-only'] ? findings : results;
  const report = options.format === 'json'
    ? JSON.stringify({ counts, results: selected })
    : inventory.reportCSV(selected);

  process.stdout.write(report.endsWith('\n') ? report : report + '\n');
  process.stderr.write(Object.entries(counts).map(([key, value]) => `${key}=${value}`).join(' ') + '\n');
  if (options['fail-on-changes'] && findings.length) process.exitCode = 2;
}

try {
  main(process.argv.slice(2));
} catch (error) {
  const message = error instanceof InputError ? error.message : 'Could not compare the inventories.';
  process.stderr.write(`pon-reconcile: ${message}\n`);
  process.exitCode = 1;
}
