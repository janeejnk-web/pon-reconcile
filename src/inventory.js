// One mapping and export path for the offline page and the command line.
(function () {
  'use strict';
  const csv = typeof module !== 'undefined' ? require('./csv.js') : globalThis.PonCSV;
  const engine = typeof module !== 'undefined' ? require('./compare.js') : globalThis.PonCompare;
  const findings = ['missing', 'added', 'moved', 'duplicate', 'invalid'];
  const isFinding = status => findings.includes(status);
  const serialNames = ['serial', 'sn', 'ontsn', 'onusn', 'serialnumber', 'ontserial',
    'onuserial', 'ontserialnumber', 'onuserialnumber', 'gponsn', 'gponserial', 'gponserialnumber'];
  const locationNames = ['location', 'fsp', 'port', 'pon', 'ponport', 'ponlocation', 'interface'];

  function inspect(headers) {
    function detect(names) {
      const hits = headers.filter(h => names.includes(h.toLowerCase().replace(/[ _./-]/g, '')));
      // Never silently pick one of several plausible columns.
      return hits.length === 1 ? hits[0] : '';
    }
    return { serial: detect(serialNames), location: detect(locationNames) };
  }

  function extract(table, mapping, label) {
    const sn = table.headers.indexOf(mapping.serial);
    const port = mapping.location ? table.headers.indexOf(mapping.location) : -1;
    if (sn < 0) throw new Error(label + ': choose a serial number column.');
    if (mapping.location && port < 0) throw new Error(label + ': location column not found.');
    if (sn === port) throw new Error(label + ': choose different columns for serial and location.');
    return table.rows.map(row => ({serial: row[sn], location: port < 0 ? '' : row[port]}));
  }

  function reconcile(before, after, left = inspect(before.headers), right = inspect(after.headers)) {
    const results = engine.compare(extract(before, left, 'Before'), extract(after, right, 'After'));
    const counts = Object.fromEntries([...findings, 'unchanged', 'matched'].map(key => [key, 0]));
    for (const group of results) counts[group.status]++;
    return { counts, results };
  }

  // One line per source record for duplicates so there is never an implied pairing.
  function reportCSV(results) {
    const cols = ['status','serial','before_record','before_serial','before_location',
      'after_record','after_serial','after_location'];
    const rows = [cols];
    function add(group, left, right) {
      rows.push([group.status, group.serial, left?.record ?? '', left?.serial ?? '',
        left?.location ?? '', right?.record ?? '', right?.serial ?? '', right?.location ?? '']);
    }
    for (const group of results) {
      if (group.status === 'duplicate') {
        for (const row of group.before) add(group, row, null);
        for (const row of group.after) add(group, null, row);
      } else {
        add(group, group.before[0], group.after[0]);
      }
    }
    return csv.stringify(rows);
  }

  const api = Object.freeze({inspect, reconcile, reportCSV, isFinding});
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.PonInventory = api;
})();
