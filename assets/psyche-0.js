/* PSYCHE-0 · the Collective Map
   Every signal is one point in orbit round a dark body. The light behind the body
   is bent over and under it by the thin-lens equation of a point mass:
   theta = (beta +- sqrt(beta^2 + 4 E^2)) / 2.
   The field breathes between convergence (one ring) and divergence (a wide disc).
   Diversity and Convergence are measured on the field as drawn, on a sample of its
   own signals: Diversity is the normalised entropy of their spread over 24 x 10
   cells of angle and radius; Convergence is the share lying within 6 % of the
   median radius. Drawn and measured on the reader's machine; nothing is sent.
   Past the ring, inside the dark body, every grain is one person, and the two
   readings are taken on them: Diversity is the normalised entropy of their spread
   over 24 x 14 cells of the view; Convergence is the share living in cells that hold
   more than three times the average. */
(function () {
  var cv = document.getElementById("collective");
  if (!cv) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = Math.min(window.innerWidth, window.innerHeight) < 620;
  var N = small ? 52000 : 130000, SAMPLE = 2400;
  var here = document.getElementById("here");
  var el = function (id) { return document.getElementById(id); };
  var SHADOW = 0.43, ELEV = 0.165, PERIOD = 52, ZOOM = 0.33, LINE = 0.76;

  /* seeded, so the sky is the same sky for everyone */
  var seed = 20261011;
  function rnd() { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  function gauss() { return Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd()); }

  var A = new Float32Array(N * 4), B = new Float32Array(N * 2);
  for (var i = 0; i < N; i++) {
    A[i * 4] = rnd() * 6.2831853; A[i * 4 + 1] = rnd();
    A[i * 4 + 2] = gauss(); A[i * 4 + 3] = gauss();
    B[i * 2] = rnd(); B[i * 2 + 1] = rnd();
  }

  /* the one motion law, used by the shader and by the measurement */
  function breath(t) { var s = 0.5 - 0.5 * Math.cos(6.2831853 * t / PERIOD); return s * s * (3 - 2 * s); }
  function orbit(k, t) {
    var a = A[k * 4], u = A[k * 4 + 1], g = A[k * 4 + 2], lag = B[k * 2];
    var s = breath(t - lag * 5);
    var wide = 0.74 + 2.35 * Math.pow(u, 1.55);
    var r = (0.98 + 0.022 * g) * (1 - s) + wide * s;
    var th = a + t * 0.105 * Math.pow(0.8 + 1.5 * u, -1.5);
    th += 0.30 * s * Math.sin(2 * th - 5 * Math.log(r));
    return [r, th];
  }

  function measure(t) {
    var cells = new Float32Array(240), rs = [], k, o;
    for (k = 0; k < SAMPLE; k++) {
      o = orbit(k, t); rs.push(o[0]);
      var ai = Math.floor((((o[1] / 6.2831853) % 1) + 1) % 1 * 24);
      var ri = Math.min(9, Math.max(0, Math.floor((o[0] - 0.7) / 0.24)));
      cells[ri * 24 + ai]++;
    }
    var h = 0;
    for (k = 0; k < 240; k++) if (cells[k]) { var p = cells[k] / SAMPLE; h -= p * Math.log(p); }
    rs.sort(function (x, y) { return x - y; });
    var m = rs[SAMPLE >> 1], c = 0;
    for (k = 0; k < SAMPLE; k++) if (Math.abs(rs[k] - m) < 0.06 * m) c++;
    read(h / Math.log(240), c / SAMPLE);
  }
  function read(d, q) {
    el("div-val").textContent = d.toFixed(2); el("con-val").textContent = q.toFixed(2);
    el("div-fill").style.width = (d * 100).toFixed(1) + "%"; el("con-fill").style.width = (q * 100).toFixed(1) + "%";
  }

  var gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  var lost = false;
  if (!gl) { flat(); return; }
  cv.addEventListener("webglcontextlost", function () {
    if (lost) return; lost = true; on = false;
    var c = cv.cloneNode(false); cv.parentNode.replaceChild(c, cv); cv = c; flat();
    if (descent) { descent.classList.remove("falls"); descent.style.removeProperty("--hud"); descent.style.removeProperty("--fall"); }
    [here, el("fell")].forEach(function (x) { if (x) x.style.opacity = 0; });
  });
  if (!reduced && document.getElementById("descent")) document.getElementById("descent").classList.add("falls");
  var hdr = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float");
  gl.getExtension("OES_texture_float_linear");

  function prog(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (x) {
      var s = gl.createShader(x[0]); gl.shaderSource(s, "#version 300 es\nprecision highp float;\n" + x[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.linkProgram(p);
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }

  var points = prog(
    "layout(location=0) in vec4 a; layout(location=1) in vec2 b;" +
    "uniform float t, elev, yaw, roll, zoom, dpr, image, gain; uniform vec2 scale, centre; out vec3 col;" +
    "const float TAU=6.2831853;" +
    "float breath(float x){float s=.5-.5*cos(TAU*x/" + PERIOD + ".);return s*s*(3.-2.*s);}" +
    "void main(){" +
    " float s=breath(t-b.x*5.), u=a.y;" +
    " float r=mix(.98+.022*a.z, .74+2.35*pow(u,1.55), s);" +
    " float th=a.x+t*.105*pow(.8+1.5*u,-1.5); th+=.30*s*sin(2.*th-5.*log(r));" +
    " float w=th+yaw;" +
    " vec3 q=vec3(r*cos(w), a.w*.011*r*(1.+1.6*s), r*sin(w));" +
    " float ce=cos(elev), se=sin(elev);" +
    " vec3 v=vec3(q.x, q.y*ce+q.z*se, q.z*ce-q.y*se);" +
    " float be=max(length(v.xy),1e-4), E=.315*max(v.z,0.)/(1.+.10*max(v.z,0.));" +
    " float root=sqrt(be*be+4.*E), mag=1.;" +
    " vec2 p;" +
    " if(image<.5){ p=v.xy*((be+root)*.5/be); mag=1.; }" +
    " else { p=-v.xy*((root-be)*.5/be); mag=v.z>0.?.42:0.; }" +
    " float rad=length(p);" +
    " if(v.z>0. && rad<" + SHADOW.toFixed(3) + ") mag=0.;" +
    " float beam=pow(1./(1.+.42*pow(r,-.5)*cos(w)*ce),2.6);" +
    " float heat=1./(r*r*.9+.12);" +
    " vec3 c=mix(vec3(.50,.14,.10),vec3(.93,.62,.33),smoothstep(2.6,1.35,r));" +
    " c=mix(c,vec3(1.,.93,.83),smoothstep(1.35,.82,r));" +
    " float rare=step(.9965,b.y); float tw=.6+.4*sin(t*1.3+a.x*40.);" +
    " vec3 rc=b.x<.34?vec3(.45,.62,1.):b.x<.67?vec3(1.,.16,.30):vec3(.72,.46,1.);" +
    " c=mix(c,rc*3.2*tw,rare);" +
    " col=c*beam*mix(heat,.9,rare)*mag*gain*(.45+b.y);" +
    " float cr=cos(roll), sr=sin(roll); p=vec2(p.x*cr-p.y*sr,p.x*sr+p.y*cr);" +
    " vec2 ndc=p*scale+centre; gl_Position=vec4(ndc,0.,1.);" +
    " gl_PointSize=dpr*mix(1.15+.7*b.x, 2.6, rare)*min(sqrt(zoom),2.2);" +
    " if(mag<=0.) gl_Position=vec4(9.,9.,9.,1.); }",
    "in vec3 col; out vec4 o; void main(){ vec2 d=gl_PointCoord-.5; float f=smoothstep(.5,.08,length(d)); o=vec4(col*f,1.); }");

  var quadVS = "out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }";
  var blur = prog(quadVS,
    "in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 px;" +
    "void main(){ vec3 c=texture(tex,uv).rgb*.2270; " +
    " c+=(texture(tex,uv+px*1.3846).rgb+texture(tex,uv-px*1.3846).rgb)*.3162;" +
    " c+=(texture(tex,uv+px*3.2308).rgb+texture(tex,uv-px*3.2308).rgb)*.0703; o=vec4(c,1.); }");
  var final = prog(quadVS,
    "in vec2 uv; out vec4 o; uniform sampler2D s0,s1,s2,s3; uniform vec2 scale,centre,res; uniform float t,calm,rise,roll,dream;" +
    "float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }" +
    "void main(){" +
    " vec2 p=((uv*2.-1.)-centre)/scale; float r=length(p);" +
    " vec2 u2=uv, off=(uv-.5)*dot(uv-.5,uv-.5)*.0065*dream;" +
    " vec3 c=vec3(texture(s0,u2+off).r,texture(s0,u2).g,texture(s0,u2-off).b) + texture(s1,u2).rgb*.55 + texture(s2,u2).rgb*.42*mix(vec3(1.),vec3(1.06,.90,1.10),dream) + texture(s3,u2).rgb*.34*mix(vec3(1.),vec3(.86,.96,1.18),dream);" +
    " float S=" + SHADOW.toFixed(3) + ", aa=1.6/(scale.y*res.y*.5);" +
    " p=vec2(p.x*cos(roll)+p.y*sin(roll),p.y*cos(roll)-p.x*sin(roll));" +
    " float side=.60-.40*p.x/max(r,1e-4)+.12*p.y/max(r,1e-4);" +
    " float front=dot(texture(s1,uv).rgb+texture(s2,uv).rgb,vec3(.6));" +
    " float ring=exp(-pow((r-S*1.012)/(.0019+aa*.75),2.))*.95 + exp(-max(r-S,0.)*30.)*step(S,r)*.10 + exp(-abs(r-S)*7.)*.018;" +
    " c+=vec3(1.,.88,.74)*ring*pow(side,1.7)*(.5+.6*calm)/(1.+7.*front)*(1.-dream);" +
    " c*=rise; c=max(c,0.); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);" +
    " c=pow(clamp(c,0.,1.),vec3(1./1.12));" +
    " c+=(h(uv*res+fract(t)*61.)-.5)*.016;" +
    " c*=smoothstep(0.,.10,uv.y)*.35+.65;" +
    " o=vec4(c,1.); }");

  /* ---- the sky within: the Collective Map itself ----
     Every grain is one person. What everyone does carries everyone else: a slow flow
     that gathers people into threads and knots where it converges and leaves them
     single where it diverges. The flow is a sum of WN waves, the same in the shader and
     in the measurement. A signal is a light of its own colour and rhythm, and the people
     near it are lit by it. Now and then some unlike signals near one another and their
     rhythms begin to fall together; almost always they part. When they do overlap, they
     are gone at once, and their light crosses the whole map. */
  var WN = small ? 34 : 52, PEOPLE = small ? 90000 : 230000, NS = small ? 16 : 26, FAR = small ? 0 : 60000;
  var WV = [-1.048,-1.982,0.845,-0.437,-0.827,0.353,0.459,5.747,0.1128,1.97,-1.371,0.277,0.815,-0.568,0.115,0.4539,3.65,-0.0686,-1.811,0.579,1.864,-0.68,0.217,0.7,0.3981,0.895,0.0925,-2.359,0.972,0.983,-0.863,0.355,0.36,0.3841,4.849,-0.1115,-0.603,-2.375,-1.469,-0.211,-0.831,-0.514,0.362,5.909,0.1167,0.798,2.314,1.546,0.276,0.799,0.534,0.3556,6.176,0.0507,1.693,-2.438,0.931,0.544,-0.784,0.299,0.3228,3.389,-0.1304,-1.941,2.036,1.488,-0.61,0.64,0.468,0.313,3.971,-0.1318,-3.039,1.356,-0.114,-0.913,0.407,-0.034,0.2944,4.584,0.0512,2.596,2.199,-0.785,0.744,0.63,-0.225,0.2761,1.994,-0.0941,2.402,-2.317,-1.435,0.661,-0.638,-0.395,0.2617,2.44,-0.096,3.813,0.817,0.064,0.978,0.209,0.016,0.2378,5.181,0.0898,2.529,2.836,-1.312,0.629,0.705,-0.326,0.2283,5.199,-0.1506,0.313,4.166,0.091,0.075,0.997,0.022,0.2166,1.348,-0.1278,2.954,-3.094,0.411,0.687,-0.72,0.096,0.2086,4.353,-0.059,3.977,0.465,-1.594,0.923,0.108,-0.37,0.2078,3.766,0.1399,-4.16,2.116,-0.759,-0.88,0.448,-0.16,0.1834,3.208,-0.062,4.394,-2.523,0.18,0.867,-0.498,0.036,0.1669,1.165,-0.0931,-5.185,-0.955,0.745,-0.974,-0.179,0.14,0.1562,4.095,-0.1254,-1.958,-4.858,1.215,-0.364,-0.904,0.226,0.1542,0.874,0.1468,3.519,3.576,1.968,0.653,0.663,0.365,0.1537,4.299,0.1433,-4.714,2.496,-0.785,-0.874,0.463,-0.146,0.1536,1.883,-0.1156,-4.633,3.242,-0.397,-0.817,0.572,-0.07,0.1435,4.756,-0.098,5.534,-2.777,-0.682,0.888,-0.446,-0.109,0.1264,3.795,-0.0859,-3.778,4.761,-2.235,-0.583,0.735,-0.345,0.1199,6.026,-0.1255,6.796,0.923,0.232,0.99,0.134,0.034,0.1109,1.531,-0.0726,-1.272,-7.315,-1.051,-0.17,-0.975,-0.14,0.0984,2.11,-0.0707,3.055,-6.229,-2.942,0.405,-0.827,-0.39,0.0977,0.84,0.1086,-6.254,-3.489,2.35,-0.83,-0.463,0.312,0.0977,4.13,-0.0952,5.122,4.901,3.013,0.665,0.636,0.391,0.0949,0.771,0.1002,7.097,3.223,0.902,0.904,0.411,0.115,0.0925,2.929,-0.1069,6.977,-3.756,-0.192,0.88,-0.474,-0.024,0.0913,3.181,0.131,-7.934,-3.682,1.17,-0.899,-0.417,0.133,0.079,2.351,-0.099,7.2,0.503,-5.119,0.814,0.057,-0.579,0.0787,4.35,0.1392,0.437,9.092,-0.015,0.048,0.999,-0.002,0.0757,4.579,-0.0621,9.449,1.122,2.384,0.963,0.114,0.243,0.0685,5.108,0.152,3.239,-9.283,0.04,0.329,-0.944,0.004,0.0683,0.446,0.1333,6.444,-8.044,1.629,0.618,-0.771,0.156,0.063,2.496,0.0682,6.555,7.892,2.021,0.627,0.755,0.193,0.0628,5.985,0.0566,9.273,5.582,0.782,0.855,0.514,0.072,0.0597,4.846,-0.1586,-0.669,11.142,-0.197,-0.06,0.998,-0.018,0.0575,4.621,-0.1096,8.573,6.041,3.962,0.765,0.539,0.353,0.0572,2.367,0.0811,-2.697,-8.387,-7.286,-0.236,-0.734,-0.637,0.0557,5.515,-0.1446,-6.526,-9.389,0.331,-0.57,-0.821,0.029,0.0556,6.213,0.07,3.266,-10.405,3.791,0.283,-0.901,0.328,0.0549,3.297,0.1412,-6.06,10.023,2.501,-0.506,0.837,0.209,0.0523,0.794,0.0648,-5.022,11.405,-1.303,-0.401,0.91,-0.104,0.0492,4.154,0.0645,4.995,-10.701,-6.024,0.377,-0.807,-0.454,0.0456,3.126,-0.1577,-9.635,8.732,-4.145,-0.706,0.64,-0.304,0.0438,0.101,-0.0958,-5.813,1.929,-12.223,-0.425,0.141,-0.894,0.0437,0.673,0.1052,7.851,-10.843,3.598,0.566,-0.782,0.26,0.0429,5.725,-0.1509,-5.003,-13.436,3.244,-0.34,-0.914,0.221,0.0397,2.922,-0.1164];
  /* The light of an overlap. As the two bodies near one another the crowd leans toward them
     and a faint light runs in along the threads; where they pass through one another a light
     comes up, and it runs back out by the same threads. arr holds how long it takes to reach
     each place: short where people stand close, long where there is no one. */
  var BLOW = "uniform highp sampler2D arr; uniform vec4 dom, H1, H2; uniform vec2 DD;" +
    "float reach(vec2 p){ return textureLod(arr,(p-dom.xy)/dom.zw,0.).r; }" +
    "float spring(float a){ return 1.-exp(-a*2.2)*(1.+2.2*a); }" +
    "vec3 lean(vec3 x){ vec3 a=H1.xyz-x, b=H2.xyz-x; return H1.w*(a/(1.+dot(a,a)/.40)+b/(1.+dot(b,b)/.40)); }" +
    "vec3 strike(float w, float a, vec3 own, float m, float knot){ if(a<=0.) return vec3(0.); float far_=max(w-a,0.), hd=exp(-far_*far_/.17), bd=.16+.84*exp(-far_*far_/.50);" +
    " return min(1.,a/.07)*exp(-max(w-2.7,0.)/1.0)*( 2.9*hd*(1.+.3*knot)*exp(-a/.13)*vec3(1.,.93,.80) + bd*1.9*exp(-a/.42)*(vec3(1.,.78,.42)*.6+.5*own) + bd*1.35*exp(-a/1.8)*(mix(vec3(.50,.46,1.),vec3(1.,.80,.52),m)*.30+.85*own) ); }";
  var crowd = prog(
    "layout(location=0) in vec2 p0; layout(location=1) in vec4 r;" +
    "uniform vec4 K[" + WN + "], V[" + WN + "], S[" + NS + "], C[" + NS + "], R[" + NS + "], F, lay; uniform mat3 cam; uniform vec2 ext, view; uniform float t, gain, px1, dim, far, hush, inn, glow, calm, veil, pop; uniform vec2 shift; uniform highp sampler2D mask; out vec3 col;" +
    "float beat(float a){ return a>0.?exp(-a/.20)*min(1.,a/.035):0.; }" +
    BLOW +
    "void main(){" +
    " vec3 q=vec3((p0-.5)*ext,(r.x+r.y-1.)*.034), w=vec3(q.xy*lay.z+lay.xy,q.z), x=q, g3=vec3(0.); float a=0.,b=0.,c=0.,d=0.;" +
    " for(int i=0;i<" + WN + ";i++){ float f=dot(K[i].xyz,w)+K[i].w, g=cos(f); g3+=V[i].xyz*sin(f); a+=g*V[i].x*K[i].x; b+=g*V[i].x*K[i].y; c+=g*V[i].y*K[i].x; d+=g*V[i].y*K[i].y; }" +
    " float D=DD.x, run=-1., tau=99.; if(F.w>0.||inn<50.){ tau=far<.5?reach(q.xy+g3.xy*DD.y):.3+distance(q.xy,F.xy)/2.; run=F.w>0.?F.w-tau:-1.; if(run>0.&&far<.5) D=mix(DD.x,DD.y,spring(run)); }" +
    " x+=g3*D/lay.z; a*=D; b*=D; c*=D; d*=D;" +
    " float rho=1./(abs((1.+a)*(1.+d)-b*c)+.06), lit=pow(min(rho/2.2,1.),1.4);" +
    " float one=step(.988,r.z)*(1.-far), br=.5+.5*sin(t*(.5+1.5*r.w)+r.x*40.);" +   /* one in sixty stands near enough to be seen alone */
    " float m=.5+.85*sin(q.x*1.15-q.y*.9+.9); m=clamp(m,0.,1.); m=m*m*(3.-2.*m);" +
    " vec3 own=mix(vec3(.42,.50,1.),vec3(1.,.68,.34),m), l=own*dim;" +
    " x.z+=lay.w; x+=lean(x)*(1.-.7*far); float dp=min(distance(x,H1.xyz),distance(x,H2.xyz));" +
    " if(far<.5) for(int j=0;j<" + NS + ";j++){ float e=distance(x,S[j].xyz); if(e<.9) l+=C[j].rgb*(S[j].w*.20+R[j].x*beat(R[j].y-e/.8)+R[j].z*beat(R[j].w-e/.8))*exp(-e/.17)*.95; }" +
    " float past=smoothstep(0.,.35,run), dl=tau-inn; l+=glow*(1.-.7*far)*(dl>0.?exp(-dl/.6):exp(-dl*dl/.008))*(own*.85+vec3(.42,.36,.28)); l+=strike(F.w,run,own,m,lit)*(1.-.75*far);" +
    " float hid=hush*(1.-past)*exp(-dp*dp/.45); l*=(1.-.88*hid)*(1.-.60*veil*(1.-past)); vec3 e=cam*x; float f=1./(1.+clamp(e.z,-3.,6.)*.14);" +
    " col=(l*(.025+lit)+(1.-.9*hid)*(1.-.60*veil*(1.-past))*one*((own*.55+vec3(.50,.47,.44))*mix(.25+.75*br,.34,calm)*(.10+2.6*(1.-.72*calm)*pow(r.w,6.))*(.6+.6*lit)*1.5+l*(.6-.4*calm)))*(.45+1.1*r.y)*gain*f;" +
    " vec2 n=e.xy*f*view+shift; float soft=1.+1.3*pop*(1.-past), behind=textureLod(mask,n*.5+.5,0.).r; col*=(1.-.94*min(behind,1.)*pop)/pow(soft,1.7);" +
    " gl_Position=vec4(n,0.,1.); gl_PointSize=px1*(one>.5?1.5+1.7*pow(r.w,4.):1.)*(.8+.2*f)*soft; }",
    "in vec3 col; out vec4 o; void main(){ float d=length(gl_PointCoord-.5); o=vec4(col*smoothstep(.5,.12,d),1.); }");
  /* ---- the overlap ----
     Four unlike signals overlap in two pairs, and the people about them are drawn into two
     discs that pass through each other under gravity: two masses on a parabola, everyone
     else a test particle moved by both (velocity Verlet, worked out on the graphics card).
     Whoever comes in meets one at once, between others. The next meeting comes to where you
     stand, and parts. The second overlap, for those who stay, is yours; nobody is told when.
     After that they are rare. Of the later ones, one in three falls where
     you are: one body stays with you, the other comes out of the depth and goes back into it. */
  var PAIR = small ? 60000 : 170000, M2 = 0.9, EPS = 0.06, HS = 0.0125;
  function progTF(vs, names) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, "out vec4 o; void main(){ o=vec4(0.); }"]].forEach(function (x) {
      var s = gl.createShader(x[0]); gl.shaderSource(s, "#version 300 es\nprecision highp float;\n" + x[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s);
    });
    gl.transformFeedbackVaryings(p, names, gl.INTERLEAVED_ATTRIBS); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (var i = 0; i < n; i++) { var a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p: p, u: u };
  }
  var pull2 = progTF(
    "layout(location=0) in vec3 X; layout(location=1) in vec3 U; uniform vec3 a1,a2,b1,b2; uniform float h; out vec3 X1; out vec3 U1;" +
    "vec3 g(vec3 p, vec3 c, vec3 d){ vec3 u=c-p, v=d-p; return u*pow(dot(u,u)+" + (EPS * EPS) + ",-1.5)+" + M2 + "*v*pow(dot(v,v)+" + (EPS * EPS) + ",-1.5); }" +
    "void main(){ vec3 v=U+g(X,a1,a2)*h*.5; X1=X+v*h; U1=v+g(X1,b1,b2)*h*.5; gl_Position=vec4(0.); }", ["X1", "U1"]);
  var pairP = prog(
    "layout(location=0) in vec3 X; layout(location=1) in vec3 U; layout(location=2) in vec4 r; layout(location=3) in vec3 at; layout(location=4) in vec3 X0;" +   /* r: first radius, side, weight, chance; at: where in the crowd */
    "uniform vec4 K[" + WN + "], V[" + WN + "], F; uniform mat3 cam, turn; uniform vec3 c1, c2, P; uniform vec2 qP, view; uniform float gain, px1, size, go, dim, show, tb, lift, thin, leave, have; uniform vec2 src1, src2, shift, shiftP, viewP; uniform float pop, ink; uniform vec3 anc; uniform vec4 lamp; out vec3 col;" + BLOW +
    "float once(float d){ float p=tb-d/.85; return p>0.?exp(-p/5.)*min(1.,p/.35)/(1.+.5*d):0.; }" +
    "void main(){" +
    " float m=clamp(go*1.7-.7*at.z,0.,1.); m=m*m*(3.-2.*m);" +
    " float d1=distance(X,c1), d2=distance(X,c2), near=min(d1,d2), h=clamp((near-.05)/1.2,0.,1.), k=2.*h*(1.-h), aa=(1.-h)*(1.-h);" +
    " vec3 c=r.y<.5?vec3(1.,.87,.68)*aa+vec3(1.,.68,.32)*k+vec3(1.,.50,.20)*h*h:vec3(.84,.88,1.)*aa+vec3(.52,.60,1.)*k+vec3(.50,.34,1.)*h*h;" +
    " float w=clamp(length(U),.55,1.6)*clamp((1.35-r.x)/.4,0.,1.)*pow(clamp((2.45-length(X-(c1+" + M2 + "*c2)/" + (1 + M2) + "))/1.1,0.,1.),2.)*clamp((1.8-(r.y<.5?d1:d2*.9))/.75,0.,1.)*(.24+.76*min(near/.6,1.)+.75*exp(-near*near/.003));" +
    " c=(c*.80+.42*(once(d1)*vec3(1.,.60,.24)+once(d2)*vec3(.46,.40,1.))*(.30+.70*min(near/.5,1.)))*w*mix(1.,leave,exp(-near*near/.14))*thin;" +
    " vec3 pc=cam*P, rel=turn*(X-anc)*size, y=pc+rel, z=y; float kz=0.; c*=(1.-clamp(rel.z*lamp.x*pop,-lamp.y,.62))*(r.y<.5?lamp.z:lamp.w)*mix(1.,smoothstep(1.15,.55,r.x),.72*pop)*mix(1.,smoothstep(-2.3,-.9,rel.z),pop); col=c*lift; bool land=at.z>=.40&&F.w>0.&&have>0.;" +
    " if(m<1.||land){ vec3 wd=(turn*(X0-anc)*size)*cam; vec2 off=land?normalize(wd.xy+1e-4)*(length(at.xy)*2.3+.10):(r.y<.5?src1:src2)+at.xy; vec3 q=vec3(qP+off,0.), g3=vec3(0.); float a=0.,b=0.,c_=0.,d=0.;" +
    "  for(int i=0;i<" + WN + ";i++){ float f=dot(K[i].xyz,q)+K[i].w, g=cos(f); g3+=V[i].xyz*sin(f); a+=g*V[i].x*K[i].x; b+=g*V[i].x*K[i].y; c_+=g*V[i].y*K[i].x; d+=g*V[i].y*K[i].y; }" +
    "  float g=clamp(.5+.85*sin(q.x*1.15-q.y*.9+.9),0.,1.); g=g*g*(3.-2.*g); vec3 own=mix(vec3(.42,.50,1.),vec3(1.,.68,.34),g); float D=DD.x, at0=0., run=-1.;" +
    "  if(land){ at0=reach(q.xy+g3.xy*DD.y); run=F.w-at0; if(run>0.) D=mix(DD.x,DD.y,spring(run)); }" +
    "  a*=D; b*=D; c_*=D; d*=D; float th=pow(min(.4545/(abs((1.+a)*(1.+d)-b*c_)+.06),1.),1.6); vec3 x=q+g3*D; x+=lean(x); z=cam*x;" +
    "  if(land){ float s=smoothstep(0.,1.,(F.w-at0+.80)/1.35)*smoothstep(0.,1.,(have-1.5*fract(at.z*57.31+r.w*13.7))/.9); kz=s; col=c*lift*(1.-s)*(1.-s)+strike(F.w,run,own,g,th)*th*.6*s*s; }" +   /* as the light comes to a thread they come to it too */
    "  else { kz=1.-m; col=own*dim*1.1*th*pow(1.-m,3.)+c*m*m*lift+own*dim*.9*m*(1.-m); } }" +
    " float f=1./(1.+clamp(z.z,-3.,6.)*.14), fy=1./(1.+clamp(pc.z+rel.z*(1.+1.15*pop),-3.2,6.)*.14);" +
    " vec2 nz=z.xy*f*view+shift, ny=pc.xy/(1.+clamp(pc.z,-3.,6.)*.14)*view+shiftP+rel.xy*fy*viewP, n=mix(ny,nz,kz);" +
    " float g0=mix(fy,f,kz), big=mix(clamp(1.-rel.z*.55*pop,.70,1.7),1.,kz); gl_Position=vec4(n,0.,1.); gl_PointSize=px1*(r.z>3.?1.7:1.)*(.8+.2*g0)*big;" +
    " if(ink>0.){ col=vec3(.024*min(1.,w*1.3)*(1.-kz)*thin*show); gl_PointSize=ink; } else col*=r.z*gain*show*g0;" +
    " if(show<=0.) gl_Position=vec4(9.,9.,9.,1.); }",
    "in vec3 col; out vec4 o; void main(){ float d=length(gl_PointCoord-.5); o=vec4(col*smoothstep(.5,.12,d),1.); }");
  var pair = null, pairB = null;
  function turnOf(az, el, ro) {   /* column by column, as the card wants it */
    var a = Math.cos(az), b = Math.sin(az), c = Math.cos(el), d = Math.sin(el), e = Math.cos(ro), f = Math.sin(ro);
    return [e * a - f * c * b, f * a + e * c * b, d * b, -e * b - f * c * a, -f * b + e * c * a, d * a, f * d, -e * d, c];
  }
  function mul(m, p) { return [m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]]; }
  function back(m, p) { return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2], m[3] * p[0] + m[4] * p[1] + m[5] * p[2], m[6] * p[0] + m[7] * p[1] + m[8] * p[2]]; }
  var dust = null;
  function pairSet() {   /* two discs on their way to each other, two units of time before they are nearest */
    var rp = 0.45, M = 1 + M2, t0 = -2, w = 3 * t0 * Math.sqrt(M / (2 * rp * rp * rp)), y = -Math.cbrt(-w / 2 + Math.sqrt(w * w / 4 + 1)), D = y - 1 / y, nu = 2 * Math.atan(D), r = rp * (1 + D * D), h = Math.sqrt(2 * M * rp);
    var R = [r * Math.cos(nu), r * Math.sin(nu), 0], V = [-M / h * Math.sin(nu), M / h * (1 + Math.cos(nu)), 0], f = function (v, k) { return [v[0] * k, v[1] * k, v[2] * k]; };
    return { t: t0, c1: f(R, -M2 / M), c2: f(R, 1 / M), u1: f(V, -M2 / M), u2: f(V, 1 / M), flip: 0 };
  }
  function pairMake(n) {   /* their stars, n at a time: most are ready before anyone comes near */
    if (pairB) return; var o = pairSet();
    if (!dust) dust = { X: new Float32Array(PAIR * 6), A: new Float32Array(PAIR * 7), n: 0 }; var X = dust.X, A = dust.A, i, j, end = Math.min(PAIR, dust.n + n), s, a, v, p, q, z, vz, tilt = [[0.7, 2.2], [-0.5, 0.3]], C = [o.c1, o.c2], U = [o.u1, o.u2], ms = [1, M2];
    for (i = dust.n; i < end; i++) {
      j = i & 1; s = Math.min(-0.19 * Math.log((1 - rnd()) * (1 - rnd())), 1.25 + 0.1 * rnd()); a = rnd() * 6.2831853; v = Math.sqrt(ms[j] * s * s / Math.pow(s * s + EPS * EPS, 1.5)); z = gauss() * 0.012 * (0.4 + s); vz = gauss() * 0.01;
      var ci = Math.cos(tilt[j][0]), si = Math.sin(tilt[j][0]), cn = Math.cos(tilt[j][1]), sn = Math.sin(tilt[j][1]), lay = function (P) { var y1 = P[1] * ci - P[2] * si, z1 = P[1] * si + P[2] * ci; return [P[0] * cn - y1 * sn, P[0] * sn + y1 * cn, z1]; };
      p = lay([s * Math.cos(a), s * Math.sin(a), z]); q = lay([-v * Math.sin(a), v * Math.cos(a), vz]);
      for (var k = 0; k < 3; k++) { X[i * 6 + k] = p[k] + C[j][k]; X[i * 6 + 3 + k] = q[k] + U[j][k]; }
      a = rnd() * 6.2831853; v = 0.62 * Math.sqrt(-Math.log(1 - rnd()));
      A.set([s, j, (0.35 + 1.3 * rnd()) * (rnd() < 0.01 ? 5 : 1), rnd(), v * Math.cos(a), v * Math.sin(a), rnd()], i * 7);
    }
    dust.n = end; if (end < PAIR) return;
    pairB = { X: X, v: [], b: [], s: gl.createBuffer() }; gl.bindBuffer(gl.ARRAY_BUFFER, pairB.s); gl.bufferData(gl.ARRAY_BUFFER, X.byteLength, gl.DYNAMIC_COPY); var sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.bufferData(gl.ARRAY_BUFFER, A, gl.STATIC_DRAW);
    for (k = 0; k < 2; k++) {
      pairB.v[k] = gl.createVertexArray(); pairB.b[k] = gl.createBuffer(); gl.bindVertexArray(pairB.v[k]); gl.bindBuffer(gl.ARRAY_BUFFER, pairB.b[k]); gl.bufferData(gl.ARRAY_BUFFER, X.byteLength, gl.DYNAMIC_COPY);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, sb); gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 28, 16); gl.bindBuffer(gl.ARRAY_BUFFER, pairB.s); gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 24, 0);
    }
    pairB.tf = gl.createTransformFeedback(); gl.bindVertexArray(empty);
  }
  function pairStart() {
    pair = pairSet(); pairMake(PAIR);
    gl.bindBuffer(gl.ARRAY_BUFFER, pairB.b[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pairB.X); gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }
  function keep() { gl.bindBuffer(gl.COPY_READ_BUFFER, pairB.b[pair.flip]); gl.bindBuffer(gl.COPY_WRITE_BUFFER, pairB.s); gl.copyBufferSubData(gl.COPY_READ_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, pairB.X.byteLength); gl.bindBuffer(gl.COPY_READ_BUFFER, null); gl.bindBuffer(gl.COPY_WRITE_BUFFER, null); pair.kept = true; }   /* where each one stood as the lamp was lit */
  function pairTo(T, most) {   /* carry everyone to the moment T, a few steps in a frame */
    var s = pair, n = 0, u = pull2.u, h, k, a1, a2, o1, o2, acc = function () { var d = [s.c2[0] - s.c1[0], s.c2[1] - s.c1[1], s.c2[2] - s.c1[2]], q = Math.pow(d[0] * d[0] + d[1] * d[1] + d[2] * d[2], -1.5); return [d.map(function (x) { return x * q * M2; }), d.map(function (x) { return -x * q; })]; };
    if (T <= s.t + 1e-6) return;
    gl.useProgram(pull2.p); gl.enable(gl.RASTERIZER_DISCARD); gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, pairB.tf);
    while (T > s.t + 1e-6 && n++ < most) {
      h = Math.min(HS, T - s.t); o1 = s.c1.slice(); o2 = s.c2.slice(); a1 = acc();
      for (k = 0; k < 3; k++) { s.u1[k] += a1[0][k] * h / 2; s.u2[k] += a1[1][k] * h / 2; s.c1[k] += s.u1[k] * h; s.c2[k] += s.u2[k] * h; }
      a2 = acc(); for (k = 0; k < 3; k++) { s.u1[k] += a2[0][k] * h / 2; s.u2[k] += a2[1][k] * h / 2; } s.t += h;
      gl.uniform3fv(u.a1, o1); gl.uniform3fv(u.a2, o2); gl.uniform3fv(u.b1, s.c1); gl.uniform3fv(u.b2, s.c2); gl.uniform1f(u.h, h);
      gl.bindVertexArray(pairB.v[s.flip]); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, pairB.b[1 - s.flip]);
      gl.beginTransformFeedback(gl.POINTS); gl.drawArrays(gl.POINTS, 0, PAIR); gl.endTransformFeedback(); gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null); s.flip = 1 - s.flip;
    }
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null); gl.disable(gl.RASTERIZER_DISCARD); gl.bindVertexArray(empty);
  }

  var dots = prog(
    "layout(location=0) in vec2 p; layout(location=1) in float sz; layout(location=2) in vec3 c; layout(location=3) in float kind; uniform float dpr, gain; out vec3 col; out float k;" +
    "void main(){ col=c*gain; k=kind; gl_Position=vec4(p,0.,1.); gl_PointSize=sz*dpr; }",
    /* kind 0: a light, a small hard heart and a long soft fall; 1: the glow of the overlap; 2: a grain of a wake */
    "in vec3 col; in float k; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2., f=k>1.5?exp(-r*r*5.):k>.5?1./(1.+46.*r*r):(pow(1.+r*r*260.,-1.35)+.0016/(r*r+.02)*.35); o=vec4(col*f*smoothstep(1.,.6,r),1.); }");
  var fill = prog("void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); gl_Position=vec4(p*2.-1.,0.,1.); }", "out vec4 o; void main(){ o=vec4(0.); }");
  var HIST = 40, WAKE = small ? 90 : 170, DV = new Float32Array((NS * (WAKE + 1) + 16) * 7);
  function stream(data, sizes, mode) {
    var v = gl.createVertexArray(), b = gl.createBuffer(), stride = sizes.reduce(function (x, y) { return x + y; }, 0) * 4, at = 0;
    gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, mode ? data : data.byteLength, mode || gl.DYNAMIC_DRAW);
    sizes.forEach(function (n, k) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, n, gl.FLOAT, false, stride, at); at += n * 4; });
    return { v: v, b: b };
  }
  var dotS = stream(DV, [2, 1, 3, 1]), crowdS = (function () {   /* spread evenly at the start: every gathering is the flow's own */
    var d = new Float32Array(PEOPLE * 6), k, g = 1.32471795724474602596;
    for (k = 0; k < PEOPLE; k++) { d[k * 6] = (0.5 + (k + 1) / g) % 1 + (rnd() - 0.5) * 0.0012; d[k * 6 + 1] = (0.5 + (k + 1) / (g * g)) % 1 + (rnd() - 0.5) * 0.0016; d[k * 6 + 2] = rnd(); d[k * 6 + 3] = rnd(); d[k * 6 + 4] = rnd(); d[k * 6 + 5] = rnd(); }
    return stream(d, [2, 4], gl.STATIC_DRAW);
  })();
  var fell = document.getElementById("fell");

  var ls = 88172645; if (window.crypto && crypto.getRandomValues) ls = crypto.getRandomValues(new Int32Array(1))[0] || ls;   /* no two openings of the map are alike */
  function rl() { ls ^= ls << 13; ls ^= ls >>> 17; ls ^= ls << 5; return (ls >>> 0) / 4294967296; }
  function sm(x) { x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); }
  var TINT = [[1, .74, .34], [.62, .80, 1], [.50, .42, 1], [1, .56, .20], [1, .93, .82], [.34, .92, .86]];
  var UK = new Float32Array(WN * 4), UV = new Float32Array(WN * 4), US = new Float32Array(NS * 4), UC = new Float32Array(NS * 4), UR = new Float32Array(NS * 4), UF = new Float32Array(4), CAM = new Float32Array(9);
  var sg = [], meet = null, light = null, life = 0, skyOn = false, skyLast = -99, nextMeet = 0, said = -99, saidAt = [0, 0, 0], force = 0, met = 0, given = 0, since = 0, tries = 0, youAt = [0, 0, 0], hush = 0, still = 0, inn = 99, glow = 0, bre = 0, all = 0, veil = 0, pop = 0, unitB = 1, shB = [0, 0], shP = [0, 0], MASK = null, ORI = [-1.58, 1.14, 0.24], mid = [0, 0], alone = 0, extX = 8.4, extY = 6, asp = 1, trav = 0, unitV = 1, dots_n = 0, boost = 0;
  var FLOW0 = 260, YOU = small ? [0.16, -0.30] : [0.78, -0.36];

  function flowAt(T) {   /* the waves as they stand now */
    D0 = 0.30 + 0.035 * Math.sin(T * 0.134) + boost; var ft = (T - FLOW0) * 0.55, i, o;
    for (i = 0; i < WN; i++) {
      o = i * 9; UK[i * 4] = WV[o]; UK[i * 4 + 1] = WV[o + 1]; UK[i * 4 + 2] = WV[o + 2]; UK[i * 4 + 3] = WV[o + 7] + WV[o + 8] * ft;
      UV[i * 4] = WV[o + 3] * WV[o + 6] ; UV[i * 4 + 1] = WV[o + 4] * WV[o + 6]; UV[i * 4 + 2] = WV[o + 5] * WV[o + 6];
    }
  }
  function carry(x, y, o) {   /* where the flow has brought the one who set out from x, y */
    var X = 0, Y = 0, Z = 0, a = 0, b = 0, c = 0, d = 0, i, f, s, g, D = flat1 || D0, run;
    for (i = 0; i < WN * 4; i += 4) {
      f = UK[i] * x + UK[i + 1] * y + UK[i + 3]; s = Math.sin(f); g = Math.cos(f); X += UV[i] * s; Y += UV[i + 1] * s; Z += UV[i + 2] * s;
      a += g * UV[i] * UK[i]; b += g * UV[i] * UK[i + 1]; c += g * UV[i + 1] * UK[i]; d += g * UV[i + 1] * UK[i + 1];
    }
    if (!flat1 && UF[3] > 0) { run = UF[3] - reach(x + X * D1, y + Y * D1); if (run > 0) D = D0 + (D1 - D0) * (1 - Math.exp(-run * 2.2) * (1 + 2.2 * run)); }
    o[0] = x + X * D; o[1] = y + Y * D; o[2] = Z * D;
    if (!flat1 && UH[3] > 0) { var u = [0, 0, 0], q, h, n; for (h = 0; h < 8; h += 4) { q = [UH[h] - o[0], UH[h + 1] - o[1], UH[h + 2] - o[2]]; n = UH[3] / (1 + (q[0] * q[0] + q[1] * q[1] + q[2] * q[2]) / 0.40); u[0] += q[0] * n; u[1] += q[1] * n; u[2] += q[2] * n; } o[0] += u[0]; o[1] += u[1]; o[2] += u[2]; }
    o[3] = 1 / (Math.abs((1 + a * D) * (1 + d * D) - b * c * D * D) + 0.06); return o;
  }
  /* when the blow reaches each place: the crowd is laid on a grid as it will stand, and the
     arrival time is the solution of |grad T| = 1 / speed, speed growing with the number there */
  var D0 = 0.3, D1 = 0.42, flat1 = 0, arrT = gl.createTexture(), way = null, UH = new Float32Array(8);
  function upload(nx, ny, data) {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, arrT); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, nx, ny, 0, gl.RED, gl.FLOAT, data);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]].forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); });
  }
  upload(1, 1, new Float32Array([99]));
  function reach(x, y) {
    if (!way || !way.T) return 99; var u = Math.max(0, Math.min(way.nx - 1.001, (x - way.x0) / way.h - 0.5)), v = Math.max(0, Math.min(way.ny - 1.001, (y - way.y0) / way.h - 0.5)), i = u | 0, j = v | 0, k = j * way.nx + i; u -= i; v -= j;
    return (way.T[k] * (1 - u) + way.T[k + 1] * u) * (1 - v) + (way.T[k + way.nx] * (1 - u) + way.T[k + way.nx + 1] * u) * v;
  }
  function lay(T, n, all) {   /* set down n more of the crowd, as they will stand at the moment T */
    if (!way) { var h = 0.05, nx = Math.ceil(extX / h), ny = Math.ceil(extY / h); way = { h: h, nx: nx, ny: ny, x0: -nx * h / 2, y0: -ny * h / 2, n: 0, N: small ? 26000 : 56000, C: new Float32Array(nx * ny) }; }
    if (way.n >= way.N) return; flowAt(T); flat1 = D1; var g = 1.32471795724474602596, p = [0, 0, 0, 0], i, u, v, a, b, k, end = all ? way.N : Math.min(way.N, way.n + n);
    for (i = way.n + 1; i <= end; i++) {
      carry(((0.5 + i / g) % 1 - 0.5) * extX, ((0.5 + i / (g * g)) % 1 - 0.5) * extY, p); u = (p[0] - way.x0) / way.h - 0.5; v = (p[1] - way.y0) / way.h - 0.5; a = Math.floor(u); b = Math.floor(v); if (a < 0 || b < 0 || a > way.nx - 2 || b > way.ny - 2) continue;
      u -= a; v -= b; k = b * way.nx + a; way.C[k] += (1 - u) * (1 - v); way.C[k + 1] += u * (1 - v); way.C[k + way.nx] += (1 - u) * v; way.C[k + way.nx + 1] += u * v;
    }
    way.n = end; flat1 = 0;
  }
  function travel(px0, py0) {
    var nx = way.nx, ny = way.ny, N = nx * ny, C = way.C, S = new Float32Array(N), T = new Float32Array(N).fill(1e3), mean = way.N / N, i, j, k, q, a, b, s, t, o, xs = [];
    for (j = 1; j < ny - 1; j++) for (i = 1; i < nx - 1; i++) { k = j * nx + i; q = (C[k] * 4 + (C[k - 1] + C[k + 1] + C[k - nx] + C[k + nx]) * 2 + C[k - nx - 1] + C[k - nx + 1] + C[k + nx - 1] + C[k + nx + 1]) / 16; S[k] = way.h / (0.30 + 3.2 * Math.min(1, Math.pow(q / mean / 4.5, 1.1))); }
    for (k = 0; k < N; k++) { if (!S[k]) S[k] = way.h / 0.30; i = k % nx; j = (k / nx) | 0; q = Math.hypot(way.x0 + (i + 0.5) * way.h - px0, way.y0 + (j + 0.5) * way.h - py0); if (q < 0.16) T[k] = q / 3.5; }
    for (o = 0; o < 12; o++) for (var jj = 0; jj < ny; jj++) for (var ii = 0; ii < nx; ii++) {
      i = o & 1 ? nx - 1 - ii : ii; j = o & 2 ? ny - 1 - jj : jj; k = j * nx + i; a = Math.min(i ? T[k - 1] : 1e3, i < nx - 1 ? T[k + 1] : 1e3); b = Math.min(j ? T[k - nx] : 1e3, j < ny - 1 ? T[k + nx] : 1e3); s = S[k];
      t = Math.abs(a - b) >= s ? Math.min(a, b) + s : (a + b + Math.sqrt(2 * s * s - (a - b) * (a - b))) / 2; if (t < T[k]) T[k] = t;
    }
    for (j = 0; j < ny; j += 2) for (i = 0; i < nx; i += 2) { k = j * nx + i; screen([way.x0 + (i + 0.5) * way.h, way.y0 + (j + 0.5) * way.h, 0], s2); if (C[k] > 2.2 * mean && Math.abs(s2[0]) < 1 && Math.abs(s2[1]) < 1) xs.push(T[k]); }
    xs.sort(function (x, y) { return x - y; }); q = xs.length ? 2.05 / xs[xs.length * 0.94 | 0] : 1; q = Math.max(0.4, Math.min(2.5, q)); for (k = 0; k < N; k++) T[k] = Math.min(20, T[k] * q);
    way.T = T; upload(nx, ny, T);
  }
  function base(x, y) { var f = flat1; flat1 = D0; carry(x, y, c4); flat1 = f; return [c4[0], c4[1], c4[2]]; }
  function screen(p, o) {
    var x = CAM[0] * p[0] + CAM[3] * p[1] + CAM[6] * p[2], y = CAM[1] * p[0] + CAM[4] * p[1] + CAM[7] * p[2], z = CAM[2] * p[0] + CAM[5] * p[1] + CAM[8] * p[2], f = 1 / (1 + Math.max(-3, Math.min(6, z)) * 0.14);
    o[0] = x * f * unitB / asp + shB[0]; o[1] = y * f * unitB + shB[1]; return o;
  }
  function ahead(p, o) {   /* the same for what stands in front, beside the two */
    var P = meet.P, c = [p[0] - P[0], p[1] - P[1], p[2] - P[2]], a = [CAM[0] * c[0] + CAM[3] * c[1] + CAM[6] * c[2], CAM[1] * c[0] + CAM[4] * c[1] + CAM[7] * c[2], CAM[2] * c[0] + CAM[5] * c[1] + CAM[8] * c[2]], z = CAM[2] * P[0] + CAM[5] * P[1] + CAM[8] * P[2], f = 1 / (1 + Math.max(-3.2, Math.min(6, z + a[2] * (1 + 1.15 * pop))) * 0.14);
    screen(P, o); o[0] += shP[0] - shB[0] + a[0] * f * unitV * (1 + 0.30 * pop) / asp; o[1] += shP[1] - shB[1] + a[1] * f * unitV * (1 + 0.30 * pop); return o;
  }
  var c4 = [0, 0, 0, 0], s2 = [0, 0];
  function crowded(mx, my, clear) {   /* a place where people have gathered */
    var best = null, k, x, y, j, ok;
    for (k = 0; k < 420; k++) {
      x = (rl() - 0.5) * extX; y = (rl() - 0.5) * extY; carry(x, y, c4); screen(c4, s2); if (Math.abs(s2[0]) > mx || Math.abs(s2[1]) > my) continue;
      for (ok = true, j = 0; j < sg.length && ok; j++) if (clear && Math.hypot(sg[j].p[0] - c4[0], sg[j].p[1] - c4[1]) < clear) ok = false;
      if (ok && (!best || c4[3] > best[2])) { best = [x, y, c4[3]]; }
    }
    return best;
  }
  function spawn(s, wait, spread) {
    var h = crowded(0.96, 0.90, 0.26) || [(rl() - 0.5) * 3, (rl() - 0.5) * 2, 1];
    s.q = [h[0], h[1]]; s.dr = [(rl() - 0.5) * 0.030, (rl() - 0.5) * 0.030]; s.c = TINT[(rl() * 6) | 0]; s.mag = Math.min(1.5, 0.42 * Math.pow(1 - rl(), -0.6)); s.per = 1.5 + 2.1 * rl(); s.off = rl(); s.nb = 1 + ((rl() * 3) | 0);
    s.age = spread ? 9 : -wait; s.m = 0; s.out = -1; s.hist = []; s.p = carry(h[0], h[1], []).slice(0, 3); return s;
  }
  function seedSky() { sg = []; meet = null; light = null; met = 0; since = 0; tries = 0; force = 0; boost = 0; way = null; UH.fill(0); bre = 0; inn = 99; UF[3] = -1; flowAt(life); for (var i = 0; i < NS; i++) sg.push(spawn({}, 0, true)); nextMeet = life + 1.2; }
  function begin() {   /* some unlike signals find themselves bound for one place */
    var h = crowded(small ? 0.5 : 0.62, 0.52, 0), k, s, a, d, P, got = [], n = rl() < 0.5 ? 3 : 4; if (!h) return false;
    P = carry(h[0], h[1], []);
    if (!given && !force && fall > LINE - 0.10) return false;   /* the first one waits until there is someone to see it */
    var real = !!force || !given || (given === 1 ? since > 1 && rl() < 0.05 + 0.10 * since : rl() < 0.07), mine = real && (force ? force === 2 : given === 1 || (given > 1 && rl() < 1 / 3));
    var close = !real && given === 1 && !since && tries < 8;   /* the one after the first comes to you, and parts */
    if (close) { h = [YOU[0], YOU[1]]; P = carry(h[0], h[1], []); }
    if (real) { if (!mine) h = crowded(small ? 0.16 : 0.20, 0.14, 0) || h; else h = [YOU[0], YOU[1]]; P = carry(h[0], h[1], []); }
    var order = sg.filter(function (x) { return x.age > 2 && x.out < 0; }).map(function (x) { d = Math.hypot(x.p[0] - P[0], x.p[1] - P[1]); return [Math.abs(d - (small ? 0.7 : 1.05)), x, Math.atan2(x.p[1] - P[1], x.p[0] - P[0]), d]; }).sort(function (x, y) { return x[0] - y[0]; });
    for (k = 0; k < order.length && got.length < n; k++) {
      s = order[k][1]; a = order[k][2]; if (order[k][3] < 0.32 || order[k][3] > 2.1) continue;
      if (got.every(function (g) { var w = Math.abs((a - g[1] + 9.42477796) % 6.2831853 - 3.14159265); return w > 0.8 && g[0].c !== s.c; })) got.push([s, a]);
    }
    if (!real && got.length < 3) { if (close) tries++; return false; }
    /* no one decides it and nothing announces it */
    force = 0; met++; since++;
    if (real) { got = []; [0, 1].forEach(function (side) { order.filter(function (x) { return (x[1].c[0] > x[1].c[2]) === (side === 0) && x[3] > 0.3 && x[3] < 2.6; }).slice(0, 2).forEach(function (x) { x[1].side = side; got.push([x[1], x[2]]); }); }); if (got.length < 4) { force = mine ? 2 : 1; met--; since--; return false; } pairStart(); }
    meet = { q: [h[0], h[1]], P: P.slice(0, 3), t: 0, T: real ? 7.6 : 5.0 + rl() * 1.6, real: real, mine: mine, m: got.map(function (g, j) { g[0].turn = (rl() < 0.5 ? -1 : 1) * (0.9 + 0.8 * rl()); g[0].lag = 0.9 * rl(); return g[0]; }), done: false };
    return true;
  }
  var LOCK = [0, 0.36, 0.76, 1.22, 1.76, 2.40, 3.16, 4.06];
  function live(d) {
    life += d; var i, s, m = meet, e, w, a, b, c, P, env = 0, H2, u; hush = 0; still = 0; inn = 99; glow = 0; bre = 0; all = 0; veil = 0; pop = 0; alone = 0; UH[3] = 0; UF[3] = -1;
    if (!m && life > nextMeet) { if (!begin()) nextMeet = life + 0.5; m = meet; }
    if (m) { m.t += d; w = m.t - m.T; env = m.real ? 0.55 * sm((w + 6) / 5.5) * (1 - sm((w - 0.5) / 4)) : 0.8 * sm(m.t / m.T) * (1 - sm((w - 0.6) / 3.4)); }
    boost += (0.10 * env - boost) * Math.min(1, d * 3);
    if (m && m.real && !(way && way.T)) { D1 = 0.45; lay(life - m.t + m.T + 1.2, 1000, m.t > 1.2); if (way.n >= way.N) { flowAt(life - m.t + m.T + 1.2); flat1 = D1; carry(m.q[0], m.q[1], c4); flat1 = 0; travel(c4[0], c4[1]); } }
    flowAt(life); D1 = m && m.real ? D0 + (0.45 - D0) * (1 - sm((w - 5) / 4.5)) : D0;
    if (m) P = m.P = base(m.q[0], m.q[1]);
    if (m && m.real && pair) {   /* every quantity below is one curve of w: in, through, and out */
      bre = sm((w + 6) / 6.2) * (1 - sm((w - 0.2) / 5.5)); all = sm((w + 6) / 3) * (1 - sm((w - 6) / 4));
      pop = sm((w + 5.6) / 5.2) * (1 - (m.mine ? sm((w - 2.6) / 3.6) : sm((w - 1.5) / 2.6)));   /* how far the two have come out of the map toward the one who looks */
      veil = sm((w + 6) / 5) * (1 - sm((w - 3.6) / 3.4));   /* the night draws in round the two, slowly, and each place is given back as the light comes to it */
      hush = sm((w + 6.2) / 5) * (1 - sm((w - 3.5) / 1.5)); still = sm((w - 5.2) / 3) * (1 - sm((w - 10) / 4));
      if (w < 0.6) { inn = Math.max(0, 0.15 - w / 5) * 2.1; glow = 0.15 * sm((w + 5.6) / 2.6) * (1 - sm((w + 0.9) / 1.4)); }
      u = w - 0.1; UF.set([P[0], P[1], P[2], u > 0 && way && way.T ? 0.92 * (u - 1.15 * (1 - Math.exp(-u / 1.15))) : -1]);
      pairTo(w < -6 ? Math.min(-1.12, -2 + 0.56 * m.t) : w < 0 ? 0.02 + 0.11 * w - 0.48 * Math.pow(-w / 6, 2.5) : 0.02 + 0.11 * w + 0.032 * w * w, 14);
      if (w >= 0.9 && !pair.kept) keep(); pair.have = pair.kept ? Math.max(w - 0.9, 0) : 0;   /* each leaves in their own time; no one is moved at once */
      u = Math.sin(life * 0.62); e = Math.sin(life * 0.47 + 1);
      pair.turn = !m.mine ? turnOf(2.2 + 0.10 * (pair.t - 0.6) + pop * (0.17 * u + 0.45 * px), 0.6 + 0.03 * (pair.t - 0.6) + pop * (0.08 * e + 0.25 * py), 0.2 + (asp < 1 ? 0.55 : 0)) : turnOf(ORI[0] + 0.10 * (pair.t - 0.6) + pop * (0.12 * u + 0.35 * px), ORI[1] + pop * (0.06 * e + 0.2 * py), ORI[2] + (asp < 1 ? 0.4 : 0)); pair.size = Math.min(1.5, (asp < 1 ? 0.60 : 0.40) * asp / (near1() * (1 + 0.22 * trav)));
      pair.anc = m.mine ? pair.c1.slice() : [0, 0, 0]; H2 = [pair.c1, pair.c2].map(function (x) { var y = back(CAM, mul(pair.turn, [x[0] - pair.anc[0], x[1] - pair.anc[1], x[2] - pair.anc[2]])); return [P[0] + y[0] * pair.size, P[1] + y[1] * pair.size, P[2] + y[2] * pair.size]; });
      if (!pair.src && w > -6.3) pair.src = H2.map(function (x) { return [x[0] - P[0], x[1] - P[1]]; });
      pair.go = sm((w + 6.4) / 5); pair.show = pair.src ? sm((w + 6.4) / 2) * (1 - sm((w - 7) / 2)) : 0; pair.lift = 0.14 + 0.30 * sm((w + 5) / 5) + 0.56 * sm((w + 1.1) / 2.2); pair.lamp = sm((w + 1.0) / 1.9) * (1 - sm((w - 1.1) / 2.6));
      pair.thin = Math.exp(-Math.max(UF[3] - 1.05, 0) / 0.8); pair.leave = 1 - (m.mine ? sm((w - 2.4) / 2.6) : sm((w - 1.2) / 2.0)); alone = m.mine ? sm((w - 3.4) / 2.2) * (1 - sm((w - 12) / 3)) : 0;
      UH.set([H2[0][0], H2[0][1], H2[0][2], 0.34 * Math.pow(sm((w + 6.5) / 6.6), 1.2) * (1 - sm((w - 0.4) / 3.4)), H2[1][0], H2[1][1], H2[1][2], 0]);
    }
    for (i = 0; i < NS; i++) {
      s = sg[i]; s.age += d; if (s.age < 0) continue;
      if (s.out >= 0) { s.out += d; if (s.out > 2.4) spawn(s, s.quiet ? 2.5 + 5 * rl() : 10 + 4 * rl(), false); continue; }
      s.q[0] += s.dr[0] * d; s.q[1] += s.dr[1] * d; carry(s.q[0], s.q[1], c4); s.p = [c4[0], c4[1], c4[2]]; s.lock = 0; s.common = 99;
      screen(s.p, s2); if (!s.m && (Math.abs(s2[0]) > 1.15 || Math.abs(s2[1]) > 1.2)) { s.out = 0; s.quiet = true; continue; }
      if (m && m.m.indexOf(s) >= 0) {   /* on its way: it keeps its own course less and less, and falls into the others' beat */
        w = m.t - m.T; a = m.real ? sm((m.t - s.lag) / (m.T - 2.8 - s.lag)) : sm((m.t - s.lag) / (m.T - s.lag)); e = m.real ? a : 0.88 * a * (1 - sm((w + 0.2) / 3.6)); s.m = m.real ? sm(m.t / 1.6) : sm(m.t / 1.6) * (1 - sm(w / 3));
        b = m.real ? 0.75 * Math.sin(3.14159265 * a) : s.turn * sm((w + 1.6) / 3.0) * (1 - sm((w - 1.6) / 4.6)) + 0.75 * Math.sin(3.14159265 * a) * (w < 0 ? 1 : 0); a = m.real ? H2[s.side] : P; c = [s.p[0] - a[0], s.p[1] - a[1], s.p[2] - a[2]];
        s.p = [a[0] + (c[0] * Math.cos(b) - c[1] * Math.sin(b)) * (1 - e), a[1] + (c[0] * Math.sin(b) + c[1] * Math.cos(b)) * (1 - e), a[2] + c[2] * (1 - e)];
        s.lock = sm((m.t - s.lag - 1.0) / 2.2) * (m.real ? 1 : 1 - sm((w + 0.5) / 0.6));
        for (a = 0; a < 8; a++) if (!m.real && w >= -LOCK[a] && LOCK[a] > 0.5) { s.common = w + LOCK[a]; break; }
      }
      s.hist.unshift(s.p[0], s.p[1], s.p[2], d); if (s.hist.length > HIST * 4) s.hist.length = HIST * 4;
    }
    if (m && m.real && !m.done && m.t >= m.T + 1.0) { m.done = true; if (fall < LINE) { given++; since = 0; tries = 0; } light = { P: P, t: 0 }; said = life + 1.9; m.m.forEach(function (x) { x.out = 0; x.quiet = false; }); }   /* gone; the light goes on */
    if (light) { light.t += d; if (light.t > 14) light = null; }
    if (m && m.t > m.T + (m.real ? 15 : 6.4)) { m.m.forEach(function (x) { x.m = 0; }); meet = null; way = null; nextMeet = life + (m.real ? 5 : 1.2) + 3.6 * rl(); }
  }
  function dot(x, y, size, c, a, kind) { var i = dots_n * 7; DV[i] = x; DV[i + 1] = y; DV[i + 2] = size; DV[i + 3] = c[0] * a; DV[i + 4] = c[1] * a; DV[i + 5] = c[2] * a; DV[i + 6] = kind; dots_n++; }
  function rhythm(s) { var v = ((life / s.per + s.off) % 1) * s.per, a = [], k; for (k = 0; k < s.nb; k++) { a.push(v - k * 0.24 >= 0 ? v - k * 0.24 : v - k * 0.24 + s.per); } a.sort(function (x, y) { return x - y; }); return a; }
  function pulse(a) { return a > 0 ? Math.exp(-a / 0.20) * Math.min(1, a / 0.035) : 0; }
  function near1() { return asp > 1.25 ? Math.max(asp / 3.5, 1 / 2.05) : 1 / 2.35; }
  function place(T) {   /* the eye */
    var el = 0.35 + py * 0.06 + 0.02 * Math.sin(T * 0.05), az = 0.2 + px * 0.10 + 0.03 * Math.sin(T * 0.037), ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    CAM.set([ca, -sa * se, sa * ce, 0, ce, se, -sa, -ca * se, ca * ce]);
    unitV = near1() * (1 + 0.22 * trav) * (1 + 0.075 * bre); unitB = near1() * (1 + 0.22 * trav) * (1 - 0.075 * pop);
    if (meet && meet.mine) { shB = [0, 0]; screen(meet.P, mid); } else mid = [0, 0.02]; var u = pop * Math.sin(T * 0.62), e = pop * Math.sin(T * 0.47 + 1); shB = [-0.020 * u - 0.03 * pop * px, 0.012 * e + 0.03 * pop * py]; shP = [0.020 * u + 0.05 * pop * px, -0.012 * e - 0.05 * pop * py]; shB[0] -= pop * mid[0] * 0.94; shB[1] -= pop * (mid[1] - 0.02) * 0.94; shP[0] -= pop * mid[0] * 0.94; shP[1] -= pop * (mid[1] - 0.02) * 0.94;   /* near and far slide past each other */
  }
  function skyBuild(t, enter) {   /* one step of its life, and what is to be drawn of it */
    asp = W / H; trav = Math.min(1, Math.max(0, (fall - ZOOM) / (LINE - ZOOM)));
    extX = 2 * asp / near1() + 2.6; extY = 2 / near1() + 2.6;
    place(life); if (!sg.length || t - skyLast > 8) seedSky(); skyLast = t; pairMake(1500); live(dt);
    dots_n = 0; var i, j, k, s, a, r, b, u, e, h, n, L, k1 = Math.max(0.72, Math.min(1.15, Math.min(W, H) / 860)), o = [0, 0], fl;
    for (i = 0; i < NS; i++) {
      s = sg[i]; a = s.age < 0 ? 0 : 1 - Math.exp(-s.age / 0.5); if (s.age > 0 && s.age < 5) a *= 1 + 2.2 * Math.exp(-s.age / 0.5);
      if (s.out >= 0) a *= s.quiet ? Math.max(0, 1 - s.out / 1.2) : Math.exp(-s.out / 0.55);
      r = rhythm(s); L = s.lock || 0; var qu = s.m > 0.05 ? 1 : 1 - 0.85 * all; e = s.mag + (2.1 - s.mag) * s.m; fl = 0;
      if (!s.m) a *= (1 - 0.7 * still) * (1 - 0.45 * all) * (1 - 0.6 * veil) * (1 - 0.6 * alone); if (UF[3] > 0 && s.out < 0) { u = UF[3] - reach(s.p[0], s.p[1]); if (u > 0) fl = 0.25 * Math.min(1, u / 0.2) * Math.exp(-u / 0.8); }
      US.set([s.p[0], s.p[1], s.p[2], a], i * 4); b = a * (1 + (0.35 - 1) * s.m * 0.8) * e; UC.set([s.c[0] * b, s.c[1] * b, s.c[2] * b, 0], i * 4); UR.set([(1 - L) * qu, r[0], L * qu, L > 0.02 ? s.common || 99 : 99], i * 4);
      u = a * e * (0.40 + 1.15 * qu * ((1 - L) * pulse(r[0]) + L * pulse(s.common || 99)) + fl); if (u < 0.004) continue;
      (s.m > 0.05 && meet && meet.real ? ahead : screen)(s.p, o); dot(o[0], o[1], (30 + 34 * Math.sqrt(Math.min(6, u))) * k1, [s.c[0] * .7 + .3, s.c[1] * .7 + .3, s.c[2] * .7 + .3], 1.5 * Math.pow(u, 0.75), 0);
      n = s.hist.length / 4; if (n < 4) continue; h = s.m > 0.05 ? WAKE : WAKE / 5 | 0;   /* its wake */
      for (j = 0; j < h; j++) {
        e = Math.pow(gr[(i * 37 + j) & 1023], 1.5); u = e * (n - 1.01); k = u | 0; u -= k; k *= 4;
        (s.m > 0.05 && meet && meet.real ? ahead : screen)([s.hist[k] + (s.hist[k + 4] - s.hist[k]) * u, s.hist[k + 1] + (s.hist[k + 5] - s.hist[k + 1]) * u, s.hist[k + 2] + (s.hist[k + 6] - s.hist[k + 2]) * u], o);
        b = (0.6 + 5 * e) * k1; dot(o[0] + gn[(i * 91 + j * 2) & 1023] * b * 2 / W, o[1] + gn[(i * 91 + j * 2 + 1) & 1023] * b * 2 / H, 2.2, s.c, a * (1 - e) * (1 - e) * (0.10 + 0.50 * s.m), 2);
      }
    }
    if (meet && meet.real && pair && pair.lamp > 0.004) { ahead(meet.P, o); dot(o[0], o[1], Math.min(380 * k1, W * 0.6), [1, .80, .50], 0.34 * pair.lamp, 1); dot(o[0], o[1], 70 * k1, [1, .93, .80], 1.5 * pair.lamp, 0); }   /* the lamp */
    carry(YOU[0], YOU[1], c4); youAt = [c4[0], c4[1], c4[2]]; screen(youAt, o); fl = 0;
    if (UF[3] > 0) { u = UF[3] - reach(youAt[0], youAt[1]); if (u > 0) fl = Math.exp(-u / 0.9) * Math.min(1, u / 0.08); }
    dot(o[0], o[1], (34 + 60 * fl) * k1, [1, .95, .86], 1.1 + 5 * fl * (meet && meet.mine ? 1 - 0.6 * pop : 1) + 1.1 * alone * (0.8 + 0.2 * Math.sin(life * 1.4)), 0);
    if (here && fall > ZOOM) {
      e = shownHud * enter * (meet && meet.mine ? 1 - sm((meet.t - meet.T + 2.2) / 1.6) * (1 - sm((meet.t - meet.T - 3.8) / 1.8)) : 1); var hx = (o[0] * 0.5 + 0.5) * W, hy = (0.5 - o[1] * 0.5) * H; hx = Math.max(14, Math.min(W - (W < 760 ? 120 : 160), hx));
      here.style.transform = "translate(" + hx.toFixed(1) + "px," + hy.toFixed(1) + "px)"; here.style.opacity = e.toFixed(3);
    }
    if (fell) {
      u = life - said; e = fall > LINE - 0.06 ? 0 : u < 0 || !light ? 0 : u < 1.1 ? u / 1.1 : u < 4.6 ? 1 : Math.max(0, 1 - (u - 4.6) / 2);
      if (e > 0.01 && light) { screen(meet ? meet.P : light.P, o); fell.style.transform = "translate(" + Math.max(14, Math.min(W - 215, (o[0] * 0.5 + 0.5) * W - 100)).toFixed(1) + "px," + fellY(o).toFixed(1) + "px)"; }
      fell.style.opacity = (e * enter).toFixed(3);
    }
  }
  function fellY(o) {   /* under the place it fell, and clear of the words beside you */
    var y = Math.min(H - (W < 760 ? 150 : 110), (0.5 - o[1] * 0.5) * H + 0.36 * H), p = screen(youAt, [0, 0]), q = (0.5 - p[1] * 0.5) * H; return Math.abs(y - q) < 34 ? q + 34 : y;
  }
  var gr = [], gn = []; (function () { for (var i = 0; i < 1024; i++) { gr.push(rnd()); gn.push(gauss()); } })();
  function blow(u) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, arrT); gl.uniform1i(u.arr, 0); gl.uniform2f(u.DD, D0, D1); gl.uniform4f(u.H1, UH[0], UH[1], UH[2], UH[3]); gl.uniform4f(u.H2, UH[4], UH[5], UH[6], 0); if (way) gl.uniform4f(u.dom, way.x0, way.y0, way.nx * way.h, way.ny * way.h); else gl.uniform4f(u.dom, 0, 0, 1, 1); }
  function two(ink) {
    var u = pairP.u, v = unitV * (1 + 0.30 * pop); gl.useProgram(pairP.p); gl.bindVertexArray(pairB.v[pair.flip]); if (pair.go < 1 || UF[3] > -0.5) { gl.uniform4fv(u["K[0]"], UK); gl.uniform4fv(u["V[0]"], UV); }
    gl.uniformMatrix3fv(u.cam, false, CAM); gl.uniformMatrix3fv(u.turn, false, pair.turn); gl.uniform3fv(u.c1, pair.c1); gl.uniform3fv(u.c2, pair.c2); gl.uniform3fv(u.P, meet.P); gl.uniform2f(u.qP, meet.q[0], meet.q[1]); gl.uniform2f(u.view, unitB / asp, unitB); gl.uniform2f(u.viewP, v / asp, v); gl.uniform2fv(u.shift, shB); gl.uniform2fv(u.shiftP, shP); gl.uniform1f(u.pop, pop); gl.uniform1f(u.ink, ink); gl.uniform3fv(u.anc, pair.anc); if (meet.mine) gl.uniform4f(u.lamp, 0.50, 0.40, 0.9224, 0.6588); else gl.uniform4f(u.lamp, 0.62, 0.85, 1, 1);
    gl.uniform1f(u.tb, meet.t - meet.T + 0.9); gl.uniform4fv(u.F, UF); gl.uniform1f(u.thin, pair.thin); gl.uniform1f(u.leave, pair.leave); gl.uniform1f(u.have, pair.have || 0); gl.uniform2fv(u.src1, pair.src[0]); gl.uniform2fv(u.src2, pair.src[1]); blow(u); gl.uniform1f(u.lift, pair.lift); gl.uniform1f(u.px1, 1.7 * Math.sqrt(dpr)); gl.uniform1f(u.size, pair.size); gl.uniform1f(u.go, pair.go); gl.uniform1f(u.dim, 0.20); gl.uniform1f(u.show, pair.show);
  }
  function shadow() {   /* what the two hide of the map behind them, small and soft */
    var w = Math.max(2, cv.width / 6 | 0), h = Math.max(2, cv.height / 6 | 0);
    if (!MASK || MASK.w !== w || MASK.h !== h) { if (MASK) { gl.deleteTexture(MASK.tex); gl.deleteFramebuffer(MASK.fb); } gl.activeTexture(gl.TEXTURE1); MASK = target(w, h); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, MASK.fb); gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (pop > 0.01 && meet && meet.real && pair && pair.show > 0) { two(Math.max(3, h / 34)); gl.drawArrays(gl.POINTS, 0, PAIR / 4 | 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, T[0].fb); gl.viewport(0, 0, T[0].w, T[0].h);
  }
  function skyPaint(g) {   /* added to whatever the bound target holds */
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); shadow();
    var b, u = crowd.u, area = extX * extY * Math.pow(unitB * H * 0.5 * dpr, 2), count = PEOPLE * Math.max(0.5, Math.min(1, quality * 1.1)) | 0;   /* a slow machine gets fewer people as well as fewer pixels */
    gl.useProgram(crowd.p); gl.bindVertexArray(crowdS.v);
    gl.uniform4fv(u["K[0]"], UK); gl.uniform4fv(u["V[0]"], UV); gl.uniform4fv(u["S[0]"], US); gl.uniform4fv(u["C[0]"], UC); gl.uniform4fv(u["R[0]"], UR); gl.uniform4fv(u.F, UF);
    gl.uniformMatrix3fv(u.cam, false, CAM); gl.uniform2f(u.ext, extX, extY); gl.uniform2f(u.view, unitB / asp, unitB); gl.uniform2fv(u.shift, shB); gl.uniform1f(u.pop, pop); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, MASK.tex); gl.uniform1i(u.mask, 1); gl.uniform1f(u.t, life); gl.uniform1f(u.px1, 1.7 * Math.sqrt(dpr));
    gl.uniform1f(u.dim, 0.20 * (1 - 0.62 * still)); gl.uniform1f(u.hush, hush); gl.uniform1f(u.inn, way && way.T ? inn : 99); gl.uniform1f(u.glow, glow); gl.uniform1f(u.calm, Math.max(all, alone)); gl.uniform1f(u.veil, veil); gl.uniform4fv(u.F, UF); blow(u);
    gl.uniform1f(u.gain, g * BRIGHT * area / count / (2.9 * dpr)); gl.uniform1f(u.far, 0); gl.uniform4f(u.lay, 0, 0, 1, 0); gl.drawArrays(gl.POINTS, 0, count);
    if (FAR) { gl.uniform1f(u.far, 1); gl.uniform1f(u.gain, g * BRIGHT * 0.55 * area / FAR / (2.9 * dpr)); gl.uniform2f(u.ext, extX * 1.5, extY * 1.5); gl.uniform4f(u.lay, 13.1, 7.7, 1.25, 2.6); gl.drawArrays(gl.POINTS, 0, FAR); }
    if (meet && meet.real && pair && pair.show > 0) {
      count = PAIR * Math.max(0.5, Math.min(1, quality * 1.1)) | 0; b = unitV * H * 0.5 * dpr * pair.size; two(0); gl.uniform1f(pairP.u.gain, g * PAIRLIT * (1 + 0.75 * pop) * b * b / count / (2.9 * dpr)); gl.drawArrays(gl.POINTS, 0, count);
    }
    gl.useProgram(dots.p); gl.bindVertexArray(dotS.v); gl.bindBuffer(gl.ARRAY_BUFFER, dotS.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, DV.subarray(0, dots_n * 7));
    gl.uniform1f(dots.u.gain, g * (hdr ? 1 : 0.8)); gl.uniform1f(dots.u.dpr, dpr); gl.drawArrays(gl.POINTS, 0, dots_n);
    gl.disable(gl.BLEND); gl.bindVertexArray(empty);
  }
  var BRIGHT = 0.155, PAIRLIT = 0.68, shownHud = 0;
  function gathered() {   /* the two readings, taken on a sample of the people as they stand on the map */
    var nx = 24, ny = 14, cells = new Float32Array(nx * ny), n = 0, i, h = 0, c = 0, p, g = 1.32471795724474602596;
    for (i = 1; i <= 2600; i++) { carry(((0.5 + i / g) % 1 - 0.5) * extX, ((0.5 + i / (g * g)) % 1 - 0.5) * extY, c4); screen(c4, s2); if (Math.abs(s2[0]) >= 1 || Math.abs(s2[1]) >= 1) continue; cells[((s2[1] + 1) / 2 * ny | 0) * nx + ((s2[0] + 1) / 2 * nx | 0)]++; n++; }
    if (!n) return;
    for (i = 0; i < nx * ny; i++) if (cells[i]) { p = cells[i] / n; h -= p * Math.log(p); if (p > 3 / (nx * ny)) c += p; }
    read(h / Math.log(nx * ny), c);
  }
  function sky(t, rise) {   /* past the ring: nothing but the sky within */
    var first = !skyOn, keep = hdr && !first ? Math.exp(-dt / 0.045) : 0;
    px += (tx - px) * (1 - Math.exp(-dt * 1.8)); py += (ty - py) * (1 - Math.exp(-dt * 1.8));
    skyOn = true; skyBuild(t, 1);
    bind(fill, T[0]); gl.bindVertexArray(empty);
    if (keep > 0) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, keep); gl.blendFunc(gl.ZERO, gl.CONSTANT_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    else { gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }
    skyPaint(1 - keep);
    compose(t, rise * (1 - 0.70 * sm((fall - LINE + 0.05) / 0.10)), 1);
  }

  var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  [[A, 4], [B, 2]].forEach(function (x, k) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, x[0], gl.STATIC_DRAW);
    gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, x[1], gl.FLOAT, false, 0, 0);
  });
  var empty = gl.createVertexArray();

  var W, H, dpr, T = [], sx, sy, cyn, unit, roll, descent = document.getElementById("descent"), fall = 0, dt = 0.016, quality = 1;
  function target(w, h) {
    var tex = gl.createTexture(), fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]
      .forEach(function (q) { gl.texParameteri(gl.TEXTURE_2D, q[0], q[1]); });
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex: tex, fb: fb, w: w, h: h };
  }
  function size() {
    var nw = cv.clientWidth, nh = cv.clientHeight;
    if (nw === W && nh === H) return;
    W = nw; H = nh; dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, small ? 2 : 1.75) * quality);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    T.forEach(function (x) { gl.deleteTexture(x.tex); gl.deleteFramebuffer(x.fb); });
    T = [target(cv.width, cv.height)];
    [4, 10, 26].forEach(function (k) { T.push(target(Math.max(2, cv.width / k | 0), Math.max(2, cv.height / k | 0))); T.push(target(Math.max(2, cv.width / k | 0), Math.max(2, cv.height / k | 0))); });
    unit = W < 760 ? Math.min(W * 0.56, H * 0.34) : Math.min(W * 0.335, H * 0.5);
    roll = W < 760 ? -0.92 : -0.07;
  }

  var px = 0, py = 0, tx = 0, ty = 0;
  window.addEventListener("pointermove", function (e) { tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; }, { passive: true });

  function bind(p, tgt) { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, tgt ? tgt.fb : null); gl.viewport(0, 0, tgt ? tgt.w : cv.width, tgt ? tgt.h : cv.height); }
  function tex(k, x, u) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x.tex); gl.uniform1i(u, k); }

  /* scrolling is the fall: the camera goes down into the dark body */
  function falling() {
    if (!descent || reduced) return 0;
    var b = descent.getBoundingClientRect(), run = b.height - window.innerHeight;
    return run > 0 ? Math.min(1, Math.max(0, -b.top / run)) : 0;
  }

  function mip(x, yes) {   /* single lights are averaged on the way down, so that none leaves a grid behind it */
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, x.tex); if (yes) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, yes ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
  }
  function compose(t, rise, dream) {
    var src = T[0];
    mip(src, dream);
    for (var k = 1; k < 7; k += 2) {
      bind(blur, T[k]); tex(0, src, blur.u.tex); gl.uniform2f(blur.u.px, (dream ? 1 : 1.3) / T[k].w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      bind(blur, T[k + 1]); tex(0, T[k], blur.u.tex); gl.uniform2f(blur.u.px, 0, (dream ? 1 : 1.3) / T[k].h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = T[k + 1]; mip(src, dream && k < 5);
    }
    bind(final, null);
    tex(0, T[0], final.u.s0); tex(1, T[2], final.u.s1); tex(2, T[4], final.u.s2); tex(3, T[6], final.u.s3);
    gl.uniform2f(final.u.scale, sx, sy); gl.uniform2f(final.u.centre, 0, cyn); gl.uniform1f(final.u.roll, roll); gl.uniform2f(final.u.res, cv.width, cv.height);
    gl.uniform1f(final.u.t, t); gl.uniform1f(final.u.calm, 1 - breath(t - 2.5)); gl.uniform1f(final.u.rise, rise);
    gl.uniform1f(final.u.dream, dream); 
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function draw(t, rise) {
    size();
    fall += (falling() - fall) * (on ? 1 - Math.exp(-dt * 9) : 1);
    var f = Math.min(1, fall / ZOOM), zoom = Math.pow(Math.hypot(W, H) / (2 * unit * SHADOW) * 1.12, f * f * (3 - 2 * f)), U = unit * zoom;
    sx = 2 * U / W; sy = 2 * U / H; cyn = (W < 760 ? 0.06 : 0.02) * (1 - f);
    shownHud = sm((fall - ZOOM - 0.02) / 0.06) * (1 - sm((fall - LINE + 0.12) / 0.07));
    if (descent) { descent.style.setProperty("--fall", fall.toFixed(4)); descent.style.setProperty("--hud", Math.max(1 - fall * 16, shownHud, 0).toFixed(3)); }
    if (f >= 1 && fall > ZOOM + 0.04) { sky(t, rise); return; }
    skyOn = false; if (rise > 0.02) pairMake(1500);
    var coming = sm((fall - ZOOM + 0.11) / 0.12);
    px += (tx - px) * (1 - Math.exp(-dt * 1.8)); py += (ty - py) * (1 - Math.exp(-dt * 1.8));
    var elev = ELEV + py * 0.10 + 0.018 * Math.sin(t * 0.07), yaw = px * 0.22;
    bind(points, T[0]); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 1 - sm((fall - ZOOM + 0.06) / 0.095)); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE); gl.bindVertexArray(vao);
    var u = points.u;
    gl.uniform1f(u.t, t); gl.uniform1f(u.elev, elev); gl.uniform1f(u.yaw, yaw); gl.uniform1f(u.dpr, dpr);
    gl.uniform2f(u.scale, sx, sy); gl.uniform2f(u.centre, 0, cyn); gl.uniform1f(u.roll, roll); gl.uniform1f(u.zoom, zoom);
    gl.uniform1f(u.gain, (small ? 0.40 : 0.25) * (hdr ? 1 : 0.7));
    gl.uniform1f(u.image, 0); gl.drawArrays(gl.POINTS, 0, N);
    gl.uniform1f(u.image, 1); gl.drawArrays(gl.POINTS, 0, N);
    if (coming > 0.003) { skyBuild(t, coming); skyPaint(coming); } else if (fell) fell.style.opacity = 0;
    gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    compose(t, rise, coming);
    if (here && fall <= ZOOM) {   /* a rare region: outside the ring, in front of the dark */
      var w = -1.02 + 0.10 * Math.sin(t * 0.045) + yaw, r = 2.05;
      var X = r * Math.cos(w), Y = r * Math.sin(w) * Math.sin(elev) - 0.10, c = Math.cos(roll), s = Math.sin(roll);
      var hx = X * c - Y * s, hy = X * s + Y * c;
      if (W < 760) { hx = -0.52 + 0.05 * Math.sin(t * 0.07); hy = -1.16 + 0.04 * Math.cos(t * 0.05); }
      here.style.transform = "translate(" + (W / 2 + hx * U).toFixed(1) + "px," + (H * (0.5 - cyn / 2) - hy * U).toFixed(1) + "px)";
      here.style.opacity = Math.min(1, Math.max(0, rise * 1.4 - 0.4)) * Math.max(0, 1 - fall * 16);
    }
  }

  var START = 9, on = true, t0 = null, last = 0, clock = START;
  if (reduced) { var still = function () { W = 0; draw(START, 1); }; still(); measure(START); window.addEventListener("resize", still); return; }
  if ("IntersectionObserver" in window) new IntersectionObserver(function (e) {
    var was = on; on = e[0].isIntersecting; if (on && !was) { last = 0; requestAnimationFrame(frame); }
  }).observe(cv);
  var shown = -1, slow = 0, seen = 0;
  function frame(ms) {
    if (!on) return;
    if (t0 === null) t0 = ms;
    if (last) {
      dt = Math.min(0.1, (ms - last) / 1000); clock += Math.min(0.05, dt); seen++;
      /* a machine that cannot hold 40 frames a second gets fewer pixels, the same sky */
      if (seen > 20 && quality > 0.55) { slow = dt > 0.025 ? slow + 1 : Math.max(0, slow - 1); if (slow > 24) { quality *= 0.8; slow = 0; seen = 0; W = 0; } }
    }
    last = ms;
    var rise = Math.min(1, (ms - t0) / 4200); rise = rise * rise * (3 - 2 * rise);
    draw(clock, rise);
    readings();
    requestAnimationFrame(frame);
  }
  function readings() { if (clock - shown > 0.5 || shown < 0) { shown = clock; if (fall < 0.2) measure(clock); else if (skyOn) gathered(); } }
  requestAnimationFrame(frame);

  /* no WebGL 2: the same field, held still */
  function flat() {
    var c = cv.getContext("2d"), k = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!c) return;
    cv.width = w * k; cv.height = h * k; c.scale(k, k);
    var un = w < 760 ? Math.min(w * 0.56, h * 0.34) : Math.min(w * 0.335, h * 0.5), tilt = w < 760 ? -0.92 : -0.07;
    c.fillStyle = "#000"; c.fillRect(0, 0, w, h); c.translate(w / 2, h * 0.49); c.rotate(-tilt); c.globalCompositeOperation = "lighter";
    for (var n = 0; n < 42000; n++) {
      var o = orbit(n, 15), x = o[0] * Math.cos(o[1]), z = o[0] * Math.sin(o[1]), y = z * Math.sin(ELEV), be = Math.hypot(x, y), far = Math.max(z, 0);
      var m = (be + Math.sqrt(be * be + 4 * 0.315 * far / (1 + 0.1 * far))) / 2 / be;
      if (z > 0 && be * m < SHADOW) continue;
      var lit = Math.min(1, 0.85 / (o[0] * o[0]) * Math.pow(1 / (1 + 0.42 * Math.pow(o[0], -0.5) * Math.cos(o[1])), 2.2));
      var q = Math.min(1, Math.max(0, (o[0] - 1) / 0.9)); c.fillStyle = "rgba(" + [255 - 29 * q, 236 - 78 * q, 212 - 124 * q].map(Math.round) + "," + lit.toFixed(2) + ")"; c.fillRect(x * m * un, -y * m * un, 1.1, 1.1);
    }
    c.strokeStyle = "rgba(255,226,190,.45)"; c.lineWidth = 1.4; c.beginPath(); c.arc(0, 0, SHADOW * un, 0, 6.2831853); c.stroke();
    measure(15);
  }
})();
