(function () {
  'use strict';

  const find = id => document.getElementById(id);
  const number = n => n.toLocaleString('en-US');
  const label = (n, unit) => number(n) + ' ' + unit + (n === 1 ? '' : 's');
  const title = text => text.charAt(0).toUpperCase() + text.slice(1);
  const shorten = value => value.length > 128 ? value.slice(0, 125) + '…' : value;
  const pageSize = 50;
  const { inspect, reconcile, reportCSV, isFinding } = window.PonInventory;
  const compare = find('compare');
  const report = find('report');
  const search = find('search');
  const defaultTip = find('tip').textContent;
  const hints = {
    missing: 'Present only in Before.',
    added: 'Present only in After.',
    moved: 'The two location labels differ.',
    duplicate: 'Multiple records share a serial. Check each source row.',
    invalid: 'Missing or unrecognized serial. Check the source row.',
    unchanged: 'Both the serial and location match.',
    matched: 'The serial matches. At least one location is unavailable.'
  };
  let groups = [], filtered = [], status = 'all', page = 0;
  const sources = [];

  function element(type, name, value) {
    const node = document.createElement(type);
    node.className = name;
    node.textContent = value;
    return node;
  }

  function resetReport() {
    groups = [];
    filtered = [];
    report.hidden = true;
    find('rows').replaceChildren();
    find('chips').replaceChildren();
    search.value = '';
    const hasAny = sources.some(s => s.table || s.loading || s.error.textContent);
    find('demo').hidden = hasAny;
    find('reset').hidden = !hasAny;
    compare.disabled = !sources.every(s => s.table && s.serial.value && !s.error.textContent);
    const ready = sources.every(s => s.table);
    const demo = sources.some(s => s.example);
    find('tip').textContent = ready
      ? (demo ? 'Example data · ' : '') + (sources.some(s => !s.location.value)
        ? 'Serial matching only. Choose both locations to detect moves.'
        : 'Check that both location columns use the same format.')
      : defaultTip;
  }

  function source(name, index) {
    const card = find('source').content.firstElementChild.cloneNode(true);
    const pick = selector => card.querySelector(selector);
    const input = pick('input');
    const drop = pick('.drop');
    const remove = pick('.remove');
    const mapping = pick('.mapping');
    const serial = pick('.serial');
    const location = pick('.location');
    const error = pick('.error');
    const state = {error, serial, location, clear, load, table:null, example:false, loading:false};
    let generation = 0;
    pick('.number').textContent = '0' + index;
    pick('.title').textContent = name;
    drop.querySelector('small').textContent = index === 1 ? 'Original inventory' : 'Updated inventory';
    for (const [target, text] of [[drop,'Choose file'],[input,'CSV file'],[remove,'Remove file'],
      [serial,'Serial number'],[location,'Location']]) {
      target.setAttribute('aria-label', name + ' · ' + text);
    }

    function clear() {
      generation++;
      state.table = null;
      state.loading = state.example = false;
      error.textContent = input.value = pick('.filename').textContent = pick('.size').textContent = '';
      serial.replaceChildren();
      location.replaceChildren();
      drop.hidden = drop.disabled = false;
      mapping.hidden = remove.hidden = true;
      resetReport();
    }

    function check() {
      error.textContent = !serial.value ? 'Choose the GPON serial number column.'
        : serial.value === location.value ? 'Choose different columns for serial and location.' : '';
      resetReport();
    }

    async function load(file, example = false) {
      clear();
      const request = generation;
      state.loading = drop.disabled = true;
      resetReport();
      try {
        if (!file) throw new Error('Choose exactly one CSV file.');
        if (file.size > 10 * 1024 * 1024) throw new Error('This file exceeds 10 MiB.');
        const bytes = await file.arrayBuffer();
        if (request !== generation) return;
        let text;
        try {
          text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
        } catch {
          throw new Error('Export this file as a UTF-8 CSV and try again.');
        }
        const table = window.PonCSV.parse(text);
        const columns = inspect(table.headers);
        serial.add(new Option('Choose a column', ''));
        location.add(new Option('Ignore location', ''));
        for (const heading of table.headers) {
          serial.add(new Option(shorten(heading), heading));
          location.add(new Option(shorten(heading), heading));
        }
        serial.value = columns.serial;
        location.value = columns.location;
        pick('.filename').textContent = file.name;
        pick('.size').textContent = label(table.rows.length, 'row');
        state.example = example;
        state.table = table;
        mapping.hidden = remove.hidden = false;
        drop.hidden = true;
        check();
      } catch (problem) {
        if (request !== generation) return;
        error.textContent = problem instanceof DOMException
          ? 'Cannot open this file. Choose a local CSV.' : problem.message;
      } finally {
        if (request === generation) {
          drop.disabled = state.loading = false;
          resetReport();
        }
      }
    }

    drop.onclick = () => input.click();
    input.onchange = () => { if (input.files.length) load(input.files[0]); };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('drag'); };
    drop.ondragleave = () => drop.classList.remove('drag');
    drop.ondrop = e => {
      e.preventDefault();
      drop.classList.remove('drag');
      load(e.dataTransfer.files.length === 1 ? e.dataTransfer.files[0] : null);
    };
    remove.onclick = () => { clear(); drop.focus(); };
    serial.onchange = location.onchange = check;
    find('inputs').append(card);
    return state;
  }
  sources.push(source('Before', 1), source('After', 2));

  function locationCell(records) {
    const td = document.createElement('td');
    if (!records.length) td.textContent = '—';
    for (const row of records.slice(0, 5)) {
      const entry = element('div', 'occurrence', '');
      entry.append(element('span', '', shorten(row.location.trim()) || 'No location'),
        element('small', '', '#' + row.record));
      td.append(entry);
    }
    if (records.length > 5) td.append(element('small', '', '+' + number(records.length - 5) + ' more in CSV'));
    return td;
  }

  function render() {
    const body = find('rows');
    body.replaceChildren();
    const scroller = body.closest('.scroll');
    scroller.scrollTop = scroller.scrollLeft = 0;
    const start = page * pageSize;
    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    for (const item of filtered.slice(start, start + pageSize)) {
      const tr = document.createElement('tr');
      const badge = element('span', 'badge ' + item.status, title(item.status));
      badge.title = hints[item.status];
      tr.insertCell().append(badge);
      tr.insertCell().append(element('code', 'serialKey', shorten(item.serial) || '(empty)'));
      tr.append(locationCell(item.before), locationCell(item.after));
      body.append(tr);
    }
    if (!filtered.length) {
      const td = body.insertRow().insertCell();
      td.className = 'empty';
      td.colSpan = 4;
      td.textContent = 'No groups match this filter.';
    }
    find('showing').textContent = label(filtered.length, 'group');
    find('page').textContent = (page + 1) + ' / ' + number(pages);
    find('prev').disabled = page === 0;
    find('next').disabled = page + 1 >= pages;
    find('download').disabled = filtered.length === 0;
  }

  function filter() {
    page = 0;
    const query = search.value.trim().toLowerCase();
    function matches(row) {
      return row.serial.toLowerCase().includes(query) || row.location.toLowerCase().includes(query);
    }
    filtered = groups.filter(g => (status === 'all' || status === g.status ||
      (status === 'findings' && isFinding(g.status))) &&
      (!query || g.serial.toLowerCase().includes(query) || g.before.some(matches) || g.after.some(matches)));
    for (const button of find('chips').children) {
      button.setAttribute('aria-pressed', String(button.dataset.status === status));
    }
    render();
  }

  function run() {
    if (compare.disabled) return;
    const [before, after] = sources;
    const map = s => ({serial:s.serial.value, location:s.location.value});
    const { counts, results } = reconcile(before.table, after.table, map(before), map(after));
    groups = results;
    const findings = groups.reduce((n, g) => n + Number(isFinding(g.status)), 0);
    status = 'all';
    search.value = '';
    find('summary').textContent = label(findings, 'finding') + ' across ' + label(groups.length, 'group');
    find('description').textContent = 'Each repeated serial counts once. Invalid rows are listed separately.';
    const chips = find('chips');
    chips.replaceChildren();
    for (const [key, n] of Object.entries({ all:groups.length, findings, ...counts })) {
      const button = element('button', '', title(key));
      button.append(element('span', '', number(n)));
      button.dataset.status = key;
      if (hints[key]) button.title = hints[key];
      button.onclick = () => { status = key; filter(); };
      chips.append(button);
    }
    filter();
    report.hidden = false;
    find('summary').focus({preventScroll:true});
    report.scrollIntoView({block:'start'});
  }

  compare.onclick = run;
  search.oninput = filter;
  find('prev').onclick = () => { page--; render(); report.scrollIntoView(); };
  find('next').onclick = () => { page++; render(); report.scrollIntoView(); };
  find('reset').onclick = () => { sources.forEach(s => s.clear()); find('demo').focus(); };
  find('download').onclick = () => {
    const blob = new Blob(['\uFEFF', reportCSV(filtered)], {type:'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'pon-reconcile-' + status + '.csv';
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  // Embedded so the sample needs no server, even when opened as file://.
  const samples = [
    "ONT SN,Location\nDEMO00000001,North / 01\nDEMO00000002,North / 02\nDEMO00000003,North / 03\nDEMO00000004,South / 01\nDEMO00000005,South / 02\nDEMO00000006,South / 03\nDEMO00000007,\n",
    "Serial Number;PON Port\n44454D4F00000001;North / 01\nDEMO-00000002;South / 06\nDEMO00000004;South / 01\nDEMO00000005;South / 02\nDEMO00000005;South / 08\nDEMO00000006;South / 03\nDEMO00000007;North / 04\nDEMO00000008;North / 09\nINCOMPLETE;North / 10\n"
  ];
  find('demo').onclick = async () => {
    await Promise.all(sources.map((s,i) => s.load(new File([samples[i]],
      i === 0 ? 'example-before.csv' : 'example-after.csv'), true)));
    if (sources.every(s => s.example)) run();
  };
})();
