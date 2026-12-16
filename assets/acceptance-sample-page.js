/* Sample acceptance schedule: the page logic.
   Reads the pack from ACCEPTANCE_SAMPLE (acceptance.json, the test files and MANIFEST.sha256, byte for byte),
   runs SQCD1.recompute from recompute.js over each test file, and counts accepted GPUs from the notices.
   Everything shown comes from those files; a different pack with the same layout renders with no change here. */
(function () {
  'use strict';
  var D = window.ACCEPTANCE_SAMPLE, SQ = window.SQCD1, root = document.getElementById('as');
  if (!D || !SQ || !root || typeof TextEncoder === 'undefined') return;

  var enc = new TextEncoder();
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var ORDINALS = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];

  // ---- the pack
  var manifest = SQ.parseManifest(D.manifest);
  var acc = JSON.parse(D.files['acceptance.json']);
  var per = acc.batch.gpus_per_rack, total = acc.batch.gpu_quantity;
  var period = acc.contract_terms.acceptance_period_days * 86400;
  var notices = acc.notices.map(function (n, i) { return { n: n, i: i, at: n.E1_signed_at || n.E1_received_at }; });
  var noticeById = {}, grants = {}, claims = {}, decisionByClaim = {};
  notices.forEach(function (x) { noticeById[x.n.notice_id] = x; });
  acc.F3_grants.forEach(function (g) { grants[g.F3_grant_id] = g; });
  acc.claims.forEach(function (c) { claims[c.F1_claim_id] = c; });
  acc.decisions.forEach(function (d) { decisionByClaim[d.F1_claim_id] = d; });
  var racks = [];
  notices.forEach(function (x) {
    if (x.n.kind === 'delivery-notice') x.n.covers.forEach(function (r) { if (racks.indexOf(r) < 0) racks.push(r); });
  });
  var testsOf = {};
  racks.forEach(function (r) {
    testsOf[r] = acc.claims.filter(function (c) { return c.subject === r; })
      .sort(function (a, b) { return a.claim_window < b.claim_window ? -1 : 1; });
  });
  var recordNames = acc.claims.map(function (c) { return c.record; });
  var originals = {};
  recordNames.forEach(function (name) { originals[name] = JSON.parse(D.files[name]); });

  // ---- small helpers
  function num(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function secs(ts) { return Date.parse(ts) / 1000; }
  function day(ts) { return parseInt(ts.slice(8, 10), 10) + ' ' + MONTHS[parseInt(ts.slice(5, 7), 10) - 1] + ' ' + ts.slice(0, 4); }
  function dayTime(ts) { return day(ts) + ' ' + ts.slice(11, 16) + ' UTC'; }
  function words(s) { return String(s).replace(/-/g, ' '); }
  function list(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function jcs(v) { // RFC 8785 for the values these files hold: strings, booleans, null, integers and short decimals
    if (v === null || typeof v !== 'object') return JSON.stringify(v);
    if (Array.isArray(v)) return '[' + v.map(jcs).join(',') + ']';
    return '{' + Object.keys(v).sort().map(function (k) { return JSON.stringify(k) + ':' + jcs(v[k]); }).join(',') + '}';
  }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function put(parent, child) { parent.appendChild(child); return child; }
  function role(from) { return from === acc.parties.customer ? 'Customer' : 'Supplier'; }

  // ---- state
  var state = { upto: notices.length - 1, rack: null, edits: {} };
  var cache = {};

  function current(name) { // the file as the page holds it now, and the verifier's result on it
    var orig = D.files[name], e = state.edits[name], text = orig;
    if (e) {
      var doc = JSON.parse(orig);
      Object.keys(e).forEach(function (k) { if (e[k] === 0) delete doc.events[k]; else doc.events[k].intervals = e[k]; });
      text = jcs(doc);
    }
    var hit = cache[name];
    if (!hit || hit.text !== text) {
      hit = cache[name] = { text: text, res: SQ.recompute(enc.encode(text), manifest) };
      hit.sha = hit.res.file.sha256;
      hit.altered = text !== orig;
      var rows = hit.res.comparison || [];
      hit.reproduced = rows.filter(function (r) { return r.match === true; }).length;
    }
    return hit;
  }
  var statedTotal = {}, statedAll = 0;
  recordNames.forEach(function (name) {
    var rows = current(name).res.comparison || [];
    statedTotal[name] = rows.filter(function (r) { return r.match !== null; }).length;
    statedAll += statedTotal[name];
  });

  function setEdit(name, ev, value) {
    var was = originals[name].events[ev].intervals;
    if (!state.edits[name]) state.edits[name] = {};
    if (value === was) delete state.edits[name][ev]; else state.edits[name][ev] = value;
    if (!Object.keys(state.edits[name]).length) delete state.edits[name];
  }
  function valueOf(name, ev) {
    var e = state.edits[name];
    return e && e[ev] !== undefined ? e[ev] : originals[name].events[ev].intervals;
  }

  // An acceptance counts where the customer signed it under its grant, inside the acceptance period of the
  // delivery notice it answers, on a claim whose test file is in the manifest; and where the file the page
  // holds still has the SHA-256 that claim names.
  function signedInTime(d) {
    var g = grants[d.F3_grant_id], c = claims[d.F1_claim_id], n = noticeById[d.notice], dn = c ? noticeById[c.delivery_notice] : null;
    if (!(g && c && n && dn)) return false;
    var lag = secs(d.E1_signed_at) - secs(dn.n.E1_received_at);
    return d.F2_decision === 'accept' && g.holder === d.signed_by && c.subject === d.subject &&
      manifest[c.record] === c.record_sha256 && g.valid_from <= d.E1_signed_at && d.E1_signed_at <= g.valid_to &&
      n.n.answers === dn.n.notice_id && n.n.covers.indexOf(d.subject) >= 0 && lag >= 0 && lag <= period;
  }
  function decisionIn(notice, rack) {
    return acc.decisions.filter(function (d) { return d.notice === notice.notice_id && d.subject === rack; })[0] || null;
  }
  function rackAt(rack, upto) { // where the rack stands after notice number upto
    var out = { state: 'none', life: [], lost: false };
    notices.forEach(function (x) {
      if (x.i > upto || x.n.covers.indexOf(rack) < 0) return;
      var n = x.n, d;
      if (n.kind === 'delivery-notice') {
        out.state = 'test'; out.lost = false;
        out.life.push({ at: x.at, text: (n.resubmits ? 'Delivered again after repair' : 'Delivered for testing') + ' · notice ' + n.notice_id });
      } else if (n.kind === 'written-notice-of-acceptance') {
        d = decisionIn(n, rack);
        if (d && signedInTime(d)) {
          var c = claims[d.F1_claim_id];
          out.lost = current(c.record).sha !== c.record_sha256;
          out.state = out.lost ? 'test' : 'acc';
          out.life.push({ at: x.at, text: 'Accepted by the customer · notice ' + n.notice_id });
        }
      } else if (n.kind === 'written-notice-of-rejection') {
        out.state = 'rej'; out.lost = false;
        var why = (n.deficiencies || []).filter(function (f) { return f.subject === rack; })[0];
        out.life.push({ at: x.at, text: 'Rejected by the customer · notice ' + n.notice_id, quote: why ? why.text : null });
      }
    });
    return out;
  }
  function altered(rack) { return testsOf[rack].some(function (c) { return current(c.record).altered; }); }
  function acceptedAt(upto) { return racks.filter(function (r) { return rackAt(r, upto).state === 'acc'; }).length; }

  // ---- the guided change: one interval fewer in the first test file that states intervals out of specification
  var guide = null;
  acc.claims.some(function (c) {
    var ev = originals[c.record].events;
    return Object.keys(ev).sort().some(function (k) {
      if (ev[k]['class'] !== 'non-conforming' || ev[k].intervals < 2) return false;
      var tests = testsOf[c.subject];
      guide = { record: c.record, event: k, rack: c.subject, intervals: ev[k].intervals,
        test: tests.length > 1 ? ORDINALS[tests.indexOf(c)].toLowerCase() + ' test' : 'test' };
      return true;
    });
  });
  state.rack = guide ? guide.rack : racks[0];
  function guideOn() { return !!guide && valueOf(guide.record, guide.event) === guide.intervals - 1; }

  // ---- the page
  root.textContent = '';
  var top = put(root, el('div', 'as-top rv'));
  var numEl = put(top, el('div', 'as-num'));
  var capEl = put(top, el('div', 'as-cap'));
  var statsEl = put(top, el('div', 'as-stats'));
  var tryEl = put(top, el('div', 'as-try'));
  var guideBtn = guide ? put(tryEl, el('button', 'ghost')) : null;
  if (guideBtn) guideBtn.type = 'button';
  add(tryEl, el('span', 'hint', guide ? 'Or open any rack and change a number in its test.' : 'Open any rack and change a number in its test.'));
  var gridEl = put(root, el('div', 'as-grid rv'));
  var legendEl = put(root, el('div', 'as-legend'));
  var panelEl = put(root, el('section', 'as-panel'));
  var noticesEl = put(root, el('section', 'as-notices'));
  var tiles = {};
  racks.forEach(function (r) {
    var b = el('button', 'as-tile');
    b.type = 'button';
    b.setAttribute('data-rack', r);
    add(b, el('span', 'id', r));
    tiles[r] = put(gridEl, b);
  });
  add(noticesEl, (function () {
    var s = el('div', 'sec-label');
    add(s, el('span', null, 'The notices'), el('span', null, 'Select one to see the delivery after it'));
    return s;
  })());
  var noticeRows = notices.map(function (x) {
    var b = el('button', 'as-n');
    b.type = 'button';
    b.setAttribute('data-notice', String(x.i));
    var n = x.n, tx = el('span', 'tx'), what;
    if (n.kind === 'delivery-notice') {
      what = n.resubmits ? list(n.covers) + ' delivered again after repair' : n.covers.length + ' racks, ' + num(n.gpus) + ' GPUs, ready for testing';
      add(tx, el('b', null, role(n.from) + '’s delivery notice'));
    } else if (n.kind === 'written-notice-of-acceptance') {
      what = (n.covers.length > 3 ? n.covers.length + ' racks' : list(n.covers)) + ' accepted, ' + num(n.gpus) + ' GPUs';
      add(tx, el('b', null, role(n.from) + '’s acceptance notice'));
    } else {
      what = (n.covers.length > 3 ? n.covers.length + ' racks' : list(n.covers)) + ' rejected, each with its deficiency stated';
      add(tx, el('b', null, role(n.from) + '’s rejection notice'));
    }
    tx.appendChild(document.createTextNode(' · ' + what));
    add(b, el('span', 'dt', day(x.at)), tx, el('span', 'ct'));
    return put(noticesEl, b);
  });

  function renderTop() {
    var a = acceptedAt(state.upto), last = state.upto === notices.length - 1;
    numEl.textContent = num(a * per);
    add(numEl, el('span', 'of', ' of ' + num(total)));
    capEl.textContent = 'GPUs accepted · ' + (last ? 'as of ' + day(acc.as_of) : 'after notice ' + notices[state.upto].n.notice_id + ' of ' + day(notices[state.upto].at));
    var match = recordNames.filter(function (n) { return manifest[n] === current(n).sha; }).length;
    var rep = recordNames.reduce(function (s, n) { return s + current(n).reproduced; }, 0);
    statsEl.textContent = '';
    add(statsEl, el('span', null, a + ' of ' + racks.length + ' racks accepted'),
      el('span', match < recordNames.length ? 'off' : null, match + ' of ' + recordNames.length + ' test files match their SHA-256'),
      el('span', rep < statedAll ? 'off' : null, num(rep) + ' of ' + num(statedAll) + ' stated figures reproduced'));
    if (guideBtn) {
      guideBtn.textContent = guideOn() ? 'Put it back' : 'Change one interval in ' + guide.rack + '’s ' + guide.test;
    }
    root.setAttribute('data-accepted', String(a * per));
    root.setAttribute('data-total', String(total));
    root.setAttribute('data-racks-accepted', String(a));
    root.setAttribute('data-match', String(match));
    root.setAttribute('data-records', String(recordNames.length));
    root.setAttribute('data-reproduced', String(rep));
    root.setAttribute('data-stated', String(statedAll));
  }

  function renderGrid() {
    var seen = {};
    racks.forEach(function (r) {
      var s = altered(r) ? 'alt' : rackAt(r, state.upto).state;
      seen[s] = true;
      tiles[r].className = 'as-tile ' + s;
      tiles[r].setAttribute('aria-pressed', r === state.rack ? 'true' : 'false');
      tiles[r].setAttribute('aria-label', r + ', ' + ({ acc: 'accepted', rej: 'rejected', test: 'in test', alt: 'altered on this page', none: 'not delivered' })[s]);
    });
    legendEl.textContent = '';
    [['acc', 'Accepted'], ['rej', 'Rejected'], ['test', 'In test'], ['alt', 'Altered on this page']].forEach(function (p) {
      if (!seen[p[0]]) return;
      var s = el('span');
      add(s, el('i', p[0]));
      s.appendChild(document.createTextNode(p[1]));
      legendEl.appendChild(s);
    });
  }

  function renderNotices() {
    noticeRows.forEach(function (b, i) {
      b.className = 'as-n' + (i === state.upto ? ' cur' : '') + (i > state.upto ? ' later' : '');
      b.setAttribute('aria-pressed', i === state.upto ? 'true' : 'false');
      b.lastChild.textContent = num(acceptedAt(i) * per) + ' of ' + num(total);
    });
  }

  // ---- one rack
  var panelKey = null, dyn = [];

  function row(label, small, value, cls) {
    var r = el('div', 'as-row'), l = el('div', 'l', label), v = el('div', 'v' + (cls ? ' ' + cls : ''));
    if (small) add(l, el('small', null, small));
    if (typeof value === 'string') v.textContent = value; else if (value) v.appendChild(value);
    return add(r, l, v);
  }
  function eventLabel(ev) {
    if (ev['class'] === 'unresolved') return ['Intervals with no reading on either side', ev.cause ? words(ev.cause) : null];
    if (ev['class'] === 'non-conforming') return ['Intervals out of specification', 'both sides read the same'];
    if (ev['class'] === 'disputed') {
      var side = function (r) { return r === 'conforming' ? 'in specification' : (r === 'non-conforming' ? 'out of specification' : words(r)); };
      return ['Intervals the two sides read differently',
        (ev.customer_reading && ev.operator_reading) ? 'customer: ' + side(ev.customer_reading) + ' · supplier: ' + side(ev.operator_reading) : null];
    }
    return ['Intervals marked ' + words(ev['class']), null];
  }
  function share(ps, who) { return num(ps.conforming[who]) + ' of ' + num(ps.eligible) + ' · ' + ps.pct[who] + '%'; }

  function buildPanel() {
    var rack = state.rack, tests = testsOf[rack];
    panelEl.textContent = '';
    dyn = [];
    var head = put(panelEl, el('div', 'as-rack'));
    add(head, el('span', 'name', rack), el('span', 'sub'));
    add(panelEl, el('div', 'as-life'));
    tests.forEach(function (c, ti) {
      var doc = originals[c.record], std = doc.standard, box = put(panelEl, el('div', 'as-test'));
      var th = put(box, el('div', 'th'));
      add(th, el('b', null, tests.length > 1 ? ORDINALS[ti] + ' test' : 'Test'));
      th.appendChild(document.createTextNode(' · ' + dayTime(std.A3_window_start) + ' to ' + dayTime(std.A3_window_end)));
      var n = std.A3_window_hours * 3600 / std.A3_sample_interval_s;
      add(box, row('Intervals in the test', 'one every ' + (std.A3_sample_interval_s / 60) + ' minutes for ' + std.A3_window_hours + ' hours', num(n)));
      var inputs = [];
      Object.keys(doc.events).sort().forEach(function (k) {
        var lab = eventLabel(doc.events[k]), wrap = el('span'), inp = el('input', 'as-in');
        inp.type = 'text';
        inp.setAttribute('inputmode', 'numeric');
        inp.setAttribute('autocomplete', 'off');
        inp.setAttribute('maxlength', '5');
        inp.setAttribute('aria-label', lab[0] + ', ' + rack + ', ' + (tests.length > 1 ? ORDINALS[ti].toLowerCase() + ' test' : 'test'));
        inp.setAttribute('data-rec', c.record);
        inp.setAttribute('data-ev', k);
        add(wrap, inp, el('span', 'as-tag', 'change it'));
        add(box, row(lab[0], lab[1], wrap));
        inputs.push(inp);
      });
      var out = put(box, el('div'));
      dyn.push({ claim: c, doc: doc, out: out, inputs: inputs, box: box });
    });
    panelKey = rack;
  }

  function refreshPanel() {
    var rack = state.rack, at = rackAt(rack, state.upto), alt = altered(rack);
    var sub = panelEl.querySelector('.as-rack .sub');
    sub.textContent = per + ' GPUs · ' + (alt && at.lost ? 'acceptance signed on another file'
      : ({ acc: 'accepted', rej: 'rejected', test: 'in test', none: 'not delivered' })[at.state]);
    var life = panelEl.querySelector('.as-life');
    life.textContent = '';
    at.life.forEach(function (e, i) {
      var r = el('div', 'ev' + (i === at.life.length - 1 ? ' now' : '')), t = el('span', null, e.text);
      if (e.quote) { t.appendChild(document.createTextNode(': ')); add(t, el('q', null, e.quote)); }
      add(life, add(r, el('span', 'dt', day(e.at)), t));
    });
    dyn.forEach(function (t) {
      var c = t.claim, cur = current(c.record), res = cur.res, std = t.doc.standard, d = decisionByClaim[c.F1_claim_id];
      t.inputs.forEach(function (inp) {
        var v = valueOf(c.record, inp.getAttribute('data-ev'));
        if (document.activeElement !== inp) inp.value = String(v);
        inp.className = 'as-in' + (v !== t.doc.events[inp.getAttribute('data-ev')].intervals ? ' ch' : '');
      });
      var open = !!(t.out.querySelector('details') && t.out.querySelector('details').open);
      t.box.setAttribute('data-record', c.record);
      t.box.setAttribute('data-sha', cur.sha);
      t.box.setAttribute('data-altered', cur.altered ? 'yes' : 'no');
      t.box.setAttribute('data-reproduced', cur.reproduced + '/' + statedTotal[c.record]);
      t.box.setAttribute('data-result', res.kind !== 'worked-month' ? res.kind : (res.stop ? 'stop:' + res.stop
        : res.period_figures.operator.pct + '|' + res.period_figures.customer.pct));
      t.out.textContent = '';
      var dn = d ? noticeById[d.notice] : null, shown = dn && dn.i <= state.upto;
      if (cur.altered) {
        var a = el('div', 'as-alert'), p;
        add(a, el('p', 'k', 'Altered on this page'));
        t.inputs.forEach(function (inp) {
          var k = inp.getAttribute('data-ev'), was = t.doc.events[k].intervals, v = valueOf(c.record, k);
          if (v !== was) add(a, el('p', null, eventLabel(t.doc.events[k])[0] + ': ' + num(was) + ' as filed, ' + num(v) + ' here.'));
        });
        p = put(a, el('p', null, 'This file’s SHA-256 is now'));
        add(p, el('code', null, cur.sha));
        p = put(a, el('p', null, shown ? 'The customer’s ' + (d.F2_decision === 'accept' ? 'acceptance' : 'rejection') + ' of ' + day(d.E1_signed_at) + ' rests on the file with SHA-256'
          : 'The supplier’s claim of ' + day(c.E1_filed_at) + ' names the file with SHA-256'));
        add(p, el('code', null, c.record_sha256));
        if (shown && d.F2_decision === 'accept' && signedInTime(d)) add(a, el('p', null, rack + '’s ' + per + ' GPUs have left the accepted count.'));
        var back = put(a, el('button', null, 'Restore this file'));
        back.type = 'button';
        back.setAttribute('data-restore', c.record);
        add(t.out, a);
      }
      var ps = res.per_subject && res.per_subject[0];
      if (res.kind === 'worked-month' && !res.stop && ps) {
        if (ps.conforming.operator === ps.conforming.customer) {
          add(t.out, row('Intervals in specification', 'of those with a reading', share(ps, 'operator')));
        } else {
          add(t.out, row('In specification on the supplier’s readings', null, share(ps, 'operator')),
            row('In specification on the customer’s readings', null, share(ps, 'customer')));
        }
        if (res.divergence && res.divergence.material) {
          add(t.out, row('Difference between the two sides', null, res.divergence.widest_subject_intervals + ' intervals · this sample allows ' +
            res.divergence.threshold_intervals + ' · requires-review'));
        }
        if (res.ceiling && res.ceiling.within === false) {
          add(t.out, row('Share of the test with no reading', null, res.fractions.unresolved.pct + '% · this sample allows ' + res.ceiling.parameter_pct + '%'));
        }
      } else {
        var left = Object.keys(JSON.parse(cur.text).events || {}).length;
        var why = res.kind !== 'worked-month' ? (left ? 'the script cannot read this file' : 'every count in this file is now 0')
          : (res.stop === 'eligible' ? 'no interval had a reading'
            : (res.stop === 'events' ? 'the file now counts more intervals than the test holds' : 'the script stopped at its ' + words(res.stop) + ' check'));
        add(t.out, row('Intervals in specification', null, 'No figure · ' + why));
      }
      add(t.out, row('Pass level set for this sample', null, std.A5_threshold_pct + '%'));
      add(t.out, row('Customer’s decision', null, shown
        ? (d.F2_decision === 'accept' ? 'Accepted' : 'Rejected') + ' · ' + dayTime(d.E1_signed_at) + ' · notice ' + d.notice
        : 'None yet after this notice'));
      var hv = el('span');
      hv.appendChild(document.createTextNode(cur.sha + ' '));
      add(hv, el('span', 'dim', cur.altered ? '· changed' : '· as filed'));
      add(t.out, row('SHA-256 of the file', null, hv, 'hash'));
      if (statedTotal[c.record]) add(t.out, row('Figures stated in the file, reproduced', null, cur.reproduced + ' of ' + statedTotal[c.record]));
      var det = el('details', 'r-src'), pre = el('pre');
      det.open = open;
      add(det, el('summary', null, 'The file'));
      pre.textContent = JSON.stringify(JSON.parse(cur.text), null, 1);
      add(t.out, add(det, pre));
    });
  }

  function render() {
    renderTop();
    renderGrid();
    if (panelKey !== state.rack) buildPanel();
    refreshPanel();
    renderNotices();
  }
  function showPanel(record) {
    var target = panelEl;
    dyn.forEach(function (t) { if (record && t.claim.record === record) target = t.box; });
    var r = target.getBoundingClientRect();
    if (r.top < 80 || r.top > window.innerHeight * 0.6) {
      var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    }
  }

  root.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== root && !(t.getAttribute && (t.getAttribute('data-rack') || t.getAttribute('data-notice') || t.getAttribute('data-restore') || t === guideBtn))) t = t.parentNode;
    if (!t || t === root) return;
    if (t === guideBtn) {
      setEdit(guide.record, guide.event, guideOn() ? guide.intervals : guide.intervals - 1);
      state.rack = guide.rack;
      render();
      showPanel(guide.record);
    } else if (t.getAttribute('data-rack')) {
      state.rack = t.getAttribute('data-rack');
      render();
      showPanel();
    } else if (t.getAttribute('data-notice')) {
      state.upto = parseInt(t.getAttribute('data-notice'), 10);
      render();
    } else if (t.getAttribute('data-restore')) {
      delete state.edits[t.getAttribute('data-restore')];
      render();
    }
  });
  root.addEventListener('input', function (e) {
    var t = e.target;
    if (!t.classList || !t.classList.contains('as-in')) return;
    var digits = t.value.replace(/[^0-9]/g, '');
    if (digits !== t.value) t.value = digits;
    setEdit(t.getAttribute('data-rec'), t.getAttribute('data-ev'), digits === '' ? 0 : parseInt(digits, 10));
    render();
  });
  root.addEventListener('focusout', function (e) {
    var t = e.target;
    if (t.classList && t.classList.contains('as-in')) t.value = String(valueOf(t.getAttribute('data-rec'), t.getAttribute('data-ev')));
  });

  render();
  root.setAttribute('data-state', 'done');
})();
