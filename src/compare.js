// The browser and the CLI use exactly the same matching rules.
(function () {
  "use strict";

  const printed = /^([A-Za-z0-9]{4})[:-]?([0-9A-Fa-f]{8})$/;
  const encoded = /^[0-9A-Fa-f]{16}$/;

  function normalizeSerial(raw) {
    if (typeof raw !== "string") return null;

    const value = raw.trim();
    const parts = printed.exec(value);
    if (parts) return (parts[1] + parts[2]).toUpperCase();
    if (!encoded.test(value)) return null;

    // Decode only uppercase letters and digits. Folding a lowercase byte
    // would merge distinct binary identifiers, e.g. 0x61 and 0x41.
    let vendor = "";
    for (let i = 0; i < 8; i += 2) {
      vendor += String.fromCharCode(parseInt(value.slice(i, i + 2), 16));
    }
    if (!/^[A-Z0-9]{4}$/.test(vendor)) return value.toUpperCase();
    return (vendor + value.slice(8)).toUpperCase();
  }

  function classify(before, after) {
    // Ambiguous identities take precedence even when the other side is empty.
    if (before.length > 1 || after.length > 1) return "duplicate";
    if (!before.length) return "added";
    if (!after.length) return "missing";

    const from = before[0].location.trim();
    const to = after[0].location.trim();
    if (!from || !to) return "matched";
    return from === to ? "unchanged" : "moved";
  }

  /**
   * Group exact identities in first-seen order, visiting the old inventory first.
   * Each source record appears once. Record numbers count data rows from one
   * independently in each file, even when a CSV field spans multiple lines.
   */
  function compare(before, after) {
    const results = [];
    const bySerial = new Map();

    function collect(rows, side) {
      rows.forEach((row, index) => {
        const serial = normalizeSerial(row.serial);
        let group = bySerial.get(serial);
        if (!group) {
          group = {
            status: serial === null ? "invalid" : null,
            serial: serial ?? String(row.serial ?? "").trim(),
            before: [],
            after: []
          };
          results.push(group);
          // Invalid inputs are individual findings, never shared identities.
          if (serial !== null) bySerial.set(serial, group);
        }
        group[side].push({
          serial: row.serial ?? "",
          location: row.location ?? "",
          record: index + 1
        });
      });
    }

    collect(before, "before");
    collect(after, "after");
    for (const group of results) {
      if (group.status === null) group.status = classify(group.before, group.after);
    }
    return results;
  }

  const api = Object.freeze({ compare, normalizeSerial });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else globalThis.PonCompare = api;
})();
