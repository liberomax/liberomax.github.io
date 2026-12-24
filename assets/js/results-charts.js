/* LIBERO-MAX interactive result figures.
   Vanilla JavaScript and inline SVG, drawn from window.LMX_DATA (assets/js/results-data.js).
   Every colour is read from the page's CSS variables, so the figures follow the light and
   dark themes.  Each figure keeps the design of the corresponding paper figure and only adds motion
   and hover details. */
(() => {
  "use strict";
  const D = window.LMX_DATA;
  if (!D) return;

  const NS = "http://www.w3.org/2000/svg";
  const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;
  const P = D.policies;
  const AGENTS = D.agents || [];
  const ADDED = D.added_policies || [];   // policies added after the paper: leaderboard rows only, never the paper's figures   // zero-shot LLM agents: leaderboard rows and the agent figure only, never the policy figures
  const FAMS = ["VLA", "VLA+WAM", "WAM"];
  const MINUS = "−";
  let C = {};

  function readColours() {
    const v = (n) => getComputedStyle(root).getPropertyValue(n).trim();
    C = {
      fg: v("--fg"), muted: v("--muted"), line: v("--line"), strong: v("--line-strong"),
      soft: v("--soft"), bg: v("--bg"), accent: v("--accent"), accentSoft: v("--accent-soft"),
      geometry: v("--geometry"), observation: v("--observation"), appearance: v("--appearance"), path: v("--path"),
      agent: v("--agent"), agentSoft: v("--agent-soft"),
    };
  }
  const famColour = (f) => C[f];

  /* ------------------------------------------------------------------ helpers */
  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  }
  const num = (v, d = 1) => (v < 0 ? MINUS : "") + Math.abs(v).toFixed(d);
  const signed = (v, d = 1) => (v > 0 ? "+" : v < 0 ? MINUS : "") + Math.abs(v).toFixed(d);
  const interval = (a) => "[" + num(a[0]) + ", " + num(a[1]) + "]";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const htmlName = (n) => (n === "π0.5" ? "π<sub>0.5</sub>" : esc(n));
  const thousands = (v) => v.toLocaleString("en-US");

  function svgName(parent, name, x, y, attrs) {
    const t = el("text", Object.assign({ x, y }, attrs), parent);
    if (name === "π0.5") {
      t.textContent = "π";
      el("tspan", { "font-size": "0.72em", dy: "0.28em" }, t, "0.5");
    } else t.textContent = name;
    return t;
  }

  function newSvg(box, W, H, label) {
    box.textContent = "";
    return el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": label, preserveAspectRatio: "xMidYMin meet" }, box);
  }

  function hex(c) {
    let m = /^#?([0-9a-f]{3})$/i.exec(c.trim());
    if (m) return m[1].split("").map((d) => parseInt(d + d, 16));
    m = /^#?([0-9a-f]{6})$/i.exec(c.trim());
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    const r = /rgba?\(([^)]+)\)/.exec(c);
    return r ? r[1].split(",").slice(0, 3).map((x) => parseFloat(x)) : [128, 128, 128];
  }
  function mix(a, b, t) {
    const A = hex(a), B = hex(b);
    return "rgb(" + A.map((x, i) => Math.round(x + (B[i] - x) * t)).join(",") + ")";
  }
  function luminance(c) {
    const [r, g, b] = hex(c).map((x) => x / 255);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  /* tooltips: one per figure, positioned inside the figure frame */
  function makeTip(frame) {
    const t = document.createElement("div");
    t.className = "chart-tip";
    t.hidden = true;
    frame.appendChild(t);
    function place(x, y) {
      const fb = frame.getBoundingClientRect();
      let left = x - fb.left + 14, top = y - fb.top + 16;
      const w = t.offsetWidth, h = t.offsetHeight;
      if (left + w > fb.width - 6) left = x - fb.left - w - 14;
      if (left < 6) left = 6;
      if (top + h > fb.height - 6) top = y - fb.top - h - 14;
      if (top < 6) top = 6;
      t.style.left = left + "px";
      t.style.top = top + "px";
    }
    return {
      show(html, evt, node) {
        t.innerHTML = html;
        t.hidden = false;
        if (evt && evt.clientX !== undefined && evt.type !== "focus") place(evt.clientX, evt.clientY);
        else if (node) { const r = node.getBoundingClientRect(); place(r.left + r.width / 2, r.top + r.height / 2); }
      },
      hide() { t.hidden = true; },
    };
  }

  /* rough text width in viewBox units, for legends that must lay out before they are visible */
  const textWidth = (s, size) => s.length * size * 0.56;

  /* hover, touch and keyboard all lead to the same tooltip; dense marks skip the tab order */
  function hoverable(node, tip, html, onIn, onOut, focusable) {
    if (focusable !== false) node.setAttribute("tabindex", "0");
    node.classList.add("chart-hit");
    const show = (e) => { tip.show(typeof html === "function" ? html() : html, e, node); if (onIn) onIn(); };
    const hide = () => { tip.hide(); if (onOut) onOut(); };
    node.addEventListener("pointerenter", show);
    node.addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") tip.show(typeof html === "function" ? html() : html, e, node); });
    node.addEventListener("pointerleave", hide);
    node.addEventListener("focus", show);
    node.addEventListener("blur", hide);
  }

  function segmented(host, label, options, value, onChange) {
    const wrap = document.createElement("div");
    wrap.className = "chart-seg";
    wrap.setAttribute("role", "group");
    wrap.setAttribute("aria-label", label);
    const lab = document.createElement("span");
    lab.className = "chart-seg-label";
    lab.textContent = label;
    wrap.appendChild(lab);
    options.forEach(([key, text]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text;
      b.setAttribute("aria-pressed", String(key === value));
      b.addEventListener("click", () => {
        wrap.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        onChange(key);
      });
      wrap.appendChild(b);
    });
    host.appendChild(wrap);
    return wrap;
  }

  const ease = (t) => 1 - Math.pow(1 - t, 3);
  function tween(ms, fn, delay) {
    if (REDUCE) { fn(1); return; }
    const t0 = performance.now() + (delay || 0);
    const step = (now) => {
      const p = Math.min(1, Math.max(0, (now - t0) / ms));
      fn(ease(p));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function axisX(svg, X, ticks, y0, y1, label, opts) {
    const g = el("g", { class: "chart-axis" }, svg);
    ticks.forEach((t) => {
      el("line", { x1: X(t), x2: X(t), y1: y0, y2: y1, stroke: t === 0 && opts && opts.zero ? C.strong : C.line, "stroke-width": 1 }, g);
      el("text", { x: X(t), y: y1 + 18, "text-anchor": "middle", class: "chart-tick" }, g, (t < 0 ? MINUS : "") + Math.abs(t) + (opts && opts.suffix ? opts.suffix : ""));
    });
    if (label) el("text", { x: (X(ticks[0]) + X(ticks[ticks.length - 1])) / 2, y: y1 + 40, "text-anchor": "middle", class: "chart-axis-title" }, g, label);
    return g;
  }

  function familyRules(svg, list, yOf, x, rowH) {
    FAMS.forEach((f) => {
      const ys = list.filter((p) => p.family === f).map((p) => yOf(p));
      if (!ys.length) return;
      const y0 = Math.min(...ys) - rowH / 2 + 5, y1 = Math.max(...ys) + rowH / 2 - 5;
      el("line", { x1: x, x2: x, y1: y0, y2: y1, stroke: C.strong, "stroke-width": 2 }, svg);
      el("text", { x: x - 10, y: (y0 + y1) / 2 + 5, "text-anchor": "end", class: "chart-family" }, svg, f);
    });
  }

  /* paper markers: filled circle, square or diamond centred on (x, y) */
  function marker(g, shape, x, y, col, o) {
    o = o || {};
    const a = { fill: o.fill || col, stroke: o.stroke || null, "stroke-width": o.sw || null };
    if (shape === "circle") return el("circle", Object.assign({ cx: x, cy: y, r: o.r || 6 }, a), g);
    const r = o.r || 6;
    if (shape === "square") return el("rect", Object.assign({ x: x - r, y: y - r, width: 2 * r, height: 2 * r }, a), g);
    return el("path", Object.assign({ d: `M ${x} ${y - r} L ${x + r} ${y} L ${x} ${y + r} L ${x - r} ${y} Z` }, a), g);
  }

  /* ------------------------------------------------------------------ figure 2: Base vs Dynamic */
  function chartGap(frame) {
    const ctl = frame.querySelector(".chart-controls"), box = frame.querySelector(".chart"), tip = makeTip(frame);
    let sort = "family", built = false, drawnOrder = null;
    segmented(ctl, "Sort", [["family", "By family"], ["dynamic", "By Dynamic"], ["delta", "By change"]], sort, (k) => { sort = k; arrange(true); });
    const W = 1000, rowH = 31, top = 48, NAME_R = 268, X0 = 290, X1 = 760, CD = 830, CB = 900, CC = 980;
    const H = top + P.length * rowH + 58;
    const X = (v) => X0 + (X1 - X0) * v / 100;
    let rows = new Map(), famLayer, svg;
    const ordered = () => sort === "family" ? P.slice() : P.slice().sort(sort === "dynamic" ? (a, b) => b.dyn - a.dyn : (a, b) => b.delta - a.delta);

    function draw(animate) {
      svg = newSvg(box, W, H, "Base and Dynamic success rates for fifteen policies on 8,000 pairs");
      el("text", { x: 20, y: 22, class: "chart-head" }, svg, "Model");
      el("rect", { x: X0, y: 12, width: 10, height: 10, fill: C.accent }, svg);
      el("text", { x: X0 + 16, y: 22, class: "chart-head", fill: C.accent }, svg, "Dynamic");
      el("circle", { cx: X0 + 100, cy: 17, r: 5.5, fill: C.bg, stroke: C.muted, "stroke-width": 2 }, svg);
      el("text", { x: X0 + 112, y: 22, class: "chart-head" }, svg, "Base");
      [[CD, "Dynamic", C.fg], [CB, "Base", C.fg], [CC, "Change", C.accent]].forEach(([x, t, f]) => el("text", { x, y: 22, "text-anchor": "end", class: "chart-head", fill: f }, svg, t));
      el("line", { x1: 12, x2: W - 12, y1: 32, y2: 32, stroke: C.fg, "stroke-width": 1.2 }, svg);
      axisX(svg, X, [0, 20, 40, 60, 80, 100], top - 8, H - 50, "Task success rate (%)");
      famLayer = el("g", {}, svg);
      rows = new Map();
      P.forEach((p, i) => {
        const g = el("g", { class: "chart-row" }, svg);
        const hit = el("rect", { x: 8, y: -rowH / 2, width: W - 16, height: rowH, rx: 4, fill: "transparent" }, g);
        const tag = el("text", { x: 24, y: 5, class: "chart-tag" }, g, p.family);
        svgName(g, p.name, NAME_R, 5, { "text-anchor": "end", class: "chart-label" + (p.name === "StableVLA" ? " chart-label-new" : "") });
        const xb = X(p.base), xd = X(p.dyn);
        const link = el("line", { x1: xd + 5, x2: xb - 6, y1: 0, y2: 0, stroke: mix(C.accent, C.bg, 0.6), "stroke-width": 5, "stroke-linecap": "round" }, g);
        const head = el("path", { d: "", fill: C.accent }, g);
        el("circle", { cx: xb, cy: 0, r: 6, fill: C.bg, stroke: C.muted, "stroke-width": 2.2 }, g);
        const sq = el("rect", { x: xd - 5, y: -5, width: 10, height: 10, fill: C.accent }, g);
        el("text", { x: CD, y: 5, "text-anchor": "end", class: "chart-value" }, g, num(p.dyn));
        el("text", { x: CB, y: 5, "text-anchor": "end", class: "chart-value" }, g, num(p.base));
        el("text", { x: CC, y: 5, "text-anchor": "end", class: "chart-value chart-accent" }, g, num(p.delta));
        const setDyn = (x) => {
          sq.setAttribute("x", x - 5);
          link.setAttribute("x1", x + 5);
          head.setAttribute("d", `M ${x + 6} 0 L ${x + 13} -4.2 L ${x + 13} 4.2 Z`);
          link.style.opacity = Math.abs(xb - x) > 14 ? 1 : 0;
        };
        setDyn(animate ? xb : xd);
        if (animate) tween(700, (t) => setDyn(xb + (xd - xb) * t), 120 + i * 35);
        hoverable(g, tip, () => `<strong>${htmlName(p.name)}</strong> <span class="tip-muted">${p.family}</span><br>Base ${num(p.base)}% <span class="tip-muted">${interval(p.base_ci)}</span><br>Dynamic ${num(p.dyn)}% <span class="tip-muted">${interval(p.dyn_ci)}</span><br><span class="tip-accent">Change ${num(p.delta)} pp</span> <span class="tip-muted">${interval(p.delta_ci)}</span>`,
          () => hit.setAttribute("fill", C.soft), () => hit.setAttribute("fill", "transparent"));
        rows.set(p.id, { g, tag });
      });
      arrange(false);
    }
    function arrange(animated) {
      const list = ordered();
      famLayer.textContent = "";
      list.forEach((p, i) => {
        const r = rows.get(p.id);
        r.g.style.transition = animated && !REDUCE ? "transform .55s cubic-bezier(.3,.7,.2,1)" : "none";
        r.g.style.transform = `translate(0px, ${top + i * rowH + rowH / 2}px)`;
        r.tag.style.opacity = sort === "family" ? 0 : 1;
      });
      if (sort === "family") {
        const pos = new Map(list.map((p, i) => [p.id, top + i * rowH + rowH / 2]));
        familyRules(famLayer, list, (p) => pos.get(p.id), 120, rowH);
      }
      drawnOrder = list;
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 4: paired outcomes (four panels, as in the paper) */
  function chartOutcomes(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const PANELS = [
      { key: "preserved", lines: ["Preserved", "success (1, 1)"], col: "observation", max: 70, ticks: [0, 20, 40, 60] },
      { key: "gained", lines: ["Change-associated", "success (0, 1)"], col: "appearance", max: 4.7, ticks: [0, 2, 4] },
      { key: "regressed", lines: ["Event-associated", "regression (1, 0)"], col: "accent", max: 31, ticks: [0, 10, 20, 30] },
      { key: "failed", lines: ["Persistent", "failure (0, 0)"], col: "path", max: 75, ticks: [0, 20, 40, 60] },
    ];
    const W = 1000, top = 62, rowH = 29, FAM_X = 112, NAME_R = 262, PX0 = 282, GAP = 30, PX1 = 992;
    const PW = (PX1 - PX0 - GAP * 3) / 4;
    const H = top + P.length * rowH + 66;
    const share = (p, k) => 100 * p[k] / 8000;
    function draw(animate) {
      const svg = newSvg(box, W, H, "Paired task outcomes for fifteen policies: preserved success, change-associated success, event-associated regression and persistent failure");
      const yAxis = top + P.length * rowH + 4;
      const scales = PANELS.map((pn, k) => {
        const x0 = PX0 + k * (PW + GAP);
        const X = (v) => x0 + PW * Math.min(v, pn.max) / pn.max;
        const col = C[pn.col];
        pn.lines.forEach((t, j) => el("text", { x: x0, y: 18 + j * 19, class: "chart-panel-title", fill: col }, svg, t));
        pn.ticks.forEach((t) => {
          el("line", { x1: X(t), x2: X(t), y1: top - 6, y2: yAxis, stroke: C.line }, svg);
          el("line", { x1: X(t), x2: X(t), y1: yAxis, y2: yAxis + 5, stroke: C.strong, "stroke-width": 1.2 }, svg);
          el("text", { x: X(t), y: yAxis + 21, "text-anchor": "middle", class: "chart-tick" }, svg, t);
        });
        el("line", { x1: x0, x2: x0 + PW, y1: yAxis, y2: yAxis, stroke: C.strong, "stroke-width": 1.2 }, svg);
        return { X, col, tint: mix(col, C.bg, 0.78), key: pn.key };
      });
      el("text", { x: (PX0 + PX1) / 2, y: H - 12, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Share of the same 8,000 matched pairs (%)");
      familyRules(svg, P, (p) => top + P.indexOf(p) * rowH + rowH / 2, FAM_X, rowH);
      P.forEach((p, i) => {
        const y = top + i * rowH + rowH / 2, g = el("g", { class: "chart-row" }, svg);
        const hit = el("rect", { x: FAM_X + 8, y: y - rowH / 2, width: W - FAM_X - 12, height: rowH, rx: 4, fill: "transparent" }, g);
        svgName(g, p.name, NAME_R, y + 5, { "text-anchor": "end", class: "chart-label" });
        scales.forEach((s, k) => {
          const v = share(p, s.key);
          const bar = el("line", { x1: s.X(0), x2: s.X(0), y1: y, y2: y, stroke: s.tint, "stroke-width": 7 }, g);
          const dot = el("circle", { cx: s.X(0), cy: y, r: 6.5, fill: s.col, stroke: C.bg, "stroke-width": 1.6 }, g);
          const set = (t) => { const x = s.X(v * t); bar.setAttribute("x2", x); dot.setAttribute("cx", x); };
          if (animate) tween(700, set, 100 + i * 30 + k * 90); else set(1);
        });
        const lost = 100 * p.regressed / (p.preserved + p.regressed);
        hoverable(g, tip, () => `<strong>${htmlName(p.name)}</strong> <span class="tip-muted">${p.family}</span><br>`
          + `Preserved success ${thousands(p.preserved)} <span class="tip-muted">(${share(p, "preserved").toFixed(1)}%)</span><br>`
          + `Change-associated success ${thousands(p.gained)} <span class="tip-muted">(${share(p, "gained").toFixed(1)}%)</span><br>`
          + `<span class="tip-accent">Event-associated regression ${thousands(p.regressed)}</span> <span class="tip-muted">(${share(p, "regressed").toFixed(1)}%)</span><br>`
          + `Persistent failure ${thousands(p.failed)} <span class="tip-muted">(${share(p, "failed").toFixed(1)}%)</span><br>`
          + `<span class="tip-muted">${lost.toFixed(1)}% of Base successes fail after the event</span>`,
          () => hit.setAttribute("fill", C.soft), () => hit.setAttribute("fill", "transparent"));
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 5: events */
  function chartEvents(frame) {
    const ctl = frame.querySelector(".chart-controls"), box = frame.querySelector(".chart"), tip = makeTip(frame);
    let pinned = null, hovered = null;
    const chips = document.createElement("div");
    chips.className = "chart-chips";
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Trace one policy across the eight events");
    const lab = document.createElement("span");
    lab.className = "chart-seg-label";
    lab.textContent = "Trace a policy";
    chips.appendChild(lab);
    P.forEach((p) => {
      const b = document.createElement("button");
      b.type = "button";
      b.innerHTML = htmlName(p.name);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => { pinned = pinned === p.id ? null : p.id; chips.querySelectorAll("button").forEach((x, i) => x.setAttribute("aria-pressed", String(P[i].id === pinned))); emphasise(); });
      chips.appendChild(b);
    });
    ctl.appendChild(chips);
    const W = 1000, rowH = 52, top = 48, FAM_X = 150, NAME_R = 330, X0 = 350, X1 = 900, MED = 984, LO = -70, HI = 5;
    const H = top + D.events.length * rowH + 56;
    const X = (v) => X0 + (X1 - X0) * (v - LO) / (HI - LO);
    const jitter = (i) => ((i * 7) % 5 - 2) * 3.4;
    let dots = [], traceLayer;
    const famName = { geometry: "Geometry", observation: "Observation", appearance: "Appearance", path: "Path" };
    function draw(animate) {
      const svg = newSvg(box, W, H, "Paired change in success rate for each event and policy");
      el("text", { x: 20, y: 22, class: "chart-head" }, svg, "Change family");
      el("text", { x: NAME_R, y: 22, "text-anchor": "end", class: "chart-head" }, svg, "Event");
      el("text", { x: MED, y: 22, "text-anchor": "end", class: "chart-head" }, svg, "Median");
      el("circle", { cx: X0 + 12, cy: 17, r: 4.5, fill: C.bg, stroke: C.muted, "stroke-width": 1.6 }, svg);
      el("text", { x: X0 + 22, y: 22, class: "chart-legend" }, svg, "one policy");
      el("path", { d: `M ${X0 + 132} 10 L ${X0 + 139} 17 L ${X0 + 132} 24 L ${X0 + 125} 17 Z`, fill: C.muted }, svg);
      el("text", { x: X0 + 146, y: 22, class: "chart-legend" }, svg, "median and interquartile band");
      el("line", { x1: 12, x2: W - 12, y1: 32, y2: 32, stroke: C.fg, "stroke-width": 1.2 }, svg);
      axisX(svg, X, [-60, -45, -30, -15, 0], top - 6, H - 52, "Paired change in success rate (points)", { zero: true });
      const fams = {};
      D.events.forEach((e, i) => (fams[e.family] = fams[e.family] || []).push(i));
      Object.entries(fams).forEach(([f, idx]) => {
        const y0 = top + idx[0] * rowH + 8, y1 = top + idx[idx.length - 1] * rowH + rowH - 8;
        el("line", { x1: FAM_X, x2: FAM_X, y1: y0, y2: y1, stroke: famColour(f), "stroke-width": 3 }, svg);
        el("text", { x: FAM_X - 10, y: (y0 + y1) / 2 + 5, "text-anchor": "end", class: "chart-family", fill: famColour(f) }, svg, famName[f]);
      });
      traceLayer = el("g", {}, svg);
      dots = [];
      D.events.forEach((e, i) => {
        const y = top + i * rowH + rowH / 2, col = famColour(e.family);
        const vals = P.map((p) => p.events[e.id].delta).slice().sort((a, b) => a - b);
        const med = quartile(vals, 2), q1 = quartile(vals, 1), q3 = quartile(vals, 3);
        el("text", { x: NAME_R, y: y + 5, "text-anchor": "end", class: "chart-label" }, svg, e.label);
        el("line", { x1: X(vals[0]), x2: X(vals[vals.length - 1]), y1: y, y2: y, stroke: col, "stroke-width": 1.2 }, svg);
        el("rect", { x: X(q1), y: y - 9, width: X(q3) - X(q1), height: 18, fill: col, opacity: 0.2, rx: 2 }, svg);
        P.forEach((p, k) => {
          const v = p.events[e.id];
          const c = el("circle", { cx: animate ? X(0) : X(v.delta), cy: y + jitter(k), r: 5, fill: C.bg, stroke: col, "stroke-width": 1.7, class: "chart-dot" }, svg);
          if (animate) tween(800, (t) => c.setAttribute("cx", X(0) + (X(v.delta) - X(0)) * t), 80 + i * 70);
          hoverable(c, tip, () => `<strong>${htmlName(p.name)}</strong> <span class="tip-muted">${p.family}</span><br>${esc(e.label)}<br>Base ${num(v.base)}% → Dynamic ${num(v.dyn)}%<br><span class="tip-accent">Change ${num(v.delta)} pp</span>`,
            () => { hovered = p.id; emphasise(); }, () => { hovered = null; emphasise(); }, false);
          dots.push({ c, p, e, col, x: X(v.delta), y: y + jitter(k) });
        });
        el("path", { d: `M ${X(med)} ${y - 8} L ${X(med) + 7} ${y} L ${X(med)} ${y + 8} L ${X(med) - 7} ${y} Z`, fill: col }, svg);
        el("text", { x: MED, y: y + 5, "text-anchor": "end", class: "chart-value" }, svg, num(med));
      });
      emphasise();
    }
    function quartile(v, k) {
      // the same "exclusive" method as Python's statistics.quantiles(n=4)
      const n = v.length, m = (n + 1) * k / 4, j = Math.floor(m), d = m - j;
      if (j < 1) return v[0];
      if (j >= n) return v[n - 1];
      return v[j - 1] + d * (v[j] - v[j - 1]);
    }
    function emphasise() {
      const focus = hovered || pinned;
      traceLayer.textContent = "";
      dots.forEach((d) => {
        const on = focus && d.p.id === focus;
        d.c.setAttribute("r", on ? 7 : 5);
        d.c.setAttribute("fill", on ? C.accent : C.bg);
        d.c.setAttribute("stroke", on ? C.accent : d.col);
        d.c.style.opacity = focus && !on ? 0.28 : 1;
        if (on) d.c.parentNode.appendChild(d.c);
      });
      if (focus) {
        const pts = dots.filter((d) => d.p.id === focus).map((d) => `${d.x},${d.y}`);
        el("polyline", { points: pts.join(" "), fill: "none", stroke: C.accent, "stroke-width": 1.6, "stroke-dasharray": "4 4", opacity: 0.8 }, traceLayer);
      }
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 6: query cadence */
  function chartCadence(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const order = ["π0.5", "X-VLA", "GR00T N1.7", "Fast-WAM"];
    const W = 1000, H = 330, top = 56, PH = 200, GAP = 34, LEFT = 46;
    const PW = (W - LEFT - 10 - GAP * 3) / 4, QS = [2, 4, 8, 12, 16];
    function draw(animate) {
      const svg = newSvg(box, W, H, "Base and Dynamic success across policy query intervals");
      el("circle", { cx: W - 250, cy: 18, r: 5, fill: C.bg, stroke: C.muted, "stroke-width": 2 }, svg);
      el("text", { x: W - 240, y: 23, class: "chart-legend" }, svg, "Base");
      el("rect", { x: W - 170, y: 13, width: 10, height: 10, fill: C.accent }, svg);
      el("text", { x: W - 154, y: 23, class: "chart-legend" }, svg, "Dynamic (800 Lite pairs)");
      order.forEach((name, k) => {
        const s = D.cadence.find((c) => c.model === name);
        if (!s) return;
        const x0 = LEFT + k * (PW + GAP), X = (q) => x0 + PW * QS.indexOf(q) / (QS.length - 1), Y = (v) => top + PH * (1 - v / 100);
        const g = el("g", {}, svg);
        svgName(g, name, x0 + PW / 2, top - 14, { "text-anchor": "middle", class: "chart-label" });
        [0, 20, 40, 60, 80].forEach((t) => {
          el("line", { x1: x0, x2: x0 + PW, y1: Y(t), y2: Y(t), stroke: C.line }, g);
          if (k === 0) el("text", { x: x0 - 8, y: Y(t) + 4, "text-anchor": "end", class: "chart-tick" }, g, t);
        });
        QS.forEach((q) => el("text", { x: X(q), y: top + PH + 20, "text-anchor": "middle", class: "chart-tick" }, g, q));
        const rows = s.rows;
        const band = rows.map((r) => `${X(r.q)},${Y(r.base)}`).concat(rows.slice().reverse().map((r) => `${X(r.q)},${Y(r.dyn)}`));
        el("polygon", { points: band.join(" "), fill: C.accent, opacity: 0.1 }, g);
        const lineB = el("polyline", { points: rows.map((r) => `${X(r.q)},${Y(r.base)}`).join(" "), fill: "none", stroke: C.muted, "stroke-width": 2 }, g);
        const lineD = el("polyline", { points: rows.map((r) => `${X(r.q)},${Y(r.dyn)}`).join(" "), fill: "none", stroke: C.accent, "stroke-width": 2.2 }, g);
        [lineB, lineD].forEach((ln) => {
          if (!animate || REDUCE) return;
          const len = ln.getTotalLength();
          ln.style.strokeDasharray = len;
          ln.style.strokeDashoffset = len;
          tween(900, (t) => { ln.style.strokeDashoffset = len * (1 - t); if (t === 1) { ln.style.strokeDasharray = ""; ln.style.strokeDashoffset = ""; } }, 150 + k * 120);
        });
        rows.forEach((r) => {
          el("circle", { cx: X(r.q), cy: Y(r.base), r: 4.5, fill: C.bg, stroke: C.muted, "stroke-width": 1.8 }, g);
          el("rect", { x: X(r.q) - 4.5, y: Y(r.dyn) - 4.5, width: 9, height: 9, fill: C.accent }, g);
          const hit = el("rect", { x: X(r.q) - PW / 10, y: top, width: PW / 5, height: PH, fill: "transparent" }, g);
          hoverable(hit, tip, `<strong>${htmlName(name)}</strong>, Q = ${r.q}${r.h !== r.q ? ` (H = ${r.h})` : ""}<br>Base ${num(r.base)}% · Dynamic ${num(r.dyn)}%<br><span class="tip-accent">Gap ${num(r.gap)} pp</span>`);
        });
      });
      el("text", { x: LEFT + (W - LEFT) / 2, y: H - 22, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Actions executed per policy query (Q)");
      el("text", { x: 14, y: top + PH / 2, "text-anchor": "middle", class: "chart-axis-title", transform: `rotate(-90 14 ${top + PH / 2})` }, svg, "Success rate (%)");
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ LLM agents (GPT-6 Astra and GPT-6 Luna in Codex, Claude Opus 5.5 in Claude Code):
     success on all 8,000 pairs next to the two best policies, median minutes per episode, and API cost per pair */
  const policyById = (id) => P.find((p) => p.id === id);
  const ASTRA_AGENT = AGENTS.find((a) => a.id === "GPT-6-Astra-Codex"), OPUS_AGENT = AGENTS.find((a) => a.id === "Claude-Opus-5.5-ClaudeCode"),
    LUNA_AGENT = AGENTS.find((a) => a.id === "GPT-6-Luna-Codex");
  // the narrow panels use short agent labels; tooltips give the full name
  const SHORT = { "GPT-6 Astra": "GPT-6 Astra", "Claude Opus 5.5": "Opus 5.5", "GPT-6 Luna": "GPT-6 Luna" };
  const ASTRA = [
    [policyById("MolmoAct2"), "MolmoAct2", "VLA", "The policy with the highest Dynamic success."],
    [policyById("pi0.5"), "π0.5", "VLA", "π<sub>0.5</sub> on the same 8,000 pairs."],
    [ASTRA_AGENT, "GPT-6 Astra", "(xhigh, Codex)", "Zero-shot in Codex CLI 0.179.0 at xhigh reasoning effort, writing code against a small robot API. The simulator waits while it reasons."],
    [OPUS_AGENT, "Claude Opus 5.5", "(xhigh, Claude Code)", "Zero-shot in Claude Code 2.1.353 at xhigh effort, writing code against the same robot API. The simulator waits while it reasons."],
    [LUNA_AGENT, "GPT-6 Luna", "(xhigh, Codex)", "OpenAI&rsquo;s low-cost model, zero-shot in the same Codex harness (0.179.0) at the same xhigh effort as GPT-6 Astra. It gives up in 81% of its episodes."],
  ].filter((x) => x[0]).map(([p, label, sub, note]) => ({ label, sub, note, agent: !!p.harness, base: p.base, dyn: p.dyn, delta: p.delta, lost: p.regressed, gained: p.gained }));
  const MINUTES = (D.episode_minutes || []).map((m) => {
    const agent = m.family === "LLM agent";
    const short = m.model.split(" (")[0];
    return { label: agent ? (SHORT[short] || short) : m.model, sub: agent ? "(xhigh)" : m.family, full: agent ? m.model : null, agent, minutes: m.minutes };
  });
  const COST = [ASTRA_AGENT, OPUS_AGENT, LUNA_AGENT].filter(Boolean).map((a) => ({ label: SHORT[a.short] || a.short, sub: "(xhigh)", full: a.name, agent: true, cost: a.usd_per_pair, total: a.usd_total }));
  function chartAstra(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const W = 1500, H = 326, top = 78, PH = 186, Y0 = top + PH;
    const PANELS = [
      { kind: "success", title: "Task success (%), all 8,000 pairs", x0: 56, w: 540, items: ASTRA, max: 100, ticks: [0, 20, 40, 60, 80, 100] },
      { kind: "minutes", title: "Median minutes per episode", x0: 660, w: 540, items: MINUTES, max: 12, ticks: [0, 3, 6, 9, 12], fmt: (v) => v.toFixed(v < 1 ? 2 : 1) },
      { kind: "cost", title: "API cost per pair", x0: 1258, w: 232, items: COST, max: 6, ticks: [0, 2, 4, 6], fmt: (v) => "$" + v.toFixed(2) },
    ];
    function draw(animate) {
      const svg = newSvg(box, W, H, "Three LLM agents, Claude Opus 5.5 (xhigh) in Claude Code and GPT-6 Astra and GPT-6 Luna (xhigh) in Codex, compared with policies: Base and Dynamic success on 8,000 pairs, median minutes per episode, and each agent's API cost per pair");
      el("circle", { cx: 70, cy: 17, r: 5, fill: C.bg, stroke: C.muted, "stroke-width": 2 }, svg);
      el("text", { x: 81, y: 22, class: "chart-legend" }, svg, "Base");
      el("rect", { x: 131, y: 12, width: 10, height: 10, fill: C.accent }, svg);
      el("text", { x: 148, y: 22, class: "chart-legend" }, svg, "Dynamic");
      el("rect", { x: 230, y: 12, width: 14, height: 10, rx: 2, fill: C.agentSoft, stroke: C.agent }, svg);
      el("text", { x: 251, y: 22, class: "chart-legend" }, svg, "LLM agent");
      PANELS.forEach((pn, k) => {
        if (!pn.items.length) return;
        const Y = (v) => top + PH * (1 - v / pn.max), slot = pn.w / pn.items.length, xs = (j) => pn.x0 + slot * (j + 0.5);
        el("text", { x: pn.x0 + pn.w / 2, y: top - 24, "text-anchor": "middle", class: "chart-label" }, svg, pn.title);
        pn.items.forEach((a, j) => {
          if (a.agent) el("rect", { x: xs(j) - slot / 2 + 4, y: top - 12, width: slot - 8, height: PH + 62, rx: 6, fill: C.agentSoft }, svg);
        });
        pn.ticks.forEach((t) => {
          el("line", { x1: pn.x0, x2: pn.x0 + pn.w, y1: Y(t), y2: Y(t), stroke: t === 0 ? C.strong : C.line }, svg);
          el("text", { x: pn.x0 - 8, y: Y(t) + 4, "text-anchor": "end", class: "chart-tick" }, svg, t);
        });
        pn.items.forEach((a, j) => {
          const x = xs(j), g = el("g", {}, svg), delay = 150 + k * 160 + j * 140;
          el("rect", { x: x - slot / 2, y: top - 10, width: slot, height: PH + 58, fill: "transparent" }, g);
          svgName(g, a.label, x, Y0 + 22, { "text-anchor": "middle", class: "chart-label" });
          el("text", { x, y: Y0 + 40, "text-anchor": "middle", class: "chart-tick", fill: a.agent ? C.agent : undefined }, g, a.sub);
          if (pn.kind === "success") {
            const band = el("rect", { x: x - 9, y: Y(0), width: 18, height: 0, fill: C.accent, opacity: 0.12 }, g);
            const c = el("circle", { cx: x, cy: Y(0), r: 6, fill: C.bg, stroke: C.muted, "stroke-width": 2.2 }, g);
            const sq = el("rect", { x: x - 5.5, y: Y(0) - 5.5, width: 11, height: 11, fill: C.accent }, g);
            const labs = el("g", {}, g);
            el("text", { x: x - 16, y: Y(a.base) + (a.base >= a.dyn ? -1 : 11), "text-anchor": "end", class: "chart-value", fill: C.muted }, labs, num(a.base));
            el("text", { x: x - 16, y: Y(a.dyn) + (a.base >= a.dyn ? 11 : -1), "text-anchor": "end", class: "chart-value", fill: C.accent }, labs, num(a.dyn));
            el("text", { x: x + 17, y: (Y(a.base) + Y(a.dyn)) / 2 + 5, class: "chart-value chart-strong", fill: C.accent }, labs, num(a.delta));
            const set = (t) => {
              const yb = Y(a.base * t), yd = Y(a.dyn * t);
              c.setAttribute("cy", yb); sq.setAttribute("y", yd - 5.5);
              band.setAttribute("y", Math.min(yb, yd)); band.setAttribute("height", Math.abs(yd - yb));
            };
            if (animate && !REDUCE) { labs.style.opacity = 0; tween(800, set, delay); tween(300, (t) => (labs.style.opacity = t), delay + 780); } else set(1);
            hoverable(g, tip, `<strong>${htmlName(a.label)}</strong> <span class="tip-muted">${esc(a.sub)}, 8,000 pairs</span><br>Base ${num(a.base)}% → Dynamic ${num(a.dyn)}%<br><span class="tip-accent">Change ${num(a.delta)} pp</span> <span class="tip-muted">(${a.lost} lost, ${a.gained} gained)</span><br><span class="tip-muted">${a.note}</span>`);
          } else {
            const v = a[pn.kind];
            const stem = el("line", { x1: x, x2: x, y1: Y(0), y2: Y(0), stroke: a.agent ? C.agent : C.fg, "stroke-width": 2.4 }, g);
            const dot = el("circle", { cx: x, cy: Y(0), r: 6.5, fill: a.agent ? C.agent : C.fg }, g);
            const lab = el("text", { x: x + 12, y: Y(v) - 8, class: "chart-value chart-strong" }, g, pn.fmt(v));
            const set = (t) => { const y = Y(v * t); stem.setAttribute("y1", y); dot.setAttribute("cy", y); };
            if (animate && !REDUCE) { lab.style.opacity = 0; tween(800, set, delay); tween(300, (t) => (lab.style.opacity = t), delay + 780); } else set(1);
            hoverable(g, tip, pn.kind === "minutes"
              ? `<strong>${htmlName(a.full || a.label)}</strong>${a.full ? "" : ` <span class="tip-muted">${esc(a.sub)}</span>`}<br>Median ${pn.fmt(v)} min per episode, start to finish, as run on LIBERO-MAX`
              : `<strong>${htmlName(a.full)}</strong><br>About $${a.cost.toFixed(2)} of API calls per pair; about $${Math.round(a.total / 1000)}k for all 8,000 pairs`);
          }
        });
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 14: camera timing contrasts (as in the paper) */
  function chartCamera(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const models = ["X-VLA", "π0.5", "HiMem-WAM"];
    const W = 1000, headY = 26, ruleY = 40, groupH = 42, rowH = 38, X0 = 236, X1 = 572, CD = 640, CI = 760, CG = 902, CL = 988, LO = -75, HI = 20;
    const yTop = ruleY + 8, yEnd = yTop + models.length * (groupH + 3 * rowH) + 8, H = yEnd + 74;
    const X = (v) => X0 + (X1 - X0) * (v - LO) / (HI - LO);
    const sgn = (v) => (v > 0 ? "+" : v < 0 ? MINUS : "") + Math.abs(v).toFixed(1);
    const style = (s) => (s === "Reset − Base" ? { col: C.muted, shape: "square" } : s === "Mid-task − Base" ? { col: C.fg, shape: "circle" } : { col: C.accent, shape: "diamond" });
    function draw(animate) {
      const svg = newSvg(box, W, H, "Paired differences between the Base, Reset and Mid-task camera conditions for three policies");
      el("text", { x: 14, y: headY, class: "chart-head chart-head-strong" }, svg, "Condition contrast");
      [[CD, "Δ (pp)", "end"], [CI, "95% interval", "middle"], [CG, "Gain", "end"], [CL, "Loss", "end"]].forEach(([x, t, a]) => el("text", { x, y: headY, "text-anchor": a, class: "chart-head chart-head-strong" }, svg, t));
      el("line", { x1: 12, x2: W - 10, y1: ruleY, y2: ruleY, stroke: C.fg, "stroke-width": 1.6 }, svg);
      el("line", { x1: X(0), x2: X(0), y1: yTop, y2: yEnd, stroke: C.strong, "stroke-width": 1.4, "stroke-dasharray": "4 4" }, svg);
      el("line", { x1: X(LO), x2: X(HI), y1: yEnd + 4, y2: yEnd + 4, stroke: C.strong, "stroke-width": 1.4 }, svg);
      [-75, -50, -25, 0, 20].forEach((t) => {
        el("line", { x1: X(t), x2: X(t), y1: yEnd + 4, y2: yEnd + 10, stroke: C.strong, "stroke-width": 1.4 }, svg);
        el("text", { x: X(t), y: yEnd + 29, "text-anchor": "middle", class: "chart-tick" }, svg, (t < 0 ? MINUS : "") + Math.abs(t));
      });
      el("text", { x: (X(LO) + X(HI)) / 2, y: H - 10, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Success-rate difference (pp)");
      let y = yTop;
      models.forEach((m, mi) => {
        if (mi) el("line", { x1: 12, x2: W - 10, y1: y, y2: y, stroke: C.line, "stroke-width": 1.2 }, svg);
        svgName(svg, m, 14, y + 29, { class: "chart-group" + (m === "π0.5" ? "" : " chart-strong") });
        y += groupH;
        D.camera.filter((r) => r.model === m).forEach((r, k) => {
          const yy = y + rowH / 2, st = style(r.contrast), g = el("g", {}, svg);
          const hit = el("rect", { x: 8, y: yy - rowH / 2, width: W - 16, height: rowH, rx: 4, fill: "transparent" }, g);
          el("text", { x: 34, y: yy + 5, class: "chart-label", fill: st.col }, g, r.contrast);
          const ci = el("line", { x1: X(r.delta), x2: X(r.delta), y1: yy, y2: yy, stroke: st.col, "stroke-width": 2.4 }, g);
          const caps = [0, 1].map(() => el("line", { x1: X(r.delta), x2: X(r.delta), y1: yy - 6, y2: yy + 6, stroke: st.col, "stroke-width": 2.4 }, g));
          marker(g, st.shape, X(r.delta), yy, st.col, { r: st.shape === "diamond" ? 8 : st.shape === "square" ? 5.5 : 6 });
          el("text", { x: CD, y: yy + 5, "text-anchor": "end", class: "chart-value", fill: st.col }, g, sgn(r.delta));
          el("text", { x: CI, y: yy + 5, "text-anchor": "middle", class: "chart-value", fill: st.col }, g, `[${sgn(r.lo)}, ${sgn(r.hi)}]`);
          el("text", { x: CG, y: yy + 5, "text-anchor": "end", class: "chart-value" }, g, r.gain);
          el("text", { x: CL, y: yy + 5, "text-anchor": "end", class: "chart-value" }, g, r.loss);
          const set = (t) => {
            const a = X(r.delta) + (X(r.lo) - X(r.delta)) * t, b = X(r.delta) + (X(r.hi) - X(r.delta)) * t;
            ci.setAttribute("x1", a); ci.setAttribute("x2", b);
            caps[0].setAttribute("x1", a); caps[0].setAttribute("x2", a);
            caps[1].setAttribute("x1", b); caps[1].setAttribute("x2", b);
          };
          if (animate) tween(650, set, 200 + (mi * 3 + k) * 70); else set(1);
          hoverable(g, tip, `<strong>${htmlName(m)}</strong> · ${esc(r.contrast)}<br>${sgn(r.delta)} pp <span class="tip-muted">[${sgn(r.lo)}, ${sgn(r.hi)}]</span><br>${r.gain} cases gained and ${r.loss} lost of 1,000`,
            () => hit.setAttribute("fill", C.soft), () => hit.setAttribute("fill", "transparent"));
          y += rowH;
        });
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 15: camera strength (as in the paper) */
  function chartStrength(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const S = {};
    D.strength.forEach((r) => (S[r.condition] = r));
    const LEVELS = [[25, "025"], [50, "05"], [100, "1"]];
    const W = 1000, H = 486, X0 = 120, X1 = 780, top = 98, bottom = 398, LX = 846;
    const X = (v) => X0 + (X1 - X0) * (v - 20) / 85;
    const Y = (v) => top + (bottom - top) * (100 - v) / 104;
    function draw(animate) {
      const svg = newSvg(box, W, H, "X-VLA success at quarter, half and full camera-change strength");
      const grey = mix(C.muted, C.bg, 0.22), b = S.base, full = X1 - X0 + 80, sweep = animate && !REDUCE;
      el("text", { x: X0, y: 36, class: "chart-title" }, svg, "X-VLA camera-shift strength");
      [0, 20, 40, 60, 80, 100].forEach((t) => {
        el("line", { x1: X0, x2: X1, y1: Y(t), y2: Y(t), stroke: C.line }, svg);
        el("text", { x: X0 - 14, y: Y(t) + 5, "text-anchor": "end", class: "chart-tick" }, svg, t);
      });
      el("line", { x1: X0, x2: X1, y1: Y(-4), y2: Y(-4), stroke: C.strong, "stroke-width": 1.4 }, svg);
      LEVELS.forEach(([v]) => {
        el("line", { x1: X(v), x2: X(v), y1: Y(-4), y2: Y(-4) + 7, stroke: C.strong, "stroke-width": 1.4 }, svg);
        el("text", { x: X(v), y: Y(-4) + 28, "text-anchor": "middle", class: "chart-tick" }, svg, v);
      });
      el("text", { x: (X0 + X1) / 2, y: H - 14, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Camera-change strength (%)");
      el("text", { x: 46, y: (top + bottom) / 2, "text-anchor": "middle", class: "chart-axis-title", transform: `rotate(-90 46 ${(top + bottom) / 2})` }, svg, "Task success (%)");
      el("rect", { x: X0, y: Y(b.hi), width: X1 - X0, height: Y(b.lo) - Y(b.hi), fill: C.soft }, svg);
      el("line", { x1: X0, x2: X1, y1: Y(b.pct), y2: Y(b.pct), stroke: C.fg, "stroke-width": 2.4, "stroke-dasharray": "11 7" }, svg);
      const clip = el("clipPath", { id: "lmx-strength-sweep" }, el("defs", {}, svg));
      const cr = el("rect", { x: X0 - 40, y: 0, width: sweep ? 0 : full, height: H }, clip);
      const layer = el("g", { "clip-path": "url(#lmx-strength-sweep)" }, svg);
      [{ key: "reset", col: grey, dash: "8 6", shape: "square" }, { key: "mid", col: C.accent, dash: null, shape: "diamond" }].forEach((s) => {
        const pts = LEVELS.map(([v, k]) => ({ v, r: S[`${s.key}_${k}`] }));
        el("polyline", { points: pts.map((p) => `${X(p.v)},${Y(p.r.pct)}`).join(" "), fill: "none", stroke: s.col, "stroke-width": 2.8, "stroke-dasharray": s.dash }, layer);
        pts.forEach((p) => {
          const x = X(p.v);
          el("line", { x1: x, x2: x, y1: Y(p.r.hi), y2: Y(p.r.lo), stroke: s.col, "stroke-width": 2.2 }, layer);
          [p.r.hi, p.r.lo].forEach((v) => el("line", { x1: x - 6, x2: x + 6, y1: Y(v), y2: Y(v), stroke: s.col, "stroke-width": 2.2 }, layer));
          if (s.shape === "square") marker(layer, "square", x, Y(p.r.pct), s.col, { r: 7, fill: C.bg, stroke: s.col, sw: 2.6 });
          else marker(layer, "diamond", x, Y(p.r.pct), s.col, { r: 9 });
        });
      });
      const labels = el("g", {}, svg), mid = S.mid_1, reset = S.reset_1;
      [[b.pct, X1, Y(b.pct), `Base  ${num(b.pct)}%`, C.fg], [mid.pct, X(100) + 10, Y(mid.pct) - 8, `Mid-task  ${num(mid.pct)}%`, C.accent], [reset.pct, X(100) + 10, Y(reset.pct) + 10, `Reset  ${num(reset.pct)}%`, grey]].forEach(([v, x0, ly, t, col]) => {
        el("line", { x1: x0, x2: LX - 8, y1: Y(v), y2: ly, stroke: col, "stroke-width": 1.3 }, labels);
        el("text", { x: LX, y: ly + 6, class: "chart-label", fill: col }, labels, t);
      });
      if (sweep) {
        labels.style.opacity = 0;
        tween(1200, (t) => cr.setAttribute("width", full * t), 150);
        tween(400, (t) => (labels.style.opacity = t), 1250);
      }
      LEVELS.forEach(([v, k]) => {
        const m = S[`mid_${k}`], r = S[`reset_${k}`];
        const hit = el("rect", { x: X(v) - 42, y: top - 12, width: 84, height: bottom - top + 24, fill: "transparent" }, svg);
        hoverable(hit, tip, `<strong>X-VLA</strong> · strength ${v}%<br><span class="tip-accent">Mid-task ${num(m.pct)}%</span> <span class="tip-muted">[${num(m.lo)}, ${num(m.hi)}]</span><br>Reset ${num(r.pct)}% <span class="tip-muted">[${num(r.lo)}, ${num(r.hi)}]</span><br>Base ${num(b.pct)}% <span class="tip-muted">on the same 1,000 cases</span>`);
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 11: source categories overview */
  function chartSources(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const W = 1000, H = 600, top = 52, rowH = 31, NAME_R = 170, AX0 = 190, AX1 = 430, BX0 = 520, BX1 = 970, BY0 = top, BY1 = 500;
    const XA = (v) => AX0 + (AX1 - AX0) * (v + 31) / 32;
    const XB = (v) => BX0 + (BX1 - BX0) * (v + 1) / 103, YB = (v) => BY0 + (BY1 - BY0) * (5 - v) / 58;
    let focus = null, pts = [], rowsA = [];
    function draw(animate) {
      const svg = newSvg(box, W, H, "Category-macro gaps by source and category-level floor effects");
      el("text", { x: 20, y: 22, class: "chart-head" }, svg, "(a) Category-macro gap by source");
      el("text", { x: BX0, y: 22, class: "chart-head" }, svg, "(b) Near-zero gaps can reflect a low Base floor");
      el("circle", { cx: W / 2 - 120, cy: H - 22, r: 5, fill: C.muted }, svg);
      el("text", { x: W / 2 - 108, y: H - 17, class: "chart-legend" }, svg, "Plus derived");
      el("rect", { x: W / 2 + 20, y: H - 27, width: 10, height: 10, fill: C.observation }, svg);
      el("text", { x: W / 2 + 36, y: H - 17, class: "chart-legend" }, svg, "PRO derived");
      const list = P.slice().sort((a, b) => b.macro.all - a.macro.all);
      [-30, -20, -10, 0].forEach((t) => {
        el("line", { x1: XA(t), x2: XA(t), y1: top - 6, y2: top + list.length * rowH, stroke: t === 0 ? C.strong : C.line }, svg);
        el("text", { x: XA(t), y: top + list.length * rowH + 18, "text-anchor": "middle", class: "chart-tick" }, svg, (t < 0 ? MINUS : "") + Math.abs(t));
      });
      el("text", { x: (AX0 + AX1) / 2, y: top + list.length * rowH + 40, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Dynamic minus Base (points)");
      rowsA = [];
      list.forEach((p, i) => {
        const y = top + i * rowH + rowH / 2, g = el("g", {}, svg);
        const hit = el("rect", { x: 8, y: y - rowH / 2, width: AX1 - 2, height: rowH, rx: 4, fill: "transparent" }, g);
        svgName(g, p.name, NAME_R, y + 5, { "text-anchor": "end", class: "chart-label" + (p.name === "StableVLA" ? " chart-label-new" : "") });
        el("line", { x1: XA(p.macro.plus), x2: XA(p.macro.pro), y1: y, y2: y, stroke: C.line, "stroke-width": 3 }, g);
        el("circle", { cx: XA(p.macro.plus), cy: y, r: 6, fill: C.muted }, g);
        el("rect", { x: XA(p.macro.pro) - 5.5, y: y - 5.5, width: 11, height: 11, fill: C.observation }, g);
        hoverable(g, tip, `<strong>${htmlName(p.name)}</strong><br>Plus categories: ${num(p.macro.plus)} pp<br>PRO categories: ${num(p.macro.pro)} pp<br>All 17 (equal weight): ${num(p.macro.all)} pp`,
          () => { focus = p.id; hit.setAttribute("fill", C.soft); emphasise(); }, () => { focus = null; hit.setAttribute("fill", "transparent"); emphasise(); });
        rowsA.push(g);
      });
      el("rect", { x: XB(-1), y: BY0, width: XB(20) - XB(-1), height: BY1 - BY0, fill: C.soft }, svg);
      el("text", { x: XB(0) + 6, y: BY0 + 18, class: "chart-legend" }, svg, "low Base floor");
      [0, 20, 40, 60, 80, 100].forEach((t) => {
        el("line", { x1: XB(t), x2: XB(t), y1: BY0, y2: BY1, stroke: C.line }, svg);
        el("text", { x: XB(t), y: BY1 + 18, "text-anchor": "middle", class: "chart-tick" }, svg, t);
      });
      [-50, -40, -30, -20, -10, 0].forEach((t) => {
        el("line", { x1: BX0, x2: BX1, y1: YB(t), y2: YB(t), stroke: t === 0 ? C.strong : C.line }, svg);
        el("text", { x: BX0 - 8, y: YB(t) + 4, "text-anchor": "end", class: "chart-tick" }, svg, (t < 0 ? MINUS : "") + Math.abs(t));
      });
      el("text", { x: (BX0 + BX1) / 2, y: BY1 + 40, "text-anchor": "middle", class: "chart-axis-title" }, svg, "Base success within source category (%)");
      pts = [];
      const plus = new Set(D.categories.Plus);
      P.forEach((p) => Object.entries(p.categories).forEach(([cat, v]) => {
        const isPlus = plus.has(cat), x = XB(v.base), y = YB(v.delta);
        const node = isPlus ? el("circle", { cx: x, cy: y, r: 4.5, fill: C.muted }, svg) : el("rect", { x: x - 4, y: y - 4, width: 8, height: 8, fill: C.observation }, svg);
        node.style.opacity = 0.55;
        hoverable(node, tip, `<strong>${htmlName(p.name)}</strong><br>${esc(cat)} <span class="tip-muted">(${isPlus ? "Plus" : "PRO"}, ${v.n} cases)</span><br>Base ${num(v.base)}% → Dynamic ${num(v.dyn)}%<br><span class="tip-accent">Change ${num(v.delta)} pp</span>`,
          () => { focus = p.id; emphasise(); }, () => { focus = null; emphasise(); }, false);
        pts.push({ node, p });
      }));
      if (animate && !REDUCE) pts.forEach((d, i) => { d.node.style.opacity = 0; tween(400, (t) => (d.node.style.opacity = 0.55 * t), 100 + (i % 60) * 8); });
    }
    function emphasise() {
      pts.forEach((d) => {
        const on = focus && d.p.id === focus;
        d.node.style.opacity = focus ? (on ? 1 : 0.12) : 0.55;
        if (on) d.node.parentNode.appendChild(d.node);
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figures 12-13: every source category (paired bars, as in the paper) */
  const HEAD = {
    "Background texture": ["Background", "texture"], "Camera viewpoint": ["Camera", "viewpoint"], "Language instruction": ["Language", "instruction"],
    "Light condition": ["Lighting"], "Object layout": ["Object", "layout"], "Robot initial state": ["Robot", "initial state"], "Sensor noise": ["Sensor", "noise"],
    "Camera angle": ["Camera", "angle"], "Initial pose": ["Initial", "pose"], "Object shape": ["Object", "shape"], "Object texture": ["Object", "texture"],
    "View occlusion": ["View", "occlusion"], "Noise and glare": ["Noise and", "glare"],
  };
  function chartCategoryGrid(source) {
    return function (frame) {
      const box = frame.querySelector(".chart"), tip = makeTip(frame);
      const cats = D.categories[source], n = cats.length;
      const W = 1000, NAME_R = source === "Plus" ? 150 : 140, X0 = NAME_R + 14, cw = (W - X0 - 4) / n;
      const top = 96, rowH = source === "Plus" ? 58 : 54, BH = rowH - 18;
      const H = top + P.length * rowH + 6;
      const bw = Math.min(26, cw * 0.3), gap = Math.max(4, cw * 0.06);
      function draw(animate) {
        const svg = newSvg(box, W, H, `Base and Dynamic success for fifteen policies in the ${n} ${source} source categories`);
        const baseCol = mix(C.observation, C.bg, 0.57), dynCol = mix(C.accent, C.bg, 0.46);
        const lx = W / 2 - 92;
        el("rect", { x: lx, y: 6, width: 28, height: 14, rx: 2, fill: baseCol }, svg);
        el("text", { x: lx + 36, y: 19, class: "chart-legend-strong" }, svg, "Base");
        el("rect", { x: lx + 100, y: 6, width: 28, height: 14, rx: 2, fill: dynCol }, svg);
        el("text", { x: lx + 136, y: 19, class: "chart-legend-strong" }, svg, "Dynamic");
        cats.forEach((c, j) => {
          const lines = HEAD[c] || c.split(" "), cx = X0 + j * cw + cw / 2;
          if (lines.length === 1) el("text", { x: cx, y: 70, "text-anchor": "middle", class: "chart-col-head" }, svg, lines[0]);
          else lines.forEach((t, k) => el("text", { x: cx, y: 60 + k * 19, "text-anchor": "middle", class: "chart-col-head" }, svg, t));
        });
        P.forEach((p, i) => {
          const y0 = top + i * rowH, yb = y0 + rowH - 6;
          svgName(svg, p.name, NAME_R, yb - BH / 2 + 3, { "text-anchor": "end", class: "chart-label" });
          cats.forEach((c, j) => {
            const v = p.categories[c], cx = X0 + j * cw + cw / 2, g = el("g", {}, svg);
            const hit = el("rect", { x: X0 + j * cw + 2, y: y0 + 1, width: cw - 4, height: rowH - 2, rx: 3, fill: "transparent" }, g);
            el("line", { x1: X0 + j * cw + 6, x2: X0 + (j + 1) * cw - 6, y1: yb, y2: yb, stroke: C.strong, "stroke-width": 1.2 }, g);
            const bars = [[v.base, baseCol, cx - gap / 2 - bw], [v.dyn, dynCol, cx + gap / 2]].map(([val, col, x]) => ({
              r: el("rect", { x, y: yb, width: bw, height: 0, fill: col }, g),
              t: el("text", { x: x + bw / 2, y: yb - 3, "text-anchor": "middle", class: "chart-bar-label" }, g, val.toFixed(1)),
              h: BH * val / 100,
            }));
            const set = (k) => bars.forEach((b) => { const h = b.h * k; b.r.setAttribute("y", yb - h); b.r.setAttribute("height", h); b.t.setAttribute("y", yb - h - 3); });
            if (animate) tween(600, set, 60 + i * 26 + j * 14); else set(1);
            hoverable(g, tip, `<strong>${htmlName(p.name)}</strong> · ${esc(c)}<br><span class="tip-muted">${source}, ${v.n} cases</span><br>Base ${num(v.base)}% → Dynamic ${num(v.dyn)}%<br><span class="tip-accent">Change ${num(v.delta)} pp</span>`,
              () => hit.setAttribute("fill", C.soft), () => hit.setAttribute("fill", "transparent"), false);
          });
        });
      }
      return { draw };
    };
  }

  /* ------------------------------------------------------------------ figure 10: coverage diagnostics (as in the paper) */
  function chartMechanism(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const ORDER = ["Cosmos-Policy", "π0.5", "OpenVLA-OFT", "X-VLA", "Xiaomi-Robotics-0", "MolmoAct2", "SmolVLA", "GR00T N1.7", "DM0.5", "StableVLA", "VLA-JEPA", "Fast-WAM", "HiMem-WAM", "Light-WAM", "DiT4DiT"];
    const list = ORDER.map((name) => P.find((p) => p.name === name)).filter(Boolean).concat(P.filter((p) => !ORDER.includes(p.name)));
    const W = 1000, top = 80, rowH = 30, NAME_R = 186, CT = 900, CR = 990;
    const PANELS = [
      { lines: ["(a) Retained", "ratio (%)"], x0: 204, x1: 322, lo: 50, hi: 90, ticks: [50, 70, 90], grid: [70] },
      { lines: ["(b) Conditional", "regression (%)"], x0: 410, x1: 524, lo: 15, hi: 62, ticks: [20, 40, 60], grid: [40] },
      { lines: ["(c) Coverage (%)"], x0: 630, x1: 776, lo: 85, hi: 100, ticks: [85, 90, 95, 100], grid: [90, 95] },
    ];
    const H = top + list.length * rowH + 46;
    function draw(animate) {
      const svg = newSvg(box, W, H, "Retained ratio, conditional regression and trigger and response coverage for fifteen policies");
      const yAxis = top + list.length * rowH + 4;
      PANELS.forEach((pn) => {
        pn.X = (v) => pn.x0 + (pn.x1 - pn.x0) * (v - pn.lo) / (pn.hi - pn.lo);
        pn.lines.forEach((t, j) => el("text", { x: pn.x0 - 6, y: 22 + j * 20, class: "chart-panel-title", fill: C.fg, style: "font-weight:700" }, svg, t));
        pn.grid.forEach((t) => el("line", { x1: pn.X(t), x2: pn.X(t), y1: top - 4, y2: yAxis, stroke: C.line }, svg));
        el("line", { x1: pn.x0 - 8, x2: pn.x1 + 8, y1: yAxis, y2: yAxis, stroke: C.strong, "stroke-width": 1.2 }, svg);
        pn.ticks.forEach((t) => {
          el("line", { x1: pn.X(t), x2: pn.X(t), y1: yAxis, y2: yAxis + 5, stroke: C.strong, "stroke-width": 1.2 }, svg);
          el("text", { x: pn.X(t), y: yAxis + 21, "text-anchor": "middle", class: "chart-tick" }, svg, t);
        });
      });
      el("text", { x: CT, y: top - 18, "text-anchor": "end", class: "chart-head", fill: C.fg }, svg, "Trigger");
      el("text", { x: CR, y: top - 18, "text-anchor": "end", class: "chart-head", fill: C.accent }, svg, "Response");
      const [A, B, Cv] = PANELS;
      list.forEach((p, i) => {
        const y = top + i * rowH + rowH / 2, g = el("g", {}, svg);
        const hit = el("rect", { x: 8, y: y - rowH / 2, width: W - 16, height: rowH, rx: 4, fill: "transparent" }, g);
        svgName(g, p.name, NAME_R, y + 5, { "text-anchor": "end", class: "chart-label" });
        const m1 = marker(g, "circle", A.X(p.retained), y, C.fg, { r: 6 });
        el("text", { x: A.x1 + 50, y: y + 5, "text-anchor": "end", class: "chart-value" }, g, num(p.retained));
        const m2 = marker(g, "diamond", B.X(p.cond_reg), y, C.accent, { r: 7 });
        el("text", { x: B.x1 + 64, y: y + 5, "text-anchor": "end", class: "chart-value", fill: C.accent }, g, num(p.cond_reg));
        const m3 = marker(g, "circle", Cv.X(p.trigger), y - 4, C.fg, { r: 4.5 });
        const m4 = marker(g, "diamond", Cv.X(p.response), y + 4, C.accent, { r: 5.5, fill: C.bg, stroke: C.accent, sw: 1.6 });
        el("text", { x: CT, y: y + 5, "text-anchor": "end", class: "chart-value" }, g, num(p.trigger));
        el("text", { x: CR, y: y + 5, "text-anchor": "end", class: "chart-value", fill: C.accent }, g, num(p.response));
        if (animate && !REDUCE) [[m1, A.x0, A.X(p.retained)], [m2, B.x0, B.X(p.cond_reg)], [m3, Cv.x0, Cv.X(p.trigger)], [m4, Cv.x0, Cv.X(p.response)]].forEach(([m, from, to], k) => {
          m.style.transform = `translateX(${from - to}px)`;
          tween(700, (t) => (m.style.transform = `translateX(${(from - to) * (1 - t)}px)`), 80 + i * 28 + k * 60);
        });
        hoverable(g, tip, `<strong>${htmlName(p.name)}</strong> <span class="tip-muted">${p.family}</span><br>Retained ratio ${num(p.retained)}% <span class="tip-muted">(Dynamic ÷ Base)</span><br><span class="tip-accent">Conditional regression ${num(p.cond_reg)}%</span> <span class="tip-muted">(Base successes lost)</span><br>Trigger ${num(p.trigger)}% · Response ${num(p.response)}%`,
          () => hit.setAttribute("fill", C.soft), () => hit.setAttribute("fill", "transparent"));
      });
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ figure 9: Max and Lite (as in the paper) */
  function chartLite(frame) {
    const box = frame.querySelector(".chart"), tip = makeTip(frame);
    const W = 1000, top = 50, rowH = 39, FAM_X = 116, NAME_R = 282, X0 = 312, X1 = 772, CM = 877, CL = 984, OFF = 8.5;
    const H = top + P.length * rowH + 112;
    const X = (v) => X0 + (X1 - X0) * v / 100;
    function draw(animate) {
      const svg = newSvg(box, W, H, "LIBERO-MAX and LIBERO-MAX Lite: Base to Dynamic success for fifteen policies on each track");
      el("text", { x: 14, y: 24, class: "chart-head" }, svg, "Model");
      el("text", { x: (X0 + X1) / 2, y: 24, "text-anchor": "middle", class: "chart-head" }, svg, "Base to Dynamic, on each track");
      el("text", { x: CM, y: 24, "text-anchor": "end", class: "chart-head", fill: C.accent }, svg, "Max Δ");
      el("text", { x: CL, y: 24, "text-anchor": "end", class: "chart-head", fill: C.observation }, svg, "Lite Δ");
      el("line", { x1: 12, x2: W - 10, y1: 36, y2: 36, stroke: C.fg, "stroke-width": 1.4 }, svg);
      P.forEach((p, i) => { if (i % 2) el("rect", { x: FAM_X + 12, y: top + i * rowH + 1, width: W - FAM_X - 22, height: rowH - 2, rx: 3, fill: C.soft }, svg); });
      axisX(svg, X, [0, 20, 40, 60, 80, 100], top - 6, top + P.length * rowH + 4, "Task success rate (%)");
      familyRules(svg, P, (p) => top + P.indexOf(p) * rowH + rowH / 2, FAM_X, rowH);
      P.forEach((p, i) => {
        const y = top + i * rowH + rowH / 2, L = p.lite, g = el("g", {}, svg);
        const hit = el("rect", { x: FAM_X + 12, y: y - rowH / 2 + 1, width: W - FAM_X - 22, height: rowH - 2, rx: 3, fill: "transparent" }, g);
        svgName(g, p.name, NAME_R, y + 5, { "text-anchor": "end", class: "chart-label" });
        [[-OFF, L.max_base, L.max_dyn, C.accent], [OFF, L.lite_base, L.lite_dyn, C.observation]].forEach(([dy, b, d, col], k) => {
          const yy = y + dy, xb = X(b), xd = X(d);
          const link = el("line", { x1: xb, x2: xb - 6, y1: yy, y2: yy, stroke: mix(col, C.bg, 0.55), "stroke-width": 4 }, g);
          const head = el("path", { d: "", fill: col }, g);
          el("circle", { cx: xb, cy: yy, r: 5.5, fill: C.bg, stroke: col, "stroke-width": 2.2 }, g);
          const sq = el("rect", { x: xb - 4.5, y: yy - 4.5, width: 9, height: 9, fill: col }, g);
          const set = (x) => {
            sq.setAttribute("x", x - 4.5);
            link.setAttribute("x1", x + 4);
            head.setAttribute("d", `M ${x + 5} ${yy} L ${x + 11} ${yy - 3.6} L ${x + 11} ${yy + 3.6} Z`);
            head.style.opacity = link.style.opacity = xb - x > 14 ? 1 : 0;
          };
          set(animate ? xb : xd);
          if (animate) tween(700, (t) => set(xb + (xd - xb) * t), 120 + i * 30 + k * 60);
        });
        el("text", { x: CM, y: y + 5, "text-anchor": "end", class: "chart-value", fill: C.accent }, g, num(L.max_gap));
        el("text", { x: CL, y: y + 5, "text-anchor": "end", class: "chart-value", fill: C.observation }, g, num(L.lite_gap));
        hoverable(g, tip, `<strong>${htmlName(p.name)}</strong><br><span class="tip-accent">Max</span> Base ${num(L.max_base)}% → Dynamic ${num(L.max_dyn)}% (${num(L.max_gap)} pp)<br><span class="tip-lite">Lite</span> Base ${num(L.lite_base)}% → Dynamic ${num(L.lite_dyn)}% (${num(L.lite_gap)} pp)`,
          () => hit.setAttribute("stroke", C.line), () => hit.removeAttribute("stroke"));
      });
      const ly = H - 42;
      let kx = W / 2 - 190;
      [["Max, 8,000 pairs", C.accent], ["Lite, 800 pairs", C.observation]].forEach(([lab, col]) => {
        el("line", { x1: kx + 6, x2: kx + 22, y1: ly, y2: ly, stroke: mix(col, C.bg, 0.55), "stroke-width": 4 }, svg);
        el("circle", { cx: kx + 5, cy: ly, r: 5, fill: C.bg, stroke: col, "stroke-width": 2 }, svg);
        el("rect", { x: kx + 20, y: ly - 4.5, width: 9, height: 9, fill: col }, svg);
        el("text", { x: kx + 38, y: ly + 5, class: "chart-legend", fill: col }, svg, lab);
        kx += 200;
      });
      el("text", { x: W / 2, y: H - 12, "text-anchor": "middle", class: "chart-legend" }, svg, "open circle: Base · filled square: Dynamic");
    }
    return { draw };
  }

  /* ------------------------------------------------------------------ leaderboards: LIBERO-MAX and Lite, ranked by Dynamic success */
  // the track spans 10-100% so that small gaps stay visible; the lowest value on either board (SmolVLA, 15.0) still fits
  const AX_LO = 0, AX_HI = 100, AX_TICKS = [0, 25, 50, 75, 100], pos = (v) => (Math.min(AX_HI, Math.max(AX_LO, v)) - AX_LO) / (AX_HI - AX_LO) * 100;
  function boardRows(track) {
    return P.concat(ADDED, AGENTS).map((p) => (track === "max"
      ? { p, base: p.base, dyn: p.dyn, delta: p.delta, ci: true }
      : { p, base: p.lite.lite_base, dyn: p.lite.lite_dyn, delta: p.lite.lite_gap, ci: false }))
      .sort((a, b) => b.dyn - a.dyn || b.base - a.base);
  }
  const GITHUB_MARK = '<svg class="lb-gh" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>';
  const repoOf = (url) => String(url || "").replace(/^https:\/\/github\.com\//, "");
  // release month "2025-04" -> "Apr 2025"
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const fmtMonth = (ym) => { const [y, m] = String(ym || "").split("-"); return y && m ? `${MONTHS[+m - 1]} ${y}` : ""; };
  function agentParts(p) {
    const [model, rest = ""] = p.name.split(" (");
    const [effort = "", harness = ""] = rest.replace(/\)$/, "").split(", ");
    return [model, effort, harness];
  }
  const familyLabel = (p) => (p.harness && agentParts(p)[2] ? `${p.family} (${agentParts(p)[2]})` : p.family);
  const familyHtml = (p) => esc(familyLabel(p));
  function policyLink(p) {
    // agents are named "Model (effort, Harness)": the effort stays with the model, the harness goes on the family line
    if (p.harness) {
      const [model, effort] = agentParts(p);
      return `<span class="lb-name">${esc(model.replace(/ /g, "\u00a0"))}${effort ? ` <span class="lb-paren">(${esc(effort)})</span>` : ""}</span>`;
    }
    // a parenthesis after a policy name, e.g. "Ora (LIBERO fine-tune)", is set smaller like the agents' effort
    const [model, rest] = p.name.split(" (");
    const nameHtml = htmlName(model) + (rest ? ` <span class="lb-paren">(${esc(rest)}</span>` : "");
    if (!p.code) return `<span class="lb-name">${nameHtml}</span>`;
    // a fine-tune links its own code and, with a second GitHub mark, its base model's code
    const own = `<a class="lb-link" href="${esc(p.code)}" target="_blank" rel="noreferrer" title="${esc(repoOf(p.code))} on GitHub${p.base_model ? " (our LIBERO fine-tune)" : ""}"><span class="lb-name">${nameHtml}</span>${GITHUB_MARK}</a>`;
    if (!p.base_model) return own;
    return `${own}<a class="lb-link lb-link-base" href="${esc(p.base_model.code)}" target="_blank" rel="noreferrer" title="${esc(repoOf(p.base_model.code))} on GitHub (${esc(p.base_model.name)} by ${esc(p.base_model.org)})" aria-label="${esc(p.base_model.name)} by ${esc(p.base_model.org)} on GitHub">${GITHUB_MARK}</a>`;
  }
  function chartBoard(track) {
    return function (frame) {
      const body = frame.querySelector(".lb-body"), foot = frame.querySelector(".lb-foot"), tip = makeTip(frame);
      const rows = boardRows(track), SHOW = 10;
      const otherRank = new Map(boardRows(track === "max" ? "lite" : "max").map((r, i) => [r.p.id, { rank: i + 1, dyn: r.dyn }]));
      const otherName = track === "max" ? "Lite" : "Max";
      function draw(animate) {
        body.textContent = "";
        const scroll = document.createElement("div");
        scroll.className = "lb-scroll";
        scroll.tabIndex = 0;
        scroll.setAttribute("aria-label", `${track === "max" ? "LIBERO-MAX" : "LIBERO-MAX Lite"} leaderboard; scroll for all ${rows.length} policies`);
        const table = document.createElement("table");
        table.className = "lb-table";
        table.innerHTML = `<thead><tr><th scope="col" class="lb-rank">#</th><th scope="col">Policy</th><th scope="col" class="lb-rel">Released</th><th scope="col" class="lb-spark-cell"><span class="lb-axis" style="display:block;position:relative;height:1.3em">${AX_TICKS.map((t, i) => `<span style="position:absolute;left:${pos(t)}%;transform:translateX(${i === 0 ? 0 : i === AX_TICKS.length - 1 ? -100 : -50}%)">${t}</span>`).join("")}</span></th><th scope="col">Dynamic</th><th scope="col">Base</th><th scope="col">Δ</th></tr></thead>`;
        const tb = document.createElement("tbody");
        rows.forEach((r, i) => {
          const tr = document.createElement("tr");
          tr.className = "lb-row" + (i < 3 ? " lb-top" : "") + (r.p.harness ? " lb-agent" : "");
          tr.innerHTML = `<td class="lb-rank">${i + 1}</td><td class="lb-policy">${policyLink(r.p)}<span class="lb-fam">${familyHtml(r.p)}</span></td><td class="lb-rel">${esc(fmtMonth(r.p.released))}</td>`
            + '<td class="lb-spark-cell"><span class="lb-track"><span class="lb-gap"></span><span class="lb-b"></span><span class="lb-d"></span></span></td>'
            + `<td class="lb-dyn">${num(r.dyn)}</td><td class="lb-base">${num(r.base)}</td><td class="lb-delta">${num(r.delta)}</td>`;
          const gap = tr.querySelector(".lb-gap"), b = tr.querySelector(".lb-b"), d = tr.querySelector(".lb-d");
          b.style.left = pos(r.base) + "%";
          const set = (t) => {
            const x = r.base + (r.dyn - r.base) * t;
            d.style.left = pos(x) + "%";
            gap.style.left = pos(x) + "%";
            gap.style.width = Math.max(0, pos(r.base) - pos(x)) + "%";
          };
          if (animate && !REDUCE) {
            set(0);
            tr.style.opacity = 0;
            tr.style.transform = "translateY(6px)";
            tr.style.transition = `opacity .45s ease ${i * 45}ms, transform .45s ease ${i * 45}ms`;
            requestAnimationFrame(() => requestAnimationFrame(() => { tr.style.opacity = 1; tr.style.transform = "none"; }));
            tween(800, set, 250 + i * 45);
          } else set(1);
          const o = otherRank.get(r.p.id);
          const P_ = r.p;
          hoverable(tr, tip, () => `<strong>${htmlName(P_.name)}</strong> <span class="tip-muted">${esc(P_.family)}</span><br>`
            + `Dynamic ${num(r.dyn)}%${r.ci ? ` <span class="tip-muted">${interval(P_.dyn_ci)}</span>` : ""}<br>`
            + `Base ${num(r.base)}%${r.ci ? ` <span class="tip-muted">${interval(P_.base_ci)}</span>` : ""}<br>`
            + `<span class="tip-accent">Change ${num(r.delta)} pp</span>${r.ci ? ` <span class="tip-muted">${interval(P_.delta_ci)}</span>` : ""}`
            + (P_.harness ? `<br><span class="tip-muted">Zero-shot in ${esc(P_.harness)} at ${esc(P_.effort)} effort. The simulator waits while it reasons (median ${num(P_.minutes_per_episode)} min per episode).</span>` : "")
            + (P_.base_model ? `<br><span class="tip-muted">Our LIBERO fine-tune of ${esc(P_.base_model.org)}&rsquo;s ${esc(P_.base_model.name)} (github.com/${esc(repoOf(P_.base_model.code))})</span>` : "")
            + (P_.released ? `<br><span class="tip-muted">Released ${esc(fmtMonth(P_.released))} (${esc(P_.released_src)})</span>` : "")
            + (o ? `<br><span class="tip-muted">${otherName}: rank ${o.rank}, ${num(o.dyn)}% Dynamic</span>` : "")
            + (P_.code ? `<br><span class="tip-muted">Code: github.com/${esc(repoOf(P_.code))}${P_.base_model ? ` (fine-tune), github.com/${esc(repoOf(P_.base_model.code))} (${esc(P_.base_model.name)})` : ""}</span>` : ""), null, null, false);
          tb.appendChild(tr);
        });
        table.appendChild(tb);
        scroll.appendChild(table);
        body.appendChild(scroll);
        // show exactly the first ten rows; the rest scroll inside the card
        const last = tb.rows[Math.min(SHOW, rows.length) - 1];
        if (last && rows.length > SHOW && frame.offsetParent) scroll.style.maxHeight = last.offsetTop + last.offsetHeight + 1 + "px";   // offsets ignore the entry animation
        if (foot) foot.textContent = rows.length > SHOW ? `Top ${SHOW} of ${rows.length} shown; scroll for the rest.` : `${rows.length} policies.`;
      }
      return { draw };
    };
  }

  /* ------------------------------------------------------------------ wiring */
  const BUILDERS = {
    gap: chartGap, outcomes: chartOutcomes, astra: chartAstra, events: chartEvents, cadence: chartCadence, camera: chartCamera, strength: chartStrength,
    sources: chartSources, "categories-plus": chartCategoryGrid("Plus"), "categories-pro": chartCategoryGrid("PRO"), mechanism: chartMechanism, lite: chartLite,
    "board-max": chartBoard("max"), "board-lite": chartBoard("lite"),
  };
  const charts = [];
  readColours();
  document.querySelectorAll(".chart-frame[data-chart]").forEach((frame) => {
    const make = BUILDERS[frame.dataset.chart];
    if (!make) return;
    frame.classList.add("chart-ready");
    const c = make(frame);
    const entry = { c, frame, revealed: false };
    charts.push(entry);
    if (REDUCE || !("IntersectionObserver" in window)) { entry.revealed = true; c.draw(false); return; }
    c.draw(false);
    const io = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      io.disconnect();
      if (entry.revealed) return;   // already drawn by the leaderboard switch
      entry.revealed = true;
      c.draw(true);
    }, { threshold: 0.2 });
    io.observe(frame);
  });
  // leaderboard: one board at a time (LIBERO-MAX or Lite), chosen with the switch above it
  const boardSwitch = document.querySelector(".lb-switch");
  if (boardSwitch) boardSwitch.addEventListener("click", (ev) => {
    const btn = ev.target.closest("button[data-board]");
    if (!btn) return;
    boardSwitch.querySelectorAll("button[data-board]").forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    charts.forEach((e) => {
      if (!e.frame.dataset.board) return;
      const show = e.frame.dataset.board === btn.dataset.board;
      if (e.frame.hidden === !show) return;
      e.frame.hidden = !show;
      if (show) { const animate = !REDUCE && !e.revealed; e.revealed = true; e.c.draw(animate); }
    });
  });
  const redraw = () => { readColours(); charts.forEach((e) => { if (!e.frame.hidden) e.c.draw(false); }); };
  try { window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redraw); } catch (e) { /* older browsers */ }
  try { new MutationObserver(redraw).observe(root, { attributes: true, attributeFilter: ["data-theme"] }); } catch (e) { /* optional */ }
})();
