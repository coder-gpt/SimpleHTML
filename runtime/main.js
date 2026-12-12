/* SimpleHTML/SimpleGL (c) 2026 WildDer. Use-only license, see LICENSE. */
/*!
 * SimpleHTML  +  SimpleGL
 * --------------------------------------------------------------
 * SimpleHTML = "HTML, but simpler"  (indent-based markup + logic)
 * SimpleGL   = 3D / WebGL2 engine, written in SimpleHTML markup
 *
 * LOAD IT
 *   <script src="script.js"></script>        (auto-loads simplegl.js from the same folder)
 *   <script type="text/simple"> ...code... </script>      (inline)
 *   <script type="text/simple" src="app.sml"></script>    (external file)
 *   <div data-simple="app.sml"></div>                     (render inside a div)
 *   Optional: data-target="#id" on the script tag to render into an element.
 *
 * ===================== SimpleHTML =====================
 *   // comment
 *   div.card#main                     tag + .class + #id  (no tag = div)
 *   p "Hello {name}!"                 quoted text, {expr} is interpolated
 *   p: Hello {name}                   text after colon
 *   | plain text line                 text node
 *   a href="/x" target=_blank "Go"    attributes (bare, quoted or {expr})
 *   input disabled                    boolean attribute
 *   img :src="url" :hidden="!show"    :attr = dynamic expression
 *   div :class="{active: on}"         class as string / array / object
 *   div :style="{color: c}"           style as object
 *   button @click="count++" "+"       events (@click.prevent.stop.once.enter)
 *   input bind="user.name"            two-way binding
 *   html "<b>raw</b>"                 raw HTML
 *   title "Page {count}"              sets document.title
 *   log expr                          console.log while rendering
 *   style / script                    raw CSS / JS blocks (indent the body)
 *
 *   set count = 0                     top level = reactive state (runs once)
 *   set a = 1  (nested)               local variable (runs every render)
 *   calc total = price * qty          derived value, recomputed every render
 *   persist count, todos              save to localStorage automatically
 *   fn add(a, b) = a + b              function (or indented JS block body)
 *   if x > 1 / elif ... / else        conditionals
 *   for item, i in items              loops (arrays, objects, numbers, strings)
 *   else                              (after a for) shown when list is empty
 *   repeat 5 as n                     repeat N times
 *   load users from "/api/users"      fetch JSON -> users, usersLoading, usersError
 *   on mount                          run code once after first render
 *   every 1s tick++                   interval (ms or s)
 *   include "other.sml"               include another file
 *   component Card(title, color="red") / slot / Card title="Hi"
 *   Helpers: upper lower capitalize len range rand round sum join keys values
 *            uniq now date time json sleep $ $$ ; $hash ; $reload("users")
 *
 * ======================= SimpleGL =======================
 *   gl#game width=800 height=500 bg="#10131f" controls=orbit shadows gravity=-20
 *     camera pos="0 6 12" look="0 1 0" fov=60
 *     sky top="#3b6fb6" bottom="#cfe6ff"
 *     fog color="#cfe6ff" near=30 far=120
 *     ambient color="#667" 
 *     light type=dir dir="-1 -2 -1" color="#fff" intensity=1.1 shadow
 *     light#lamp type=point pos="0 3 0" color="#ffaa55" range=15
 *
 *     plane size="40 40" color="#4a7" texture=checker repeat="20 20" static
 *     box#player pos="0 2 0" size="1 1 1" color="#4af" dynamic bounce=0.1
 *       update                       // per-entity code, `self` = this entity
 *         self.ry += 90 * dt
 *     sphere.coin pos="3 1 0" radius=0.4 color=gold trigger @hit="score++; $event.other && self.remove()"
 *     cylinder cone torus  obj src="model.obj" size=2
 *     group pos="0 0 0" rot="0 45 0"  (children inherit the transform)
 *     particles pos="0 1 0" rate=60 life=1.2 color="#ff8" color2="#f40" size=0.25
 *
 *     update                         // runs every frame
 *       if (keys.a) player.vx = -6
 *       if (pressed.space && player.grounded) { player.vy = 9; beep(600) }
 *     start                          // runs once after the scene is built
 *       player.color = "red"
 *     div.hud "Score {score}"        // any non-scene element = HUD overlay
 *
 *   TAGS      camera light ambient fog sky group box(cube) sphere plane cylinder
 *             cone torus obj particles update start
 *   ENTITY    pos rot size scale radius height tube color emissive opacity shine
 *   ATTRS     specular texture(url|checker|grid|stripes|dots|noise) repeat wire
 *             unlit visible noshadow noreceive static|dynamic|kinematic trigger
 *             mass bounce friction gscale drag vel collider id class(tags)
 *             @hit @click   (events)
 *   GL ATTRS  width height fullscreen bg controls(orbit|fps|follow|none) gravity
 *             shadows shadowmap fly speed sensitivity lock pixelratio antialias
 *   ENTITY    e.x e.y e.z  e.rx e.ry e.rz  e.sx e.sy e.sz  e.vx e.vy e.vz
 *   PROPS     e.color e.opacity e.visible e.grounded e.pos e.vel e.remove()
 *             e.lookAt(x,y,z) e.distanceTo(o) e.burst(n) e.onhit=fn e.onclick=fn
 *   GAME API  dt time fps gravity keys pressed mouse camera spawn(type,{..})
 *             find(name) findAll(tag) all() raycast(ox,oy,oz,dx,dy,dz,max) pick()
 *             beep(freq,dur) after(sec, fn) distance(a,b)
 *   NOTES     Physics uses axis-aligned boxes (rotation is ignored for collisions).
 *             Entities with an id become variables you can use anywhere.
 * --------------------------------------------------------------
 */
(() => {
  'use strict';

  const SLOT = Symbol('slot');
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const KW = new Set(['set', 'let', 'calc', 'if', 'elif', 'else', 'for', 'repeat', 'slot',
    'component', 'def', 'fn', 'load', 'on', 'every', 'persist', 'html', 'title', 'log', 'include']);
  const INIT_ONLY = new Set(['fn', 'component', 'def', 'load', 'on', 'every', 'persist', 'include']);
  const PROPS = new Set(['value', 'checked', 'selected', 'indeterminate']);

  /* ---------------------------- helpers ---------------------------- */
  const helpers = {
    upper: s => String(s ?? '').toUpperCase(),
    lower: s => String(s ?? '').toLowerCase(),
    capitalize: s => { s = String(s ?? ''); return s.charAt(0).toUpperCase() + s.slice(1); },
    len: x => x == null ? 0 : (x.length ?? Object.keys(x).length),
    range: (a, b, step = 1) => {
      if (b === undefined) { b = a; a = 0; }
      const out = [];
      for (let i = a; step > 0 ? i < b : i > b; i += step) out.push(i);
      return out;
    },
    rand: (a = 0, b = 1) => Math.floor(Math.random() * (b - a + 1)) + a,
    round: (n, d = 0) => Math.round(n * 10 ** d) / 10 ** d,
    sum: a => (a || []).reduce((x, y) => x + y, 0),
    join: (a, s = ', ') => (a || []).join(s),
    keys: o => Object.keys(o || {}),
    values: o => Object.values(o || {}),
    uniq: a => [...new Set(a || [])],
    now: () => new Date(),
    date: (d, o) => new Date(d ?? Date.now()).toLocaleDateString(undefined, o),
    time: (d, o) => new Date(d ?? Date.now()).toLocaleTimeString(undefined, o),
    json: x => JSON.stringify(x, null, 2),
    sleep: ms => new Promise(r => setTimeout(r, ms)),
    $: s => document.querySelector(s),
    $$: s => [...document.querySelectorAll(s)],
  };

  const fmt = v => {
    if (v == null) return '';
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch { return String(v); } }
    return String(v);
  };
  const unesc = s => s.replace(/\\(["'`\\])/g, '$1').replace(/\\n/g, '\n');
  const classVal = v => {
    if (!v) return '';
    if (typeof v === 'string') return v;
    if (Array.isArray(v)) return v.map(classVal).filter(Boolean).join(' ');
    if (typeof v === 'object') return Object.keys(v).filter(k => v[k]).join(' ');
    return String(v);
  };
  const lit = v => {
    if (v === 'true') return true;
    if (v === 'false') return false;
    if (v === 'null') return null;
    if (v !== '' && !isNaN(v)) return +v;
    return v;
  };

  const def = (o, k, v) => Object.defineProperty(o, k, { value: v, writable: true, enumerable: true, configurable: true });
  const defAll = (o, src) => { for (const k of Object.keys(src)) def(o, k, src[k]); return o; };

  const fcache = new Map();
  function compile(code, stmt) {
    const key = (stmt ? 's:' : 'e:') + code;
    let f = fcache.get(key);
    if (!f) {
      f = new Function('__s', '$event', '$el',
        'with(__s){' + (stmt ? code : 'return (' + code + '\n)') + '\n}');
      fcache.set(key, f);
    }
    return f;
  }

  function splitTop(s) {
    const out = []; let d = 0, q = null, cur = '';
    for (const c of s) {
      if (q) { cur += c; if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; cur += c; continue; }
      if ('([{'.includes(c)) d++;
      if (')]}'.includes(c)) d--;
      if (c === ',' && d === 0) { out.push(cur); cur = ''; continue; }
      cur += c;
    }
    if (cur.trim()) out.push(cur);
    return out.map(x => x.trim());
  }

  function dedent(s) {
    const lines = s.replace(/\t/g, '  ').split('\n');
    let min = Infinity;
    for (const l of lines) if (l.trim()) min = Math.min(min, l.match(/^ */)[0].length);
    return min === Infinity ? s : lines.map(l => l.slice(min)).join('\n');
  }

  async function fetchText(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Could not load ${url} (${r.status})`);
    return r.text();
  }

  async function expandIncludes(src, depth = 0) {
    if (depth > 10) throw new Error('include nested too deeply');
    const out = [];
    for (const line of src.split('\n')) {
      const m = line.match(/^(\s*)include\s+["']?([^"'\s]+)["']?\s*$/);
      if (m) {
        const sub = await expandIncludes(dedent(await fetchText(m[2])), depth + 1);
        for (const l of sub.split('\n')) out.push(l.trim() ? m[1] + l : l);
      } else out.push(line);
    }
    return out.join('\n');
  }

  /* ----------------------------- parser ---------------------------- */
  function parse(src) {
    const root = { kids: [], indent: -1, text: '', line: 0 };
    const stack = [root];
    src.split('\n').forEach((raw, i) => {
      if (!raw.trim()) return;
      const ex = raw.replace(/\t/g, '  ');
      const text = ex.trim();
      if (text.startsWith('//')) return;
      const indent = ex.match(/^ */)[0].length;
      const node = { text, indent, line: i + 1, kids: [] };
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
      stack[stack.length - 1].kids.push(node);
      stack.push(node);
    });
    return root;
  }

  function rawLines(node) {
    if (!node.kids.length) return [];
    const base = node.kids[0].indent;
    const out = [];
    (function walk(n) {
      for (const k of n.kids) {
        out.push(' '.repeat(Math.max(0, k.indent - base)) + k.text);
        walk(k);
      }
    })(node);
    return out;
  }

  function readStr(t, i) {
    const q = t[i]; let j = i + 1, s = '';
    while (j < t.length && t[j] !== q) {
      if (t[j] === '\\' && j + 1 < t.length) { s += t[j] + t[j + 1]; j += 2; continue; }
      s += t[j++];
    }
    return [unesc(s), j + 1];
  }

  function matchBrace(t, i) {
    let d = 0, q = null;
    for (let j = i; j < t.length; j++) {
      const c = t[j];
      if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') d++;
      else if (c === '}' && --d === 0) return j;
    }
    return t.length - 1;
  }

  function parseTag(text) {
    const m = text.match(/^([A-Za-z][\w-]*)?((?:[.#][\w-]+)*)/);
    const p = { kw: null, tag: m[1] || 'div', classes: [], id: null, attrs: [], texts: [] };
    (m[2].match(/[.#][\w-]+/g) || []).forEach(x =>
      x[0] === '.' ? p.classes.push(x.slice(1)) : (p.id = x.slice(1)));
    let i = m[0].length;
    const n = text.length;
    while (i < n) {
      const c = text[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === ':' && /\s/.test(text[i + 1] || ' ')) {
        p.texts.push({ str: text.slice(i + 1).trim() });
        break;
      }
      if (c === '"' || c === "'" || c === '`') {
        const [s, end] = readStr(text, i);
        p.texts.push({ str: s }); i = end; continue;
      }
      if (c === '{') {
        const end = matchBrace(text, i);
        p.texts.push({ expr: text.slice(i + 1, end) }); i = end + 1; continue;
      }
      const am = text.slice(i).match(/^[@:]?[\w$-]+(?:\.[\w-]+)*/);
      if (!am) { i++; continue; }
      const name = am[0]; i += name.length;
      if (text[i] !== '=') { p.attrs.push({ name, kind: 'bool' }); continue; }
      i++;
      const v = text[i];
      if (v === '"' || v === "'" || v === '`') {
        const [s, end] = readStr(text, i);
        p.attrs.push({ name, kind: 'str', val: s }); i = end;
      } else if (v === '{') {
        const end = matchBrace(text, i);
        p.attrs.push({ name, kind: 'expr', val: text.slice(i + 1, end) }); i = end + 1;
      } else {
        const bm = text.slice(i).match(/^\S*/)[0];
        p.attrs.push({ name, kind: 'bare', val: bm }); i += bm.length;
      }
    }
    return p;
  }

  function info(node) {
    if (node.p) return node.p;
    const t = node.text;
    let p;
    if (t[0] === '|') p = { kw: 'pipe', rest: t.slice(1).replace(/^ /, '') };
    else {
      const m = t.match(/^(\w+)(?:\s+([\s\S]*))?$/);
      p = m && KW.has(m[1]) ? { kw: m[1], rest: (m[2] || '').trim() } : parseTag(t);
    }
    return (node.p = p);
  }

  /* ------------------------------ app ------------------------------ */
  class App {
    constructor(tree, el) {
      this.tree = tree; this.el = el;
      this.comps = {}; this.loaders = {}; this.glViews = [];
      this.mounts = []; this.everys = []; this.timers = [];
      this.persisted = new Set(); this.once = new Set();
      this.proxies = new WeakMap();
      this.pending = false; this.mounted = false;
      this.base = Object.create(helpers);
      this.state = this.reactive(this.base);
      this.scope = Object.create(this.state);
    }

    reactive(o) {
      if (o === null || typeof o !== 'object') return o;
      const proto = Object.getPrototypeOf(o);
      if (!(Array.isArray(o) || proto === Object.prototype || proto === null || proto === helpers)) return o;
      if (this.proxies.has(o)) return this.proxies.get(o);
      const app = this;
      const p = new Proxy(o, {
        get(t, k, r) { return app.reactive(Reflect.get(t, k, r)); },
        set(t, k, v) {
          const old = t[k];
          Reflect.set(t, k, v);
          if (old !== v) app.schedule();
          return true;
        },
        deleteProperty(t, k) { const ok = Reflect.deleteProperty(t, k); app.schedule(); return ok; },
      });
      this.proxies.set(o, p);
      return p;
    }

    schedule() {
      if (this.pending) return;
      this.pending = true;
      Promise.resolve().then(() => { this.pending = false; this.render(); });
    }

    /* ---- evaluation ---- */
    ev(code, scope, node) {
      try { return compile(code, false)(scope); }
      catch (e) { console.warn(`[simple] ${e.message}${node ? ' (line ' + node.line + ')' : ''}: ${code}`); }
    }
    run(code, scope, e, el) {
      try {
        const r = compile(code, true)(scope, e, el);
        if (r && r.catch) r.catch(err => console.warn('[simple] ' + err.message));
      } catch (err) { console.warn('[simple] ' + err.message + ': ' + code); }
    }
    interp(str, scope, node) {
      return str.replace(/\\\{|\{((?:[^{}]|\{[^{}]*\})*)\}/g,
        (m, e) => m === '\\{' ? '{' : fmt(this.ev(e, scope, node)));
    }
    valueOf(str, scope, node) {
      str = str.trim();
      const m = str.match(/^"((?:[^"\\]|\\.)*)"$/) || str.match(/^'((?:[^'\\]|\\.)*)'$/);
      return m ? this.interp(unesc(m[1]), scope, node) : this.ev(str, scope, node);
    }

    /* ---- init phase (top level, runs once) ---- */
    init() {
      const walk = n => n.kids.forEach(k => {
        const p = info(k);
        if (p.kw === 'component' || p.kw === 'def') {
          const m = p.rest.match(/^([A-Za-z]\w*)\s*(?:\(([\s\S]*)\))?$/);
          if (m) this.comps[m[1]] = {
            kids: k.kids,
            params: splitTop(m[2] || '').map(s => {
              const i = s.indexOf('=');
              return i < 0 ? { name: s } : { name: s.slice(0, i).trim(), def: s.slice(i + 1).trim() };
            }),
          };
        }
        walk(k);
      });
      walk(this.tree);

      for (const k of this.tree.kids)
        if (info(k).kw === 'persist')
          info(k).rest.split(/[\s,]+/).filter(Boolean).forEach(n => this.persisted.add(n));

      this.base.$hash = location.hash.slice(1);
      this.base.$reload = n => this.loaders[n] && this.loaders[n]();
      this._hash = () => { this.state.$hash = location.hash.slice(1); };
      window.addEventListener('hashchange', this._hash);

      for (const node of this.tree.kids) {
        const p = info(node);
        switch (p.kw) {
          case 'set': case 'let': {
            const m = p.rest.match(/^([\w$]+)\s*=?\s*([\s\S]*)$/);
            if (!m) break;
            const expr = m[2] || rawLines(node).join('\n');
            let val = expr ? this.ev(expr, this.scope, node) : undefined;
            if (this.persisted.has(m[1])) {
              try {
                const s = localStorage.getItem('simple:' + m[1]);
                if (s !== null) val = JSON.parse(s);
              } catch { /* ignore */ }
            }
            this.base[m[1]] = val;
            break;
          }
          case 'fn': {
            const m = p.rest.match(/^([\w$]+)\s*\(([^)]*)\)\s*(?:=\s*([\s\S]+))?$/);
            if (!m) break;
            const body = m[3] ? `(${m[3]})` : `{${rawLines(node).join('\n')}}`;
            const asy = /\bawait\b/.test(body) ? 'async ' : '';
            this.base[m[1]] = this.ev(`${asy}(${m[2]}) => ${body}`, this.scope, node);
            break;
          }
          case 'load': {
            const m = p.rest.match(/^([\w$]+)\s+from\s+([\s\S]+?)(?:\s+as\s+(text|json))?$/);
            if (!m) break;
            const [, name, urlExpr, as] = m;
            this.base[name] = null; this.base[name + 'Loading'] = true; this.base[name + 'Error'] = null;
            this.loaders[name] = async () => {
              const S = this.state;
              try {
                const url = this.valueOf(urlExpr, this.scope, node);
                S[name + 'Loading'] = true; S[name + 'Error'] = null;
                const r = await fetch(url);
                if (!r.ok) throw new Error(r.status + ' ' + r.statusText);
                S[name] = as === 'text' ? await r.text() : await r.json();
              } catch (e) { S[name + 'Error'] = e.message; }
              finally { S[name + 'Loading'] = false; }
            };
            this.loaders[name]();
            break;
          }
          case 'on': {
            const m = p.rest.match(/^(\w+)\s*:?\s*([\s\S]*)$/);
            if (m && m[1] === 'mount') this.mounts.push(m[2] || rawLines(node).join('\n'));
            break;
          }
          case 'every': {
            const m = p.rest.match(/^(\d+(?:\.\d+)?)\s*(ms|s)?\s*:?\s*([\s\S]*)$/);
            if (m) this.everys.push({
              ms: +m[1] * (m[2] === 's' ? 1000 : m[2] === 'ms' ? 1 : 1),
              code: m[3] || rawLines(node).join('\n'),
            });
            break;
          }
        }
      }
    }

    /* ---- render ---- */
    render() {
      const c = this.el;
      const a = document.activeElement;
      let idx = -1, ss, se;
      if (a && a !== c && c.contains(a)) {
        idx = [...c.querySelectorAll('*')].indexOf(a);
        try { ss = a.selectionStart; se = a.selectionEnd; } catch { /* ignore */ }
      }
      const frag = document.createDocumentFragment();
      this.renderKids(this.tree.kids, this.scope, frag, true);
      c.replaceChildren(frag);
      if (idx >= 0) {
        const el = c.querySelectorAll('*')[idx];
        if (el) {
          el.focus({ preventScroll: true });
          try { if (ss != null) el.setSelectionRange(ss, se); } catch { /* ignore */ }
        }
      }
      for (const k of this.persisted) {
        try { localStorage.setItem('simple:' + k, JSON.stringify(this.base[k])); } catch { /* ignore */ }
      }
      if (!this.mounted) {
        this.mounted = true;
        this.mounts.forEach(code => this.run(code, this.scope));
        this.everys.forEach(e => this.timers.push(setInterval(() => this.run(e.code, this.scope), e.ms)));
      }
    }

    destroy() {
      this.timers.forEach(clearInterval);
      this.glViews.forEach(v => v.destroy());
      window.removeEventListener('hashchange', this._hash);
    }

    renderKids(kids, scope, parent, isRoot) {
      for (let i = 0; i < kids.length; i++) {
        const node = kids[i], p = info(node);
        if (INIT_ONLY.has(p.kw)) continue;
        switch (p.kw) {
          case 'set': case 'let': case 'calc': {
            if (isRoot && p.kw !== 'calc') break;
            const m = p.rest.match(/^([\w$]+)\s*=\s*([\s\S]+)$/);
            if (m) def(scope, m[1], this.ev(m[2], scope, node));
            break;
          }
          case 'if': {
            const chain = [{ node, cond: p.rest }];
            let j = i + 1;
            while (j < kids.length) {
              const q = info(kids[j]);
              if (q.kw === 'elif') chain.push({ node: kids[j], cond: q.rest });
              else if (q.kw === 'else') {
                const isIf = /^if\s/.test(q.rest);
                chain.push({ node: kids[j], cond: isIf ? q.rest.slice(3) : null });
                if (!isIf) { j++; break; }
              } else break;
              j++;
            }
            i = j - 1;
            for (const c of chain) {
              if (c.cond == null || this.ev(c.cond, scope, c.node)) {
                this.renderKids(c.node.kids, scope, parent, false);
                break;
              }
            }
            break;
          }
          case 'elif': case 'else': break;
          case 'for': {
            const m = p.rest.match(/^([\w$]+)(?:\s*,\s*([\w$]+))?\s+(?:in|of)\s+([\s\S]+)$/);
            if (!m) { console.warn('[simple] bad for (line ' + node.line + ')'); break; }
            const it = this.ev(m[3], scope, node);
            let entries = [];
            if (typeof it === 'number') entries = Array.from({ length: Math.max(0, it) }, (_, k) => [k + 1, k]);
            else if (it == null) entries = [];
            else if (Array.isArray(it) || typeof it === 'string' || (typeof it === 'object' && Symbol.iterator in it))
              entries = Array.from(it).map((v, k) => [v, k]);
            else if (typeof it === 'object') entries = Object.entries(it).map(([k, v]) => [v, k]);
            const nx = kids[i + 1];
            const hasElse = nx && info(nx).kw === 'else' && !/^if\s/.test(info(nx).rest);
            if (hasElse) i++;
            if (!entries.length) {
              if (hasElse) this.renderKids(nx.kids, scope, parent, false);
              break;
            }
            entries.forEach(([v, k], n) => {
              const s = Object.create(scope);
              def(s, m[1], v);
              if (m[2]) def(s, m[2], k);
              def(s, '$index', n);
              this.renderKids(node.kids, s, parent, false);
            });
            break;
          }
          case 'repeat': {
            const m = p.rest.match(/^([\s\S]+?)(?:\s+as\s+([\w$]+))?$/);
            const n = Math.max(0, Number(this.ev(m[1], scope, node)) || 0);
            for (let k = 0; k < n; k++) {
              const s = Object.create(scope);
              def(s, '$index', k); if (m[2]) def(s, m[2], k);
              this.renderKids(node.kids, s, parent, false);
            }
            break;
          }
          case 'slot': {
            const sl = scope[SLOT];
            if (sl) this.renderKids(sl.kids, sl.scope, parent, false);
            break;
          }
          case 'pipe':
            parent.appendChild(document.createTextNode(this.interp(p.rest, scope, node)));
            break;
          case 'html': {
            const t = document.createElement('template');
            t.innerHTML = fmt(this.valueOf(p.rest, scope, node));
            parent.appendChild(t.content);
            break;
          }
          case 'title': document.title = fmt(this.valueOf(p.rest, scope, node)); break;
          case 'log': console.log(this.valueOf(p.rest, scope, node)); break;
          default: this.renderElement(node, p, scope, parent);
        }
      }
    }

    renderElement(node, p, scope, parent) {
      const t = p.tag;
      if (/^[A-Z]/.test(t)) return this.renderComponent(node, p, scope, parent);
      if (t === 'script') {
        if (!this.once.has(node)) {
          this.once.add(node);
          this.run(rawLines(node).join('\n'), scope);
        }
        return;
      }
      if (t === 'update' || t === 'start') {
        const r = document.createElement(t);
        r.textContent = [...p.texts.map(x => x.str || ''), ...rawLines(node)].join('\n');
        parent.appendChild(r);
        return;
      }
      const svg = t === 'svg' || (parent.namespaceURI === SVG_NS && parent.tagName !== 'foreignObject');
      const el = svg ? document.createElementNS(SVG_NS, t) : document.createElement(t);
      if (p.classes.length) el.setAttribute('class', p.classes.join(' '));
      if (p.id) el.id = p.id;
      const binds = [];

      for (const a of p.attrs) {
        const { name, kind, val } = a;
        if (name[0] === '@') {
          const [ev, ...mods] = name.slice(1).split('.');
          const fire = (e, extra) => this.run(val, extra ? defAll(Object.create(scope), extra) : scope, e, el);
          (el._h || (el._h = {}))[ev] = fire;
          el.addEventListener(ev, e => {
            if (mods.includes('prevent')) e.preventDefault();
            if (mods.includes('stop')) e.stopPropagation();
            if (mods.includes('enter') && e.key !== 'Enter') return;
            fire(e);
          }, { once: mods.includes('once') });
        } else if (name === 'bind') {
          binds.push(val);
        } else if (name[0] === ':') {
          setAttr(el, name.slice(1), this.ev(val, scope, node));
        } else {
          let v;
          if (kind === 'bool') v = true;
          else if (kind === 'expr') v = this.ev(val, scope, node);
          else if (kind === 'str') v = this.interp(val, scope, node);
          else v = val;
          setAttr(el, name, v);
        }
      }

      for (const tk of p.texts)
        el.appendChild(document.createTextNode(
          tk.expr !== undefined ? fmt(this.ev(tk.expr, scope, node)) : this.interp(tk.str, scope, node)));

      if (t === 'style') el.appendChild(document.createTextNode(rawLines(node).join('\n')));
      else this.renderKids(node.kids, scope, el, false);

      for (const path of binds) this.bind(el, path, scope, node);
      if (t === 'gl' || t === 'canvas3d') { parent.appendChild(window.SimpleGL.attach(this, node, el)); return; }
      parent.appendChild(el);
    }

    bind(el, path, scope, node) {
      const cur = this.ev(path, scope, node);
      const type = (el.type || '').toLowerCase();
      if (type === 'checkbox') {
        el.checked = !!cur;
        el.addEventListener('change', () => this.run(`${path} = $el.checked`, scope, null, el));
      } else if (type === 'radio') {
        el.checked = el.value == cur;
        el.addEventListener('change', () => { if (el.checked) this.run(`${path} = $el.value`, scope, null, el); });
      } else {
        el.value = cur == null ? '' : cur;
        const num = type === 'number' || type === 'range';
        const evt = el.tagName === 'SELECT' ? 'change' : 'input';
        el.addEventListener(evt, () =>
          this.run(`${path} = ${num ? '$el.valueAsNumber' : '$el.value'}`, scope, null, el));
      }
    }

    renderComponent(node, p, scope, parent) {
      const cdef = this.comps[p.tag];
      if (!cdef) { console.warn(`[simple] unknown component ${p.tag} (line ${node.line})`); return; }
      const cs = Object.create(this.scope);
      const props = {};
      for (const a of p.attrs) {
        const { name, kind, val } = a;
        if (name[0] === '@') {
          const ev = name.slice(1).split('.')[0];
          props['on' + ev[0].toUpperCase() + ev.slice(1)] = (e) => this.run(val, scope, e);
        } else if (name[0] === ':') props[name.slice(1)] = this.ev(val, scope, node);
        else if (kind === 'bool') props[name] = true;
        else if (kind === 'expr') props[name] = this.ev(val, scope, node);
        else if (kind === 'str') props[name] = this.interp(val, scope, node);
        else props[name] = lit(val);
      }
      def(cs, '$props', props);
      def(cs, 'text', p.texts.map(tk =>
        tk.expr !== undefined ? fmt(this.ev(tk.expr, scope, node)) : this.interp(tk.str, scope, node)).join(' '));
      for (const k in props) def(cs, k, props[k]);
      for (const prm of cdef.params)
        def(cs, prm.name, props[prm.name] !== undefined ? props[prm.name]
          : prm.def ? this.ev(prm.def, cs, node) : undefined);
      def(cs, SLOT, { kids: node.kids, scope });
      this.renderKids(cdef.kids, cs, parent, false);
    }
  }

  function setAttr(el, name, v) {
    if (name === 'class') {
      const c = classVal(v);
      if (c) el.setAttribute('class', ((el.getAttribute('class') || '') + ' ' + c).trim());
      return;
    }
    if (name === 'style' && v && typeof v === 'object') {
      for (const k in v) k.startsWith('--') ? el.style.setProperty(k, v[k]) : (el.style[k] = v[k]);
      return;
    }
    if (PROPS.has(name) && name in el) { el[name] = name === 'value' ? (v == null ? '' : v) : !!v; return; }
    if (v === false || v == null) el.removeAttribute(name);
    else el.setAttribute(name, v === true ? '' : v);
  }

  /* --------------------------- SimpleGL loader --------------------------- */
  // simplegl.js is fetched from the same folder as this script, only when needed.
  const SELF_SRC = (document.currentScript && document.currentScript.src) || '';
  let glPromise = null;
  function loadGL() {
    if (window.SimpleGL) return Promise.resolve();
    if (!glPromise) glPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = SELF_SRC ? SELF_SRC.replace(/[^/]*$/, '') + 'gl_module.js' : 'gl_module.js';
      s.onload = res;
      s.onerror = () => rej(new Error('Could not load simplegl.js (keep it next to script.js)'));
      document.head.appendChild(s);
    });
    return glPromise;
  }

  /* ------------------------------ boot ----------------------------- */
  const apps = [];

  async function mount(src, container) {
    try {
      src = await expandIncludes(dedent(src));
      if (/^\s*(gl|canvas3d)(?=[\s.#:])/m.test(src)) await loadGL();
      const app = new App(parse(src), container);
      app.init();
      app.render();
      apps.push(app);
      return app;
    } catch (e) {
      console.error('[simple]', e);
      const pre = document.createElement('pre');
      pre.style.cssText = 'color:#b00020;background:#fdecea;padding:12px;border-radius:8px;white-space:pre-wrap';
      pre.textContent = 'SimpleHTML error: ' + e.message;
      container.replaceChildren(pre);
    }
  }

  async function boot() {
    const jobs = [];
    document.querySelectorAll('script[type="text/simple"],script[type="text/simplehtml"],script[type="text/sml"]').forEach(s => {
      let host = s.dataset.target && document.querySelector(s.dataset.target);
      if (!host) { host = document.createElement('div'); host.className = 'simple-app'; s.after(host); }
      const srcAttr = s.getAttribute('src');
      jobs.push((srcAttr ? fetchText(srcAttr) : Promise.resolve(s.textContent))
        .then(src => mount(src, host))
        .catch(e => mount('', host).then(() => {
          host.textContent = 'SimpleHTML error: ' + e.message;
        })));
    });
    document.querySelectorAll('[data-simple]').forEach(el => {
      jobs.push(fetchText(el.getAttribute('data-simple'))
        .then(src => mount(src, el))
        .catch(e => { el.textContent = 'SimpleHTML error: ' + e.message; }));
    });
    await Promise.all(jobs);
  }

  window.SimpleHTML = window.SimpleML = { mount, parse, apps, loadGL, internals: { compile, fetchText }, version: '2.1.0' };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
