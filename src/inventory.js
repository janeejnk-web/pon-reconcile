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

  const locationParts = {
    site: ['olt', 'oltname', 'oltid', 'site', 'sitename', 'siteid', 'oltsite'],
    frame: ['frame', 'frameid', 'frameno', 'framenumber'],
    slot: ['slot', 'slotid', 'slotno', 'slotnumber'],
    port: locationNames
  };
  const key = header => header.toLowerCase().replace(/[ _./-]/g, '');
  const candidates = (headers, names) => headers.filter(h => names.includes(key(h)));

  function inspect(headers) {
    function detect(names) {
      const hits = candidates(headers, names);
      // Never silently pick one of several plausible columns.
      return hits.length === 1 ? hits[0] : '';
    }
    return { serial: detect(serialNames), location: detect(locationNames) };
  }

  // Build a path in network order even if the columns arrived in another order.
  function suggestLocations(headers) {
    const parts = [];
    for (const [role, names] of Object.entries(locationParts)) {
      const hits = candidates(headers, names);
      if (hits.length > 1 || (role === 'port' && !hits.length)) return [];
      if (hits.length) parts.push(hits[0]);
    }
    // F/S/P already includes the frame and slot. Avoid redundant mappings.
    if (key(parts.at(-1)) === 'fsp' &&
        candidates(parts, [...locationParts.frame, ...locationParts.slot]).length) return [];
    return parts;
  }

  function automatic(headers) {
    return {serial: inspect(headers).serial, location: suggestLocations(headers), autoLocation: true};
  }

  class MappingError extends Error {}

  function locations(mapping) {
    const names = mapping.location;
    return Array.isArray(names) ? names : names ? [names] : [];
  }

  function validateLocations(left, right) {
    const before = locations(left);
    const after = locations(right);
    for (const names of [before, after]) {
      if (names.length > 4) throw new MappingError('Choose at most four location columns per file.');
      if (new Set(names).size !== names.length) {
        throw new MappingError('Choose distinct location columns without repeats.');
      }
    }
    if (!before.length || !after.length) return;
    if (before.length !== after.length) {
      throw new MappingError('Choose the same number of location columns in both files or ignore location.');
    }
    if (left.autoLocation && right.autoLocation) {
      const role = name => key(name) === 'fsp' ? 'fsp' : Object.keys(locationParts).find(k => locationParts[k].includes(key(name)));
      if (before.some((name, index) => role(name) !== role(after[index]))) {
        throw new MappingError('Detected different location fields. Choose comparable columns in the same order.');
      }
    }
  }

  function formatLocation(row, indexes) {
    if (!indexes.length) return '';
    if (indexes.length === 1) return row[indexes[0]];
    const parts = indexes.map(index => row[index].trim());
    if (parts.includes('')) return '';
    // Escape literal separators and backslashes so different tuples remain distinct.
    // Cover boundary cases too, e.g. ['A /', 'B'] and ['A', '/ B'].
    // Slashes within a compact port label like 0/2/4 stay readable.
    return parts.map(value => value.replace(/\\/g, '\\\\').replace(/(^| )\/(?= |$)/g, '$1\\/')).join(' / ');
  }

  function extract(table, mapping, label) {
    const sn = table.headers.indexOf(mapping.serial);
    const indexes = locations(mapping).map(header => table.headers.indexOf(header));
    if (sn < 0) throw new MappingError(label + ': choose a serial number column.');
    if (indexes.includes(-1)) throw new MappingError(label + ': location column not found.');
    if (indexes.includes(sn)) throw new MappingError(label + ': choose different columns for serial and location.');
    return table.rows.map(row => ({serial: row[sn], location: formatLocation(row, indexes)}));
  }

  function reconcile(before, after, left = automatic(before.headers), right = automatic(after.headers)) {
    validateLocations(left, right);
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

  const api = Object.freeze({
    inspect, suggestLocations, validateLocations, MappingError, reconcile, reportCSV, isFinding
  });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalThis.PonInventory = api;
})();
