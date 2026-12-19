# PON Reconcile

Compare two GPON terminal inventories before and after a migration, port change or audit.
Find missing ONTs, new serials, changed locations and ambiguous records.
The browser app and command line run offline with no third-party dependencies.
Neither connects to an OLT or changes device configuration.

## Try it in a browser

1. Open the [releases page](https://github.com/janeejnk-web/pon-reconcile/releases) and download `pon-reconcile.html`. Open it in a modern browser. You can also extract the source ZIP and open `index.html` locally.
2. Select **Try example** to explore two fictional inventories.
3. For your own comparison, select the earlier export as **Before** and the later one as **After**.
4. Check the serial and optional location columns for each file, then compare.
5. Filter the results and export the matching rows as CSV. Clear filters to export the full report.

The [before](examples/before.csv) and [after](examples/after.csv) examples contain
7 and 9 data rows. You should see **9 groups**, including **5 findings**.
One ONT moved from `North / 02` to `South / 06`. Another appears twice in the later
export and needs manual review.

## Prepare your files

- Export UTF-8 text with a header and at least one data row. Each file may use commas,
  tabs or semicolons. Save Excel sheets as CSV first.
- Keep each file within 10 MiB, 50,000 data rows and 100 columns. Use unique,
  nonempty column names and the same number of fields on every row.
- **Choose the GPON serial column.** A MAC address written as 12 hex digits can
  pass the serial format check. Keep serials as text to preserve leading zeros.
- Use the same location convention in both files. If ports repeat across OLTs,
  include the OLT name and port in one column, such as `East / 0/1/7`.
- Compare exports covering the same equipment. An ONT absent from a partial export
  can appear missing even when it is in service.

## Read the report

| Status | Example count | Meaning |
| --- | ---: | --- |
| Missing | 1 | Serial appears only in Before. |
| Added | 1 | Serial appears only in After. |
| Moved | 1 | Both locations are present and differ. |
| Duplicate | 1 | The same serial occurs more than once in either file. Review every occurrence. |
| Invalid | 1 | A serial is empty or unrecognized. Each such record stays separate. |
| Unchanged | 3 | Serial and location match. |
| Matched | 1 | Serial matches, but at least one location is missing or unmapped. |

The first five statuses count as findings. Location comparison ignores spaces at
the ends but preserves case and internal spacing. A changed label can look like
a move. Check the source records before taking operational action.

Totals count groups. A duplicate takes precedence over any other status for
that serial. CSV exports give each occurrence its own line so you can investigate
without guessing which rows belong together. In the example, `DEMO00000005`
accounts for three of the 11 exported data rows. Record numbers start at 1
after each file's header and count data records, skipping blank lines.

Reports include serials and locations. Handle them like the original inventory.
The CSV writer prefixes potential spreadsheet formulas with an apostrophe.
For exact source field values, use the JSON report.

## How serial matching works

PON Reconcile trims surrounding whitespace and compares complete normalized serials.
It never substitutes vendor codes or pairs devices by suffix or location.

- **Printed form** uses four ASCII letters or digits and eight hexadecimal digits.
  A single dash or colon may separate the two parts. `demo-00000001`,
  `DEMO:00000001` and `DEMO00000001` share the same key.
- **Byte form** uses 16 hexadecimal digits. The first four bytes decode to a
  printed code only when all four represent uppercase ASCII letters or digits.
  For example, `44454D4F00000001` matches `DEMO00000001`. All other byte sequences
  retain their full hex identity. The lowercase bytes in `64656D6F00000001`
  therefore stay distinct.

[ITU-T G.984.3](https://www.itu.int/rec/T-REC-G.984.3/en) provides context for the
GPON serial byte layout. The input formats and matching rules above are specific
to this tool.

## Command line

Use Node.js 20 or later from the project directory. No package install is required.

```sh
node src/cli.js examples/before.csv examples/after.csv
node src/cli.js examples/before.csv examples/after.csv --changes-only --format json > findings.json
node src/cli.js --help
```

The CLI detects common column names in each input independently. To override
detection, supply exact header names.

```sh
node src/cli.js examples/before.csv examples/after.csv \
  --before-serial "ONT SN" --before-location "Location" \
  --after-serial "Serial Number" --after-location "PON Port"
```

Use `--no-location` for serial-only checks. The report goes to standard output
and totals for all groups go to standard error, even with `--changes-only`.
Exit codes are `0` for success, `1` for an error and `2` for findings when
`--fail-on-changes` is set.

## Build and contribute

Run `node --test` to check your changes. Run `node scripts/build.js` to create
`dist/pon-reconcile.html`, a single file you can carry to an offline workstation.

To report an issue, include a small pair of **fictional** exports and the
expected and actual results. Keep real inventories, customer details, equipment
identifiers and credentials out of issues and pull requests. For a code change,
add a focused test and check the browser example as well as the CLI.

Released under the [MIT License](LICENSE).
