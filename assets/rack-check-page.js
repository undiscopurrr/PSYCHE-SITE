/* The rack check page: opens an agreement file and folders of test results, and shows each rack.
 * The arithmetic is rack-check.js's. What a person enters lives in this page until it is saved. */
(function () {
  'use strict';

  var MAX_BYTES = 64 * 1024 * 1024;
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var agreement = null, racks = [], current = '', dirty = false, sample = false;
  function $(id) { return document.getElementById(id); }

  // ---- words and elements -----------------------------------------------------------
  function h(tag, cls, kids) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    [].concat(kids === undefined ? [] : kids).forEach(function (k) { if (k !== null && k !== undefined && k !== '') e.appendChild(typeof k === 'object' ? k : document.createTextNode(k)); });
    return e;
  }
  function section(left, right, kids) { return h('section', 'r-sec', [h('div', 'sec-label', [h('span', '', left), h('span', '', right)])].concat(kids)); }
  function button(label, act) { var b = h('button', 'ghost', label); b.type = 'button'; b.addEventListener('click', act); return b; }
  function dayWords(iso) { var p = iso.split('-'); return MONTHS[+p[1] - 1] + ' ' + +p[2] + ', ' + p[0]; }
  function unit() { return agreement && agreement.unit || 'rack'; }     // what the contract accepts one by one
  function Unit() { return unit().charAt(0).toUpperCase() + unit().slice(1); }
  function zone() { return agreement[RACK.TERMS] ? String(agreement[RACK.TERMS].time_zone) : 'UTC'; }
  function timeWords(stamp) { var w = RACK.wallText(RACK.instant(stamp, 'the time'), zone()); return dayWords(w.slice(0, 10)) + ', ' + w.slice(11) + ' ' + zone(); }
  function dueWords(due) { var at = agreement[RACK.TERMS].closes_at; return (at === '24:00' ? 'by the end of ' + dayWords(due.last_day) + ', ' : dayWords(due.last_day) + ', ' + at + ' ') + zone(); }
  function lastMoment(due) { return dueWords(due).replace(/^by /, ''); }
  function now() { return Math.floor(Date.now() / 1000); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  function spoken(message) {            // a refusal names a criterion by its key; a reader knows its name
    var channel = RACK.CHANNELS.filter(function (c) { return message.indexOf(c + ': ') === 0; })[0];
    message = channel ? RACK.NAMES[channel] + message.slice(channel.length) : message;
    return message.charAt(0).toUpperCase() + message.slice(1);
  }
  function say(text) { $('message').textContent = text || ''; }

  // ---- a rack ---------------------------------------------------------------------------
  // What a person enters on a round, beside the readings of the two sides.
  var ENTERED = ['ready_for_test_at', 'validation_report_at', 'answer', 'answered_at', 'provider', 'stated', 'findings', 'attached', 'named'];
  function blank() { return { ready_for_test_at: '', validation_report_at: '', answer: '', answered_at: '', provider: null, stated: {}, findings: {}, attached: '', named: [] }; }
  function unopened(name) { return { run: { rack: name, tested_from: '', tested_to: '', files_not_read: [] }, readings: {}, unread: {}, files: [], too_large: [], times_stated: false }; }
  function round(rack) { return rack.rounds[rack.rounds.length - 1]; }
  function providerOf(r) {              // the provider's run, and the figures it only stated
    var readings = {};
    Object.keys(r.stated).forEach(function (c) { readings[c] = RACK.statedReading(c, agreement[RACK.CRITERIA][c], r.stated[c]); });
    if (r.provider) Object.assign(readings, r.provider.readings);
    return Object.keys(readings).length ? { run: r.provider ? r.provider.run : null, readings: readings } : null;
  }
  function scheduleOf(r) { return RACK.schedule(agreement, r, r.ready_for_test_at, now(), { provider: providerOf(r), report_at: r.validation_report_at, findings: r.findings }); }
  function verdict(channel, reading, missing) {
    if (!reading) return { channel: channel, reading: null, shown: { said: '', details: [], gaps: [missing] }, word: 'No result' };
    var shown = RACK.shown(channel, reading);
    return { channel: channel, reading: reading, shown: shown, word: shown.said ? 'Failed' : reading.meets_floor ? 'Passed' : 'No result' };
  }
  /* One word for a criterion from the sides whose results are open: either side's alone, or both.
   * Where one side reads a pass and the other a failure, the page says so and takes neither. */
  function joint(buyer, provider) {
    if (!buyer || !provider) return (buyer || provider || { word: 'No result' }).word;
    var words = [buyer.word, provider.word];
    return words.indexOf('Passed') >= 0 && words.indexOf('Failed') >= 0 ? 'Sides differ' : buyer.word;
  }
  function verdicts(r) {
    var theirs = providerOf(r);
    return RACK.CHANNELS.filter(function (c) { return agreement[RACK.CRITERIA][c]; }).map(function (channel) {
      var v = verdict(channel, r.readings[channel], r.unread[channel] || 'the buyer’s results are not open yet'), reading = theirs ? theirs.readings[channel] : null;
      v.name = RACK.NAMES[channel];
      v.other = reading ? verdict(channel, reading, '') : null;
      v.joint = joint(r.files.length ? v : null, v.other);
      return v;
    }).concat(agreement[RACK.PEOPLE].map(function (c) {
      var result = (r.findings[c.criterion] || {}).result;
      return { person: c, name: c.criterion, joint: result === 'met' ? 'Passed' : result === 'not_met' ? 'Failed' : 'Not checked' };
    }));
  }
  function sidesOpen(r) { return [['buyer', r.files.length ? r : null], ['provider', r.provider]].filter(function (x) { return x[1]; }); }
  function sideWords(names) { return names.map(function (n) { return 'the ' + n + '’s'; }).join(' and '); }
  function sealsOf(r) { return sidesOpen(r).map(function (x) { return { side: x[0], seal: RACK.seal(agreement.contract_ref, x[1]) }; }); }
  function testedWords(r, words) { return sidesOpen(r).filter(function (x) { return x[1].run.tested_to; }).map(function (x) { return (x[0] === 'buyer' ? 'Buyer ' : 'Provider ') + words(x[1].run.tested_to); }); }
  function wholeWords(r) { var names = sidesOpen(r).map(function (x) { return x[0]; }); return 'Every criterion in the agreement is met' + (names.length === 1 ? ' in ' + sideWords(names) + ' results' : '') + '.'; }
  function tally(r) {
    var v = verdicts(r), out = { all: v.length, passed: 0, words: [] };
    ['Failed', 'Sides differ', 'No result', 'Not checked'].forEach(function (word) {
      var named = v.filter(function (x) { return x.joint === word; }).map(function (x) { return x.name; });
      if (named.length) out.words.push(word + ': ' + named.join(', '));
    });
    out.passed = v.filter(function (x) { return x.joint === 'Passed'; }).length;
    return out;
  }
  function resultWords(r) { return tally(r).words.join(' · ') || 'Passed'; }
  function standing(r) {                // where the rack stands, and the count behind it
    var terms = agreement[RACK.TERMS], starts = terms ? RACK.startsWith(terms, r.ready_for_test_at, r.validation_report_at) : '', due = starts ? RACK.noticeDue(terms, starts) : null, at = now();
    var passed = Boolean(due) && at >= due.epoch, answered = r.answered_at ? timeWords(r.answered_at) : '', words;
    var late = r.answer && r.answered_at && due && RACK.instant(r.answered_at, 'the answer') >= due.epoch;
    if (r.answer === 'accepted') words = 'Accepted by the buyer';
    else if (r.answer === 'rejected') words = 'Rejection notice sent' + (late ? ' after the deadline' : '');
    else if (passed) words = 'No answer by the deadline' + (terms.silence_accepts ? '. ' + due.clause + ' reads silence as acceptance' : '');
    else words = 'Waiting for the buyer’s answer';
    return { due: due, left: due && !r.answer ? RACK.daysLeft(terms, due, at) : null, words: words, answered: answered };
  }

  // ---- drawing ------------------------------------------------------------------------------
  function draw() {
    var main = $('result'), y = window.scrollY, held = document.activeElement && main.contains(document.activeElement) ? document.activeElement.id : '';
    main.textContent = '';
    $('open-results').disabled = $('open-provider').disabled = !agreement;
    $('opened').textContent = agreement ? [agreement.contract_ref, agreement.buyer, agreement.provider].filter(Boolean).join(' · ') + (sample ? ' · invented figures' : '') : '';
    if (racks.length) {
      if (racks.length > 1) main.appendChild(rackTable());
      var rack = racks.filter(function (r) { return r.rack === current; })[0] || racks[0];
      rackSections(rack).forEach(function (s) { main.appendChild(s); });
      main.appendChild(keepSection());
    }
    main.dataset.state = racks.length ? 'ready' : 'idle';
    if (held && $(held)) $(held).focus({ preventScroll: true });
    window.scrollTo(0, y);
  }
  function rackTable() {
    var body = h('tbody', '', racks.map(function (rack) {
      var r = round(rack), s = standing(r), left = r.answer === 'rejected' ? RACK.leftOut(scheduleOf(r).document, r.attached, r.named).length : 0;
      var name = h('button', 'k-name', rack.rack), row = h('tr', '', [
        h('td', '', name), h('td', '', resultWords(r)), h('td', 'wide', s.due ? dayWords(s.due.last_day) : 'Not counted'), h('td', 'wide', s.words + (left ? ', ' + plural(left, 'failure', 'failures') + ' left out' : ''))]);
      name.type = 'button';
      if (rack.rack === current) row.setAttribute('aria-current', 'true');
      row.addEventListener('click', function () { current = rack.rack; draw(); $('rack').scrollIntoView(); });
      return row;
    }));
    var head = h('tr', '', [h('th', '', Unit()), h('th', '', 'Result'), h('th', 'wide', 'Answer due'), h('th', 'wide', 'Status')]);
    var passed = racks.filter(function (r) { return resultWords(round(r)) === 'Passed'; }).length;
    return section(Unit() + 's', passed + ' of ' + racks.length + ' passed', h('table', 'k-racks', [h('thead', '', head), body]));
  }
  function figure(label, number, unit, sub) {
    return h('div', 'k-fig', [h('div', 'lab', label), h('div', 'num', [number, unit ? h('small', '', ' ' + unit) : null]), h('div', 'sub', sub)]);
  }
  function control(label, id, kids) { var l = h('label', '', label); l.htmlFor = id; return [l, h('div', 'ctl', kids)]; }
  // An entry is taken when the person leaves its field, and the page is drawn once the next has focus.
  function entered(input, id, change) {
    input.id = id;
    input.addEventListener('change', function () { say(''); change(input); dirty = true; setTimeout(draw, 0); });
    return input;
  }
  function clock(id, stamp, change) {
    var input = h('input');
    input.type = 'datetime-local';
    if (stamp) input.value = RACK.wallText(RACK.instant(stamp, 'the time'), zone());
    return entered(input, id, function () { change(input.value ? RACK.stampAt(input.value, zone()) : ''); });
  }
  function choice(id, options, value, change) {
    var select = h('select');
    options.forEach(function (o) { var e = h('option', '', o[1]); e.value = o[0]; e.selected = (value || '') === o[0]; select.appendChild(e); });
    return entered(select, id, function () { change(select.value); });
  }
  function field(id, value, label, change) {
    var input = h('input');
    input.type = 'text'; input.value = value || ''; input.placeholder = label; input.setAttribute('aria-label', label);
    return entered(input, id, function () { change(input.value.trim()); });
  }
  function delivery(rack, label, id, key) {   // one delivery's time, and a button that gives it to the racks without one
    var r = round(rack), undated = r[key] ? racks.filter(function (x) { return !round(x)[key]; }) : [];
    var same = h('button', 'k-same', 'Use it for the ' + plural(undated.length, unit(), unit() + 's') + ' without one');
    same.type = 'button';
    same.addEventListener('click', function () { undated.forEach(function (x) { round(x)[key] = r[key]; }); dirty = true; draw(); });
    return control(label, id, [clock(id, r[key], function (v) { r[key] = v; }), zone(), undated.length ? same : null]);
  }
  function testTime(r, label, id, key) {
    return control(label, id, [clock(id, r.run[key], function (v) {
      var run = Object.assign({}, r.run);
      run[key] = v;
      if (run.tested_from && run.tested_to && RACK.instant(run.tested_to, 'the time') < RACK.instant(run.tested_from, 'the time')) say('The tests end after they begin. That time was not kept.');
      else r.run = run;
    }), zone()]);
  }
  function rackSections(rack) {
    var r = round(rack), s = standing(r), t = tally(r), out = scheduleOf(r);
    var terms = agreement[RACK.TERMS], waits = Boolean(terms && terms.waits_for_validation_report), seals = sealsOf(r);
    var repair = terms && r.answer === 'rejected' && r.answered_at ? RACK.repairDue(terms, r.answered_at) : null;
    var days = s.left === null ? (r.answer ? figure('Answer', r.answer === 'accepted' ? 'Accepted' : 'Rejected', '', s.answered + (repair ? '. Repair due ' + dueWords(repair) : '')) :
      figure('Time to answer', '—', '', !terms ? 'The agreement file states no notice terms.' : waits ? 'Enter when the ready-for-test notice and the validation report were delivered.' : 'Enter when the ready-for-test notice was delivered.')) :
      figure('Time to answer', String(s.left), RACK.dayWords(s.due, s.left).replace(/^\d+ /, ''), s.left ? 'Due ' + dueWords(s.due) : s.words + '. It was due ' + dueWords(s.due) + '.');
    var answer = choice('answer', [['', 'Not answered yet'], ['accepted', 'Accepted'], ['rejected', 'Rejection notice sent']], r.answer, function (v) { r.answer = v; r.answered_at = v ? RACK.stampAt(RACK.wallText(now(), zone()), zone()) : ''; });
    var rows = delivery(rack, 'Ready-for-test notice delivered', 'ready', 'ready_for_test_at');
    if (waits) rows = rows.concat(delivery(rack, 'Validation report delivered', 'report', 'validation_report_at'));
    if (!r.times_stated && r.files.length) rows = rows.concat(testTime(r, 'Buyer’s tests began', 'tested-from', 'tested_from'), testTime(r, 'Buyer’s tests ended', 'tested-to', 'tested_to'));
    var form = h('div', 'k-form', rows.concat(control('Buyer’s answer', 'answer', [answer, r.answer ? clock('answered', r.answered_at, function (v) { r.answered_at = v; }) : null])));
    if (r.answer) form.querySelector('#answered').setAttribute('aria-label', 'When the buyer answered');
    var told = testedWords(r, function (at) { return 'tested ' + dayWords(RACK.wallText(RACK.instant(at, 'the time'), zone()).slice(0, 10)); }).concat(r.files.length ? [] : 'The buyer’s results are not open yet').join(' · ');
    var top = section(Unit() + ' ' + rack.rack, [told, rack.rounds.length > 1 ? 'round ' + rack.rounds.length : ''].filter(Boolean).join(' · '), [
      h('div', 'r-figs', [figure('Criteria passed', t.passed + ' of ' + t.all, '', resultWords(r) === 'Passed' ? wholeWords(r) : resultWords(r) + '.'), days]), form, countDetails(s.due)]);
    top.id = 'rack';
    var parts = [top, section('Criteria', agreement.contract_ref, verdicts(r).map(function (v, i) { return v.person ? personCriterion(r, v, i) : criterion(r, v); }))];
    if (out.document && r.answer !== 'accepted') parts.push(noticeSection(r, out, s));
    var notes = out.cautions.filter(function (c) { return !/^(The notice (is|was) due|No deadline is counted)/.test(c); });
    var acts = [];
    if (out.document) acts.push(button('Schedule of unmet criteria', function () { print(schedulePaper(out.document, out.due), 'Schedule of unmet criteria ' + rack.rack); }));
    if (!sample) seals.forEach(function (x) {
      var mail = h('a', 'ghost', 'Email the ' + x.side + '’s seal');
      mail.href = 'mailto:purr@psyche-0.com?subject=' + encodeURIComponent('Seal · ' + agreement.contract_ref + ' · ' + rack.rack + ' · ' + x.side) + '&body=' + encodeURIComponent(Unit() + ' ' + rack.rack + ', the ' + x.side + '’s results\n' + x.seal + '\n');
      acts.push(mail);
    });
    parts.push(section('Before the answer', '', [
      h('ul', 'k-note', notes.map(function (n) { return h('li', '', n); }).concat(seals.length ? h('li', '', 'A seal is one SHA-256 over every file in one side’s folder for this ' + unit() + '. A copy of the folder gives the same seal. Either side can email its seal the day its tests run, and PSYCHE keeps it with the time it arrived.') : []))]
      .concat(seals.map(function (x) { return h('p', 'k-seal', (x.side === 'buyer' ? 'Buyer ' : 'Provider ') + x.seal); }), h('div', 'row-cta', acts))));
    return parts;
  }
  /* What the rejection notice names, against what this page found. */
  function noticeSection(r, out, s) {
    var all = RACK.failures(out.document), attached = r.attached === out.document.document_digest, left = RACK.leftOut(out.document, r.attached, r.named), begun = r.answer === 'rejected' || r.named.length || r.attached;
    function tick(id, text, on, off, change) {
      var box = h('input'), label = h('label', 'k-tick', [box, h('span', '', text)]);
      box.type = 'checkbox'; box.checked = on; box.disabled = off;
      entered(box, id, function () { change(box.checked); });
      return label;
    }
    var kids = [h('p', 'r-p', 'Tick each failure the notice names, or the schedule if the notice attaches it.'),
      tick('attached', 'The notice attaches the schedule from this page', attached, false, function (on) { r.attached = on ? out.document.document_digest : ''; })]
      .concat(all.map(function (f, i) {
        return tick('named-' + i, f, attached || r.named.indexOf(f) >= 0, attached, function (on) { r.named = r.named.filter(function (x) { return x !== f; }).concat(on ? f : []); });
      }));
    if (r.attached && !attached) kids.push(h('p', 'k-warn', 'The schedule has changed since the notice attached it. Print it again and attach the new one.'));
    if (begun && left.length) kids.push(h('p', 'k-warn', 'The notice leaves out ' + plural(left.length, 'failure', 'failures') + '. ' +
      (!s.due ? '' : now() >= s.due.epoch ? 'The time to add ' + (left.length === 1 ? 'it' : 'them') + ' ran until ' + lastMoment(s.due) + '. ' : 'The buyer can add ' + (left.length === 1 ? 'it' : 'them') + ' until ' + lastMoment(s.due) + '. ') +
      'A failure the notice does not name may be lost for this ' + unit() + '.'));
    return section('The rejection notice', (all.length - left.length) + ' of ' + all.length + ' named', kids);
  }
  function countDetails(due) {
    if (!due) return null;
    return h('details', 'k-more', [h('summary', '', 'How the days are counted'), h('ul', '', due.counted.map(function (d, i) { return h('li', '', (i + 1) + '. ' + dayWords(d)); })
      .concat(due.skipped.map(function (x) { return h('li', '', dayWords(x.date) + ', ' + x.why + ', passed over'); })))]);
  }
  function wordOf(v) { return h('span', 'k-word ' + (v.joint === 'Passed' ? 'pass' : v.joint === 'Failed' ? 'fail' : ''), v.joint); }
  function measured(v) {
    if (v.shown.said) return v.shown.said;
    if (v.word !== 'Passed') return v.shown.gaps.slice(0, 3).join('; ');
    if (v.channel === 'gpu_diagnostics') return v.reading.reading + ' of ' + agreement[RACK.CRITERIA][v.channel].subjects + ' GPUs passed';
    return v.reading.reading + ' ' + v.reading.unit;
  }
  function side(label, v, kids) {       // one side's reading on a criterion
    return h('div', '', [h('div', 'k-lab', label), v ? h('p', 'got', measured(v).replace(/^./, function (x) { return x.toUpperCase(); })) : null,
      v && v.reading ? h('p', 'k-stand ' + (v.word === 'Failed' ? 'fail' : v.word === 'Passed' ? 'pass' : ''), v.word === 'Failed' ? 'Below the floor' : v.word === 'Passed' ? 'Meets the floor' : 'No result') : null].concat(kids || []));
  }
  function criterion(r, v) {
    var c = agreement[RACK.CRITERIA][v.channel], other = v.other, more = v.shown.details, opened = r.provider && r.provider.readings[v.channel], enter = null;
    if (!opened) {                      // a report may print the figure with no output file behind it
      enter = h('div', 'k-enter', [field('stated-' + v.channel, r.stated[v.channel], 'From its report', function (value) {
        try { if (value) RACK.statedReading(v.channel, c, value); if (value) r.stated[v.channel] = value; else delete r.stated[v.channel]; } catch (e) { if (!(e instanceof RACK.Refusal)) throw e; say('Enter the provider’s figure as a number, as 836.14.'); }
      }), c.unit]);
      enter.firstChild.inputMode = 'decimal';
      enter.firstChild.setAttribute('aria-label', 'The provider’s ' + v.name + ' figure, in ' + c.unit);
    }
    return h('div', 'k-item', [h('span', 'cl', c.clause || ''),
      h('div', '', [h('h3', '', v.name), h('p', '', RACK.required(v.channel, c) + '.'), h('div', 'k-two', [side('Buyer', v), side('Provider', other, enter ? [enter] : [])]),
        more.length ? h('details', 'k-more', [h('summary', '', 'Each of the buyer’s readings below the floor'), h('ul', '', more.map(function (d) { return h('li', '', d); }))]) : null,
        other && other.shown.details.length ? h('details', 'k-more', [h('summary', '', 'Each of the provider’s readings below the floor'), h('ul', '', other.shown.details.map(function (d) { return h('li', '', d); }))]) : null]),
      wordOf(v)]);
  }
  function personCriterion(r, v, i) {   // no test tool prints it, so a person answers
    var c = v.person, f = r.findings[c.criterion] || {}, id = 'person-' + i, read = {};
    Object.keys(r.readings).forEach(function (channel) { r.readings[channel].files.forEach(function (x) { read[x.path] = true; }); });
    var others = r.files.map(function (x) { return x.path; }).filter(function (p) { return !read[p] && p !== RACK.MANIFEST; });
    function set(key) { return function (value) { var next = Object.assign({}, r.findings[c.criterion]); next[key] = value; r.findings[c.criterion] = next; }; }
    var result = choice(id, [['', 'Not checked'], ['met', 'Met'], ['not_met', 'Not met']], f.result, set('result'));
    result.setAttribute('aria-label', c.criterion);
    var file = others.length ? choice(id + '-file', [['', 'Result file']].concat(others.map(function (p) { return [p, p]; })), f.file, set('file')) : null;
    if (file) file.setAttribute('aria-label', 'The file ' + c.criterion + ' rests on');
    return h('div', 'k-item', [h('span', 'cl', c.clause),
      h('div', '', [h('h3', '', c.criterion), h('p', '', c.required.replace(/[.]+$/, '') + '.'),
        h('div', 'k-enter', [result, f.result === 'not_met' ? field(id + '-found', f.found, 'What was found', set('found')) : null, f.result === 'not_met' ? file : null])]),
      wordOf(v)]);
  }
  function keepSection() {
    return section('Keep', plural(racks.length, unit(), unit() + 's'), [
      h('p', 'r-p', 'This page forgets the dates and answers when it closes. Save the record, and open it next time with the first button.'),
      h('div', 'row-cta', [button('Save the record', save), button('Status for a lender', function () { print(statusPaper(), Unit() + ' status ' + agreement.contract_ref); })])]);
  }

  // ---- the papers -------------------------------------------------------------------------------
  function table(heads, rows) {
    return h('table', '', [h('thead', '', h('tr', '', heads.map(function (x) { return h('th', '', x); }))),
      h('tbody', '', rows.map(function (row) { return h('tr', '', row.map(function (x) { return h('td', /^sha256:/.test(x) ? 'dg' : '', x || '—'); })); }))]);
  }
  function closed(name) { return /\.$/.test(name) ? name : name + '.'; }
  function parties() { return agreement.buyer && agreement.provider ? ' Buyer: ' + closed(agreement.buyer) + ' Provider: ' + closed(agreement.provider) : ''; }
  function schedulePaper(d, due) {
    var kids = [h('h1', '', 'Schedule of unmet acceptance criteria · ' + Unit() + ' ' + d.rack),
      h('p', '', 'Contract ' + d.contract_ref + '.' + parties() + (d.notice_clause ? ' Notice under ' + d.notice_clause + '.' : '')),
      d.ready_for_test_at ? h('p', '', 'Ready-for-test notice delivered ' + timeWords(d.ready_for_test_at) + '.' + (d.validation_report_at ? ' Validation report delivered ' + timeWords(d.validation_report_at) + '.' : '') + (due ? ' Rejection notice due ' + dueWords(due) + '.' : '')) : null,
      d.tested_from && d.tested_to ? h('p', '', 'Tests run ' + timeWords(d.tested_from) + ' to ' + timeWords(d.tested_to) + (d.tested_by ? ' by ' + d.tested_by : '') + '.') : null];
    d.items.forEach(function (i) {
      kids.push(h('h2', '', i.item + '. ' + i.criterion + (i.clause ? ' (' + i.clause + ')' : '')), h('p', '', 'Required: ' + i.required + '.'), h('p', '', 'Measured' + (i.measured_by === 'buyer' ? '' : ' in the provider’s own tests') + ': ' + i.measured + '.'));
      if (i.provider_measured) kids.push(h('p', '', 'The provider’s own tests also show it: ' + i.provider_measured + '.'));
      i.particulars.forEach(function (p) { kids.push(h('p', '', p)); });
    });
    kids.push(h('h2', '', 'Test results relied on'), table(['Item', 'Tests run by', 'Tool', 'Output file', 'SHA-256'], d.items.reduce(function (rows, i) {
      return rows.concat(i.files.map(function (f) { return [String(i.item), i.measured_by === 'buyer' ? 'Buyer' : 'Provider', i.tool, f.path, f.sha256]; }));
    }, [])), h('p', 'dg', 'Schedule ' + d.document_digest));
    return kids;
  }
  function statusPaper() {
    var rows = racks.map(function (rack) { var r = round(rack), s = standing(r); return { rack: rack.rack, words: (rack.rounds.length > 1 ? 'Round ' + rack.rounds.length + '. ' : '') + s.words, r: r, s: s }; }), open = ['buyer', 'provider'].filter(function (n) { return racks.some(function (rack) { return sidesOpen(round(rack)).some(function (x) { return x[0] === n; }); }); });
    return [h('h1', '', Unit() + ' acceptance status'),
      h('p', '', 'Contract ' + agreement.contract_ref + '.' + parties() + ' As of ' + timeWords(RACK.stampAt(RACK.wallText(now(), zone()), zone())) + '.'),
      table([Unit(), 'Status', 'Ready for test', 'Tested', 'Answered'], rows.map(function (x) {
        return [x.rack, x.words, x.r.ready_for_test_at ? timeWords(x.r.ready_for_test_at) : '', testedWords(x.r, timeWords).join('; '), x.s.answered];
      })),
      h('p', '', 'Prepared from ' + sideWords(open) + ' results. Each side keeps its own test files. Each seal below is one SHA-256 over the files in that side’s folder for the ' + unit() + '.'),
      table([Unit(), 'Side', 'Seal'], rows.reduce(function (out, x) { return out.concat(sealsOf(x.r).map(function (y) { return [x.rack, y.side === 'buyer' ? 'Buyer' : 'Provider', y.seal]; })); }, []))];
  }
  function print(kids, title) {
    var before = document.title, paper = $('print');
    paper.textContent = '';
    kids.forEach(function (k) { if (k) paper.appendChild(k); });
    if (sample) paper.insertBefore(h('p', '', 'Sample. Every name and figure is invented.'), paper.firstChild);
    document.title = title; document.body.classList.add('k-print');
    window.addEventListener('afterprint', function done() { window.removeEventListener('afterprint', done); document.title = before; document.body.classList.remove('k-print'); });
    window.print();
  }

  // ---- opening and saving --------------------------------------------------------------------------
  function attempt(act) { say(''); try { return act(); } catch (e) { if (!(e instanceof RACK.Refusal)) { say('This file could not be read.'); throw e; } say(/[.]$/.test(e.message) ? e.message : spoken(e.message) + '.'); return null; } }
  function mayDrop() { return !dirty || sample || window.confirm('The open record has changes you have not saved. Open the other file?'); }

  function openAgreement(text) {
    attempt(function () {
      var doc;
      try { doc = JSON.parse(text); } catch (e) { throw new RACK.Refusal('This is not an agreement file from PSYCHE.'); }
      if (doc && doc.kind === 'psyche.rack.record') {
        var stated = doc.record_digest;
        delete doc.record_digest;
        if (stated !== RACK.digest(doc)) throw new RACK.Refusal('This record was changed after it was saved. Open the copy you saved.');
        var held = RACK.agreement(doc.agreement);
        if (!mayDrop()) return;
        agreement = held; racks = doc.racks; current = racks.length ? racks[0].rack : '';
      } else {
        var next = RACK.agreement(doc);
        if (!mayDrop()) return;
        agreement = next; racks = []; current = '';
      }
      dirty = false; sample = false;
      draw();
    });
  }
  function named(name) { return racks.filter(function (x) { return x.rack === name; })[0]; }
  function addRacks(files, provider) {
    var found = RACK.racksIn(files, agreement), refused = [], names = [];
    found.racks.forEach(function (one) {
      try {
        var read = RACK.readSide(one.files, one.rack, agreement[RACK.CRITERIA]), name = String(read.run.rack).trim(), rack = named(name), last;
        if (names.indexOf(name) >= 0) throw new RACK.Refusal('two folders hold ' + unit() + ' ' + name);
        // One rack open and one folder of the provider's: they belong together, and a name that differs is told.
        if (provider && !rack && racks.length === 1 && found.racks.length === 1) { rack = racks[0]; name = rack.rack; }
        names.push(name);
        if (!rack) { rack = { rack: name, rounds: [] }; racks.push(rack); }
        last = rack.rounds.length ? round(rack) : null;
        // A side that tests again after a rejection opens the rack's next round.
        if (!last || (last.answer === 'rejected' && (provider ? last.provider : last.files.length))) rack.rounds.push(last = Object.assign(unopened(name), blank()));
        if (provider) { last.provider = read; return; }
        ENTERED.forEach(function (k) { read[k] = last[k]; });
        if (!read.times_stated) read.run.tested_from = last.run.tested_from;     // the end moves with the new tests
        rack.rounds[rack.rounds.length - 1] = read;
      } catch (e) {
        if (!(e instanceof RACK.Refusal)) throw e;
        refused.push(one.rack + ' was not read. ' + spoken(e.message.replace(one.rack + ': ', '')) + '.');
      }
    });
    if (names.length) { current = names[0]; dirty = true; }
    racks.sort(function (a, b) { return a.rack < b.rack ? -1 : a.rack > b.rack ? 1 : 0; });
    if (found.outside.length) refused.push(plural(found.outside.length, 'file lies', 'files lie') + ' outside a ' + unit() + '’s folder: ' + found.outside.slice(0, 4).join(', ') + (found.outside.length > 4 ? ' and ' + (found.outside.length - 4) + ' more' : '') + '.');
    say(refused.slice(0, 6).join(' ') + (refused.length > 6 ? ' And ' + (refused.length - 6) + ' more.' : ''));
    draw();
  }
  function openResults(list, provider) {
    say('Reading ' + plural(list.length, 'file', 'files') + '.');
    return Promise.all(list.map(function (f) {
      var path = f.webkitRelativePath || f.name;
      if (f.size > MAX_BYTES) return { path: path, bytes: null };
      return f.arrayBuffer().then(function (b) { return { path: path, bytes: new Uint8Array(b) }; });
    })).then(function (files) { attempt(function () { addRacks(files, provider); }); }, function () { say('The folder could not be read.'); });
  }
  function save() {
    var doc = { kind: 'psyche.rack.record', agreement: agreement, racks: racks, saved_at: new Date().toISOString().slice(0, 19) + 'Z' };
    doc.record_digest = RACK.digest(doc);
    var link = h('a'), url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1) + '\n'], { type: 'application/json' }));
    link.href = url; link.download = 'rack-record-' + agreement.contract_ref.replace(/[^A-Za-z0-9._-]+/g, '-') + '.json';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    dirty = false;
  }
  function openSample() {
    if (!mayDrop()) return;
    var at = now(), terms = RACK_SAMPLE.agreement[RACK.TERMS], ready = at, stamp;
    function onDay(epoch, clockTime) { return RACK.stampAt(RACK.wallText(epoch, terms.time_zone).slice(0, 10) + 'T' + clockTime, terms.time_zone); }
    do { ready -= 86400; stamp = onDay(ready, '15:00'); } while (RACK.daysLeft(terms, RACK.noticeDue(terms, stamp), at) > 2);      // one day before the last
    agreement = RACK.agreement(RACK_SAMPLE.agreement); racks = []; sample = true;
    addRacks(RACK_SAMPLE.files());
    addRacks(RACK_SAMPLE.provider(), true);
    racks.forEach(function (rack) {
      var r = round(rack);
      r.ready_for_test_at = r.validation_report_at = stamp;
      r.run.tested_from = onDay(at - 86400, '09:00'); r.run.tested_to = onDay(at - 86400, '16:30');
      agreement[RACK.PEOPLE].forEach(function (c) { if (rack.rack !== 'R-03' || c.criterion !== 'LLM benchmark') r.findings[c.criterion] = { result: 'met' }; });
    });
    round(racks[0]).answer = 'accepted';
    round(racks[0]).answered_at = RACK.stampAt(RACK.wallText(at - 3600, terms.time_zone), terms.time_zone);
    round(named('R-03')).named = RACK.failures(scheduleOf(round(named('R-03'))).document).slice(0, 1);
    current = 'R-03';
    draw();
    dirty = false;
  }

  $('open-agreement').addEventListener('click', function () { $('agreement-input').click(); });
  $('open-results').addEventListener('click', function () { $('results-input').click(); });
  $('open-provider').addEventListener('click', function () { $('provider-input').click(); });
  $('open-sample').addEventListener('click', openSample);
  $('agreement-input').addEventListener('change', function (e) { var f = e.target.files[0]; e.target.value = ''; if (f) f.text().then(openAgreement); });
  [['results-input', false], ['provider-input', true]].forEach(function (x) {
    $(x[0]).addEventListener('change', function (e) { var list = Array.from(e.target.files); e.target.value = ''; if (list.length) openResults(list, x[1]); });
  });
  if (window.location.hash === '#sample') openSample();
  window.addEventListener('beforeunload', function (e) { if (dirty && !sample) e.preventDefault(); });
}());
