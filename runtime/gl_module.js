/* SimpleHTML/SimpleGL (c) 2026 WildDer. Use-only license, see LICENSE. */
/*!
 * SimpleGL  -  WebGL2 3D engine for SimpleHTML
 * --------------------------------------------------------------
 * Loaded automatically by script.js whenever your SimpleHTML code
 * contains a `gl` element. Keep this file next to script.js, or load it
 * yourself:  <script src="simplegl.js"></script>  (before or after script.js)
 *
 * See the SimpleGL section in script.js's header for the full syntax.
 * --------------------------------------------------------------
 */
(() => {
  'use strict';
  const I = () => window.SimpleHTML && window.SimpleHTML.internals;
  const compile = (...a) => I().compile(...a);
  const fetchText = (...a) => I().fetchText(...a);
  const def = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
  const defAll = (o, src) => { for (const k of Object.keys(src)) def(o, k, src[k]); return o; };

  /* =====================================================================
   *  SimpleGL  —  WebGL2 3D engine (scene = SimpleHTML markup)
   * ===================================================================== */
  const SimpleGL = (() => {
    const SCENE = new Set(['camera', 'light', 'ambient', 'fog', 'sky', 'update', 'start', 'group', 'box',
      'cube', 'sphere', 'plane', 'cylinder', 'cone', 'torus', 'obj', 'particles']);
    const D2R = Math.PI / 180;

    /* ------------------------- value parsing ------------------------- */
    const num = (v, d) => {
      if (v == null || v === '') return d;
      const n = typeof v === 'number' ? v : parseFloat(v);
      return isNaN(n) ? d : n;
    };
    const bool = (v, d) => {
      if (v == null) return d;
      if (v === '' || v === true) return true;
      if (v === false || v === 'false' || v === '0' || v === 0) return false;
      return true;
    };
    const vec = (v, d, n = 3) => {
      if (v == null || v === '') return d.slice(0, n);
      let a;
      if (Array.isArray(v)) a = v.map(Number);
      else if (typeof v === 'number') a = [v];
      else a = String(v).trim().split(/[\s,]+/).map(parseFloat);
      a = a.filter(x => !isNaN(x));
      if (!a.length) return d.slice(0, n);
      if (a.length === 1) return Array(n).fill(a[0]);
      const out = [];
      for (let i = 0; i < n; i++) out.push(a[i] !== undefined ? a[i] : d[i]);
      return out;
    };
    const cssSize = (v, d) => v == null || v === '' ? d : (/^\d+(\.\d+)?$/.test(v) ? v + 'px' : v);
    const rnd = (a, b) => a + Math.random() * (b - a);

    let cctx = null;
    const ccache = new Map();
    function parseColor(c) {
      if (Array.isArray(c)) return c.slice(0, 3).map(Number);
      if (typeof c === 'number') return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];
      c = String(c == null ? '#cccccc' : c).trim();
      if (ccache.has(c)) return ccache.get(c);
      let out = null, m;
      if ((m = c.match(/^#([0-9a-f]{3})$/i))) out = [...m[1]].map(h => parseInt(h + h, 16) / 255);
      else if ((m = c.match(/^#([0-9a-f]{6})/i))) out = [0, 2, 4].map(i => parseInt(m[1].substr(i, 2), 16) / 255);
      else {
        try {
          cctx = cctx || document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          cctx.clearRect(0, 0, 1, 1); cctx.fillStyle = '#000'; cctx.fillStyle = c; cctx.fillRect(0, 0, 1, 1);
          const d = cctx.getImageData(0, 0, 1, 1).data;
          out = [d[0] / 255, d[1] / 255, d[2] / 255];
        } catch { out = [0.8, 0.8, 0.8]; }
      }
      ccache.set(c, out);
      return out;
    }

    function cfgOf(el) {
      const c = {};
      for (const a of el.attributes) c[a.name] = a.value;
      c.tags = [...el.classList];
      return c;
    }

    /* ------------------------------ math ----------------------------- */
    function mul(o, a, b) {
      for (let c = 0; c < 4; c++) {
        const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
        o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
        o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
        o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
        o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
      }
      return o;
    }
    function persp(fov, asp, n, f) {
      const o = new Float32Array(16), t = 1 / Math.tan(fov * D2R / 2);
      o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f);
      return o;
    }
    function ortho(l, r, b, t, n, f) {
      const o = new Float32Array(16);
      o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
      o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1;
      return o;
    }
    function lookAt(ex, ey, ez, cx, cy, cz, ux = 0, uy = 1, uz = 0) {
      let zx = ex - cx, zy = ey - cy, zz = ez - cz;
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = uy * zz - uz * zy, xy = uz * zx - ux * zz, xz = ux * zy - uy * zx;
      l = Math.hypot(xx, xy, xz);
      if (l < 1e-6) { xx = 1; xy = 0; xz = 0; l = 1; }
      xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      const o = new Float32Array(16);
      o[0] = xx; o[1] = yx; o[2] = zx; o[4] = xy; o[5] = yy; o[6] = zy; o[8] = xz; o[9] = yz; o[10] = zz;
      o[12] = -(xx * ex + xy * ey + xz * ez); o[13] = -(yx * ex + yy * ey + yz * ez); o[14] = -(zx * ex + zy * ey + zz * ez);
      o[15] = 1;
      return o;
    }
    function trs(o, x, y, z, rx, ry, rz, sx, sy, sz) {
      const cx = Math.cos(rx * D2R), sxn = Math.sin(rx * D2R);
      const cy = Math.cos(ry * D2R), syn = Math.sin(ry * D2R);
      const cz = Math.cos(rz * D2R), szn = Math.sin(rz * D2R);
      const r00 = cy * cz + syn * sxn * szn, r01 = -cy * szn + syn * sxn * cz, r02 = syn * cx;
      const r10 = cx * szn, r11 = cx * cz, r12 = -sxn;
      const r20 = -syn * cz + cy * sxn * szn, r21 = syn * szn + cy * sxn * cz, r22 = cy * cx;
      o[0] = r00 * sx; o[1] = r10 * sx; o[2] = r20 * sx; o[3] = 0;
      o[4] = r01 * sy; o[5] = r11 * sy; o[6] = r21 * sy; o[7] = 0;
      o[8] = r02 * sz; o[9] = r12 * sz; o[10] = r22 * sz; o[11] = 0;
      o[12] = x; o[13] = y; o[14] = z; o[15] = 1;
      return o;
    }
    function inv4(a) {
      const a00 = a[0], a01 = a[1], a02 = a[2], a03 = a[3], a10 = a[4], a11 = a[5], a12 = a[6], a13 = a[7],
        a20 = a[8], a21 = a[9], a22 = a[10], a23 = a[11], a30 = a[12], a31 = a[13], a32 = a[14], a33 = a[15];
      const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
        b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
        b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
        b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      const o = new Float32Array(16);
      o[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det; o[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      o[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det; o[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      o[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det; o[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      o[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det; o[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      o[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det; o[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      o[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det; o[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      o[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det; o[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      o[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det; o[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      return o;
    }
    function normalMat(o, m) {
      const a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
      const c00 = e * i - h * f, c01 = c * h - b * i, c02 = b * f - e * c;
      const c10 = g * f - d * i, c11 = a * i - g * c, c12 = d * c - a * f;
      const c20 = d * h - g * e, c21 = g * b - a * h, c22 = a * e - d * b;
      let det = a * c00 + d * c01 + g * c02;
      det = det ? 1 / det : 1;
      o[0] = c00 * det; o[1] = c10 * det; o[2] = c20 * det;
      o[3] = c01 * det; o[4] = c11 * det; o[5] = c21 * det;
      o[6] = c02 * det; o[7] = c12 * det; o[8] = c22 * det;
      return o;
    }

    /* ---------------------------- geometry --------------------------- */
    const newG = () => ({ pos: [], nor: [], uv: [], idx: [] });
    function addFace(g, nx, ny, nz, off) {
      const up = Math.abs(ny) > 0.5 ? [0, 0, 1] : [0, 1, 0];
      const u = [up[1] * nz - up[2] * ny, up[2] * nx - up[0] * nz, up[0] * ny - up[1] * nx];
      const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]];
      const b = g.pos.length / 3;
      [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].forEach(([a, c, tu, tv]) => {
        g.pos.push(nx * off + 0.5 * a * u[0] + 0.5 * c * v[0], ny * off + 0.5 * a * u[1] + 0.5 * c * v[1],
          nz * off + 0.5 * a * u[2] + 0.5 * c * v[2]);
        g.nor.push(nx, ny, nz); g.uv.push(tu, tv);
      });
      g.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    function boxG() {
      const g = newG();
      [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].forEach(n => addFace(g, n[0], n[1], n[2], 0.5));
      return g;
    }
    function planeG() { const g = newG(); addFace(g, 0, 1, 0, 0); return g; }
    function sphereG(sg) {
      const g = newG(), W = sg, H = Math.max(4, sg >> 1);
      for (let i = 0; i <= H; i++) for (let j = 0; j <= W; j++) {
        const th = i / H * Math.PI, ph = j / W * Math.PI * 2;
        const x = Math.sin(th) * Math.cos(ph), y = Math.cos(th), z = Math.sin(th) * Math.sin(ph);
        g.pos.push(x * 0.5, y * 0.5, z * 0.5); g.nor.push(x, y, z); g.uv.push(j / W, 1 - i / H);
      }
      for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) {
        const a = i * (W + 1) + j, b = a + W + 1;
        g.idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
      return g;
    }
    function cylG(sg, cone) {
      const g = newG(), k = 1 / Math.sqrt(1.25);
      for (let j = 0; j <= sg; j++) {
        const ph = j / sg * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
        const n = cone ? [c * k, 0.5 * k, s * k] : [c, 0, s];
        g.pos.push(0.5 * c, -0.5, 0.5 * s); g.nor.push(...n); g.uv.push(j / sg, 0);
        g.pos.push(cone ? 0 : 0.5 * c, 0.5, cone ? 0 : 0.5 * s); g.nor.push(...n); g.uv.push(j / sg, 1);
      }
      for (let j = 0; j < sg; j++) {
        const b0 = 2 * j, t0 = b0 + 1, b1 = b0 + 2, t1 = b0 + 3;
        g.idx.push(b0, t0, b1, b1, t0, t1);
      }
      const cap = (y, ny) => {
        const c0 = g.pos.length / 3;
        g.pos.push(0, y, 0); g.nor.push(0, ny, 0); g.uv.push(0.5, 0.5);
        for (let j = 0; j <= sg; j++) {
          const ph = j / sg * Math.PI * 2, c = Math.cos(ph), s = Math.sin(ph);
          g.pos.push(0.5 * c, y, 0.5 * s); g.nor.push(0, ny, 0); g.uv.push(0.5 + 0.5 * c, 0.5 + 0.5 * s);
        }
        for (let j = 0; j < sg; j++) ny > 0 ? g.idx.push(c0, c0 + j + 2, c0 + j + 1) : g.idx.push(c0, c0 + j + 1, c0 + j + 2);
      };
      cap(-0.5, -1);
      if (!cone) cap(0.5, 1);
      return g;
    }
    function torusG(R, t, sw = 32, st = 16) {
      const g = newG();
      for (let i = 0; i <= sw; i++) for (let j = 0; j <= st; j++) {
        const ph = i / sw * Math.PI * 2, th = j / st * Math.PI * 2;
        const cp = Math.cos(ph), sp = Math.sin(ph), ct = Math.cos(th), s_t = Math.sin(th);
        g.pos.push((R + t * ct) * cp, t * s_t, (R + t * ct) * sp);
        g.nor.push(ct * cp, s_t, ct * sp); g.uv.push(i / sw * 4, j / st);
      }
      for (let i = 0; i < sw; i++) for (let j = 0; j < st; j++) {
        const a = i * (st + 1) + j, b = a + st + 1, c = a + 1, d = b + 1;
        g.idx.push(a, c, b, b, c, d);
      }
      return g;
    }
    function objG(text) {
      const P = [], T = [], N = [], g = newG(), seen = new Map();
      const vert = (vi, ti, ni, fn) => {
        const key = vi + '/' + ti + '/' + ni + (ni < 0 ? '/' + fn.join(',') : '');
        let id = seen.get(key);
        if (id === undefined) {
          id = g.pos.length / 3; seen.set(key, id);
          g.pos.push(...P[vi]);
          g.nor.push(...(ni >= 0 ? N[ni] : fn));
          g.uv.push(...(ti >= 0 ? T[ti] : [0, 0]));
        }
        return id;
      };
      const fix = (i, n) => (i < 0 ? n + i : i - 1);
      for (const raw of text.split('\n')) {
        const l = raw.trim().split(/\s+/);
        if (l[0] === 'v') P.push([+l[1], +l[2], +l[3]]);
        else if (l[0] === 'vt') T.push([+l[1], +l[2] || 0]);
        else if (l[0] === 'vn') N.push([+l[1], +l[2], +l[3]]);
        else if (l[0] === 'f') {
          const vs = l.slice(1).map(s => {
            const [a, b, c] = s.split('/');
            return [fix(+a, P.length), b ? fix(+b, T.length) : -1, c ? fix(+c, N.length) : -1];
          });
          let fn = [0, 1, 0];
          if (vs.some(v => v[2] < 0)) {
            const A = P[vs[0][0]], B = P[vs[1][0]], C = P[vs[2][0]];
            const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
            fn = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
            const m = Math.hypot(...fn) || 1; fn = fn.map(x => x / m);
          }
          for (let i = 1; i < vs.length - 1; i++)
            for (const k of [0, i, i + 1]) g.idx.push(vert(vs[k][0], vs[k][1], vs[k][2], fn));
        }
      }
      // normalise: centre + largest dimension = 1
      const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++) {
        mn[k] = Math.min(mn[k], g.pos[i + k]); mx[k] = Math.max(mx[k], g.pos[i + k]);
      }
      const size = Math.max(mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]) || 1;
      for (let i = 0; i < g.pos.length; i += 3) for (let k = 0; k < 3; k++)
        g.pos[i + k] = (g.pos[i + k] - (mn[k] + mx[k]) / 2) / size;
      g.half = [(mx[0] - mn[0]) / 2 / size, (mx[1] - mn[1]) / 2 / size, (mx[2] - mn[2]) / 2 / size];
      return g;
    }

    /* ----------------------------- shaders --------------------------- */
    const VS = `#version 300 es
layout(location=0) in vec3 aPos; layout(location=1) in vec3 aNor; layout(location=2) in vec2 aUV;
uniform mat4 uModel, uVP, uLightVP; uniform mat3 uNormalMat; uniform vec2 uUVScale;
out vec3 vWorld; out vec3 vNor; out vec2 vUV; out vec4 vLightPos;
void main(){
  vec4 w = uModel * vec4(aPos,1.0);
  vWorld = w.xyz; vNor = normalize(uNormalMat * aNor); vUV = aUV * uUVScale;
  vLightPos = uLightVP * vec4(w.xyz + vNor * 0.03, 1.0);
  gl_Position = uVP * w;
}`;
    const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec3 vWorld; in vec3 vNor; in vec2 vUV; in vec4 vLightPos;
out vec4 outColor;
uniform vec3 uColor, uEmissive, uCam, uAmbient, uDirDir, uDirColor, uFogColor;
uniform vec3 uPPos[8]; uniform vec3 uPCol[8]; uniform float uPRange[8];
uniform float uOpacity, uShine, uSpec;
uniform vec2 uFog;
uniform int uUseTex, uUnlit, uShadowOn, uNumPoint, uDirOn, uFogOn;
uniform sampler2D uTex, uShadow;
float shadowF(vec4 lp, float ndl){
  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.z > 1.0 || p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0) return 1.0;
  float bias = max(0.0025 * (1.0 - ndl), 0.0006);
  vec2 ts = 1.0 / vec2(textureSize(uShadow, 0));
  float s = 0.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    float d = texture(uShadow, p.xy + vec2(float(x), float(y)) * ts).r;
    s += (p.z - bias > d) ? 0.0 : 1.0;
  }
  return s / 9.0;
}
void main(){
  vec3 N = normalize(vNor); if (!gl_FrontFacing) N = -N;
  vec4 tc = uUseTex == 1 ? texture(uTex, vUV) : vec4(1.0);
  vec3 base = pow(uColor, vec3(2.2)) * pow(tc.rgb, vec3(2.2));
  float alpha = uOpacity * tc.a;
  vec3 col;
  if (uUnlit == 1) { col = base + pow(uEmissive, vec3(2.2)); }
  else {
    vec3 V = normalize(uCam - vWorld);
    vec3 amb = pow(uAmbient, vec3(2.2)) * (0.65 + 0.35 * N.y);
    vec3 diff = vec3(0.0), spec = vec3(0.0);
    if (uDirOn == 1) {
      vec3 L = -uDirDir; float ndl = max(dot(N, L), 0.0);
      float sh = 1.0; if (uShadowOn == 1) sh = shadowF(vLightPos, ndl);
      vec3 lc = pow(uDirColor, vec3(2.2));
      diff += lc * ndl * sh;
      vec3 H = normalize(L + V);
      spec += lc * pow(max(dot(N, H), 0.0), uShine) * uSpec * sh * step(0.0001, ndl);
    }
    for (int i = 0; i < 8; i++) {
      if (i >= uNumPoint) break;
      vec3 d = uPPos[i] - vWorld; float dist = length(d); vec3 L = d / max(dist, 0.0001);
      float att = clamp(1.0 - dist / uPRange[i], 0.0, 1.0); att *= att;
      float ndl = max(dot(N, L), 0.0);
      vec3 lc = pow(uPCol[i], vec3(2.2)) * att;
      diff += lc * ndl;
      vec3 H = normalize(L + V);
      spec += lc * pow(max(dot(N, H), 0.0), uShine) * uSpec * step(0.0001, ndl);
    }
    col = base * (amb + diff) + spec + pow(uEmissive, vec3(2.2));
  }
  if (uFogOn == 1) {
    float f = clamp((length(uCam - vWorld) - uFog.x) / max(uFog.y - uFog.x, 0.001), 0.0, 1.0);
    col = mix(col, pow(uFogColor, vec3(2.2)), f);
  }
  outColor = vec4(pow(col, vec3(1.0 / 2.2)), alpha);
}`;
    const SVS = `#version 300 es
layout(location=0) in vec3 aPos; uniform mat4 uLightVP, uModel;
void main(){ gl_Position = uLightVP * uModel * vec4(aPos, 1.0); }`;
    const SFS = `#version 300 es
precision highp float; out vec4 o; void main(){ o = vec4(1.0); }`;
    const SKVS = `#version 300 es
uniform mat4 uInvVP; uniform vec3 uCam; out vec3 vDir;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vec2 ndc = p * 2.0 - 1.0;
  vec4 w = uInvVP * vec4(ndc, 1.0, 1.0);
  vDir = w.xyz / w.w - uCam;
  gl_Position = vec4(ndc, 1.0, 1.0);
}`;
    const SKFS = `#version 300 es
precision highp float; in vec3 vDir; out vec4 o; uniform vec3 uTop, uBottom;
void main(){ float t = smoothstep(-0.15, 0.6, normalize(vDir).y); o = vec4(mix(uBottom, uTop, t), 1.0); }`;
    const PVS = `#version 300 es
layout(location=0) in vec3 aP; layout(location=1) in vec4 aC; layout(location=2) in float aS;
uniform mat4 uVP; uniform float uScale; out vec4 vC;
void main(){ gl_Position = uVP * vec4(aP, 1.0); vC = aC; gl_PointSize = clamp(aS * uScale / max(gl_Position.w, 0.001), 1.0, 256.0); }`;
    const PFS = `#version 300 es
precision highp float; in vec4 vC; out vec4 o;
void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; o = vec4(vC.rgb, vC.a * smoothstep(0.5, 0.1, d)); }`;

    function program(gl, vs, fs) {
      const mk = (type, src) => {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
        return s;
      };
      const p = gl.createProgram();
      gl.attachShader(p, mk(gl.VERTEX_SHADER, vs)); gl.attachShader(p, mk(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Link error: ' + gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) {
        const info = gl.getActiveUniform(p, i);
        u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
      }
      return { p, u };
    }

    /* ----------------------------- entities -------------------------- */
    class Light {
      constructor(cfg) {
        this.type = cfg.type === 'point' ? 'point' : 'dir';
        const P = vec(cfg.pos, [0, 5, 0]); this.x = num(cfg.x, P[0]); this.y = num(cfg.y, P[1]); this.z = num(cfg.z, P[2]);
        const D = vec(cfg.dir, [-0.5, -1, -0.3]); this.dx = D[0]; this.dy = D[1]; this.dz = D[2];
        this.color = cfg.color || '#ffffff';
        this.intensity = num(cfg.intensity, 1);
        this.range = num(cfg.range, 20);
        this.shadow = bool(cfg.shadow, true);
        this.shadowrange = num(cfg.shadowrange, 30);
        this.on = true; this.alive = true;
      }
      get color() { return this._c; }
      set color(c) { this._c = c; this.rgb = parseColor(c); }
    }

    class Entity {
      constructor(view, type) {
        this.view = view; this.type = type; this.uid = view.uid++;
        this.name = ''; this.tags = []; this.parent = null; this.kids = [];
        this.x = 0; this.y = 0; this.z = 0; this.rx = 0; this.ry = 0; this.rz = 0;
        this.sx = 1; this.sy = 1; this.sz = 1;
        this.vx = 0; this.vy = 0; this.vz = 0;
        this.color = '#cccccc'; this.emissive = '#000000'; this.opacity = 1; this.shine = 32; this.spec = 0.3;
        this.texture = null; this.repeat = [1, 1]; this.wire = false; this.unlit = false;
        this.visible = true; this.cast = true; this.receive = true;
        this.body = null; this.mass = 1; this.bounce = 0; this.friction = 0.2; this.gscale = 1; this.drag = 0;
        this.trigger = false; this.grounded = false; this.alive = true;
        this.half = [0.5, 0.5, 0.5]; this.off = [0, 0, 0]; this.chalf = null;
        this.mesh = null; this.tex = null; this.vis = true;
        this.world = new Float32Array(16); this.nm = new Float32Array(9);
        this._c = new Float64Array(9).fill(NaN);
        this.wx = 0; this.wy = 0; this.wz = 0;
        this.updates = []; this.starts = []; this.handlers = {}; this.us = null;
      }
      get color() { return this._cs; }
      set color(c) { this._cs = c; this.rgb = parseColor(c); }
      get pos() { return [this.x, this.y, this.z]; }
      set pos(v) { [this.x, this.y, this.z] = v; }
      get rot() { return [this.rx, this.ry, this.rz]; }
      set rot(v) { [this.rx, this.ry, this.rz] = v; }
      get vel() { return [this.vx, this.vy, this.vz]; }
      set vel(v) { [this.vx, this.vy, this.vz] = v; }
      get size() { return [this.sx, this.sy, this.sz]; }
      set size(v) { [this.sx, this.sy, this.sz] = v; }
      hasTag(t) { return this.tags.includes(t) || this.type === t; }
      lookAt(x, y, z) { this.ry = Math.atan2(x - this.x, z - this.z) / D2R; }
      distanceTo(o) { return Math.hypot(this.wx - o.wx, this.wy - o.wy, this.wz - o.wz); }
      remove() { this.view.remove(this); }
      destroy() { this.view.remove(this); }
      burst(n = 30) { if (this.p) this.view.emit(this, n); }
    }

    /* ------------------------------ view ----------------------------- */
    let cssDone = false;
    function injectCSS() {
      if (cssDone) return; cssDone = true;
      const s = document.createElement('style');
      s.textContent = '.sgl-wrap{position:relative;overflow:hidden;background:#000;max-width:100%}' +
        '.sgl-wrap canvas{display:block;width:100%;height:100%;outline:none;touch-action:none}' +
        '.sgl-hud{position:absolute;inset:0;pointer-events:none;font-family:system-ui,sans-serif;color:#fff}' +
        '.sgl-hud>*{pointer-events:auto}' +
        '.sgl-full{position:fixed;inset:0;width:100vw;height:100vh;z-index:9999}';
      document.head.appendChild(s);
    }

    class GLView {
      constructor(app, el) {
        this.app = app; this.uid = 1; this.ents = []; this.lights = []; this.named = {};
        this.updates = []; this.starts = []; this.timers = []; this.touching = new Map();
        this.meshes = new Map(); this.texs = new Map(); this.acc = 0; this.last = performance.now();
        this.cfg = cfgOf(el); const cfg = this.cfg;
        this.dead = false; this.warned = new Set(); this.pendingClick = null;
        this.ambient = null; this.fog = null; this.sky = null; this.hasLightTag = false;
        injectCSS();

        const wrap = this.wrap = document.createElement('div'); wrap.className = 'sgl-wrap';
        if (bool(cfg.fullscreen, false)) wrap.classList.add('sgl-full');
        else { wrap.style.width = cssSize(cfg.width, '100%'); wrap.style.height = cssSize(cfg.height, '480px'); }
        const canvas = this.canvas = document.createElement('canvas'); canvas.tabIndex = 0;
        this.hud = document.createElement('div'); this.hud.className = 'sgl-hud';
        wrap.append(canvas, this.hud);
        if (cfg.id) wrap.id = cfg.id;

        const gl = this.gl = canvas.getContext('webgl2', { antialias: bool(cfg.antialias, true), alpha: false, powerPreference: 'high-performance' });
        if (!gl) {
          this.dead = true;
          wrap.textContent = 'SimpleGL needs WebGL2, which this browser or device does not support.';
          return;
        }
        this.bg = parseColor(cfg.bg || '#1a1d2b');
        this.shadows = bool(cfg.shadows, true);
        this.controls = cfg.controls || null;
        this.sens = num(cfg.sensitivity, 0.12);

        this.cam = {
          x: 0, y: 4, z: 10, lx: 0, ly: 0, lz: 0, fov: 60, near: 0.1, far: 500,
          yaw: 0, pitch: 0, oyaw: 0, opitch: 0, dist: 10, follow: null, offset: [0, 5, 10],
          lookoffset: [0, 1, 0], smooth: 6, speed: 6, forward: [0, 0, -1], right: [1, 0, 0],
        };
        this.keys = {}; this.pressed = {};
        this.mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, down: false, clicked: false, wheel: 0, locked: false };
        this.setupScope();

        try {
          this.pm = program(gl, VS, FS); this.ps = program(gl, SVS, SFS);
          this.psky = program(gl, SKVS, SKFS); this.ppart = program(gl, PVS, PFS);
        } catch (e) { this.dead = true; wrap.textContent = 'SimpleGL: ' + e.message; console.error(e); return; }

        this.SS = Math.min(4096, num(cfg.shadowmap, 2048));
        this.shTex = gl.createTexture(); this.shFbo = gl.createFramebuffer();
        gl.bindTexture(gl.TEXTURE_2D, this.shTex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.SS, this.SS, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shTex, 0);
        gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        this.white = this.makeTexture(null);
        this.partBuf = gl.createBuffer();
        this.ppos = new Float32Array(24); this.pcol = new Float32Array(24); this.prange = new Float32Array(8);
        this.tmp = new Float32Array(16);

        this.buildChildren(el, null);
        if (!this.ambient && !this.hasLightTag) {
          this.ambient = [0.35, 0.37, 0.42];
          this.lights.push(new Light({ type: 'dir', dir: '-0.5 -1 -0.3' }));
        }
        if (!this.ambient) this.ambient = [0.3, 0.3, 0.3];
        if (!this.controls) this.controls = this.cam.follow ? 'follow' : 'orbit';
        this.initCamera();
        this.bindInput();
        this.resize();
        if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas); }
        for (const code of this.starts) this.runCode(code, this.gs);
        for (const e of this.ents) for (const code of e.starts) this.runCode(code, this.entScope(e));
        app.schedule();
        this.loop = t => {
          this.raf = requestAnimationFrame(this.loop);
          if (!this.canvas.isConnected) { this.last = t; return; }
          const dt = Math.min(0.05, (t - this.last) / 1000 || 0);
          this.last = t;
          try { this.step(dt); this.draw(); } catch (e) { this.warn(e); }
        };
        this.raf = requestAnimationFrame(this.loop);
      }

      warn(e) {
        const m = (e && e.message) || String(e);
        if (!this.warned.has(m)) { this.warned.add(m); console.warn('[SimpleGL] ' + m); }
      }
      sync(el) {
        if (this.dead) return;
        this.hud.replaceChildren(...[...el.children].filter(c => !SCENE.has(c.localName)));
      }
      destroy() {
        cancelAnimationFrame(this.raf);
        if (this.ro) this.ro.disconnect();
        (this.off || []).forEach(f => f());
      }

      /* ---- scope exposed to user code ---- */
      setupScope() {
        const gs = this.gs = Object.create(this.app.scope);
        const v = this;
        defAll(gs, {
          dt: 0, time: 0, fps: 60, gravity: num(this.cfg.gravity, -9.8),
          keys: this.keys, pressed: this.pressed, mouse: this.mouse, camera: this.cam, scene: this,
          spawn: (type, props) => v.spawn(type, props),
          find: n => v.named[n] || v.ents.find(e => e.alive && (e.name === n || e.hasTag(n))) || null,
          findAll: t => v.ents.filter(e => e.alive && e.hasTag(t)),
          all: () => v.ents.filter(e => e.alive),
          raycast: (ox, oy, oz, dx, dy, dz, max) => v.raycast(ox, oy, oz, dx, dy, dz, max),
          pick: () => v.pick(v.mouse.nx, v.mouse.ny),
          beep: (f = 440, d = 0.1, type = 'square', vol = 0.1) => v.beep(f, d, type, vol),
          after: (s, fn) => { v.timers.push({ t: gs.time + s, fn }); },
          distance: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
        });
      }
      entScope(e) {
        if (!e.us) { e.us = Object.create(this.gs); def(e.us, 'self', e); }
        return e.us;
      }
      runCode(code, scope) {
        try { compile(code, true)(scope); } catch (e) { this.warn(e); }
      }
      fire(e, type, evt) {
        const h = e.handlers[type];
        if (h) {
          try { h(evt, Object.assign({}, this.gs, { self: e, other: evt && evt.other })); } catch (err) { this.warn(err); }
        }
        const f = e['on' + type];
        if (typeof f === 'function') { try { f.call(e, evt); } catch (err) { this.warn(err); } }
      }
      beep(f, d, type, vol) {
        try {
          const A = this.actx || (this.actx = new (window.AudioContext || window.webkitAudioContext)());
          const o = A.createOscillator(), g = A.createGain();
          o.type = type; o.frequency.value = f; g.gain.value = vol;
          g.gain.exponentialRampToValueAtTime(0.0001, A.currentTime + d);
          o.connect(g); g.connect(A.destination); o.start(); o.stop(A.currentTime + d);
        } catch { /* audio unavailable */ }
      }

      /* ---- scene building ---- */
      buildChildren(el, parent) {
        for (const c of [...el.children]) {
          const t = c.localName;
          if (!SCENE.has(t)) continue;
          const cfg = cfgOf(c);
          switch (t) {
            case 'update': (parent ? parent.updates : this.updates).push(c.textContent); break;
            case 'start': (parent ? parent.starts : this.starts).push(c.textContent); break;
            case 'camera': this.configCamera(cfg); break;
            case 'ambient': this.ambient = parseColor(cfg.color || '#555').map(x => x * num(cfg.intensity, 1)); break;
            case 'fog': this.fog = { color: parseColor(cfg.color || '#1a1d2b'), near: num(cfg.near, 10), far: num(cfg.far, 60) }; break;
            case 'sky': this.sky = { top: parseColor(cfg.top || '#3b6fb6'), bottom: parseColor(cfg.bottom || '#cfe6ff') }; break;
            case 'light': {
              this.hasLightTag = true;
              const l = new Light(cfg);
              this.lights.push(l);
              if (cfg.id) { this.named[cfg.id] = l; this.app.base[cfg.id] = l; }
              break;
            }
            default: {
              const e = this.make(t, cfg, parent, c);
              this.buildChildren(c, e);
            }
          }
        }
      }

      configCamera(cfg) {
        const c = this.cam;
        const P = vec(cfg.pos, [c.x, c.y, c.z]); c.x = P[0]; c.y = P[1]; c.z = P[2];
        const L = vec(cfg.look, [c.lx, c.ly, c.lz]); c.lx = L[0]; c.ly = L[1]; c.lz = L[2];
        c.fov = num(cfg.fov, c.fov); c.near = num(cfg.near, c.near); c.far = num(cfg.far, c.far);
        c.follow = cfg.follow || c.follow;
        c.offset = vec(cfg.offset, c.offset); c.lookoffset = vec(cfg.lookoffset, c.lookoffset);
        c.smooth = num(cfg.smooth, c.smooth); c.speed = num(cfg.speed, c.speed);
        if (cfg.controls) this.controls = cfg.controls;
      }

      initCamera() {
        const c = this.cam;
        const dx = c.x - c.lx, dy = c.y - c.ly, dz = c.z - c.lz;
        c.dist = Math.hypot(dx, dy, dz) || 10;
        c.oyaw = Math.atan2(dx, dz); c.opitch = Math.asin(Math.max(-1, Math.min(1, dy / c.dist)));
        const f = [-dx / c.dist, -dy / c.dist, -dz / c.dist];
        c.yaw = Math.atan2(-f[0], -f[2]) / D2R; c.pitch = Math.asin(f[1]) / D2R;
      }

      getMesh(type, a = {}) {
        const key = type + (type === 'obj' ? a.src : JSON.stringify(a));
        let m = this.meshes.get(key);
        if (m) return m;
        let g, half = [0.5, 0.5, 0.5];
        switch (type) {
          case 'box': g = boxG(); break;
          case 'plane': g = planeG(); half = [0.5, 0.5, 0.5]; break;
          case 'sphere': g = sphereG(a.seg || 32); break;
          case 'cylinder': g = cylG(a.seg || 32, false); break;
          case 'cone': g = cylG(a.seg || 32, true); break;
          case 'torus': g = torusG(a.R, a.t); half = [a.R + a.t, a.t, a.R + a.t]; break;
          case 'obj': g = a.g; half = g.half; break;
        }
        m = this.upload(g); m.half = half;
        this.meshes.set(key, m);
        return m;
      }
      upload(g) {
        const gl = this.gl, n = g.pos.length / 3, buf = new Float32Array(n * 8);
        for (let i = 0; i < n; i++) {
          buf.set(g.pos.slice(i * 3, i * 3 + 3), i * 8);
          buf.set(g.nor.slice(i * 3, i * 3 + 3), i * 8 + 3);
          buf.set(g.uv.slice(i * 2, i * 2 + 2), i * 8 + 6);
        }
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
        const setup = () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
          gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
        };
        const mk = idx => {
          const vao = gl.createVertexArray(); gl.bindVertexArray(vao); setup();
          const ibo = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
          gl.bindVertexArray(null);
          return vao;
        };
        const mesh = { vao: mk(g.idx), count: g.idx.length, vaoL: null, countL: 0 };
        mesh.lines = () => {
          if (!mesh.vaoL) {
            const seen = new Set(), L = [];
            for (let i = 0; i < g.idx.length; i += 3) for (let k = 0; k < 3; k++) {
              const a = g.idx[i + k], b = g.idx[i + (k + 1) % 3];
              const key = a < b ? a * 1e7 + b : b * 1e7 + a;
              if (!seen.has(key)) { seen.add(key); L.push(a, b); }
            }
            mesh.vaoL = mk(L); mesh.countL = L.length;
          }
          return mesh;
        };
        return mesh;
      }

      makeTexture(src) {
        const gl = this.gl, t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        if (!src) return t;
        const finish = img => {
          gl.bindTexture(gl.TEXTURE_2D, t);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
          gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
          const ext = gl.getExtension('EXT_texture_filter_anisotropic');
          if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        };
        const built = ['checker', 'grid', 'stripes', 'noise', 'dots'];
        if (built.includes(src)) {
          const c = document.createElement('canvas'); c.width = c.height = 256;
          const x = c.getContext('2d');
          x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 256);
          if (src === 'checker') { x.fillStyle = '#9a9a9a'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) if ((i + j) & 1) x.fillRect(i * 32, j * 32, 32, 32); }
          else if (src === 'grid') { x.strokeStyle = '#777'; x.lineWidth = 4; x.strokeRect(0, 0, 256, 256); x.lineWidth = 1; for (let i = 32; i < 256; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); } }
          else if (src === 'stripes') { x.fillStyle = '#999'; for (let i = 0; i < 256; i += 64) x.fillRect(0, i, 256, 32); }
          else if (src === 'dots') { x.fillStyle = '#888'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.beginPath(); x.arc(i * 32 + 16, j * 32 + 16, 9, 0, 7); x.fill(); } }
          else { for (let i = 0; i < 64; i++) for (let j = 0; j < 64; j++) { const v = 150 + Math.random() * 105 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i * 4, j * 4, 4, 4); } }
          finish(c);
        } else {
          const img = new Image(); img.crossOrigin = 'anonymous';
          img.onload = () => finish(img);
          img.onerror = () => this.warn(new Error('texture failed: ' + src));
          img.src = src;
        }
        return t;
      }
      getTexture(src) {
        if (!src) return null;
        let t = this.texs.get(src);
        if (!t) { t = this.makeTexture(src); this.texs.set(src, t); }
        return t;
      }

      make(type, cfg, parent, el) {
        if (type === 'cube') type = 'box';
        const e = new Entity(this, type);
        e.parent = parent || null; if (parent) parent.kids.push(e);
        let tags = cfg.tags || [];
        if (typeof cfg.class === 'string') tags = cfg.class.split(/\s+/).filter(Boolean);
        if (Array.isArray(cfg.tags)) tags = cfg.tags;
        e.tags = tags;
        e.name = cfg.id || cfg.name || '';
        const P = vec(cfg.pos, [0, 0, 0]); e.x = num(cfg.x, P[0]); e.y = num(cfg.y, P[1]); e.z = num(cfg.z, P[2]);
        const R = vec(cfg.rot, [0, 0, 0]); e.rx = num(cfg.rx, R[0]); e.ry = num(cfg.ry, R[1]); e.rz = num(cfg.rz, R[2]);
        e.wx = e.x; e.wy = e.y; e.wz = e.z;
        let S = [1, 1, 1];
        switch (type) {
          case 'box': S = vec(cfg.size, [1, 1, 1]); break;
          case 'sphere': { const r = num(cfg.radius, 0.5); S = [2 * r, 2 * r, 2 * r]; break; }
          case 'plane': { const s = vec(cfg.size, [10, 10], 2); S = [s[0], 1, s[1]]; e.off = [0, -0.5, 0]; break; }
          case 'cylinder': case 'cone': { const r = num(cfg.radius, 0.5), h = num(cfg.height, 1); S = [2 * r, h, 2 * r]; break; }
          case 'obj': S = vec(cfg.size, [1, 1, 1]); break;
        }
        const SC = vec(cfg.scale, [1, 1, 1]);
        e.sx = S[0] * SC[0]; e.sy = S[1] * SC[1]; e.sz = S[2] * SC[2];

        e.color = cfg.color || '#cccccc';
        e.emissive = cfg.emissive || '#000000';
        e.opacity = num(cfg.opacity, 1); e.shine = num(cfg.shine, 32); e.spec = num(cfg.specular, 0.3);
        e.repeat = vec(cfg.repeat, [1, 1], 2);
        e.wire = bool(cfg.wire, false); e.unlit = bool(cfg.unlit, false);
        e.visible = bool(cfg.visible, true) && !bool(cfg.hidden, false);
        e.cast = !bool(cfg.noshadow, false); e.receive = !bool(cfg.noreceive, false);
        if (cfg.texture) { e.texture = cfg.texture; e.tex = this.getTexture(cfg.texture); }

        e.body = cfg.body || (bool(cfg.static, false) ? 'static' : bool(cfg.dynamic, false) ? 'dynamic' : bool(cfg.kinematic, false) ? 'kinematic' : null);
        e.trigger = bool(cfg.trigger, false);
        if (e.trigger && !e.body) e.body = 'static';
        e.mass = Math.max(0.0001, num(cfg.mass, 1)); e.bounce = num(cfg.bounce, 0); e.friction = num(cfg.friction, 0.2);
        e.gscale = num(cfg.gscale, 1); e.drag = num(cfg.drag, 0);
        const V = vec(cfg.vel, [0, 0, 0]); e.vx = num(cfg.vx, V[0]); e.vy = num(cfg.vy, V[1]); e.vz = num(cfg.vz, V[2]);
        if (cfg.collider) e.chalf = vec(cfg.collider, [1, 1, 1]).map(x => x / 2);

        switch (type) {
          case 'box': case 'plane': case 'sphere': case 'cylinder': case 'cone':
            e.mesh = this.getMesh(type); e.half = e.mesh.half; break;
          case 'torus': {
            const R2 = num(cfg.radius, 0.5), t = num(cfg.tube, 0.15);
            e.mesh = this.getMesh('torus', { R: R2, t }); e.half = e.mesh.half; break;
          }
          case 'obj': {
            e.visible0 = e.visible; e.visible = false;
            if (cfg.src) {
              fetchText(cfg.src).then(txt => {
                e.mesh = this.getMesh('obj', { g: objG(txt), src: cfg.src });
                e.half = e.mesh.half; e.visible = e.visible0; e.loaded = true;
              }).catch(err => this.warn(err));
            }
            break;
          }
          case 'particles': {
            const col = cfg.color || '#ffaa33';
            e.p = {
              list: [], acc: 0, max: num(cfg.max, 500), rate: num(cfg.rate, 0), life: num(cfg.life, 1.5),
              speed: num(cfg.speed, 3), spread: num(cfg.spread, 0.5), size: num(cfg.size, 0.2),
              c1: parseColor(col), c2: parseColor(cfg.color2 || col), gravity: num(cfg.gravity, 0),
              dir: vec(cfg.dir, [0, 1, 0]), add: bool(cfg.additive, true), buf: null,
            };
            e.p.buf = new Float32Array(e.p.max * 8);
            e.body = null;
            if (cfg.burst) this.emit(e, num(cfg.burst, 30));
            break;
          }
        }
        if (el && el._h) e.handlers = el._h;
        this.ents.push(e);
        if (e.name) { this.named[e.name] = e; this.app.base[e.name] = e; }
        return e;
      }

      spawn(type, props = {}) {
        const cfg = {};
        for (const k of Object.keys(props)) cfg[k.toLowerCase()] = props[k];
        const parent = typeof cfg.parent === 'string' ? this.named[cfg.parent] : cfg.parent;
        const e = this.make(type, cfg, parent || null, null);
        for (const k of ['onhit', 'onclick']) if (props[k]) e[k] = props[k];
        return e;
      }
      remove(e) {
        if (!e.alive) return;
        e.alive = false;
        if (e.parent) e.parent.kids = e.parent.kids.filter(k => k !== e);
        e.kids.slice().forEach(k => this.remove(k));
        if (e.name && this.named[e.name] === e) { delete this.named[e.name]; if (this.app.base[e.name] === e) delete this.app.base[e.name]; }
      }

      /* ---- input ---- */
      bindInput() {
        const c = this.canvas, m = this.mouse, off = this.off = [];
        const on = (t, ev, fn, o) => { t.addEventListener(ev, fn, o); off.push(() => t.removeEventListener(ev, fn, o)); };
        const typing = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
        const norm = e => { const k = e.key.toLowerCase(); return k === ' ' ? 'space' : k; };
        on(window, 'keydown', e => {
          if (typing(e)) return;
          const k = norm(e);
          if (!this.keys[k]) this.pressed[k] = true;
          this.keys[k] = true; this.keys[e.code.toLowerCase()] = true;
          if (k === 'space' || k.startsWith('arrow')) e.preventDefault();
        });
        on(window, 'keyup', e => { this.keys[norm(e)] = false; this.keys[e.code.toLowerCase()] = false; });
        on(window, 'blur', () => { for (const k in this.keys) this.keys[k] = false; });
        const setXY = e => {
          const r = c.getBoundingClientRect();
          m.x = e.clientX - r.left; m.y = e.clientY - r.top;
          m.nx = (m.x / (r.width || 1)) * 2 - 1; m.ny = 1 - (m.y / (r.height || 1)) * 2;
        };
        let drag = null, lx = 0, ly = 0;
        on(c, 'pointerdown', e => {
          try { c.setPointerCapture(e.pointerId); } catch { /* ignore */ }
          c.focus(); setXY(e); m.down = true; m.button = e.button;
          drag = { x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; lx = e.clientX; ly = e.clientY;
          if (this.controls === 'fps' && e.pointerType === 'mouse' && bool(this.cfg.lock, true) && c.requestPointerLock) c.requestPointerLock();
        });
        on(c, 'pointermove', e => {
          setXY(e);
          m.locked = document.pointerLockElement === c;
          const dx = m.locked ? e.movementX : e.clientX - lx, dy = m.locked ? e.movementY : e.clientY - ly;
          lx = e.clientX; ly = e.clientY;
          if (!m.locked && !m.down) return;
          m.dx += dx; m.dy += dy;
          if (drag) drag.moved += Math.abs(dx) + Math.abs(dy);
          const cam = this.cam;
          if (this.controls === 'orbit' && m.down) {
            cam.oyaw -= dx * 0.006; cam.opitch = Math.max(-1.5, Math.min(1.5, cam.opitch + dy * 0.006));
          } else if (this.controls === 'fps') {
            cam.yaw -= dx * this.sens; cam.pitch = Math.max(-89, Math.min(89, cam.pitch - dy * this.sens));
          }
        });
        const up = e => {
          m.down = false;
          if (drag && drag.moved < 6 && performance.now() - drag.t < 500) { setXY(e); this.pendingClick = true; }
          drag = null;
        };
        on(c, 'pointerup', up); on(c, 'pointercancel', up);
        on(c, 'wheel', e => {
          e.preventDefault(); m.wheel += e.deltaY;
          if (this.controls === 'orbit') this.cam.dist = Math.max(0.5, this.cam.dist * Math.exp(e.deltaY * 0.001));
        }, { passive: false });
        on(c, 'contextmenu', e => e.preventDefault());
      }

      resize() {
        const c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, num(this.cfg.pixelratio, 2));
        const w = Math.floor(c.clientWidth * dpr), h = Math.floor(c.clientHeight * dpr);
        if (w > 0 && h > 0 && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
      }

      /* ---- simulation ---- */
      step(dt) {
        const gs = this.gs;
        gs.dt = dt; gs.time += dt; if (dt > 0) gs.fps = gs.fps * 0.9 + (1 / dt) * 0.1;
        this.ents = this.ents.filter(e => e.alive);
        if (this.pendingClick) {
          this.pendingClick = false; this.mouse.clicked = true;
          const hit = this.pick(this.mouse.nx, this.mouse.ny);
          if (hit) this.fire(hit.entity, 'click', { point: hit.point });
        }
        for (const code of this.updates) this.runCode(code, gs);
        for (const e of this.ents.slice()) {
          if (!e.alive || !e.updates.length) continue;
          const sc = this.entScope(e);
          for (const code of e.updates) this.runCode(code, sc);
        }
        for (let i = this.timers.length - 1; i >= 0; i--) {
          const t = this.timers[i];
          if (gs.time >= t.t) { this.timers.splice(i, 1); try { t.fn(); } catch (e) { this.warn(e); } }
        }
        this.acc += dt; let n = 0;
        while (this.acc >= 1 / 60 && n < 5) { this.physics(1 / 60); this.acc -= 1 / 60; n++; }
        if (n === 5) this.acc = 0;
        this.particles(dt);
        this.updateCamera(dt);
        for (const k in this.pressed) delete this.pressed[k];
        const m = this.mouse; m.dx = 0; m.dy = 0; m.wheel = 0; m.clicked = false;
      }

      aabb(e) {
        return [
          e.x + e.off[0] * e.sx, e.y + e.off[1] * e.sy, e.z + e.off[2] * e.sz,
          e.chalf ? e.chalf[0] : Math.abs(e.half[0] * e.sx),
          e.chalf ? e.chalf[1] : Math.abs(e.half[1] * e.sy),
          e.chalf ? e.chalf[2] : Math.abs(e.half[2] * e.sz),
        ];
      }

      physics(dt) {
        const g = this.gs.gravity;
        const roots = this.ents.filter(e => e.alive && e.body && !e.parent && e.type !== 'particles');
        const dyn = roots.filter(e => e.body === 'dynamic');
        for (const e of dyn) {
          e.vy += g * e.gscale * dt;
          if (e.drag > 0) { const f = 1 / (1 + e.drag * dt); e.vx *= f; e.vy *= f; e.vz *= f; }
          e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; e.grounded = false;
        }
        for (const e of roots) if (e.body === 'kinematic') { e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt; }
        const now = new Map();
        for (let it = 0; it < 2; it++) for (const a of dyn) for (const b of roots) {
          if (a === b || !a.alive || !b.alive) continue;
          if (b.body === 'dynamic' && b.uid < a.uid) continue;
          this.collide(a, b, dt, now);
        }
        for (const [k, [a, b]] of now) {
          if (this.touching.has(k)) continue;
          if (a.alive && b.alive) { this.fire(a, 'hit', { other: b }); this.fire(b, 'hit', { other: a }); }
        }
        this.touching = now;
      }

      collide(a, b, dt, now) {
        const A = this.aabb(a), B = this.aabb(b);
        const ox = A[3] + B[3] - Math.abs(A[0] - B[0]); if (ox <= 0) return;
        const oy = A[4] + B[4] - Math.abs(A[1] - B[1]); if (oy <= 0) return;
        const oz = A[5] + B[5] - Math.abs(A[2] - B[2]); if (oz <= 0) return;
        now.set(a.uid + ':' + b.uid, [a, b]);
        if (a.trigger || b.trigger) return;
        let axis = 0, pen = ox;
        if (oy < pen) { axis = 1; pen = oy; }
        if (oz < pen) { axis = 2; pen = oz; }
        const dir = (A[axis] - B[axis]) >= 0 ? 1 : -1;
        const P = 'xyz'[axis], V = 'v' + P;
        const restitution = Math.max(a.bounce, b.bounce);
        if (b.body !== 'dynamic') {
          a[P] += dir * pen;
          if (a[V] * dir < 0) { a[V] = -a[V] * restitution; if (Math.abs(a[V]) < 0.5) a[V] = 0; }
          const k = Math.max(0, 1 - (a.friction + b.friction) / 2 * dt * 10);
          for (let i = 0; i < 3; i++) if (i !== axis) a['v' + 'xyz'[i]] *= k;
          if (axis === 1 && dir > 0) a.grounded = true;
        } else {
          const wa = b.mass / (a.mass + b.mass), wb = a.mass / (a.mass + b.mass);
          a[P] += dir * pen * wa; b[P] -= dir * pen * wb;
          const vn = (a[V] - b[V]) * dir;
          if (vn < 0) {
            const j = -(1 + restitution) * vn / (1 / a.mass + 1 / b.mass);
            a[V] += dir * j / a.mass; b[V] -= dir * j / b.mass;
          }
          if (axis === 1) { if (dir > 0) a.grounded = true; else b.grounded = true; }
        }
      }

      emit(e, n) {
        const p = e.p;
        for (let i = 0; i < n && p.list.length < p.max; i++) {
          const d = p.dir, s = p.speed * rnd(0.5, 1);
          p.list.push({
            x: e.wx, y: e.wy, z: e.wz,
            vx: (d[0] + rnd(-1, 1) * p.spread) * s, vy: (d[1] + rnd(-1, 1) * p.spread) * s, vz: (d[2] + rnd(-1, 1) * p.spread) * s,
            age: 0, life: p.life * rnd(0.6, 1),
          });
        }
      }
      particles(dt) {
        for (const e of this.ents) {
          if (!e.p || !e.alive) continue;
          const p = e.p;
          e.wx = e.parent ? e.world[12] : e.x; e.wy = e.parent ? e.world[13] : e.y; e.wz = e.parent ? e.world[14] : e.z;
          if (p.rate > 0) { p.acc += p.rate * dt; const n = Math.floor(p.acc); p.acc -= n; if (n) this.emit(e, n); }
          for (let i = p.list.length - 1; i >= 0; i--) {
            const q = p.list[i]; q.age += dt;
            if (q.age >= q.life) { p.list.splice(i, 1); continue; }
            q.vy += p.gravity * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          }
        }
      }

      updateWorld(e, pm, pchanged) {
        const c = e._c;
        const changed = pchanged || c[0] !== e.x || c[1] !== e.y || c[2] !== e.z || c[3] !== e.rx || c[4] !== e.ry ||
          c[5] !== e.rz || c[6] !== e.sx || c[7] !== e.sy || c[8] !== e.sz;
        if (changed) {
          c[0] = e.x; c[1] = e.y; c[2] = e.z; c[3] = e.rx; c[4] = e.ry; c[5] = e.rz; c[6] = e.sx; c[7] = e.sy; c[8] = e.sz;
          trs(this.tmp, e.x, e.y, e.z, e.rx, e.ry, e.rz, e.sx, e.sy, e.sz);
          if (pm) mul(e.world, pm, this.tmp); else e.world.set(this.tmp);
          normalMat(e.nm, e.world);
        }
        e.wx = e.world[12]; e.wy = e.world[13]; e.wz = e.world[14];
        e.vis = e.visible && (!e.parent || e.parent.vis);
        for (const k of e.kids) if (k.alive) this.updateWorld(k, e.world, changed);
      }

      raycast(ox, oy, oz, dx, dy, dz, max = 1e9) {
        const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        let best = null;
        for (const e of this.ents) {
          if (!e.alive || !e.mesh || !e.vis) continue;
          let t = null;
          if (e.type === 'sphere') {
            const r = Math.abs(e.sx) / 2, cx = e.wx - ox, cy = e.wy - oy, cz = e.wz - oz;
            const b = cx * dx + cy * dy + cz * dz, c = cx * cx + cy * cy + cz * cz - r * r;
            const d = b * b - c;
            if (d >= 0) { const s = b - Math.sqrt(d); t = s >= 0 ? s : (b + Math.sqrt(d) >= 0 ? 0 : null); }
          } else {
            const cy0 = e.type === 'plane' ? e.wy + e.off[1] * e.sy : e.wy;
            const h = e.chalf || [Math.abs(e.half[0] * e.sx), Math.abs(e.half[1] * e.sy), Math.abs(e.half[2] * e.sz)];
            const mn = [e.wx - h[0], cy0 - h[1], e.wz - h[2]], mx = [e.wx + h[0], cy0 + h[1], e.wz + h[2]];
            const o = [ox, oy, oz], d = [dx, dy, dz];
            let t0 = 0, t1 = max, ok = true;
            for (let i = 0; i < 3 && ok; i++) {
              if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) ok = false; }
              else {
                let a = (mn[i] - o[i]) / d[i], b = (mx[i] - o[i]) / d[i];
                if (a > b) [a, b] = [b, a];
                t0 = Math.max(t0, a); t1 = Math.min(t1, b);
                if (t0 > t1) ok = false;
              }
            }
            if (ok) t = t0;
          }
          if (t !== null && t <= max && (!best || t < best.distance))
            best = { entity: e, distance: t, point: [ox + dx * t, oy + dy * t, oz + dz * t] };
        }
        return best;
      }
      pick(nx, ny) {
        if (!this.invVP) return null;
        const un = z => {
          const m = this.invVP, x = nx, y = ny;
          const X = m[0] * x + m[4] * y + m[8] * z + m[12], Y = m[1] * x + m[5] * y + m[9] * z + m[13];
          const Z = m[2] * x + m[6] * y + m[10] * z + m[14], W = m[3] * x + m[7] * y + m[11] * z + m[15];
          return [X / W, Y / W, Z / W];
        };
        const a = un(-1), b = un(1);
        return this.raycast(a[0], a[1], a[2], b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      }

      resolveFollow() {
        const f = this.cam.follow;
        if (!f) return null;
        if (typeof f === 'string') return this.named[f] || null;
        return f;
      }

      updateCamera(dt) {
        const c = this.cam, k = this.keys, mode = this.controls, tgt = this.resolveFollow();
        const key = (...ns) => ns.some(n => k[n]);
        if (mode === 'orbit') {
          if (tgt) { c.lx = tgt.wx; c.ly = tgt.wy; c.lz = tgt.wz; }
          const cp = Math.cos(c.opitch);
          c.x = c.lx + c.dist * cp * Math.sin(c.oyaw); c.y = c.ly + c.dist * Math.sin(c.opitch); c.z = c.lz + c.dist * cp * Math.cos(c.oyaw);
        } else if (mode === 'fps') {
          const y = c.yaw * D2R, p = c.pitch * D2R;
          const f = [-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)];
          if (tgt) { const o = vec(this.cfg.eye, [0, 0.8, 0]); c.x = tgt.wx + o[0]; c.y = tgt.wy + o[1]; c.z = tgt.wz + o[2]; }
          else {
            const sp = c.speed * (k.shift ? 2 : 1) * dt, fl = bool(this.cfg.fly, false);
            const fx = fl ? f[0] : -Math.sin(y), fy = fl ? f[1] : 0, fz = fl ? f[2] : -Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y);
            if (key('w', 'arrowup')) { c.x += fx * sp; c.y += fy * sp; c.z += fz * sp; }
            if (key('s', 'arrowdown')) { c.x -= fx * sp; c.y -= fy * sp; c.z -= fz * sp; }
            if (key('d', 'arrowright')) { c.x += rx * sp; c.z += rz * sp; }
            if (key('a', 'arrowleft')) { c.x -= rx * sp; c.z -= rz * sp; }
            if (fl) { if (k.space) c.y += sp; if (key('control', 'c')) c.y -= sp; }
          }
          c.lx = c.x + f[0]; c.ly = c.y + f[1]; c.lz = c.z + f[2];
        } else if (tgt && (mode === 'follow' || mode === 'none')) {
          const a = c.smooth > 0 ? Math.min(1, c.smooth * dt) : 1;
          c.x += (tgt.wx + c.offset[0] - c.x) * a; c.y += (tgt.wy + c.offset[1] - c.y) * a; c.z += (tgt.wz + c.offset[2] - c.z) * a;
          c.lx += (tgt.wx + c.lookoffset[0] - c.lx) * a; c.ly += (tgt.wy + c.lookoffset[1] - c.ly) * a; c.lz += (tgt.wz + c.lookoffset[2] - c.lz) * a;
        }
        let fx = c.lx - c.x, fy = c.ly - c.y, fz = c.lz - c.z;
        const l = Math.hypot(fx, fy, fz) || 1; fx /= l; fy /= l; fz /= l;
        c.forward = [fx, fy, fz];
        const rl = Math.hypot(fz, fx) || 1; c.right = [-fz / rl, 0, fx / rl];
      }

      /* ---- rendering ---- */
      draw() {
        const gl = this.gl, c = this.cam, cv = this.canvas;
        this.resize();
        const W = cv.width, H = cv.height;
        if (!W || !H) return;
        const roots = this.ents.filter(e => e.alive && !e.parent);
        for (const e of roots) this.updateWorld(e, null, false);
        const proj = persp(c.fov, W / H, c.near, c.far);
        const view = lookAt(c.x, c.y, c.z, c.lx, c.ly, c.lz);
        const vp = mul(new Float32Array(16), proj, view);
        this.invVP = inv4(vp);

        const drawable = this.ents.filter(e => e.alive && e.mesh && e.vis);
        const opaque = drawable.filter(e => e.opacity >= 1 || e.wire);
        const transp = drawable.filter(e => e.opacity < 1 && !e.wire)
          .sort((a, b) => ((b.wx - c.x) ** 2 + (b.wy - c.y) ** 2 + (b.wz - c.z) ** 2) - ((a.wx - c.x) ** 2 + (a.wy - c.y) ** 2 + (a.wz - c.z) ** 2));

        const dirL = this.lights.find(l => l.type === 'dir' && l.on);
        let dirv = [0, -1, 0], lightVP = new Float32Array(16), shadowOn = false;
        if (dirL) {
          const l = Math.hypot(dirL.dx, dirL.dy, dirL.dz) || 1;
          dirv = [dirL.dx / l, dirL.dy / l, dirL.dz / l];
          if (this.shadows && dirL.shadow) {
            const R = dirL.shadowrange;
            const ctr = this.controls === 'fps'
              ? [c.x + c.forward[0] * R * 0.5, c.y, c.z + c.forward[2] * R * 0.5] : [c.lx, c.ly, c.lz];
            const up = Math.abs(dirv[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0];
            const lv = lookAt(ctr[0] - dirv[0] * R * 2, ctr[1] - dirv[1] * R * 2, ctr[2] - dirv[2] * R * 2, ctr[0], ctr[1], ctr[2], up[0], up[1], up[2]);
            mul(lightVP, ortho(-R, R, -R, R, 0.1, R * 4), lv);
            const casters = opaque.filter(e => e.cast && !e.wire && !e.unlit);
            if (casters.length) {
              shadowOn = true;
              gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
              gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
              gl.viewport(0, 0, this.SS, this.SS);
              gl.clear(gl.DEPTH_BUFFER_BIT);
              gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND);
              gl.useProgram(this.ps.p);
              gl.uniformMatrix4fv(this.ps.u.uLightVP, false, lightVP);
              for (const e of casters) {
                gl.uniformMatrix4fv(this.ps.u.uModel, false, e.world);
                gl.bindVertexArray(e.mesh.vao); gl.drawElements(gl.TRIANGLES, e.mesh.count, gl.UNSIGNED_INT, 0);
              }
              gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            }
          }
        }

        gl.viewport(0, 0, W, H);
        gl.clearColor(this.bg[0], this.bg[1], this.bg[2], 1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);

        if (this.sky && this.invVP) {
          gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
          gl.useProgram(this.psky.p);
          gl.uniformMatrix4fv(this.psky.u.uInvVP, false, this.invVP);
          gl.uniform3f(this.psky.u.uCam, c.x, c.y, c.z);
          gl.uniform3fv(this.psky.u.uTop, this.sky.top); gl.uniform3fv(this.psky.u.uBottom, this.sky.bottom);
          gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
        }

        const P = this.pm, U = P.u;
        gl.useProgram(P.p);
        gl.uniformMatrix4fv(U.uVP, false, vp); gl.uniformMatrix4fv(U.uLightVP, false, lightVP);
        gl.uniform3f(U.uCam, c.x, c.y, c.z);
        gl.uniform3fv(U.uAmbient, this.ambient);
        gl.uniform1i(U.uDirOn, dirL ? 1 : 0);
        gl.uniform3fv(U.uDirDir, dirv);
        gl.uniform3fv(U.uDirColor, dirL ? dirL.rgb.map(x => x * dirL.intensity) : [0, 0, 0]);
        gl.uniform1i(U.uShadowOn, shadowOn ? 1 : 0);
        const pls = this.lights.filter(l => l.type === 'point' && l.on).slice(0, 8);
        pls.forEach((l, i) => {
          this.ppos.set([l.x, l.y, l.z], i * 3);
          this.pcol.set(l.rgb.map(x => x * l.intensity), i * 3);
          this.prange[i] = l.range;
        });
        gl.uniform1i(U.uNumPoint, pls.length);
        gl.uniform3fv(U.uPPos, this.ppos); gl.uniform3fv(U.uPCol, this.pcol); gl.uniform1fv(U.uPRange, this.prange);
        gl.uniform1i(U.uFogOn, this.fog ? 1 : 0);
        if (this.fog) { gl.uniform3fv(U.uFogColor, this.fog.color); gl.uniform2f(U.uFog, this.fog.near, this.fog.far); }
        gl.uniform1i(U.uTex, 0); gl.uniform1i(U.uShadow, 1);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex);
        gl.activeTexture(gl.TEXTURE0);

        const drawEnt = e => {
          gl.uniformMatrix4fv(U.uModel, false, e.world);
          gl.uniformMatrix3fv(U.uNormalMat, false, e.nm);
          gl.uniform3fv(U.uColor, e.rgb);
          gl.uniform3fv(U.uEmissive, parseColor(e.emissive));
          gl.uniform1f(U.uOpacity, e.opacity); gl.uniform1f(U.uShine, e.shine); gl.uniform1f(U.uSpec, e.spec);
          gl.uniform2f(U.uUVScale, e.repeat[0], e.repeat[1]);
          gl.uniform1i(U.uUnlit, e.unlit || e.wire ? 1 : 0);
          gl.uniform1i(U.uUseTex, e.tex ? 1 : 0);
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, e.tex || this.white);
          if (e.wire) {
            const m = e.mesh.lines();
            gl.bindVertexArray(m.vaoL); gl.drawElements(gl.LINES, m.countL, gl.UNSIGNED_INT, 0);
          } else {
            gl.bindVertexArray(e.mesh.vao); gl.drawElements(gl.TRIANGLES, e.mesh.count, gl.UNSIGNED_INT, 0);
          }
        };
        gl.disable(gl.BLEND);
        for (const e of opaque) drawEnt(e);
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
        for (const e of transp) drawEnt(e);

        // particles
        const emitters = this.ents.filter(e => e.alive && e.p && e.vis && e.p.list.length);
        if (emitters.length) {
          gl.useProgram(this.ppart.p);
          gl.uniformMatrix4fv(this.ppart.u.uVP, false, vp);
          gl.uniform1f(this.ppart.u.uScale, H / (2 * Math.tan(c.fov * D2R / 2)));
          gl.bindVertexArray(null);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.partBuf);
          gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 12);
          gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 32, 28);
          for (const e of emitters) {
            const p = e.p; let i = 0;
            for (const q of p.list) {
              const t = q.age / q.life, o = i * 8;
              p.buf[o] = q.x; p.buf[o + 1] = q.y; p.buf[o + 2] = q.z;
              p.buf[o + 3] = p.c1[0] + (p.c2[0] - p.c1[0]) * t; p.buf[o + 4] = p.c1[1] + (p.c2[1] - p.c1[1]) * t;
              p.buf[o + 5] = p.c1[2] + (p.c2[2] - p.c1[2]) * t; p.buf[o + 6] = (1 - t) * e.opacity;
              p.buf[o + 7] = p.size * (1 - t * 0.5);
              i++;
            }
            gl.bufferData(gl.ARRAY_BUFFER, p.buf.subarray(0, i * 8), gl.DYNAMIC_DRAW);
            gl.blendFunc(gl.SRC_ALPHA, p.add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
            gl.drawArrays(gl.POINTS, 0, i);
          }
        }
        gl.depthMask(true); gl.disable(gl.BLEND);
        gl.bindVertexArray(null);
      }
    }

    function attach(app, node, el) {
      let v = node.gl;
      if (!v) { v = node.gl = new GLView(app, el); app.glViews.push(v); }
      v.sync(el);
      return v.wrap;
    }

    return { attach, GLView, _t: { mul, trs, inv4, persp, lookAt, normalMat, parseColor, vec, boxG, sphereG, cylG, torusG, objG, planeG } };
  })();


  window.SimpleGL = SimpleGL;
})();
