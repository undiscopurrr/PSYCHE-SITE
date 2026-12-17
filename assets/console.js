/* psyche-0.com
   Menu toggle, the still sky on the Overview, the PSYCHE-0 map, its clock and
   terminal, and the Intelligence recordings that start when scrolled into view.
   Everything drawn on a canvas here is generated locally, on the reader's machine.
*/
(function () {
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* menu */
  var btn = document.querySelector(".menu");
  var nav = document.getElementById("nav");
  if (btn && nav) {
    var setOpen = function (open) {
      document.body.classList.toggle("nav-open", open);
      btn.setAttribute("aria-expanded", open ? "true" : "false");
      btn.textContent = open ? "Close" : "Menu";
    };
    btn.addEventListener("click", function () { setOpen(!document.body.classList.contains("nav-open")); });
    nav.addEventListener("click", function (e) { if (e.target.tagName === "A") setOpen(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
  }


  /* the masthead withdraws while the reader goes down, and returns when they turn back */
  var lastY = window.scrollY, turn = lastY;
  window.addEventListener("scroll", function () {
    var y = Math.max(0, window.scrollY);
    if ((y > lastY) !== (lastY > turn)) turn = lastY;
    if (y < 120) document.body.classList.remove("away");
    else if (y - turn > 24) { document.body.classList.add("away"); document.querySelectorAll('.drop-btn[aria-expanded="true"]').forEach(function (b) { b.click(); }); }
    else if (turn - y > 24) document.body.classList.remove("away");
    lastY = y;
  }, { passive: true });

  /* Research dropdown */
  document.querySelectorAll(".drop-btn").forEach(function (b) {
    var menu = document.getElementById(b.getAttribute("aria-controls"));
    if (!menu) return;
    var set = function (open) { menu.hidden = !open; b.setAttribute("aria-expanded", open ? "true" : "false"); };
    b.addEventListener("click", function (e) { e.stopPropagation(); set(menu.hidden); });
    document.addEventListener("click", function (e) { if (!menu.contains(e.target)) set(false); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") set(false); });
  });

  /* recordings: each plays from the start when it enters the viewport and pauses when it leaves */
  var clips = document.querySelectorAll("video[data-play-in-view]");
  if (clips.length && !reduced && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        var v = e.target;
        if (e.isIntersecting) {
          if (v.paused) { try { v.currentTime = 0; } catch (err) {} var p = v.play(); if (p && p.catch) p.catch(function () {}); }
        } else if (!v.paused) {
          v.pause();
        }
      });
    }, { threshold: 0.35 });
    clips.forEach(function (c) { c.addEventListener("playing", function () { c.classList.add("rolling"); }); io.observe(c); });
  }

  /* PSYCHE-0: UTC clock */
  var now = document.getElementById("utc-now");
  if (now) {
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var tickClock = function () {
      var d = new Date();
      now.textContent = d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) +
        " " + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()) + " UTC";
    };
    tickClock();
    setInterval(tickClock, 1000);
  }

  /* PSYCHE-0: the terminal types itself out when it is reached */
  var term = document.getElementById("term-text");
  if (term && !reduced && "IntersectionObserver" in window) {
    var full = term.textContent;
    var tail = document.getElementById("term-end");
    term.textContent = "";
    if (tail) tail.style.visibility = "hidden";
    var started = false;
    var tio = new IntersectionObserver(function (entries) {
      if (started || !entries[0].isIntersecting) return;
      started = true;
      var i = 0;
      var step = function () {
        i = Math.min(full.length, i + 9);
        term.textContent = full.slice(0, i);
        if (i < full.length) requestAnimationFrame(step);
        else if (tail) tail.style.visibility = "visible";
      };
      requestAnimationFrame(step);
    }, { threshold: 0.12 });
    tio.observe(term);
  }

  /* Overview: the sky, drawn once and then still. Most stars are at the edge of sight and
     a few are not; each has the colour of its own heat; they thicken along one faint band. */
  var sky = document.getElementById("field");
  if (sky && sky.getContext) {
    var paint = function () {
      var w = sky.clientWidth, h = sky.clientHeight, k = Math.min(window.devicePixelRatio || 1, 3), x = sky.getContext("2d"), seed = 20261217;
      var rnd = function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
      var gauss = function () { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd()); };
      sky.width = Math.round(w * k); sky.height = Math.round(h * k); x.setTransform(k, 0, 0, k, 0, 0); x.globalCompositeOperation = "lighter";
      var R = Math.hypot(w, h), n = Math.round(w * h / 150), ca = Math.cos(-0.62), sa = Math.sin(-0.62), cx = w * 0.66, cy = h * 0.40;
      var HUE = [[255, 244, 226], [255, 250, 242], [214, 226, 255], [255, 222, 178], [236, 240, 255]], i, u, v, px, py, m, c, a, r, g;
      for (i = 0; i < n; i++) {
        if (rnd() < 0.62) { u = (rnd() - 0.5) * 1.5 * R; v = gauss() * R * (0.052 + 0.030 * Math.sin(u / R * 7 + 1)); px = cx + u * ca - v * sa; py = cy + u * sa + v * ca; }
        else { px = rnd() * w; py = rnd() * h; }
        if (px < -4 || py < -4 || px > w + 4 || py > h + 4) { rnd(); rnd(); continue; }
        m = Math.pow(1 - rnd(), -0.46) - 1;   /* brightness falls as it does in a real sky: ten faint ones to every brighter one */
        c = HUE[rnd() * HUE.length | 0]; a = Math.min(0.94, 0.075 + 0.105 * m); r = Math.min(1.0, 0.30 + 0.055 * m);
        if (py > h * 0.26 && px < w * 0.62) { a *= 0.5; m *= 0.5; }   /* quieter where the words are */
        x.fillStyle = "rgba(" + c + "," + a.toFixed(3) + ")"; x.beginPath(); x.arc(px, py, r, 0, 6.2831853); x.fill();
        if (m > 11) { g = x.createRadialGradient(px, py, 0, px, py, 7 + 0.35 * Math.min(22, m)); g.addColorStop(0, "rgba(" + c + ",.16)"); g.addColorStop(0.25, "rgba(" + c + ",.035)"); g.addColorStop(1, "rgba(" + c + ",0)"); x.fillStyle = g; x.beginPath(); x.arc(px, py, 7 + 0.35 * Math.min(22, m), 0, 6.2831853); x.fill(); }
      }
      sky.classList.add("on");
    };
    paint(); var was = [sky.clientWidth, sky.clientHeight];
    window.addEventListener("resize", function () { if (Math.abs(sky.clientWidth - was[0]) > 2 || Math.abs(sky.clientHeight - was[1]) > 120) { was = [sky.clientWidth, sky.clientHeight]; paint(); } });
  }

  /* PSYCHE-0 map */
  var map = document.getElementById("map");
  if (!map) return;
  var divFill = document.getElementById("div-fill");
  var conFill = document.getElementById("con-fill");
  var divVal = document.getElementById("div-val");
  var conVal = document.getElementById("con-val");
  var ctx = map.getContext("2d");
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  var W, H, N = 86, nodes = [], you = { x: 0.62, y: 0.58 };
  var div = 0.58, con = 0.31;

  function size() {
    W = map.clientWidth; H = map.clientHeight || 440;
    map.width = W * dpr; map.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  size();
  window.addEventListener("resize", size);

  for (var i = 0; i < N; i++) {
    var cluster = i < 34 ? 0 : i < 62 ? 1 : 2;
    var cx = cluster === 0 ? 0.34 : cluster === 1 ? 0.68 : Math.random();
    var cy = cluster === 0 ? 0.46 : cluster === 1 ? 0.52 : Math.random();
    var spread = cluster === 2 ? 0.28 : 0.11;
    nodes.push({ x: cx + (Math.random() - 0.5) * spread, y: cy + (Math.random() - 0.5) * spread,
                 vx: (Math.random() - 0.5) * 0.00035, vy: (Math.random() - 0.5) * 0.00035,
                 r: Math.random() * 1.8 + 0.8, pulse: Math.random() * Math.PI * 2 });
  }

  function setMeters() {
    if (divFill) divFill.style.width = Math.round(div * 100) + "%";
    if (conFill) conFill.style.width = Math.round(con * 100) + "%";
    if (divVal) divVal.textContent = div.toFixed(2);
    if (conVal) conVal.textContent = con.toFixed(2);
  }
  setMeters();
  if (!reduced) setInterval(function () {
    div = Math.min(0.74, Math.max(0.46, div + (Math.random() - 0.5) * 0.04));
    con = Math.min(0.42, Math.max(0.22, con + (Math.random() - 0.5) * 0.03));
    setMeters();
  }, 3200);

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(240,240,250,0.05)"; ctx.lineWidth = 1;
    for (var x = 40; x < W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (var y = 40; y < H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      if (!reduced) {
        n.x += n.vx; n.y += n.vy;
        if (n.x < 0.04 || n.x > 0.96) n.vx *= -1;
        if (n.y < 0.08 || n.y > 0.92) n.vy *= -1;
        n.pulse += 0.03;
      }
      ctx.fillStyle = "rgba(215,236,255," + (0.35 + Math.sin(n.pulse) * 0.2) + ")";
      ctx.beginPath(); ctx.arc(n.x * W, n.y * H, n.r, 0, Math.PI * 2); ctx.fill();
    }
    var ux = you.x * W, uy = you.y * H;
    ctx.strokeStyle = "rgba(240,240,250,0.85)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ux, uy, 8, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(ux, uy, 2.2, 0, Math.PI * 2); ctx.fillStyle = "#f0f0fa"; ctx.fill();
    ctx.font = "11px 'IBM Plex Mono', monospace"; ctx.fillStyle = "rgba(240,240,250,0.55)";
    ctx.fillText("YOU ARE HERE", ux + 14, uy + 4);
    if (!reduced) requestAnimationFrame(draw);
  }
  draw();
})();
