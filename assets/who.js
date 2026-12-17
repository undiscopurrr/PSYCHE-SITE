/* Who: the signals of the Collective Map gathered into one scarlet anemone.
   The approved photograph gives the flower its outline, its heart and its colours.
   The petals are drawn at the reader's own resolution: the photograph's shading, a
   surface with fine veins, the pale bloom of velvet seen from the side and one band
   of silk that slides with the light. The points come first: when the last of them is in
   its place the petals grow out of them. On the last scene the points leave the flower
   and take the Map's ring. Drawn on the reader's machine; nothing is sent. */
(function () {
  var cv = document.getElementById("presence");
  if (!cv) return;
  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = Math.min(window.innerWidth, window.innerHeight) < 620;
  var N = small ? 70000 : 190000, GRID = 72, GATHER = 2.4, LAND = 2.15, GROW = 1.4, BUD = [0.9, 4.1], GLOW = 0.9, SHINE = 2.3, HOLD = 0.6;   /* seconds: the points find their places; by LAND they are in them and the petals show; from bud to flower in one movement under both */
  var CX = 0.497, CY = 0.480, RAD = 408;   /* the flower's heart and reach, in its own photograph */
  var name = document.getElementById("who-name"), made = document.getElementById("who-made"), held_ = made && made.querySelector(".made-in");

  var io = "IntersectionObserver" in window && !reduced;
  if (io) {
    document.documentElement.classList.add("who-live");
    var see = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle("in", e.isIntersecting); }); }, { threshold: 0.45 });
    document.querySelectorAll(".deed, .made-in").forEach(function (d) { see.observe(d); });
    var seat = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) e.target.classList.add("in"); }); }, { threshold: 0.2 });
    document.querySelectorAll(".her, .seat, .seats .textlink").forEach(function (d) { seat.observe(d); });
  }

  var gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
  var img = new Image(), formImg = new Image(), foldImg = new Image(), heartImg = new Image();
  img.src = cv.getAttribute("data-seed");   /* the same photograph, small: where the points belong and what colour they are */
  var lost = false;
  /* no WebGL 2, or the graphics process went away: the flower's own photograph stands in */
  function photograph() {
    if (lost) return; lost = true;
    var d = document.createElement("div"); d.id = "presence"; d.className = "photo on"; d.setAttribute("aria-hidden", "true");
    d.style.backgroundImage = "linear-gradient(to bottom,rgba(0,0,0,0) 22%,#000 78%),linear-gradient(100deg,rgba(0,0,0,0) 38%,rgba(0,0,0,.86) 82%),url('" + cv.getAttribute("data-flower") + "')";
    cv.parentNode.replaceChild(d, cv);
    var fade = function () { d.style.opacity = Math.max(0.16, 1 - window.scrollY / window.innerHeight); };
    fade(); window.addEventListener("scroll", fade, { passive: true });
  }
  if (!gl) { photograph(); return; }
  formImg.src = cv.getAttribute("data-form"); foldImg.src = cv.getAttribute("data-fold"); heartImg.src = cv.getAttribute("data-heart");
  cv.addEventListener("webglcontextlost", photograph);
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

  /* the flower's form: a shallow cup that breathes, turned a little toward the reader */
  var form =
    "uniform sampler2D photo; uniform float t,yaw,pitch,bud; uniform vec2 scale,centre,light; uniform vec2 size;" +
    "vec3 form(vec2 uv,float lum){" +
    " vec2 q=vec2((uv.x-" + CX + ")*size.x,(" + CY + "-uv.y)*size.y)/" + RAD + ".;" +
    " float r=length(q), an=atan(q.y,q.x);" +
    " q*=1.+.013*sin(t*.42+an*3.)*smoothstep(.3,1.,r);" +
    " q*=1.-bud*(.05+.07*r);" +   /* closed a little, like a cup, and opening */
    " float z=.34*r*r+.10*(lum-.35)+.03*sin(t*.35+an*2.)*r*r+bud*.42*r*r;" +
    " vec3 p=vec3(q,z); float a=.05*sin(t*.06); p.xy=mat2(cos(a),sin(a),-sin(a),cos(a))*p.xy;" +
    " p=vec3(p.x*cos(yaw)+p.z*sin(yaw),p.y,p.z*cos(yaw)-p.x*sin(yaw));" +
    " p=vec3(p.x,p.y*cos(pitch)-p.z*sin(pitch),p.z*cos(pitch)+p.y*sin(pitch));" +
    " return p; }" +
    "float shine(vec3 p){ float d=dot(p.xy,light)+.25*p.z; return .035+1.0*pow(smoothstep(-.62,1.05,d),1.25); }";

  var petalFS =
    "in vec2 w; in float lit; out vec4 o; uniform sampler2D formT,foldT,heartT,noiseT; uniform vec2 size,light; uniform float body;" +
    "const float TAU=6.2831853, CX=" + CX + ", CY=" + CY + ", RAD=" + RAD + ".;" +
    "vec3 unfilm(vec3 y){ vec3 A=2.51-2.43*y, B=.03-.59*y; return (-B+sqrt(B*B+4.*A*.14*y))/(2.*A); }" +
    /* a vein: a level line of slow noise in (angle, radius), one screen pixel and a half wide whatever the size.
       x = how much of the line is here, yz = the slope of the small ridge it stands on */
    "vec3 vein(float n,float wd,float ht){ vec2 g=vec2(dFdx(n),dFdy(n)); float gl=max(length(g),1e-6), dv=abs(n-.5)/gl;" +
    " float b=exp(-dv*dv/(wd*wd)); return vec3(b, -sign(n-.5)*(g/gl)*(2.*dv/(wd*wd))*b*ht); }" +
    "void main(){" +
    " vec2 pp=w*size, q=vec2(pp.x-CX*size.x,CY*size.y-pp.y)/RAD; float r=length(q), a1=atan(q.y,q.x)/TAU;" +
    " float mpx=max(length(dFdx(pp)),length(dFdy(pp)));" +
    " vec3 F=texture(formT,w).rgb, G=texture(foldT,w).rgb;" +
    " float sb=F.b*2.-1., cb=G.r*2.-1., sdf=sign(sb)*sb*sb*40., inside=smoothstep(-.75*mpx,.75*mpx,sdf), cs=sign(cb)*cb*cb*48., occ=G.g, rs=(G.b*2.-1.)*48.;" +
    " if(sdf<-41.){ o=vec4(0.,0.,0.,1.); return; }" +   /* beyond the last of the halo there is nothing to work out */
    " float arc=TAU*max(r,.05)*RAD/mpx, rimfade=smoothstep(0.,14.,sdf);" +
    " float wob=.0050*sin(TAU*(a1*2.+r*.70+.13))+.0030*sin(TAU*(a1*5.-r*1.10+.41))+.0015*sin(TAU*(a1*11.+r*1.9+.2));" +
    /* veins fan out from the foot of the petal, part and join; between them the nap of the cloth */
    " vec3 v1=vein(textureLod(noiseT,vec2((a1+wob)*1.,r*.0075+.31),0.).r,1.15,.50);" +
    " vec3 v2=vein(textureLod(noiseT,vec2((a1+wob*1.6)*3.,r*.0130+.67),0.).g,.80,.26);" +
    " float fade2=smoothstep(900.,2200.,arc); v2*=fade2;" +
    " float nap=textureLod(noiseT,vec2((a1+wob)*12.,r*.070+.57),max(0.,log2(3072./arc))).g;" +
    " float grain=textureLod(noiseT,pp/97.,max(0.,log2(mpx/.38))).r;" +
    " vec2 nm=F.rg*2.-1.; nm.y=-nm.y; vec2 gv=(v1.yz+v2.yz)*rimfade+vec2(-q.y,q.x)/max(r,1e-4)*(nap-.5)*.10*rimfade;" +
    " vec3 N=normalize(vec3(nm*1.5+gv,1.)), L=normalize(vec3(light,.62)), Hh=normalize(L+vec3(0.,0.,1.));" +
    " float ndl=dot(N,L), dif=smoothstep(-.55,.95,ndl);" +
    " vec3 T=vec3(q/max(r,1e-4),0.); T=normalize(T-N*dot(T,N)); float th=dot(T,Hh);" +
    " float silk=pow(max(0.,1.-th*th),64.)*smoothstep(-.05,.5,ndl)*(.35+1.3*nap*nap), spec=pow(max(dot(N,Hh),0.),70.), graze=pow(clamp(1.-N.z,0.,1.),1.5);" +
    /* one petal over the next: a clean line, the shadow of the upper petal under it, light on its lip */
    " float low=smoothstep(.7*mpx,-.7*mpx,cs), shade=occ*low, open=1.-.85*shade, lip=(1.-low)*exp(-max(cs,0.)/(1.0+mpx));" +
    " float K=pow(min(lit,1.),.70), deep=mix(.62,1.,smoothstep(.16,.33,r));" +
    /* the petal's two colours: scarlet, and the white at its foot, combed into the red along the veins */
    " float f1=textureLod(noiseT,vec2(a1*5.,.37),max(0.,log2(1280./arc))).r, f2=textureLod(noiseT,vec2(a1*16.+.3,.71),max(0.,log2(4096./arc))).g;" +
    " float re=rs+5.-17.*f1*f1*f1-6.*f2+3.*v1.x, wf=smoothstep(2.4,-2.4,re);" +
    " wf=clamp(wf+.40*exp(-max(re,0.)/7.)*(1.-wf),0.,1.);" +
    " vec3 red=mix(vec3(.47,.0,.040),vec3(.900,.014,.090),dif)*(1.-.30*v1.x-.15*v2.x)*(.93+.10*nap+.06*(grain-.5));" +
    " vec3 wht=vec3(.995,.984,.972)*mix(.88,1.,dif); wht=mix(wht,wht*vec3(.84,.79,.84),.50*v1.x+.28*v2.x)*(.98+.04*nap);" +
    " vec3 d=mix(red,wht,wf)*(1.-.84*shade)*deep;" +
    " vec3 hi=mix(vec3(1.,.30,.34),vec3(1.,.97,.95),wf);" +
    " d+=hi*silk*.34*open*deep;" +
    " d+=hi*spec*.42*open*deep;" +
    " d+=mix(vec3(1.,.20,.27),vec3(.9,.9,1.),wf)*graze*.50*(.30+.70*clamp(ndl+.45,0.,1.))*open*deep;" +
    " d+=hi*lip*.34*clamp(.45+ndl,0.,1.)*deep;" +
    " d+=vec3(1.,.72,.70)*exp(-max(re,0.)/16.)*.085*(1.-wf)*open;" +
    " d*=mix(K,mix(K,1.,.46),wf);" +
    " d=min(d*texture(heartT,(pp-vec2(CX,CY)*size)/340.+.5).rgb,vec3(.985));" +
    " vec2 e=vec2(dFdx(sdf),dFdy(sdf)); e=-e/max(length(e),1e-5); float out_=max(-sdf,0.);" +
    " vec3 halo=(vec3(1.,.10,.16)*exp(-out_/6.)*.30+vec3(1.,.30,.45)*exp(-out_/22.)*.08)*(.55+.45*dot(e,light))*K*smoothstep(40.,28.,out_);" +
    " o=vec4((unfilm(pow(d,vec3(1.15)))*inside+halo*(1.-inside))*body,1.); }";
  var petals = prog(
    "layout(location=0) in vec2 uv; " + form + " out vec2 w; out float lit;" +
    "void main(){ vec4 c=textureLod(photo,uv,2.2); vec3 p=form(uv,dot(c.rgb,vec3(.3,.5,.2))); w=uv; lit=shine(p);" +
    " gl_Position=vec4(p.xy/(1.-.16*p.z)*scale+centre,0.,1.); }", petalFS);
  /* the same petals laid out flat: from here each point takes the colour and the light the flower will have at its place */
  var spread = prog("layout(location=0) in vec2 uv; " + form + " out vec2 w; out float lit;" +
    "void main(){ vec4 c=textureLod(photo,uv,2.2); vec3 p=form(uv,dot(c.rgb,vec3(.3,.5,.2))); w=uv; lit=shine(p);" +
    " gl_Position=vec4(uv*2.-1.,0.,1.); }", petalFS);

  var points = prog(
    "layout(location=0) in vec2 uv; layout(location=1) in vec4 b; " + form +
    "uniform float rise,leave,gain,dpr,ringR,held,carry; uniform sampler2D skin; out vec3 col;" +
    "const float TAU=6.2831853;" +
    "void main(){" +
    " vec4 c=textureLod(photo,uv,0.); c.rgb/=max(c.a,.004); float lum=dot(c.rgb,vec3(.3,.5,.2)); vec3 p=form(uv,lum);" +
    " vec2 f=p.xy/(1.-.16*p.z);" +
    " float k=pow(max(rise*1.45-b.x*.45,0.),1.5)*7.5; k=1.-(1.+k)*exp(-k);" +
    " float a0=b.y*TAU+(1.-k)*1.9, r0=.9+3.1*b.z; vec2 s=vec2(cos(a0),sin(a0)*.42)*r0;" +
    " vec2 q=mix(s,f,k);" +
    " float m=clamp(leave*1.5-b.x*.5,0.,1.); m=m*m*(3.-2.*m);" +
    " float a1=b.y*TAU+t*.055*(1.+.5*b.z)+(1.-m)*-1.2, g=(b.z+b.w-1.); float r1=ringR*(1.+.045*g+.16*pow(b.x,9.));" +
    " vec2 ring=vec2(cos(a1),sin(a1))*r1;" +
    " q=mix(q,ring,m); q*=1.+.35*sin(m*3.14159)*(b.w-.35);" +
    " vec3 cl=pow(c.rgb,vec3(1.9))*mix(1.6,shine(p)*1.25,k);" +
    " vec3 own=textureLod(skin,uv,1.2).rgb; own=max(own,vec3(0.)); float hot=smoothstep(.25,.75,1.-max(own.g,own.b)/max(own.r,.001)); own.gb*=1.-vec2(.84,.55)*hot; own+=vec3(.010,.009,.020)*(1.-hot);" +   /* grain on grain is brighter than cloth: the red is kept from turning pink */
    " cl=mix(vec3(.95,.72,.48)*.5,cl,k); own=mix(vec3(.30,.10,.07),own,k*k);" +
    " float beam=.35+.65*pow(.5-.5*cos(a1-2.5),1.6);" +
    " vec3 rc=mix(vec3(1.,.90,.78),vec3(1.,.14,.20),step(.80,b.w))*beam*.75;" +
    " cl=mix(cl,rc,m);" +
    " float tw=.72+.28*sin(t*(1.+b.z*1.7)+b.y*60.);" +
    " col=(cl*gain+own*carry)*tw*(.5+b.w);" +
    " gl_Position=vec4(q*scale+centre,0.,1.); gl_PointSize=dpr*(1.0+.9*b.z)*(1.+1.05*held*k); }",
    "in vec3 col; out vec4 o; void main(){ vec2 d=gl_PointCoord-.5; o=vec4(col*smoothstep(.5,.06,length(d)),1.); }");

  var quadVS = "out vec2 uv; void main(){ vec2 p=vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv=p; gl_Position=vec4(p*2.-1.,0.,1.); }";
  var blur = prog(quadVS,
    "in vec2 uv; out vec4 o; uniform sampler2D tex; uniform vec2 px;" +
    "void main(){ vec3 c=texture(tex,uv).rgb*.2270;" +
    " c+=(texture(tex,uv+px*1.3846).rgb+texture(tex,uv-px*1.3846).rgb)*.3162;" +
    " c+=(texture(tex,uv+px*3.2308).rgb+texture(tex,uv-px*3.2308).rgb)*.0703; o=vec4(c,1.); }");
  var final = prog(quadVS,
    "in vec2 uv; out vec4 o; uniform sampler2D s0,s1,s2,s3; uniform vec2 res; uniform float t,level,floor_;" +
    "float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }" +
    "void main(){ vec3 c=texture(s0,uv).rgb+texture(s1,uv).rgb*.07+texture(s2,uv).rgb*.06+texture(s3,uv).rgb*.09;" +
    " c*=level*mix(1.,.16+.84*smoothstep(.06,.60,uv.y),floor_); c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./1.15));" +
    " c+=(h(uv*res+fract(t)*61.)-.5)*.014; o=vec4(c,1.); }");

  var W, H, dpr, T = [], unit, quality = 1;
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
    [4, 10, 26].forEach(function (k) { for (var j = 0; j < 2; j++) T.push(target(Math.max(2, cv.width / k | 0), Math.max(2, cv.height / k | 0))); });
    unit = W < 760 ? Math.min(W * 0.84, H * 0.42) : H * 0.64;
  }
  function bind(p, tgt) { gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, tgt ? tgt.fb : null); gl.viewport(0, 0, tgt ? tgt.w : cv.width, tgt ? tgt.h : cv.height); }
  function tex(k, x, u) { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(u, k); }

  var px = 0, py = 0, tx = 0, ty = 0, dim = 1, leave = 0, near = 0, photo, formT, foldT, heartT, noiseT, skin, petal = 0, bud = 0, pointVAO, meshVAO, meshN, empty, iw, ih;
  window.addEventListener("pointermove", function (e) { tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; }, { passive: true });

  function build() {
    var sw = img.naturalWidth, sh = img.naturalHeight; iw = 902; ih = 836;   /* the flower is measured in its own photograph */
    var c = document.createElement("canvas"); c.width = sw; c.height = sh;
    var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0);
    var d = x.getImageData(0, 0, sw, sh).data;
    /* weighted by its own opacity, so that averages near the rim count the petal and not the void */
    var pm = new Uint8Array(d.length);
    for (var q = 0; q < d.length; q += 4) { var al = d[q + 3] / 255; pm[q] = d[q] * al + 0.5; pm[q + 1] = d[q + 1] * al + 0.5; pm[q + 2] = d[q + 2] * al + 0.5; pm[q + 3] = d[q + 3]; }
    photo = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, photo);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, pm); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    var data = function (im) {
      var x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return x;
    };
    formT = data(formImg); foldT = data(foldImg); heartT = data(heartImg);
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    var seed = 20261011;
    var rnd = function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    var nb = new Uint8Array(256 * 256 * 4);
    for (var z = 0; z < nb.length; z++) nb[z] = rnd() * 256;
    noiseT = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, noiseT);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, nb); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    var P = new Float32Array(N * 2), B = new Float32Array(N * 4), k = 0, guard = N * 60;
    while (k < N && guard--) {
      var u = rnd(), v = rnd(), o = ((v * sh | 0) * sw + (u * sw | 0)) * 4;
      var l = (d[o] * 0.3 + d[o + 1] * 0.5 + d[o + 2] * 0.2) / 255;
      if (d[o + 3] < 200 || rnd() > 0.5 + Math.max(l, 0.34)) continue;   /* never thinner where the old photograph was dark: that left a black patch beside a petal's edge */
      P[k * 2] = u; P[k * 2 + 1] = v;
      B[k * 4] = rnd(); B[k * 4 + 1] = rnd(); B[k * 4 + 2] = rnd(); B[k * 4 + 3] = rnd(); k++;
    }
    var attach = function (list) {
      var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      list.forEach(function (a, i) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a[0], gl.STATIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, a[1], gl.FLOAT, false, 0, 0); });
      return vao;
    };
    pointVAO = attach([[P, 2], [B, 4]]);
    var M = [], g = GRID;
    for (var i = 0; i < g; i++) for (var j = 0; j < g; j++) {
      var a = i / g, b = j / g, e = (i + 1) / g, f = (j + 1) / g;
      M.push(a, b, e, b, a, f, e, b, e, f, a, f);
    }
    meshVAO = attach([[new Float32Array(M), 2]]); meshN = M.length / 2; empty = gl.createVertexArray();
    var S = target(1024, 949), la = 2.15 + 0.42 * Math.sin(0.27), u = spread.u; skin = S.tex;
    gl.useProgram(spread.p); gl.bindFramebuffer(gl.FRAMEBUFFER, S.fb); gl.viewport(0, 0, S.w, S.h); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    tex(0, photo, u.photo); tex(1, formT, u.formT); tex(2, foldT, u.foldT); tex(3, noiseT, u.noiseT); tex(4, heartT, u.heartT);
    gl.uniform1f(u.t, 3); gl.uniform1f(u.bud, 0); gl.uniform1f(u.yaw, 0.016); gl.uniform1f(u.pitch, -0.10); gl.uniform2f(u.light, Math.cos(la), Math.sin(la)); gl.uniform2f(u.size, iw, ih); gl.uniform1f(u.body, 1);
    gl.bindVertexArray(meshVAO); gl.drawArrays(gl.TRIANGLES, 0, meshN); gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, skin); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  function want() {   /* what the scroll asks for: how bright, and how far into the ring */
    var h = window.innerHeight, a = name ? name.getBoundingClientRect() : { bottom: h }, b = made ? made.getBoundingClientRect() : { top: h * 9 };
    var gone = Math.min(1, Math.max(0, 1 - a.bottom / h)), come = Math.min(1, Math.max(0, (h * 1.05 - b.top) / (h * 0.95)));
    var way = made ? window.scrollY / Math.max(1, window.scrollY + b.top) : 0;
    /* once the last lines let go of the screen, the ring goes up with them */
    var c = held_ ? held_.getBoundingClientRect() : null, up = c ? Math.max(0, 1 - (c.top + c.bottom) / h) : 0;
    return [1 - 0.88 * Math.min(1, gone * 1.5), come, Math.min(1, Math.max(0, way)), up];
  }

  var away = false;
  function draw(t, rise, dt) {
    size();
    var w = want(), e = 1 - Math.exp(-dt * 7);
    dim += (w[0] - dim) * e; leave += (w[1] - leave) * e; near += ((w[2] || 0) - near) * e;
    if (w[3] > 2.3 && leave > 0.98) { if (!away) { away = true; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); } return; }
    away = false;
    px += (tx - px) * (1 - Math.exp(-dt * 2)); py += (ty - py) * (1 - Math.exp(-dt * 2));
    var yaw = px * 0.34 + 0.05 * Math.sin(t * 0.11), pitch = -0.10 + py * 0.22, la = 2.15 + 0.42 * Math.sin(t * 0.09) - px * 0.9;
    var lit = dim + (1 - dim) * leave, z = 1 + 0.7 * near * near, s = [2 * unit * z / W, 2 * unit * z / H], cy = 0.20 * (1 - leave) + w[3] * leave;
    var common = function (u) {
      tex(0, photo, u.photo); gl.uniform1f(u.t, t); gl.uniform1f(u.bud, bud); gl.uniform1f(u.yaw, yaw); gl.uniform1f(u.pitch, pitch);
      gl.uniform2f(u.scale, s[0], s[1]); gl.uniform2f(u.centre, 0, cy); gl.uniform2f(u.light, Math.cos(la), Math.sin(la)); gl.uniform2f(u.size, iw, ih);
    };
    bind(petals, T[0]); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    var body = petal * petal * (3 - 2 * petal) * Math.max(0, 1 - leave * 2.6), held = (1 - leave) * Math.pow(1 - petal * petal * (3 - 2 * petal), HOLD), land = Math.pow(Math.min(1, Math.max(0, (rise - 0.40) / 0.55)), 1.5);
    if (body > 0.001) { common(petals.u); tex(1, formT, petals.u.formT); tex(2, foldT, petals.u.foldT); tex(3, noiseT, petals.u.noiseT); tex(4, heartT, petals.u.heartT); gl.uniform1f(petals.u.body, body); gl.bindVertexArray(meshVAO); gl.drawArrays(gl.TRIANGLES, 0, meshN); }
    gl.useProgram(points.p); common(points.u);
    gl.uniform1f(points.u.rise, rise); gl.uniform1f(points.u.leave, leave); gl.uniform1f(points.u.dpr, dpr);
    gl.uniform1f(points.u.ringR, H * 0.425 / (unit * z)); gl.uniform1f(points.u.gain, (small ? 0.60 : 0.46) * (hdr ? 1 : 0.7) * (1 - 0.94 * body) * Math.pow(petal, 4)); gl.uniform1f(points.u.carry, held * (GLOW + SHINE * land) * Math.max(0.3, Math.min(2, unit * unit / 331776 * 190000 / N))); tex(5, skin, points.u.skin); gl.uniform1f(points.u.held, held);
    gl.bindVertexArray(pointVAO); gl.drawArrays(gl.POINTS, 0, N);
    gl.disable(gl.BLEND); gl.bindVertexArray(empty);
    var src = T[0];
    for (var k = 1; k < 7; k += 2) {
      bind(blur, T[k]); tex(0, src.tex, blur.u.tex); gl.uniform2f(blur.u.px, 1.3 / T[k].w, 0); gl.drawArrays(gl.TRIANGLES, 0, 3);
      bind(blur, T[k + 1]); tex(0, T[k].tex, blur.u.tex); gl.uniform2f(blur.u.px, 0, 1.3 / T[k].h); gl.drawArrays(gl.TRIANGLES, 0, 3);
      src = T[k + 1];
    }
    bind(final, null);
    tex(0, T[0].tex, final.u.s0); tex(1, T[2].tex, final.u.s1); tex(2, T[4].tex, final.u.s2); tex(3, T[6].tex, final.u.s3);
    gl.uniform2f(final.u.res, cv.width, cv.height); gl.uniform1f(final.u.t, t); gl.uniform1f(final.u.level, lit * Math.min(1, t / 0.9)); gl.uniform1f(final.u.floor_, (1 - leave) * Math.min(1, rise));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* the whole opening as one curve of time: g seconds after the curtain */
  function stage(g) {
    var x = Math.min(1, Math.max(0, (g - BUD[0]) / (BUD[1] - BUD[0]))); petal = Math.min(1, Math.max(0, (g - LAND) / GROW));
    bud = 1 - x * x * x * (x * (6 * x - 15) + 10); return Math.min(2, g / GATHER);
  }
  function start() {
    build();
    if (reduced) {
      cv.classList.add("on");
      var still = function () { W = 0; draw(6, stage(99), 9); };
      still(); window.addEventListener("resize", still); window.addEventListener("scroll", function () { draw(6, stage(99), 9); }, { passive: true }); return;
    }
    var t0 = null, last = 0, clock = 0, slow = 0, seen = 0, held = false;
    /* everything is built, drawn once and compiled behind the dark; the curtain goes up when the machine runs evenly */
    var calm = 0, before = 0, tries = 0;
    (function ready(ms) {
      if (held || lost) return;
      if (ms !== undefined) {
        if (tries < 2) draw(6 + tries * 0.1, stage(tries ? 99 : 2), 0.016);
        else if (tries === 2) {   /* how long one whole flower takes here decides how many pixels it gets, before anyone sees it */
          var b4 = new Uint8Array(4), c0, c1; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b4); c0 = performance.now(); for (var q4 = 0; q4 < 4; q4++) draw(6.2 + q4 * 0.1, stage(LAND + 0.15), 0.016); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b4);
          c1 = (performance.now() - c0) / 4; if (c1 > 5) { quality = Math.max(0.6, Math.sqrt(5 / c1)); W = 0; draw(6.6, stage(99), 0.016); }
        }
        calm = before && ms - before < 22 ? calm + 1 : 0; before = ms; tries++;
      }
      if (tries > 4 && calm >= 4 || tries > 40) { petal = 0; cv.classList.add("on"); frame(); return; }
      requestAnimationFrame(ready);
    })();
    function frame(ms) {
      if (held || lost) return;
      if (ms !== undefined) {
        if (t0 === null) t0 = ms;
        var dt = last ? Math.min(0.1, (ms - last) / 1000) : 0.016; clock += Math.min(0.05, dt); seen++;
        if (seen > 20 && quality > 0.55) { slow = clock < 9 ? 0 : dt > 0.030 ? slow + 1 : Math.max(0, slow - 1); if (slow > 60) { quality *= 0.8; slow = 0; seen = 0; W = 0; } }
        last = ms; draw(clock, stage(clock), dt);
      }
      requestAnimationFrame(frame);
    }
  }
  var waiting = 4, begun = false;
  [img, formImg, foldImg, heartImg].forEach(function (im) {
    var one = function () { if (--waiting === 0 && !begun) { begun = true; start(); } };
    var ok = function () { if (im.decode) im.decode().then(one, one); else one(); };
    if (im.complete && im.naturalWidth) ok(); else { im.onload = ok; im.onerror = photograph; }
  });
})();
