# Add a fictional import example

A small pair of files can catch a comparison error without any JavaScript changes.
In [reordered-slot](reordered-slot), one device moves from slot 01 to 03 on port
07. A different device replaces another on port 09. Expect one move, one
unchanged device, one missing device and one addition.

1. Copy [reordered-slot](reordered-slot) to a new folder beside it. Give the
   folder a short name describing the case.
2. Edit `before.csv` and `after.csv` **from scratch**. Keep each file to ten
   rows or fewer, plus a header. Use one serial column and only the location
   columns the app detects. Never use a real export, account, address,
   equipment ID or customer name.
3. Edit `expected.json`. Set each file’s `delimiter` to `","`, `";"` or `"\t"`.
   Copy the exact serial header and list location headers in site, frame,
   slot, port order, skipping unused parts. For serial-only files, use `[]`.
4. List each [status](../../README.md#read-the-report) with its normalized
   serial in `groups`. Follow first appearance in Before, then new entries
   in After. Count missing, added, moved, duplicate and invalid groups in
   `findings`. A repeated serial counts once.
5. From the project root, run `node --test test/community.test.js` with
   Node.js 20 or newer. Review all three files before [opening a pull request](../../CONTRIBUTING.md).

Use invented serials such as `DEMO00000021`, `DEMO-00000021`, `DEMO:00000021`
or `44454D4F00000021`. Use `INVALID` or a blank for bad input. For locations,
use `Lab-A` through `Lab-Z`, one to three digits per component, compact paths
such as `0/1/07`, or blanks. The test checks these formats, but only you can
verify that the values are fictional. Keep each file under 8 KiB.
