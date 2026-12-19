// Aggregate reports must never read or copy identifiers from source records.
(function () {
  'use strict';

  const pair = (b, a) => b === 1 && a === 1;
  // Display text and expected numbers of records come from this fixed list.
  const categories = {
    missing: ['Missing', 'Only in Before.', (b, a) => b === 1 && a === 0],
    added: ['Added', 'Only in After.', (b, a) => b === 0 && a === 1],
    moved: ['Moved', 'The same serial has different location labels.', pair],
    duplicate: ['Duplicate', 'A serial repeats in either file. All its rows form one group.', (b, a) => b > 1 || a > 1],
    invalid: ['Invalid', 'Each empty or unrecognized serial counts separately.', (b, a) => b + a === 1],
    unchanged: ['Unchanged', 'Both serial and location match.', pair],
    matched: ['Matched', 'Serials match. A missing location prevents comparison.', pair],
  };

  function rowCount(rows) {
    if (!Array.isArray(rows)) throw new TypeError('Expected a list of source records.');
    let count = 0;
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new TypeError('Invalid source record.');
      }
      count++;
    }
    return count;
  }

  function summarize(results) {
    if (!Array.isArray(results)) throw new TypeError('Expected a list of comparison groups.');
    const counts = Object.fromEntries(Object.keys(categories).map(key => [key, 0]));
    let beforeRows = 0;
    let afterRows = 0;
    let groups = 0;
    for (const group of results) {
      const status = group?.status;
      if (typeof status !== 'string' || !Object.hasOwn(categories, status)) {
        throw new TypeError('Unknown comparison status.');
      }
      const b = rowCount(group.before);
      const a = rowCount(group.after);
      if (!categories[status][2](b, a)) throw new TypeError('Record counts do not match status.');
      beforeRows += b;
      afterRows += a;
      counts[status]++;
      groups++;
    }
    const findings = groups - counts.unchanged - counts.matched;
    return { beforeRows, afterRows, groups, findings, counts };
  }

  const css = `
*{box-sizing:border-box}
body{margin:0;background:#edf5f4;color:#152e45;font:15px/1.45 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:810px;margin:4vw auto;background:white;padding:clamp(18px,5vw,46px);border-top:5px solid #08756a}
header,footer{display:flex;justify-content:space-between;gap:1em;color:#476071;font-size:13px}
header strong{color:#05665e;letter-spacing:.02em}
h1{font-size:clamp(26px,5vw,36px);line-height:1.15;letter-spacing:-.036em;margin:26px 0 20px}
dl{display:grid;grid-template-columns:repeat(4,1fr);margin:0 0 24px;background:#eef8f6;border:1px solid #c1dfda;border-radius:10px}
dl div{padding:14px 16px}
dt{font-size:13px;font-weight:600;color:#3c5968}
dd{font-size:clamp(22px,4vw,28px);font-weight:700;letter-spacing:-.03em;margin:2px 0 0}
dl div:last-child dd{color:#006c60}
table{border-collapse:collapse;width:100%;text-align:left;font-size:14px}
th,td{padding:11px 6px;border-bottom:1px solid #dce7e7;vertical-align:top}
thead th{font-size:12px;letter-spacing:.05em;text-transform:uppercase;color:#05665e;border-color:#81b5ae}
tr>*:first-child{padding-left:0}
tr>*:nth-child(2){text-align:right;padding-right:24px;font-weight:700}
td:last-child{color:#385266;padding-right:0}
p{font-size:14px;line-height:1.55;margin:20px 0;color:#385266}
footer{border-top:1px solid #c1dfda;padding-top:14px}
@media screen and (max-width:570px){
  main{margin:0}
  dl{grid-template-columns:repeat(2,1fr)}
  table{font-size:13px}
  thead th{font-size:11px;letter-spacing:0}
  tr>*:nth-child(2){padding-right:9px}
}
@page{margin:15mm}
@media print{
  body{background:white}
  main{margin:0;padding:14px 0;max-width:none}
  th,td{padding-block:8px}
  tr,dl,footer{break-inside:avoid}
}`;

  // Only locally counted integers enter the HTML. The policy authenticates the
  // static CSS above. The build-independent summary test checks its hash.
  function toHTML(results) {
    const { beforeRows, afterRows, groups, findings, counts } = summarize(results);
    const number = value => value.toLocaleString('en-US');
    const rows = Object.entries(categories).map(([key, [label, detail]]) =>
      `<tr><th scope="row">${label}</th><td>${number(counts[key])}</td><td>${detail}</td></tr>`
    ).join('\n');
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'sha256-G3xhAJTwqlRCOzK+9e3qi8iEfHI5y9HGzJLjVMPpo5Q='; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Inventory summary · PON Reconcile</title>
<style media="all">${css}</style>
</head>
<body>
<main>
<header><strong>PON Reconcile</strong><span>v1.1.0</span></header>
<h1>Inventory summary</h1>
<dl>
<div><dt>Before rows</dt><dd>${number(beforeRows)}</dd></div>
<div><dt>After rows</dt><dd>${number(afterRows)}</dd></div>
<div><dt>Groups</dt><dd>${number(groups)}</dd></div>
<div><dt>Findings</dt><dd>${number(findings)}</dd></div>
</dl>
<table aria-label="All comparison groups">
<thead><tr><th scope="col">Status</th><th scope="col">Groups</th><th scope="col">Meaning</th></tr></thead>
<tbody>
${rows}
</tbody>
</table>
<p><strong>Findings</strong> include missing, added, moved, duplicate and invalid groups.
The totals cover all records in the two exports. A partial export can make an active device appear missing.
Check the original records before making changes.</p>
<footer><span>All groups</span><span>Counts only</span></footer>
</main>
</body>
</html>
`;
  }

  const api = Object.freeze({ summarize, toHTML });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.PonSummary = api;
})();
