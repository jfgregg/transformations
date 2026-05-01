import { useState, useEffect, useRef, useCallback } from "react";

// ─── Maths helpers ────────────────────────────────────────────────────────────

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const round2 = (v) => Math.round(v * 100) / 100;

const BASE_FUNCTIONS = [
  { id: "x2", label: "y = x²", f: (x) => x * x, latex: "x^2" },
  { id: "x3", label: "y = x³", f: (x) => x * x * x, latex: "x^3" },
  { id: "2x", label: "y = 2ˣ", f: (x) => Math.pow(2, x), latex: "2^x" },
  { id: "log2", label: "y = log₂(x)", f: (x) => (x > 0 ? Math.log2(x) : NaN), latex: "\\log_2(x)" },
  { id: "sin", label: "y = sin(x)", f: (x) => Math.sin(x), latex: "\\sin(x)", trig: true },
  { id: "cos", label: "y = cos(x)", f: (x) => Math.cos(x), latex: "\\cos(x)", trig: true },
  { id: "tan", label: "y = tan(x)", f: (x) => { const t = Math.tan(x); return Math.abs(t) > 50 ? NaN : t; }, latex: "\\tan(x)", trig: true },
];

function evalTransformed(base, a, b, c, d, x) {
  const raw = base.f(b * (x + c));
  return isNaN(raw) || !isFinite(raw) ? NaN : a * raw + d;
}

// ─── Symbolic label (shows letters a,b,c,d not numbers) ──────────────────────

function buildSymbolicLabel(base) {
  // Returns a JSX-friendly structure describing af(b(x+c))+d
  // We just need the base function name with placeholder argument
  return base.id; // used to pick the right JSX in FunctionDisplay
}

// Renders the symbolic function, substituting trivial values for inactive params
// Active params shown as coloured italic letters; inactive shown as their trivial value in dim text
function FunctionDisplay({ base, activeParams }) {
  const active = activeParams || ["a","b","c","d"];
  const s  = { color: "#f6c90e", fontFamily: "'DM Mono', monospace", fontSize: 16, lineHeight: 1.8 };
  const p  = { color: "#acd", fontStyle: "italic" };                   // active param
  const dim = { color: "#445" };                                        // trivial value

  // Helper: render a param letter if active, else its trivial value dimly
  const A  = active.includes("a") ? <span style={p}>a</span>  : null;  // only prefix if a≠1
  const D  = active.includes("d") ? <span style={p}>d</span>  : null;  // only suffix if d≠0
  const showA = active.includes("a");
  const showD = active.includes("d");
  const showB = active.includes("b");
  const showC = active.includes("c");

  // Build the argument to f: b(x+c), bx, (x+c), or just x
  let arg;
  if (showB && showC) {
    arg = <><span style={p}>b</span>(<em>x</em>+<span style={p}>c</span>)</>;
  } else if (showB) {
    arg = <><span style={p}>b</span><em>x</em></>;
  } else if (showC) {
    arg = <>(<em>x</em>+<span style={p}>c</span>)</>;
  } else {
    arg = <><em>x</em></>;
  }

  // Build the inner function expression
  let inner;
  if (base.id === "x2")    inner = <>{arg}<sup>2</sup></>;
  else if (base.id === "x3")  inner = <>{arg}<sup>3</sup></>;
  else if (base.id === "2x")  inner = <>2<sup>{arg}</sup></>;
  else if (base.id === "log2") inner = <>log<sub>2</sub>({arg})</>;
  else if (base.id === "sin")  inner = <>sin({arg})</>;
  else if (base.id === "cos")  inner = <>cos({arg})</>;
  else if (base.id === "tan")  inner = <>tan({arg})</>;

  return (
    <span style={s}>
      <em>y</em> ={" "}
      {showA && <><span style={p}>a</span></>}{inner}
      {showD && <> + <span style={p}>d</span></>}
    </span>
  );
}

// ─── π fraction helper ────────────────────────────────────────────────────────

// Convert a radian value to a readable π string like "π/3", "2π/3", "-π/2"
// Returns null if the value isn't a clean fraction of π within tolerance
function toPiString(val) {
  if (val === 0) return "0";
  const ratio = val / Math.PI; // e.g. 0.333... for π/3
  // Try denominators 1–12
  for (let denom = 1; denom <= 12; denom++) {
    const numer = Math.round(ratio * denom);
    if (numer === 0) continue;
    if (Math.abs(numer / denom - ratio) < 1e-9) {
      // Simplify by GCD
      const g = gcd(Math.abs(numer), denom);
      const n = numer / g, den = denom / g;
      const sign = n < 0 ? "-" : "";
      const absN = Math.abs(n);
      if (den === 1) return absN === 1 ? `${sign}π` : `${sign}${absN}π`;
      return absN === 1 ? `${sign}π/${den}` : `${sign}${absN}π/${den}`;
    }
  }
  return null; // not a clean fraction
}

function gcd(a, b) { return b === 0 ? a : gcd(b, a % b); }

// For graph dot labels: returns display string preferring π notation, else round2
function xLabel(val) {
  const pi = toPiString(val);
  return pi !== null ? pi : String(round2(val));
}


function randomParam(opts) {
  return opts[Math.floor(Math.random() * opts.length)];
}

// ─── Fraction helpers ─────────────────────────────────────────────────────────

// Reduce a fraction n/d to lowest terms, denominator always positive
function reduceFrac(n, d) {
  if (d < 0) { n = -n; d = -d; }
  const g = gcd(Math.abs(n), Math.abs(d));
  return { n: n / g, d: d / g };
}

// Display a fraction as a string, e.g. {n:1,d:3} → "π/3", {n:2,d:1} → "2π", {n:-1,d:2} → "-π/2"
// For non-pi (b param): {n:1,d:2} → "1/2", {n:2,d:1} → "2"
function fracToString(n, d, pi = false) {
  const f = reduceFrac(n, d);
  if (pi) {
    const sign = f.n < 0 ? "−" : "";
    const absN = Math.abs(f.n);
    if (f.d === 1) return absN === 1 ? `${sign}π` : `${sign}${absN}π`;
    return absN === 1 ? `${sign}π/${f.d}` : `${sign}${absN}π/${f.d}`;
  } else {
    if (f.d === 1) return String(f.n);
    return `${f.n}/${f.d}`;
  }
}

// Numeric value of a fraction
function fracVal(n, d) { return n / d; }

// Integer param options (non-trig, or a/d for trig)
const A_OPTS = [-3, -2, -1, 2, 3];
const B_OPTS_INT = [-3, -2, -1, 2, 3];  // integer b for non-trig
const C_OPTS_INT = [-3, -2, -1, 1, 2, 3];
const D_OPTS = [-3, -2, -1, 1, 2, 3];

// Trig b options: simple fractions n/d where n∈{-3..3}\{0}, d∈{1,2,3}
// giving values like 1/2, 2/3, 3/2, 1, 2, 3, -1/2 etc. (deduplicated)
function makeTrigBOpts() {
  const seen = new Set();
  const opts = [];
  for (const n of [-3,-2,-1,1,2,3]) {
    for (const d of [1,2,3]) {
      const f = reduceFrac(n, d);
      const key = `${f.n}/${f.d}`;
      if (!seen.has(key)) { seen.add(key); opts.push(f); }
    }
  }
  return opts;
}
const B_OPTS_TRIG = makeTrigBOpts(); // array of {n,d} fractions

// Trig c options: π fractions with |n|∈{1..6}, d∈{1,2,3,4,6} — common phase shifts
function makeTrigCOpts() {
  const seen = new Set();
  const opts = [];
  for (const n of [-6,-5,-4,-3,-2,-1,1,2,3,4,5,6]) {
    for (const d of [1,2,3,4,6]) {
      const f = reduceFrac(n, d);
      if (Math.abs(f.n) > 6) continue; // keep manageable
      const key = `${f.n}/${f.d}`;
      if (!seen.has(key)) { seen.add(key); opts.push(f); }
    }
  }
  return opts;
}
const C_OPTS_TRIG = makeTrigCOpts(); // array of {n,d} fractions (× π)

function buildSolutionLabel(base, a, b, c, d, bFrac, cFrac) {
  // bFrac / cFrac are {n,d} objects if trig, otherwise null
  const bStr = bFrac ? fracToString(bFrac.n, bFrac.d, false) : String(b);
  const cStr = cFrac ? fracToString(cFrac.n, cFrac.d, true) : String(Math.abs(c));
  const cSign = (cFrac ? cFrac.n / cFrac.d : c) >= 0;

  let xPart = "";
  if (b === 1 && c === 0) xPart = "x";
  else if (b === 1) xPart = cSign ? `(x + ${cStr})` : `(x − ${cStr})`;
  else if (c === 0) xPart = `${bStr}x`;
  else xPart = cSign ? `${bStr}(x + ${cStr})` : `${bStr}(x − ${cStr})`;

  let inner;
  if (base.id === "x2")   inner = `(${xPart})²`;
  else if (base.id === "x3") inner = `(${xPart})³`;
  else if (base.id === "2x") inner = `2^(${xPart})`;
  else if (base.id === "log2") inner = `log₂(${xPart})`;
  else inner = base.label.replace("y = ", "").replace("(x)", `(${xPart})`);

  let expr = a !== 1 ? `${a}·${inner}` : inner;
  if (d > 0) expr += ` + ${d}`;
  else if (d < 0) expr += ` − ${Math.abs(d)}`;
  return `y = ${expr}`;
}

// Renders the fully numeric formula with proper superscripts/subscripts
function SolutionDisplay({ question }) {
  const { base, a, b, c, d, bFrac, cFrac } = question;
  const s = { color: "#f6c90e", fontFamily: "'DM Mono', monospace", fontSize: 16, lineHeight: 1.8 };

  const bVal = bFrac ? fracVal(bFrac.n, bFrac.d) : b;
  const cVal = cFrac ? fracVal(cFrac.n, cFrac.d) : c; // in units of π for trig, raw for others
  const bStr = bFrac ? fracToString(bFrac.n, bFrac.d, false) : (b === 1 ? "" : String(b));
  const cPiStr = cFrac ? fracToString(Math.abs(cFrac.n), cFrac.d, true) : null;
  const cIntStr = String(Math.abs(c));
  const cSign = (cFrac ? cFrac.n / cFrac.d : c);

  // Build the argument: bx, b(x+c), (x+c), or x
  const showB = Math.abs(bVal) !== 1 || bVal < 0;
  const showC = cSign !== 0;
  const bPrefix = bVal === -1 ? "−" : showB ? bStr : "";
  const cStr = cFrac ? cPiStr : cIntStr;

  let arg;
  if (showB && showC) {
    arg = <>{bPrefix}(<em>x</em>{cSign > 0 ? "+" : "−"}{cStr})</>;
  } else if (showB) {
    arg = <>{bPrefix}<em>x</em></>;
  } else if (showC) {
    arg = <>(<em>x</em>{cSign > 0 ? "+" : "−"}{cStr})</>;
  } else {
    arg = <><em>x</em></>;
  }

  // Build inner function
  let inner;
  if (base.id === "x2")    inner = <>{arg}<sup>2</sup></>;
  else if (base.id === "x3")  inner = <>{arg}<sup>3</sup></>;
  else if (base.id === "2x")  inner = <>2<sup>{arg}</sup></>;
  else if (base.id === "log2") inner = <>log<sub>2</sub>({arg})</>;
  else if (base.id === "sin")  inner = <>sin({arg})</>;
  else if (base.id === "cos")  inner = <>cos({arg})</>;
  else if (base.id === "tan")  inner = <>tan({arg})</>;

  // For bases starting with a digit (2x, log2), a numeric a needs a · separator
  const needsDot = a !== 1 && a !== -1 && (base.id === "2x" || base.id === "log2");
  const aPrefix = a === 1 ? null : a === -1 ? <span>−</span> : <span>{a}{needsDot ? "·" : ""}</span>;

  return (
    <span style={s}>
      <em>y</em> ={" "}
      {aPrefix}{inner}
      {d > 0 && <> + {d}</>}
      {d < 0 && <> − {Math.abs(d)}</>}
    </span>
  );
}


// ─── Order mode levels (separate from Identify mode) ─────────────────────────
const ORDER_LEVELS = [
  { num: 1, desc: "Two vertical transforms",             must: [],         pool: ["a","d"],         pick: 2 },
  { num: 2, desc: "Two horizontal transforms",           must: [],         pool: ["b","c"],         pick: 2 },
  { num: 3, desc: "One horizontal + one vertical",       must: [],         pool: ["a","b","c","d"], pick: 2, constraint: "oneBConeVert" },
  { num: 4, desc: "Three transforms, one of b or c",     must: [],         pool: ["a","b","c","d"], pick: 3, constraint: "notBothBC" },
  { num: 5, desc: "Three including both b and c",        must: ["b","c"],  pool: ["a","d"],         pick: 1 },
  { num: 6, desc: "All four + fill in the values",       must: ["a","b","c","d"], pool: [],         pick: 0, fillIn: true },
  { num: 7, desc: "All four + fill in the values",       must: ["a","b","c","d"], pool: [],         pick: 0, fillIn: true },
];
const ORDER_MAX_LEVEL = ORDER_LEVELS.length;

function generateOrderQuestion(levelNum) {
  const lvl = ORDER_LEVELS[(levelNum ?? 1) - 1];
  const base = BASE_FUNCTIONS[Math.floor(Math.random() * BASE_FUNCTIONS.length)];
  const isTrig = !!base.trig;
  let a = 1, b = 1, c = 0, d = 0;
  let bFrac = null, cFrac = null;

  let active = [...(lvl.must || [])];

  if (lvl.constraint === "oneBConeVert") {
    const bc = randomParam(["b","c"]);
    const vert = randomParam(["a","d"]);
    active = [bc, vert];
  } else if (lvl.constraint === "notBothBC") {
    let chosen = [];
    while (chosen.length < 3) {
      const shuffled = ["a","b","c","d"].sort(() => Math.random() - 0.5).slice(0, 3);
      if (!(shuffled.includes("b") && shuffled.includes("c"))) { chosen = shuffled; break; }
    }
    active = chosen;
  } else {
    const remaining = (lvl.pool || []).filter(p => !active.includes(p)).sort(() => Math.random() - 0.5);
    active = [...active, ...remaining.slice(0, lvl.pick)];
  }

  if (active.includes("a")) { a = randomParam(A_OPTS); }
  if (active.includes("b")) {
    if (isTrig) { bFrac = randomParam(B_OPTS_TRIG); b = fracVal(bFrac.n, bFrac.d); }
    else b = randomParam(B_OPTS_INT);
  }
  if (active.includes("c")) {
    if (isTrig) { cFrac = randomParam(C_OPTS_TRIG); c = fracVal(cFrac.n, cFrac.d) * Math.PI; }
    else c = randomParam(C_OPTS_INT);
  }
  if (active.includes("d")) { d = randomParam(D_OPTS); }

  const changes = [];
  if (active.includes("a")) changes.push({ param: "a", val: a });
  if (active.includes("b")) changes.push({ param: "b", val: b, bFrac });
  if (active.includes("c")) changes.push({ param: "c", val: c, cFrac });
  if (active.includes("d")) changes.push({ param: "d", val: d });

  return {
    base, a, b, c, d, bFrac, cFrac, isTrig,
    activeParams: active, changes,
    fillIn: !!lvl.fillIn,
    solutionLabel: buildSolutionLabel(base, a, b, c, d, bFrac, cFrac),
  };
}

// ─── Identify mode levels ─────────────────────────────────────────────────────
const LEVELS = [
  { num: 1, label: "Level 1", desc: "One vertical shift (a or d)",         must: [],         pool: ["a","d"],         pick: 1 },
  { num: 2, label: "Level 2", desc: "One horizontal transform (b or c)",   must: [],         pool: ["b","c"],         pick: 1 },
  { num: 3, label: "Level 3", desc: "Two variables: a, b or d",            must: [],         pool: ["a","b","d"],     pick: 2 },
  { num: 4, label: "Level 4", desc: "Two variables including c",           must: ["c"],      pool: ["a","d"],         pick: 1 },
  { num: 5, label: "Level 5", desc: "Three variables, one of b or c",      must: [],         pool: ["a","b","c","d"], pick: 3, constraint: "notBothBC" },
  { num: 6, label: "Level 6", desc: "Three variables including b and c",   must: ["b","c"],  pool: ["a","d"],         pick: 1 },
  { num: 7, label: "Level 7", desc: "All four variables",                  must: ["a","b","c","d"], pool: [],         pick: 0 },
];
const MAX_LEVEL = LEVELS.length;
const CORRECT_TO_ADVANCE = 2;

function generateQuestion(levelNum) {
  const base = BASE_FUNCTIONS[Math.floor(Math.random() * BASE_FUNCTIONS.length)];
  const isTrig = !!base.trig;
  const lvl = LEVELS[(levelNum ?? 1) - 1];
  let a = 1, b = 1, c = 0, d = 0;
  let bFrac = null, cFrac = null; // only set for trig

  // Build active param set
  let active = [...(lvl.must || [])];
  if (lvl.constraint === "notBothBC") {
    const allParams = ["a","b","c","d"];
    let chosen = [];
    while (chosen.length < 3) {
      const shuffled = [...allParams].sort(() => Math.random() - 0.5).slice(0, 3);
      if (!(shuffled.includes("b") && shuffled.includes("c"))) { chosen = shuffled; break; }
    }
    active = chosen;
  } else {
    const remaining = (lvl.pool || []).filter(p => !active.includes(p)).sort(() => Math.random() - 0.5);
    active = [...active, ...remaining.slice(0, lvl.pick)];
  }

  if (active.includes("a")) { a = randomParam(A_OPTS); }
  if (active.includes("b")) {
    if (isTrig) {
      bFrac = randomParam(B_OPTS_TRIG);
      b = fracVal(bFrac.n, bFrac.d);
    } else {
      b = randomParam(B_OPTS_INT);
    }
  }
  if (active.includes("c")) {
    if (isTrig) {
      cFrac = randomParam(C_OPTS_TRIG);
      c = fracVal(cFrac.n, cFrac.d) * Math.PI;
    } else {
      c = randomParam(C_OPTS_INT);
    }
  }
  if (active.includes("d")) { d = randomParam(D_OPTS); }

  const changes = [];
  if (active.includes("a")) changes.push({ param: "a", val: a });
  if (active.includes("b")) changes.push({ param: "b", val: b, bFrac });
  if (active.includes("c")) changes.push({ param: "c", val: c, cFrac });
  if (active.includes("d")) changes.push({ param: "d", val: d });

  return {
    base, a, b, c, d,
    bFrac, cFrac, isTrig,
    activeParams: active,
    changes,
    solutionLabel: buildSolutionLabel(base, a, b, c, d, bFrac, cFrac),
  };
}

// ─── Graph component ──────────────────────────────────────────────────────────

function Graph({ base, a, b, c, d, showBase = false, keyPoints = [] }) {
  const canvasRef = useRef(null);
  const wrapRef = useRef(null);
  const [dims, setDims] = useState({ width: 380, height: 300 });
  const dpr = typeof window !== "undefined" ? (window.devicePixelRatio || 1) : 1;

  // Resize observer — fill container width, fixed aspect ratio
  useEffect(() => {
    if (!wrapRef.current) return;
    const ro = new ResizeObserver(entries => {
      const w = entries[0].contentRect.width;
      if (w > 0) setDims({ width: w, height: Math.round(w * 0.75) });
    });
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  const { width, height } = dims;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    const ctx = canvas.getContext("2d");
    const W = width;
    const H = height;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, W, H);

    const xMin = -8, xMax = 8, yMin = -7, yMax = 7;
    const toCanvasX = (x) => ((x - xMin) / (xMax - xMin)) * W;
    const toCanvasY = (y) => H - ((y - yMin) / (yMax - yMin)) * H;

    // Background
    ctx.fillStyle = "#0f1117";
    ctx.fillRect(0, 0, W, H);

    // Grid
    ctx.strokeStyle = "rgba(255,255,255,0.06)";
    ctx.lineWidth = 1;
    for (let gx = Math.ceil(xMin); gx <= xMax; gx++) {
      ctx.beginPath(); ctx.moveTo(toCanvasX(gx), 0); ctx.lineTo(toCanvasX(gx), H); ctx.stroke();
    }
    for (let gy = Math.ceil(yMin); gy <= yMax; gy++) {
      ctx.beginPath(); ctx.moveTo(0, toCanvasY(gy)); ctx.lineTo(W, toCanvasY(gy)); ctx.stroke();
    }

    // Axes
    ctx.strokeStyle = "rgba(255,255,255,0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(toCanvasX(0), 0); ctx.lineTo(toCanvasX(0), H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, toCanvasY(0)); ctx.lineTo(W, toCanvasY(0)); ctx.stroke();

    // Axis ticks + labels
    ctx.fillStyle = "rgba(255,255,255,0.3)";
    ctx.font = `${11 * dpr / dpr}px 'DM Mono', monospace`;
    ctx.textAlign = "center";
    for (let gx = xMin; gx <= xMax; gx++) {
      if (gx === 0) continue;
      if (gx % 2 === 0) {
        ctx.fillText(gx, toCanvasX(gx), toCanvasY(0) + 14);
      }
    }
    ctx.textAlign = "right";
    for (let gy = yMin; gy <= yMax; gy++) {
      if (gy === 0) continue;
      if (gy % 2 === 0) {
        ctx.fillText(gy, toCanvasX(0) - 5, toCanvasY(gy) + 4);
      }
    }

    // Draw a function
    const drawFn = (fn, color, dash = []) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.2;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      const steps = W * 2;
      for (let i = 0; i <= steps; i++) {
        const x = xMin + (i / steps) * (xMax - xMin);
        const y = fn(x);
        if (isNaN(y) || !isFinite(y) || y < yMin - 1 || y > yMax + 1) {
          started = false; continue;
        }
        const cx = toCanvasX(x), cy = toCanvasY(y);
        if (!started) { ctx.moveTo(cx, cy); started = true; }
        else ctx.lineTo(cx, cy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (showBase) drawFn(base.f, "rgba(99,179,237,0.5)", [6, 4]);
    drawFn((x) => evalTransformed(base, a, b, c, d, x), "#f6c90e", []);

    // Draw key point dots
    keyPoints.forEach(kp => {
      if (kp.x === null || kp.y === null || typeof kp.x !== "number" || typeof kp.y !== "number") return;
      if (kp.x < xMin || kp.x > xMax || kp.y < yMin || kp.y > yMax) return;
      const px = toCanvasX(kp.x), py = toCanvasY(kp.y);
      // Dot
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ff6b9d";
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Label — nudge away from graph edges and axis
      ctx.font = `bold 11px 'DM Mono', monospace`;
      ctx.fillStyle = "#ff6b9d";
      const labelStr = `(${kp.xDisplay}, ${kp.yDisplay})`;
      const textW = ctx.measureText(labelStr).width;
      // Prefer right of dot, but flip left if too close to right edge
      let labelX = px + 8;
      let textAlign = "left";
      if (labelX + textW > W - 4) { labelX = px - 8; textAlign = "right"; }
      // Prefer above dot, but flip below if too close to top
      let labelY = py - 8;
      if (labelY < 14) labelY = py + 16;
      ctx.textAlign = textAlign;
      ctx.fillText(labelStr, labelX, labelY);
    });
  }, [base, a, b, c, d, showBase, keyPoints, dpr, width, height]);

  return (
    <div ref={wrapRef} style={{ width: "100%" }}>
      <canvas
        ref={canvasRef}
        style={{ width: "100%", height: height, borderRadius: 12, display: "block" }}
      />
    </div>
  );
}

// ─── Mode 1: Identify Parameters ──────────────────────────────────────────────

// Integer stepper — for a, d, and b/c on non-trig functions
const INT_RANGES = {
  a: [-3,-2,-1,1,2,3],
  b: [-3,-2,-1,1,2,3],
  c: [-3,-2,-1,0,1,2,3],
  d: [-3,-2,-1,0,1,2,3],
};

const stepBtnStyle = (enabled) => ({
  width: 38, height: 38, borderRadius: 8, border: "none",
  background: enabled ? "rgba(255,255,255,0.09)" : "rgba(255,255,255,0.03)",
  color: enabled ? "#dde" : "#334",
  fontSize: 20, lineHeight: 1, cursor: enabled ? "pointer" : "default",
  display: "flex", alignItems: "center", justifyContent: "center",
  flexShrink: 0, fontFamily: "inherit", userSelect: "none",
  WebkitTapHighlightColor: "transparent",
});

function IntStepper({ paramKey, value, onChange, disabled }) {
  const range = INT_RANGES[paramKey];
  const idx = range.indexOf(value);
  const canDec = !disabled && idx > 0;
  const canInc = !disabled && idx < range.length - 1;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
      <button style={stepBtnStyle(canDec)} onClick={() => canDec && onChange(range[idx - 1])}>−</button>
      <span style={{ fontFamily: "DM Mono", fontSize: 22, fontWeight: 700, color: disabled ? "#334" : "#fff", minWidth: 34, textAlign: "center" }}>
        {disabled ? "—" : value}
      </span>
      <button style={stepBtnStyle(canInc)} onClick={() => canInc && onChange(range[idx + 1])}>+</button>
    </div>
  );
}

// Fraction stepper — for trig b (plain fraction) and trig c (π fraction)
// Stores {n, d} reduced; displays as "n/d" or "nπ/d"
function FracStepper({ value, onChange, disabled, piMode, allowZeroNumer }) {
  // value is {n, d} reduced fraction
  // n ranges −12..12 (optionally including 0), d ranges 1..12
  const { n, d } = value;

  const changeN = (delta) => {
    let newN = n + delta;
    if (!allowZeroNumer && newN === 0) newN += delta; // skip 0 unless c param
    if (newN < -12 || newN > 12) return;
    onChange(reduceFrac(newN, d));
  };
  const changeD = (delta) => {
    const newD = d + delta;
    if (newD < 1 || newD > 12) return;
    onChange(reduceFrac(n, newD));
  };

  const display = disabled ? "—" : (n === 0 ? "0" : fracToString(n, d, piMode));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
      {/* Numerator row */}
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button style={stepBtnStyle(!disabled && n > -12)} onClick={() => changeN(-1)}>−</button>
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ fontFamily: "DM Mono", fontSize: 13, color: "#778" }}>num</span>
        </div>
        <button style={stepBtnStyle(!disabled && n < 12)} onClick={() => changeN(1)}>+</button>
      </div>
      {/* Fraction display */}
      <div style={{ textAlign: "center", padding: "2px 0" }}>
        <span style={{ fontFamily: "DM Mono", fontSize: 20, fontWeight: 700, color: disabled ? "#334" : "#fff" }}>
          {display}
        </span>
      </div>
      {/* Denominator row */}
      <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button style={stepBtnStyle(!disabled && d > 1)} onClick={() => changeD(-1)}>−</button>
        <div style={{ flex: 1, textAlign: "center" }}>
          <span style={{ fontFamily: "DM Mono", fontSize: 13, color: "#778" }}>den</span>
        </div>
        <button style={stepBtnStyle(!disabled && d < 12)} onClick={() => changeD(1)}>+</button>
      </div>
    </div>
  );
}

function ModeIdentify({ question, onCorrect, onWrong, onShowBase, showBase }) {
  const trivialInt  = { a: 1, b: 1, c: 0, d: 0 };
  const trivialFrac = { n: 1, d: 1 }; // represents 1 (for b) or 0π (c — handled specially)
  const trivialCFrac = { n: 0, d: 1 }; // 0π

  const active = question.activeParams || ["a","b","c","d"];
  const isTrig = question.isTrig;

  // Guess state — integers for a,d and non-trig b,c; fractions for trig b,c
  const [guessInt, setGuessInt] = useState({ a: 1, b: 1, c: 0, d: 0 });
  const [guessBFrac, setGuessBFrac] = useState({ n: 1, d: 1 });
  const [guessCFrac, setGuessCFrac] = useState({ n: 0, d: 1 }); // start at 0 (no shift)

  const [result, setResult] = useState(null);
  const [wrong, setWrong]   = useState({});
  const hasWronged = useRef(false);

  useEffect(() => {
    setGuessInt({ a: 1, b: 1, c: 0, d: 0 });
    setGuessBFrac({ n: 1, d: 1 });
    setGuessCFrac({ n: 0, d: 1 });
    setResult(null); setWrong({}); hasWronged.current = false;
  }, [question]);

  // Sample the transformed function at several x values to test graph equivalence
  const graphsMatch = (a2, b2, c2, d2) => {
    const testXs = [-5, -3.1, -1.7, 0, 0.9, 2.3, 4.1, 6];
    return testXs.every(x => {
      const y1 = evalTransformed(question.base, question.a, question.b, question.c, question.d, x);
      const y2 = evalTransformed(question.base, a2, b2, c2, d2, x);
      if (!isFinite(y1) && !isFinite(y2)) return true;
      return Math.abs(y1 - y2) < 1e-6;
    });
  };

  const check = () => {
    // Assemble the student's full (a, b, c, d) guess
    const ga = guessInt.a;
    const gb = isTrig ? fracVal(guessBFrac.n, guessBFrac.d) : guessInt.b;
    const gc = isTrig ? (guessCFrac.n === 0 ? 0 : fracVal(guessCFrac.n, guessCFrac.d) * Math.PI) : guessInt.c;
    const gd = guessInt.d;

    if (isTrig) {
      // For trig: check the whole graph matches (handles all equivalences)
      // Also individually check each inactive param is at its trivial value
      // (so students can't just leave everything at trivial and get a match on a flat-ish graph)
      const matches = graphsMatch(ga, gb, gc, gd);
      const w = {};
      if (!matches) {
        // Work out which active params are individually wrong to give useful feedback
        // Check each active param by holding others at question values
        active.forEach(k => {
          const testA = k === "a" ? ga : question.a;
          const testB = k === "b" ? gb : question.b;
          const testC = k === "c" ? gc : question.c;
          const testD = k === "d" ? gd : question.d;
          if (!graphsMatch(testA, testB, testC, testD)) w[k] = true;
        });
        // If no individual param is clearly wrong (interaction effect), flag all active
        if (Object.keys(w).length === 0) active.forEach(k => { w[k] = true; });
      }
      setWrong(w);
      if (matches) { setResult("correct"); onCorrect(); }
      else { setResult("wrong"); hasWronged.current = true; onWrong?.(); }
    } else {
      // Non-trig: direct comparison is unambiguous
      const w = {};
      active.forEach(k => {
        const guessVal = k === "a" ? ga : k === "b" ? gb : k === "c" ? gc : gd;
        if (guessVal !== question[k]) w[k] = true;
      });
      setWrong(w);
      if (Object.keys(w).length === 0) { setResult("correct"); onCorrect(); }
      else { setResult("wrong"); hasWronged.current = true; onWrong?.(); }
    }
  };

  const params = [
    { k: "a", desc: "Vertical stretch / reflection" },
    { k: "b", desc: "Horizontal stretch / reflection" },
    { k: "c", desc: "Horizontal translation" },
    { k: "d", desc: "Vertical translation" },
  ];

  return (
    <div>
      <p style={{ color: "#aab", fontSize: 13, marginBottom: 16 }}>
        Find <strong style={{ color: "#f6c90e" }}>a, b, c, d</strong> in{" "}
        <strong style={{ fontFamily: "DM Mono" }}>af(b(x+c)) + d</strong> for the function shown.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 16 }}>
        {params.map(({ k, desc }) => {
          const isActive = active.includes(k);
          const useFracB = isTrig && k === "b";
          const useFracC = isTrig && k === "c";

          return (
            <div key={k} style={{
              background: !isActive ? "rgba(255,255,255,0.02)"
                : wrong[k] ? "rgba(220,60,60,0.15)"
                : result === "correct" ? "rgba(72,199,142,0.15)"
                : "rgba(255,255,255,0.04)",
              border: `1px solid ${!isActive ? "rgba(255,255,255,0.05)" : wrong[k] ? "#e05" : result === "correct" ? "#3da" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 10, padding: "10px 12px",
              display: "flex", flexDirection: "column", gap: 2,
              opacity: isActive ? 1 : 0.35,
            }}>
              <span style={{ fontSize: 13, fontFamily: "DM Mono", color: isActive ? "#f6c90e" : "#445" }}>
                {k} =
              </span>
              {useFracB ? (
                <FracStepper
                  value={isActive ? guessBFrac : { n: 1, d: 1 }}
                  onChange={v => { setGuessBFrac(v); setResult(null); setWrong(w => ({ ...w, b: false })); }}
                  disabled={!isActive}
                  piMode={false}
                />
              ) : useFracC ? (
                <FracStepper
                  value={isActive ? guessCFrac : { n: 0, d: 1 }}
                  onChange={v => { setGuessCFrac(v); setResult(null); setWrong(w => ({ ...w, c: false })); }}
                  disabled={!isActive}
                  piMode={true}
                  allowZeroNumer={true}
                />
              ) : (
                <IntStepper
                  paramKey={k}
                  value={isActive ? guessInt[k] : trivialInt[k]}
                  onChange={v => { setGuessInt(g => ({ ...g, [k]: v })); setResult(null); setWrong(w => ({ ...w, [k]: false })); }}
                  disabled={!isActive}
                />
              )}
              <span style={{ fontSize: 10, color: "#557", marginTop: 4 }}>{desc}</span>
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <button onClick={check} style={btnStyle("#f6c90e", "#111")}>Check answers</button>
        {hasWronged.current && result !== "correct" && (
          <button onClick={onShowBase}
            style={btnStyle(showBase ? "rgba(99,179,237,0.25)" : "rgba(99,179,237,0.08)", showBase ? "#6cf" : "#7ab")}>
            {showBase ? "Hide" : "Show"} base function
          </button>
        )}
      </div>
      {result === "wrong" && (
        <p style={{ color: "#f87", marginTop: 10, fontSize: 13 }}>
          Not quite — the highlighted values are wrong. Try again!
        </p>
      )}
      {result === "correct" && (
        <p style={{ color: "#3da", marginTop: 10, fontSize: 13 }}>✓ Correct! Well done.</p>
      )}
    </div>
  );
}

// ─── Mode 2: Order Transformations ───────────────────────────────────────────

// Returns { text, template, answer } where template has ___ for fill-in blanks
// Pure reflections (a=−1, b=−1) have no numeric value so get no blank
function describeTransformation(param, val, bFrac, cFrac) {
  switch (param) {
    case "a": {
      if (val === -1) return { text: "Reflect in the x-axis", template: null, answer: null };
      if (val < 0) return { text: `Reflect in x-axis and vertical stretch, scale factor ${Math.abs(val)}`, template: `Reflect in x-axis and vertical stretch, scale factor ___`, answer: String(Math.abs(val)) };
      return { text: `Vertical stretch, scale factor ${val}`, template: `Vertical stretch, scale factor ___`, answer: String(val) };
    }
    case "b": {
      const bStr = bFrac ? fracToString(bFrac.n, bFrac.d, false) : String(Math.abs(val));
      const absVal = Math.abs(val);
      const sfStr = absVal === 1 ? "1" : `1/${bStr}`;
      if (val === -1) return { text: "Reflect in the y-axis", template: null, answer: null };
      if (val < 0) return { text: `Reflect in y-axis and horizontal stretch, scale factor ${sfStr}`, template: `Reflect in y-axis and horizontal stretch, scale factor ___`, answer: sfStr };
      return { text: `Horizontal stretch, scale factor ${sfStr}`, template: `Horizontal stretch, scale factor ___`, answer: sfStr };
    }
    case "c": {
      const cStr = cFrac ? fracToString(Math.abs(cFrac.n), cFrac.d, true) : String(Math.abs(val));
      const cNumVal = cFrac ? cFrac.n / cFrac.d : val;
      return cNumVal > 0
        ? { text: `Translate left by ${cStr}`, template: `Translate left by ___`, answer: cStr }
        : { text: `Translate right by ${cStr}`, template: `Translate right by ___`, answer: cStr };
    }
    case "d": {
      return val > 0
        ? { text: `Translate up by ${val}`, template: `Translate up by ___`, answer: String(val) }
        : { text: `Translate down by ${Math.abs(val)}`, template: `Translate down by ___`, answer: String(Math.abs(val)) };
    }
    default: return { text: "Unknown transformation", template: null, answer: null };
  }
}

function ModeOrder({ question, onCorrect, onWrong }) {
  const changes = question.changes || [];
  const fillIn = question.fillIn || false;

  const buildCards = (chs) => chs.map(({ param, val, bFrac, cFrac }) => {
    const desc = describeTransformation(param, val, bFrac, cFrac);
    return { id: param, param, val, desc };
  });

  const [order, setOrder] = useState(() => buildCards(changes).sort(() => Math.random() - 0.5));
  const [dragging, setDragging] = useState(null);
  const [result, setResult] = useState(null);
  // fill-in answers keyed by param
  const [fillAnswers, setFillAnswers] = useState({});
  const [wrongFill, setWrongFill] = useState({});

  useEffect(() => {
    const fresh = buildCards(question.changes || []);
    setOrder([...fresh].sort(() => Math.random() - 0.5));
    setResult(null); setDragging(null);
    setFillAnswers({}); setWrongFill({});
  }, [question]);

  const onDragStart = (i) => setDragging(i);
  const onDragOver = (e, i) => {
    e.preventDefault();
    if (dragging === null || dragging === i) return;
    setOrder(o => {
      const n = [...o];
      const [item] = n.splice(dragging, 1);
      n.splice(i, 0, item);
      return n;
    });
    setDragging(i);
  };
  const onDragEnd = () => setDragging(null);

  const check = () => {
    const ids = order.map(c => c.param);
    const correctOrders = [
      ["c","b","a","d"], ["b","c","a","d"], ["c","a","b","d"], ["a","c","b","d"],
    ].map(o => o.filter(p => ids.includes(p)));
    const orderOk = correctOrders.some(co => co.join() === ids.join()) || ids.length <= 1;

    // Check fill-in values
    const wf = {};
    if (fillIn) {
      order.forEach(card => {
        if (!card.desc.template || card.desc.answer === null) return; // no blank needed
        const userVal = (fillAnswers[card.param] || "").trim();
        // Parse both as π-aware numbers for comparison
        const parsed = parseAnswer(userVal);
        const correct = parseAnswer(card.desc.answer);
        const numUser = Array.isArray(parsed) ? parsed[0] : parsed;
        const numCorrect = Array.isArray(correct) ? correct[0] : correct;
        if (isNaN(numUser) || Math.abs(numUser - numCorrect) > 1e-9) wf[card.param] = true;
      });
    }

    setWrongFill(wf);
    if (orderOk && Object.keys(wf).length === 0) { setResult("correct"); onCorrect(); }
    else { setResult("wrong"); onWrong?.(); }
  };

  return (
    <div>
      <p style={{ color: "#aab", fontSize: 13, marginBottom: 16 }}>
        Drag the cards into a valid order.{fillIn && " Fill in the missing values too."}
        <br /><span style={{ color: "#6cf" }}>Tip: translate inside bracket (c) first, then horizontal stretch (b), then vertical (a, d).</span>
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
        {order.map((card, i) => {
          const hasFill = fillIn && card.desc.template && card.desc.answer !== null;
          const isWrongFill = wrongFill[card.param];
          return (
            <div
              key={card.id}
              draggable
              onDragStart={() => onDragStart(i)}
              onDragOver={(e) => onDragOver(e, i)}
              onDragEnd={onDragEnd}
              style={{
                background: result === "correct" ? "rgba(72,199,142,0.15)" : isWrongFill ? "rgba(220,60,60,0.12)" : "rgba(255,255,255,0.05)",
                border: `1px solid ${result === "correct" ? "#3da" : isWrongFill ? "#e05" : "rgba(255,255,255,0.15)"}`,
                borderRadius: 10, padding: "12px 16px",
                cursor: "grab", userSelect: "none",
                display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
                transition: "background 0.2s",
              }}
            >
              <span style={{ color: "#555", fontSize: 20, flexShrink: 0 }}>⠿</span>
              <span style={{ color: "#f6c90e", fontFamily: "DM Mono", fontSize: 13, minWidth: 20, flexShrink: 0 }}>{i + 1}.</span>
              {hasFill ? (
                // Split template on ___ and insert input
                <span style={{ color: "#dde", fontSize: 14, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {card.desc.template.split("___").map((part, pi) => (
                    <span key={pi} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {part}
                      {pi === 0 && (
                        <input
                          type="text" inputMode="decimal"
                          value={fillAnswers[card.param] || ""}
                          onChange={e => {
                            setFillAnswers(fa => ({ ...fa, [card.param]: e.target.value }));
                            setResult(null); setWrongFill(w => { const n={...w}; delete n[card.param]; return n; });
                          }}
                          onClick={e => e.stopPropagation()}
                          style={{
                            width: 64, background: "rgba(255,255,255,0.08)",
                            border: `1px solid ${isWrongFill ? "#e05" : "rgba(255,255,255,0.2)"}`,
                            borderRadius: 6, color: "#fff", fontFamily: "DM Mono",
                            fontSize: 14, padding: "3px 8px", outline: "none",
                          }}
                        />
                      )}
                    </span>
                  ))}
                </span>
              ) : (
                <span style={{ color: "#dde", fontSize: 14 }}>{card.desc.text}</span>
              )}
            </div>
          );
        })}
      </div>
      <button onClick={check} style={btnStyle("#f6c90e", "#111")}>Check order</button>
      {result === "wrong" && (
        <div style={{ color: "#f87", marginTop: 10, fontSize: 13 }}>
          {Object.keys(wrongFill).length > 0 && <p>Some values are incorrect — check the highlighted cards.</p>}
          <p>Remember the standard order:</p>
          <ol style={{ marginLeft: 20, marginTop: 4 }}>
            <li>Translation inside the bracket (c)</li>
            <li>Horizontal stretch (b)</li>
            <li>Vertical stretch / reflection (a)</li>
            <li>Vertical translation (d)</li>
          </ol>
        </div>
      )}
      {result === "correct" && (
        <p style={{ color: "#3da", marginTop: 10, fontSize: 13 }}>✓ Correct!</p>
      )}
    </div>
  );
}

// ─── Key Points levels & question generator ───────────────────────────────────

// Each KP level defines which feature types are asked for each function family.
// Features: "y-intercept", "x-intercept", "vertex", "amplitude", "period",
//           "max", "min", "asymptote-v", "asymptote-h", "first-pos-x-intercept"
const KP_LEVELS = [
  { num: 1, desc: "y-intercept only",               params: { a:1,b:1,c:0,d:0 }, askTrig:["y-intercept"],                          askTan:["y-intercept"],                    askPoly:["y-intercept"],                        askLog:["y-intercept"],                        askExp:["y-intercept"] },
  { num: 2, desc: "x-intercept or vertex",           params: { a:1,b:1,c:0,d:0 }, askTrig:["first-pos-x-intercept"],               askTan:["first-pos-x-intercept"],          askPoly:["vertex","x-intercept"],               askLog:["x-intercept"],                        askExp:["asymptote-h"] },
  { num: 3, desc: "y-intercept + one more",          params: { a:2,b:1,c:0,d:0 }, askTrig:["y-intercept","amplitude"],             askTan:["y-intercept","period"],           askPoly:["y-intercept","vertex"],               askLog:["y-intercept","x-intercept"],          askExp:["y-intercept","asymptote-h"] },
  { num: 4, desc: "Amplitude, period + y-intercept", params: { a:2,b:2,c:0,d:1 }, askTrig:["y-intercept","amplitude","period"],    askTan:["y-intercept","period"],           askPoly:["y-intercept","vertex","x-intercept"], askLog:["y-intercept","x-intercept","asymptote-v"], askExp:["y-intercept","asymptote-h"] },
  { num: 5, desc: "Max, min + period",               params: { a:2,b:2,c:0,d:1 }, askTrig:["amplitude","period","max-y","min-y"], askTan:["y-intercept","period","first-pos-x-intercept"], askPoly:["vertex","x-intercept"],   askLog:["y-intercept","x-intercept","asymptote-v"], askExp:["y-intercept","asymptote-h"] },
  { num: 6, desc: "With phase shift",                params: null,                 askTrig:["y-intercept","amplitude","period","first-pos-x-intercept"], askTan:["y-intercept","period","first-pos-x-intercept"], askPoly:["y-intercept","vertex","x-intercept"], askLog:["y-intercept","x-intercept","asymptote-v"], askExp:["y-intercept","asymptote-h"] },
  { num: 7, desc: "Full feature set",                params: null,                 askTrig:["y-intercept","amplitude","period","max-y","min-y","first-pos-x-intercept"], askTan:["y-intercept","period","first-pos-x-intercept"], askPoly:["y-intercept","vertex","x-intercept"], askLog:["y-intercept","x-intercept","asymptote-v"], askExp:["y-intercept","asymptote-h"] },
];
const KP_MAX_LEVEL = KP_LEVELS.length;

function generateKPQuestion(levelNum) {
  // Retry until we get at least one question (some combos, e.g. log + y-intercept, produce nothing)
  for (let attempt = 0; attempt < 20; attempt++) {
    const q = tryGenerateKPQuestion(levelNum);
    if (q.kpQuestions.length > 0) return q;
  }
  // Fallback: force a non-log function
  return tryGenerateKPQuestion(levelNum, true);
}

function tryGenerateKPQuestion(levelNum, forceNonLog = false) {
  let base;
  if (forceNonLog) {
    const safe = BASE_FUNCTIONS.filter(b => b.id !== "log2");
    base = safe[Math.floor(Math.random() * safe.length)];
  } else {
    base = BASE_FUNCTIONS[Math.floor(Math.random() * BASE_FUNCTIONS.length)];
  }
  const isTrig = !!base.trig;
  const lvl = KP_LEVELS[(levelNum ?? 1) - 1];

  let a = 1, b = 1, c = 0, d = 0;
  let bFrac = null, cFrac = null;

  if (lvl.params) {
    ({ a, b, d } = lvl.params); c = 0;
    if (isTrig && levelNum >= 3) a = randomParam(A_OPTS.filter(v => v > 0));
    if (levelNum >= 4) {
      b = randomParam([2, 3]);
      if (isTrig) bFrac = { n: b, d: 1 };
      d = randomParam(D_OPTS);
    }
  } else {
    a = randomParam(A_OPTS);
    if (isTrig) {
      bFrac = randomParam(B_OPTS_TRIG);
      b = fracVal(bFrac.n, bFrac.d);
      if (levelNum >= 6) {
        cFrac = randomParam(C_OPTS_TRIG);
        c = fracVal(cFrac.n, cFrac.d) * Math.PI;
      }
    } else {
      b = randomParam(B_OPTS_INT);
      if (levelNum >= 6) c = randomParam(C_OPTS_INT);
    }
    d = randomParam(D_OPTS);
  }

  let askFeatures;
  if (base.id === "tan") askFeatures = lvl.askTan;
  else if (isTrig) askFeatures = lvl.askTrig;
  else if (base.id === "x2" || base.id === "x3") askFeatures = lvl.askPoly;
  else if (base.id === "log2") askFeatures = lvl.askLog;
  else askFeatures = lvl.askExp;

  const questions = buildKPQuestions(base, a, b, c, d, askFeatures);

  return {
    base, a, b, c, d, bFrac, cFrac, isTrig,
    activeParams: ["a","b","c","d"],
    solutionLabel: buildSolutionLabel(base, a, b, c, d, bFrac, cFrac),
    kpQuestions: questions,
  };
}

// Build the list of question objects for a given set of feature types
function buildKPQuestions(base, a, b, c, d, features) {
  const fn = (x) => evalTransformed(base, a, b, c, d, x);
  const questions = [];

  features.forEach(feat => {
    switch (feat) {
      case "y-intercept": {
        const y = fn(0);
        if (isFinite(y)) questions.push({ feat, prompt: "y-intercept", hint: "(0, ?)", answerX: 0, answerY: round2(y), expectCoord: true });
        break;
      }
      case "amplitude": {
        questions.push({ feat, prompt: "Amplitude", hint: "positive number", answerY: round2(Math.abs(a)), expectCoord: false });
        break;
      }
      case "period": {
        const basePeriod = base.id === "tan" ? Math.PI : 2 * Math.PI;
        const period = basePeriod / Math.abs(b);
        const periodStr = toPiString(period) || String(round2(period));
        questions.push({ feat, prompt: "Period", hint: "e.g. π or 2", answerY: period, answerDisplay: periodStr, expectCoord: false, piVal: true });
        break;
      }
      case "max-y": {
        questions.push({ feat, prompt: "Maximum y-value", hint: "number", answerY: round2(Math.abs(a) + d), expectCoord: false });
        break;
      }
      case "min-y": {
        questions.push({ feat, prompt: "Minimum y-value", hint: "number", answerY: round2(-Math.abs(a) + d), expectCoord: false });
        break;
      }
      case "first-pos-x-intercept": {
        // Find first positive x where f(x)=0 numerically
        const xi = findFirstPosXIntercept(fn, base);
        if (xi !== null) {
          const xiStr = xLabel(xi);
          questions.push({ feat, prompt: "First positive x-intercept", hint: "(x, 0)", answerX: xi, answerY: 0, answerXStr: xiStr, expectCoord: true });
        }
        break;
      }
      case "x-intercept": {
        if (base.id === "x2") {
          const disc = -d / (a * b * b);
          if (disc > 0) {
            const sq = Math.sqrt(disc);
            const x1 = round2(-c + sq / Math.abs(b));
            const x2 = round2(-c - sq / Math.abs(b));
            questions.push({ feat, prompt: "x-intercept (right)", hint: "(x, 0)", answerX: x1, answerY: 0, expectCoord: true });
            questions.push({ feat, prompt: "x-intercept (left)", hint: "(x, 0)", answerX: x2, answerY: 0, expectCoord: true });
          } else if (disc === 0) {
            questions.push({ feat, prompt: "x-intercept", hint: "(x, 0)", answerX: round2(-c), answerY: 0, expectCoord: true });
          } else {
            questions.push({ feat, prompt: "x-intercepts", hint: "none / coordinates", answerText: "none", expectText: true });
          }
        } else if (base.id === "log2") {
          const insideVal = Math.pow(2, -d / a);
          const xi = round2(insideVal / b - c);
          if (isFinite(xi)) questions.push({ feat, prompt: "x-intercept", hint: "(x, 0)", answerX: xi, answerY: 0, expectCoord: true });
        }
        break;
      }
      case "vertex": {
        if (base.id === "x2") {
          const vx = round2(-c), vy = round2(d);
          questions.push({ feat, prompt: "Vertex (turning point)", hint: "(x, y)", answerX: vx, answerY: vy, expectCoord: true });
        }
        break;
      }
      case "asymptote-v": {
        const xa = round2(-c);
        questions.push({ feat, prompt: "Vertical asymptote", hint: "x = ?", answerX: xa, answerY: null, expectSingle: "x" });
        break;
      }
      case "asymptote-h": {
        questions.push({ feat, prompt: "Horizontal asymptote", hint: "y = ?", answerX: null, answerY: round2(d), expectSingle: "y" });
        break;
      }
    }
  });
  return questions;
}

// Numerically find first positive x-intercept by scanning then bisecting
function findFirstPosXIntercept(fn, base) {
  const step = 0.01;
  let prev = fn(0.001);
  for (let x = step; x < 20; x += step) {
    const curr = fn(x);
    if (!isFinite(prev) || !isFinite(curr)) { prev = curr; continue; }
    if (prev * curr < 0) {
      // Bisect
      let lo = x - step, hi = x;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (fn(lo) * fn(mid) <= 0) hi = mid; else lo = mid;
      }
      return (lo + hi) / 2;
    }
    prev = curr;
  }
  return null;
}

// Parse a student's free-text answer, returning a numeric value
// Accepts: "3", "-2", "pi/3", "π/3", "2pi", "1.047", "(2, 0)" etc.
function parseAnswer(str) {
  const s = str.trim().replace(/\(|\)/g, "").replace(/pi/gi, "π");
  // coordinate pair
  if (s.includes(",")) {
    const parts = s.split(",").map(p => parseAnswer(p.trim()));
    return parts;
  }
  // π expressions
  if (s.includes("π")) {
    // patterns: π/3, 2π/3, π, 2π, -π/3
    const m = s.match(/^(-?)(\d*)\s*π\s*(?:\/\s*(\d+))?$/);
    if (m) {
      const sign = m[1] === "-" ? -1 : 1;
      const numer = m[2] === "" ? 1 : parseInt(m[2]);
      const denom = m[3] ? parseInt(m[3]) : 1;
      return sign * numer * Math.PI / denom;
    }
  }
  return parseFloat(s);
}

// ─── Mode 3: Key Points ───────────────────────────────────────────────────────

function PiButton({ onInsert }) {
  return (
    <button
      onClick={onInsert}
      style={{
        background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)",
        borderRadius: 6, color: "#acd", fontFamily: "DM Mono", fontSize: 15,
        padding: "6px 10px", cursor: "pointer", flexShrink: 0,
        WebkitTapHighlightColor: "transparent", lineHeight: 1,
      }}
      title="Insert π"
    >π</button>
  );
}

function ModeKeyPoints({ question, onCorrect, onWrong }) {
  const kpqs = question.kpQuestions || [];
  const [answers, setAnswers] = useState(() => kpqs.map(() => ""));
  const [result, setResult] = useState(null);
  const [wrong, setWrong] = useState([]);
  const inputRefs = useRef([]);

  useEffect(() => {
    setAnswers(kpqs.map(() => ""));
    setResult(null); setWrong([]);
  }, [question]);

  const insertPi = (i) => {
    const el = inputRefs.current[i];
    if (!el) return;
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const newVal = el.value.slice(0, start) + "π" + el.value.slice(end);
    const newAnswers = [...answers];
    newAnswers[i] = newVal;
    setAnswers(newAnswers);
    setResult(null);
    setWrong(w => w.filter(x => x !== i));
    // Restore cursor after π
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + 1, start + 1);
    });
  };

  const check = () => {
    const w = [];
    kpqs.forEach((kp, i) => {
      const raw = answers[i].trim();
      if (!raw) { w.push(i); return; }

      if (kp.expectText) {
        if (!raw.toLowerCase().includes("none")) w.push(i);
        return;
      }

      const TOL = 1e-2;
      const piTol = 1e-4;

      if (kp.expectCoord) {
        const parsed = parseAnswer(raw);
        const vals = Array.isArray(parsed) ? parsed : [parsed];
        if (vals.length === 2) {
          const xOk = Math.abs(vals[0] - kp.answerX) < TOL;
          const yOk = Math.abs(vals[1] - kp.answerY) < TOL;
          if (!xOk || !yOk) w.push(i);
        } else if (vals.length === 1) {
          if (Math.abs(vals[0] - kp.answerX) > TOL) w.push(i);
        } else w.push(i);
      } else if (kp.expectSingle === "x") {
        const val = parseAnswer(raw);
        const v = Array.isArray(val) ? val[0] : val;
        if (Math.abs(v - kp.answerX) > TOL) w.push(i);
      } else if (kp.expectSingle === "y") {
        const val = parseAnswer(raw);
        const v = Array.isArray(val) ? val[0] : val;
        if (Math.abs(v - kp.answerY) > TOL) w.push(i);
      } else {
        const val = parseAnswer(raw);
        const v = Array.isArray(val) ? val[0] : val;
        const tol = kp.piVal ? piTol : TOL;
        if (Math.abs(v - kp.answerY) > tol) w.push(i);
      }
    });
    setWrong(w);
    if (w.length === 0) { setResult("correct"); onCorrect(); }
    else { setResult("wrong"); onWrong?.(); }
  };

  // Determine if any question involves trig (π likely needed)
  const needsPi = kpqs.some(kp => kp.piVal || kp.feat === "first-pos-x-intercept" || kp.feat === "period");

  return (
    <div>
      <p style={{ color: "#aab", fontSize: 13, marginBottom: 16 }}>
        Find the key features of this function. Enter coordinates as <code style={{ color: "#6cf" }}>(x, y)</code>.
        {needsPi && <> Use the <span style={{ color: "#acd", fontFamily: "DM Mono" }}>π</span> button or type <code style={{ color: "#6cf" }}>pi</code> for π values.</>}
      </p>
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
        {kpqs.map((kp, i) => {
          const isWrong = wrong.includes(i);
          const showPi = kp.piVal || kp.feat === "first-pos-x-intercept" || kp.feat === "period";
          return (
            <div key={i} style={{
              background: isWrong ? "rgba(220,60,60,0.12)" : result === "correct" ? "rgba(72,199,142,0.12)" : "rgba(255,255,255,0.04)",
              border: `1px solid ${isWrong ? "#e05" : result === "correct" ? "#3da" : "rgba(255,255,255,0.1)"}`,
              borderRadius: 10, padding: "12px 14px",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ color: "#f6c90e", fontSize: 13, flex: "1 1 130px" }}>{kp.prompt}</span>
                <input
                  ref={el => inputRefs.current[i] = el}
                  type="text" inputMode="decimal"
                  value={answers[i]}
                  onChange={e => { const a=[...answers]; a[i]=e.target.value; setAnswers(a); setResult(null); setWrong(w=>w.filter(x=>x!==i)); }}
                  style={inputStyle}
                />
                {showPi && <PiButton onInsert={() => insertPi(i)} />}
              </div>
              {isWrong && result === "wrong" && (
                <div style={{ marginTop: 6, fontSize: 12, color: "#f87" }}>
                  {kp.expectCoord
                    ? `Answer: (${kp.answerXStr ?? round2(kp.answerX)}, ${round2(kp.answerY)})`
                    : kp.expectSingle === "x" ? `Answer: x = ${round2(kp.answerX)}`
                    : kp.expectSingle === "y" ? `Answer: y = ${round2(kp.answerY)}`
                    : kp.expectText ? `Answer: none`
                    : `Answer: ${kp.answerDisplay ?? round2(kp.answerY)}`}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <button onClick={check} style={btnStyle("#f6c90e", "#111")}>Check answers</button>
      {result === "wrong" && (
        <p style={{ color: "#f87", marginTop: 10, fontSize: 13 }}>Some values are incorrect — see hints above.</p>
      )}
      {result === "correct" && (
        <p style={{ color: "#3da", marginTop: 10, fontSize: 13 }}>✓ All correct!</p>
      )}
    </div>
  );
}

const inputStyle = {
  background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.15)",
  borderRadius: 8, color: "#fff", fontFamily: "DM Mono", fontSize: 14,
  padding: "7px 12px", outline: "none", width: 140,
};


// ─── Reveal Panel ─────────────────────────────────────────────────────────────

function RevealPanel({ question, mode }) {
  const [open, setOpen] = useState(false);
  const kps = question.kpQuestions || [];
  return (
    <div style={{ marginTop: 12 }}>
      <button onClick={() => setOpen(o => !o)} style={{ ...btnStyle("rgba(255,255,255,0.08)", "#aab"), fontSize: 12, padding: "6px 14px" }}>
        {open ? "Hide" : "Show"} full solution
      </button>
      {open && (
        <div style={{ marginTop: 10, background: "rgba(255,255,255,0.04)", borderRadius: 10, padding: 14, fontSize: 13 }}>
          <p style={{ color: "#f6c90e", fontFamily: "DM Mono", marginBottom: 8 }}>{question.solutionLabel}</p>
          <p style={{ color: "#aab", marginBottom: 6 }}>a={round2(question.a)}, b={round2(question.b)}, c={round2(question.c)}, d={round2(question.d)}</p>
          {mode === "key-points" && kps.length > 0 && (
            <ul style={{ color: "#ccd", paddingLeft: 18 }}>
              {kps.map((kp, i) => (
                <li key={i} style={{ marginBottom: 4 }}>
                  {kp.prompt}: {
                    kp.expectCoord ? `(${kp.answerXStr ?? round2(kp.answerX)}, ${round2(kp.answerY)})`
                    : kp.expectSingle === "x" ? `x = ${round2(kp.answerX)}`
                    : kp.expectSingle === "y" ? `y = ${round2(kp.answerY)}`
                    : kp.expectText ? "none"
                    : (kp.answerDisplay ?? round2(kp.answerY))
                  }
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Level indicator (subtle) ─────────────────────────────────────────────────

function LevelIndicator({ level, streak, levels, maxLevel }) {
  const lvl = levels[level - 1];
  const isMax = level >= maxLevel;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
      <div style={{ display: "flex", gap: 3, flex: 1 }}>
        {levels.map(l => (
          <div key={l.num} title={l.desc} style={{
            flex: 1, height: 4, borderRadius: 2,
            background: l.num < level ? "#f6c90e"
              : l.num === level ? "rgba(246,201,14,0.35)"
              : "rgba(255,255,255,0.08)",
            transition: "background 0.4s",
          }} />
        ))}
      </div>
      {/* Streak dots */}
      <div style={{ display: "flex", gap: 4 }}>
        {Array.from({ length: CORRECT_TO_ADVANCE }).map((_, i) => (
          <div key={i} style={{
            width: 8, height: 8, borderRadius: "50%",
            background: i < streak ? "#f6c90e" : "rgba(255,255,255,0.1)",
            border: "1px solid rgba(255,255,255,0.12)",
            transition: "background 0.3s",
          }} />
        ))}
      </div>
      {/* Subtle description — no "Level N" label */}
      <div style={{ width: "100%", fontSize: 11, color: "#445", marginTop: 1 }}>
        {isMax ? "Full form · all four parameters" : lvl.desc}
      </div>
    </div>
  );
}

// ─── Celebration screen ───────────────────────────────────────────────────────

function CelebrationScreen({ score, onKeepGoing, onRestart }) {
  return (
    <div style={{
      display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      minHeight: "60vh", textAlign: "center", gap: 20,
    }}>
      <div style={{ fontSize: 60 }}>🎉</div>
      <h2 style={{ margin: 0, fontSize: 26, fontWeight: 700 }}>
        All <span style={{ color: "#f6c90e" }}>7 levels</span> complete!
      </h2>
      <p style={{ color: "#99b", fontSize: 15, maxWidth: 320 }}>
        You've worked through all transformations of <strong style={{ color: "#fff" }}>af(b(x+c)) + d</strong>.
      </p>
      <div style={{
        background: "rgba(246,201,14,0.08)", border: "1px solid rgba(246,201,14,0.2)",
        borderRadius: 12, padding: "14px 28px", fontSize: 15,
      }}>
        Score: <span style={{ color: "#f6c90e", fontWeight: 700, fontSize: 20 }}>{score.correct}</span>
        <span style={{ color: "#667" }}> / {score.total}</span>
      </div>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
        <button onClick={onKeepGoing} style={btnStyle("#f6c90e", "#111")}>
          Keep going (Level 7) →
        </button>
        <button onClick={onRestart} style={btnStyle("rgba(255,255,255,0.07)", "#aab")}>
          Start again from Level 1
        </button>
      </div>
    </div>
  );
}

// ─── Shared styles ────────────────────────────────────────────────────────────

function btnStyle(bg, color) {
  return {
    background: bg, color, border: "none", borderRadius: 8, padding: "10px 22px",
    fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "inherit",
    transition: "opacity 0.15s",
  };
}

// ─── Main App ─────────────────────────────────────────────────────────────────

const MODES = [
  { id: "identify", label: "Identify Parameters", icon: "🎯", desc: "Find a, b, c, d" },
  { id: "order",    label: "Order Transformations", icon: "🔀", desc: "Drag into correct order" },
  { id: "key-points", label: "Key Points", icon: "📍", desc: "Intercepts, maxima, asymptotes" },
];

export default function App() {
  const [mode, setMode] = useState(null);
  const [question, setQuestion] = useState(null);
  const [score, setScore] = useState({ correct: 0, total: 0 });
  const [completed, setCompleted] = useState(false);
  const [showBase, setShowBase] = useState(false);

  // Identify-mode level state
  const [level, setLevel] = useState(1);
  const [streak, setStreak] = useState(0);
  const [celebrated, setCelebrated] = useState(false);

  // Key-points-mode level state (separate progression)
  const [kpLevel, setKpLevel] = useState(1);
  const [kpStreak, setKpStreak] = useState(0);
  const [kpCelebrated, setKpCelebrated] = useState(false);

  // Order-mode level state (separate progression)
  const [ordLevel, setOrdLevel] = useState(1);
  const [ordStreak, setOrdStreak] = useState(0);
  const [ordCelebrated, setOrdCelebrated] = useState(false);

  const isKP  = mode === "key-points";
  const isOrd = mode === "order";
  const curLevel  = isKP ? kpLevel  : isOrd ? ordLevel  : level;
  const curStreak = isKP ? kpStreak : isOrd ? ordStreak : streak;
  const curMax    = isKP ? KP_MAX_LEVEL : isOrd ? ORDER_MAX_LEVEL : MAX_LEVEL;

  const startQuestion = useCallback((m, lvl) => {
    const q = m === "key-points" ? generateKPQuestion(lvl)
            : m === "order"      ? generateOrderQuestion(lvl)
            : generateQuestion(lvl);
    setQuestion(q);
    setCompleted(false);
    setShowBase(false);
  }, []);

  const selectMode = (m) => {
    setMode(m);
    setCompleted(false);
    setShowBase(false);
    setScore({ correct: 0, total: 0 });
    if (m === "key-points") {
      setKpLevel(1); setKpStreak(0); setKpCelebrated(false);
      setQuestion(generateKPQuestion(1));
    } else if (m === "order") {
      setOrdLevel(1); setOrdStreak(0); setOrdCelebrated(false);
      setQuestion(generateOrderQuestion(1));
    } else {
      setLevel(1); setStreak(0); setCelebrated(false);
      setQuestion(generateQuestion(1));
    }
  };

  const handleCorrect = () => {
    setScore(s => ({ correct: s.correct + 1, total: s.total + 1 }));
    setCompleted(true);
    const newStreak = curStreak + 1;
    if (newStreak >= CORRECT_TO_ADVANCE) {
      if (curLevel >= curMax) {
        if (isKP) setKpCelebrated(true);
        else if (isOrd) setOrdCelebrated(true);
        else setCelebrated(true);
      } else {
        if (isKP)       { setKpStreak(0);  setKpLevel(l => l + 1); }
        else if (isOrd) { setOrdStreak(0); setOrdLevel(l => l + 1); }
        else            { setStreak(0);    setLevel(l => l + 1); }
      }
    } else {
      if (isKP) setKpStreak(newStreak);
      else if (isOrd) setOrdStreak(newStreak);
      else setStreak(newStreak);
    }
  };

  const handleWrong = () => {
    if (isKP) setKpStreak(0);
    else if (isOrd) setOrdStreak(0);
    else setStreak(0);
  };

  const handleNext = () => {
    const lv = isKP  ? (kpCelebrated  ? KP_MAX_LEVEL    : kpLevel)
             : isOrd ? (ordCelebrated ? ORDER_MAX_LEVEL  : ordLevel)
             : (celebrated ? MAX_LEVEL : level);
    startQuestion(mode, lv);
  };

  const handleSkip = () => {
    setScore(s => ({ ...s, total: completed ? s.total : s.total + 1 }));
    if (isKP) setKpStreak(0);
    else if (isOrd) setOrdStreak(0);
    else setStreak(0);
    startQuestion(mode, curLevel);
  };

  const handleKeepGoing = () => {
    if (isKP)       { setKpCelebrated(false);  setKpStreak(0); }
    else if (isOrd) { setOrdCelebrated(false); setOrdStreak(0); }
    else            { setCelebrated(false);    setStreak(0); }
    startQuestion(mode, curMax);
  };

  const handleRestart = () => {
    if (isKP)       { setKpLevel(1);  setKpStreak(0);  setKpCelebrated(false); }
    else if (isOrd) { setOrdLevel(1); setOrdStreak(0); setOrdCelebrated(false); }
    else            { setLevel(1);    setStreak(0);    setCelebrated(false); }
    setScore({ correct: 0, total: 0 });
    setCompleted(false); setShowBase(false);
    startQuestion(mode, 1);
  };

  useEffect(() => {
    const link = document.createElement("link");
    link.href = "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;600;700&family=DM+Mono:wght@400;500&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);
  }, []);

  const isCelebrating = isKP ? kpCelebrated : isOrd ? ordCelebrated : celebrated;

  // Build graph keyPoints — shown always for identify/order, only after answer for key-points
  const graphKeyPoints = (() => {
    if (!question) return [];
    if (isKP) {
      if (!completed) return [];
      return (question.kpQuestions || [])
        .filter(kp => kp.expectCoord && typeof kp.answerX === "number" && typeof kp.answerY === "number")
        .map(kp => ({ x: kp.answerX, y: kp.answerY, xDisplay: kp.answerXStr ?? String(round2(kp.answerX)), yDisplay: String(round2(kp.answerY)) }));
    }
    // identify/order: compute intercept/vertex dots from the question params
    const pts = [];
    const { base, a, b, c, d } = question;
    const fn = (x) => evalTransformed(base, a, b, c, d, x);
    const yInt = fn(0);
    if (isFinite(yInt)) pts.push({ x: 0, y: round2(yInt), xDisplay: "0", yDisplay: String(round2(yInt)) });
    if (base.id === "x2") {
      pts.push({ x: round2(-c), y: round2(d), xDisplay: String(round2(-c)), yDisplay: String(round2(d)) });
    }
    return pts;
  })();

  return (
    <div style={{
      minHeight: "100vh", background: "#0f1117", color: "#fff",
      fontFamily: "'Space Grotesk', sans-serif",
      display: "flex", flexDirection: "column", alignItems: "center",
      padding: "24px 16px",
    }}>
      {/* Header */}
      <div style={{ width: "100%", maxWidth: 900, marginBottom: 24 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, letterSpacing: -0.5 }}>
              <span style={{ color: "#f6c90e" }}>f(x)</span> Transformations
            </h1>
            <p style={{ margin: "4px 0 0", color: "#667", fontSize: 13 }}>Function Transformations Practice</p>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {mode && (
              <div style={{ background: "rgba(246,201,14,0.12)", border: "1px solid rgba(246,201,14,0.3)", borderRadius: 8, padding: "6px 14px", fontSize: 13 }}>
                <span style={{ color: "#f6c90e", fontWeight: 700 }}>{score.correct}</span>
                <span style={{ color: "#667" }}>/{score.total}</span>
              </div>
            )}
            {mode && (
              <button onClick={() => { setMode(null); setQuestion(null); }} style={{ ...btnStyle("rgba(255,255,255,0.07)", "#aab"), fontSize: 12, padding: "6px 14px" }}>
                ← Modes
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Mode selection */}
      {!mode && (
        <div style={{ width: "100%", maxWidth: 700 }}>
          <p style={{ color: "#778", textAlign: "center", marginBottom: 24, fontSize: 15 }}>
            Choose a practice mode to get started
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16 }}>
            {MODES.map(m => (
              <button key={m.id} onClick={() => selectMode(m.id)} style={{
                background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.1)",
                borderRadius: 14, padding: "24px 20px", cursor: "pointer", color: "#fff",
                textAlign: "left", transition: "background 0.2s, border-color 0.2s",
                fontFamily: "inherit",
              }}
                onMouseEnter={e => { e.currentTarget.style.background = "rgba(246,201,14,0.08)"; e.currentTarget.style.borderColor = "rgba(246,201,14,0.3)"; }}
                onMouseLeave={e => { e.currentTarget.style.background = "rgba(255,255,255,0.04)"; e.currentTarget.style.borderColor = "rgba(255,255,255,0.1)"; }}
              >
                <div style={{ fontSize: 32, marginBottom: 10 }}>{m.icon}</div>
                <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{m.label}</div>
                <div style={{ fontSize: 13, color: "#667" }}>{m.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Celebration */}
      {mode && isCelebrating && (
        <div style={{ width: "100%", maxWidth: 900 }}>
          <CelebrationScreen score={score} onKeepGoing={handleKeepGoing} onRestart={handleRestart} />
        </div>
      )}

      {/* Game area */}
      {mode && question && !isCelebrating && (
        <div style={{ width: "100%", maxWidth: 900, display: "flex", flexDirection: "column", gap: 16 }}>

          {/* Level indicator */}
          {(mode === "identify" || mode === "key-points" || mode === "order") && (
            <LevelIndicator
              level={curLevel} streak={curStreak}
              levels={isKP ? KP_LEVELS : isOrd ? ORDER_LEVELS : LEVELS}
              maxLevel={curMax}
            />
          )}

          {/* Graph */}
          <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: 16 }}>
            {/* Original function — shown in order and key-points modes */}
            {(isOrd || isKP) && (
              <div style={{ marginBottom: 8 }}>
                <span style={{ fontSize: 11, color: "#556", textTransform: "uppercase", letterSpacing: 1 }}>Original function  </span>
                <span style={{ fontFamily: "'DM Mono', monospace", fontSize: 15, color: "#6cf" }}>{question.base.label}</span>
              </div>
            )}
            <p style={{ margin: "0 0 4px", color: "#778", fontSize: 12, textTransform: "uppercase", letterSpacing: 1 }}>
              {isKP ? "Find the key features" : "Transformed function"}
            </p>
            <div style={{ margin: "0 0 12px" }}>
              {mode === "identify"
                ? <FunctionDisplay base={question.base} activeParams={question.activeParams} />
                : <SolutionDisplay question={question} />
              }
            </div>
            <Graph
              base={question.base}
              a={question.a} b={question.b} c={question.c} d={question.d}
              showBase={showBase}
              keyPoints={graphKeyPoints}
            />
            <div style={{ display: "flex", gap: 16, marginTop: 10, flexWrap: "wrap", alignItems: "center" }}>
              {showBase && <span style={{ fontSize: 12, color: "#4af" }}>— — original function</span>}
              <span style={{ fontSize: 12, color: "#f6c90e" }}>—— transformed</span>
              {(graphKeyPoints.length > 0) && <span style={{ fontSize: 12, color: "#ff6b9d" }}>● key points</span>}
              {isKP && !completed && <span style={{ fontSize: 12, color: "#556" }}>key points shown after answering</span>}
              {/* Base toggle for order and key-points — always available */}
              {(isOrd || isKP) && (
                <button
                  onClick={() => setShowBase(s => !s)}
                  style={{ ...btnStyle(showBase ? "rgba(99,179,237,0.2)" : "rgba(255,255,255,0.06)", showBase ? "#6cf" : "#778"), fontSize: 12, padding: "4px 12px", marginLeft: "auto" }}
                >
                  {showBase ? "Hide" : "Show"} original
                </button>
              )}
            </div>
          </div>

          {/* Mode panel */}
          <div>
            <div style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)", borderRadius: 14, padding: 20, marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
                <span style={{ fontSize: 18 }}>{MODES.find(m2 => m2.id === mode)?.icon}</span>
                <span style={{ fontWeight: 700, fontSize: 15 }}>{MODES.find(m2 => m2.id === mode)?.label}</span>
              </div>
              {mode === "identify" && (
                <ModeIdentify question={question} onCorrect={handleCorrect} onWrong={handleWrong}
                  showBase={showBase} onShowBase={() => setShowBase(s => !s)} />
              )}
              {mode === "order" && <ModeOrder question={question} onCorrect={handleCorrect} onWrong={handleWrong} />}
              {mode === "key-points" && (
                <ModeKeyPoints question={question} onCorrect={handleCorrect} onWrong={handleWrong} />
              )}
            </div>
            <div style={{ display: "flex", gap: 10 }}>
              <button onClick={handleSkip} style={btnStyle("rgba(255,255,255,0.08)", "#dde")}>Skip →</button>
              {completed && <button onClick={handleNext} style={btnStyle("#f6c90e", "#111")}>Next question →</button>}
            </div>
            {completed && <RevealPanel question={question} mode={mode} />}
          </div>
        </div>
      )}
    </div>
  );
}
