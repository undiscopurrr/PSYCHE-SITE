/* One matter, one light. The large figures on the Overview, Missions and Intelligence
   pages are the same grains of light as the Collective Map: there they are people, here
   they are the ring seen from close by, the Earth, and two letters.
   Drawn on the reader's machine; nothing is sent. */
(function () {
  var all = [].slice.call(document.querySelectorAll("canvas.matter"));
  if (!all.length) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = Math.min(window.innerWidth, window.innerHeight) < 620;
  var px = 0, py = 0, tx = 0, ty = 0;
  window.addEventListener("pointermove", function (e) { if (e.pointerType === "touch") return; tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; }, { passive: true });
  /* past the opening scene the masthead closes over the text that passes under it */
  var past = function () { document.body.classList.toggle("past", window.scrollY > window.innerHeight * 0.35); };
  past(); window.addEventListener("scroll", past, { passive: true });

  var HEAD = "#version 300 es\nprecision highp float;\n", QUAD = "out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }";
  var DOT = "in vec3 col; out vec4 o; void main(){ vec2 d=gl_PointCoord-.5; o=vec4(col*smoothstep(.5,.08,length(d)),1.); }";
  var COMMON = "uniform float t,dpr,gain,rise,scrollp; uniform vec2 scale,centre,tilt; uniform vec3 view; out vec3 col; const float TAU=6.2831853;" +
    "float ease(float x){ x=clamp(x,0.,1.); return x*x*(3.-2.*x); }";

  var SCENE = {
    /* the dark body of the Map, so near that only its edge is in sight: what falls toward it is bent along the edge */
    ring: {
      n: small ? 80000 : 220000,
      vs: "layout(location=0) in vec4 a; layout(location=1) in vec4 b;" + COMMON +
        "uniform float shadow;" +
        "void main(){ float v=.010+.016*a.y, ph=fract(b.x+t*v), near=1.-ph, out_=pow(near,2.1);" +
        " float r=shadow*(1.004+.0045*abs(a.z)*(1.+6.*near)+(.04+.80*pow(b.y,1.6))*out_);" +
        " float th=view.y+a.x-1.15*log(1.+7.*ph)*(.75+.35*a.y)+.10*a.w*near+tilt.x*.06;" +
        " float k=ease(rise*1.5-b.z*.5); r+=(1.-k)*.22*b.y;" +
        " vec2 p=vec2(cos(th),sin(th))*r;" +
        " float side=pow(.5+.5*cos(th-view.x),8.), d=(r/shadow-1.);" +
        " float life=smoothstep(0.,.16,ph)*smoothstep(1.,.93,ph);" +
        " vec3 c=mix(vec3(1.,.90,.76),vec3(.95,.62,.32),smoothstep(.006,.11,d)); c=mix(c,vec3(.48,.15,.09),smoothstep(.10,.46,d));" +
        " float l=(.045+1.2*side)*(1./(1.+d*d*260.)*1.15+.16*exp(-d*3.4))*life*(.25+1.4*b.w*b.w);" +
        " col=c*l*gain*k; gl_Position=vec4(p*scale+centre+tilt*vec2(-.010,.014),0.,1.); gl_PointSize=dpr*(1.0+1.1*b.w*b.w+.8*exp(-d*40.)); }",
      make: function (n) { var A = new Float32Array(n * 4), arm = [0.0, 1.15, 2.5, 3.6, 4.9], w = [.34, .62, .80, .92, 1], i, u, j; for (i = 0; i < n; i++) { u = rnd(); for (j = 0; u > w[j]; j++); A[i * 4] = rnd() < 0.30 ? rnd() * 6.2831853 : arm[j] + gauss() * 0.26; A[i * 4 + 1] = rnd(); A[i * 4 + 2] = gauss(); A[i * 4 + 3] = gauss(); } return [A, dice(n)]; },
      place: function (W, H) { var tall = H > W * 0.9, R = tall ? W * 1.28 : Math.max(H * 1.02, W * 0.60); return tall ? { unit: R / 0.43, x: 2 * (W * 0.20) / W - 1, y: 1 - 2 * (Math.min(128, H * 0.155) + R) / H } : { unit: R / 0.43, x: 2 * (W * 0.912 - R) / W - 1, y: 0.02 }; }, view: [0.50, 1.3, 0], viewTall: [1.12, 1.9, 0], shadow: 0.43, gain: 0.46, tone: [1, 0.88, 0.74]
    },
    /* the Earth by its land alone, the light behind it */
    earth: {
      n: small ? 60000 : 170000,
      vs: "layout(location=0) in vec4 a; layout(location=1) in vec4 b;" + COMMON +
        "void main(){ float k=ease(rise*1.5-b.x*.5), an=-t*.020+view.z+tilt.x*.35, ca=cos(an), sa=sin(an); vec3 q=a.xyz*(1.+(1.-k)*(.25+.9*b.z)); q=vec3(q.x*ca+q.z*sa,q.y,q.z*ca-q.x*sa);" +
        " float el=view.x+tilt.y*.2, ce=cos(el), se=sin(el); vec3 v=vec3(q.x,q.y*ce-q.z*se,q.z*ce+q.y*se); float ro=view.y; v.xy=mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*v.xy;" +
        " vec3 L=normalize(vec3(.62,.70,-.34)); float d=dot(v,L), rim=pow(clamp(1.-abs(v.z),0.,1.),2.6), front=smoothstep(-.02,.10,v.z);" +
        " float day=smoothstep(-.12,.85,d), tw=.72+.28*sin(t*(.6+1.4*b.z)+b.y*60.), one=step(.985,b.w);" +
        " vec3 c=mix(vec3(.36,.30,.86),vec3(.86,.80,1.),day); c=mix(c,vec3(1.,.97,.95),pow(day,3.)*.75);" +
        " float l=(.115+1.5*day*day+2.1*rim*smoothstep(-.45,.55,d))*(.35+1.2*b.y*b.y)*tw+one*(.9+1.6*(.5+.5*sin(t*(.35+.5*b.x)+b.y*40.)))*(.35+.65*day);" +
        " l*=mix(.0,1.,front)*k; l*=a.w>.5?1.:.22; if(one>.5) c=mix(c,b.z<.5?vec3(1.,.62,.86):vec3(1.),.75);" +
        " col=c*l*gain; gl_Position=l>0.?vec4(v.xy/(1.-.10*v.z)*scale+centre,0.,1.):vec4(9.); gl_PointSize=dpr*(1.05+.9*b.z+one*1.3); }",
      data: "land", place: function (W, H) { var tall = H > W; return tall ? { unit: W * 0.98, x: 0.42, y: 1 - 2 * (104 + W * 0.98) / H } : { unit: Math.max(H * 0.66, W * 0.40), x: 0.30, y: 0.82 - 2 * Math.max(H * 0.66, W * 0.40) / H }; }, view: [0.42, -0.20, 1.2], shadow: 0, gain: 0.62, tone: [0.80, 0.72, 1]
    },
    /* a letter, as heavy as the grains it is made of; the light passes over it slowly */
    glyph: {
      n: small ? 60000 : 180000,
      vs: "layout(location=0) in vec4 a; layout(location=1) in vec4 b;" + COMMON + "uniform vec3 hueA,hueB; uniform float flow;" +
        "void main(){ float k=ease(rise*1.5-b.x*.5); vec3 p=vec3(a.xy,(b.z-.5)*.10); float edge=a.w;" +
        " float yaw=tilt.x*.22+.05*sin(t*.11), pit=tilt.y*.14; p.xy+=(1.-k)*vec2(b.y-.5,b.z-.2)*1.3;" +
        " float sink=flow*smoothstep(.25,-.62,a.y); p.x+=sink*.085*sin(a.y*7.-t*.42+b.x*1.2)*(.3+b.y); p.y-=sink*.05*fract(b.w+t*.035*(.4+b.y));" +
        " p=vec3(p.x*cos(yaw)+p.z*sin(yaw),p.y,p.z*cos(yaw)-p.x*sin(yaw)); p=vec3(p.x,p.y*cos(pit)-p.z*sin(pit),p.z*cos(pit)+p.y*sin(pit));" +
        " float la=.95+.5*sin(t*.10), band=dot(a.xy,vec2(cos(la),sin(la)))-.62*sin(t*.13+.6); float sweep=exp(-band*band/.11);" +
        " float l=(.050+.050*edge*edge+sweep*(.34+.62*pow(edge,6.)))*(.25+1.5*b.y*b.y)*(.8+.2*sin(t*(.5+b.z)+b.w*50.));" +
        " l*=mix(1.,.72+.28*b.w,sink); col=mix(hueA,hueB,clamp(sweep*1.1+edge*.2,0.,1.))*l*gain*k;" +
        " gl_Position=vec4(p.xy/(1.-.2*p.z)*scale+centre,0.,1.); gl_PointSize=dpr*(1.05+.8*b.z); }",
      data: "letter", place: function (W, H) { var tall = H > W; return tall ? { unit: W * 0.62, x: 0.30, y: 0.36 } : { unit: Math.min(H * 0.62, W * 0.36), x: 0.50, y: -0.02 }; }, view: [0, 0, 0], shadow: 0, gain: 1.0, glow: 0.42, tone: [0.9, 0.94, 1]
    }
  };
  var seed = 20261216;
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function gauss() { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd()); }
  function dice(n) { var B = new Float32Array(n * 4); for (var i = 0; i < n * 4; i++) B[i] = rnd(); return B; }

  function land(cv, n, go) {
    var im = new Image(); im.onload = function () {
      var c = document.createElement("canvas"), w = c.width = im.naturalWidth, h = c.height = im.naturalHeight, x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(im, 0, 0); var d = x.getImageData(0, 0, w, h).data;
      var A = new Float32Array(n * 4), k = 0, guard = n * 20, y, r, a, on;
      while (k < n && guard--) {
        y = rnd() * 2 - 1; a = rnd() * 6.2831853; on = d[((Math.acos(y) / Math.PI * h | 0) * w + (a / 6.2831853 * w | 0)) * 4] > 127; if (!on && rnd() > 0.012) continue;
        r = Math.sqrt(1 - y * y); A[k * 4] = r * Math.cos(a); A[k * 4 + 1] = y; A[k * 4 + 2] = -r * Math.sin(a); A[k * 4 + 3] = on ? 1 : 0; k++;
      }
      go([A, dice(n)]);
    }; im.src = cv.getAttribute("data-land");
  }
  function letter(cv, n, go) {   /* the letter in the page's own Bodoni; how near each grain stands to its edge is kept with it */
    var ch = cv.getAttribute("data-letter"), done = false, run = function () {
      if (done) return; done = true;
      var S = 720, c = document.createElement("canvas"); c.width = c.height = S; var x = c.getContext("2d", { willReadFrequently: true }); x.font = "italic 500 " + S * 0.86 + "px 'Bodoni Moda','Didot','Bodoni MT',serif"; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillStyle = "#fff";
      var m = x.measureText(ch), top = m.actualBoundingBoxAscent, bot = m.actualBoundingBoxDescent, mid = (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2; x.fillText(ch, S / 2 - mid, S / 2 + (top - bot) / 2); x.lineWidth = 2.5; x.lineJoin = 'round'; x.strokeStyle = '#fff'; x.strokeText(ch, S / 2 - mid, S / 2 + (top - bot) / 2);
      var d = x.getImageData(0, 0, S, S).data, D = new Float32Array(S * S), i, j, k;
      for (i = 0; i < S * S; i++) D[i] = d[i * 4 + 3] > 127 ? 1e3 : 0;
      for (j = 1; j < S - 1; j++) for (i = 1; i < S - 1; i++) { k = j * S + i; if (D[k]) D[k] = Math.min(D[k], D[k - 1] + 1, D[k - S] + 1, D[k - S - 1] + 1.41, D[k - S + 1] + 1.41); }
      for (j = S - 2; j > 0; j--) for (i = S - 2; i > 0; i--) { k = j * S + i; if (D[k]) D[k] = Math.min(D[k], D[k + 1] + 1, D[k + S] + 1, D[k + S + 1] + 1.41, D[k + S - 1] + 1.41); }
      var A = new Float32Array(n * 4), q = 0, guard = n * 40, u, v, e;
      while (q < n && guard--) { u = rnd(); v = rnd(); e = D[(v * S | 0) * S + (u * S | 0)]; if (!e) continue; e = Math.exp(-(e - 1) / 9); if (rnd() > 0.42 + 0.58 * e) continue; A[q * 4] = u * 2 - 1; A[q * 4 + 1] = 1 - v * 2; A[q * 4 + 3] = e; q++; }
      go([A, dice(n)]);
    };
    if (document.fonts && document.fonts.load) { document.fonts.load("italic 500 300px 'Bodoni Moda'", ch).then(run, run); setTimeout(run, 4000); } else run();
  }

  function Matter(cv) {
    var S = SCENE[cv.getAttribute("data-scene")], gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;
    var hdr = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float"); gl.getExtension("OES_texture_float_linear");
    function prog(vs, fs) {
      var p = gl.createProgram(); [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, HEAD + x[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); });
      gl.linkProgram(p); var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p: p, u: u };
    }
    var dots = prog(S.vs, DOT), blur = prog(QUAD, "in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 px; void main(){ vec3 c=texture(tex,uv).rgb*.2270; c+=(texture(tex,uv+px*1.3846).rgb+texture(tex,uv-px*1.3846).rgb)*.3162; c+=(texture(tex,uv+px*3.2308).rgb+texture(tex,uv-px*3.2308).rgb)*.0703; o=vec4(c,1.); }"),
      fin = prog(QUAD, "in vec2 uv; out vec4 o; uniform sampler2D s0,s1,s2,s3; uniform vec2 res,scale,centre; uniform vec3 tone; uniform float t,level,shadow,lean,glow; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }" +
        "void main(){ vec3 g=texture(s1,uv).rgb*.50+texture(s2,uv).rgb*.38+texture(s3,uv).rgb*.34; vec3 c=texture(s0,uv).rgb+g*glow;" +
        " if(shadow>0.){ vec2 p=((uv*2.-1.)-centre)/scale; float r=length(p), aa=1.4/(scale.y*res.y*.5), a=atan(p.y,p.x); float side=pow(.5+.5*cos(a-lean),8.); c+=tone*exp(-pow((r-shadow*1.012)/(.0011+aa*.8),2.))*(.04+1.0*side)*.62; }" +
        " c*=level; c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./1.12)); c+=(h(uv*res+fract(t)*61.)-.5)*.012; o=vec4(c,1.); }");
    var vao, empty = gl.createVertexArray(), W, H, dpr, T = [], q = 1, pl, on = false, ready = false, t0 = 0, last = 0, clock = 0, slow = 0, seen = 0, lost = false;
    function target(w, h) { var x = gl.createTexture(), f = gl.createFramebuffer(); gl.bindTexture(gl.TEXTURE_2D, x); if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (z) { gl.texParameteri(gl.TEXTURE_2D, z[0], z[1]); }); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); return { x: x, f: f, w: w, h: h }; }
    function size() {
      var w = cv.clientWidth, h = cv.clientHeight; if (w === W && h === H) return; W = w; H = h; dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, small ? 2 : 1.75) * q); cv.width = Math.max(2, Math.round(W * dpr)); cv.height = Math.max(2, Math.round(H * dpr));
      T.forEach(function (x) { gl.deleteTexture(x.x); gl.deleteFramebuffer(x.f); }); T = [target(cv.width, cv.height)]; [4, 10, 26].forEach(function (k) { for (var j = 0; j < 2; j++) T.push(target(Math.max(2, cv.width / k | 0), Math.max(2, cv.height / k | 0))); }); pl = S.place(W, H);
    }
    function bind(p, g) { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, g ? g.f : null); gl.viewport(0, 0, g ? g.w : cv.width, g ? g.h : cv.height); }
    function tex(k, x, u) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u, k); }
    var hue = (cv.getAttribute("data-hue") || ".62,.68,.76/.94,.97,1").split("/").map(function (x) { return x.split(",").map(Number); });
    function mip(x, yes) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x.x); if (yes) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, yes ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); }   /* averaged on the way down, so that no light leaves a grid behind it */
    function draw(t, rise) {
      size(); var r = cv.getBoundingClientRect(), gone = Math.max(0, Math.min(1, -r.top / Math.max(1, r.height))), sc = [2 * pl.unit / W, 2 * pl.unit / H], ce = [pl.x, pl.y + gone * 0.35], k, src, u = dots.u;
      bind(dots, T[0]); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.uniform1f(u.t, t); gl.uniform1f(u.dpr, dpr); gl.uniform1f(u.gain, S.gain * (hdr ? 1 : 0.7) * (small ? 1.5 : 1)); gl.uniform1f(u.rise, rise); gl.uniform2f(u.scale, sc[0], sc[1]); gl.uniform2f(u.centre, ce[0], ce[1]); gl.uniform2f(u.tilt, px, py); if (u.view) gl.uniform3fv(u.view, H > W * 0.9 && S.viewTall || S.view); if (u.shadow) gl.uniform1f(u.shadow, S.shadow);
      if (u.hueA) { gl.uniform3fv(u.hueA, hue[0]); gl.uniform3fv(u.hueB, hue[1]); gl.uniform1f(u.flow, +(cv.getAttribute("data-flow") || 0)); }
      gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, S.n); gl.disable(gl.BLEND); gl.bindVertexArray(empty); src = T[0]; mip(src, true);
      for (k = 1; k < 7; k += 2) { bind(blur, T[k]); tex(0, src.x, blur.u.tex); gl.uniform2f(blur.u.px, 1 / T[k].w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); bind(blur, T[k + 1]); tex(0, T[k].x, blur.u.tex); gl.uniform2f(blur.u.px, 0, 1 / T[k].h); gl.drawArrays(gl.TRIANGLES, 0, 3); src = T[k + 1]; if (k < 5) mip(src, true); }
      mip(T[0], false); mip(T[2], false); mip(T[4], false);
      bind(fin, null); tex(0, T[0].x, fin.u.s0); tex(1, T[2].x, fin.u.s1); tex(2, T[4].x, fin.u.s2); tex(3, T[6].x, fin.u.s3); gl.uniform2f(fin.u.res, cv.width, cv.height); gl.uniform2f(fin.u.scale, sc[0], sc[1]); gl.uniform2f(fin.u.centre, ce[0], ce[1]); gl.uniform3fv(fin.u.tone, S.tone); gl.uniform1f(fin.u.t, t); gl.uniform1f(fin.u.level, (1 - 0.75 * gone) * Math.min(1, rise * 1.6)); gl.uniform1f(fin.u.shadow, S.shadow); gl.uniform1f(fin.u.lean, (H > W * 0.9 && S.viewTall || S.view)[0]); gl.uniform1f(fin.u.glow, S.glow || 1); gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    function frame(ms) {
      if (!on || lost) return;
      if (last) { var dt = Math.min(0.1, (ms - last) / 1000); clock += Math.min(0.05, dt); seen++; px += (tx - px) * (1 - Math.exp(-dt * 1.8)); py += (ty - py) * (1 - Math.exp(-dt * 1.8)); if (seen > 20 && q > 0.55) { slow = dt > 0.025 ? slow + 1 : Math.max(0, slow - 1); if (slow > 24) { q *= 0.8; slow = 0; seen = 0; W = 0; } } }
      last = ms; draw(clock, Math.min(1, clock / 3.4)); requestAnimationFrame(frame);
    }
    function start(D) {
      vao = gl.createVertexArray(); gl.bindVertexArray(vao); D.forEach(function (a, i) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); }); gl.bindVertexArray(null);
      ready = true; cv.classList.add("on");
      if (reduced) { var still = function () { W = 0; draw(9, 1); }; still(); window.addEventListener("resize", still); return; }
      if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { var was = on; on = e[0].isIntersecting; if (on && !was) { last = 0; requestAnimationFrame(frame); } }).observe(cv); else { on = true; requestAnimationFrame(frame); }
    }
    cv.addEventListener("webglcontextlost", function () { lost = true; cv.classList.remove("on"); });
    if (S.data === "land") land(cv, S.n, start); else if (S.data === "letter") letter(cv, S.n, start); else start(S.make(S.n));
  }
  all.forEach(function (c) { Matter(c); });
})();
