# PON Reconcile

**[Try the live example](https://janeejnk-web.github.io/pon-reconcile/#example)** · [Download offline HTML](https://github.com/janeejnk-web/pon-reconcile/releases/latest/download/pon-reconcile.html) · [Field guide](guide/field-check.md) · [മലയാളം](guide/malayalam.md) · [Give feedback](https://github.com/janeejnk-web/pon-reconcile/issues/new/choose)

Compare two GPON terminal inventories before and after a migration, port change or audit.
Find missing ONTs, new serials, changed locations and ambiguous records.
The browser app and command line run offline with no third-party dependencies.
Neither connects to an OLT or changes device configuration.

## Did an ONT move to another OLT but keep the same port?

<a href="https://janeejnk-web.github.io/pon-reconcile/#sites"><img src="guide/demo-qr.svg" width="135" height="135" align="right" alt="Scan this QR code to try the fictional multi-OLT comparison on a phone"></a>

[Run this example](https://janeejnk-web.github.io/pon-reconcile/#sites) with the fictional [original](examples/sites-before.csv) and [updated](examples/sites-after.csv) exports. The tool recognizes the same serial in two different formats and checks its location across the network.

Select **Moved** and then **Matched**. What tells you whether the second location is complete? The hints are available in English and Malayalam. No login or files are needed.

[Tell us what was unclear](https://github.com/janeejnk-web/pon-reconcile/discussions/1) · [Print a team exercise](https://janeejnk-web.github.io/pon-reconcile/guide/try.html)

<br clear="right">

| GPON serial | Before | After | Finding |
| --- | --- | --- | --- |
| `DEMO00000001` | North / 0 / 1 / 07 | South / 0 / 1 / 07 | Moved |
| `DEMO00000002` | North / 0 / 1 / 08 | North / 0 / 1 / 08 | Unchanged |
| `DEMO00000003` | South / 0 / 2 / 09 | Slot unavailable | Matched, location unknown |

## Try it in a browser

1. Open [PON Reconcile](https://janeejnk-web.github.io/pon-reconcile/) in a modern browser. For an offline workstation, download the single HTML file above or open `index.html` from the extracted source ZIP.
2. Select **Try example** to explore two fictional inventories.
3. Select **Use my files**. Choose your files or paste spreadsheet rows including the header. Use the earlier export as **Before** and the later one as **After**.
4. Check the serial and optional location columns for each file, then compare.
5. Choose **Save summary** to download a printable HTML report with all counts and no identifiers. **Export CSV** includes the detailed rows matching the current filters across all pages.

File parsing and comparison run on your device. The hosted page loads its code from GitHub Pages. The app makes no requests with your inputs and has no analytics. Use the standalone download when you need to work completely offline.

**Share demo** copies a fixed link to the fictional multi-OLT example. Your own data, results and filters stay out of the link. If a colleague sent you the demo, you can reply to them with one thing that was hard to understand. Please keep screenshots and real device details private.

The [before](examples/before.csv) and [after](examples/after.csv) examples contain
7 and 9 data rows. You should see **9 groups**, including **5 findings**.
One ONT moved from `North / 02` to `South / 06`. Another appears twice in the later
export and needs manual review.

## Prepare your files

- Export UTF-8 text with a header and at least one data row. Each file may use commas,
  tabs or semicolons. Save Excel sheets as CSV or paste a range directly. An optional
  `sep=` line accepts a comma, semicolon or literal tab as its first nonblank line.
- Keep each file within 10 MiB, 50,000 data rows and 100 columns. Use unique,
  nonempty column names up to 512 characters and the same number of fields on every row.
- **Choose the GPON serial column.** A MAC address written as 12 hex digits can
  pass the serial format check. Keep serials as text to preserve leading zeros.
- Use the same location convention in both files. If ports repeat across OLTs,
  combine up to four columns in the same order on both sides, for example OLT,
  frame, slot and port. The app suggests unambiguous column names. Check the
  suggestions and use **Add location column** or **Remove column** to adjust them.
  An incomplete location skips move detection for that row.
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

Detailed CSV and JSON include serials and locations. Handle them like the original inventory.
The CSV writer prefixes potential spreadsheet formulas with an apostrophe.
JSON preserves raw serial fields. Composite locations use a space, slash and
space between trimmed parts. Backslashes and literal separator slashes in
individual parts are escaped. A single location column retains its original value.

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

Repeat each location flag to set the component order. For a counts-only JSON report, use `--format summary`. It covers all groups and cannot be combined with `--changes-only`.

```sh
node src/cli.js examples/sites-before.csv examples/sites-after.csv \
  --before-location OLT --before-location Frame --before-location Slot --before-location Port \
  --after-location Site --after-location Frame --after-location Slot --after-location Port \
  --format summary
```

Use `--no-location` for serial-only checks. The report goes to standard output
and totals for all groups go to standard error, even with `--changes-only`.
Exit codes are `0` for success, `1` for an error and `2` for findings when
`--fail-on-changes` is set.

## Build and contribute

Want to help without writing JavaScript? [Fork the project](https://github.com/janeejnk-web/pon-reconcile/fork) and [add a fictional import example](examples/community/README.md). Each example becomes a test for future releases. If this tool is useful to you, a GitHub star makes it easy to find again.

Run `node --test` to check your changes. Run `node scripts/build.js` to create
`dist/pon-reconcile.html`, a single file you can carry to an offline workstation.

See [Contributing](CONTRIBUTING.md) for the test checklist. To report an issue, include a small pair of **fictional** exports and the
expected and actual results. Keep real inventories, customer details, equipment
identifiers and credentials out of issues and pull requests. For a code change,
add a focused test and check the browser example as well as the CLI.

Released under the [MIT License](LICENSE).
