// The laptop's water, drawn on the graphics chip: the tank that drains as the
// timer, and the wave that breaks over the screen at each new round. The same
// wave shape is worked out here in plain numbers so fish stay under it.
const WAVES = [ // wavelength in px, share of the height, phase
  [940, 1, 0], [-560, .55, 1.7], [330, .34, 4.1], [-190, .17, 2.6], [104, .08, 5.2],
].map(([l, w, p]) => { const k = Math.PI * 2 / Math.abs(l); return [k, w, p, Math.sign(l) * 10.5 * Math.sqrt(k)]; }); // longer waves travel faster
const TOTAL = WAVES.reduce((a, w) => a + w[1], 0);

// Height of the surface above its resting line. Real waves have narrow crests
// and wide troughs, which exp(sin) gives and a plain sine does not.
export function swell(x, t) {
  let h = 0;
  for (const [k, w, p, v] of WAVES) h += w * (Math.exp(Math.sin(k * x - v * t + p) - 1) - .4658);
  return h / TOTAL * 2.2;
}
const f = n => n.toFixed(5);
const GLSL = `precision highp float;
uniform vec2 size; uniform float scale, t; uniform sampler2D grain; // red: random dots; green: a cell pattern
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), u = fract(p); u = u*u*(3.-2.*u); return texture2D(grain, (i + u + .5)/256.).r; }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a*noise(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 7.; a *= .5; } return s; }
float swell(float x, float t){ float h = 0.;
${WAVES.map(([k, w, p, v]) => `  h += ${f(w)} * (exp(sin(${f(k)}*x - ${f(v)}*t + ${f(p)}) - 1.) - .4658);`).join('\n')}
  return h / ${f(TOTAL)} * 2.2; }
// Light focused by the surface into a drifting net of bright lines.
float net(vec2 p, float t){ p += .22*vec2(noise(p*.9 + t*.31), noise(p*.9 + 40. - t*.27)); return texture2D(grain, p/16.).g; }
float caustic(vec2 p, float t){ p += .25*vec2(noise(p*1.3+t*.2), noise(p*1.3-t*.17));
  return pow(min(net(p + t*.05, t), net(p*1.27 + 4.3 - t*.06, t*1.13)), 1.6) * 3.2; }
`;

const SEA = GLSL + `
uniform float line, amp, chop, red, kick; uniform vec3 c0, c1, c2, ray; uniform float sun, wet, hunt, blood, vortex; uniform vec2 prey;
void main(){
  vec2 p = vec2(gl_FragCoord.x, size.y*scale - gl_FragCoord.y) / scale;
  float H = size.y, y = p.y / H;
  float off = (p.x - size.x*.5) / (size.x*.045);
  float dip = vortex*H*.95 / (1. + off*off); // a whirlpool pulls the surface down
  float top = line - swell(p.x, t)*amp + dip;
  float lean = 16. + amp*.5; // the camera sits a little above the waterline
  float back = top - lean*(1.-vortex*.6)*(.75 + .35*swell(p.x*.8 + 300., t*.9));
  vec3 tint = mix(ray, vec3(1.,.34,.3), red);
  vec3 sea, col;

  // Under water: light fades and loses its warmth with depth.
  float d = max(0., p.y - top) / H;
  sea = mix(c0*1.12, c1, smoothstep(0., .5, y*.55 + d*.5));
  sea = mix(sea, c2, smoothstep(.4, 1.05, y*.6 + d*.42));
  vec2 s = vec2(p.x - size.x*.36, p.y + H*.62); // sun above the frame
  float a = atan(s.x, s.y);
  float ray = noise(vec2(a*13. + t*.10, t*.13)) * noise(vec2(a*29. - t*.16, t*.09 + 9.)) * 1.7
            + .5*noise(vec2(a*61. + t*.2, 3.))*noise(vec2(a*17. - t*.07, 5.));
  sea += tint * ray*ray * .34 * exp(-d*2.1) * (1. - smoothstep(.2, 1.25, abs(a)));
  sea += tint * .10 * exp(-length((p - vec2(size.x*.36, top)) / vec2(size.x*.42, H*.5)) * 1.7);
  sea += tint * sun * (1.-red) * .42 * exp(-length((p - vec2(size.x*.36, top + H*.02)) / vec2(size.x*.30, H*.30)) * 1.9);
  sea *= .94 + .12*fbm(p/H*2.2 + vec2(t*.03, -t*.02)); // slow murk
  // The surface seen from below: stretched, shifting patches of sky.
  float q = (p.y - top) / (H*.16);
  if (q > 0. && q < 1.) {
    float far = 1./(q + .16);
    float sky = fbm(vec2((p.x - size.x*.36)/H*2.2*far*.5, far*1.4 + t*.35) + vec2(t*.12, 0.));
    sea += tint * smoothstep(.46, .74, sky) * .26 * (1.-q)*(1.-q);
  }
  // Sand, with the light net playing over it.
  float edge = H*(.895 + .016*fbm(vec2(p.x/H*2.4, 1.)));
  if (p.y > edge) {
    float z = (p.y - edge) / (H*.11); vec2 g = vec2((p.x - size.x*.5)/H*(3.4 - z*1.5), z*2.1);
    vec3 sand = mix(c1*1.05, c0*vec3(1.15,1.02,.9), .3 + .35*fbm(g*3.)) * (.82 + .3*hash(floor(p*.55)));
    sand *= .8 + .3*sin(g.y*17. + fbm(g*2.)*7.)*.35 + .1;
    sand += tint * caustic(g*2.6, t*1.1) * .30 * exp(-d*.9);
    sea = mix(sea, sand, smoothstep(0., .3, z) * .62);
  }
  if (vortex > .01) { // the funnel's walls, streaked round and down
    float wall = exp(-abs(off)*.55) * smoothstep(0., .12, d);
    float turn = sin(p.y/H*34. - t*13. + off*2.6 + fbm(vec2(off*1.5, p.y/H*6. - t*3.))*5.);
    sea += tint * (.5 + .5*turn) * wall * vortex * .30;
    sea *= 1. - .35*vortex*exp(-off*off*.5);
  }
  if (blood > .01) { // spreading out from the fish, in clouds
    vec2 b = (p - prey)/H; b.y *= .85;
    float cloud = fbm(b*3.2 + vec2(t*.10, -t*.13)) + .5*fbm(b*8. - vec2(t*.12, t*.05));
    float m = smoothstep(-.05, .42, blood - length(b) + (cloud - .72)*.85);
    float lum = dot(sea, vec3(.3, .5, .2));
    sea = mix(sea, vec3(.52, .015, .02)*(.35 + lum*2.2) + vec3(.05, 0., 0.), m*.94);
  }
  sea += tint * caustic(p/H*vec2(5.5, 8.) + vec2(t*.05, 0.), t*.9) * .05 * exp(-d*3.2);

  // Above it: a dim room.
  vec3 air = mix(vec3(.012,.06,.075), vec3(.02,.115,.135), smoothstep(-.1, 1., y)) * mix(vec3(1), vec3(2.2,.35,.4), red);
  air = mix(air, mix(vec3(.035,.06,.10), vec3(.40,.27,.23), pow(clamp(p.y/max(1., back), 0., 1.), 2.2)) + .03*fbm(p/H*vec2(2., 9.)), hunt); // dusk over open sea
  col = air + tint*.05*exp(-abs(p.y - back)/(H*.09)); // glow off the water

  if (p.y > back) { // the top of the water, running away from us
    float z = clamp((p.y - back) / max(1., top - back), 0., 1.);
    float n = fbm(vec2(p.x*.012 + t*.25, z*2.2 - t*.5)), g = noise(vec2(p.x*.05 - t*.8, z*5. + t*1.6));
    vec3 sheet = mix(c0*.75, c0*1.35, n);
    sheet += tint * (pow(max(0., n + g*.35 - .52), 2.) * 5. + .1*(1.-z));
    col = mix(col, sheet, smoothstep(0., 1.5, p.y - back) * .92);
  }
  // Glass the water has just left: a wet film, and drops running down it.
  float up = (back - p.y) / H;
  if (up > 0. && hunt < .5) {
    float film = exp(-up*7.) * wet;
    float run = noise(vec2(p.x*.045, 3.)) * noise(vec2(p.x*.16, p.y*.006 - t*.35));
    col += tint * film * (.035 + .16*smoothstep(.42, .8, run));
    vec2 cell = vec2(p.x/15., p.y/24. + t*(.10 + .25*hash(vec2(floor(p.x/15.), 7.))));
    vec2 id = floor(cell), q2 = fract(cell) - .5 - .28*(vec2(hash(id), hash(id + 9.)) - .5);
    float bead = 1. - smoothstep(.10, .20, length(q2*vec2(1., 1.5))*(1.5 - hash(id + 4.)*.5));
    bead *= step(.80, hash(id + 2.)) * film;
    col += tint * bead * (.10 + .5*smoothstep(.02, -.12, q2.y + q2.x*.4));
  }
  float px = 1.1/scale;
  float in_ = smoothstep(-px, px, p.y - top);
  float e = p.y - top;
  // Light comes through the thin tops of the waves.
  sea += tint * .20 * max(0., swell(p.x, t)) * exp(-max(e, 0.)/(H*.05));
  col = mix(col, sea, in_);
  // Water climbs the glass a little: dark under the lip, a fine bright edge on it.
  float shine = .45 + .55*noise(vec2(p.x*.013 - t*.5, t*.3));
  col *= 1. - .30*exp(-(e - 6.)*(e - 6.)/22.) * in_;
  col += tint * (.75*shine*exp(-e*e/(1.6*px*px)) + .13*exp(-max(e, 0.)/11.)*in_);
  // Foam: a ragged line along the crest, lace trailing under it, both finer
  // than a pixel is wide at their edges, so they never look like blocks.
  float rough = clamp(chop*.95 + kick*.30, 0., 1.);
  if (rough > .01 && p.y > back - 4.) {
    vec2 g = vec2(p.x*.011 - t*.22, e*.016);
    float n1 = fbm(g*2.3 + vec2(0., t*.12)), n2 = fbm(vec2(p.x*.075 - t*.9, e*.09 + t*.35));
    float lace = 1. - smoothstep(.10, .34, texture2D(grain, (vec2(p.x*.050 - t*.8, e*.075 - t*.10) + n1*2.4)/16.).g + .10);
    lace = 1. - lace;
    float reach = (8. + 26.*rough) * (.45 + 1.1*n1);
    float line_ = exp(-pow(abs(e - 2.)/(3. + 9.*rough*n2), 1.5));
    float trail = smoothstep(.25, .85, lace) * exp(-max(e, 0.)/reach) * smoothstep(.34, .62, n1 + .22*exp(-max(e, 0.)/12.)) * step(0., e + 3.);
    float sheetFoam = smoothstep(.5, .75, n2 + .2*n1) * .55 * (1. - in_);
    float foam = clamp((line_*(.55 + .6*n2) + trail*(.25 + .6*n2) + sheetFoam) * smoothstep(0., .5, rough), 0., 1.);
    vec3 white = mix(vec3(.80,.90,.90), vec3(1.), n2) * mix(vec3(1.), vec3(1.,.66,.62), red);
    col = mix(col, white, foam*.88);
  }

  vec2 v = p/size - .5; col *= 1. - dot(v, v)*.42; // lens falloff
  col += (hash(gl_FragCoord.xy + fract(t)) - .5) / 160.; // no banding
  gl_FragColor = vec4(col, 1.);
}`;

const SURGE = GLSL + `
uniform float rush, drain;
void main(){
  vec2 p = gl_FragCoord.xy / (size.y*scale); // y up, 0 to 1
  float wide = size.x/size.y;
  float n = fbm(p*vec2(4., 5.) + vec2(-t*1.2, -t*.5)), fine = fbm(p*17. + vec2(-t*3., t*1.4));
  // A breaker: hollow face, lip thrown forward, coming in from the left.
  float x = mix(-.75, wide + .75, rush);
  float curl = .52*pow(p.y, 2.6) - .30*sin(3.14159*min(p.y*1.08, 1.)) * (1. - .3*rush);
  float front = x + curl + (n - .5)*.10 + (fine - .5)*.075 + (noise(p*70. + vec2(-t*9., t*3.)) - .5)*.022;
  float behind = front - p.x;                 // how far inside the water we are
  float crest = .74 + behind*.85 + (n - .5)*.12;
  float level = mix(1.35, -.22, drain) + swell(p.x*size.y, t*1.5)*.045*(1.+drain) + (n-.5)*.05;
  float inside = min(min(behind, (crest - p.y)*.8), level - p.y);
  float a = smoothstep(0., .008, inside);

  // Water: thin at the lip, so light comes through; dark in its body.
  float thick = clamp(behind*1.1, 0., 1.);
  vec3 col = mix(vec3(.24,.74,.70), vec3(.045,.36,.40), smoothstep(0., .5, thick));
  col = mix(col, vec3(.015,.17,.21), smoothstep(.3, 1., thick) * (1. - p.y*.55));
  // Streaks pulled up the face as it steepens.
  vec2 g = vec2((p.x - x - curl)*7., p.y*1.5 - t*.55);
  float pull = fbm(vec2(g.x + .7*fbm(g*1.6), g.y));
  col += vec3(.45,.85,.8) * pow(pull, 3.) * mix(.95, .28, thick);
  col += vec3(.6,1.,.94) * caustic(p*4.5 + vec2(-t*.5, t*.15), t*1.6) * .09;
  // Foam: solid on the lip, torn into lace behind it.
  float lace = 1. - smoothstep(.02, .24, net(p*vec2(9., 7.) + n*2.2 + vec2(-t*.9, t*.35), t));
  float foam = 1. - smoothstep(0., .13, inside + (fine - .5)*.17);
  foam = max(foam, smoothstep(.5, .8, fine + .55*exp(-max(inside, 0.)*4.5) - .05) * exp(-max(inside, 0.)*2.6));
  foam = max(foam, (1.-lace)*smoothstep(.42, .7, n) * .34 * exp(-max(inside, 0.)*1.3));
  vec3 white = mix(vec3(.70,.86,.87), vec3(.98,1.,.99), smoothstep(.3, .7, fine));
  col = mix(col, white, clamp(foam, 0., 1.));
  // Spray torn off ahead of it.
  float drop = 0.;
  for (int k = 0; k < 3; k++) {
    float z = 30. + float(k)*27.; vec2 cell = p*z + vec2(-t*(9. + float(k)*4.), t*3. + float(k)*5.3); cell.y += noise(vec2(floor(cell.x), float(k)))*7.;
    vec2 id = floor(cell); float r = hash(id + float(k)*17.); vec2 at = .25 + .5*vec2(hash(id + 3.1), hash(id + 8.7));
    float size_ = .05 + .17*hash(id + 5.5);
    drop += (1. - smoothstep(size_*.4, size_, length((fract(cell) - at)*vec2(.75, 1.)))) * step(.72, r) * smoothstep(-.05 - .2*hash(id + 1.9), -.004, inside);
  }
  drop = min(drop, 1.) * step(inside, 0.);
  col = mix(col, vec3(.9,1.,.98), 1. - a); a = max(a, drop*.8);
  gl_FragColor = vec4(col*a, a);
}`;

// 256 x 256 of ready-made randomness, so the shaders look it up instead of
// working it out for every pixel. That is what lets them run at full detail.
let baked;
function grain() {
  if (baked) return baked;
  baked = new Uint8Array(256 * 256 * 4);
  const N = 16, cells = Array.from({ length: N * N }, () => [Math.random(), Math.random()]);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const cx = Math.floor(x / 16), cy = Math.floor(y / 16);
    let near = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const [a, b] = cells[(cy + j + N) % N * N + (cx + i + N) % N];
      near = Math.min(near, (cx + i + .1 + a * .8 - x / 16) ** 2 + (cy + j + .1 + b * .8 - y / 16) ** 2);
    }
    const at = (y * 256 + x) * 4;
    baked[at] = Math.random() * 256; baked[at + 1] = Math.min(1, near) * 255; baked[at + 3] = 255;
  }
  return baked;
}

class Sheet { // one full-screen shader on one canvas
  constructor(canvas, source, alpha) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl', { alpha, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no webgl');
    const program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, 'attribute vec2 at; void main(){ gl_Position = vec4(at, 0., 1.); }'], [gl.FRAGMENT_SHADER, source]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, text); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
    }
    gl.linkProgram(program); gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'at');
    gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, grain());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.program = program; this.where = {}; this.time = .016; this.frames = 0; this.before = 0; this.settled = false;
    // Sharp on a Retina screen, without drawing more than about 1440p's worth.
    this.scale = Math.min(devicePixelRatio || 1, 1.5, Math.max(1, Math.sqrt(3.7e6 / (innerWidth * innerHeight)))); this.lost = false;
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; });
  }
  // If this computer can't keep up, try a slightly coarser picture. If that
  // makes no difference (a TV that only takes 30 pictures a second, say), the
  // detail wasn't the problem, so it goes back and stays.
  pace(dt) {
    if (this.settled || document.hidden || !dt) return;
    this.time += (dt - this.time) * .04;
    if (++this.frames < 100) return;
    this.frames = 0;
    if (this.before && this.time > this.before * .88) { this.scale = this.was; this.settled = true; return; }
    this.before = 0;
    if (this.time > .024 && this.scale > .75) { this.before = this.time; this.was = this.scale; this.scale = Math.max(.75, this.scale * .8); }
  }
  draw(values) {
    const { gl, canvas } = this, w = Math.round(innerWidth * this.scale), h = Math.round(innerHeight * this.scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    for (const [name, v] of Object.entries({ size: [w / this.scale, h / this.scale], scale: this.scale, ...values })) {
      const at = this.where[name] ??= gl.getUniformLocation(this.program, name);
      if (Array.isArray(v)) gl[`uniform${v.length}fv`](at, v); else gl.uniform1f(at, v);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export function makeSea(canvas) {
  try { return new Sheet(canvas, SEA, false); } catch (e) { console.warn('Plain water:', e.message); return null; }
}

// Breaks over the page, holds long enough to read, then drains away.
let surge, running = 0;
export const SURGE_MS = 4000;
export function playSurge(canvas, still) {
  try { surge ??= new Sheet(canvas, SURGE, true); } catch (e) { console.warn('Plain wave:', e.message); return false; }
  const mine = ++running, start = performance.now();
  let last = start;
  const ease = (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
  const frame = now => {
    const ms = now - start;
    if (mine !== running || still() || surge.lost) return;
    surge.pace((now - last) / 1000); last = now;
    surge.draw({ t: 20 + ms / 1000, rush: ease(-250, 1400, ms), drain: ease(2550, SURGE_MS, ms) });
    if (ms < SURGE_MS) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return true;
}
