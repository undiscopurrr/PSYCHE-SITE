/* The rack check's sample: an invented agreement, the buyer's test results of three invented racks
 * and the provider's of one, printed in the tools' own formats. Every name and figure here is made up. */
(function (root) {
  'use strict';

  var TESTS = ['software', 'memory', 'diagnostic', 'nvbandwidth', 'pcie', 'targeted_power'];
  var NVLINK = 'multinode_device_to_device_bidirectional_memcpy_read_ce', SIZE = 17179869184, GPUS = 72, TRAYS = 18;
  var AGREEMENT = {
    kind: 'psyche.rack.agreement', contract_ref: 'SAMPLE-01', buyer: 'Sample Buyer, Inc.', provider: 'Sample Provider Ltd.',
    A5_acceptance_criteria: {
      gpu_diagnostics: { clause: 'Exhibit C 1', tests: TESTS, subjects: GPUS, floor: GPUS, unit: 'GPUs' },
      nvlink_bandwidth: { clause: 'Exhibit C 2', test: NVLINK, direction: 'both', subjects: GPUS, floor: 1600, unit: 'GB/s' },
      nccl_all_reduce: { clause: 'Exhibit C 3', test: 'all_reduce_perf', size_bytes: SIZE, data_check: true, subjects: GPUS, floor: 800, unit: 'GB/s' },
      fabric_bandwidth: { clause: 'Exhibit C 4', test: 'RDMA_Write_BW_Test', size_bytes: 65536, subjects: GPUS, floor: 760, unit: 'Gb/s' }
    },
    A5_read_by_people: [
      { criterion: 'Validation report', clause: 'Exhibit C 5', required: 'It shows the rack built to the NVIDIA reference architecture' },
      { criterion: 'LLM benchmark', clause: 'Exhibit C 6', required: 'Throughput per GPU, step time and loss convergence at the figures in Exhibit C 6' },
      { criterion: 'Software versions', clause: 'Exhibit C 7', required: 'Operating system, NVIDIA driver and DOCA versions match the validation report' },
      { criterion: 'Service levels', clause: 'Exhibit F', required: 'The service levels in Exhibit F are met on this rack' }
    ],
    I_rejection_notice: {
      clause: 'Section 9(c)', business_days: 7, waits_for_validation_report: true, counts_delivery_day: true, time_zone: 'America/New_York', closes_at: '24:00',
      holidays: ['2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-10-11', '2027-11-11', '2027-11-25', '2027-12-24'],
      silence_accepts: true, production_use_accepts: true, repair_business_days: 20, repair_counts_notice_day: false
    }
  };

  function pad(n, width, fill) { n = String(n); while (n.length < width) n = (fill || ' ') + n; return n; }
  function noise(seed) { return function () { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
  function range(n) { var out = []; for (var i = 0; i < n; i += 1) out.push(i); return out; }

  function diagnostics(rack, tray) {
    function rows() { return range(4).map(function (g) { return { entity_group: 'GPU', entity_group_id: 1, entity_id: g, status: 'Pass' }; }); }
    function category(name, tests) { return { category: name, tests: tests.map(function (t) { return { name: t, results: rows(), test_summary: { status: 'Pass' } }; }) }; }
    return JSON.stringify({
      'DCGM Diagnostic': { test_categories: [category('Deployment', ['software']), category('Hardware', ['memory', 'diagnostic', 'nvbandwidth']), category('Integration', ['pcie']), category('Stress', ['targeted_power'])] },
      entity_groups: [{ entity_group: 'GPU', entity_group_id: 1, entities: range(4).map(function (g) { return { device_id: '31c2', entity_id: g, serial_num: String(1650000000000 + rack * 1000 + tray * 10 + g) }; }) }],
      metadata: { version: '4.8.0' }
    });
  }
  function nvlink(random) {
    var each = range(2).map(function () { return range(GPUS).map(function (i) { return range(GPUS).map(function (j) { return i === j ? null : Math.round((829 + random() * 9) * 100); }); }); });
    function show(v) { return v === null ? 'N/A' : String(v / 100); }
    var matrix = each[0].concat(each[1], each[0].map(function (row, i) { return row.map(function (v, j) { return v === null ? null : v + each[1][i][j]; }); }));
    return JSON.stringify({ nvbandwidth: { version: '1.0.0', testcases: [{ name: NVLINK, status: 'Passed', bandwidth_matrix: matrix.map(function (row) { return row.map(show); }), bandwidth_description: 'memcpy CE GPU(row) <-> GPU(column) Total bandwidth (GB/s)' }] } });
  }
  function allReduce(busbw) {
    var out = ['# nccl-tests version 2.19.8', '# Collective test starting: all_reduce_perf', '# Using devices'];
    range(GPUS).forEach(function (r) { out.push('#  Rank ' + pad(r, 2) + ' Group  0 Pid  ' + (41000 + r) + ' on    tray-' + pad(Math.floor(r / 4) + 1, 2, '0') + ' device  ' + r % 4 + ' [000' + (8 + r % 4) + ':01:00] NVIDIA GB300'); });
    out.push('#       size         count      type   redop    root     time   algbw   busbw  #wrong     time   algbw   busbw  #wrong');
    [[SIZE / 4, 0.97], [SIZE / 2, 0.99], [SIZE, 1]].forEach(function (s) {
      out.push(pad(s[0], 12) + '  ' + pad(s[0] / 4, 12) + '     float     sum      -1    40512  ' + (busbw * s[1] / 1.97).toFixed(2) + '  ' + (busbw * s[1]).toFixed(2) + '       0    40112  ' + (busbw * s[1] / 1.96).toFixed(2) + '  ' + (busbw * s[1] + 2).toFixed(2) + '       0');
    });
    return out.concat('# Out of bounds values : 0 OK', '# Collective test concluded: all_reduce_perf', '').join('\n');
  }
  function port(average) {
    var rule = new Array(88).join('-');
    return [rule, '                    RDMA_Write BW Test', ' Number of qps   : 4\t\tTransport type : IB', rule,
      ' #bytes     #iterations    BW peak[Gb/sec]    BW average[Gb/sec]   MsgRate[Mpps]',
      ' 65536      5000000          ' + (average + 0.8).toFixed(2) + '             ' + average.toFixed(2) + '\t\t     1.490402', rule, ''].join('\n');
  }
  function rack(name, n, busbw, slow, run) {
    var random = noise(7919 * n + (run || 0)), files = [], encoder = new TextEncoder();
    function put(path, text) { files.push({ path: 'Sample racks/' + name + '/' + path, bytes: encoder.encode(text) }); }
    range(TRAYS).forEach(function (t) {
      var tray = 'tray-' + pad(t + 1, 2, '0');
      put('dcgmi/' + tray + '.json', diagnostics(n, t + 1));
      range(4).forEach(function (p) { var at = tray + '-mlx5_' + p; put('ib/' + at + '.txt', port(slow[at] || 776 + random() * 9)); });
    });
    put('nvbandwidth.json', nvlink(random));
    put('all_reduce.txt', allReduce(busbw));
    return files;
  }

  /* The sample as a person would open it. On R-03 the two sides part over the all-reduce, and both
   * read one port of tray 11 below the floor. */
  root.RACK_SAMPLE = {
    agreement: AGREEMENT,
    files: function () { return rack('R-01', 1, 838.02, {}).concat(rack('R-02', 2, 829.67, {}), rack('R-03', 3, 781.04, { 'tray-11-mlx5_2': 731 })); },
    provider: function () { return rack('R-03', 3, 836.14, { 'tray-11-mlx5_2': 733 }, 104729); }
  };
}(typeof window === 'undefined' ? globalThis : window));
