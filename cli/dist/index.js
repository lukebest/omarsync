#!/usr/bin/env node
import { readFileSync, mkdirSync, statSync, writeFileSync, renameSync, appendFileSync, accessSync, constants, existsSync, lstatSync, rmSync, realpathSync, mkdtempSync, chmodSync, unlinkSync, copyFileSync, readdirSync, symlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir, tmpdir } from 'node:os';
import { spawnSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as readline from 'node:readline';

let h$1 = class h extends Error {
  loc;
  title;
  hint;
  type = "VisulimaError";
  constructor({ cause: t, hint: i, location: e, message: r, name: a, stack: o, title: c }) {
    super(r, { cause: t }), this.title = c, this.name = a, this.stack = o ?? this.stack, this.loc = e, this.hint = i;
  }
  setLocation(t) {
    this.loc = t;
  }
  setName(t) {
    this.name = t;
  }
  setMessage(t) {
    this.message = t;
  }
  setHint(t) {
    this.hint = t;
  }
};

let o$1 = class o extends h$1 {
  optionName;
  value;
  constructor(e, t, a) {
    super({ hint: `Pass a valid ${a} value for '${e}'.`, message: `Invalid ${a} value '${t}' for option '${e}'`, name: "INVALID_VALUE", title: "Invalid Value" }), this.optionName = e, this.value = t, Object.setPrototypeOf(this, o.prototype);
  }
};

class o extends h$1 {
  optionName;
  constructor(t) {
    super({ cause: void 0, hint: `Remove the duplicate option '${t}' from your command line arguments.`, location: void 0, message: `Option '${t}' is already set`, name: "ALREADY_SET", stack: void 0, title: "Option Already Set" }), this.optionName = t, Object.setPrototypeOf(this, o.prototype);
  }
}

let t$2 = class t extends h$1 {
  optionName;
  constructor(o) {
    super({ cause: void 0, hint: `Check your option definitions or remove the unknown option '${o}' from your command line arguments.`, location: void 0, message: `Unknown option: --${o}`, name: "UNKNOWN_OPTION", stack: void 0, title: "Unknown Option" }), this.optionName = `--${o}`, Object.setPrototypeOf(this, t.prototype);
  }
};

class e extends h$1 {
  value;
  constructor(t) {
    super({ hint: "Use a defined option or add a defaultOption to capture this value.", message: `Unknown value: ${t}`, name: "UNKNOWN_VALUE", title: "Unknown Value" }), this.value = t, Object.setPrototypeOf(this, e.prototype);
  }
}

let t$1 = class t extends h$1 {
  constructor(o, e) {
    super({ cause: void 0, hint: e, location: void 0, message: o, name: "INVALID_DEFINITIONS", stack: void 0, title: "Invalid Option Definition" }), Object.setPrototypeOf(this, t.prototype);
  }
};

const P$2 = (e) => e === Boolean || typeof e == "function" && e.name === "Boolean";
const L = (e) => e === Number || typeof e == "function" && e.name === "Number";
const W = (e) => e === String || typeof e == "function" && e.name === "String";
const D$1 = (e, t, a) => {
  const l = Number(e);
  if (t && Number.isNaN(l) && String(e).trim().toLowerCase() !== "nan") throw new o$1(a ?? "", String(e), "Number");
  return l;
};
const ee = (e, t, a = {}) => {
  const { optionName: l, strictTypes: m } = a;
  return Array.isArray(e) ? P$2(t) ? e.map(Boolean) : L(t) ? e.map((p) => D$1(p, m, l)) : W(t) ? e.map(String) : e.map((p) => t(String(p))) : e === null ? null : P$2(t) ? !!e : L(t) ? D$1(e, m, l) : W(t) ? typeof e == "string" ? e : String(e) : t(typeof e == "string" ? e : String(e));
};
const v$2 = (e, t, a, ...l) => {
  e && console.debug(`[command-line-args:${a}] ${t}`, ...l);
};
const ne = /-([a-z])/g;
const ie = /^\d+$/;
const te = (e) => e.codePointAt(0) === 95;
const q$1 = (e, t) => Array.isArray(e) ? [...e, ...t] : [e, ...t];
const H = (e) => e === "__proto__" || e === "constructor" || e === "prototype";
const F$1 = (e, t, a, l = false) => {
  e[t] === void 0 ? e[t] = l ? [a] : a : l && Array.isArray(e[t]) ? e[t].push(a) : e[t] = [e[t], a];
};
const J$1 = (e, t, a, l, m) => {
  let p = t.get(e) ?? a.get(e);
  if (!p && l) {
    const g = e.toLowerCase();
    p = l.get(g) ?? m?.get(g);
  }
  return p;
};
const oe = (e$1, t, a, l) => {
  const m = a.debug ?? false;
  v$2(m, "resolveArgs called with options:", "resolver", { partial: a.partial, stopAtFirstUnknown: a.stopAtFirstUnknown }), v$2(m, "Starting argument resolution", "resolver"), v$2(m, "Tokens:", "resolver", e$1), v$2(m, "Definitions:", "resolver", t), v$2(m, "Processing tokens...", "resolver");
  const p = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map(), d = a.caseInsensitive ? /* @__PURE__ */ new Map() : void 0, f = a.caseInsensitive ? /* @__PURE__ */ new Map() : void 0, o$1 = a.camelCase ? /* @__PURE__ */ new Map() : void 0, h = a.camelCase ? /* @__PURE__ */ new Map() : void 0;
  for (const n of t) if (p.set(n.name, n), n.alias && g.set(n.alias, n), a.caseInsensitive && d && (d.set(n.name.toLowerCase(), n), n.alias && f && f.set(n.alias.toLowerCase(), n)), a.camelCase && o$1 && h) {
    const i = n.name.replaceAll(ne, (s, y) => y.toUpperCase());
    o$1.set(n.name, i), h.set(i, n.name);
  }
  const c = /* @__PURE__ */ Object.create(null), u = /* @__PURE__ */ Object.create(null), T = [], $ = [], I = /* @__PURE__ */ new Set();
  let j = false;
  const S = t.find((n) => n.defaultOption), Q = t.some((n) => n.group), M = t.find((n) => L(n.type));
  for (let n = 0; n < e$1.length; n++) {
    const i = e$1[n];
    if (i.kind === "option-terminator") {
      c._unknown = l.slice(i.index), j = true;
      break;
    }
    if (i.kind === "option" && i.name) {
      let s = J$1(i.name, p, g, d, f);
      !s && i.value === void 0 && M && ie.test(i.name) && (s = M, i.value = i.name, i.name = M.name);
      let y = false;
      if (!s && a.negation && i.value === void 0 && i.name.startsWith("no-")) {
        const w = i.name.slice(3), b = J$1(w, p, g, d, f);
        b?.type && P$2(b.type) && (s = b, y = true);
      }
      const r = s ? s.name : i.name, x = s?.multiple, A = s?.lazyMultiple;
      if (Object.hasOwn(u, r) && u[r] !== void 0 && !x && !A && !a.partial) throw new o(r);
      if (!s && a.partial) {
        const w = i.rawName ?? `--${i.name}${i.value !== void 0 && i.inlineValue ? `=${i.value}` : ""}`;
        T.push({ index: i.index, value: w });
        continue;
      }
      if (!s && a.stopAtFirstUnknown) {
        c._unknown = l.slice(i.index);
        break;
      }
      if (!s && !a.partial) throw new t$2(i.name);
      if (i.value === void 0) {
        const w = e$1[n + 1], b = w?.kind === "option" && !("name" in w) && w.value !== void 0, O = w && s && !(s.type && P$2(s.type)) && (w.kind === "positional" || b), G = s && s.defaultOption && !s.multiple && !s.lazyMultiple;
        if (O && (!s?.defaultOption || G)) if (x) {
          let N = n + 1;
          const U = [];
          for (; N < e$1.length && (e$1[N].kind === "positional" || e$1[N].kind === "option" && !("name" in e$1[N]) && e$1[N].value !== void 0); ) U.push(e$1[N].value), I.add(e$1[N].index), N++;
          u[r] = u[r] === void 0 ? U : q$1(u[r], U), n = N - 1;
        } else A ? (F$1(u, r, w.value, true), I.add(w.index), n++) : (u[r] = w.value, I.add(w.index), n++);
        else s?.type && P$2(s.type) ? F$1(u, r, !y, x) : (x || A) && u[r] !== void 0 ? F$1(u, r, null, true) : u[r] = x ? [] : null;
      } else {
        let { value: w } = i;
        if (s?.type && P$2(s.type)) switch (w) {
          case "": {
            if (a.partial) {
              const O = `${i.rawName ?? `--${i.name}`}${i.value ? `=${i.value}` : ""}`;
              $.push({ index: i.index, value: O }), w = true;
            } else throw new t$2(i.name);
            break;
          }
          case "false": {
            w = false;
            break;
          }
          case "true": {
            w = true;
            break;
          }
          default:
            w = true;
        }
        const b = [w];
        if (x) {
          let O = n + 1;
          for (; O < e$1.length && e$1[O].kind === "positional"; ) b.push(e$1[O].value), I.add(e$1[O].index), O++;
          n = O - 1;
        }
        u[r] === void 0 ? u[r] = x || A ? b : w : x || A ? u[r] = q$1(u[r], b) : u[r] = w;
      }
    } else if (i.kind === "positional" && a.stopAtFirstUnknown && !I.has(i.index) && !S) {
      v$2(m, `Found unconsumed positional token at index ${String(i.index)}, stopping processing`, "resolver"), c._unknown = l.slice(i.index);
      break;
    }
  }
  for (const [n, i] of Object.entries(u)) {
    const s = p.get(n);
    s && (s.multiple || s.lazyMultiple) && !Array.isArray(i) && (u[n] = [i]);
  }
  const Y = (n) => n.kind === "option" && !p.has(n.name ?? "") && !g.has(n.name ?? "") && (!a.caseInsensitive || !d?.has(n.name?.toLowerCase() ?? "") && !f?.has(n.name?.toLowerCase() ?? ""));
  let C = -1, E = Number.POSITIVE_INFINITY;
  if (a.stopAtFirstUnknown && !j && (C = e$1.findIndex((n) => Y(n)), C !== -1 && (E = e$1[C].index)), S) {
    const n = [], i = [];
    for (const s of e$1) s.kind === "positional" && !I.has(s.index) && s.index < E && (n.push(s.value), i.push(s));
    if (n.length > 0) {
      const s = u[S.name], y = S.multiple ?? S.lazyMultiple;
      s === void 0 ? y ? (i.forEach((r) => I.add(r.index)), u[S.name] = n) : (I.add(i[0].index), u[S.name] = n[0]) : y && (i.forEach((r) => I.add(r.index)), u[S.name] = Array.isArray(s) ? [...n, ...s] : [...n, s]);
    }
  }
  if (!a.partial) {
    for (const n of e$1) if (n.kind === "positional" && !I.has(n.index)) throw new e(l[n.index]);
  }
  if (a.partial && !a.stopAtFirstUnknown) {
    const n = [...T];
    for (const i of $) n.push({ index: i.index, value: i.value });
    for (const i of e$1) i.kind === "positional" && !I.has(i.index) && n.push({ index: i.index, value: l[i.index] });
    n.length > 0 && (n.sort((i, s) => i.index - s.index), c._unknown = n.map((i) => i.value));
  }
  if (a.stopAtFirstUnknown && !j) {
    const n = e$1.findIndex((s) => s.kind === "positional" && !I.has(s.index));
    let i = -1;
    if (C !== -1 && n !== -1 ? i = Math.min(C, n) : C !== -1 ? i = C : n !== -1 && (i = n), i >= 0) {
      const s = e$1[i].index;
      c._unknown = l.slice(s);
    }
  }
  for (const [n, i] of Object.entries(u)) {
    const s = a.camelCase ? o$1?.get(n) ?? n : n, y = p.get(n);
    y?.type ? c[s] = ee(i, y.type, { optionName: y.name, strictTypes: a.strictTypes }) : c[s] = i === void 0 ? null : i;
  }
  for (const n of t) {
    const i = a.camelCase ? o$1?.get(n.name) ?? n.name : n.name;
    !(i in c) && n.defaultValue !== void 0 && (n.multiple ?? n.lazyMultiple ? c[i] = Array.isArray(n.defaultValue) ? [...n.defaultValue] : [n.defaultValue] : c[i] = n.defaultValue);
  }
  if (Q) {
    const n = {}, i = {}, s = {};
    for (const r of t) if (r.group) {
      const x = Array.isArray(r.group) ? r.group : [r.group];
      for (const A of x) H(A) || (n[A] ??= {});
    }
    for (const r of Object.keys(c)) if (!te(r)) {
      i[r] = c[r];
      let x = r;
      a.camelCase && (x = h?.get(r) ?? r);
      const A = p.get(x);
      if (A?.group) {
        const w = Array.isArray(A.group) ? A.group : [A.group];
        for (const b of w) H(b) || n[b] && (n[b][r] = c[r]);
      } else s[r] = c[r];
    }
    const y = { _all: i };
    for (const [r, x] of Object.entries(n)) y[r] = x;
    Object.keys(s).length > 0 && (y._none = s), c._unknown && (y._unknown = c._unknown), Object.keys(c).forEach((r) => delete c[r]), Object.assign(c, y);
  }
  const z = Object.defineProperties({}, Object.getOwnPropertyDescriptors(c));
  return v$2(m, "Final parsed result:", "resolver", z), z;
};
const _$1 = "-".codePointAt(0);
const V = "=";
const ae = V.codePointAt(0);
const se = "--";
const le = "-";
const re = "--";
const K = (e) => e.length > 2 && e.startsWith(re);
const de = (e) => K(e) && !e.includes(V, 3);
const ce = (e) => K(e) && e.includes(V, 3);
const pe = (e) => {
  if (e.length !== 2 || e.codePointAt(0) !== _$1 || e.codePointAt(1) === _$1) return false;
  const t = e.codePointAt(1);
  return t !== void 0 && (t < 48 || t > 57);
};
const fe = (e) => {
  if (e.length <= 2 || e.codePointAt(0) !== _$1 || e.codePointAt(1) === _$1) return false;
  const t = e.codePointAt(1);
  return !(t !== void 0 && t >= 48 && t <= 57);
};
const ue = (e) => {
  const t = [];
  let a = 0, l = [], m = 0, p = -1, g = 0;
  for (; m < l.length || a < e.length; ) {
    let d;
    if (m < l.length ? (d = l[m], m++) : (d = e[a], a++), g > 0 ? g-- : p++, d === se) {
      t.push({ index: p, kind: "option-terminator" });
      const f = [...l.slice(m), ...e.slice(a)], o = f.map((h, c) => ({ index: p + c + 1, kind: "positional", value: h }));
      t.push(...o), p += f.length;
      break;
    }
    if (pe(d)) {
      const f = d.charAt(1);
      t.push({ index: p, kind: "option", name: f, rawName: d });
      continue;
    }
    if (fe(d) && !d.includes(V)) {
      const f = [];
      let o = "", h = false;
      for (let c = 1; c < d.length; c++) {
        const u = d.charAt(c);
        h ? o += u : u.codePointAt(0) === ae ? h = true : f.push(`${le}${u}`);
      }
      if (h) if (f.length > 0) {
        const c = f.pop();
        f.push(`${c}=${o}`);
      } else f.push(o);
      l = m < l.length ? [...f, ...l.slice(m)] : f, m = 0, g = f.length;
      continue;
    }
    if (de(d)) {
      const f = d.slice(2);
      t.push({ index: p, kind: "option", name: f, rawName: d });
      continue;
    }
    if (ce(d)) {
      const f = d.indexOf(V), o = d.slice(2, f), h = d.slice(f + 1);
      t.push({ index: p, inlineValue: true, kind: "option", name: o, rawName: d, value: h });
      continue;
    }
    if (d.length > 2 && d.codePointAt(0) === _$1 && d.codePointAt(1) !== _$1 && d.includes(V)) {
      const f = d.indexOf(V), o = d.charAt(1), h = d.slice(f + 1);
      t.push({ index: p, inlineValue: true, kind: "option", name: o, rawName: d, value: h });
      continue;
    }
    t.push({ index: p, kind: "positional", value: d });
  }
  return t;
};
const me = /\d/;
const he = (e) => typeof e == "function";
const we = (e, t, a) => {
  const l = a?.debug ?? false;
  v$2(l, "Validating definitions:", "validation", e, "caseInsensitive:", t);
  const m = /* @__PURE__ */ new Set(), p = /* @__PURE__ */ new Set(), g = /* @__PURE__ */ new Set(), d = /* @__PURE__ */ new Set();
  let f = 0;
  for (const o of e) {
    if (v$2(l, "Checking definition:", "validation", o), !o.name) throw v$2(l, "Validation failed: name is required", "validation"), new t$1("Invalid option definition: name is required");
    if (typeof o.name != "string") throw new t$1("Invalid option definition: name must be a string");
    if (o.name.trim() === "") throw new t$1("Invalid option definition: name cannot be empty");
    const h = t ? o.name.toLowerCase() : "";
    if (m.has(o.name) || t && g.has(h)) throw new t$1(`Invalid option definition: duplicate name '${o.name}'`);
    if (p.has(o.name) || t && d.has(h)) throw new t$1(`Invalid option definition: name '${o.name}' conflicts with an existing alias`);
    if (m.add(o.name), t && g.add(h), o.alias !== void 0) {
      if (typeof o.alias != "string") throw new t$1("Invalid option definition: alias must be a string");
      if (o.alias.length !== 1) throw new t$1("Invalid option definition: alias must be a single character");
      if (me.test(o.alias)) throw new t$1("Invalid option definition: alias cannot be numeric");
      if (o.alias === "-") throw new t$1('Invalid option definition: alias cannot be "-"');
      const c = t ? o.alias.toLowerCase() : "";
      if (p.has(o.alias) || t && d.has(c)) throw new t$1(`Invalid option definition: duplicate alias '${o.alias}'`);
      if (m.has(o.alias) || t && g.has(c)) throw new t$1(`Invalid option definition: alias '${o.alias}' conflicts with an existing option name`);
      p.add(o.alias), t && d.add(c);
    }
    if (o.defaultOption && (f++, o.type !== void 0 && P$2(o.type))) throw new t$1("Invalid option definition: defaultOption cannot be Boolean type");
    if (o.type !== void 0 && !(o.type === Boolean || o.type === Number || o.type === String || typeof o.type == "function" && he(o.type))) throw new t$1("Invalid option definition: invalid type");
  }
  if (f > 1) throw v$2(l, "Validation failed: multiple defaultOptions not allowed", "validation"), new t$1("Invalid option definition: multiple defaultOptions not allowed");
  v$2(l, "Validation completed successfully", "validation");
};
function ge(e, t = {}) {
  const a = t.debug ?? false;
  v$2(a, "Starting command-line-args parsing", "index"), v$2(a, "Options:", "index", t);
  const l = { ...t };
  l.stopAtFirstUnknown && (l.partial = true);
  const m = Array.isArray(e) ? e : [e];
  v$2(a, "Normalized definitions:", "index", m), we(m, l.caseInsensitive, a ? l : void 0);
  let { argv: p } = l;
  p ??= process.argv.slice(2), v$2(a, "Using argv:", "index", p);
  let g = p;
  l.caseInsensitive && (g = p.map((o) => {
    if (o.startsWith("--")) {
      const h = o.indexOf("="), c = (h === -1 ? o.slice(2) : o.slice(2, h)).toLowerCase();
      return h === -1 ? `--${c}` : `--${c}${o.slice(h)}`;
    }
    if (o.startsWith("-") && !o.startsWith("--") && o.length > 1) {
      const h = o.indexOf("="), c = h === -1 ? o.slice(1) : o.slice(1, h);
      if (!c) return o;
      const u = c.toLowerCase();
      return h === -1 ? `-${u}` : `-${u}${o.slice(h)}`;
    }
    return o;
  }));
  const d = ue(g.map(String));
  v$2(a, "Tokenized arguments:", "index", d);
  const f = oe(d, m, l, p);
  return v$2(a, "Command-line-args parsing completed", "index"), f;
}

const O = 0;
const C$1 = 1;
const S$1 = 2;
const _ = 3;

const h = /^-{1,2}(no-color|no-colors|color=false|color=never)$/;
const v$1 = /^-{1,2}(color=256)$/;
const g = /^-{1,2}(color=16m|color=full|color=truecolor)$/;
const x$1 = /^-{1,2}(color|colors|color=true|color=always)$/;
const y$1 = /-mono|dumb/i;
const P$1 = /^(9\.(0*[1-9]\d*)\.|\d{2,}\.)/;
const D = /-256(color)?$/i;
const G$1 = /^screen|^tmux|^xterm|^vt[1-5]\d\d|^ansi|color|mintty|rxvt|cygwin|linux/i;
const w$1 = () => {
  const u = globalThis.process?.getBuiltinModule;
  return typeof u != "function" ? "" : u("node:os").release();
};
const m = (u, a = {}) => {
  const { isTTY: M, sniffFlags: _$1 = true } = a, s = globalThis, R = s.Deno != null, l = s.process ?? s.Deno ?? {}, I = l.argv ?? l.args ?? [], p = _$1 ? I.indexOf("--") : -1, E = (r) => {
    if (!_$1) return false;
    const c = I.findIndex((b) => r.test(b));
    return c !== -1 && (p === -1 || c < p);
  };
  let e = {};
  try {
    e = R ? s.Deno.env.toObject() : l.env ?? {};
  } catch {
  }
  const C = "FORCE_COLOR", N = C in e, o = e[C] ?? void 0, A = typeof o == "string", S = typeof o == "number";
  let t;
  if (o === "true") t = C$1;
  else if (o === "false") t = O;
  else if (A && o.length === 0) t = C$1;
  else if (A && o.length > 0) {
    const r = Number.parseInt(o, 10);
    t = Number.isNaN(r) ? void 0 : Math.max(0, Math.min(r, 3));
  } else S && (t = Number.isNaN(o) ? void 0 : Math.max(0, Math.min(o, 3)));
  if (o !== "true" && o !== "false" && t !== void 0 && t < 4) return t;
  const L = N && t !== void 0 && t > 0;
  if (N && t === 0 || E(h) || !L && "NO_COLOR" in e) return O;
  if (E(v$1)) return S$1;
  if (E(g)) return _;
  if (E(x$1)) return C$1;
  const d = t ?? O;
  if ("TF_BUILD" in e && "AGENT_NAME" in e) return C$1;
  if (e.TERM && y$1.test(e.TERM)) return d;
  if (R ? s.Deno.build.os === "windows" : l.platform === "win32") {
    if ("WT_SESSION" in e) return _;
    if ("ANSICON" in e) return C$1;
    try {
      let r;
      R ? r = s.Deno.osRelease() : typeof l.os?.release == "function" ? r = l.os.release() : r = w$1();
      const c = r.split(".");
      return Number(c[0]) >= 10 && Number(c[2]) >= 10586 ? Number(c[2]) >= 14931 ? _ : S$1 : C$1;
    } catch {
    }
  }
  if ("CI" in e) return ["GITEA_ACTIONS", "CIRCLECI", "GITHUB_WORKFLOW", "GITHUB_ACTIONS"].some((r) => r in e) ? _ : ["TRAVIS", "APPVEYOR", "GITLAB_CI", "BUILDKITE", "DRONE"].some((r) => r in e) || e.CI_NAME === "codeship" ? C$1 : d;
  if (e.TERMINAL_EMULATOR?.includes("JediTerm")) return _;
  if ("TEAMCITY_VERSION" in e) return P$1.test(e.TEAMCITY_VERSION) ? C$1 : O;
  if (e.COLORTERM === "truecolor") return _;
  if (e.TERM === "xterm-kitty") return _;
  if (e.TERM === "xterm-ghostty") return _;
  if (e.TERM === "wezterm") return _;
  if ("TERM_PROGRAM" in e) {
    const r = Number.parseInt((e.TERM_PROGRAM_VERSION ?? "").split(".")[0], 10);
    if (e.TERM_PROGRAM === "iTerm.app") return r >= 3 ? _ : S$1;
    if (e.TERM_PROGRAM === "Apple_Terminal") return S$1;
  }
  if (D.test(e.TERM)) return S$1;
  let f;
  return M !== void 0 ? f = M : R ? f = u === "out" ? s.Deno.stdout.isTerminal() : s.Deno.stderr.isTerminal() : "PM2_HOME" in e && "pm_id" in e ? f = true : f = !!l[`std${u}`]?.isTTY, f && G$1.test(e.TERM) ? C$1 : "COLORTERM" in e ? C$1 : d;
};
const U = () => m("out");
const $$1 = () => m("err");

function R({ onlyFirst: t = false } = {}) {
  const s = "(?:\\u001B\\][^\\u0007\\u001B\\u009C]*(?:\\u0007|\\u001B\\u005C|\\u009C))|[\\u001B\\u009B][[\\]()#;?]*(?:\\d{1,4}(?:[;:]\\d{0,4})*)?[\\dA-PR-TZcf-nq-uy=><~]";
  return new RegExp(s, t ? void 0 : "g");
}
const S = (t, e, o) => e > t ? e : Math.min(t, o);
const w = /^#?([a-f\d]{3}|[a-f\d]{6})$/i;
const A = (t) => {
  let [, e] = w.exec(t) ?? [];
  const o = e ? e.length : 0;
  if (o === 3) {
    const s = e.charAt(0), l = e.charAt(1), b = e.charAt(2);
    e = s + s + l + l + b + b;
  } else if (o !== 6) return globalThis.process?.env?.NODE_ENV !== "production" && console.warn(`[@visulima/colorize] Invalid hex color "${t}"; expected a 3- or 6-digit hex string (e.g. "#96C" or "#E0115F"). Falling back to black.`), [0, 0, 0];
  const r = Number.parseInt(e, 16);
  return [r >> 16 & 255, r >> 8 & 255, r & 255];
};
const $ = (t, e, o) => t === e && e === o ? t < 8 ? 16 : t > 248 ? 231 : Math.round((t - 8) / 247 * 24) + 232 : 16 + 36 * Math.round(t / 51) + 6 * Math.round(e / 51) + Math.round(o / 51);
const y = (t) => {
  let e, o, r;
  if (t < 8) return 30 + t;
  if (t < 16) return 90 + (t - 8);
  if (t >= 232) e = o = r = ((t - 232) * 10 + 8) / 255;
  else {
    t -= 16;
    const b = t % 36;
    e = Math.floor(t / 36) / 5, o = Math.floor(b / 6) / 5, r = b % 6 / 5;
  }
  const s = Math.max(e, o, r) * 2;
  if (s === 0) return 30;
  const l = 30 + (Math.round(r) << 2 | Math.round(o) << 1 | Math.round(e));
  return s === 2 ? l + 60 : l;
};
const p = (t, e, o) => y($(t, e, o));
const c = 39;
const i = 49;
const v = 10;
const C = { close: "", open: "" };
const x = (t) => {
  const e = t > 0 ? (n, g) => ({ close: `\x1B[${String(g)}m`, open: `\x1B[${String(n)}m` }) : () => C, o = (n) => (g, u, d) => n($(Number(g), Number(u), Number(d))), r = (n) => (g) => {
    const [u, d, m] = A(g);
    return n(u, d, m);
  };
  let s = (n) => e(`38;5;${String(n)}`, c), l = (n) => e(`48;5;${String(n)}`, i), b = (n, g, u) => e(`38;2;${String(n)};${String(g)};${String(u)}`, c), f = (n, g, u) => e(`48;2;${String(n)};${String(g)};${String(u)}`, i);
  t === 1 ? (s = (n) => e(y(Number(n)), c), l = (n) => e(y(Number(n)) + v, i), b = (n, g, u) => e(p(Number(n), Number(g), Number(u)), c), f = (n, g, u) => e(p(Number(n), Number(g), Number(u)) + v, i)) : t === 2 && (b = o(s), f = o(l));
  const B = { bold: e(1, 22), dim: e(2, 22), hidden: e(8, 28), inverse: e(7, 27), italic: e(3, 23), overline: e(53, 55), reset: e(0, 0), strike: e(9, 29), strikethrough: e(9, 29), underline: e(4, 24), underlineCurly: e("4:3", 24), underlineDashed: e("4:5", 24), underlineDotted: e("4:4", 24), underlineDouble: e("4:2", 24), visible: C }, a = { bgBlack: e(40, i), bgBlackBright: e(100, i), bgBlue: e(44, i), bgBlueBright: e(104, i), bgCyan: e(46, i), bgCyanBright: e(106, i), bgGray: e(100, i), bgGreen: e(42, i), bgGreenBright: e(102, i), bgGrey: e(100, i), bgMagenta: e(45, i), bgMagentaBright: e(105, i), bgRed: e(41, i), bgRedBright: e(101, i), bgWhite: e(47, i), bgWhiteBright: e(107, i), bgYellow: e(43, i), bgYellowBright: e(103, i), black: e(30, c), blackBright: e(90, c), blue: e(34, c), blueBright: e(94, c), cyan: e(36, c), cyanBright: e(96, c), gray: e(90, c), green: e(32, c), greenBright: e(92, c), grey: e(90, c), magenta: e(35, c), magentaBright: e(95, c), red: e(31, c), redBright: e(91, c), white: e(37, c), whiteBright: e(97, c), yellow: e(33, c), yellowBright: e(93, c) }, h = { bg: (n) => l(S(n, 0, 255)), bgHex: r(f), bgRgb: (n, g, u) => f(S(n, 0, 255), S(g, 0, 255), S(u, 0, 255)), fg: (n) => s(S(n, 0, 255)), hex: r(b), rgb: (n, g, u) => b(S(n, 0, 255), S(g, 0, 255), S(u, 0, 255)) };
  return { baseColors: a, baseStyles: B, styleMethods: h };
};
const k = U();
const j$1 = $$1();
x(k);
const P = (t, e, o) => {
  if (e === "") return t;
  let r = t.indexOf(e);
  if (r < 0) return t;
  const s = e.length;
  let l = 0, b = "";
  for (; ~r; ) b += t.slice(l, r) + o, l = r + s, r = t.indexOf(e, l);
  return b + t.slice(l);
};
const T = (t, e, o) => {
  if (t == null || t === "") return "";
  let r;
  if (t.raw === void 0 ? r = String(t) : r = String.raw(t, ...e), r.includes("\x1B")) for (let s = o; s; s = s.props) r = P(r, s.close, s.open);
  return r.includes(`
`) && (r = r.replace(/(\r*\n)/g, `${o.closeStack}$1${o.openStack}`)), o.openStack + r + o.closeStack;
};
const G = function(t) {
  const e = t?.level ?? k, { baseColors: o, baseStyles: r, styleMethods: s } = x(e), l = {};
  let b = null;
  const f = ({ props: a }, { close: h, open: n }) => {
    const g = (a?.openStack ?? "") + n, u = h + (a?.closeStack ?? ""), d = (m, ...M) => T(m, M, d.props);
    return Object.setPrototypeOf(d, b), d.props = { close: h, closeStack: u, open: n, openStack: g, props: a }, d.open = g, d.close = u, d;
  }, B = (a) => String(a);
  B.strip = (a) => a.replaceAll(R(), "");
  for (const a in o) l[a] = { get() {
    const h = f(this, o[a]);
    return Object.defineProperty(this, a, { value: h }), h;
  } };
  for (const a in r) l[a] = { get() {
    const h = f(this, r[a]);
    return Object.defineProperty(this, a, { value: h }), h;
  } };
  for (const a in s) l[a] = { get() {
    return (...h) => f(this, s[a](...h));
  } };
  return l.ansi256 = l.fg, l.bgAnsi256 = l.bg, b = Object.defineProperties({}, l), Object.setPrototypeOf(B, b), B;
};

const t = new G();
new G({ level: j$1 });
t.ansi256;
t.bg;
t.bgAnsi256;
t.bgHex;
t.bgRgb;
t.fg;
t.hex;
t.rgb;
t.strip;
t.bgBlack;
t.bgBlackBright;
t.bgBlue;
t.bgBlueBright;
t.bgCyan;
t.bgCyanBright;
t.bgGray;
t.bgGreen;
t.bgGreenBright;
t.bgGrey;
t.bgMagenta;
t.bgMagentaBright;
t.bgRed;
t.bgRedBright;
t.bgWhite;
t.bgWhiteBright;
t.bgYellow;
t.bgYellowBright;
t.black;
t.blackBright;
t.blue;
t.blueBright;
const j = t.bold;
const q = t.cyan;
t.cyanBright;
const F = t.dim;
t.gray;
const J = t.green;
t.greenBright;
t.grey;
t.hidden;
t.inverse;
t.italic;
t.magenta;
t.magentaBright;
t.overline;
const X = t.red;
t.redBright;
t.reset;
t.strike;
t.strikethrough;
t.underline;
t.underlineCurly;
t.underlineDashed;
t.underlineDotted;
t.underlineDouble;
t.visible;
t.white;
t.whiteBright;
const bt = t.yellow;
t.yellowBright;

function createCli(appName, version, summary) {
  const commands = /* @__PURE__ */ new Map();
  function renderGlobalHelp() {
    const lines = [
      `${j(appName)} ${F(`v${version}`)}`,
      summary,
      "",
      j("用法:"),
      `  ${appName} <命令> [选项]`,
      "",
      j("命令:")
    ];
    let maxName = 0;
    for (const cmd of commands.values()) {
      if (cmd.name.length > maxName) {
        maxName = cmd.name.length;
      }
    }
    for (const cmd of commands.values()) {
      lines.push(`  ${q(cmd.name.padEnd(maxName + 2))}${cmd.description}`);
    }
    lines.push("", j("全局选项:"), "  -h, --help     显示帮助", "  -V, --version  显示版本号");
    return `${lines.join("\n")}
`;
  }
  function renderCommandHelp(cmd) {
    const lines = [`${j(`${appName} ${cmd.name}`)}`, cmd.description, "", j("用法:"), `  ${appName} ${cmd.name}${cmd.options?.length ? " [选项]" : ""}`];
    if (cmd.options && cmd.options.length > 0) {
      lines.push("", j("选项:"));
      const formatted = cmd.options.map((opt) => ({
        flag: [opt.alias ? `-${opt.alias}` : "", `--${opt.name}`].filter(Boolean).join(", "),
        desc: opt.description
      }));
      const width = Math.max(...formatted.map((item) => item.flag.length)) + 2;
      for (const item of formatted) {
        lines.push(`  ${q(item.flag.padEnd(width))}${item.desc}`);
      }
    }
    lines.push("", `  -h, --help  显示该命令帮助`);
    return `${lines.join("\n")}
`;
  }
  return {
    addCommand(cmd) {
      commands.set(cmd.name, cmd);
    },
    async run(argv = process.argv.slice(2)) {
      const first = argv[0];
      if (!first || first === "-h" || first === "--help") {
        process.stdout.write(renderGlobalHelp());
        return;
      }
      if (first === "-V" || first === "--version") {
        process.stdout.write(`${appName} ${version}
`);
        return;
      }
      if (first === "help") {
        const target = argv[1] ? commands.get(argv[1]) : void 0;
        process.stdout.write(target ? renderCommandHelp(target) : renderGlobalHelp());
        return;
      }
      const cmd = commands.get(first);
      if (!cmd) {
        process.stderr.write(`omarsync: 未知命令 '${first}'。运行 omarsync --help 查看可用命令。
`);
        process.exitCode = 1;
        return;
      }
      const rest = argv.slice(1);
      if (rest.includes("-h") || rest.includes("--help")) {
        process.stdout.write(renderCommandHelp(cmd));
        return;
      }
      const defs = (cmd.options ?? []).map((opt) => ({
        name: opt.name,
        alias: opt.alias,
        type: opt.type
      }));
      let parsed;
      try {
        parsed = ge(defs, { argv: [...rest] });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        process.stderr.write(`omarsync ${cmd.name}: 参数错误 — ${msg}
`);
        process.exitCode = 1;
        return;
      }
      await cmd.execute({ options: parsed, argv: rest });
    }
  };
}

const HOME$5 = homedir();
const paths = {
  /** 本机配置目录(信任文件、scope、plugins-skip 都在这,永不上传) */
  configDir: join(HOME$5, ".config", "omarsync"),
  configFile: join(HOME$5, ".config", "omarsync", "config"),
  /** 状态目录(镜像、备份、applied 印章、last.log) */
  stateDir: join(HOME$5, ".local", "state", "omarsync"),
  mirrorDir: join(HOME$5, ".local", "state", "omarsync", "repo"),
  backupDir: join(HOME$5, ".local", "state", "omarsync", "backup"),
  scopeFile: join(HOME$5, ".config", "omarsync", "scope"),
  pluginsSkipFile: join(HOME$5, ".config", "omarsync", "plugins-skip"),
  trustedKeysFile: join(HOME$5, ".config", "omarsync", "trusted-keys"),
  appliedStamp: join(HOME$5, ".local", "state", "omarsync", "applied"),
  lastLog: join(HOME$5, ".local", "state", "omarsync", "last.log"),
  lockFile: join(HOME$5, ".local", "state", "omarsync", "omarsync.lock"),
  statusJson: join(HOME$5, ".local", "state", "omarsync", "status.json"),
  metaCache: join(HOME$5, ".local", "state", "omarsync", "meta-cache.json")
};
function configGet(key, readFile) {
  const data = readFile(paths.configFile);
  if (data === void 0) {
    return void 0;
  }
  let value;
  for (const line of data.split("\n")) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line);
    if (match && match[1] === key) {
      value = match[2];
    }
  }
  return value;
}

const LOG_MAX_BYTES = 512 * 1024;
const LOG_KEEP_BYTES = 256 * 1024;
function timeStamp() {
  return (/* @__PURE__ */ new Date()).toTimeString().slice(0, 8);
}
function appendLog(level, message) {
  try {
    mkdirSync(dirname(paths.lastLog), { recursive: true });
    try {
      const st = statSync(paths.lastLog);
      if (st.size > LOG_MAX_BYTES) {
        const buf = readFileSync(paths.lastLog);
        const slice = buf.subarray(Math.max(0, buf.length - LOG_KEEP_BYTES));
        const firstNl = slice.indexOf(10);
        const trimmed = firstNl >= 0 ? slice.subarray(firstNl + 1) : slice;
        const tmp = `${paths.lastLog}.tmp.${process.pid}`;
        writeFileSync(tmp, trimmed);
        renameSync(tmp, paths.lastLog);
      }
    } catch {
    }
    appendFileSync(paths.lastLog, `${(/* @__PURE__ */ new Date()).toISOString()} omarsync[${level}]: ${message}
`);
  } catch {
  }
}
function die(message) {
  appendLog("error", message);
  process.stderr.write(`${timeStamp()} ${X("error")}     omarsync: ${message}
`);
  process.exit(1);
}
const log = {
  info(message) {
    appendLog("info", message);
    process.stdout.write(`${timeStamp()} ${q("info")}      omarsync: ${message}
`);
  },
  ok(message) {
    appendLog("ok", message);
    process.stdout.write(`${timeStamp()} ${J("ok")}        omarsync: ${message}
`);
  },
  warn(message) {
    appendLog("warn", message);
    process.stderr.write(`${timeStamp()} ${bt("warning")}   omarsync: ${message}
`);
  },
  section(title) {
    appendLog("info", `== ${title} ==`);
    process.stdout.write(`
${j(q(`▸ ${title}`))}
`);
  },
  die
};
function readTextFile(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return void 0;
  }
}

const TRUSTED_DIRS = ["/usr/bin", "/bin", "/usr/sbin", "/usr/share/omarchy/bin"];
const toolCache = /* @__PURE__ */ new Map();
function resolveTool(name) {
  if (toolCache.has(name)) {
    return toolCache.get(name);
  }
  let resolved;
  for (const dir of TRUSTED_DIRS) {
    const candidate = join(dir, name);
    try {
      if (statSync(candidate).isFile()) {
        accessSync(candidate, constants.X_OK);
        resolved = candidate;
        break;
      }
    } catch {
    }
  }
  toolCache.set(name, resolved);
  return resolved;
}
function commandEnv(extra) {
  const base = {
    HOME: process.env["HOME"] ?? "",
    PATH: TRUSTED_DIRS.join(":"),
    LANG: "C.UTF-8"
  };
  for (const entry of extra) {
    const eq = entry.indexOf("=");
    if (eq > 0) {
      base[entry.slice(0, eq)] = entry.slice(eq + 1);
    }
  }
  return base;
}
function capture(binary, args, env = []) {
  const result = spawnSync(binary, [...args], {
    env: commandEnv(env),
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024
  });
  return {
    code: result.status ?? 1,
    stdout: result.stdout ?? "",
    stderr: result.stderr ?? ""
  };
}
function captureAsync(binary, args, env = [], timeoutMs = 12e4) {
  return new Promise((resolve) => {
    const child = spawn(binary, [...args], {
      env: commandEnv(env),
      stdio: ["ignore", "pipe", "pipe"]
    });
    const stdoutChunks = [];
    const stderrChunks = [];
    let totalBytes = 0;
    const maxBytes = 64 * 1024 * 1024;
    let finished = false;
    const timer = timeoutMs > 0 ? setTimeout(() => {
      if (!finished) {
        finished = true;
        child.kill("SIGKILL");
        resolve({
          code: 124,
          stdout: Buffer.concat(stdoutChunks).toString("utf8"),
          stderr: `${Buffer.concat(stderrChunks).toString("utf8")}
omarsync: command timed out`
        });
      }
    }, timeoutMs) : void 0;
    child.stdout.on("data", (chunk) => {
      if (totalBytes + chunk.length <= maxBytes) {
        stdoutChunks.push(chunk);
        totalBytes += chunk.length;
      }
    });
    child.stderr.on("data", (chunk) => {
      if (totalBytes + chunk.length <= maxBytes) {
        stderrChunks.push(chunk);
        totalBytes += chunk.length;
      }
    });
    child.on("error", (err) => {
      if (timer) clearTimeout(timer);
      if (!finished) {
        finished = true;
        resolve({ code: 1, stdout: "", stderr: err.message });
      }
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      if (!finished) {
        finished = true;
        resolve({
          code: code ?? 1,
          stdout: Buffer.concat(stdoutChunks).toString("utf8"),
          stderr: Buffer.concat(stderrChunks).toString("utf8")
        });
      }
    });
  });
}
function run(binary, args, extra) {
  const result = spawnSync(binary, [...args], {
    stdio: "inherit",
    env: extra === void 0 ? process.env : commandEnv(extra)
  });
  return result.status === 0;
}
function isFile(path) {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}
function exists(path) {
  return existsSync(path);
}
function isLink(path) {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}
function realpath$1(path) {
  try {
    return realpathSync(path);
  } catch {
    return void 0;
  }
}
function mktempDir() {
  return mkdtempSync(join(tmpdir(), "omarsync-"));
}
function rmrf(path) {
  try {
    rmSync(path, { force: true, recursive: true });
  } catch {
  }
}

const PROXY_NAMES = [
  "http_proxy",
  "https_proxy",
  "all_proxy",
  "no_proxy",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY"
];
function hasForbidden(value) {
  return value.includes("$") || value.includes("`") || value.includes('"') || value.includes("'") || value.includes("\n") || value.includes("\r") || value.includes(" ") || value.includes("..");
}
function bodyOk(rest) {
  if (rest === "") {
    return false;
  }
  return /^[\][A-Za-z0-9._~:/?#@%+-]+$/.test(rest);
}
function urlOk(value) {
  if (value === "" || value.length > 256 || hasForbidden(value)) {
    return false;
  }
  const rest = /^(?:https?|socks5h?|socks4):\/\/(.*)$/.exec(value)?.[1];
  return rest !== void 0 && bodyOk(rest);
}
function bypassOk(value) {
  if (value === "" || value.length > 512) {
    return false;
  }
  if (value.includes("\n") || value.includes("\r") || value.includes(" ")) {
    return false;
  }
  return /^[A-Za-z0-9.*:,_/-]+$/.test(value);
}
function valueOk(name, value) {
  if (name === "no_proxy" || name === "NO_PROXY") {
    return bypassOk(value);
  }
  if (name === "http_proxy" || name === "https_proxy" || name === "all_proxy" || name === "HTTP_PROXY" || name === "HTTPS_PROXY" || name === "ALL_PROXY") {
    return urlOk(value);
  }
  return false;
}
function assignments() {
  const out = [];
  for (const name of PROXY_NAMES) {
    const value = process.env[name];
    if (value && valueOk(name, value)) {
      out.push(`${name}=${value}`);
    }
  }
  return out;
}

function gitBin() {
  const bin = resolveTool("git");
  if (!bin) {
    die("git 不可用");
  }
  return bin;
}
function baseArgs() {
  const keygen = resolveTool("ssh-keygen");
  if (!keygen) {
    die("ssh-keygen 不可用");
  }
  return ["-c", "core.hooksPath=/dev/null", "-c", `gpg.ssh.program=${keygen}`];
}
function git(args) {
  return run(gitBin(), [...baseArgs(), ...args], assignments());
}
function gitCapture(args) {
  const result = capture(gitBin(), [...baseArgs(), ...args], assignments());
  return { ok: result.code === 0, code: result.code, out: result.stdout, err: result.stderr };
}
async function gitCaptureAsync(args, timeoutMs = 6e4) {
  const result = await captureAsync(gitBin(), [...baseArgs(), ...args], assignments(), timeoutMs);
  return { ok: result.code === 0, code: result.code, out: result.stdout, err: result.stderr };
}
function gitOut(args) {
  const { ok, out } = gitCapture(args);
  return ok ? out.trimEnd() : void 0;
}
async function gitOutAsync(args, timeoutMs = 6e4) {
  const { ok, out } = await gitCaptureAsync(args, timeoutMs);
  return ok ? out.trimEnd() : void 0;
}

function displayToken(value) {
  if (typeof value !== "string") {
    return "";
  }
  const cleaned = value.replaceAll(/[^A-Za-z0-9._-]/g, "");
  return cleaned.length > 64 ? cleaned.slice(0, 64) : cleaned;
}
function displayTime(value) {
  if (typeof value !== "string") {
    return "";
  }
  return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value) ? value : "";
}
function hostnameSafe() {
  let name = "";
  try {
    name = readFileSync("/etc/hostname", "utf8").split("\n")[0] ?? "";
  } catch {
  }
  name = name.replaceAll(/[^A-Za-z0-9._-]/g, "");
  return name === "" ? "unknown" : name;
}
function iso8601() {
  const date = /* @__PURE__ */ new Date();
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  const abs = Math.abs(offset);
  const pad = (n) => String(n).padStart(2, "0");
  const local = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return `${local}${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}
function stdinIsTty() {
  return process.stdin.isTTY === true && process.stdout.isTTY === true;
}
async function confirm(prompt) {
  if (!stdinIsTty()) {
    return false;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => {
    rl.question(`${prompt} [y/N] `, (answer) => {
      rl.close();
      resolve(answer === "y" || answer === "Y");
    });
  });
}
async function choose(prompt, options, fallback) {
  if (!stdinIsTty()) {
    return fallback;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stderr });
  const allowed = new Set(options.map((o) => o.toLowerCase()));
  return new Promise((resolve) => {
    rl.question(`${prompt}: `, (answer) => {
      rl.close();
      const normalized = answer.trim().toLowerCase();
      if (allowed.has(normalized)) {
        resolve(normalized);
      } else {
        resolve(fallback);
      }
    });
  });
}
function configSet(key, value) {
  let lines = [];
  try {
    lines = readFileSync(paths.configFile, "utf8").split("\n").filter((line) => line !== "" && !line.startsWith(`${key}=`));
  } catch {
  }
  lines.push(`${key}=${value}`);
  writeFileSync(paths.configFile, `${lines.join("\n")}
`);
}

function isFullSha(value) {
  return typeof value === "string" && /^[0-9a-f]{40}$/.test(value);
}
function realpath(path) {
  try {
    return realpathSync(path);
  } catch {
    return void 0;
  }
}
function pathWithin(a, b) {
  return a === b || a.startsWith(`${b}/`);
}
function refuseInsideMirror(path) {
  if (!isDir(paths.mirrorDir)) {
    return;
  }
  const realPath = realpath(path);
  const realMirror = realpath(paths.mirrorDir);
  if (realPath && realMirror && pathWithin(realPath, realMirror)) {
    die(`拒绝使用同步镜像内的信任文件: ${path}`);
  }
}
function resolveRemoteSha(mirror, branch) {
  git(["-C", mirror, "fetch", "--quiet", "--no-tags", "origin", branch]);
  const sha = gitOut(["-C", mirror, "rev-parse", "--verify", `refs/remotes/origin/${branch}^{commit}`]);
  if (!isFullSha(sha)) {
    die(`origin/${branch} 没有解析出完整提交: ${sha ?? "<空>"}`);
  }
  return sha;
}
function checkoutPinnedCommit(mirror, sha) {
  if (!isFullSha(sha)) {
    die(`拒绝检出非提交: ${sha}`);
  }
  git(["-C", mirror, "checkout", "--quiet", "--force", "--detach", sha]);
  const head = gitOut(["-C", mirror, "rev-parse", "--verify", "HEAD"]);
  if (head !== sha) {
    die(`镜像 HEAD ${head ?? "?"} 不是钉住的提交 ${sha}`);
  }
  if (gitCapture(["-C", mirror, "symbolic-ref", "-q", "HEAD"]).ok) {
    die(`钉住 ${sha} 后镜像仍挂在分支上`);
  }
}
function commitIsTrusted(mirror, sha) {
  const keys = paths.trustedKeysFile;
  if (!isFile(keys)) {
    return false;
  }
  const data = readTextFile(keys) ?? "";
  if (!/\S/.test(data)) {
    return false;
  }
  refuseInsideMirror(keys);
  return gitCapture(["-C", mirror, "-c", `gpg.ssh.allowedSignersFile=${keys}`, "verify-commit", sha]).ok;
}
function trustedKeysPresent() {
  if (!isFile(paths.trustedKeysFile)) {
    return false;
  }
  return /\S/.test(readTextFile(paths.trustedKeysFile) ?? "");
}
function trustedKeyCount() {
  const data = readTextFile(paths.trustedKeysFile) ?? "";
  return data.split("\n").map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#")).length;
}
function extractArmor(commitText) {
  const lines = [];
  let on = false;
  for (const line of commitText.split("\n")) {
    if (!on) {
      const rest = /^gpgsig (.*)$/.exec(line)?.[1];
      if (rest !== void 0) {
        on = true;
        lines.push(rest);
        if (rest.includes("END SSH SIGNATURE")) {
          break;
        }
      }
    } else {
      const rest = /^ (.*)$/.exec(line)?.[1];
      if (rest === void 0) {
        break;
      }
      lines.push(rest);
      if (rest.includes("END SSH SIGNATURE")) {
        break;
      }
    }
  }
  const armor = lines.join("\n");
  if (!armor.includes("BEGIN SSH SIGNATURE") || !armor.includes("END SSH SIGNATURE")) {
    return void 0;
  }
  return armor;
}
function signaturePubkeyLine(mirror, sha) {
  const commit = gitOut(["-C", mirror, "cat-file", "commit", sha]);
  if (!commit) {
    return void 0;
  }
  const armor = extractArmor(commit);
  if (!armor) {
    return void 0;
  }
  const body = armor.replace("-----BEGIN SSH SIGNATURE-----", "").replace("-----END SSH SIGNATURE-----", "");
  const sig = Buffer.from(body.replaceAll(/\s/g, ""), "base64");
  if (sig.length < 14 || sig.subarray(0, 6).toString("ascii") !== "SSHSIG") {
    return void 0;
  }
  if (sig.readUInt32BE(6) !== 1) {
    return void 0;
  }
  const keyLength = sig.readUInt32BE(10);
  if (keyLength < 16 || keyLength > 4096 || sig.length < 14 + keyLength) {
    return void 0;
  }
  const key = sig.subarray(14, 14 + keyLength);
  const typeLength = key.readUInt32BE(0);
  if (typeLength < 4 || typeLength > 64 || key.length < 4 + typeLength) {
    return void 0;
  }
  const keyType = key.subarray(4, 4 + typeLength).toString("ascii");
  if (!/^ssh-[a-z0-9-]+$/.test(keyType)) {
    return void 0;
  }
  return `${keyType} ${key.toString("base64")}`;
}
function fingerprintOfPubkeyLine(pub) {
  const parts = pub.trim().split(/\s+/);
  const keyB64 = parts[1];
  if (!keyB64 || !/^[A-Za-z0-9+/=]+$/.test(keyB64)) {
    return void 0;
  }
  const bytes = Buffer.from(keyB64, "base64");
  if (bytes.length < 16) {
    return void 0;
  }
  const digest = createHash("sha256").update(bytes).digest("base64").replace(/=+$/, "");
  return `SHA256:${digest}`;
}
function pubkeyVerifiesCommit(mirror, sha, pub) {
  const mktemp = resolveTool("mktemp");
  if (!mktemp) {
    return false;
  }
  const tmp = capture(mktemp, []).stdout.trim();
  if (tmp === "") {
    return false;
  }
  writeFileSync(tmp, `* namespaces="git" ${pub}
`);
  const ok = gitCapture(["-C", mirror, "-c", `gpg.ssh.allowedSignersFile=${tmp}`, "verify-commit", sha]).ok;
  try {
    unlinkSync(tmp);
  } catch {
  }
  return ok;
}
function appliedStampFile() {
  return paths.appliedStamp;
}
function firstApplyAvailable() {
  if (trustedKeysPresent()) {
    return false;
  }
  return !isFile(appliedStampFile());
}
function markApplied(sha) {
  mkdirSync(dirname(appliedStampFile()), { recursive: true });
  writeFileSync(appliedStampFile(), `${sha}
`);
}
function rememberSigner(pub) {
  const keys = paths.trustedKeysFile;
  refuseInsideMirror(keys);
  mkdirSync(dirname(keys), { recursive: true });
  if (!isFile(keys)) {
    writeFileSync(keys, "");
  }
  chmodSync(keys, 420);
  const entry = `* namespaces="git" ${pub}`;
  const data = readTextFile(keys) ?? "";
  if (!data.split("\n").includes(entry)) {
    appendFileSync(keys, `${entry}
`);
  }
}
function acceptFirstApply(mirror, sha) {
  const pub = signaturePubkeyLine(mirror, sha);
  const fp = pub ? fingerprintOfPubkeyLine(pub) : void 0;
  if (pub && fp && pubkeyVerifiesCommit(mirror, sha, pub)) {
    rememberSigner(pub);
    log.info(`已信任签名者 ${fp}`);
    return;
  }
  log.info(`本机首次应用;提交 ${sha} 未签名`);
  log.info("之后的 apply 需要可信签名");
}
async function resolveUntrustedCommitInteractive(mirror, sha, trustSignerFlag) {
  const pub = signaturePubkeyLine(mirror, sha);
  const fp = pub ? fingerprintOfPubkeyLine(pub) : void 0;
  const validSig = Boolean(pub && fp && pubkeyVerifiesCommit(mirror, sha, pub));
  if (validSig && trustSignerFlag) {
    rememberSigner(pub);
    log.info(`已信任签名者 ${fp}`);
    return "trusted";
  }
  if (!stdinIsTty()) {
    if (validSig) {
      die(`提交 ${sha} 由未登记的密钥 ${fp} 签名。在终端里运行 apply 确认信任,或加 --trust-signer。`);
    }
    die(`提交 ${sha} 未签名且不在 ${paths.trustedKeysFile} 里。拒绝应用。`);
  }
  if (validSig) {
    const hadKeys = trustedKeysPresent();
    log.warn(hadKeys ? "这个提交由另一台机器的新密钥签名(尚未在本机 trusted-keys 中登记)" : "这台机器还没有信任过签名密钥");
    log.info(`提交: ${sha}`);
    log.info(`指纹: ${fp}`);
    const choice = await choose(
      "请选择处理方式 [t=信任并完整应用 / c=仅应用惰性数据 / n=取消]",
      ["t", "c", "n"],
      "n"
    );
    if (choice === "t") {
      rememberSigner(pub);
      log.ok(`已信任签名者 ${fp}`);
      return "trusted";
    }
    if (choice === "c") {
      log.warn(`强制应用 ${sha};只恢复惰性数据,不写启动代码,不重载桌面`);
      return "force";
    }
    die("已取消应用");
  }
  if (await confirm(`commit ${sha} 未签名。仍要只恢复惰性数据吗?(不写启动代码,不重载桌面,插件与 hooks 保持关闭)`)) {
    log.warn(`强制应用 ${sha};跳过了签名检查`);
    return "force";
  }
  die(`提交 ${sha} 未签名。拒绝应用。`);
}
function requireTrustedCommit(mirror, sha) {
  if (!isFullSha(sha)) {
    die(`拒绝未钉住的版本: ${sha}`);
  }
  if (!commitIsTrusted(mirror, sha)) {
    die(`提交 ${sha} 不是由 ${paths.trustedKeysFile} 里的密钥签名的。拒绝应用。`);
  }
}
function commitSignatureState(mirror, sha) {
  let state = "none";
  if (commitIsTrusted(mirror, sha)) {
    state = "trusted";
  }
  const pub = signaturePubkeyLine(mirror, sha);
  const fp = (pub ? fingerprintOfPubkeyLine(pub) : void 0) ?? "";
  if (state === "none" && pub && fp !== "" && pubkeyVerifiesCommit(mirror, sha, pub)) {
    state = "untrusted";
  }
  return { state, fingerprint: fp };
}
function preparePushBranch(mirror, branch) {
  git(["-C", mirror, "checkout", "-q", "-B", branch]);
}
function recordTrustedSigner(keyType, keyData, priv) {
  if (!keyType.startsWith("ssh-")) {
    die("不是 ssh 公钥");
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(keyData)) {
    die("ssh 公钥格式不对");
  }
  if (priv) {
    if (!isFile(priv)) {
      die(`私钥不存在: ${priv}`);
    }
    refuseInsideMirror(priv);
  }
  let email = configGet("SIGNING_EMAIL", readTextFile);
  if (!email) {
    email = "omarsync@localhost";
    configSet("SIGNING_EMAIL", email);
  }
  const keys = paths.trustedKeysFile;
  refuseInsideMirror(keys);
  mkdirSync(dirname(keys), { recursive: true });
  if (!isFile(keys)) {
    writeFileSync(keys, "");
  }
  chmodSync(keys, 420);
  const entry = `${email} namespaces="git" ${keyType} ${keyData}`;
  const data = readTextFile(keys) ?? "";
  if (!data.split("\n").includes(entry)) {
    appendFileSync(keys, `${entry}
`);
  }
  if (priv) {
    configSet("SIGNING_KEY", priv);
  }
  log.info(`已为 ${email} 信任 ${keyType} 密钥`);
}
function privateKeyPub(priv) {
  if (!priv || !isFile(priv)) {
    return void 0;
  }
  if (isDir(paths.mirrorDir)) {
    const realPath = realpath(priv);
    const realMirror = realpath(paths.mirrorDir);
    if (!realPath || !realMirror || pathWithin(realPath, realMirror)) {
      return void 0;
    }
  }
  if ((statSync(priv).mode & 18) !== 0) {
    return void 0;
  }
  const keygen = resolveTool("ssh-keygen");
  if (!keygen) {
    return void 0;
  }
  const { code, stdout } = capture(keygen, ["-y", "-f", priv, "-P", ""]);
  if (code !== 0) {
    return void 0;
  }
  const pub = stdout.trim();
  return /^ssh-[a-z0-9-]+\s+[A-Za-z0-9+/=]+/.test(pub) ? pub : void 0;
}
function dedicatedSigningKey() {
  return `${dirname(paths.trustedKeysFile)}/signing_key`;
}
function createDedicatedSigningKey(priv) {
  if (exists(priv) || exists(`${priv}.pub`)) {
    die(`无法在 ${priv} 创建签名密钥`);
  }
  refuseInsideMirror(priv);
  mkdirSync(dirname(priv), { recursive: true });
  const keygen = resolveTool("ssh-keygen");
  if (!keygen) {
    die("ssh-keygen 不可用");
  }
  if (!run(keygen, ["-q", "-t", "ed25519", "-f", priv, "-N", "", "-C", `omarsync@${hostnameSafe()}`])) {
    die("创建签名密钥失败");
  }
  chmodSync(priv, 384);
}
function ensurePushSigner() {
  const home = dirname(dirname(paths.trustedKeysFile));
  let priv;
  let pub;
  const configured = configGet("SIGNING_KEY", readTextFile);
  if (configured) {
    pub = privateKeyPub(configured);
    if (!pub) {
      die(`SIGNING_KEY 无法免密签名: ${configured}`);
    }
    priv = configured;
  } else {
    const defaultKey = `${home}/.ssh/id_ed25519`;
    pub = privateKeyPub(defaultKey);
    if (pub) {
      priv = defaultKey;
      log.info("使用 ~/.ssh/id_ed25519 签名");
    } else {
      priv = dedicatedSigningKey();
      pub = privateKeyPub(priv);
      if (!pub) {
        createDedicatedSigningKey(priv);
        pub = privateKeyPub(priv);
        if (!pub) {
          die("创建签名密钥失败");
        }
      }
      log.info(`使用 ${priv} 签名`);
    }
  }
  const [keyType, keyData] = pub.split(/\s+/);
  recordTrustedSigner(keyType, keyData, priv);
}
function requireTrustedRemoteTip(mirror, sha) {
  if (!commitIsTrusted(mirror, sha)) {
    die(`远程提交 ${sha} 不是可信签名。拒绝合并,也不会为它签名。`);
  }
}
function signReviewedTip(mirror, reviewedTree) {
  if (!isFullSha(reviewedTree)) {
    die("拒绝为未经审阅的树签名");
  }
  const tree = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD^{tree}"]);
  if (tree !== reviewedTree) {
    die("拒绝为未经审阅的树签名");
  }
  const sha = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  if (sha && commitIsTrusted(mirror, sha)) {
    return;
  }
  log.info("为已审阅的快照补签名");
  if (!git(["-C", mirror, "commit", "-S", "--allow-empty", "-m", `sign snapshot from ${hostnameSafe()} @ ${iso8601()}`])) {
    die("签名失败,未推送");
  }
  const signedTree = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD^{tree}"]);
  const signed = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  if (signedTree !== reviewedTree || !signed || !commitIsTrusted(mirror, signed)) {
    die("签名没有覆盖已审阅的树,未推送");
  }
}
function cmdTrustKey(pubFile, priv) {
  if (!pubFile || !isFile(pubFile)) {
    die("用法: omarsync trust-key --pubkey <ssh公钥> [--privkey 私钥]");
  }
  refuseInsideMirror(pubFile);
  if (priv && !isFile(priv)) {
    die(`私钥不存在: ${priv}`);
  }
  if (priv) {
    refuseInsideMirror(priv);
  }
  const [keyType, keyData] = (readTextFile(pubFile) ?? "").trim().split(/\s+/);
  if (!keyType) {
    die("不是 ssh 公钥");
  }
  recordTrustedSigner(keyType, keyData ?? "", priv);
}

function available() {
  return resolveTool("mise") !== void 0;
}
function miseBin() {
  const bin = resolveTool("mise");
  if (!bin) {
    die("mise 未安装。运行: omarchy pkg add mise");
  }
  return bin;
}
function historyRepo() {
  return join(homedir(), ".local", "state", "mise", "history", "repo.git");
}
function miseCapture(args, mergeStderr = false) {
  const result = capture(miseBin(), ["dot", ...args], assignments());
  return { ok: result.code === 0, out: mergeStderr ? result.stdout + result.stderr : result.stdout };
}
function featureOk() {
  return miseCapture(["status", "-J"]).ok;
}
function status() {
  const { ok, out } = miseCapture(["status", "-J"]);
  if (!ok) {
    return void 0;
  }
  try {
    return JSON.parse(out);
  } catch {
    return void 0;
  }
}
async function statusAsync() {
  const bin = resolveTool("mise");
  if (!bin) {
    return void 0;
  }
  const res = await captureAsync(bin, ["dot", "status", "-J"], assignments(), 3e4);
  if (res.code !== 0) {
    return void 0;
  }
  try {
    return JSON.parse(res.stdout);
  } catch {
    return void 0;
  }
}
function pathsJson() {
  const { ok, out } = miseCapture(["paths", "-J"]);
  if (!ok) {
    return void 0;
  }
  try {
    return JSON.parse(out);
  } catch {
    return void 0;
  }
}
function pathsSnapshot() {
  const data = pathsJson();
  const tracked = /* @__PURE__ */ new Set();
  for (const entry of data?.entries ?? []) {
    if (typeof entry.path === "string") {
      tracked.add(entry.path.replace(/^~\//, ""));
    }
  }
  const excludes = new Set(data?.exclude ?? []);
  return { tracked, excludes };
}
function track(rel) {
  return miseCapture(["track", "-y", `~/${rel}`]).ok;
}
function untrack(rel) {
  return miseCapture(["untrack", `~/${rel}`]).ok;
}
function excludeAdd(glob) {
  return miseCapture(["exclude", glob]).ok;
}
function excludeDel(glob) {
  return miseCapture(["include", glob]).ok;
}
function save(description) {
  const args = ["save"];
  if (description && description !== "") {
    args.push("-d", description);
  }
  const { ok, out } = miseCapture(args, true);
  if (!ok) {
    return void 0;
  }
  return !out.includes("nothing changed");
}
function headCheckpoint() {
  const { ok, out } = miseCapture(["history", "ls", "-J", "-n", "1"]);
  if (!ok) {
    return void 0;
  }
  try {
    const data = JSON.parse(out);
    const commit = data[0]?.commit;
    const snapshot = data[0]?.tree?.snapshot;
    if (isFullSha(commit) && isFullSha(snapshot)) {
      return { commit, snapshot };
    }
    return void 0;
  } catch {
    return void 0;
  }
}
function headSnapshot() {
  return headCheckpoint()?.snapshot;
}
function normOrigin(url) {
  return url.replace(/\/+$/, "").replace(/\.git$/, "");
}
function originInfoFromStatus(st) {
  const syncInfo = st?.history?.sync;
  return {
    origin: typeof syncInfo?.origin === "string" ? syncInfo.origin : "",
    branch: typeof syncInfo?.branch === "string" ? syncInfo.branch : ""
  };
}
function originUrl(cachedStatus) {
  const info = originInfoFromStatus(cachedStatus ?? status());
  if (info.origin !== "") {
    return info.origin;
  }
  if (cachedStatus?.history?.sync) {
    return "";
  }
  const { out } = miseCapture(["status"], true);
  const line = /Setup repository: ([^\n]+)/.exec(out)?.[1]?.trim();
  if (line && !line.startsWith("none")) {
    return line;
  }
  const repo = /Repository\n\s*([^\n]+)/.exec(out)?.[1]?.trim();
  return repo && !repo.startsWith("none") ? repo : "";
}
function originBranch(cachedStatus) {
  return originInfoFromStatus(cachedStatus ?? status()).branch;
}
function originConnected(cachedStatus) {
  return originUrl(cachedStatus) !== "";
}
function originMatches(url, branch, cachedStatus) {
  const st = status();
  const got = normOrigin(originUrl(st));
  if (got === "" || got !== normOrigin(url)) {
    return false;
  }
  const gotBranch = originBranch(st);
  return gotBranch === "" || gotBranch === branch;
}
function originSet(url, branch = "main") {
  return miseCapture(["origin", "set", url, "--branch", branch, "--sync", "manual", "-y"], true);
}
function sync(fetchOnly) {
  const args = ["sync"];
  if (fetchOnly) {
    args.push("--fetch-only");
  }
  const first = miseCapture(args, true);
  if (first.ok || fetchOnly || !first.out.includes("allow-plaintext-history")) {
    return first;
  }
  log.warn("mise 因某次保存看起来像密钥而拒绝发布;私有历史仍然发布");
  return miseCapture([...args, "--allow-plaintext-history"], true);
}
function commitForSnapshot(snapshot) {
  const repo = historyRepo();
  if (!isFullSha(snapshot) || !isDir(repo)) {
    return void 0;
  }
  const out = gitOut(["--git-dir", repo, "log", "--all", "--format=%H %T"]);
  if (!out) {
    return void 0;
  }
  for (const line of out.split("\n")) {
    const [commit, tree] = line.split(" ");
    if (tree === snapshot && isFullSha(commit)) {
      return commit;
    }
  }
  return void 0;
}
function isAncestorInHistory(ancestor, descendant = "HEAD") {
  const repo = historyRepo();
  if (!isDir(repo) || !isFullSha(ancestor)) {
    return false;
  }
  const gitBin = resolveTool("git");
  if (!gitBin) {
    return false;
  }
  return capture(gitBin, ["--git-dir", repo, "merge-base", "--is-ancestor", ancestor, descendant]).code === 0;
}
function originSetupTree() {
  const repo = historyRepo();
  if (!isDir(repo)) {
    return void 0;
  }
  const tree = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup^{tree}"]);
  return isFullSha(tree) ? tree : void 0;
}
function rollbackTo(commit, dryRun = false) {
  const args = ["rollback", "--to", `commit:${commit}`, "--all", "-y"];
  if (dryRun) {
    args.push("--dry-run");
  }
  return miseCapture(args, true);
}
function pull(options = {}) {
  const args = ["pull", "-y"];
  if (options.takeRemoteAll) {
    args.push("--take-remote-all");
  } else if (options.keepLocalAll) {
    args.push("--keep-local-all");
  }
  if (options.dryRun) {
    args.push("--dry-run");
  }
  return miseCapture(args, true);
}
function conflicts() {
  return miseCapture(["conflicts"], true);
}
function historyDiffPatch() {
  return miseCapture(["history", "diff", "--patch"], false).out;
}
function normalizeRel(raw) {
  if (typeof raw !== "string") {
    return void 0;
  }
  const rel = raw.replace(/^~\//, "").replace(/^home\//, "").trim();
  if (rel === "" || rel === ".mise-history" || rel.startsWith(".mise-history/")) {
    return void 0;
  }
  return rel;
}
function unsavedFiles(st) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of st?.history?.unsaved ?? []) {
    const rel = normalizeRel(item);
    if (rel && !seen.has(rel)) {
      seen.add(rel);
      out.push(rel);
    }
  }
  return out;
}
function conflictPaths(st) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of st?.history?.sync?.conflicts ?? []) {
    const raw = Array.isArray(item) ? item[0] : item;
    const rel = normalizeRel(raw);
    if (rel && !seen.has(rel)) {
      seen.add(rel);
      out.push(rel);
    }
  }
  return out;
}
function pendingIncomingPaths(st) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const item of st?.history?.sync?.pending_applications ?? []) {
    if (typeof item !== "string" || !item.startsWith("~/") && !item.startsWith("home/")) {
      continue;
    }
    const rel = normalizeRel(item);
    if (rel && !seen.has(rel)) {
      seen.add(rel);
      out.push(rel);
    }
  }
  return out;
}
function unpublishedLocalState() {
  const repo = historyRepo();
  if (!isDir(repo)) {
    return { count: 0, files: [] };
  }
  const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);
  if (!isFullSha(head)) {
    return { count: 0, files: [] };
  }
  const remote = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup"]);
  const range = isFullSha(remote) ? `${remote}..HEAD` : "HEAD";
  const countRaw = gitOut(["--git-dir", repo, "rev-list", "--count", range]) ?? "0";
  const count = Number(countRaw) || 0;
  if (count === 0) {
    return { count: 0, files: [] };
  }
  const diffRaw = isFullSha(remote) ? gitOut(["--git-dir", repo, "diff", "--name-only", remote, "HEAD", "--", "home"]) ?? "" : gitOut(["--git-dir", repo, "ls-tree", "-r", "--name-only", "HEAD", "--", "home"]) ?? "";
  const files = [];
  const seen = /* @__PURE__ */ new Set();
  for (const line of diffRaw.split("\n")) {
    const rel = normalizeRel(line);
    if (rel && !seen.has(rel)) {
      seen.add(rel);
      files.push(rel);
      if (files.length >= 30) {
        break;
      }
    }
  }
  return { count, files };
}
function incomingPending(cachedStatus) {
  if (!available()) {
    return false;
  }
  const st = cachedStatus ?? status();
  if ((st?.history?.sync?.pending_applications?.length ?? 0) > 0) {
    return true;
  }
  if (cachedStatus?.history?.sync) {
    return false;
  }
  const { out } = miseCapture(["status"], true);
  if (/incoming change\(s\) pending/.test(out)) {
    return true;
  }
  const n = /(\d+)\s+incoming/.exec(out)?.[1];
  return n !== void 0 && n !== "0";
}

function ghInstalled() {
  return resolveTool("gh") !== void 0;
}
function ghBin() {
  const bin = resolveTool("gh");
  if (!bin) {
    die("GitHub CLI 未安装。运行: omarchy pkg add github-cli");
  }
  return bin;
}
function gh(args) {
  return run(ghBin(), args, assignments());
}
function ghCapture(args) {
  const result = capture(ghBin(), args, assignments());
  return { ok: result.code === 0, out: result.stdout };
}
async function ghAuthInfoAsync() {
  const bin = resolveTool("gh");
  if (!bin) {
    return { installed: false, loggedIn: false, user: "" };
  }
  const res = await captureAsync(bin, ["auth", "status"], assignments(), 15e3);
  if (res.code !== 0) {
    return { installed: true, loggedIn: false, user: "" };
  }
  const combined = `${res.stdout}
${res.stderr}`;
  const match = /Logged in to github\.com account\s+([A-Za-z0-9-]+)\b/i.exec(combined) ?? /account\s+([A-Za-z0-9-]+)\s+\(/i.exec(combined);
  let user = match?.[1] ?? "";
  if (user === "") {
    const apiRes = await captureAsync(bin, ["api", "user", "--jq", ".login"], assignments(), 15e3);
    if (apiRes.code === 0) {
      user = apiRes.stdout.trim();
    }
  }
  return { installed: true, loggedIn: true, user };
}
function ghLoggedIn() {
  return ghInstalled() && ghCapture(["auth", "status"]).ok;
}
function githubUser() {
  if (!ghLoggedIn()) {
    return void 0;
  }
  const { ok, out } = ghCapture(["api", "user", "--jq", ".login"]);
  const user = out.trim();
  return ok && user !== "" ? user : void 0;
}

const PLUGIN_ID = "io.github.lukebest.omarsync";
const MAX_FILE_SIZE = "50m";
const BACKUP_KEEP = 5;
function omarchy(args) {
  const bin = resolveTool("omarchy");
  if (!bin) {
    die("omarchy 不在可信目录里");
  }
  return run(bin, args);
}
function omarchyShell(args) {
  const bin = resolveTool("omarchy-shell");
  if (!bin) {
    die("omarchy-shell 不在可信目录里");
  }
  return run(bin, args);
}
function rsync(args) {
  const bin = resolveTool("rsync");
  if (!bin) {
    die("rsync 不可用");
  }
  return run(bin, args);
}
function notify(headline, body) {
  if (process.env["OMARSYNC_NOTIFY"] !== "1") {
    return;
  }
  const bin = resolveTool("omarchy-notification-send");
  if (!bin) {
    return;
  }
  const args = ["--app-name", "omarsync", headline];
  if (body !== "") {
    args.push(body);
  }
  run(bin, args);
}
function dotBranch() {
  return "dotfiles";
}
function dotRepoName() {
  return configGet("REPO", readTextFile) ?? "";
}
function dotOriginUrl() {
  const override = process.env["OMARSYNC_DOT_ORIGIN"];
  if (override && override !== "") {
    return override;
  }
  const repo = dotRepoName();
  if (repo === "") {
    return "";
  }
  return `https://github.com/${repo}.git`;
}
function discardRemoteScope(mirror) {
  if (!isDir(mirror)) {
    return;
  }
  const file = `${mirror}/omarsync.scope`;
  if (exists(file) || isLink(file)) {
    try {
      unlinkSync(file);
    } catch {
    }
  }
  if (isDir(`${mirror}/.git`) && gitOut(["-C", mirror, "ls-files", "--error-unmatch", "--", "omarsync.scope"])) {
    git(["-C", mirror, "rm", "-q", "--ignore-unmatch", "--", "omarsync.scope"]);
  }
}
function ensureIdentity(mirror) {
  let email = configGet("SIGNING_EMAIL", readTextFile);
  let name = configGet("SIGNING_NAME", readTextFile);
  if (!email) {
    if (ghLoggedIn()) {
      if (!name) {
        const { ok, out } = ghCapture(["api", "user", "--jq", ".name // .login"]);
        if (ok) {
          name = out.trimEnd();
        }
      }
      const login = ghCapture(["api", "user", "--jq", ".login"]).out.trim();
      const id = ghCapture(["api", "user", "--jq", ".id"]).out.trim();
      if (login !== "" && id !== "") {
        email = `${id}+${login}@users.noreply.github.com`;
      }
    }
    email ??= "omarsync@localhost";
  }
  git(["-C", mirror, "config", "user.name", name && name !== "" ? name : "omarsync"]);
  git(["-C", mirror, "config", "user.email", email]);
  const signingKey = configGet("SIGNING_KEY", readTextFile);
  if (signingKey && isFile(signingKey)) {
    git(["-C", mirror, "config", "gpg.format", "ssh"]);
    git(["-C", mirror, "config", "user.signingkey", signingKey]);
    git(["-C", mirror, "config", "commit.gpgsign", "true"]);
  }
}

const BANNED_PATHS = [
  ".ssh",
  ".config/gh",
  ".config/git",
  ".config/omarsync",
  ".gnupg",
  ".aws",
  ".kube",
  ".docker",
  ".netrc",
  ".npmrc",
  ".config/npm",
  ".password-store",
  ".local/share/keyrings",
  ".local/state/omarsync",
  ".config/doubao-murmur",
  ".var",
  ".config/mise",
  ".local/share/mise",
  ".local/state/mise"
];
const PLUGINS_REL = ".config/omarchy/plugins";
function bannedBasename(base) {
  return base.startsWith("id_rsa") || base.startsWith("id_ecdsa") || base.startsWith("id_ed25519") || base === "credentials" || base === "credentials.json" || base.endsWith(".pem") || base.endsWith(".key");
}
function isSafeHomeRel(rel) {
  if (rel === "" || rel === "." || rel === ".." || rel.startsWith("/") || rel.includes("..") || rel.includes("\n") || rel.includes("\0")) {
    return false;
  }
  const parts = rel.split("/");
  if (parts.some((p) => p === "" || p === "." || p === ".." || p === ".git" || p === "node_modules")) {
    return false;
  }
  if (rel === PLUGINS_REL || rel.startsWith(`${PLUGINS_REL}/`)) {
    return false;
  }
  for (const banned of BANNED_PATHS) {
    if (rel === banned || rel.startsWith(`${banned}/`)) {
      return false;
    }
  }
  const base = parts[parts.length - 1] ?? "";
  if (base === ".env" || base.startsWith(".env.") || base.includes("-bak.") || bannedBasename(base)) {
    return false;
  }
  return true;
}
function assertSafeRel(rel) {
  if (rel === "" || rel === "." || rel === "..") {
    die(`非法 scope 路径: '${rel}'`);
  }
  if (rel.startsWith("/")) {
    die(`scope 路径必须相对于 $HOME: '${rel}'`);
  }
  if (rel.includes("..")) {
    die(`scope 路径不允许包含 '..': '${rel}'`);
  }
  if (rel.includes("\n")) {
    die("scope 路径不允许包含换行");
  }
  if (rel.includes("*") || rel.includes("?")) {
    die(`scope 路径不允许包含通配符: '${rel}'`);
  }
  if (rel === PLUGINS_REL || rel.startsWith(`${PLUGINS_REL}/`)) {
    die(`scope 路径 '${rel}' 指向插件目录;插件只通过签名快照同步`);
  }
  for (const banned of BANNED_PATHS) {
    if (rel === banned || rel.startsWith(`${banned}/`) || banned.startsWith(`${rel}/`)) {
      die(`scope 路径 '${rel}' 涉及秘密位置 ${banned}`);
    }
  }
  const base = rel.split("/").pop() ?? "";
  if (bannedBasename(base)) {
    die(`scope 路径 '${rel}' 指向凭证文件`);
  }
}
function ensureLocalScope(root) {
  if (isFile(paths.scopeFile)) {
    return;
  }
  mkdirSync(dirname(paths.scopeFile), { recursive: true });
  copyFileSync(`${root}/omarsync.scope.example`, paths.scopeFile);
  chmodSync(paths.scopeFile, 420);
}
function readScope(file) {
  const data = readTextFile(file);
  if (data === void 0) {
    return [];
  }
  const entries = [];
  for (const raw of data.split("\n")) {
    const line = raw.trim();
    if (line === "" || line.startsWith("#")) {
      continue;
    }
    const pipe = line.indexOf("|");
    const rel = (pipe === -1 ? line : line.slice(0, pipe)).trim();
    const csv = pipe === -1 ? "" : line.slice(pipe + 1);
    assertSafeRel(rel);
    const excludes = csv.split(",").map((part) => part.trim()).filter((part) => part !== "");
    entries.push({ rel, excludes });
  }
  return entries;
}
function globToRegExp(glob) {
  let regex = "^";
  for (let i = 0; i < glob.length; i++) {
    const ch = glob[i];
    if (ch === "*") {
      if (glob[i + 1] === "*") {
        regex += ".*";
        i++;
      } else {
        regex += "[^/]*";
      }
    } else if (ch === "?") {
      regex += "[^/]";
    } else if ("\\.^$+{}()|[]".includes(ch)) {
      regex += `\\${ch}`;
    } else {
      regex += ch;
    }
  }
  return new RegExp(`${regex}$`);
}
function scopeAllowsRel(entries, rel) {
  if (!isSafeHomeRel(rel)) {
    return false;
  }
  for (const entry of entries) {
    if (rel !== entry.rel && !rel.startsWith(`${entry.rel}/`)) {
      continue;
    }
    const sub = rel === entry.rel ? "" : rel.slice(entry.rel.length + 1);
    let excluded = false;
    for (const pattern of entry.excludes) {
      if (pattern.endsWith("/")) {
        const dir = pattern.slice(0, -1);
        if (sub === dir || sub.startsWith(`${dir}/`) || !dir.includes("/") && sub.split("/").slice(0, -1).includes(dir)) {
          excluded = true;
          break;
        }
      } else if (pattern.includes("/")) {
        if (globToRegExp(pattern).test(sub)) {
          excluded = true;
          break;
        }
      } else {
        const base = rel.split("/").pop() ?? "";
        if (globToRegExp(pattern).test(base) || globToRegExp(pattern).test(sub)) {
          excluded = true;
          break;
        }
      }
    }
    if (!excluded) {
      return true;
    }
  }
  return false;
}
const CONST_EXCLUDES = [
  "**/.git/**",
  "**/.git",
  "**/node_modules/**",
  "**/node_modules",
  "**/.env",
  "**/.env.*",
  "~/.config/omarsync/**",
  "~/.config/omarsync",
  "~/.config/omarchy/plugins/**",
  "~/.config/omarchy/plugins",
  "**/*-bak.*"
];
function patternToGlobs(root, pattern) {
  const globs = [];
  const base = `~/${root}`;
  if (pattern.endsWith("/")) {
    const dir = pattern.slice(0, -1);
    globs.push(`${base}/${dir}/**`, `${base}/${dir}`);
    if (!dir.includes("/")) {
      globs.push(`${base}/**/${dir}/**`, `${base}/**/${dir}`);
    }
  } else if (pattern.includes("/")) {
    globs.push(`${base}/${pattern}`);
  } else {
    globs.push(`${base}/${pattern}`, `${base}/**/${pattern}`);
  }
  return globs;
}
function desiredExcludes(entries) {
  const set = new Set(CONST_EXCLUDES);
  for (const entry of entries) {
    for (const pattern of entry.excludes) {
      for (const glob of patternToGlobs(entry.rel, pattern)) {
        set.add(glob);
      }
    }
  }
  return set;
}
function reconcile(entries) {
  if (!available()) {
    die("mise 未安装。运行: omarchy pkg add mise");
  }
  if (!featureOk()) {
    die("mise dot 在这台机器上不工作;检查 `mise dot status`");
  }
  const desired = desiredExcludes(entries);
  const { tracked: trackedNow, excludes: have } = pathsSnapshot();
  for (const glob of desired) {
    if (!have.has(glob) && !excludeAdd(glob)) {
      log.warn(`添加排除规则失败 ${glob}`);
    }
  }
  const wanted = new Set(entries.map((entry) => entry.rel));
  for (const rel of wanted) {
    if (!trackedNow.has(rel)) {
      if (track(rel)) {
        log.info(`tracking ${rel}`);
      } else {
        log.warn(`track 失败 ${rel}`);
      }
    }
  }
  for (const rel of trackedNow) {
    if (!wanted.has(rel)) {
      if (untrack(rel)) {
        log.info(`untracked ${rel}(不在 scope 里)`);
      } else {
        log.warn(`untrack 失败 ${rel}`);
      }
    }
  }
  for (const glob of have) {
    if (!desired.has(glob) && !excludeDel(glob)) {
      log.warn(`移除排除规则失败 ${glob}`);
    }
  }
}

const INERT_DATA_ROOTS = [
  ".config/alacritty",
  ".config/ghostty",
  ".config/kitty",
  ".config/foot",
  ".config/btop",
  ".config/lazygit",
  ".config/qingjian",
  ".config/fcitx5",
  ".local/share/flatpak/overrides",
  ".local/share/icons",
  ".config/omarchy"
];
const STARTUP_CODE_ROOTS = [
  ".config/nvim",
  ".config/vim",
  ".vim",
  ".config/emacs",
  ".emacs.d",
  ".emacs",
  ".config/kak",
  ".config/fish",
  ".config/nushell",
  ".config/elvish",
  ".config/xonsh",
  ".config/hypr",
  ".config/autostart",
  ".config/systemd",
  ".local/bin",
  ".local/share/applications",
  ".config/omarchy/hooks",
  ".config/omarchy/bin"
];
const STARTUP_CODE_BASENAMES = /* @__PURE__ */ new Set([
  ".bashrc",
  ".bash_profile",
  ".bash_login",
  ".bash_logout",
  ".profile",
  ".zshrc",
  ".zprofile",
  ".zlogin",
  ".zshenv",
  ".zlogout",
  ".kshrc",
  ".mkshrc",
  ".cshrc",
  ".tcshrc",
  ".vimrc",
  ".gvimrc",
  ".exrc",
  ".emacs",
  "init.lua",
  "init.vim",
  "init.el",
  "config.fish",
  "config.nu",
  "env.nu",
  "profile.ps1",
  "hyprland.conf",
  "hyprpaper.conf",
  "hyprlock.conf",
  "hypridle.conf",
  "lazy-lock.json"
]);
const STARTUP_CODE_EXTENSIONS = [
  ".lua",
  ".vim",
  ".el",
  ".elc",
  ".sh",
  ".bash",
  ".zsh",
  ".fish",
  ".nu",
  ".py",
  ".pyw",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".tsx",
  ".jsx",
  ".rb",
  ".pl",
  ".php",
  ".kak",
  ".ps1",
  ".ksh"
];
const DESKTOP_UNIT_SUFFIXES = [".desktop", ".service", ".socket", ".timer", ".path", ".target", ".mount"];
function pathIsUnder(rel, root) {
  return rel === root || rel.startsWith(`${root}/`);
}
function isInertRestoreRel(rel, mode) {
  if (mode !== void 0 && mode !== "100644") {
    return false;
  }
  if (STARTUP_CODE_ROOTS.some((root) => pathIsUnder(rel, root))) {
    return false;
  }
  const base = rel.split("/").pop() ?? "";
  const lower = base.toLowerCase();
  if (STARTUP_CODE_BASENAMES.has(base) || STARTUP_CODE_BASENAMES.has(lower)) {
    return false;
  }
  if (STARTUP_CODE_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return false;
  }
  if (DESKTOP_UNIT_SUFFIXES.some((suffix) => lower.endsWith(suffix))) {
    return false;
  }
  return INERT_DATA_ROOTS.some((root) => pathIsUnder(rel, root));
}
const HOME$4 = homedir();
function resolveGitBin() {
  return resolveTool("git");
}
function repoRemoteHasBranch(url, branch) {
  return gitCapture(["ls-remote", "--exit-code", "--heads", url, branch]).ok;
}
function ensureDotfilesConnected(options = {}) {
  if (!available()) {
    return { ok: false, out: "mise is not installed" };
  }
  const url = dotOriginUrl();
  const branch = dotBranch();
  if (url === "") {
    return { ok: false, out: "metadata repository is not configured" };
  }
  if (originMatches(url, branch)) {
    return { ok: true, out: "" };
  }
  if (!repoRemoteHasBranch(url, branch)) {
    if (options.createRemoteBranch !== true) {
      return {
        ok: false,
        out: `远程分支 ${branch} 不存在;预览只抓取,创建分支需要确认后的 push`
      };
    }
    const repo = historyRepo();
    const head = isDir(repo) ? gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]) : void 0;
    if (!isFullSha(head)) {
      return { ok: false, out: `远程分支 ${branch} 不存在,且本机没有可发布的 mise 历史` };
    }
    log.info(`远程分支 ${branch} 不存在,正在从本机 mise 历史创建`);
    const pushed = gitCapture(["--git-dir", repo, "push", "--quiet", url, `HEAD:refs/heads/${branch}`]);
    if (!pushed.ok) {
      return { ok: false, out: pushed.err || pushed.out || `failed to create ${branch}` };
    }
  }
  return originSet(url, branch);
}
function readPushFileDiff() {
  if (!available()) {
    return "";
  }
  const parts = [];
  const unsavedPatch = historyDiffPatch();
  if (/\S/.test(unsavedPatch)) {
    parts.push(unsavedPatch.trimEnd());
  }
  const repo = historyRepo();
  if (isDir(repo)) {
    const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);
    const remote = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/setup"]);
    if (isFullSha(head) && isFullSha(remote) && head !== remote) {
      const unpushed = gitCapture(["--git-dir", repo, "diff", "--color=never", remote, head, "--", "home"]).out;
      if (/\S/.test(unpushed)) {
        parts.push(unpushed.trimEnd());
      }
    }
  }
  return parts.join("\n\n");
}
function publishDotfiles(localCommit, miseHead) {
  const conn = ensureDotfilesConnected({ createRemoteBranch: true });
  if (!conn.ok) {
    return { ok: false, out: conn.out, conflicts: [] };
  }
  const res = sync(false);
  if (!res.ok) {
    return { ok: false, out: res.out, conflicts: [] };
  }
  const st = status();
  const conflicts = conflictPaths(st);
  const syncErr = typeof st?.history?.sync?.last_error === "string" ? st.history.sync.last_error : "";
  if (conflicts.length > 0) {
    return {
      ok: false,
      out: `检测到 ${conflicts.length} 个同步冲突: ${conflicts.join(", ")}`,
      conflicts
    };
  }
  if (syncErr !== "") {
    return { ok: false, out: syncErr, conflicts: [] };
  }
  const repo = historyRepo();
  const branch = dotBranch();
  if (!isDir(repo) || !isFullSha(miseHead)) {
    return { ok: true, out: res.out, conflicts: [] };
  }
  const reached = () => {
    if (originSetupTree() === miseHead) {
      return true;
    }
    if (isFullSha(localCommit) && isAncestorInHistory(localCommit, "refs/remotes/origin/setup")) {
      return true;
    }
    return false;
  };
  if (!reached()) {
    gitCapture(["--git-dir", repo, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/setup`]);
    if (!reached()) {
      return {
        ok: false,
        out: `远端 ${branch} 分支未收到最新快照 ${miseHead.slice(0, 12)}(可能与远端历史分叉,请先执行 omarsync conflicts 或 omarsync apply)`,
        conflicts: []
      };
    }
  }
  return { ok: true, out: res.out, conflicts: [] };
}
function fetchDotfilesForApply(snapshot) {
  if (!available()) {
    log.warn("mise 未安装;跳过 dotfiles。运行: omarchy pkg add mise");
    return false;
  }
  const conn = ensureDotfilesConnected();
  if (!conn.ok) {
    log.warn(`无法连接 mise dot origin ${dotOriginUrl() || "(未配置)"}`);
    if (conn.out.trim() !== "") {
      log.warn(conn.out);
    }
    return false;
  }
  const fetched = sync(true);
  if (!fetched.ok) {
    log.warn(`mise fetch 失败: ${fetched.out}`);
    return false;
  }
  if (snapshot && !commitForSnapshot(snapshot)) {
    const repo = historyRepo();
    const branch = dotBranch();
    if (isDir(repo)) {
      gitCapture(["--git-dir", repo, "fetch", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/setup`]);
    }
  }
  return true;
}
function previewDotfilesDiff(snapshot) {
  const pinned = commitForSnapshot(snapshot);
  if (!pinned) {
    return { summary: "", patch: "" };
  }
  const repo = historyRepo();
  const setupTree = originSetupTree();
  let summary = "";
  if (setupTree === snapshot) {
    summary = pull({ dryRun: true, takeRemoteAll: true }).out;
  } else if (isAncestorInHistory(pinned, "HEAD")) {
    summary = rollbackTo(pinned, true).out;
  } else if (isDir(repo)) {
    summary = gitOut(["--git-dir", repo, "diff", "--stat", "HEAD", pinned, "--", "home"]) ?? "";
  }
  let patch = "";
  if (isDir(repo)) {
    const head = gitOut(["--git-dir", repo, "rev-parse", "--verify", "--quiet", "HEAD"]);
    if (isFullSha(head)) {
      patch = gitCapture(["--git-dir", repo, "diff", "--color=never", head, pinned, "--", "home"]).out;
    }
  }
  return { summary, patch };
}
function extractVerifiedTree(commit, entries, withExec) {
  const repo = historyRepo();
  const gitBin = resolveGitBin();
  if (!gitBin || !isDir(repo)) {
    return false;
  }
  const listed = spawnSync(gitBin, ["--git-dir", repo, "ls-tree", "-r", "-z", commit, "--", "home"], {
    encoding: "buffer",
    maxBuffer: 64 * 1024 * 1024
  });
  if (listed.status !== 0) {
    log.warn("无法读取已校验快照的文件树");
    return false;
  }
  const records = listed.stdout.toString("utf8").split("\0").filter(Boolean);
  const realHome = realpathSync(HOME$4);
  let written = 0;
  let skippedExec = 0;
  for (const record of records) {
    const tab = record.indexOf("	");
    if (tab === -1) {
      continue;
    }
    const header = record.slice(0, tab);
    const treePath = record.slice(tab + 1);
    const [mode, type, oid] = header.split(/\s+/);
    if (type !== "blob" || mode !== "100644" && mode !== "100755" || !isFullSha(oid)) {
      continue;
    }
    if (!treePath.startsWith("home/")) {
      continue;
    }
    const rel = treePath.slice("home/".length);
    if (!scopeAllowsRel(entries, rel)) {
      continue;
    }
    if (!withExec && !isInertRestoreRel(rel, mode)) {
      skippedExec++;
      continue;
    }
    const blob = spawnSync(gitBin, ["--git-dir", repo, "cat-file", "blob", oid], {
      encoding: "buffer",
      maxBuffer: 64 * 1024 * 1024
    });
    if (blob.status !== 0) {
      log.warn(`读取快照文件失败: ${rel}`);
      return false;
    }
    const dest = `${HOME$4}/${rel}`;
    const parent = dirname(dest);
    mkdirSync(parent, { recursive: true });
    const realParent = realpathSync(parent);
    if (realParent !== realHome && !realParent.startsWith(`${realHome}/`)) {
      log.warn(`跳过越界符号链接目录: ${rel}`);
      continue;
    }
    const tmp = `${dest}.omarsync-tmp.${process.pid}`;
    writeFileSync(tmp, blob.stdout);
    chmodSync(tmp, withExec && mode === "100755" ? 493 : 420);
    renameSync(tmp, dest);
    written++;
  }
  log.info(`已从已校验快照原子写入 ${written} 个配置文件`);
  if (!withExec && skippedExec > 0) {
    log.info(`已跳过 ${skippedExec} 个启动时会执行的配置;可执行内容恢复需要可信签名`);
  }
  if (withExec && available()) {
    save(`omarsync apply ${commit.slice(0, 7)}`);
  }
  return true;
}
function restoreSignedSnapshot(snapshot, withExec) {
  if (!snapshot || !isFullSha(snapshot)) {
    log.warn("签名提交没有 miseHead;拒绝应用可变的 dotfiles 分支");
    return false;
  }
  const targetCommit = commitForSnapshot(snapshot);
  if (!targetCommit) {
    log.warn(`已抓取的历史里没有签名的 miseHead ${snapshot};拒绝应用分支尖端`);
    return false;
  }
  log.info(`按签名的 miseHead ${snapshot} 恢复文件`);
  if (!withExec) {
    log.info("只恢复已知惰性数据,不写编辑器或 shell 的启动代码,不重载桌面");
    const entries2 = readScope(paths.scopeFile);
    if (entries2.length === 0) {
      log.warn(`本机 scope 为空(${paths.scopeFile});没有可恢复的文件`);
      return true;
    }
    return extractVerifiedTree(targetCommit, entries2, false);
  }
  if (originSetupTree() === snapshot) {
    const st = status();
    const unsaved = unsavedFiles(st);
    if (unsaved.length > 0) {
      log.info(`保存本机 ${unsaved.length} 个未保存修改为保护检查点`);
      if (save("before omarsync apply") === void 0) {
        log.warn("保存本机保护检查点失败");
        return false;
      }
    }
    const pulled = pull({ takeRemoteAll: true });
    if (pulled.ok) {
      return true;
    }
    log.warn(`mise pull 失败,改用隔离树校验恢复: ${pulled.out}`);
  }
  if (isAncestorInHistory(targetCommit, "HEAD")) {
    const rolled = rollbackTo(targetCommit, false);
    if (rolled.ok) {
      return true;
    }
    log.warn(`mise rollback 失败,改用隔离树校验恢复: ${rolled.out}`);
  }
  const entries = readScope(paths.scopeFile);
  if (entries.length === 0) {
    log.warn(`本机 scope 为空(${paths.scopeFile});没有可恢复的文件`);
    return true;
  }
  return extractVerifiedTree(targetCommit, entries, withExec);
}

function editorCommand() {
  const fromEnv = process.env["OMARSYNC_EDITOR"] ?? process.env["VISUAL"] ?? process.env["EDITOR"];
  if (fromEnv && fromEnv.trim() !== "") {
    return fromEnv.trim();
  }
  const launcher = resolveTool("omarchy-launch-editor");
  if (launcher) {
    return launcher;
  }
  return resolveTool("code");
}
function openInEditor(files) {
  if (files.length === 0) {
    return;
  }
  const editor = editorCommand();
  const quoted = files.map((f) => `'${f.replaceAll("'", "'\\''")}'`).join(" ");
  if (!editor) {
    log.warn(`找不到可用的编辑器;手动查看: cat ${quoted}`);
    return;
  }
  const child = spawn(`${editor} ${quoted}`, {
    detached: true,
    shell: true,
    stdio: "ignore"
  });
  child.unref();
  log.info(`已用编辑器打开审阅: ${editor}`);
  log.info(`没弹出来?复制这条手动打开: ${editor} ${quoted}`);
  log.info("想换编辑器(比如 VS Code): export OMARSYNC_EDITOR=code");
}

const HOME$3 = homedir();
function hooksSourceDir() {
  return `${HOME$3}/.config/omarsync-hooks/post-apply.d`;
}
function hookNames(dir) {
  if (!isDir(dir)) {
    return [];
  }
  const names = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile()) {
      names.push(entry.name);
    }
  }
  return names.sort();
}
function exportHooks(dest) {
  rmrf(`${dest}/hooks`);
  const src = hooksSourceDir();
  if (!isDir(src)) {
    return;
  }
  mkdirSync(`${dest}/hooks/post-apply.d`, { recursive: true });
  for (const name of hookNames(src)) {
    if (/^[A-Za-z0-9._-]+$/.test(name)) {
      copyFileSync(`${src}/${name}`, `${dest}/hooks/post-apply.d/${name}`);
      chmodSync(`${dest}/hooks/post-apply.d/${name}`, statSync(`${src}/${name}`).mode);
    }
  }
}
function listHooks(mirror) {
  return hookNames(`${mirror}/hooks/post-apply.d`);
}
function isExec(path) {
  try {
    accessSync(path, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}
function runHooks(mirror, allowExec) {
  const dir = `${mirror}/hooks/post-apply.d`;
  if (!allowExec) {
    if (isDir(dir)) {
      log.warn("跳过 post-apply hooks;可执行内容恢复需要可信签名");
    }
    return true;
  }
  if (!isDir(dir)) {
    return true;
  }
  let failed = false;
  for (const name of hookNames(dir)) {
    const path = `${dir}/${name}`;
    if (!isExec(path)) {
      chmodSync(path, 493);
    }
    log.info(`运行 hook ${name}`);
    if (!run("/usr/bin/bash", [path], assignments())) {
      log.warn(`hook ${name} 失败`);
      failed = true;
    }
  }
  return !failed;
}
function refreshUserServices() {
  const systemctl = resolveTool("systemctl");
  if (!systemctl) {
    return true;
  }
  const wanted = readScope(paths.scopeFile).some(
    (entry) => entry.rel === ".config/systemd/user" || entry.rel.startsWith(".config/systemd/user/") || entry.rel === ".config/systemd"
  );
  if (!wanted || !isDir(`${HOME$3}/.config/systemd/user`)) {
    return true;
  }
  const runtime = process.env["XDG_RUNTIME_DIR"];
  if (!runtime || runtime === "" || !exists(`${runtime}/systemd/private`)) {
    return true;
  }
  let okAll = true;
  if (!run(systemctl, ["--user", "daemon-reload"])) {
    log.warn("systemctl --user daemon-reload 失败");
    okAll = false;
  }
  const find = resolveTool("find");
  const out = find ? capture(find, [`${HOME$3}/.config/systemd/user`, "-type", "l", "-path", "*.target.wants/*", "-printf", "%f\n"]).stdout : "";
  for (const unit of out.split("\n")) {
    if (unit.endsWith(".service")) {
      if (!run(systemctl, ["--user", "start", unit])) {
        log.warn(`无法启动 ${unit}`);
        okAll = false;
      }
    }
  }
  return okAll;
}

function pathMtimeKey(targetPath) {
  try {
    const st = statSync(targetPath, { bigint: true });
    return `${st.mtimeNs}`;
  } catch {
    return "missing";
  }
}
function readJsonCache(cacheFile) {
  try {
    return JSON.parse(readFileSync(cacheFile, "utf8"));
  } catch {
    return void 0;
  }
}
function writeJsonCache(cacheFile, data) {
  try {
    mkdirSync(dirname(cacheFile), { recursive: true });
    const tmp = `${cacheFile}.tmp.${process.pid}`;
    writeFileSync(tmp, `${JSON.stringify(data)}
`);
    renameSync(tmp, cacheFile);
  } catch {
  }
}

function pacmanBin() {
  return resolveTool("pacman");
}
function flatpakBin() {
  return resolveTool("flatpak");
}
function flatpak(args) {
  const bin = flatpakBin();
  if (!bin) {
    die("flatpak 不在可信目录里");
  }
  return run(bin, args);
}
function flatpakCapture(args) {
  const bin = flatpakBin();
  if (!bin) {
    die("flatpak 不在可信目录里");
  }
  const result = capture(bin, args);
  return { ok: result.code === 0, out: result.stdout };
}
function flatpakRemoteUrlOk(url) {
  return url.length <= 300 && /^https:\/\/[A-Za-z0-9._~:/?#&=%+-]+$/.test(url) && !url.includes("..");
}
function pacmanStamp() {
  return `${pathMtimeKey("/var/lib/pacman/local")}:${pathMtimeKey("/var/lib/pacman/sync")}`;
}
async function collectPackagesAsync() {
  const pacman = pacmanBin();
  const flatpakExe = flatpakBin();
  const stamp = pacman ? pacmanStamp() : "none";
  const cached = pacman ? readJsonCache(paths.metaCache) : void 0;
  const cacheHit = Boolean(cached && cached.pacmanStamp === stamp);
  const [pacRes, aurRes, remotesRes, appsRes] = await Promise.all([
    pacman && !cacheHit ? captureAsync(pacman, ["-Qqen"]) : Promise.resolve(void 0),
    pacman && !cacheHit ? captureAsync(pacman, ["-Qqem"]) : Promise.resolve(void 0),
    flatpakExe ? captureAsync(flatpakExe, ["remotes", "--user", "--columns=name,url"]) : Promise.resolve(void 0),
    flatpakExe ? captureAsync(flatpakExe, ["list", "--user", "--app", "--columns=application,origin,branch,commit"]) : Promise.resolve(void 0)
  ]);
  let pacmanTxt = "";
  let aurTxt = "";
  if (pacman) {
    if (cacheHit && cached) {
      pacmanTxt = cached.pacmanTxt;
      aurTxt = cached.aurTxt;
    } else {
      pacmanTxt = pacRes?.stdout ?? "";
      aurTxt = aurRes?.stdout ?? "";
      writeJsonCache(paths.metaCache, { pacmanStamp: stamp, pacmanTxt, aurTxt });
    }
  }
  const flatpakTxt = formatFlatpakLines(remotesRes?.stdout ?? "", appsRes?.stdout ?? "");
  return { pacmanTxt, aurTxt, flatpakTxt };
}
function formatFlatpakLines(remotesOut, appsOut) {
  if (appsOut.trim() === "") {
    return "";
  }
  const remoteUrls = /* @__PURE__ */ new Map();
  for (const line of remotesOut.split("\n")) {
    const match = /^(\S+)\s+(\S+)/.exec(line);
    if (match && /^[A-Za-z0-9._-]+$/.test(match[1])) {
      remoteUrls.set(match[1], flatpakRemoteUrlOk(match[2]) ? match[2] : "");
    }
  }
  const lines = [];
  for (const line of appsOut.split("\n")) {
    const cols = line.split(/\s+/).filter(Boolean);
    if (cols.length < 3) {
      continue;
    }
    const [app, origin, branch, rawCommit = ""] = cols;
    if (!/^[A-Za-z0-9._-]+$/.test(app) || !/^[A-Za-z0-9._-]+$/.test(origin) || !/^[A-Za-z0-9._-]+$/.test(branch)) {
      continue;
    }
    const commit = /^[0-9a-f]{64}$/.test(rawCommit) ? rawCommit : "";
    lines.push([app, origin, branch, commit, remoteUrls.get(origin) ?? ""].join("	"));
  }
  return lines.length > 0 ? `${lines.join("\n")}
` : "";
}
function exportPackages(dest) {
  mkdirSync(`${dest}/packages`, { recursive: true });
  const pacman = pacmanBin();
  if (pacman) {
    const stamp = pacmanStamp();
    const cached = readJsonCache(paths.metaCache);
    if (cached && cached.pacmanStamp === stamp) {
      writeFileSync(`${dest}/packages/pacman.txt`, cached.pacmanTxt);
      writeFileSync(`${dest}/packages/aur.txt`, cached.aurTxt);
    } else {
      const pacmanTxt = capture(pacman, ["-Qqen"]).stdout;
      const aurTxt = capture(pacman, ["-Qqem"]).stdout;
      writeFileSync(`${dest}/packages/pacman.txt`, pacmanTxt);
      writeFileSync(`${dest}/packages/aur.txt`, aurTxt);
      writeJsonCache(paths.metaCache, { pacmanStamp: stamp, pacmanTxt, aurTxt });
    }
  } else {
    writeFileSync(`${dest}/packages/pacman.txt`, "");
    writeFileSync(`${dest}/packages/aur.txt`, "");
  }
  exportFlatpaks(dest);
}
function exportFlatpaks(dest) {
  const outPath = `${dest}/packages/flatpak.txt`;
  if (!flatpakBin()) {
    writeFileSync(outPath, "");
    return;
  }
  const remotesOut = flatpakCapture(["remotes", "--user", "--columns=name,url"]).out;
  const appsOut = flatpakCapture(["list", "--user", "--app", "--columns=application,origin,branch,commit"]).out;
  writeFileSync(outPath, formatFlatpakLines(remotesOut, appsOut));
}
function userFlatpakRemotes() {
  const out = flatpakCapture(["remotes", "--user", "--columns=name"]).out;
  const set = /* @__PURE__ */ new Set();
  for (const line of out.split("\n")) {
    const name = line.trim();
    if (name !== "") {
      set.add(name);
    }
  }
  return set;
}
function ensureUserFlatpakRemote(name, url, knownRemotes) {
  if (knownRemotes.has(name)) {
    return true;
  }
  if (name === "flathub") {
    url = "https://dl.flathub.org/repo/flathub.flatpakrepo";
  }
  if (!flatpakRemoteUrlOk(url)) {
    return false;
  }
  if (flatpak(["remote-add", "--user", "--if-not-exists", name, url])) {
    knownRemotes.add(name);
    return true;
  }
  return false;
}
function validPkgName(name) {
  return /^[A-Za-z0-9@._+%-]+$/.test(name);
}
function installedPackageSet() {
  const pacman = pacmanBin();
  if (!pacman) {
    return void 0;
  }
  const res = capture(pacman, ["-Qq"]);
  if (res.code !== 0) {
    return void 0;
  }
  const set = /* @__PURE__ */ new Set();
  for (const line of res.stdout.split("\n")) {
    const pkg = line.trim();
    if (pkg !== "") {
      set.add(pkg);
    }
  }
  return set;
}
function readPkgList(path, installed) {
  const data = readTextFile(path);
  const pkgs = [];
  if (!data) {
    return pkgs;
  }
  for (const line of data.split("\n")) {
    const pkg = line.trim();
    if (pkg === "" || pkg.startsWith("#")) {
      continue;
    }
    if (!validPkgName(pkg)) {
      die(`拒绝异常的包名: ${pkg}`);
    }
    if (!installed || !installed.has(pkg)) {
      pkgs.push(pkg);
    }
  }
  return pkgs;
}
function installMissingPackages(mirror) {
  let failed = false;
  const installed = installedPackageSet();
  const official = readPkgList(`${mirror}/packages/pacman.txt`, installed);
  if (official.length > 0) {
    log.info(`安装 ${official.length} 个官方包`);
    if (!omarchy(["pkg", "add", ...official])) {
      log.warn("官方包安装失败");
      failed = true;
    }
  } else {
    log.info("官方包已全部安装");
  }
  const aur = readPkgList(`${mirror}/packages/aur.txt`, installed);
  if (aur.length > 0) {
    log.warn(`不安装 AUR 包(未钉住的构建配方): ${aur.join(" ")}`);
    log.warn("如需安装,请自己找钉住 commit 的 PKGBUILD");
  }
  if (!installMissingFlatpaks(mirror)) {
    failed = true;
  }
  return !failed;
}
function installMissingFlatpaks(mirror) {
  const listPath = `${mirror}/packages/flatpak.txt`;
  if (!flatpakBin() || !isFile(listPath)) {
    return true;
  }
  const raw = readTextFile(listPath) ?? "";
  if (raw.trim() === "") {
    return true;
  }
  const installedCommits = /* @__PURE__ */ new Map();
  const listRes = flatpakCapture(["list", "--user", "--app", "--columns=application,commit"]);
  if (listRes.ok) {
    for (const line of listRes.out.split("\n")) {
      const [app, commit = ""] = line.trim().split(/\s+/);
      if (app) {
        installedCommits.set(app, commit);
      }
    }
  }
  const knownRemotes = userFlatpakRemotes();
  let failed = false;
  for (const line of raw.split("\n")) {
    const match = /^([^\t]*)\t([^\t]*)\t([^\t]*)\t([^\t]*)\t?([^\t]*)/.exec(line);
    if (!match || match[1] === "") {
      continue;
    }
    const [, app, origin, branch, commit, url] = match;
    if (!/^[A-Za-z0-9._-]+$/.test(app)) {
      die(`拒绝异常的 flatpak id: ${app}`);
    }
    if (!/^[A-Za-z0-9._-]+$/.test(origin)) {
      die(`拒绝异常的 flatpak origin: ${origin}`);
    }
    if (!/^[A-Za-z0-9._-]+$/.test(branch)) {
      die(`拒绝异常的 flatpak branch: ${branch}`);
    }
    if (commit !== "" && !/^[0-9a-f]{64}$/.test(commit)) {
      die(`拒绝异常的 flatpak commit: ${commit}`);
    }
    if (url !== "" && !flatpakRemoteUrlOk(url)) {
      die(`拒绝异常的 flatpak remote URL(origin ${origin})`);
    }
    const existingCommit = installedCommits.get(app);
    if (existingCommit === void 0) {
      if (!ensureUserFlatpakRemote(origin, url, knownRemotes)) {
        log.warn(`跳过 flatpak ${app};这台机器没有 remote ${origin} 且没有下载 URL`);
        continue;
      }
      log.info(`安装 flatpak ${app}(来自 ${origin})`);
      if (!flatpak(["install", "--user", "--noninteractive", "--app", origin, app])) {
        log.warn(`安装 flatpak ${app} 失败`);
        failed = true;
        continue;
      }
    }
    if (commit !== "" && existingCommit !== commit) {
      log.info(`钉住 flatpak ${app} 到 ${commit}`);
      if (!flatpak(["update", "--user", "--noninteractive", `--commit=${commit}`, app])) {
        log.warn(`钉住 flatpak ${app} 到 ${commit} 失败`);
        failed = true;
      }
    }
  }
  return !failed;
}

const HOME$2 = homedir();
const MAX_LOCAL_PLUGIN_BYTES = 50 * 1024 * 1024;
function pluginDir(id) {
  return `${HOME$2}/.config/omarchy/plugins/${id}`;
}
function validPluginId(id) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) && !id.includes("..") && !id.startsWith("omarchy.");
}
function httpsPluginUrl(url) {
  return !url.includes("..") && /^https:\/\/[A-Za-z0-9._~:/?#%+-]+$/.test(url);
}
function localPluginUrl(url) {
  return url.startsWith("file:///") && !url.includes("..") && !url.includes("\n");
}
function skipSet() {
  const set = /* @__PURE__ */ new Set();
  for (const line of (readTextFile(paths.pluginsSkipFile) ?? "").split("\n")) {
    const id = line.trim();
    if (id !== "" && !id.startsWith("#")) {
      set.add(id);
    }
  }
  return set;
}
async function listPluginsAsync() {
  const bin = resolveTool("omarchy");
  if (!bin) {
    return void 0;
  }
  const result = await captureAsync(bin, ["plugin", "list", "--json"], [], 15e3);
  if (result.code !== 0) {
    return void 0;
  }
  try {
    const data = JSON.parse(result.stdout);
    return Array.isArray(data) ? data : void 0;
  } catch {
    return void 0;
  }
}
function listPlugins() {
  const bin = resolveTool("omarchy");
  if (!bin) {
    return void 0;
  }
  const result = capture(bin, ["plugin", "list", "--json"]);
  if (result.code !== 0) {
    return void 0;
  }
  try {
    const data = JSON.parse(result.stdout);
    return Array.isArray(data) ? data : void 0;
  } catch {
    return void 0;
  }
}
function directoryContentHash(rootDir) {
  const hash = createHash("sha256");
  if (!isDir(rootDir)) {
    return "";
  }
  function walk(current, relPrefix) {
    const entries = readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const entry of entries) {
      if (entry.name === ".git" || entry.name === "node_modules" || entry.name === "__pycache__" || entry.name.endsWith(".pyc")) {
        continue;
      }
      if (entry.isSymbolicLink()) {
        continue;
      }
      const full = join(current, entry.name);
      const rel = relPrefix === "" ? entry.name : `${relPrefix}/${entry.name}`;
      if (entry.isDirectory()) {
        hash.update(`D:${rel}
`);
        walk(full, rel);
      } else if (entry.isFile()) {
        const st = statSync(full);
        if (st.size > MAX_LOCAL_PLUGIN_BYTES) {
          continue;
        }
        hash.update(`F:${rel}:${st.mode & 511}:`);
        hash.update(readFileSync(full));
        hash.update("\n");
      }
    }
  }
  walk(rootDir, "");
  return hash.digest("hex");
}
async function collectPluginsSnapshotAsync() {
  const listing = await listPluginsAsync();
  if (!listing) {
    return { known: false, pluginsJson: "[]\n", localHashes: /* @__PURE__ */ new Map() };
  }
  const skip = skipSet();
  const candidates = [];
  for (const row of listing) {
    if (row.firstParty === true || typeof row.id !== "string") {
      continue;
    }
    const id = row.id;
    if (skip.has(id) || !validPluginId(id) || id === PLUGIN_ID) {
      continue;
    }
    candidates.push({ id, enabled: row.enabled === true, dir: pluginDir(id) });
  }
  const records = [];
  const localHashes = /* @__PURE__ */ new Map();
  await Promise.all(
    candidates.map(async ({ id, enabled, dir }) => {
      let url;
      let rev;
      if (isDir(`${dir}/.git`)) {
        const [u, r] = await Promise.all([
          gitOutAsync(["-C", dir, "remote", "get-url", "origin"]),
          gitOutAsync(["-C", dir, "rev-parse", "--verify", "HEAD"])
        ]);
        url = u;
        rev = isFullSha(r) ? r : void 0;
      }
      if (url && httpsPluginUrl(url) && rev) {
        records.push({ id, url, commit: rev, enabled, local: false });
      } else if (isDir(dir)) {
        localHashes.set(id, directoryContentHash(dir));
        records.push({ id, url: "", commit: "", enabled, local: true });
      }
    })
  );
  records.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return {
    known: true,
    pluginsJson: `${JSON.stringify(records, void 0, 2)}
`,
    localHashes
  };
}
function exportPlugins(dest, mode) {
  const listing = listPlugins();
  if (!listing) {
    if (isFile(`${dest}/plugins.json`)) {
      log.warn("插件清单不可用;保留现有 plugins.json");
      return true;
    }
    writeFileSync(`${dest}/plugins.json`, "[]\n");
    log.warn("插件清单不可用;写入了空的 plugins.json");
    return true;
  }
  {
    rmrf(`${dest}/plugins-local`);
  }
  const skip = skipSet();
  const records = [];
  for (const row of listing) {
    if (row.firstParty === true || typeof row.id !== "string") {
      continue;
    }
    const id = row.id;
    if (skip.has(id)) {
      log.info(`插件 ${id} 在 plugins-skip 里;不导出`);
      continue;
    }
    if (!validPluginId(id) || id === PLUGIN_ID) {
      continue;
    }
    const enabled = row.enabled === true;
    const dir = pluginDir(id);
    let url;
    let rev;
    if (isDir(`${dir}/.git`)) {
      url = gitOut(["-C", dir, "remote", "get-url", "origin"]);
      rev = gitOut(["-C", dir, "rev-parse", "--verify", "HEAD"]);
      if (!isFullSha(rev)) {
        rev = void 0;
      }
    }
    if (url && httpsPluginUrl(url) && rev) {
      records.push({ id, url, commit: rev, enabled, local: false });
    } else if (isDir(dir)) {
      copyLocalPlugin(dir, `${dest}/plugins-local/${id}`);
      records.push({ id, url: "", commit: "", enabled, local: true });
    }
  }
  records.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  writeFileSync(`${dest}/plugins.json`, `${JSON.stringify(records, void 0, 2)}
`);
  return true;
}
function copyLocalPlugin(src, dest) {
  mkdirSync(dest, { recursive: true });
  rsync([
    "-a",
    "--delete",
    `--max-size=${MAX_FILE_SIZE}`,
    "--exclude",
    ".git/",
    "--exclude",
    "node_modules/",
    "--exclude",
    "__pycache__/",
    "--exclude",
    "*.pyc",
    `${src}/`,
    `${dest}/`
  ]);
  const find = resolveTool("find");
  const out = find ? capture(find, [dest, "-type", "l", "-print"]).stdout : "";
  for (const line of out.split("\n")) {
    if (line !== "") {
      try {
        unlinkSync(line);
        log.warn(`从插件快照移除符号链接: ${line.slice(dest.length + 1)}`);
      } catch {
      }
    }
  }
}
function installMissingPlugins(mirror, allowExec) {
  const file = `${mirror}/plugins.json`;
  if (!isFile(file)) {
    return true;
  }
  if (!allowExec) {
    log.warn("跳过插件安装;可执行内容恢复需要可信签名");
    return true;
  }
  let data;
  try {
    data = JSON.parse(readTextFile(file) ?? "[]");
  } catch {
    die("plugins.json 不是合法 JSON");
  }
  if (!Array.isArray(data)) {
    die("plugins.json 必须是数组");
  }
  const skip = skipSet();
  let failed = false;
  let installedAny = false;
  for (const row of data) {
    const id = typeof row["id"] === "string" ? row["id"] : "";
    const url = typeof row["url"] === "string" ? row["url"] : "";
    const rev = typeof row["commit"] === "string" ? row["commit"] : "";
    const enabled = row["enabled"] === true;
    if (!validPluginId(id)) {
      log.warn("跳过 id 非法的插件");
      continue;
    }
    if (id === PLUGIN_ID) {
      continue;
    }
    if (skip.has(id)) {
      log.info(`插件 ${id} 在 plugins-skip 里;不安装`);
      continue;
    }
    const dest = pluginDir(id);
    if (isDir(dest)) {
      if (rev !== "" && isDir(`${dest}/.git`)) {
        const head = gitOut(["-C", dest, "rev-parse", "--verify", "HEAD"]);
        if (head !== rev) {
          log.warn(`插件 ${id} 当前在 ${head ?? "unknown"},快照记录 ${rev};保持不动`);
        }
      }
      continue;
    }
    const tmp = `${mktempDir()}`;
    let okToInstall = false;
    if ((httpsPluginUrl(url) || localPluginUrl(url)) && isFullSha(rev)) {
      if (!git(["clone", "--quiet", "--no-checkout", url, `${tmp}/plugin`])) {
        log.warn(`克隆插件 ${id} 失败(${url})`);
        rmrf(tmp);
        failed = true;
        continue;
      }
      if (!git(["-C", `${tmp}/plugin`, "checkout", "--quiet", "--detach", rev])) {
        log.warn(`插件 ${id} 不含 commit ${rev}`);
        rmrf(tmp);
        failed = true;
        continue;
      }
      if (gitOut(["-C", `${tmp}/plugin`, "rev-parse", "--verify", "HEAD"]) !== rev) {
        log.warn(`插件 ${id} 检出的不是 ${rev}`);
        rmrf(tmp);
        failed = true;
        continue;
      }
      okToInstall = true;
    } else if (row["local"] === true && isDir(`${mirror}/plugins-local/${id}`)) {
      mkdirSync(`${tmp}/plugin`, { recursive: true });
      rsync(["-a", `${mirror}/plugins-local/${id}/`, `${tmp}/plugin/`]);
      okToInstall = true;
    } else {
      log.warn(`不安装插件 ${id};既没有钉住的 https commit 也没有本地快照`);
      rmrf(tmp);
      continue;
    }
    if (okToInstall) {
      if (!omarchy(["plugin", "validate", `${tmp}/plugin`])) {
        log.warn(`插件 ${id} 校验失败;不安装`);
        rmrf(tmp);
        failed = true;
        continue;
      }
      mkdirSync(`${HOME$2}/.config/omarchy/plugins`, { recursive: true });
      rmrf(dest);
      const mv = resolveTool("mv");
      if (!mv || capture(mv, [`${tmp}/plugin`, dest]).code !== 0) {
        log.warn(`移动插件 ${id} 到 ${dest} 失败`);
        rmrf(tmp);
        failed = true;
        continue;
      }
      rmrf(tmp);
      log.info(`已安装插件 ${id}`);
      installedAny = true;
      if (enabled && process.env["OMARSYNC_SKIP_LIVE"] !== "1" && !omarchy(["plugin", "enable", id])) {
        log.warn(`启用插件 ${id} 失败`);
      }
    }
  }
  if (installedAny && process.env["OMARSYNC_SKIP_LIVE"] !== "1" && resolveTool("omarchy-shell")) {
    if (!omarchyShell(["shell", "rescanPlugins"])) {
      log.warn("shell 插件重扫失败");
    }
  }
  return !failed;
}

const HOME$1 = homedir();
function pruneBackups() {
  const root = paths.backupDir;
  if (!isDir(root)) {
    return;
  }
  const names = readdirSync(root).sort();
  for (const name of names.slice(0, Math.max(0, names.length - BACKUP_KEEP))) {
    rmrf(`${root}/${name}`);
  }
}
function backupTree() {
  const now = /* @__PURE__ */ new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const dest = `${paths.backupDir}/${stamp}`;
  const failed = [];
  for (const entry of readScope(paths.scopeFile)) {
    const src = `${HOME$1}/${entry.rel}`;
    if (exists(src) || isLink(src)) {
      const parent = `${dest}/home/${dirname(entry.rel)}`;
      mkdirSync(parent, { recursive: true });
      if (!rsync(["-a", src, `${parent}/`])) {
        failed.push(entry.rel);
      }
    }
  }
  if (failed.length > 0) {
    die(`备份失败,未修改任何现有文件: ${failed.join(", ")}`);
  }
  const state = `${HOME$1}/.local/state/omarchy/current`;
  if (isDir(state)) {
    mkdirSync(`${dest}/current`, { recursive: true });
    const theme = readTextFile(`${state}/theme.name`);
    if (theme) {
      writeFileSync(`${dest}/current/theme.name`, theme);
    }
    const bg = `${state}/background`;
    if (isLink(bg) || exists(bg)) {
      const target = realpath$1(bg);
      if (target) {
        writeFileSync(`${dest}/current/background.path`, `${target}
`);
      }
    }
  }
  return dest;
}
function applyCurrent(mirror, withExec) {
  const theme = (readTextFile(`${mirror}/current/theme.name`) ?? "").replaceAll(/\s+/g, "");
  const background = (readTextFile(`${mirror}/current/background`) ?? "").replaceAll(/\s+/g, "");
  if (!withExec) {
    if (theme !== "" || background !== "") {
      log.info("已跳过主题切换;可执行内容恢复需要可信签名");
    }
    return true;
  }
  const state = `${HOME$1}/.local/state/omarchy/current`;
  let target = "";
  if (background.startsWith("rel:")) {
    target = `${HOME$1}/.config/omarchy/backgrounds/${background.slice(4)}`;
  } else if (background.startsWith("abs:")) {
    target = background.slice(4);
  }
  if (process.env["OMARSYNC_SKIP_LIVE"] === "1") {
    mkdirSync(state, { recursive: true });
    if (theme !== "") {
      writeFileSync(`${state}/theme.name`, `${theme}
`);
    }
    if (target !== "" && exists(target)) {
      rmrf(`${state}/background`);
      symlinkSync(target, `${state}/background`);
    }
    return true;
  }
  let failed = false;
  if (theme !== "") {
    log.info(`设置主题 ${theme}`);
    if (!omarchy(["theme", "set", theme])) {
      log.warn(`设置主题 ${theme} 失败`);
      failed = true;
    }
  }
  if (target !== "") {
    if (exists(target)) {
      log.info(`设置壁纸 ${target}`);
      if (!omarchy(["theme", "bg", "set", target])) {
        log.warn("设置壁纸失败");
        failed = true;
      }
    } else {
      log.warn(`壁纸文件不存在: ${target}`);
      failed = true;
    }
  }
  return !failed;
}
function hyprInstanceSignature() {
  const runtime = process.env["XDG_RUNTIME_DIR"] ?? "";
  if (!/^\/run\/user\/\d+/.test(runtime) || !isDir(`${runtime}/hypr`)) {
    return void 0;
  }
  const found = [];
  for (const name of readdirSync(`${runtime}/hypr`)) {
    if (/^[0-9a-f]+_[0-9]+_[0-9]+$/.test(name) && isDir(`${runtime}/hypr/${name}`) && isFile(`${runtime}/hypr/${name}/hyprland.lock`)) {
      found.push(name);
    }
  }
  return found.length === 1 ? found[0] : void 0;
}
function reloadDesktop() {
  if (process.env["OMARSYNC_SKIP_LIVE"] === "1") {
    return;
  }
  if (resolveTool("omarchy-shell")) {
    if (!omarchyShell(["shell", "reloadConfig"])) {
      log.warn("shell reload 失败");
    }
  }
  const hyprctl = resolveTool("hyprctl");
  if (!hyprctl) {
    return;
  }
  const sig = hyprInstanceSignature();
  if (!sig) {
    log.warn("跳过 hyprctl reload;这个用户没有唯一的 Hyprland 会话");
    return;
  }
  const result = capture(hyprctl, ["reload"], [
    `XDG_RUNTIME_DIR=${process.env["XDG_RUNTIME_DIR"] ?? ""}`,
    `HYPRLAND_INSTANCE_SIGNATURE=${sig}`
  ]);
  if (result.code !== 0) {
    log.warn("hyprctl reload 失败");
  }
}
function assertPinned(mirror, sha) {
  if (!isFullSha(sha)) {
    die("拒绝激活未钉住的版本");
  }
  const head = gitOut(["-C", mirror, "rev-parse", "--verify", "HEAD"]);
  if (head !== sha) {
    die(`镜像 HEAD ${head ?? "?"} 不是审阅过的 commit ${sha}`);
  }
  if (gitCapture(["-C", mirror, "symbolic-ref", "-q", "HEAD"]).ok) {
    die("镜像挂在分支上,拒绝应用");
  }
}
const HOOKS_REL = ".config/omarchy/hooks";
function stashOmarchyHooks() {
  const src = `${HOME$1}/${HOOKS_REL}`;
  const existed = exists(src) || isLink(src);
  const tmp = mktempDir();
  if (existed && !rsync(["-a", src, `${tmp}/`])) {
    die("无法在不可信的 apply 之前保留 ~/.config/omarchy/hooks");
  }
  return { tmp, existed };
}
function restoreOmarchyHooks(stash) {
  const dst = `${HOME$1}/${HOOKS_REL}`;
  rmrf(dst);
  if (stash.existed && stash.tmp !== "") {
    const saved = `${stash.tmp}/hooks`;
    if (exists(saved) || isLink(saved)) {
      mkdirSync(`${HOME$1}/.config/omarchy`, { recursive: true });
      rsync(["-a", saved, `${HOME$1}/.config/omarchy/`]);
    }
  }
  if (stash.tmp !== "") {
    rmrf(stash.tmp);
  }
  log.info("已跳过 Omarchy hooks,保留本机原样");
}
function signedMiseHead(mirror) {
  const raw = readTextFile(`${mirror}/omarsync.json`);
  if (!raw) {
    return void 0;
  }
  try {
    const data = JSON.parse(raw);
    const head = typeof data.miseHead === "string" ? data.miseHead : void 0;
    return isFullSha(head) ? head : void 0;
  } catch {
    return void 0;
  }
}
function syncDotfiles(mirror, withExec = true) {
  const snapshot = signedMiseHead(mirror);
  if (!fetchDotfilesForApply(snapshot)) {
    if (!snapshot) {
      log.warn("签名提交没有 miseHead;拒绝应用可变的 dotfiles 分支");
    }
    return false;
  }
  return restoreSignedSnapshot(snapshot, withExec);
}
function applyMirror(mirror, withPackages, sha, withExec) {
  assertPinned(mirror, sha);
  log.info(`激活 commit ${sha}`);
  const backup = backupTree();
  log.info(`已备份现有文件到 ${backup}`);
  const warnings = [];
  const hooksStash = withExec ? void 0 : stashOmarchyHooks();
  const filesOk = syncDotfiles(mirror, withExec);
  if (!filesOk) {
    warnings.push("配置文件未能恢复到签名记录的 miseHead");
  }
  if (hooksStash) {
    restoreOmarchyHooks(hooksStash);
  }
  if (filesOk) {
    if (!applyCurrent(mirror, withExec)) {
      warnings.push("主题或壁纸应用出现警告");
    }
  } else {
    log.info("已跳过主题切换;文件没有对上签名的 miseHead");
  }
  if (withExec) {
    reloadDesktop();
  } else {
    log.info("已跳过桌面重载;可执行内容恢复需要可信签名");
    warnings.push("未恢复可执行桌面配置和编辑器/shell 启动代码,也未重载桌面");
  }
  if (withPackages) {
    if (!installMissingPackages(mirror)) {
      warnings.push("部分软件包安装失败");
    }
  } else {
    log.info("跳过官方包安装");
  }
  if (!installMissingPlugins(mirror, withExec)) {
    warnings.push("部分插件安装失败");
  }
  if (withExec) {
    if (!refreshUserServices()) {
      warnings.push("部分用户服务重启失败");
    }
  } else {
    log.info("已跳过用户服务启动");
  }
  if (!runHooks(mirror, withExec)) {
    warnings.push("部分 post-apply hook 执行失败");
  }
  assertPinned(mirror, sha);
  pruneBackups();
  return { filesOk, allOk: filesOk && warnings.length === 0, warnings };
}
function showChanges(mirror, sha) {
  const applied = (readTextFile(appliedStampFile()) ?? "").trim();
  if (!isFullSha(applied)) {
    log.info("没有应用过的 commit;这份快照将整体应用");
    return "";
  }
  if (applied === sha) {
    log.info("这台机器已经应用过这个 commit");
    return "";
  }
  if (!gitCapture(["-C", mirror, "cat-file", "-e", `${applied}^{commit}`]).ok) {
    log.info(`上次应用的 commit ${applied} 不在镜像里;无法 diff`);
    return "";
  }
  log.info(`自上次应用的 commit ${applied.slice(0, 12)} 以来的更改:`);
  const logOut = gitOut(["-C", mirror, "log", "--oneline", "--no-decorate", `${applied}..${sha}`]);
  if (logOut && /\S/.test(logOut)) {
    for (const line of logOut.split("\n")) {
      log.info(`  commit ${line}`);
    }
  }
  const stat = gitOut(["-C", mirror, "diff", "--stat", applied, sha]);
  if (stat && /\S/.test(stat)) {
    for (const line of stat.split("\n")) {
      log.info(`  ${line}`);
    }
  } else {
    log.info("  (元数据无变化)");
  }
  let review = "";
  for (const file of ["plugins.json", "packages/pacman.txt", "packages/flatpak.txt", "current/theme.name", "current/background"]) {
    const d = gitOut(["-C", mirror, "diff", "--color=never", applied, sha, "--", file]);
    if (d && /\S/.test(d)) {
      process.stdout.write(`${d}
`);
      review += `${d}
`;
    }
  }
  return review;
}
function previewApply(mirror, sha, withExec, metaReview = "") {
  log.info(`commit ${sha}`);
  log.info("文件(mise dot 跟踪):");
  for (const entry of readScope(paths.scopeFile)) {
    log.info(`  ${entry.rel}`);
  }
  const snapshot = signedMiseHead(mirror);
  let fileReview = "";
  if (snapshot) {
    const { summary, patch } = previewDotfilesDiff(snapshot);
    log.info(`文件将恢复到签名的 miseHead ${snapshot}`);
    if (/\S/.test(summary)) {
      for (const line of summary.split("\n")) {
        log.info(`  ${line}`);
      }
    } else {
      log.info("  (未能生成预览摘要,写入前会按签名树校验)");
    }
    if (/\S/.test(patch)) {
      fileReview = patch;
    }
  } else {
    log.info("没有签名的 miseHead;不会应用 dotfiles 分支");
  }
  let combined = "";
  if (/\S/.test(metaReview)) {
    combined += `===== 元数据 diff =====
${metaReview}
`;
  }
  if (/\S/.test(fileReview)) {
    combined += `===== 文件 diff(dotfiles) =====
${fileReview}
`;
  }
  if (combined !== "") {
    mkdirSync(paths.stateDir, { recursive: true });
    const reviewFile = `${paths.stateDir}/pending-apply.diff`;
    writeFileSync(reviewFile, combined);
    log.info(`完整 diff 已写入 ${reviewFile}`);
    openInEditor([reviewFile]);
  }
  const pac = readTextFile(`${mirror}/packages/pacman.txt`);
  if (pac) {
    const n = pac.split("\n").filter((line) => line.trim() !== "").length;
    log.info(`官方包清单: ${n} 个`);
  }
  const fp = readTextFile(`${mirror}/packages/flatpak.txt`);
  if (fp) {
    log.info("flatpak:");
    for (const line of fp.split("\n")) {
      const app = /^([^\t]+)/.exec(line)?.[1];
      if (app && app !== "") {
        log.info(`  ${app}`);
      }
    }
  }
  const pj = readTextFile(`${mirror}/plugins.json`);
  if (pj) {
    try {
      const data = JSON.parse(pj);
      if (Array.isArray(data)) {
        log.info("插件:");
        for (const row of data) {
          const note = row["local"] === true ? "(本地快照)" : typeof row["commit"] === "string" ? row["commit"] : "";
          log.info(`  ${String(row["id"])} ${note}`);
        }
      }
    } catch {
    }
  }
  for (const name of listHooks(mirror)) {
    log.info(`hook ${name}`);
  }
  if (!withExec) {
    log.info("只恢复已知惰性数据,不重载桌面");
    log.info("插件、hooks、主题切换、可执行桌面配置和编辑器/shell 启动代码会被跳过");
  }
}

const HOME = homedir();
function readCurrentState() {
  const state = `${HOME}/.local/state/omarchy/current`;
  const themeName = readTextFile(`${state}/theme.name`) ?? "";
  let record = "";
  const bg = `${state}/background`;
  const target = isLink(bg) || exists(bg) ? realpath$1(bg) : void 0;
  const base = `${HOME}/.config/omarchy/backgrounds`;
  if (target?.startsWith(`${base}/`)) {
    record = `rel:${target.slice(base.length + 1)}`;
  } else if (target) {
    record = `abs:${target}`;
  }
  return { themeName, background: `${record}
` };
}
function exportCurrent(dest) {
  const { themeName, background } = readCurrentState();
  mkdirSync(`${dest}/current`, { recursive: true });
  writeFileSync(`${dest}/current/theme.name`, themeName);
  writeFileSync(`${dest}/current/background`, background);
}
function writeMeta(dest, miseHead) {
  let version = "unknown";
  const vf = `${process.env["OMARCHY_PATH"] ?? "/usr/share/omarchy"}/version`;
  const v = readTextFile(vf);
  if (v) {
    version = v.replaceAll(/\s+/g, "");
  }
  const data = {
    schemaVersion: 2,
    host: hostnameSafe(),
    omarchyVersion: version,
    pushedAt: iso8601(),
    miseHead: miseHead ?? null
  };
  writeFileSync(`${dest}/omarsync.json`, `${JSON.stringify(data)}
`);
}
function collectInto(dest, miseHead) {
  discardRemoteScope(dest);
  exportCurrent(dest);
  exportPackages(dest);
  exportPlugins(dest);
  exportHooks(dest);
  writeMeta(dest, miseHead);
}
function hooksDiffer(mirror) {
  const srcDir = hooksSourceDir();
  const localNames = isDir(srcDir) ? readdirSync(srcDir, { withFileTypes: true }).filter((e) => e.isFile() && /^[A-Za-z0-9._-]+$/.test(e.name)).map((e) => e.name).sort() : [];
  const mirrorNames = listHooks(mirror);
  if (localNames.length !== mirrorNames.length) {
    return true;
  }
  for (let i = 0; i < localNames.length; i++) {
    const name = localNames[i];
    if (name !== mirrorNames[i]) {
      return true;
    }
    if ((readTextFile(`${srcDir}/${name}`) ?? "") !== (readTextFile(`${mirror}/hooks/post-apply.d/${name}`) ?? "")) {
      return true;
    }
  }
  return false;
}
async function mirrorDirtyDetailAsync(mirror) {
  const reasons = [];
  const current = readCurrentState();
  const [packages, pluginsSnap, gitStatus] = await Promise.all([
    collectPackagesAsync(),
    collectPluginsSnapshotAsync(),
    gitOutAsync(["-C", mirror, "status", "--porcelain"])
  ]);
  if ((readTextFile(`${mirror}/current/theme.name`) ?? "") !== current.themeName || (readTextFile(`${mirror}/current/background`) ?? "") !== current.background) {
    reasons.push("theme");
  }
  if ((readTextFile(`${mirror}/packages/pacman.txt`) ?? "") !== packages.pacmanTxt || (readTextFile(`${mirror}/packages/aur.txt`) ?? "") !== packages.aurTxt || (readTextFile(`${mirror}/packages/flatpak.txt`) ?? "") !== packages.flatpakTxt) {
    reasons.push("packages");
  }
  if (pluginsSnap.known) {
    let pluginsChanged = (readTextFile(`${mirror}/plugins.json`) ?? "") !== pluginsSnap.pluginsJson;
    if (!pluginsChanged) {
      const mirrorLocalDir = `${mirror}/plugins-local`;
      const mirrorLocalIds = isDir(mirrorLocalDir) ? readdirSync(mirrorLocalDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort() : [];
      const localIds = [...pluginsSnap.localHashes.keys()].sort();
      if (mirrorLocalIds.length !== localIds.length) {
        pluginsChanged = true;
      } else {
        for (let i = 0; i < localIds.length; i++) {
          const id = localIds[i];
          if (id !== mirrorLocalIds[i] || directoryContentHash(`${mirrorLocalDir}/${id}`) !== pluginsSnap.localHashes.get(id)) {
            pluginsChanged = true;
            break;
          }
        }
      }
    }
    if (pluginsChanged) {
      reasons.push("plugins");
    }
  }
  if (hooksDiffer(mirror)) {
    reasons.push("hooks");
  }
  if (gitStatus && /\S/.test(gitStatus)) {
    reasons.push("mirror");
  }
  return { dirty: reasons.length > 0, reasons };
}

async function readCountsAsync(mirror, branch, localOnly) {
  if (!localOnly) {
    const fetched = await gitCaptureAsync(
      ["-C", mirror, "fetch", "--no-tags", "--quiet", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`],
      3e4
    );
    if (!fetched.ok) {
      const ls = await gitCaptureAsync(["-C", mirror, "ls-remote", "--exit-code", "--heads", "origin", branch], 15e3);
      if (ls.code === 2) {
        return { behind: 0, ahead: 0, remoteSha: "" };
      }
      return void 0;
    }
  }
  let sha = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}^{commit}`]);
  if (!isFullSha(sha)) {
    sha = void 0;
  }
  const head = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  if (!head) {
    const remoteCount = sha ? Number(await gitOutAsync(["-C", mirror, "rev-list", "--count", sha]) ?? 0) : 0;
    return { behind: remoteCount, ahead: 0, remoteSha: sha ?? "" };
  }
  if (!sha) {
    return { behind: 0, ahead: 0, remoteSha: "" };
  }
  const lr = await gitOutAsync(["-C", mirror, "rev-list", "--left-right", "--count", `${head}...${sha}`]);
  if (!lr) {
    return { behind: 0, ahead: 0, remoteSha: sha };
  }
  const [aheadRaw, behindRaw] = lr.trim().split(/\s+/);
  return {
    ahead: Number(aheadRaw ?? 0) || 0,
    behind: Number(behindRaw ?? 0) || 0,
    remoteSha: sha
  };
}
function isRunning(assumeLockHeld) {
  if (assumeLockHeld) {
    return false;
  }
  const flock = resolveTool("flock");
  if (!flock) {
    return false;
  }
  mkdirSync(dirname(paths.lockFile), { recursive: true });
  return !run(flock, ["-n", paths.lockFile, "-c", "true"]);
}
async function collectStatusAsync(options = {}) {
  const localOnly = options.localOnly === true;
  const assumeLockHeld = options.assumeLockHeld === true;
  const mirror = paths.mirrorDir;
  const mirrorReady = isDir(`${mirror}/.git`);
  const branch = configGet("BRANCH", readTextFile) ?? "main";
  const miseAvail = available();
  const st = {
    schemaVersion: 2,
    ghInstalled: false,
    loggedIn: false,
    user: "",
    repo: configGet("REPO", readTextFile) ?? "",
    dotRepo: dotRepoName(),
    dotBranch: dotBranch(),
    branch,
    initialized: mirrorReady,
    dirty: false,
    behind: null,
    ahead: null,
    remoteCommit: "",
    pinnedCommit: "",
    remoteSigned: false,
    remoteSignature: "none",
    signerFingerprint: "",
    hasTrustedKeys: false,
    firstApply: false,
    lastPush: { host: "", time: "", omarchyVersion: "" },
    running: isRunning(assumeLockHeld),
    error: "",
    miseConnected: false,
    changedFiles: [],
    conflicts: [],
    unpublishedDotfiles: 0,
    incomingDotfiles: 0,
    dirtyReasons: []
  };
  const [authInfo, miseSt] = await Promise.all([
    ghAuthInfoAsync(),
    miseAvail ? statusAsync() : Promise.resolve(void 0)
  ]);
  st.ghInstalled = authInfo.installed;
  st.loggedIn = authInfo.loggedIn;
  st.user = authInfo.user;
  if (miseAvail) {
    st.miseConnected = originConnected(miseSt);
    st.conflicts = conflictPaths(miseSt);
    st.incomingDotfiles = pendingIncomingPaths(miseSt).length;
  }
  if (!mirrorReady) {
    return st;
  }
  const metaRaw = readTextFile(join(mirror, "omarsync.json"));
  if (metaRaw) {
    try {
      const data = JSON.parse(metaRaw);
      st.lastPush.host = displayToken(data.host);
      st.lastPush.time = displayTime(data.pushedAt);
      st.lastPush.omarchyVersion = displayToken(data.omarchyVersion);
    } catch {
    }
  }
  if (st.running) {
    return st;
  }
  const [metaDirtyRes, counts, symRef] = await Promise.all([
    mirrorDirtyDetailAsync(mirror),
    readCountsAsync(mirror, st.branch, localOnly),
    gitCaptureAsync(["-C", mirror, "symbolic-ref", "-q", "HEAD"])
  ]);
  const unsaved = miseAvail ? unsavedFiles(miseSt) : [];
  const unpublished = miseAvail ? unpublishedLocalState() : { count: 0, files: [] };
  st.unpublishedDotfiles = unpublished.count;
  const reasons = [...metaDirtyRes.reasons];
  const changedSet = /* @__PURE__ */ new Set([...unsaved, ...unpublished.files]);
  if (changedSet.size > 0 || unpublished.count > 0) {
    if (!reasons.includes("files")) {
      reasons.unshift("files");
    }
  }
  st.changedFiles = [...changedSet].slice(0, 30);
  st.dirtyReasons = reasons;
  st.dirty = metaDirtyRes.dirty || st.changedFiles.length > 0 || unpublished.count > 0;
  if (counts) {
    st.behind = counts.behind;
    st.ahead = counts.ahead;
    if (isFullSha(counts.remoteSha)) {
      st.remoteCommit = counts.remoteSha;
      st.hasTrustedKeys = trustedKeysPresent();
      const { state, fingerprint } = commitSignatureState(mirror, counts.remoteSha);
      st.remoteSignature = state;
      st.signerFingerprint = fingerprint;
      st.remoteSigned = state === "trusted";
      st.firstApply = firstApplyAvailable();
    }
  } else if (!localOnly) {
    st.error = "could not fetch origin";
  }
  if (!symRef.ok) {
    const head = await gitOutAsync(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
    if (isFullSha(head)) {
      st.pinnedCommit = head;
    }
  }
  if (st.conflicts.length > 0 && st.error === "") {
    st.error = `${st.conflicts.length} dotfile conflict(s)`;
  }
  return st;
}
function writeJson(st) {
  const text = JSON.stringify(st);
  mkdirSync(paths.stateDir, { recursive: true });
  const tmp = `${paths.statusJson}.tmp.${process.pid}`;
  writeFileSync(tmp, `${text}
`);
  renameSync(tmp, paths.statusJson);
  return text;
}
async function executeStatus(options = {}) {
  const st = await collectStatusAsync(options);
  const text = writeJson(st);
  if (options.json) {
    process.stdout.write(`${text}
`);
    return st;
  }
  const githubState = st.loggedIn ? J(st.user || "signed in") : st.ghInstalled ? bt("未登录") : X("未安装 gh");
  const syncText = st.conflicts.length > 0 ? X(`${st.conflicts.length} 个冲突待解决`) : st.dirty && (st.behind ?? 0) > 0 ? bt("本地有改动且远程有新提交") : st.dirty ? bt(`有本地改动 (${st.dirtyReasons.join(", ") || "files"})`) : (st.behind ?? 0) > 0 ? q(`落后远程 ${st.behind} 个提交`) : (st.ahead ?? 0) > 0 ? bt(`领先远程 ${st.ahead} 个提交`) : J("已同步");
  process.stdout.write(`${j("Omarsync 状态")}
`);
  process.stdout.write(`  GitHub    : ${githubState}
`);
  process.stdout.write(`  仓库      : ${st.repo === "" ? F("<未设置>") : st.repo} (${st.branch} / ${st.dotBranch})
`);
  process.stdout.write(`  镜像      : ${st.initialized ? J("就绪") : bt("未初始化")}
`);
  process.stdout.write(`  mise dot  : ${st.miseConnected ? J("已连接") : bt("未连接")}
`);
  process.stdout.write(`  同步状态  : ${syncText}
`);
  if (st.changedFiles.length > 0) {
    process.stdout.write(`  改动文件  : ${st.changedFiles.slice(0, 8).join(", ")}${st.changedFiles.length > 8 ? ` (+${st.changedFiles.length - 8})` : ""}
`);
  }
  if (st.remoteCommit !== "") {
    const sigColor = st.remoteSigned ? J(st.remoteSignature) : st.remoteSignature === "untrusted" ? bt("untrusted") : X("none");
    process.stdout.write(`  远程提交  : ${st.remoteCommit.slice(0, 12)} (${sigColor}${st.signerFingerprint ? ` ${st.signerFingerprint}` : ""})
`);
  }
  if (st.lastPush.time !== "") {
    process.stdout.write(`  上次推送  : ${st.lastPush.time} (${st.lastPush.host})
`);
  }
  if (st.error !== "") {
    process.stdout.write(`  ${X("错误")}      : ${st.error}
`);
  }
  return st;
}

function requireMirror$2() {
  if (!isDir(`${paths.mirrorDir}/.git`)) {
    die("未初始化。运行: omarsync init");
  }
  return paths.mirrorDir;
}
async function executeApply(options) {
  const mirror = requireMirror$2();
  const branch = configGet("BRANCH", readTextFile) ?? "main";
  let expected = options.commit ?? "";
  if (expected === "") {
    if (!stdinIsTty()) {
      die("apply 需要 --commit <40位sha>(你审阅过的那个 commit)");
    }
    expected = resolveRemoteSha(mirror, branch);
    log.info(`未指定 --commit,已解析 origin/${branch} 最新提交 ${expected}`);
  } else if (!isFullSha(expected)) {
    die("apply 需要 --commit <40位sha>(你审阅过的那个 commit)");
  }
  const sha = resolveRemoteSha(mirror, branch);
  if (sha !== expected) {
    die(`origin/${branch} 现在是 ${sha},不是你审阅的 ${expected}`);
  }
  let force = options.force === true;
  if (force) {
    log.warn(`强制应用 ${sha};跳过了签名检查`);
  } else {
    const first = firstApplyAvailable();
    if (!commitIsTrusted(mirror, sha)) {
      if (first) {
        acceptFirstApply(mirror, sha);
      } else {
        const resolved = await resolveUntrustedCommitInteractive(mirror, sha, options.trustSigner === true);
        if (resolved === "force") {
          force = true;
        }
      }
    }
    if (!commitIsTrusted(mirror, sha) && !first && !force) {
      requireTrustedCommit(mirror, sha);
    }
  }
  checkoutPinnedCommit(mirror, sha);
  let withExec = false;
  if (force || options.noExec === true) {
    log.info("只恢复惰性数据,不写编辑器/shell 启动代码,不重载桌面;插件与 hooks 将被跳过");
  } else if (commitIsTrusted(mirror, sha)) {
    withExec = true;
    log.ok(`已审阅签名 commit ${sha}`);
  } else {
    log.info(`已审阅首个 commit ${sha};签名之前只恢复惰性数据,不写启动代码,不重载桌面`);
  }
  if (available() && !fetchDotfilesForApply(void 0)) {
    die("mise 抓不到 dotfiles 分支,未应用任何内容");
  }
  const metaReview = showChanges(mirror, sha);
  previewApply(mirror, sha, withExec, metaReview);
  if (!await confirm("应用这份快照?")) {
    die("快照未应用");
  }
  const result = applyMirror(mirror, options.noPackages !== true, sha, withExec);
  if (result.filesOk) {
    markApplied(sha);
  }
  await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });
  if (result.allOk) {
    log.ok(`已应用 ${sha}`);
    return;
  }
  if (result.filesOk) {
    log.warn(`配置已按 ${sha} 恢复,但有 ${result.warnings.length} 项附加步骤告警:`);
    for (const w of result.warnings) {
      log.warn(`  - ${w}`);
    }
  } else {
    log.warn(`应用 ${sha} 失败(文件未恢复);备份已保留`);
    process.exitCode = 1;
  }
}

async function executeConflicts() {
  if (!available()) {
    die("mise 未安装。运行: omarchy pkg add mise");
  }
  const st = status();
  const list = conflictPaths(st);
  const { out } = conflicts();
  if (list.length === 0 && !/\S/.test(out)) {
    log.ok("没有同步冲突");
    return;
  }
  log.warn(`发现 ${list.length > 0 ? list.length : "若干"} 个同步冲突:`);
  if (/\S/.test(out)) {
    for (const line of out.split("\n")) {
      if (line.trim() !== "") {
        log.info(`  ${line}`);
      }
    }
  } else {
    for (const p of list) {
      log.info(`  ${p}`);
    }
  }
  if (!stdinIsTty()) {
    log.info("解决方式: 审阅后运行 `mise dot pull --take-remote-all` 或 `mise dot pull --keep-local-all`");
    return;
  }
  const choice = await choose(
    "选择解决方式 [e=编辑器打开 / r=全部采用远程 / l=全部保留本机 / q=暂不处理]",
    ["e", "r", "l", "q"],
    "q"
  );
  if (choice === "r") {
    const res = pull({ takeRemoteAll: true });
    if (!res.ok) {
      die(`采用远程版本失败: ${res.out}`);
    }
    log.ok("已全部采用远程版本");
    await executeStatus({ json: false, localOnly: true });
    return;
  }
  if (choice === "l") {
    const res = pull({ keepLocalAll: true });
    if (!res.ok) {
      die(`保留本机版本失败: ${res.out}`);
    }
    log.ok("已全部保留本机版本");
    await executeStatus({ json: false, localOnly: true });
    return;
  }
  if (choice === "e") {
    const editor = process.env["OMARSYNC_EDITOR"] ?? process.env["VISUAL"] ?? process.env["EDITOR"] ?? "omarchy-launch-editor";
    const home = process.env["HOME"] ?? "";
    const files = list.length > 0 ? list.map((p) => `${home}/${p}`) : out.split("\n").map((line) => line.trim()).filter((line) => line.startsWith("~/") || line.startsWith(`${home}/`)).map((f) => f.startsWith("~/") ? `${home}/${f.slice(2)}` : f);
    if (files.length === 0) {
      log.info("未解析到可编辑路径,请运行 `mise dot conflicts` 查看详情");
      return;
    }
    const quoted = files.map((f) => `'${f.replaceAll("'", "'\\''")}'`).join(" ");
    spawnSync(`${editor} ${quoted}`, { shell: true, stdio: "inherit" });
    log.info("编辑完成后运行 `mise dot save` 并重新 `omarsync push` 或 `omarsync apply`");
  }
}

function executeDoctor() {
  let issues = 0;
  log.section("基础工具链");
  for (const tool of ["git", "rsync", "node", "mise", "ssh-keygen"]) {
    if (resolveTool(tool)) {
      log.ok(`tool ${tool}`);
    } else {
      log.warn(`missing ${tool}${tool === "mise" ? " → 运行: omarchy pkg add mise" : ""}`);
      issues++;
    }
  }
  if (ghInstalled()) {
    if (ghLoggedIn()) {
      log.ok(`gh (${githubUser() ?? "?"})`);
    } else {
      log.warn("gh 已安装但未登录 → 运行: omarsync login");
      issues++;
    }
  } else {
    log.warn("missing gh → 运行: omarchy pkg add github-cli");
    issues++;
  }
  log.section("签名与信任链");
  const configuredKey = configGet("SIGNING_KEY", readTextFile);
  const home = process.env["HOME"] ?? "";
  const candidateKey = configuredKey ?? (privateKeyPub(`${home}/.ssh/id_ed25519`) ? `${home}/.ssh/id_ed25519` : dedicatedSigningKey());
  if (privateKeyPub(candidateKey)) {
    log.ok(`签名私钥可用 (${candidateKey})`);
  } else {
    log.warn("本机尚未准备免密签名私钥(首次 push 时会自动生成 ~/.config/omarsync/signing_key)");
  }
  const keys = trustedKeyCount();
  if (keys > 0) {
    log.ok(`trusted-keys 已登记 ${keys} 把公钥 (${paths.trustedKeysFile})`);
  } else {
    log.warn("trusted-keys 为空(新机首次 apply 时会自动提示信任签名者)");
  }
  log.section("仓库与 mise dot");
  if (isFile(paths.scopeFile)) {
    log.ok(`scope 文件存在 (${paths.scopeFile})`);
  } else {
    log.warn("scope 文件缺失 → 运行: omarsync scope-path");
    issues++;
  }
  if (available()) {
    const st = status();
    if (st) {
      log.ok("mise dot 工作正常");
    } else {
      log.warn("mise dot 不工作 → 检查 `mise dot status`");
      issues++;
    }
    if (originConnected(st)) {
      const url = originUrl(st);
      const branch = originBranch(st) || dotBranch();
      log.ok(`mise dot origin 已连接 (${url} @ ${branch})`);
      const remoteOk = gitCapture(["ls-remote", "--exit-code", "--heads", dotOriginUrl() || url, branch]).ok;
      if (remoteOk) {
        log.ok(`远端 ${branch} 分支存在`);
      } else {
        log.warn(`远端尚未创建 ${branch} 分支 → 首次 omarsync push 会自动创建`);
      }
    } else {
      log.warn("mise dot origin 未连接 → 运行: omarsync init");
      issues++;
    }
    const conflicts = conflictPaths(st);
    if (conflicts.length > 0) {
      log.warn(`检测到 ${conflicts.length} 个未解决冲突: ${conflicts.join(", ")} → 运行: omarsync conflicts`);
      issues++;
    } else {
      log.ok("无 mise 同步冲突");
    }
  }
  if (isDir(`${paths.mirrorDir}/.git`)) {
    const repo = configGet("REPO", readTextFile) ?? "";
    const branch = configGet("BRANCH", readTextFile) ?? "main";
    log.ok(`镜像就绪 ${paths.mirrorDir} (${repo} ${branch})`);
  } else {
    log.warn("镜像未初始化 → 运行: omarsync init");
    issues++;
  }
  return issues > 0 ? 1 : 0;
}

function validRepoName(name) {
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(name);
}
function ensureDotfilesRepo() {
  if (!available()) {
    log.warn("mise 未安装;跳过 dotfiles 分支。运行: omarchy pkg add mise");
    return;
  }
  const url = dotOriginUrl();
  const branch = dotBranch();
  if (url === "") {
    log.warn("元数据仓库未配置;跳过 dotfiles 分支");
    return;
  }
  if (originMatches(url, branch)) {
    return;
  }
  const connected = ensureDotfilesConnected();
  if (!connected.ok) {
    log.warn(`无法连接 mise dot origin ${url}`);
    if (connected.out.trim() !== "") {
      log.warn(connected.out);
    }
    return;
  }
  log.ok(`已连接 mise dot origin ${url} 分支 ${branch}`);
  const st = status();
  if (incomingPending(st)) {
    log.info("检测到远端 dotfiles 已有历史;运行 `omarsync apply` 审阅后再恢复文件");
  } else if ((st?.history?.tracked_entries ?? 0) === 0) {
    reconcile(readScope(paths.scopeFile));
  }
}
async function executeInit(repoArg) {
  let repo = repoArg ?? "";
  const user = githubUser();
  if (!process.env["OMARSYNC_ORIGIN"]) {
    if (!ghInstalled()) {
      die("GitHub CLI 未安装。运行: omarchy pkg add github-cli");
    }
    if (!ghLoggedIn()) {
      die("未登录 GitHub。运行: omarsync login");
    }
    if (!user) {
      die("读取不到 GitHub 用户");
    }
    if (repo === "") {
      repo = `${user}/omarchy-config`;
    }
    if (!validRepoName(repo)) {
      die(`仓库名必须形如 owner/name: ${repo}`);
    }
    if (!ghCapture(["repo", "view", repo]).ok) {
      const [owner, name] = repo.split("/");
      if (owner !== user) {
        die(`仓库 ${repo} 不存在,也不属于 ${user}`);
      }
      log.info(`创建私有仓库 ${repo}`);
      gh(["repo", "create", name, "--private", "--description", "Omarchy configuration synced by omarsync"]);
    }
  } else {
    if (repo === "") {
      repo = "local/omarchy-config";
    }
    if (!validRepoName(repo)) {
      die(`仓库名必须形如 owner/name: ${repo}`);
    }
  }
  const branch = "main";
  const url = process.env["OMARSYNC_ORIGIN"] || `https://github.com/${repo}.git`;
  const mirror = paths.mirrorDir;
  mkdirSync(paths.stateDir, { recursive: true });
  if (isDir(`${mirror}/.git`)) {
    if (gitOut(["-C", mirror, "remote", "get-url", "origin"])) {
      git(["-C", mirror, "remote", "set-url", "origin", url]);
    } else {
      git(["-C", mirror, "remote", "add", "origin", url]);
    }
  } else {
    mkdirSync(mirror, { recursive: true });
    git(["-C", mirror, "init", "-b", branch]);
    git(["-C", mirror, "remote", "add", "origin", url]);
    if (git(["-C", mirror, "fetch", "--quiet", "--no-tags", "origin", branch]) && gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}^{commit}`])) {
      const sha = gitOut(["-C", mirror, "rev-parse", "--verify", `refs/remotes/origin/${branch}^{commit}`]);
      checkoutPinnedCommit(mirror, sha);
      log.info(`已钉住 ${sha}`);
    } else {
      log.info(`远程分支 ${branch} 是空的`);
    }
  }
  ensureLocalScope(new URL("../..", import.meta.url).pathname);
  ensureIdentity(mirror);
  configSet("REPO", repo);
  configSet("BRANCH", branch);
  log.ok(`已初始化 ${repo} 于 ${mirror}`);
  ensureDotfilesRepo();
  await executeStatus({ json: false, localOnly: true });
}

function executeLogin() {
  if (!ghInstalled()) {
    die("GitHub CLI 未安装。运行: omarchy pkg add github-cli");
  }
  if (ghLoggedIn()) {
    log.info(`已登录 ${githubUser() ?? "?"}`);
    gh(["auth", "setup-git"]);
    return;
  }
  if (!stdinIsTty()) {
    die("GitHub 登录需要终端。运行: omarsync login");
  }
  gh(["auth", "login", "-h", "github.com", "-p", "https", "-w"]);
  gh(["auth", "setup-git"]);
  log.info(`已登录 ${githubUser() ?? "?"}`);
}

function treePaths(mirror, rev) {
  const listed = gitCapture(["-C", mirror, "ls-tree", "-r", "--name-only", rev]);
  if (!listed.ok) {
    return void 0;
  }
  return listed.out.split("\n").filter((line) => line !== "");
}
function withoutHome(pathsInTree) {
  return pathsInTree.filter((name) => name !== "home" && !name.startsWith("home/")).sort();
}
function samePaths(left, right) {
  return left.length === right.length && left.every((name, index) => name === right[index]);
}
function worktreeClean(mirror) {
  const status = gitCapture(["-C", mirror, "status", "--porcelain", "--untracked-files=all"]);
  return status.ok && status.out.trim() === "";
}
function onlyHomeRemoved(mirror, before, after) {
  const diff = gitCapture(["-C", mirror, "diff", "--name-only", "--no-renames", before, after]);
  if (!diff.ok) {
    return false;
  }
  const names = diff.out.split("\n").filter((line) => line !== "");
  return names.length > 0 && names.every((name) => name === "home" || name.startsWith("home/"));
}
async function dropLegacyHome(mirror, branch) {
  if (!isDir(`${mirror}/home`)) {
    return;
  }
  const head = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  if (!isFullSha(head)) {
    die("镜像没有完整提交,拒绝签名也未推送");
  }
  requireTrustedRemoteTip(mirror, head);
  if (!worktreeClean(mirror)) {
    die("镜像有未提交的改动,拒绝在迁移时签名");
  }
  const before = treePaths(mirror, head);
  if (!before) {
    die("读不到当前树,未签名也未推送");
  }
  const kept = withoutHome(before);
  log.info(`可信提交 ${head}。删除 home/ 之后会留下这些文件:`);
  if (kept.length === 0) {
    log.info("  (没有其他文件)");
  } else {
    for (const name of kept) {
      log.info(`  ${name}`);
    }
  }
  if (!await confirm("签名并发布去掉 home/ 之后的这棵树?")) {
    die("已取消,未签名也未推送");
  }
  const again = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  const againPaths = isFullSha(again) ? treePaths(mirror, again) : void 0;
  if (again !== head || !commitIsTrusted(mirror, head) || !againPaths || !samePaths(withoutHome(againPaths), kept) || !worktreeClean(mirror)) {
    die("审阅期间树变了,未签名也未推送");
  }
  if (!git(["-C", mirror, "rm", "-rq", "home"])) {
    git(["-C", mirror, "reset", "--hard", head]);
    die("移除 home/ 失败,未签名也未推送");
  }
  if (!git(["-C", mirror, "commit", "-S", "-m", "drop file mirror; dotfiles moved to mise history"])) {
    git(["-C", mirror, "reset", "--hard", head]);
    die("迁移提交签名失败,未推送");
  }
  const signed = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  const parent = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD^"]);
  const after = isFullSha(signed) ? treePaths(mirror, signed) : void 0;
  if (parent !== head || !isFullSha(signed) || !commitIsTrusted(mirror, signed) || !after || !samePaths([...after].sort(), kept) || !onlyHomeRemoved(mirror, head, signed)) {
    git(["-C", mirror, "reset", "--hard", head]);
    die("签名没有覆盖已审阅的迁移,未推送");
  }
  if (!git(["-C", mirror, "push", "--quiet", "-u", "origin", `HEAD:${branch}`])) {
    die("git push 失败,迁移提交未发布");
  }
  log.info("已移除旧文件镜像(仍可从 git 历史找回)");
}
async function executeMigrate() {
  if (!isDir(`${paths.mirrorDir}/.git`)) {
    die("未初始化。运行: omarsync init");
  }
  const mirror = paths.mirrorDir;
  const branch = configGet("BRANCH", readTextFile) ?? "main";
  log.info("迁移到 mise dot 布局");
  ensureDotfilesRepo();
  if (available() && originConnected()) {
    reconcile(readScope(paths.scopeFile));
    if (save() === void 0) {
      die("迁移过程中 mise dot save 失败");
    }
    const { ok, out } = sync(false);
    if (!ok) {
      die(`迁移过程中 mise dot sync 失败: ${out}`);
    }
  } else {
    log.warn("mise dot origin 未连接;dotfiles 未迁移");
  }
  await dropLegacyHome(mirror, branch);
  log.info(`迁移完成;旧备份在 ${paths.backupDir},可手动删除`);
}

function requireMirror$1() {
  if (!isDir(`${paths.mirrorDir}/.git`)) {
    die("未初始化。运行: omarsync init");
  }
  return paths.mirrorDir;
}
function executePull() {
  const mirror = requireMirror$1();
  const branch = configGet("BRANCH", readTextFile) ?? "main";
  const sha = resolveRemoteSha(mirror, branch);
  requireTrustedRemoteTip(mirror, sha);
  checkoutPinnedCommit(mirror, sha);
  if (available()) {
    sync(true);
  }
  log.info(`已钉住 ${sha}`);
  log.info("下一步: omarsync apply --commit " + sha + "(会先展示更改再请你确认)");
}

function requireMirror() {
  if (!isDir(`${paths.mirrorDir}/.git`)) {
    die("未初始化。运行: omarsync init");
  }
  return paths.mirrorDir;
}
function remoteHasBranch(mirror, branch) {
  return gitCapture(["-C", mirror, "ls-remote", "--exit-code", "--heads", "origin", branch]).ok;
}
function headTree(mirror) {
  return gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD^{tree}"]);
}
async function reviewMergedTree(mirror, reviewedCommit, reviewedTree, skipConfirm) {
  const finalTree = headTree(mirror);
  if (!finalTree) {
    die("无法读取合并后的树");
  }
  if (finalTree === reviewedTree) {
    return reviewedTree;
  }
  const finalDiff = gitCapture(["-C", mirror, "diff", "--color=never", reviewedTree, "HEAD"]).out;
  if (skipConfirm) {
    git(["-C", mirror, "reset", "--hard", reviewedCommit]);
    die("合并后的树和已确认的不一样,自动推送不会签名");
  }
  if (/\S/.test(finalDiff)) {
    mkdirSync(paths.stateDir, { recursive: true });
    const reviewFile = `${paths.stateDir}/pending-push.diff`;
    writeFileSync(reviewFile, `===== 合并后的最终 diff =====
${finalDiff}
`);
    log.info(`合并改写了已确认的树。最终 diff 已写入 ${reviewFile}`);
    openInEditor([reviewFile]);
  } else {
    log.info("合并改写了已确认的树");
  }
  if (!await confirm("签名并发布这份合并后的树?")) {
    git(["-C", mirror, "reset", "--hard", reviewedCommit]);
    die("已取消,未签名也未推送");
  }
  const accepted = headTree(mirror);
  if (accepted !== finalTree) {
    git(["-C", mirror, "reset", "--hard", reviewedCommit]);
    die("审阅期间树又变了,未签名也未推送");
  }
  return finalTree;
}
async function executePush(skipConfirm = false) {
  const mirror = requireMirror();
  const branch = configGet("BRANCH", readTextFile) ?? "main";
  ensurePushSigner();
  ensureIdentity(mirror);
  preparePushBranch(mirror, branch);
  let fileDiffBeforeSave = "";
  if (available()) {
    reconcile(readScope(paths.scopeFile));
    fileDiffBeforeSave = readPushFileDiff();
  } else {
    log.warn("mise 未安装;只推元数据。运行: omarchy pkg add mise");
  }
  const previewMiseHead = available() ? headSnapshot() : void 0;
  collectInto(mirror, previewMiseHead);
  git(["-C", mirror, "add", "-A"]);
  const metaStat = gitCapture(["-C", mirror, "diff", "--cached", "--stat"]).out;
  const metaDiff = gitCapture(["-C", mirror, "diff", "--cached", "--color=never"]).out;
  if (/\S/.test(metaStat)) {
    log.info("元数据变化:");
    for (const line of metaStat.split("\n")) {
      log.info(`  ${line}`);
    }
  } else {
    log.info("元数据无变化");
  }
  if (/\S/.test(fileDiffBeforeSave)) {
    const diffLines = fileDiffBeforeSave.split("\n");
    log.info(`文件差异(${diffLines.length} 行):`);
    for (const line of diffLines.slice(0, 40)) {
      log.info(`  ${line}`);
    }
    if (diffLines.length > 40) {
      log.info(`  ... (完整 diff 共 ${diffLines.length} 行,已在审阅文件里展示)`);
    }
  } else {
    log.info("文件无变化");
  }
  if (!skipConfirm) {
    let review = "";
    if (/\S/.test(metaDiff)) {
      review += `===== 元数据 diff(omarchy-config) =====
${metaDiff}
`;
    }
    if (/\S/.test(fileDiffBeforeSave)) {
      review += `===== 文件 diff(dotfiles 分支) =====
${fileDiffBeforeSave}
`;
    }
    if (review !== "") {
      mkdirSync(paths.stateDir, { recursive: true });
      const reviewFile = `${paths.stateDir}/pending-push.diff`;
      writeFileSync(reviewFile, review);
      log.info(`完整 diff 已写入 ${reviewFile}`);
      openInEditor([reviewFile]);
    }
    if (!await confirm("发布这份快照到远程仓库?")) {
      if (headTree(mirror)) {
        git(["-C", mirror, "reset", "--quiet"]);
        git(["-C", mirror, "checkout", "--quiet", "--", "."]);
      } else {
        git(["-C", mirror, "rm", "-rf", "--cached", "--quiet", "."]);
      }
      die("已取消,未推送");
    }
  }
  let miseHead;
  if (available()) {
    const saved = save();
    if (saved === void 0) {
      die("mise dot save 失败");
    }
    if (saved) {
      log.ok("mise dot 检查点已保存");
    }
    const checkpoint = headCheckpoint();
    miseHead = checkpoint?.snapshot;
    const conn = ensureDotfilesConnected({ createRemoteBranch: true });
    if (!conn.ok) {
      die(`无法连接 dotfiles 分支: ${conn.out}`);
    }
    const published = publishDotfiles(checkpoint?.commit, miseHead);
    if (!published.ok) {
      log.warn(`dotfiles 发布中止: ${published.out}`);
      if (published.conflicts.length > 0) {
        log.warn("运行 `omarsync conflicts` 解决冲突后再 push");
      }
      await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });
      process.exitCode = 1;
      return;
    }
    log.ok("mise dot 历史已发布并通过远端核验");
  }
  collectInto(mirror, miseHead);
  git(["-C", mirror, "add", "-A"]);
  if (gitCapture(["-C", mirror, "diff", "--cached", "--quiet"]).ok) {
    log.info("没有要提交的本地元数据变化");
  } else {
    if (!git(["-C", mirror, "commit", "-S", "-m", `sync from ${hostnameSafe()} @ ${iso8601()}`])) {
      die("本地提交签名失败,未推送");
    }
    log.info("已提交本地元数据变化");
  }
  const reviewedCommit = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", "HEAD"]);
  const reviewedTree = headTree(mirror);
  if (!reviewedCommit || !reviewedTree) {
    die("无法读取已审阅的提交");
  }
  if (remoteHasBranch(mirror, branch)) {
    if (!git(["-C", mirror, "fetch", "--quiet", "--no-tags", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`])) {
      die("fetch 失败,未合并也未签名");
    }
    const remoteTip = gitOut(["-C", mirror, "rev-parse", "--verify", "--quiet", `origin/${branch}`]);
    if (!remoteTip) {
      die("fetch 之后读不到远程提交,未合并也未签名");
    }
    requireTrustedRemoteTip(mirror, remoteTip);
    if (!git(["-C", mirror, "merge-base", "--is-ancestor", remoteTip, "HEAD"])) {
      if (!git(["-C", mirror, "rebase", "--quiet", "-X", "theirs", remoteTip])) {
        git(["-C", mirror, "rebase", "--abort"]);
        die(`rebase 到 origin/${branch} 失败,未签名`);
      }
    }
  }
  discardRemoteScope(mirror);
  if (!gitCapture(["-C", mirror, "diff", "--cached", "--quiet"]).ok) {
    if (!git(["-C", mirror, "commit", "-S", "-m", "drop untrusted remote scope file"])) {
      git(["-C", mirror, "reset", "--hard", reviewedCommit]);
      die("去掉远程 scope 的签名提交失败,未推送");
    }
  }
  const treeToSign = await reviewMergedTree(mirror, reviewedCommit, reviewedTree, skipConfirm);
  signReviewedTip(mirror, treeToSign);
  if (!git(["-C", mirror, "push", "--quiet", "-u", "origin", `HEAD:${branch}`])) {
    die("git push 失败");
  }
  log.ok(`已推送 ${branch}`);
  notify("omarsync", `已推送 ${configGet("REPO", readTextFile) ?? ""}`);
  await executeStatus({ json: false, localOnly: true, assumeLockHeld: true });
}

async function executeSetup() {
  if (!stdinIsTty()) {
    die("setup 需要终端。运行: omarsync setup");
  }
  if (!available()) {
    log.info("安装 mise");
    if (!omarchy(["pkg", "add", "mise"])) {
      die("安装 mise 失败");
    }
  }
  if (!ghInstalled()) {
    log.info("安装 GitHub CLI");
    if (!omarchy(["pkg", "add", "github-cli"])) {
      die("安装 github-cli 失败");
    }
  }
  if (!ghLoggedIn()) {
    executeLogin();
  }
  if (!isDir(`${paths.mirrorDir}/.git`)) {
    await executeInit(void 0);
  } else {
    ensureDotfilesRepo();
    await executeStatus({ json: false, localOnly: true });
  }
  const sha = gitOut(["-C", paths.mirrorDir, "rev-parse", "--verify", "--quiet", "refs/remotes/origin/main^{commit}"]);
  if (sha) {
    log.ok(`仓库已有 commit ${sha}`);
    log.info("下一步: 运行 omarsync apply 或在面板点 apply(先审阅再应用)");
  } else {
    log.ok("仓库已就绪(空仓库)");
    log.info("下一步: 运行 omarsync push 或在面板点 push 上传本机配置");
  }
}

async function executeSync() {
  if (!stdinIsTty()) {
    die("omarsync sync 需要交互式终端。非交互请明确使用 status / push --yes。");
  }
  const st = await collectStatusAsync({ assumeLockHeld: true });
  if (!st.ghInstalled || !st.loggedIn || !st.initialized) {
    log.info("当前尚未完成初始化,引导执行 setup");
    await executeSetup();
    return;
  }
  if (st.conflicts.length > 0) {
    log.warn(`检测到 ${st.conflicts.length} 个同步冲突,先处理冲突`);
    await executeConflicts();
    return;
  }
  const needApply = st.remoteCommit !== "" && ((st.behind ?? 0) > 0 || st.firstApply);
  const needPush = st.dirty || (st.ahead ?? 0) > 0 || st.unpublishedDotfiles > 0;
  if (needApply && needPush) {
    log.info("远程有新快照且本机也有改动:先审阅并 apply 远程快照,再决定是否 push");
    await executeApply({ commit: st.remoteCommit });
    const after = await collectStatusAsync({ localOnly: true, assumeLockHeld: true });
    if (after.dirty || after.unpublishedDotfiles > 0) {
      await executePush(false);
    }
    return;
  }
  if (needApply) {
    await executeApply({ commit: st.remoteCommit });
    return;
  }
  if (needPush) {
    await executePush(false);
    return;
  }
  log.ok("本机与远程仓库已完全同步,无需操作");
}

const cli = createCli("omarsync", "2.1.2", "Omarchy 多机配置点对点同步工具(推前存检查点,拉后先审阅再应用)");
cli.addCommand({
  name: "status",
  description: "显示同步状态(支持 --json 与 --local 秒级本地扫描)",
  options: [
    {
      name: "json",
      type: Boolean,
      description: "以 JSON 输出(供状态栏面板读取)"
    },
    {
      name: "local",
      type: Boolean,
      description: "仅检测本机状态(不联网拉取远端,毫秒级返回)"
    }
  ],
  execute: async ({ options }) => {
    await executeStatus({
      json: options["json"] === true,
      localOnly: options["local"] === true
    });
  }
});
cli.addCommand({
  name: "sync",
  description: "智能同步向导(自动识别 setup / 冲突 / apply / push 并保留审阅确认)",
  execute: async () => {
    await executeSync();
  }
});
cli.addCommand({
  name: "doctor",
  description: "环境体检(依赖、签名密钥、trusted-keys、dotfiles 分支与冲突)",
  execute: () => {
    process.exitCode = executeDoctor();
  }
});
cli.addCommand({
  name: "pull",
  description: "只抓取远程快照;可信签名的提交才钉住,不写任何活文件(下一步用 apply 审阅)",
  execute: () => {
    executePull();
  }
});
cli.addCommand({
  name: "push",
  description: "先展示元数据与文件 diff,确认后先发布 dotfiles 再签名推送 main",
  options: [
    {
      name: "yes",
      type: Boolean,
      description: "跳过发布确认(供面板自动推送使用,不弹编辑器)"
    },
    {
      name: "notify",
      type: Boolean,
      description: "推送完成后弹出桌面通知"
    }
  ],
  execute: async ({ options }) => {
    if (options["notify"] === true) {
      process.env["OMARSYNC_NOTIFY"] = "1";
    }
    await executePush(options["yes"] === true);
  }
});
cli.addCommand({
  name: "login",
  description: "登录 GitHub(浏览器流程)",
  execute: () => {
    executeLogin();
  }
});
cli.addCommand({
  name: "init",
  description: "初始化:创建/连接元数据仓库,并把 mise 连到同一仓库的 dotfiles 分支",
  options: [
    {
      name: "repo",
      type: String,
      description: "仓库名,形如 owner/name(默认 <你>/omarchy-config)"
    }
  ],
  execute: async ({ options }) => {
    await executeInit(typeof options["repo"] === "string" ? options["repo"] : void 0);
  }
});
cli.addCommand({
  name: "setup",
  description: "一键装机引导:装依赖、登录 GitHub、初始化仓库",
  execute: async () => {
    await executeSetup();
  }
});
cli.addCommand({
  name: "migrate",
  description: "老格式迁移:当前提交须已可信签名,确认剩余文件后才删除 home/ 并签名推送",
  execute: async () => {
    await executeMigrate();
  }
});
cli.addCommand({
  name: "apply",
  description: "审阅自上次应用以来的全部更改,确认后才写入(终端可省略 --commit 自动选最新)。签名者未受信任或 --no-exec 时只恢复惰性数据,不写编辑器/shell 启动代码,且不重载桌面",
  options: [
    {
      name: "commit",
      type: String,
      description: "你审阅过的 40 位 commit sha(非交互必填)"
    },
    {
      name: "no-packages",
      type: Boolean,
      description: "跳过官方包安装"
    },
    {
      name: "no-exec",
      type: Boolean,
      description: "只恢复惰性数据,不写编辑器/shell 启动代码,不重载桌面,不装插件、不跑钩子"
    },
    {
      name: "trust-signer",
      type: Boolean,
      description: "信任这个 commit 的签名者(免确认)"
    },
    {
      name: "force",
      type: Boolean,
      description: "跳过签名检查,只应用配置(插件与 hooks 关闭)"
    }
  ],
  execute: async ({ options }) => {
    await executeApply({
      commit: typeof options["commit"] === "string" ? options["commit"] : void 0,
      noPackages: options["no-packages"] === true,
      noExec: options["no-exec"] === true,
      trustSigner: options["trust-signer"] === true,
      force: options["force"] === true
    });
  }
});
cli.addCommand({
  name: "conflicts",
  description: "列出 mise dot 同步冲突并提供交互解决(编辑器打开/采用远程/保留本机)",
  execute: async () => {
    await executeConflicts();
  }
});
cli.addCommand({
  name: "trust-key",
  description: "把一把 ssh 公钥加入信任名单(可附私钥作为签名密钥)",
  options: [
    {
      name: "pubkey",
      type: String,
      description: "ssh 公钥文件路径(必填)"
    },
    {
      name: "privkey",
      type: String,
      description: "对应私钥路径(可选)"
    }
  ],
  execute: ({ options }) => {
    cmdTrustKey(
      typeof options["pubkey"] === "string" ? options["pubkey"] : void 0,
      typeof options["privkey"] === "string" ? options["privkey"] : void 0
    );
  }
});
cli.addCommand({
  name: "scope-path",
  description: "打印本机 scope 文件路径(不存在则从示例复制一份)",
  execute: () => {
    const root = new URL("../..", import.meta.url).pathname;
    try {
      ensureLocalScope(root);
    } catch {
      die(`scope 示例不存在: ${root}/omarsync.scope.example`);
    }
    process.stdout.write(`${paths.scopeFile}
`);
  }
});
await cli.run();
