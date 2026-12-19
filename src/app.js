(function () {
  'use strict';

  const find = id => document.getElementById(id);
  const number = n => n.toLocaleString('en-US');
  const label = (n, unit) => number(n) + ' ' + unit + (n === 1 ? '' : 's');
  const title = text => text.charAt(0).toUpperCase() + text.slice(1);
  const shorten = value => value.length > 128 ? value.slice(0, 125) + '…' : value;
  const pageSize = 50;
  const { inspect, suggestLocations, validateLocations, reconcile, reportCSV, isFinding } = window.PonInventory;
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
    const ready = sources.every(s => s.table);
    find('template').hidden = hasAny;
    find('siteDemo').hidden = hasAny;
    const maps = sources.map(s => s.mapping());
    const tip = find('tip');
    const demo = sources.some(s => s.example);
    const partial = sources.filter(s => s.example).length === 1;
    compare.disabled = !sources.every(s => s.table && s.serial.value && !s.error.textContent);
    tip.className = '';
    tip.textContent = ready
      ? (demo ? 'Example data · ' : '') + (maps.some(m => !m.location.length)
        ? 'Serial matching only. Choose locations on both sides to detect moves.'
        : 'Check that the location columns are in the same order.')
      : defaultTip;
    if (!ready || compare.disabled) return;
    try {
      if (partial) throw new Error('Remove the remaining example before comparing your own exports.');
      validateLocations(...maps);
    } catch (error) {
      compare.disabled = true;
      tip.className = 'warning';
      tip.textContent = error.message;
    }
  }

  // Pasted text follows the same file size, parsing and mapping rules as a file.
  const dialog = find('pasteDialog');
  const editor = dialog.querySelector('textarea');
  let pasteTarget;
  function openPaste(target, name) {
    pasteTarget = target;
    find('pasteHeading').textContent = 'Paste rows · ' + name;
    find('pasteError').textContent = '';
    editor.value = '';
    dialog.showModal();
    editor.focus();
  }
  find('cancelPaste').onclick = () => dialog.close();
  dialog.onclose = () => { editor.value = ''; pasteTarget = null; };
  find('importPaste').onclick = () => {
    const value = editor.value;
    const file = new File([value], 'Pasted rows', {type:'text/plain'});
    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('The pasted text exceeds 10 MiB.');
      pasteTarget.accept(window.PonCSV.parse(value), file.name, false);
      dialog.close();
    } catch (error) {
      find('pasteError').textContent = error.message;
    }
  };

  function source(name, index) {
    const card = find('source').content.firstElementChild.cloneNode(true);
    const pick = selector => card.querySelector(selector);
    const input = pick('input');
    const drop = pick('.drop');
    const remove = pick('.remove');
    const mapping = pick('.mapping');
    const serial = pick('.serial');
    const fields = pick('.locations');
    const addField = pick('.addField');
    const paste = pick('.paste');
    const quality = pick('.quality');
    let autoLocation = true;
    let locations = [];
    const error = pick('.error');
    const state = {error, serial, mapping: selections, clear, load, accept,
      table:null, example:false, loading:false};
    let generation = 0;
    pick('.number').textContent = '0' + index;
    pick('.title').textContent = name;
    drop.querySelector('small').textContent = index === 1 ? 'Original inventory' : 'Updated inventory';
    for (const [target, text] of [[drop,'Choose file'],[input,'CSV file'],[remove,'Remove file'],
      [serial,'Serial number'],[paste,'Paste spreadsheet rows']]) {
      target.setAttribute('aria-label', name + ' · ' + text);
    }

    function clear() {
      generation++;
      state.table = null;
      state.loading = state.example = false;
      error.textContent = input.value = pick('.filename').textContent = pick('.size').textContent = '';
      serial.replaceChildren();
      fields.replaceChildren();
      quality.textContent = '';
      autoLocation = true;
      locations = [];
      paste.hidden = paste.disabled = drop.hidden = drop.disabled = false;
      mapping.hidden = remove.hidden = true;
      resetReport();
    }

    function selections() {
      return {serial:serial.value, location:locations.filter(Boolean), autoLocation};
    }

    function renderFields() {
      fields.replaceChildren();
      locations.forEach((selected, position) => {
        const row = element('label', 'component', '');
        const group = element('span', 'componentTitle', locations.length === 1
          ? 'Location (optional)' : 'Location ' + (position + 1));
        const field = element('select', 'location', '');
        field.setAttribute('aria-label', name + ' · ' + group.textContent);
        if (locations.length > 1 && !selected) {
          const placeholder = new Option('Choose a column', '');
          placeholder.disabled = true;
          field.add(placeholder);
        }
        const removeOption = new Option(locations.length === 1 ? 'Ignore location' : 'Remove column', '');
        field.add(removeOption);
        for (const heading of state.table.headers) field.add(new Option(shorten(heading), heading));
        if (selected) field.value = selected;
        else field.selectedIndex = 0;
        field.onchange = () => {
          autoLocation = false;
          if (!field.value && locations.length > 1) locations.splice(position, 1);
          else locations[position] = field.value;
          renderFields();
          fields.querySelectorAll('select')[Math.min(position, locations.length - 1)].focus();
          check();
        };
        row.append(group, field);
        fields.append(row);
      });
      addField.hidden = locations.length >= 4 || locations.includes('') ||
        state.table.headers.length <= locations.length + 1;
    }

    addField.onclick = () => {
      const available = state.table.headers.filter(h => h !== serial.value && !locations.includes(h));
      if (!available.length) return;
      autoLocation = false;
      locations.push('');
      renderFields();
      const newSelect = fields.lastElementChild.querySelector('select');
      newSelect.focus();
      check();
    };

    function check() {
      const cols = selections().location;
      error.textContent = !serial.value ? 'Choose the GPON serial number column.'
        : cols.includes(serial.value) ? 'Choose different columns for serial and location.'
        : new Set(cols).size !== cols.length ? 'Choose distinct location columns.'
        : locations.length > 1 && locations.includes('') ? 'Choose the added column or remove it.' : '';
      const index = state.table.headers.indexOf(serial.value);
      quality.textContent = '';
      if (index >= 0) {
        let invalid = 0;
        for (const row of state.table.rows) {
          if (window.PonCompare.normalizeSerial(row[index]) === null) invalid++;
        }
        if (/mac(?:[ _-]?address)?$/i.test(serial.value)) {
          quality.textContent = 'Check this column. A MAC address can look like a GPON serial.';
        } else if (invalid) {
          quality.textContent = label(invalid, 'unrecognized serial') + '. Check the selected column.';
        }
      }
      resetReport();
    }

    function accept(table, filename, example) {
      state.table = table;
      state.example = example;
      serial.replaceChildren(new Option('Choose a column', ''));
      for (const heading of table.headers) serial.add(new Option(shorten(heading), heading));
      serial.value = inspect(table.headers).serial;
      locations = suggestLocations(table.headers);
      if (!locations.length) locations.push('');
      autoLocation = true;
      renderFields();
      pick('.filename').textContent = filename;
      pick('.size').textContent = label(table.rows.length, 'row');
      mapping.hidden = remove.hidden = false;
      drop.hidden = paste.hidden = true;
      check();
    }

    async function load(file, example = false) {
      clear();
      const request = generation;
      state.loading = paste.disabled = drop.disabled = true;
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
        accept(window.PonCSV.parse(text), file.name, example);
      } catch (problem) {
        if (request !== generation) return;
        error.textContent = problem instanceof DOMException
          ? 'Cannot open this file. Choose a local CSV.' : problem.message;
      } finally {
        if (request === generation) {
          drop.disabled = paste.disabled = state.loading = false;
          resetReport();
        }
      }
    }

    paste.onclick = () => openPaste(state, name);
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
    serial.onchange = check;
    find('inputs').append(card);
    return state;
  }
  sources.push(source('Before', 1), source('After', 2));

  // Only the built-in two-site exercise has these known answers.
  const exercise = find('exercise');
  let malayalam = false;
  const answers = {
    moved: ['The OLT changed from North to South. Both ports are 07.',
      'OLT North-ൽ നിന്ന് South-ലേക്ക് മാറി. രണ്ടിടത്തും പോർട്ട് 07 ആണ്.'],
    unchanged: ['The ONT stayed on North, port 08. Both full locations match.',
      'ഈ ONT North-ലെ പോർട്ട് 08-ൽ തന്നെയാണ്. ലൊക്കേഷനിൽ മാറ്റമില്ല.'],
    matched: ['The new export has no slot for this ONT. A matching serial alone cannot confirm its location.',
      'പുതിയ ലിസ്റ്റിൽ സ്ലോട്ട് നമ്പർ ഇല്ല. സീരിയൽ നമ്പർ മാത്രം നോക്കി ലൊക്കേഷൻ ഉറപ്പിക്കാനാകില്ല.']
  };
  function explainExample() {
    if (exercise.hidden) return;
    const lang = malayalam ? 'ml' : 'en';
    const choice = malayalam ? 1 : 0;
    const question = find('question');
    const clue = find('clue');
    question.lang = clue.lang = lang;
    question.textContent = ['Which ONT changed OLTs but kept the same port?',
      'പോർട്ട് നമ്പർ മാറാതെ മറ്റൊരു OLT-യിലേക്ക് മാറിയ ONT ഏതാണ്?'][choice];
    clue.textContent = (answers[status] || [
      'Select Moved to check the change. Then select Matched to see why one location is uncertain.',
      'മാറ്റം കാണാൻ Moved അമർത്തുക. ഒരു ലൊക്കേഷൻ ഉറപ്പിക്കാനാകാത്തതിന്റെ കാരണം അറിയാൻ Matched അമർത്തുക.'
    ])[choice];
    find('language').textContent = malayalam ? 'English' : 'മലയാളം';
    find('language').lang = malayalam ? 'en' : 'ml';
  }
  find('language').onclick = () => { malayalam = !malayalam; explainExample(); };

  // Only a fixed, public example link can leave this dialog. Never copy the current URL.
  const share = find('shareDialog');
  const demoLink = find('demoLink');
  const publicExample = demoLink.defaultValue;
  find('shareDemo').onclick = () => {
    demoLink.value = publicExample;
    find('copyStatus').textContent = '';
    share.showModal();
    demoLink.select();
  };
  find('closeShare').onclick = () => share.close();
  find('copyLink').onclick = async () => {
    try {
      await navigator.clipboard.writeText(publicExample);
      find('copyStatus').textContent = 'Demo link copied.';
    } catch {
      demoLink.focus();
      demoLink.select();
      find('copyStatus').textContent = 'Copy the selected link using your device’s Copy command.';
    }
  };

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
    explainExample();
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
    const { counts, results } = reconcile(before.table, after.table, before.mapping(), after.mapping());
    groups = results;
    const findings = groups.reduce((n, g) => n + Number(isFinding(g.status)), 0);
    status = 'all';
    search.value = '';
    find('summary').textContent = label(findings, 'finding') + ' across ' + label(groups.length, 'group');
    find('description').textContent = 'The summary includes totals only. The CSV contains device details.';
    const warnings = [];
    if (before.example) warnings.push('Fictional example.');
    find('useOwn').hidden = !before.example;
    exercise.hidden = !sources.every(s => s.example === 'sites' && s.mapping().autoLocation &&
      s.serial.value === inspect(s.table.headers).serial);
    find('demoFeedback').hidden = exercise.hidden;
    find('fieldFeedback').hidden = !exercise.hidden;
    if (!groups.some(g => g.before.length && g.after.length)) {
      warnings.push('No shared serials. Check the serial columns and whether both exports cover the same equipment.');
    } else if (counts.matched) {
      warnings.push(label(counts.matched, 'serial') + ' matched without comparable locations.');
    }
    find('message').textContent = warnings.join(' ');
    find('notice').hidden = warnings.length === 0;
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
  find('reset').onclick = () => {
    sources.forEach(s => s.clear());
    if (['#example', '#sites'].includes(window.location.hash)) {
      try { history.replaceState(null, '', window.location.pathname); } catch { /* Local files can restrict history. */ }
    }
    find('demo').focus();
    window.scrollTo(0, 0);
  };
  find('useOwn').onclick = () => find('reset').click();
  function download(name, text, type) {
    const blob = new Blob([text], {type:type + ';charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  find('download').onclick = () => download('pon-reconcile-' + status + '.csv',
    '\uFEFF' + reportCSV(filtered), 'text/csv');
  find('totals').onclick = () => download('pon-reconcile-summary.html',
    window.PonSummary.toHTML(groups), 'text/html');
  find('template').onclick = () => download('pon-example.csv',
    'ONT SN,OLT,Frame,Slot,Port\r\nDEMO00000001,North,0,1,07\r\nDEMO00000002,North,0,1,08\r\n',
    'text/csv');

  // Embedded so the sample needs no server, even when opened as file://.
  const samples = [
    "ONT SN,Location\nDEMO00000001,North / 01\nDEMO00000002,North / 02\nDEMO00000003,North / 03\nDEMO00000004,South / 01\nDEMO00000005,South / 02\nDEMO00000006,South / 03\nDEMO00000007,\n",
    "Serial Number;PON Port\n44454D4F00000001;North / 01\nDEMO-00000002;South / 06\nDEMO00000004;South / 01\nDEMO00000005;South / 02\nDEMO00000005;South / 08\nDEMO00000006;South / 03\nDEMO00000007;North / 04\nDEMO00000008;North / 09\nINCOMPLETE;North / 10\n"
  ];
  const siteSamples = [
    "ONT SN,OLT,Frame,Slot,Port\nDEMO00000001,North,0,1,07\nDEMO00000002,North,0,1,08\nDEMO00000003,South,0,2,09\n",
    "Site,Slot,Serial Number,Frame,Port\nSouth,1,44454D4F00000001,0,07\nNorth,1,DEMO00000002,0,08\nSouth,,DEMO00000003,0,09\n"
  ];
  async function showExample(data) {
    await Promise.all(sources.map((s,i) => s.load(new File([data[i]],
      i === 0 ? 'example-before.csv' : 'example-after.csv'), data === siteSamples ? 'sites' : 'example')));
    if (sources.every(s => s.example)) run();
  }
  find('demo').onclick = () => showExample(samples);
  find('siteDemo').onclick = () => showExample(siteSamples);
  if (window.location.hash === '#example') showExample(samples);
  if (window.location.hash === '#sites') showExample(siteSamples);
})();
