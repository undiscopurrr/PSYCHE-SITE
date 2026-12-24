/* The rack check: reads what the test tools printed on a rack against the floors of one
 * contract, counts the days to the rejection notice and lists what the notice may name.
 *
 * It is a port of services/connectors/acceptance_tests.py, services/notice_deadline.py and the
 * schedule of services/rack_acceptance.py. tests/test_rack_check_page.py runs both over the same
 * folders and holds their answers equal. It reads no clock and sends nothing. */
(function (root) {
  'use strict';

  var MANIFEST = 'run.json', CRITERIA = 'A5_acceptance_criteria', PEOPLE = 'A5_read_by_people', TERMS = 'I_rejection_notice';
  var MAX_OUTPUT_BYTES = 64 * 1024 * 1024, SLOWEST_PAIRS = 100;
  var CHANNELS = ['gpu_diagnostics', 'nvlink_bandwidth', 'nccl_all_reduce', 'fabric_bandwidth'];
  var NAMES = {
    gpu_diagnostics: 'GPU diagnostics', nvlink_bandwidth: 'NVLink bandwidth',
    nccl_all_reduce: 'NCCL all-reduce', fabric_bandwidth: 'Fabric bandwidth'
  };
  var FAULT = ['Fail', 'Warn'];

  function Refusal(message) { this.name = 'Refusal'; this.message = message; }
  Refusal.prototype = Object.create(Error.prototype);
  function refuse(message) { throw new Refusal(message); }

  // ---- values ---------------------------------------------------------------------
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function get(o, k) { return isObj(o) && has(o, k) ? o[k] : undefined; }
  function isObj(x) { return x !== null && typeof x === 'object' && !Array.isArray(x); }
  function empty(x) { return x === undefined || x === null || x === '' || (Array.isArray(x) && !x.length); }
  function str(x) { return x === undefined || x === null ? 'None' : x === true ? 'True' : x === false ? 'False' : String(x); }
  function int(x) { var n = typeof x === 'number' ? Math.trunc(x) : /^\s*[+-]?\d+\s*$/.test(String(x)) ? parseInt(x, 10) : NaN; if (!Number.isFinite(n)) refuse('an output of another shape'); return n; }
  function byCode(a, b) {
    var x = Array.from(a), y = Array.from(b);
    for (var i = 0; i < x.length && i < y.length; i += 1) if (x[i] !== y[i]) return x[i].codePointAt(0) - y[i].codePointAt(0);
    return x.length - y.length;
  }
  function words(line) { var t = line.trim(); return t ? t.split(/\s+/) : []; }
  function lines(text) { var l = text.split(/\r\n|[\n\r\v\f\x1c-\x1e\x85\u2028\u2029]/); if (l[l.length - 1] === '') l.pop(); return l; }
  function digits(t) { return /^\d+$/.test(t); }
  function commas(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  // Exact fractions of BigInt.
  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }
  function R(n, d) { n = BigInt(n); d = d === undefined ? 1n : BigInt(d); var g = gcd(n < 0n ? -n : n, d) || 1n; return { n: n / g, d: d / g }; }
  var ZERO = R(0);
  function cmp(a, b) { var l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : l > r ? 1 : 0; }
  function add(a, b) { return R(a.n * b.d + b.n * a.d, a.d * b.d); }
  function mul(a, b) { return R(a.n * b.n, a.d * b.d); }
  function lower(a, b) { return cmp(b, a) < 0 ? b : a; }
  function number(value, what) {
    var m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d{1,4}))?$/.exec(String(value).trim());
    if (typeof value === 'boolean' || !m || (m[2] + (m[3] || '')) === '') refuse(what + ': ' + String(value) + ' is not a number');
    var n = BigInt(m[2] + (m[3] || '')), e = (m[4] ? parseInt(m[4], 10) : 0) - (m[3] || '').length;
    if (m[1] === '-' && n > 0n) refuse(what + ': ' + String(value) + ' is not a quantity');
    return e >= 0 ? R(n * 10n ** BigInt(e)) : R(n, 10n ** BigInt(-e));
  }
  function text(v) {                    // two decimals, rounded down
    var h = v.n * 100n / v.d, r = h % 100n;
    return r ? String(h / 100n) + '.' + (r < 10n ? '0' : '') + String(r) : String(h / 100n);
  }

  // ---- digests ----------------------------------------------------------------------
  var K = [];
  (function () {
    for (var n = 2; K.length < 64; n += 1) {
      for (var i = 2, prime = true; i * i <= n; i += 1) if (n % i === 0) { prime = false; break; }
      if (prime) K.push(Math.floor((Math.cbrt(n) % 1) * 4294967296) | 0);
    }
  }());
  function sha256(bytes) {
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var length = bytes.length, padded = new Uint8Array(((length + 8 >> 6) + 1) * 64), w = new Int32Array(64), at, i;
    padded.set(bytes); padded[length] = 0x80;
    var view = new DataView(padded.buffer);
    view.setUint32(padded.length - 8, Math.floor(length / 0x20000000)); view.setUint32(padded.length - 4, length << 3);
    for (at = 0; at < padded.length; at += 64) {
      for (i = 0; i < 16; i += 1) w[i] = view.getInt32(at + i * 4);
      for (i = 16; i < 64; i += 1) {
        var x = w[i - 15], y = w[i - 2];
        w[i] = w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10) | 0;
      }
      var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], q = h[7];
      for (i = 0; i < 64; i += 1) {
        var t1 = q + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + K[i] + w[i] | 0;
        var t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
        q = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
      }
      h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0;
      h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + q | 0;
    }
    return 'sha256:' + h.map(function (v) { return ('0000000' + (v >>> 0).toString(16)).slice(-8); }).join('');
  }
  function canonical(x) {               // core/canonical/digest.py: sorted keys, ASCII, no spaces
    if (Array.isArray(x)) return '[' + x.map(canonical).join(',') + ']';
    if (isObj(x)) return '{' + Object.keys(x).sort(byCode).map(function (k) { return canonical(k) + ':' + canonical(x[k]); }).join(',') + '}';
    return JSON.stringify(x).replace(/[^ -~]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); });
  }
  function digest(x) { return sha256(new TextEncoder().encode(canonical(x))); }

  // ---- the run ------------------------------------------------------------------------
  var DECODER = new TextDecoder('utf-8', { ignoreBOM: true });
  var NCCL_HEAD = /^#[ \t]+size[ \t]+count[ \t].*\bbusbw\b/m, PERFTEST_HEAD = /BW average\[([^\]]+)\]/;

  function sniff(body) {
    if (body.trimStart().charAt(0) === '{') {
      var doc;
      try { doc = JSON.parse(body); } catch (e) { return ''; }
      var keys = [['DCGM Diagnostic', 'gpu_diagnostics'], ['nvbandwidth', 'nvlink_bandwidth'],
        ['nccl_version', 'nccl_all_reduce'], ['test_info', 'fabric_bandwidth']];
      for (var i = 0; i < keys.length; i += 1) if (has(doc, keys[i][0])) return keys[i][1];
      return '';
    }
    if (PERFTEST_HEAD.test(body)) return 'fabric_bandwidth';
    return NCCL_HEAD.test(body) ? 'nccl_all_reduce' : '';
  }
  function utc(seconds) { return new Date(seconds * 1000).toISOString().slice(0, 19) + 'Z'; }

  function readable(f) { return Boolean(f.bytes) && f.bytes.length <= MAX_OUTPUT_BYTES; }
  function hashed(f) { f.sha256 = f.sha256 || sha256(f.bytes); return f.sha256; }

  /* files: [{path, bytes: Uint8Array, or null for a file too large to read}], each path relative
   * to the rack's folder. No file tells when its test ran, since copying one can change its date:
   * without run.json the times stay empty for a person to state. */
  function readFolder(files, rack) {
    var manifest = files.filter(function (f) { return f.path === MANIFEST; })[0];
    if (manifest) return readRun(files, manifest);
    var outputs = {}, unread = [], some = false;
    files.filter(function (f) { return f.path.split('/').pop().charAt(0) !== '.'; })
      .sort(function (a, b) { return byCode(a.path, b.path); }).forEach(function (f) {
        var body = readable(f) ? DECODER.decode(f.bytes) : '', channel = sniff(body);
        if (!channel) { unread.push(f.path); return; }
        some = true;
        var dot = f.path.lastIndexOf('.');
        (outputs[channel] = outputs[channel] || []).push({
          path: f.path, subject: (dot > 0 ? f.path.slice(0, dot) : '') || f.path, sha256: hashed(f), text: body
        });
      });
    if (!some) refuse(rack + ': no output of a test tool read here');
    return { run: { rack: rack, tested_from: '', tested_to: '', files_not_read: unread }, outputs: outputs, times_stated: false };
  }
  function readRun(files, manifest) {
    var doc = null, byPath = {}, outputs = {}, run = {};
    try { doc = JSON.parse(DECODER.decode(manifest.bytes)); } catch (e) { refuse(MANIFEST + ' cannot be read'); }
    if (!isObj(doc) || !isObj(doc.outputs)) refuse(MANIFEST + ' names the outputs of each channel');
    files.forEach(function (f) { byPath[f.path] = f; });
    Object.keys(doc.outputs).forEach(function (channel) {
      var entries = doc.outputs[channel];
      if (!Array.isArray(entries) || !entries.every(isObj)) refuse(channel + ': ' + MANIFEST + ' lists its outputs as objects');
      entries.forEach(function (entry) {
        var path = has(entry, 'path') ? str(entry.path) : '', parts = path.split('/');
        if (!path || path.charAt(0) === '/' || parts.indexOf('..') >= 0) refuse(channel + ': ' + path + ' is not a file of the run');
        var f = byPath[parts.filter(function (p) { return p && p !== '.'; }).join('/')], out = {};
        if (!f || !f.bytes) refuse(channel + ': ' + path + ' cannot be read');
        Object.keys(entry).forEach(function (k) { out[k] = str(entry[k]); });
        out.path = path; out.sha256 = hashed(f); out.text = DECODER.decode(f.bytes);
        (outputs[channel] = outputs[channel] || []).push(out);
      });
    });
    Object.keys(doc).forEach(function (k) { if (k !== 'outputs') run[k] = doc[k]; });
    return { run: run, outputs: outputs, times_stated: true };
  }

  // ---- the four tools --------------------------------------------------------------------
  function json(entry) { try { return JSON.parse(entry.text); } catch (e) { return refuse(entry.path + ': not JSON'); } }
  function isJson(entry) { return entry.text.trimStart().charAt(0) === '{'; }
  function subjectsOf(criterion, channel) {
    if (!Number.isInteger(criterion.subjects) || criterion.subjects < 1) refuse(channel + ': the contract does not state its number of subjects');
    return criterion.subjects;
  }
  function tooMany(channel, found, subjects, noun) { if (found > subjects) refuse(channel + ': the output measures ' + found + ' ' + noun + ', the contract counts ' + subjects); }
  function one(entries, channel) { if (entries.length !== 1) refuse(channel + ': one output covers the rack, ' + entries.length + ' are named'); return entries[0]; }

  function readDiagnostics(entries, criterion) {
    var channel = 'gpu_diagnostics', tests = criterion.tests, seen = new Map(), serials = [], notPassed = [], others = new Set();
    if (!Array.isArray(tests) || !tests.length) refuse(channel + ': the contract names the tests each GPU passes');
    entries.forEach(function (entry) {
      var doc = json(entry), diag = get(doc, 'DCGM Diagnostic');
      if (!isObj(diag) || !has(diag, 'test_categories')) refuse(entry.path + ': not the JSON of dcgmi diag -j (DCGM 4)' + (get(diag, 'runtime_error') ? ': ' + diag.runtime_error : ''));
      var gpus = new Map(), status = new Map();
      (doc.entity_groups || []).forEach(function (group) {
        if (group.entity_group === 'GPU') (group.entities || []).forEach(function (gpu) { gpus.set(int(gpu.entity_id), gpu.serial_num ? String(gpu.serial_num) : ''); });
      });
      if (!gpus.size) refuse(entry.path + ': lists no GPU');
      diag.test_categories.forEach(function (category) {
        (category.tests || []).forEach(function (test) {
          var rows = new Map(), summary = (test.test_summary || {}).status, name = str(test.name);
          (test.results || []).forEach(function (r) { if (r.entity_group === 'GPU') rows.set(int(r.entity_id), str(r.status)); });
          if (!rows.size) rows.set(null, str(summary));     // it speaks for the host it ran on
          if (!status.has(name)) status.set(name, new Map());
          rows.forEach(function (v, k) { status.get(name).set(k, v); });
          if (tests.indexOf(test.name) < 0 && (summary === 'Fail' || Array.from(rows.values()).indexOf('Fail') >= 0)) others.add(name);
        });
      });
      Array.from(gpus.keys()).sort(function (a, b) { return a - b; }).forEach(function (id) {
        var serial = gpus.get(id), name = serial || (entry.subject || entry.path) + '/gpu' + id;
        if (seen.has(name)) refuse(channel + ': GPU ' + name + ' is reported twice');
        var failed = tests.filter(function (t) { return got(t) !== 'Pass'; });
        function got(t) { var rows = status.get(t) || new Map(); return rows.has(id) ? rows.get(id) : rows.get(null); }
        seen.set(name, !failed.length);
        if (serial) serials.push(serial);
        failed.forEach(function (t) { notPassed.push({ gpu: name, test: t, status: got(t) || 'Not reported', file: entry.path }); });
      });
    });
    tooMany(channel, seen.size, subjectsOf(criterion, channel), 'GPUs');
    var more = { not_passed: notPassed, failed_tests_the_contract_does_not_name: Array.from(others).sort(byCode) };
    if (serials.length === seen.size) more.gpu_serials_digest = digest(serials.sort(byCode));
    return [R(Array.from(seen.values()).filter(Boolean).length), seen.size, more];
  }

  function readNvlink(entries, criterion) {
    var channel = 'nvlink_bandwidth', entry = one(entries, channel), tool = get(json(entry), 'nvbandwidth'), name = criterion.test;
    if (!isObj(tool)) refuse(entry.path + ': not the JSON of nvbandwidth --format json');
    var cases = (tool.testcases || []).filter(function (c) { return c.name === name; });
    if (cases.length !== 1) refuse(channel + ': the output runs ' + name + ' ' + cases.length + ' times');
    var c = cases[0];
    if (c.status !== 'Passed') refuse(channel + ': ' + name + ' ended ' + str(c.status) + (c.error ? ': ' + c.error : ''));
    var matrix = c.bandwidth_matrix || [], size = matrix.length ? matrix[0].length : 0;
    var twoWay = String(name).indexOf('_bidirectional_') >= 0, direction = criterion.direction;
    if ((direction !== 'each' && direction !== 'both') || (direction === 'both' && !twoWay)) refuse(channel + ": the floor is on 'each' direction, or on 'both' of a bidirectional test");
    if (!size || matrix.length !== (twoWay ? 3 * size : size) || matrix.some(function (row) { return row.length !== size; })) refuse(channel + ': ' + name + ' printed a matrix of another shape');
    var blocks = [], floor = number(criterion.floor, channel + ' floor'), lowest = null, measured = new Set(), pairs = 0, below = [];
    for (var k = 0; k < matrix.length; k += size) blocks.push(matrix.slice(k, k + size));
    var chosen = !twoWay ? blocks : direction === 'both' ? blocks.slice(2) : blocks.slice(0, 2);
    chosen.forEach(function (block) {
      block.forEach(function (row, i) {
        row.forEach(function (value, j) {
          if (value === 'N/A') return;
          var bandwidth = number(value, name);
          pairs += 1; measured.add(i); measured.add(j);
          lowest = lowest ? lower(lowest, bandwidth) : bandwidth;
          if (cmp(bandwidth, floor) < 0) below.push([bandwidth, i, j]);
        });
      });
    });
    tooMany(channel, size, subjectsOf(criterion, channel), 'GPUs');
    var asked = has(criterion, 'pairs') ? criterion.pairs : 'every';
    if (asked !== 'every' && asked !== 'sampled') refuse(channel + ": the contract tests 'every' pair, or 'sampled' ones");
    var whole = pairs === chosen.length * size * (size - 1) || asked === 'sampled';
    below.sort(function (a, b) { return cmp(a[0], b[0]) || a[1] - b[1] || a[2] - b[2]; });
    return [lowest && whole ? lowest : ZERO, measured.size, {
      lowest_pair_printed: text(lowest || ZERO), pairs_measured: Math.floor(pairs / chosen.length), pairs: size * (size - 1),
      pairs_below_floor: below.length,
      slowest_pairs: below.slice(0, SLOWEST_PAIRS).map(function (b) { return { row: b[1], column: b[2], reading: text(b[0]) }; })
    }];
  }

  function ncclText(entry) {
    var body = entry.text, named = /^# Collective test (?:starting|concluded):[ \t]*(\S+)/m.exec(body), ranks = [], columns = [], rows = [], m;
    var rank = /^#[ \t]+Rank[ \t]+(\d+)[ \t]+(?:Group[ \t]+(\d+)[ \t]+)?Pid\b(?:[ \t]+\d+[ \t]+on[ \t]+(\S+))?/gm;
    while ((m = rank.exec(body))) ranks.push([parseInt(m[2] || '0', 10), parseInt(m[1], 10), m[3] || '']);
    function places(name) { return columns.reduce(function (out, c, i) { return c === name ? out.concat(i) : out; }, []); }
    lines(body).forEach(function (line) {
      var tokens = words(line.charAt(0) === '#' ? line.slice(1) : line);
      if (line.charAt(0) === '#') { if (tokens[0] === 'size' && tokens[1] === 'count' && tokens.indexOf('busbw') >= 0) columns = tokens; return; }
      if (!columns.length || tokens.length < columns.indexOf('root') + 1 || !tokens.length || !digits(tokens[0])) return;
      var at = places('busbw'), wrong = places('#wrong');
      if (at.length !== 2 || wrong.length !== 2 || tokens.length <= wrong[1]) refuse(entry.path + ': a result line of another shape');
      rows.push({ size: parseInt(tokens[0], 10), bus_bw: at.map(function (i) { return tokens[i]; }), nwrong: wrong.map(function (i) { return tokens[i] === 'N/A' ? null : tokens[i]; }) });
    });
    return [named ? named[1] : '', ranks, rows];
  }
  function ncclJson(entry) {
    var doc = json(entry), args = empty(doc.args) ? [''] : doc.args;
    var devices = (doc.config || {}).devices || doc.devices || [];
    return [String(args[0]).split('/').filter(Boolean).pop() || '',
      devices.map(function (d) { return [int(has(d, 'group') ? d.group : 0), int(d.rank), '']; }),
      (doc.results || []).map(function (row) {
        var sides = [row.out_of_place, row.in_place].filter(function (s) { return isObj(s) && Object.keys(s).length; });
        return { size: int(row.size), bus_bw: sides.map(function (s) { return s.bus_bw; }), nwrong: sides.map(function (s) { return s.nwrong === undefined ? null : s.nwrong; }) };
      })];
  }
  /* The ranks of one server in a run that spans many, once the run is as wide as the contract asks. */
  function thisServer(channel, entry, ranks, across) {
    if (isJson(entry)) refuse(channel + ': the run spans many servers; file its text output, which names the host of each GPU');
    var wide = new Set(ranks.map(String)).size, host = String(entry.host || '');
    tooMany(channel, wide, across.most, 'GPUs');
    if (wide < across.least) refuse(channel + ': the run covers ' + wide + ' GPUs, and the contract asks for ' + across.least + ' or more');
    var own = ranks.filter(function (r) { return r[2].toLowerCase() === host.toLowerCase(); });
    if (!own.length) refuse(channel + ': the run lists no GPU on ' + (host || 'a host nobody named') + ". The folder carries the server's host name");
    return own;
  }
  function readAllReduce(entries, criterion) {
    var channel = 'nccl_all_reduce', entry = one(entries, channel), read = (isJson(entry) ? ncclJson : ncclText)(entry);
    var program = read[0], ranks = read[1], rows = read[2], test = str(criterion.test), stated = !program && Boolean(entry.test);
    program = program || entry.test || '';
    if (program !== test && program !== test + '_mpi') refuse(channel + ': the output is of ' + (program || 'no named test') + ', the contract names ' + test);
    if (new Set(ranks.map(function (r) { return r[0]; })).size > 1) refuse(channel + ': the run is split into groups; one covers the rack');
    var subjects = subjectsOf(criterion, channel), across = get(criterion, 'run_covers'), measured;
    if (!ranks.length) refuse(channel + ': the output lists no GPU');
    if (across !== undefined) ranks = thisServer(channel, entry, ranks, across);
    measured = new Set(ranks.map(String)).size;
    tooMany(channel, measured, subjects, 'GPUs');
    if (measured < subjects && isJson(entry)) refuse(channel + ': the JSON lists ' + measured + ' of ' + subjects + " GPUs; a run launched without MPI lists only rank zero's there, so file its text output");
    var size = criterion.size_bytes, at = rows.filter(function (r) { return r.size === size; });
    if (at.length !== 1) refuse(channel + ': the output holds ' + at.length + ' results at ' + size + ' bytes');
    var counts = rows.reduce(function (out, r) { return out.concat(r.nwrong); }, []), checked = counts.every(function (n) { return n !== null; });
    if (criterion.data_check && !checked) refuse(channel + ': the contract asks for the data check, and the run was made without it (-c 0)');
    var wrong = counts.reduce(function (sum, n) { return n === null ? sum : add(sum, number(n, '#wrong')); }, ZERO);
    var low = at[0].bus_bw.map(function (b) { return number(b, 'busbw'); }).reduce(lower);
    return [measured === subjects && !wrong.n ? low : ZERO, measured,
      { size_bytes: size, bus_bandwidth_printed: text(low), data_checked: checked, wrong_elements: text(wrong), test_named_by: stated ? MANIFEST : 'the output' }];
  }

  var PERFTEST_UNIT = { 'Gb/sec': R(1), 'MiB/sec': R(1048576 * 8, 1000000000) };
  function perftest(entry) {
    var unit, body = entry.text;
    if (isJson(entry)) {
      var doc = json(entry), results = doc.results || {};
      unit = get(PERFTEST_UNIT, entry.unit || '');
      if (!unit) refuse(entry.path + ": perftest's JSON states no unit; " + MANIFEST + " states 'Gb/sec' (--report_gbits) or 'MiB/sec'");
      if (!has(results, 'BW_average')) refuse(entry.path + ': no BW_average');
      return [str((doc.test_info || {}).test), [[int(results.MsgSize), mul(number(results.BW_average, entry.path), unit)]]];
    }
    var head = PERFTEST_HEAD.exec(body), name = /^\s+(\S.*\bBW\b.*\bTest)\s*$/m.exec(body);
    if (!head || !name) refuse(entry.path + ": not perftest's bandwidth output");
    unit = get(PERFTEST_UNIT, head[1]);
    if (!unit) refuse(entry.path + ': the unit ' + head[1] + ' is not one read here');
    var average = body.slice(body.lastIndexOf('\n', head.index) + 1, head.index).indexOf('#sl') >= 0 ? 4 : 3;
    var rows = [];
    lines(body.slice(head.index + head[0].length)).slice(1).forEach(function (line) {
      var tokens = words(line);
      if (tokens.length > average && tokens.slice(0, average - 1).every(digits)) rows.push([parseInt(tokens[0], 10), mul(number(tokens[average], entry.path), unit)]);
    });
    return [words(name[1]).join('_'), rows];
  }
  function readFabric(entries, criterion) {
    var channel = 'fabric_bandwidth', size = criterion.size_bytes, ports = new Map();
    if (criterion.unit !== 'Gb/s') refuse(channel + ': the floor is stated in Gb/s');
    var floor = number(criterion.floor, channel + ' floor');
    entries.forEach(function (entry) {
      var port = entry.subject;
      if (!port) refuse(entry.path + ': ' + MANIFEST + ' names the port it tests');
      if (ports.has(port)) refuse(channel + ': port ' + port + ' is reported twice');
      var read = perftest(entry);
      if (read[0] !== criterion.test) refuse(entry.path + ': the output is of ' + read[0] + ', the contract names ' + criterion.test);
      var at = read[1].filter(function (r) { return r[0] === size; });
      if (at.length !== 1) refuse(entry.path + ': ' + at.length + ' results at ' + size + ' bytes');
      ports.set(port, { value: at[0][1], file: entry.path });
    });
    tooMany(channel, ports.size, subjectsOf(criterion, channel), 'ports');
    var names = Array.from(ports.keys()).sort(byCode);
    var lowest = names.reduce(function (a, b) { return cmp(ports.get(b).value, ports.get(a).value) < 0 ? b : a; });
    return [ports.get(lowest).value, ports.size, {
      size_bytes: size, lowest_port: lowest, lowest_port_printed: text(ports.get(lowest).value),
      ports_below_floor: names.filter(function (p) { return cmp(ports.get(p).value, floor) < 0; })
        .map(function (p) { return { port: p, reading: text(ports.get(p).value), file: ports.get(p).file }; })
    }];
  }

  // ---- readings against floors ---------------------------------------------------------------
  var READERS = {
    gpu_diagnostics: ['dcgmi diag', readDiagnostics, ['tests']], nvlink_bandwidth: ['nvbandwidth', readNvlink, ['test', 'direction']],
    nccl_all_reduce: ['nccl-tests', readAllReduce, ['test', 'size_bytes']], fabric_bandwidth: ['perftest', readFabric, ['test', 'size_bytes']]
  };
  function checkCriteria(criteria) {
    if (!isObj(criteria) || !Object.keys(criteria).length) refuse(CRITERIA + ' states one criterion per channel');
    Object.keys(criteria).forEach(function (channel) {
      var c = criteria[channel];
      if (CHANNELS.indexOf(channel) < 0 || !isObj(c)) refuse(channel + ': not a channel read here');
      var missing = ['floor', 'unit', 'subjects'].concat(READERS[channel][2]).filter(function (k) { return empty(get(c, k)); });
      if (missing.length) refuse(channel + ': the criterion does not state ' + missing.join(', '));
      if (!number(c.floor, channel + ' floor').n) refuse(channel + ': a floor is above zero and carries its unit');
      var subjects = subjectsOf(c, channel);
      if (channel === 'gpu_diagnostics' && (!Number.isInteger(c.floor) || c.floor > subjects)) refuse(channel + ': the floor is a number of its ' + subjects + ' GPUs');
      if (has(c, 'run_covers')) {
        var across = c.run_covers, keys = isObj(across) ? Object.keys(across).sort().join() : '';
        if (channel !== 'nccl_all_reduce' || keys !== 'least,most' || !Number.isInteger(across.least) || !Number.isInteger(across.most) || !(subjects <= across.least && across.least <= across.most)) refuse(channel + ': run_covers states the least and the most GPUs of an all-reduce run across servers');
      }
    });
    return criteria;
  }
  /* The criteria no test tool prints, which a person answers; [] where the contract has none. */
  function checkPeople(listed) {
    if (!Array.isArray(listed) || !listed.every(isObj)) refuse(PEOPLE + ' lists the criteria no test tool prints, and is empty where the contract has none');
    var names = [];
    listed.forEach(function (c, i) {
      var missing = ['criterion', 'clause', 'required'].filter(function (k) { return typeof get(c, k) !== 'string' || !c[k].trim(); });
      if (missing.length) refuse(PEOPLE + ' ' + (i + 1) + ' does not state ' + missing.join(', '));
      if (names.indexOf(c.criterion) >= 0) refuse(PEOPLE + ' states ' + c.criterion + ' twice');
      names.push(c.criterion);
    });
    return listed;
  }
  function tested(run, stated) {        // the times hold wherever they are stated
    if (!run.rack) refuse('the run names its rack');
    if (!stated && !run.tested_from && !run.tested_to) return;
    var stamps = [run.tested_from, run.tested_to];
    if (!stamps.every(function (s) { return /T.*(?:Z|[+-]\d\d:\d\d)$/.test(String(s || '')); })) refuse('the run states tested_from and tested_to, each with its time zone');
    var times = stamps.map(epochOf);
    if (times[0] === null || times[1] === null) refuse('the run states tested_from and tested_to');
    if (times[1] < times[0]) refuse('the run ends after it starts');
  }
  function readings(document, criteria) {
    var out = {};
    Object.keys(criteria).sort(byCode).forEach(function (c) { if (CHANNELS.indexOf(c) < 0) refuse('the contract states a floor on ' + c + ', which nothing here reads'); });
    CHANNELS.filter(function (c) { return has(criteria, c); }).forEach(function (channel) {
      var criterion = criteria[channel], floor = number(criterion.floor, channel + ' floor'), read;
      var entries = (document.outputs[channel] || []).map(function (e) { return Object.assign({ host: str(document.run.rack) }, e); });
      if (!floor.n || !criterion.unit) refuse(channel + ': a floor is above zero and carries its unit');
      if (!entries.length) refuse(channel + ': the run names no output');
      try { read = READERS[channel][1](entries, criterion); } catch (e) { if (e instanceof Refusal) throw e; refuse(channel + ': an output of another shape'); }
      var value = read[0], measured = read[1], subjects = subjectsOf(criterion, channel);
      if (measured < subjects && channel !== 'gpu_diagnostics') value = ZERO;
      var share = value.n * 1000000n * floor.d / (value.d * floor.n);
      out[channel] = Object.assign({}, read[2], {
        tool: READERS[channel][0], reading: text(value), floor: String(criterion.floor), unit: String(criterion.unit),
        meets_floor: cmp(value, floor) >= 0, subjects: subjects, subjects_measured: measured,
        sample_micro: Number(share > 1000000n ? 1000000n : share),
        files: entries.map(function (e) { return { path: e.path, sha256: e.sha256 }; })
      });
    });
    return out;
  }

  /* A figure a side gave without its tool's output, as a report prints it, beside the floor. */
  function statedReading(channel, criterion, value) {
    var reading = number(String(value).replace(/,/g, ''), channel);
    return { tool: '', reading: text(reading), floor: String(criterion.floor), unit: String(criterion.unit), meets_floor: cmp(reading, number(criterion.floor, channel + ' floor')) >= 0, stated: true, files: [] };
  }

  /* One side's own reading: the readings, and under ``unread`` why a criterion has none. ``files``
   * lists every file of the folder with its digest, ``too_large`` those past what is read here. */
  function readSide(files, rack, criteria) {
    checkCriteria(criteria);
    var document = readFolder(files, rack), side = { run: document.run, readings: {}, unread: {}, files: [], too_large: [], times_stated: document.times_stated };
    tested(document.run, document.times_stated);
    files.filter(function (f) { return f.path.split('/').pop().charAt(0) !== '.'; }).sort(function (a, b) { return byCode(a.path, b.path); }).forEach(function (f) {
      if (readable(f)) side.files.push({ path: f.path, sha256: hashed(f) }); else side.too_large.push(f.path);
    });
    CHANNELS.forEach(function (channel) {
      if (!has(criteria, channel)) return;
      var alone = {};
      alone[channel] = criteria[channel];
      try { Object.assign(side.readings, readings(document, alone)); } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        side.unread[channel] = e.message.indexOf(channel + ': ') === 0 ? e.message.slice(channel.length + 2) : e.message;
      }
    });
    if (!Object.keys(side.readings).length) { var first = Object.keys(side.unread)[0]; refuse(first + ': ' + side.unread[first]); }
    return side;
  }

  // ---- the deadline ------------------------------------------------------------------------------
  var LENGTH = ['business_days', 'calendar_days'], REQUIRED = ['clause', 'waits_for_validation_report', 'counts_delivery_day', 'time_zone', 'closes_at', 'holidays', 'silence_accepts'];
  var OPTIONAL = ['production_use_accepts', 'repair_business_days', 'repair_counts_notice_day'];
  var DAY = 86400;
  function dayOf(iso) {                 // a calendar date as days since 1970, or null
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso));
    if (!m) return null;
    var at = Date.UTC(+m[1], +m[2] - 1, +m[3]);
    return new Date(at).toISOString().slice(0, 10) === m[0] ? at / 86400000 : null;
  }
  function dateOf(day) { return new Date(day * 86400000).toISOString().slice(0, 10); }
  function epochOf(stamp) {
    var m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)(?::(\d\d)(?:\.\d+)?)?(?:Z|([+-])(\d\d):(\d\d))$/.exec(String(stamp || '').trim());
    if (!m || dayOf(m[1]) === null || +m[2] > 23 || +m[3] > 59 || +(m[4] || 0) > 59) return null;
    var offset = m[5] ? (m[5] === '-' ? -1 : 1) * (+m[6] * 3600 + +m[7] * 60) : 0;
    return dayOf(m[1]) * DAY + +m[2] * 3600 + +m[3] * 60 + +(m[4] || 0) - offset;
  }
  function instant(stamp, what) {
    var at = epochOf(stamp);
    return at === null ? refuse(what + ' is a date and time with its zone, as 2027-05-25T15:12:00-04:00') : at;
  }
  var CLOCKS = {};
  function local(epoch, zone) {         // the wall clock of the zone, as seconds read in UTC
    CLOCKS[zone] = CLOCKS[zone] || new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    var p = {};
    CLOCKS[zone].formatToParts(new Date(epoch * 1000)).forEach(function (x) { p[x.type] = +x.value; });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000;
  }
  function epochAt(wall, zone) {        // the first instant the zone's clock shows ``wall``
    var before = local(wall - DAY, zone) - (wall - DAY), after = local(wall + DAY, zone) - (wall + DAY);
    if (local(wall - before, zone) === wall) return wall - before;
    return local(wall - after, zone) === wall ? wall - after : wall - before;
  }
  function stampAt(wallText, zone) {    // "2027-05-25T15:12" on the zone's clock → with its offset
    var m = /^(\d{4}-\d\d-\d\d)T(\d\d):(\d\d)/.exec(wallText || '');
    if (!m || dayOf(m[1]) === null) return '';
    var wall = dayOf(m[1]) * DAY + +m[2] * 3600 + +m[3] * 60, offset = local(epochAt(wall, zone), zone) - epochAt(wall, zone), a = Math.abs(offset) / 60;
    return m[0] + ':00' + (offset < 0 ? '-' : '+') + ('0' + Math.floor(a / 60)).slice(-2) + ':' + ('0' + Math.floor(a % 60)).slice(-2);
  }
  function wallText(epoch, zone) { return new Date(local(epoch, zone) * 1000).toISOString().slice(0, 16); }

  function checkTerms(terms) {
    if (!isObj(terms)) refuse(TERMS + ' is an object');
    var missing = REQUIRED.filter(function (k) { return !has(terms, k); });
    if (missing.length) refuse(TERMS + ' does not state ' + missing.join(', '));
    if (LENGTH.filter(function (k) { return has(terms, k); }).length !== 1) refuse(TERMS + ' states business_days or calendar_days, one of the two');
    var unknown = Object.keys(terms).filter(function (k) { return REQUIRED.concat(LENGTH, OPTIONAL).indexOf(k) < 0; }).sort(byCode);
    if (unknown.length) refuse(TERMS + ' states ' + unknown.join(', ') + ', which nothing reads');
    LENGTH.concat('repair_business_days').forEach(function (k) { if (has(terms, k) && !(Number.isInteger(terms[k]) && terms[k] >= 1 && terms[k] <= 366)) refuse(TERMS + '.' + k + ' is a number of days'); });
    if (has(terms, 'repair_business_days') !== has(terms, 'repair_counts_notice_day')) refuse(TERMS + ' states repair_business_days and repair_counts_notice_day together');
    ['waits_for_validation_report', 'counts_delivery_day', 'silence_accepts', 'production_use_accepts', 'repair_counts_notice_day'].forEach(function (k) { if (has(terms, k) && typeof terms[k] !== 'boolean') refuse(TERMS + '.' + k + ' is true or false'); });
    if (!String(terms.clause).trim()) refuse(TERMS + ".clause names the contract's clause");
    if (typeof terms.closes_at !== 'string' || !/^(?:([01]\d|2[0-3]):([0-5]\d)|24:00)$/.test(terms.closes_at)) refuse(TERMS + '.closes_at is a time of day, 00:00 to 24:00');
    try { local(0, String(terms.time_zone)); } catch (e) { refuse(TERMS + '.time_zone: ' + terms.time_zone + ' is not a zone of the tz database, as America/New_York'); }
    if (!Array.isArray(terms.holidays)) refuse(TERMS + '.holidays is a list of dates');
    if (terms.holidays.some(function (d) { return typeof d !== 'string' || dayOf(d) === null; })) refuse(TERMS + '.holidays is a list of dates, as 2027-05-31');
    if (terms.holidays.length && has(terms, 'calendar_days') && !has(terms, 'repair_business_days')) refuse(TERMS + ' counts calendar days, so its holidays pass over nothing');
    return terms;
  }
  function count(terms, start, days, countsFirst, length) {
    var zone = String(terms.time_zone), day = Math.floor(local(start, zone) / DAY) + (countsFirst ? 0 : 1), counted = [], skipped = [];
    for (; counted.length < days; day += 1) {
      var week = (day + 4) % 7;         // 1970-01-01 was a Thursday; Sunday is 0
      if (length === 'calendar_days') counted.push(dateOf(day));
      else if (terms.holidays.indexOf(dateOf(day)) >= 0) skipped.push({ date: dateOf(day), why: 'holiday' });
      else if (week === 0 || week === 6) skipped.push({ date: dateOf(day), why: 'weekend' });
      else counted.push(dateOf(day));
    }
    var last = counted[counted.length - 1], clock = terms.closes_at.split(':'), epoch = epochAt(dayOf(last) * DAY + clock[0] * 3600 + clock[1] * 60, zone);
    var due = { clause: String(terms.clause), counted: counted, skipped: skipped, last_day: last, closes_at: utc(epoch), closes_local: last + ' ' + terms.closes_at + ' ' + zone, epoch: epoch };
    due[length] = days;
    return due;
  }
  /* The delivery the days run from: the ready-for-test notice's or, where the contract waits for
   * the validation report too, the later of the two. '' until each is known. */
  function startsWith(terms, readyAt, reportAt) {
    checkTerms(terms);
    if (!terms.waits_for_validation_report) return readyAt || '';
    if (!readyAt || !reportAt) return '';
    return instant(reportAt, 'a delivery') > instant(readyAt, 'a delivery') ? reportAt : readyAt;
  }
  function noticeDue(terms, deliveredAt) {
    var length = has(checkTerms(terms), 'calendar_days') ? 'calendar_days' : 'business_days';
    return count(terms, instant(deliveredAt, "the ready-for-test notice's delivery"), terms[length], terms.counts_delivery_day, length);
  }
  function repairDue(terms, rejectedAt) { return has(checkTerms(terms), 'repair_business_days') ? count(terms, instant(rejectedAt, 'the rejection notice'), terms.repair_business_days, terms.repair_counts_notice_day, 'business_days') : null; }
  /* n days of the kind the contract counts: '2 business days', or '2 days' on the calendar. */
  function dayWords(due, n) { return n + (has(due, 'business_days') ? ' business' : '') + (n === 1 ? ' day' : ' days'); }
  function daysLeft(terms, due, now) {
    if (now >= due.epoch) return 0;
    var today = dateOf(Math.floor(local(now, String(terms.time_zone)) / DAY));
    return due.counted.filter(function (d) { return d >= today; }).length;
  }

  // ---- the schedule ---------------------------------------------------------------------------------
  function required(channel, c) {
    if (channel === 'gpu_diagnostics') return (c.floor === c.subjects ? 'All ' + c.subjects + ' GPUs pass' : 'At least ' + c.floor + ' of ' + c.subjects + ' GPUs pass') + ' each of: ' + c.tests.join(', ');
    if (channel === 'nvlink_bandwidth') return 'At least ' + c.floor + ' ' + c.unit + ' between GPUs, lowest pair, ' + (c.direction === 'both' ? 'both directions together' : 'each direction') + ', in ' + c.test;
    if (channel === 'nccl_all_reduce') return 'At least ' + c.floor + ' ' + c.unit + ' bus bandwidth across ' + (c.run_covers ? 'a run of ' + c.run_covers.least + ' to ' + c.run_covers.most + ' GPUs that includes these ' + c.subjects : c.subjects + ' GPUs') + ' at ' + commas(c.size_bytes) + ' bytes, in ' + c.test + (c.data_check ? ', with no wrong data' : '');
    return 'At least ' + c.floor + ' ' + c.unit + ' on every one of ' + c.subjects + ' ports at ' + commas(c.size_bytes) + ' bytes, in ' + c.test;
  }
  function faults(r) { return (r.not_passed || []).filter(function (n) { return FAULT.indexOf(n.status) >= 0; }); }
  function gpusIn(list) { return new Set(list.map(function (n) { return n.gpu; })).size; }
  /* {said, details, gaps, paths}: the failure in a sentence and its particulars, both empty where
   * the reading shows none; what has no result; the files the failure rests on. */
  function shown(channel, r) {
    if (r.stated) return { said: r.meets_floor ? '' : r.reading + ' ' + r.unit, details: [], gaps: [], paths: [] };
    var missing = r.subjects - r.subjects_measured, noun = channel === 'fabric_bandwidth' ? 'ports' : 'GPUs';
    var gaps = missing ? [missing + ' of ' + r.subjects + ' ' + noun + ' have no result'] : [];
    var every = r.files.map(function (f) { return f.path; }), none = { said: '', details: [], gaps: gaps, paths: [] };
    function shows(said, details, paths) { return { said: said, details: details, gaps: gaps, paths: paths }; }
    if (channel === 'gpu_diagnostics') {
      r.not_passed.forEach(function (n) { if (FAULT.indexOf(n.status) < 0) gaps.push('GPU ' + n.gpu + ': ' + n.test + ', ' + n.status.toLowerCase()); });
      var bad = faults(r), failed = gpusIn(bad);
      if (r.subjects - failed >= parseInt(r.floor, 10)) return none;
      return shows(failed + ' of ' + r.subjects_measured + ' GPUs tested did not pass', bad.map(function (n) { return 'GPU ' + n.gpu + ': ' + n.test + ', ' + n.status; }), bad.map(function (n) { return n.file; }));
    }
    if (channel === 'nvlink_bandwidth') {
      var absent = r.pairs - r.pairs_measured, n = r.pairs_below_floor;
      if (absent) gaps.push(absent + ' of ' + r.pairs + ' pairs are printed N/A');
      if (!n) return none;
      return shows('Lowest pair ' + r.lowest_pair_printed + ' ' + r.unit + '; ' + n + (n === 1 ? ' pair reads' : ' pairs read') + ' below the floor',
        r.slowest_pairs.map(function (p) { return 'GPU ' + p.row + ' and GPU ' + p.column + ': ' + p.reading + ' ' + r.unit; })
          .concat(n > r.slowest_pairs.length ? ['and ' + (n - r.slowest_pairs.length) + ' more, in the output file'] : []), every);
    }
    if (channel === 'nccl_all_reduce') {
      if (r.wrong_elements !== '0') return shows('The run returned ' + r.wrong_elements + ' wrong elements', [], every);
      return missing || r.meets_floor ? none : shows(r.bus_bandwidth_printed + ' ' + r.unit, [], every);
    }
    var slow = r.ports_below_floor;
    if (!slow.length) return none;
    return shows('Lowest port ' + r.lowest_port_printed + ' ' + r.unit + '; ' + slow.length + ' of ' + r.subjects_measured + ' ports tested below the floor',
      slow.map(function (p) { return p.port + ': ' + p.reading + ' ' + r.unit; }), slow.map(function (p) { return p.file; }));
  }

  function sameRack(one, other) {       // null where nothing says
    if (str(one.run.rack) !== str(other.run.rack)) return false;
    var serials = [one, other].map(function (side) { return (side.readings.gpu_diagnostics || {}).gpu_serials_digest; });
    return !serials[0] || !serials[1] || serials[0] === serials[1];
  }
  function unanswered(people, findings, unit) {
    var open = people.filter(function (c) { return ['met', 'not_met'].indexOf((get(findings || {}, c.criterion) || {}).result) < 0; })
      .map(function (c) { return c.criterion + ' (' + c.clause + ')'; });
    return open.length ? ['Not checked yet: ' + open.join(', ') + '. No test tool prints ' + (open.length === 1 ? 'it' : 'them') + ', so a person checks. A failure left out of the notice may be lost for this ' + unit + '.'] : [];
  }

  /* The schedule for one rack and the cautions for the person who sends it: {document, cautions, due}.
   * ``more`` may hold ``provider``, the other side's reading; ``report_at``, the validation report's
   * delivery; and ``findings``, what a person found on each criterion no tool prints. document is
   * null where neither side's run shows a criterion below its floor and no person found one not met. */
  function schedule(agreement, side, deliveredAt, now, more) {
    more = more || {};
    var items = [], cautions = [], criteria = agreement[CRITERIA], people = agreement[PEOPLE], terms = agreement[TERMS] || null, run = side.run, unit = agreement.unit || 'rack';
    var provider = more.provider || null, reportAt = more.report_at || '', findings = more.findings || {}, theirReadings = provider ? provider.readings : {}, disputed = [], byProvider = [], bare = [];
    CHANNELS.filter(function (c) { return has(side.readings, c) || has(theirReadings, c); }).forEach(function (channel) {
      var none = { said: '', details: [], gaps: [], paths: [] }, r = get(side.readings, channel), theirs = get(theirReadings, channel), criterion = criteria[channel], name = NAMES[channel];
      var s = r ? shown(channel, r) : none, t = theirs ? shown(channel, theirs) : none, spared = r ? gpusIn(faults(r)) : 0;
      if (s.gaps.length) cautions.push(name + ': ' + s.gaps.slice(0, 6).join('; ') + (s.gaps.length > 6 ? '; and ' + (s.gaps.length - 6) + ' more' : '') + '. That is a test without a result, not a failure, and it is not in the schedule. Run it again before the deadline if the notice is to rely on it.');
      if (spared && !s.said) cautions.push(name + ': ' + spared + ' of ' + r.subjects_measured + " GPUs tested did not pass. The contract's floor leaves room for that, so it is not in the schedule.");
      (r && r.failed_tests_the_contract_does_not_name || []).forEach(function (test) { cautions.push(name + ': the test ' + test + ' also failed. The contract does not name it, so it is not in the schedule.'); });
      if (s.said && theirs && theirs.meets_floor) disputed.push(name + ' (' + theirs.reading + ' ' + theirs.unit + ')');
      if (!s.said && t.said) {
        byProvider.push(channel);
        cautions.push(name + ': ' + (r ? "the buyer's run shows no failure" : 'the buyer has no reading') + ", and the provider's own figure is below the floor. The schedule relies on the provider's figures for this item.");
      }
      if (!s.said && !t.said) return;
      var from = s.said ? r : theirs, seen = s.said ? s : t;
      items.push({
        item: items.length + 1, criterion: name, channel: channel, clause: str(has(criterion, 'clause') ? criterion.clause : ''), required: required(channel, criterion),
        measured: seen.said, measured_by: s.said ? 'buyer' : 'provider', particulars: seen.details, provider_measured: s.said ? t.said : '', tool: from.tool,
        files: from.files.filter(function (f) { return seen.paths.indexOf(f.path) >= 0; })
      });
    });
    people.forEach(function (c) {
      var finding = get(findings, c.criterion) || {}, file = side.files.filter(function (f) { return f.path === finding.file; })[0];
      if (finding.result === 'not_met') items.push({
        item: items.length + 1, criterion: c.criterion, channel: '', clause: c.clause, required: c.required.replace(/[.]+$/, ''),
        measured: (finding.found || '').trim().replace(/[.]+$/, '') || 'Not met', measured_by: 'buyer', particulars: [], provider_measured: '', tool: 'Read by a person',
        files: file ? [{ path: file.path, sha256: file.sha256 }] : []
      });
    });
    cautions = cautions.concat(unanswered(people, findings, unit));
    bare = items.filter(function (i) { return !i.files.length; }).map(function (i) { return i.criterion; });
    if (bare.length) cautions.push('No result file stands behind ' + bare.join(', ') + '. Name the test results the notice relies on.');
    Object.keys(side.unread).forEach(function (channel) { if (byProvider.indexOf(channel) < 0) cautions.push(NAMES[channel] + ': ' + side.unread[channel] + '. It has no reading, so it is not in the schedule. Run it before the deadline if the notice is to rely on it.'); });
    var others = run.files_not_read || [];
    if (others.length) cautions.push(others.length + (others.length === 1 ? ' file holds' : ' files hold') + ' no test output read here: ' + others.slice(0, 6).join(', ') + (others.length > 6 ? ' and ' + (others.length - 6) + ' more' : '') + '.');
    if (side.too_large.length) cautions.push('Too large to read here, and outside the seal: ' + side.too_large.join(', ') + '.');
    if (Object.keys(side.readings).length && !run.tested_to) cautions.push('Nobody has said when the tests ran. Enter when they began and ended, and the schedule prints it.');
    if (disputed.length) cautions.push('The two sides differ on ' + disputed.join(', ') + ". The provider's own tests meet the floor. Compare the two runs before the answer.");
    if (provider && provider.run && !sameRack(provider, side)) cautions.unshift("The two sides' files are not of the same " + unit + '. Settle which ' + unit + ' this is before anything is sent.');
    var starts = terms ? startsWith(terms, deliveredAt, reportAt) : '', due = starts ? noticeDue(terms, starts) : null;
    if (!due) cautions.push(terms && terms.waits_for_validation_report ? 'No deadline is counted: the days start with the ready-for-test notice and the validation report, and the delivery of both is needed.' : "No deadline is counted: the contract's notice terms and the delivery of the ready-for-test notice are both needed.");
    else {
      var left = daysLeft(terms, due, now);
      cautions.unshift(left ? 'The notice is due ' + due.closes_local + ', ' + dayWords(due, left) + ' left.' : 'The notice was due ' + due.closes_local + '. That time has passed.');
    }
    if (terms && terms.production_use_accepts) cautions.push('Production work on this ' + unit + ' accepts it under the contract.');
    if (terms && items.length) cautions.push('Read the list against the contract before the notice goes out. A defect left out of the notice may be lost for this ' + unit + '.');
    if (!items.length) return { document: null, cautions: cautions, due: due };
    var document = {
      kind: 'psyche.rack.rejection_schedule', contract_ref: agreement.contract_ref, rack: String(run.rack).trim(),
      consumer: agreement.buyer || '', provider: agreement.provider || '', notice_clause: terms ? String(terms.clause) : '',
      ready_for_test_at: deliveredAt || '', validation_report_at: reportAt, notice_due: due ? due.closes_local : '', tested_from: run.tested_from, tested_to: run.tested_to,
      tested_by: run.tested_by || '', items: items
    };
    if (unit !== 'rack') document.unit = unit;
    document.document_digest = digest(document);
    return { document: document, cautions: cautions, due: due };
  }

  /* The failures of a schedule one by one, as a notice names them: a criterion's particulars where
   * they are few enough to go through, else the criterion as a whole. */
  function failures(document) {
    return document.items.reduce(function (out, i) {
      var head = i.criterion + (i.clause ? ' (' + i.clause + ')' : '');
      return out.concat(i.particulars.length && i.particulars.length <= 20 ? i.particulars.map(function (p) { return head + ', ' + p; }) : [head + ', ' + i.measured]);
    }, []);
  }
  /* What a notice leaves out: nothing where it attaches the schedule as it now stands, else each
   * failure not among those it ``names``. A reading that changed since is another failure. */
  function leftOut(document, attached, names) {
    if (!document || (attached && attached === document.document_digest)) return [];
    return failures(document).filter(function (f) { return (names || []).indexOf(f) < 0; });
  }

  /* One digest over the files of a rack's folder, each by its path and SHA-256: the same files give
   * the same seal wherever they are copied and whenever they are read. */
  function seal(contractRef, side) {
    return digest({ kind: 'psyche.rack.seal', contract_ref: contractRef, rack: String(side.run.rack).trim(), files: side.files.map(function (f) { return { path: f.path, sha256: f.sha256 }; }) });
  }
  function agreement(doc) {
    if (!isObj(doc) || doc.kind !== 'psyche.rack.agreement' || !doc.contract_ref) refuse('This is not an agreement file from PSYCHE.');
    if (has(doc, 'unit') && ['rack', 'server'].indexOf(doc.unit) < 0) refuse('This agreement file accepts something other than a rack or a server at a time.');
    checkCriteria(doc[CRITERIA]);
    if (!has(doc, PEOPLE)) refuse('This agreement file does not list the criteria a person checks. Ask PSYCHE for a new one.');
    checkPeople(doc[PEOPLE]);
    if (doc[TERMS] !== null && doc[TERMS] !== undefined) checkTerms(doc[TERMS]);
    return doc;
  }

  /* The racks in what a person opened: one per folder that holds run.json; else, where a folder
   * holds folders that each carry outputs of more than one tool, one per such folder; else one.
   * ``outside`` lists the files that lie in no rack's folder. Where a contract accepts servers
   * that ran one all-reduce together, its output lies beside their folders, each named by its host: it is
   * then read, and sealed, with every server it lists. */
  function racksIn(files, agreement) {
    files = files.filter(function (f) { return f.path.split('/').pop().charAt(0) !== '.'; });
    var tops = {}, prefixes = [], manifests = files.filter(function (f) { return f.path.split('/').pop() === MANIFEST; });
    var across = get(agreement, 'unit') === 'server' || Boolean(get(get(get(agreement, CRITERIA), 'nccl_all_reduce'), 'run_covers')), runs = [];
    function under(prefix, name) { return { rack: name, files: files.filter(function (f) { return f.path.indexOf(prefix) === 0; }).map(function (f) { return { path: f.path.slice(prefix.length), bytes: f.bytes }; }) }; }
    function last(prefix) { return prefix.split('/').filter(Boolean).pop() || 'Rack'; }
    function split() {
      var racks = prefixes.sort(byCode).map(function (p) { return under(p, last(p)); }), read = [];
      racks.forEach(function (rack) {
        var held = rack.files.map(function (f) { return f.path; });
        runs.forEach(function (run) {
          if (run.hosts.indexOf(rack.rack.toLowerCase()) < 0 || held.indexOf(run.name) >= 0) return;
          rack.files.push({ path: run.name, bytes: run.bytes }); read.push(run.path);
        });
      });
      return {
        racks: racks,
        outside: files.map(function (f) { return f.path; }).filter(function (path) { return read.indexOf(path) < 0 && !prefixes.some(function (p) { return path.indexOf(p) === 0; }); })
      };
    }
    if (manifests.length) { prefixes = manifests.map(function (f) { return f.path.slice(0, f.path.length - MANIFEST.length); }); return split(); }
    files.forEach(function (f) {
      var parts = f.path.split('/'), key = parts.length > 2 ? parts[0] + '/' + parts[1] + '/' : '', body = readable(f) ? DECODER.decode(f.bytes) : '', channel = sniff(body);
      if (channel) (tops[key] = tops[key] || new Set()).add(channel);
      if (across && !key && channel === 'nccl_all_reduce') runs.push({ path: f.path, name: parts[parts.length - 1], bytes: f.bytes, hosts: ncclText({ path: f.path, text: body })[1].map(function (r) { return r[2].toLowerCase(); }) });
    });
    var beside = Object.keys(tops).some(function (key) { return key && runs.some(function (run) { return run.hosts.indexOf(last(key).toLowerCase()) >= 0; }); });
    prefixes = Object.keys(tops).filter(function (key) { return key && (beside || tops[key].size > 1); });
    if (prefixes.length) return split();
    var root = files.length && files.every(function (f) { return f.path.indexOf('/') > 0; }) ? files[0].path.split('/')[0] + '/' : '';
    return { racks: [under(root, last(root))], outside: [] };
  }

  root.RACK = {
    CRITERIA: CRITERIA, PEOPLE: PEOPLE, TERMS: TERMS, MANIFEST: MANIFEST, CHANNELS: CHANNELS, NAMES: NAMES, Refusal: Refusal, agreement: agreement, racksIn: racksIn,
    readSide: readSide, statedReading: statedReading, required: required, shown: shown, schedule: schedule, failures: failures, leftOut: leftOut, seal: seal, digest: digest, startsWith: startsWith,
    noticeDue: noticeDue, repairDue: repairDue, daysLeft: daysLeft, dayWords: dayWords, instant: instant, stampAt: stampAt, wallText: wallText, checkTerms: checkTerms
  };
}(typeof window === 'undefined' ? globalThis : window));
