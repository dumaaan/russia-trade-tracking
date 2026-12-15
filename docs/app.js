(function () {
  "use strict";

  const D = window.CHPL_DATA;
  const YEARS = D.years;
  const SVGNS = "http://www.w3.org/2000/svg";
  const tip = document.getElementById("tooltip");

  const FLOW = {
    eu: { label: (c) => `EU-27 exports to ${c}`, short: "From the EU", color: "--flow-eu" },
    ru: { label: (c) => `${c} exports to Russia`, short: "To Russia", color: "--flow-ru" },
    mi: { label: (c) => `${c} imports from EU-27 (recorded)`, short: "Recorded imports from EU", color: "--flow-eu" },
  };
  const COUNTRY = {
    Kazakhstan: { color: "--kz", marker: "circle" },
    Kyrgyzstan: { color: "--kg", marker: "square" },
    Uzbekistan: { color: "--uz", marker: "triangle" },
  };
  const TIER_NAMES = {
    "1": "Tier 1: integrated circuits",
    "2": "Tier 2: communication, navigation, capacitors",
    "3A": "Tier 3.A: discrete parts, connectors, cameras",
    "3B": "Tier 3.B: bearings, optics, aircraft parts",
    "4A": "Tier 4.A: electronics production and testing",
    "4B": "Tier 4.B: CNC machine tools",
  };
  const chplByCode = Object.fromEntries(D.chpl.map((r) => [r.hs6, r]));
  // What the goods are and what they are used for. Sources: the EU's List of Common High Priority
  // Items (version of February 2024) for the tiers; Regulation (EU) 2026/506, recital 34, for the two
  // codes in the first anti-circumvention ban.
  const SRC_CHPL = "Source: EU List of Common High Priority Items, Feb 2024";
  const SRC_BAN = "Source: Regulation (EU) 2026/506, recital 34";
  const TIER_NOTE = {
    "1": "Integrated circuits (microelectronics). The list's items were found in Russian weapons used in Ukraine, such as the Kalibr and Kh-101 cruise missiles, the Orlan-10 drone and the Ka-52 helicopter.",
    "2": "Electronics for wireless communication, satellite-based radio navigation, and passive components.",
    "3A": "Discrete electronic components, electrical plugs and connectors, navigation equipment and digital cameras.",
    "3B": "Mechanical and non-electronic components, such as bearings and optical components.",
    "4A": "Manufacturing equipment for producing and quality-testing electronic components and circuits.",
    "4B": "CNC machine tools for working metal, and their parts.",
  };
  const CODE_NOTE = {
    "845710": "Machining centres produce the high-precision metal components essential for military production.",
    "851762": "Used, among other things, for field communication networks and drone telemetry.",
  };
  const noteFor = (code) => {
    const info = chplByCode[code] || {};
    return CODE_NOTE[code] ? [CODE_NOTE[code], SRC_BAN] : TIER_NOTE[info.tier] ? [TIER_NOTE[info.tier], SRC_CHPL] : null;
  };
  const fmtCode = (c) => c.replace(/^(\d{4})(\d{2})$/, "$1.$2");

  // ---------- state (filters at the top apply to every chart) ----------
  const state = {
    basket: "all", currency: "USD", prices: "real", baseline: "avg",
    flowsCountry: "Kazakhstan", goodsCountry: "Kazakhstan", goodsFlow: "ru",
    routeYear: YEARS[YEARS.length - 1], tiersCountry: "Kazakhstan", banGoods: "banned", uvYear: YEARS[YEARS.length - 1], xpCode: "851762", memDest: "all",
  };

  // ---------- data ----------
  const avail = {};
  for (const a of D.availability) avail[`${a.flow}|${a.country}|${a.year}`] = a;
  const isAvail = (f, c, y) => !!(avail[`${f}|${c}|${y}`] || {}).available;

  function inBasket(code, basket) {
    if (D.excluded.includes(code)) return false;
    if (basket === "all") return true;
    if (basket === "art12f") return D.art12f.includes(code);
    return (chplByCode[code] || {}).tier === basket;
  }
  // Price indices, annual averages, for "2025 prices".
  // USD: US CPI-U, all items (BLS series CUUR0000SA0, via FRED CPIAUCNS); 2025 is the mean of 11 months,
  // because BLS published no October 2025 figure. EUR: euro-area HICP, all items (Eurostat prc_hicp_aind, EA).
  const PRICE_INDEX = {
    USD: { 2019: 255.657, 2020: 258.811, 2021: 270.97, 2022: 292.655, 2023: 304.702, 2024: 313.689, 2025: 321.943 },
    EUR: { 2019: 104.8, 2020: 105.06, 2021: 107.78, 2022: 116.82, 2023: 123.15, 2024: 126.07, 2025: 128.75 },
  };
  const REF_YEAR = 2025;
  const deflate = (v, year, currency) => {
    const P = PRICE_INDEX[currency];
    return P[year] && P[REF_YEAR] ? (v * P[REF_YEAR]) / P[year] : v;
  };
  const conv = (usdM, year) => {
    const v = state.currency === "EUR" ? usdM / D.fx[String(year)] : usdM;
    return state.prices === "real" ? deflate(v, year, state.currency) : v;
  };
  const priceLabel = () => (state.prices === "real" ? `${REF_YEAR} ${state.currency === "EUR" ? "euros" : "US dollars"}` : `current ${state.currency === "EUR" ? "euros" : "US dollars"}`);
  // A multiple of a tiny pre-war value says nothing about size (×3,000 from $0.0M), so a base below
  // this (millions a year) gets no multiple. The ban table uses the same rule a month.
  const MIN_BASE = 0.5;
  const MIN_BASE_MONTH = 50000;

  // Values per year for one flow and country, in millions of the chosen currency.
  // null = the source has no data for that year.
  function series(flow, country, basket = state.basket, raw = false) {
    const sum = Object.fromEntries(YEARS.map((y) => [y, 0]));
    for (const r of D.codes) {
      if (r[0] === flow && r[1] === country && inBasket(r[3], basket) && r[4] != null) sum[r[2]] += r[4];
    }
    return YEARS.map((y) => (isAvail(flow, country, y) ? (raw ? sum[y] : conv(sum[y], y)) : null));
  }
  function baseOf(vals, mode = state.baseline) {
    const pick = mode === "avg" ? D.baselineYears : [2021];
    const v = pick.map((y) => vals[YEARS.indexOf(y)]).filter((x) => x != null);
    if (!v.length) return null;
    const m = v.reduce((a, b) => a + b, 0) / v.length;
    return m > 0 ? m : null;
  }
  // The pre-war value, or null when it is too small to divide by.
  const usableBase = (vals, mode) => { const b = baseOf(vals, mode); return b != null && b >= MIN_BASE ? b : null; };
  const rawBase = (vals, mode = state.baseline) => { const v = (mode === "avg" ? D.baselineYears : [2021]).map((y) => vals[YEARS.indexOf(y)]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const smallBaseNote = (vals) => `pre-war base ${fmtMoney(rawBase(vals) || 0)} a year, too small for a multiple`;
  const baseLabel = (mode = state.baseline) => (mode === "avg" ? "2019–21 average" : "2021");
  const indexOf = (vals, mode) => { const b = usableBase(vals, mode); return vals.map((v) => (v == null || b == null ? null : (100 * v) / b)); };
  const basketLabel = () => (state.basket === "all" ? "All 49 codes" : state.basket === "art12f" ? "The two EU-ban codes (8457.10, 8517.62)" : TIER_NAMES[state.basket]);
  const basketPhrase = () => (state.basket === "all" ? "all 49 codes" : state.basket === "art12f" ? "the two EU-ban codes" : TIER_NAMES[state.basket].replace(/^Tier ([^:]+): (.*)$/, "tier $1 goods ($2)"));
  const cur = () => (state.currency === "EUR" ? "€" : "$");

  // ---------- helpers ----------
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const el = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  };
  const h = (tag, props = {}, kids = []) => {
    const n = document.createElement(tag);
    for (const k in props) {
      if (k === "text") n.textContent = props[k];
      else if (k === "style") Object.assign(n.style, props[k]);
      else n.setAttribute(k, props[k]);
    }
    for (const c of [].concat(kids)) if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    return n;
  };
  const fmtM = (v) => (v == null ? "no data" : v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const fmtMoney = (v) => (v == null ? "no data" : v >= 1000 ? `${cur()}${(v / 1000).toFixed(v >= 10000 ? 1 : 2)}bn` : `${cur()}${fmtM(v)}M`);
  const fmtIdx = (v) => (v == null ? "—" : Math.round(v).toLocaleString("en-US"));
  const fmtPct = (v) => (v == null ? "—" : `${Math.round(v)}%`);
  // The war-time peak (2022 onwards): its index in YEARS, or -1.
  const peakOf = (vals) => { let p = -1; vals.forEach((v, i) => { if (v != null && YEARS[i] >= 2022 && (p < 0 || v > vals[p])) p = i; }); return p; };
  const fmtX = (v) => (v == null ? "—" : `×${v >= 10 ? v.toFixed(0) : v.toFixed(1)}`);
  // Words for prose: headlines and findings say a change the way a person would ("nearly quadrupled",
  // "halved", "rose by about 60%"); the × multiples stay in tables and on axes.
  const NUMW = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
  const round10 = (v) => Math.max(10, Math.round(v / 10) * 10);
  // m = new / old. Past tense, fits after a subject: "EU exports to Kazakhstan doubled".
  const grew = (m) => {
    if (m == null || !isFinite(m)) return "changed";
    if (m >= 1.9) {
      const k = Math.round(m);
      const base = k === 2 ? "doubled" : k === 3 ? "tripled" : k === 4 ? "quadrupled" : `grew ${k <= 12 ? NUMW[k] : k}-fold`;
      const nearly = m < k - 0.05, more = m > k + 0.05;
      if (k >= 5 && (nearly || more)) return `grew about ${k <= 12 ? NUMW[k] : k}-fold`;
      return nearly ? `nearly ${base}` : more ? `more than ${base}` : base;
    }
    if (m >= 1.1) return `rose by about ${round10((m - 1) * 100)}%`;
    if (m > 0.9) return "held steady";
    if (m >= 0.45 && m <= 0.55) return "halved";
    if (m < 0.1) return "almost stopped";
    if (m < 0.25) return "fell by more than three quarters";
    if (m < 0.334) return "fell by more than two thirds";
    if (m < 0.45) return "fell by more than half";
    return `fell by about ${round10((1 - m) * 100)}%`;
  };
  // Plain nouns for the tiers, for headlines.
  const TIER_NOUN = { "1": "chips", "2": "radio and navigation gear", "3A": "electronic parts and cameras", "3B": "bearings and optics", "4A": "chip-making and test equipment", "4B": "machine tools" };
  const capW = (t) => t.replace(/^./, (x) => x.toUpperCase());
  const timesW = (n) => (n === 1 ? "once" : n === 2 ? "twice" : `${n <= 12 ? NUMW[n] : n} times`);
  // A share (0–1) in words: "a third", "about a quarter", "71%".
  const shareW = (f) => {
    if (f == null) return "—";
    const F = [[0.2, "a fifth"], [0.25, "a quarter"], [1 / 3, "a third"], [0.5, "half"], [2 / 3, "two thirds"], [0.75, "three quarters"]];
    for (const [v, w] of F) { if (Math.abs(f - v) < 0.01) return w; if (Math.abs(f - v) < 0.03) return `about ${w}`; }
    return `${Math.round(100 * f)}%`;
  };
  // r = growth of A over growth of B: "about 70% faster than", "less than half as fast as".
  const pace = (r) => {
    if (r == null) return "—";
    if (r >= 1.9) return `about ${Math.round(r) <= 12 ? NUMW[Math.round(r)] : Math.round(r)} times as fast as`;
    if (r >= 1.1) return `about ${round10((r - 1) * 100)}% faster than`;
    if (r > 0.9) return "about as fast as";
    if (r < 0.25) return "less than a quarter as fast as";
    if (r < 0.5) return "less than half as fast as";
    return `about ${round10((1 - r) * 100)}% slower than`;
  };

  function niceTicks(max, n = 5) {
    if (!(max > 0)) return [0, 1];
    const raw = max / n;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const ticks = [];
    for (let v = 0; v <= max + step * 0.001; v += step) ticks.push(+v.toFixed(10));
    if (ticks[ticks.length - 1] < max) ticks.push(ticks[ticks.length - 1] + step);
    return ticks;
  }
  function logTicks(min, max) {
    const out = [];
    for (let p = Math.floor(Math.log10(min)) - 1; p <= Math.ceil(Math.log10(max)); p++) {
      for (const m of [1, 2, 5]) {
        const v = m * Math.pow(10, p);
        if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
      }
    }
    return out.length > 8 ? out.filter(isPow10) : out;
  }
  // 0.01, 0.1, 1, 10, 100 ... (a string test such as /^1/ misses 0.1 and below)
  function isPow10(v) { const l = Math.log10(v); return Math.abs(l - Math.round(l)) < 1e-9; }

  function showTip(x, y, title, rows, note) {
    tip.replaceChildren(h("div", { class: "t", text: title }));
    for (const r of rows) {
      tip.appendChild(h("div", { class: "r" }, [
        h("i", { style: { background: r.color } }),
        h("b", { text: r.value }),
        h("span", { text: r.label }),
      ]));
    }
    if (note) for (const line of [].concat(note)) tip.appendChild(h("div", { class: "n", text: line }));
    tip.hidden = false;
    const w = tip.offsetWidth, ht = tip.offsetHeight;
    let left = x + 14, top = y - ht - 10;
    if (left + w > window.innerWidth - 8) left = x - w - 14;
    if (left < 8) left = 8;
    if (top < 8) top = y + 16;
    tip.style.left = left + "px";
    tip.style.top = top + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  function legend(container, items) {
    container.replaceChildren(...items.map((it) =>
      h("span", {}, [h("i", { class: it.marker === "square" ? "sq" : "", style: { background: css(it.color) } }), it.label])
    ));
  }
  function table(container, head, rows) {
    const t = h("table", {}, [
      h("thead", {}, h("tr", {}, head.map((c) => h("th", { text: c })))),
      h("tbody", {}, rows.map((r) => h("tr", {}, r.map((c) => h("td", { text: c }))))),
    ]);
    container.replaceChildren(h("div", { class: "table-wrap" }, t));
  }

  // Position of a date on the year axis. A year's point sits in the middle of that year.
  function datePos(iso) {
    const d = new Date(iso + "T00:00:00Z");
    const y = d.getUTCFullYear();
    const start = Date.UTC(y, 0, 1), end = Date.UTC(y + 1, 0, 1);
    return YEARS.indexOf(y) - 0.5 + (d - start) / (end - start) + (YEARS.indexOf(y) < 0 ? NaN : 0);
  }
  function eventsFor(country) {
    return D.events.filter((e) => !e.country || e.country === country).map((e, i) => ({ ...e, n: i + 1, pos: datePos(e.date) }));
  }

  // ---------- line chart ----------
  // opts: { series:[{label,color,values,marker}], fmt, tickFmt, log, baseline, events, aria }
  function lineChart(container, opts) {
    const W = container.clientWidth, H = container.clientHeight;
    if (W < 120 || H < 80) return; // not laid out yet; the resize handler draws it later
    const small = W < 420;
    const right = opts.endNames ? (small ? 96 : 132) : (small ? 48 : 60);
    const m = { top: opts.events ? 52 : 22, right, bottom: 26, left: small ? 42 : 52 };
    const iw = W - m.left - m.right, ih = H - m.top - m.bottom;
    const all = opts.series.flatMap((s) => s.values).filter((v) => v != null && (opts.log ? v > 0 : true));
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": opts.aria || "" });
    if (!all.length) {
      const t = el("text", { x: W / 2, y: H / 2, "text-anchor": "middle" }, svg);
      t.textContent = "No data for this selection";
      container.replaceChildren(svg);
      return;
    }

    let y, ticks;
    if (opts.log) {
      const lo = opts.domain ? opts.domain[0] : Math.min(...all, opts.baseline || Infinity) * 0.8;
      const hi = opts.domain ? opts.domain[1] : Math.max(...all, opts.baseline || 0) * 1.15;
      ticks = logTicks(lo, hi);
      // fewer ticks when asked, but never fewer than two (a scale needs two marks)
      if (opts.tickFilter && ticks.filter(opts.tickFilter).length >= 2) ticks = ticks.filter(opts.tickFilter);
      const l0 = Math.log10(lo), l1 = Math.log10(hi);
      y = (v) => m.top + ih - ((Math.log10(Math.max(v, lo)) - l0) / (l1 - l0)) * ih;
    } else {
      ticks = niceTicks((opts.ymax != null ? opts.ymax : Math.max(...all, ...(opts.refs || []).map((r) => r.value || 0))) * 1.05, opts.tickCount || 5);
      const top = ticks[ticks.length - 1];
      y = (v) => m.top + ih - (v / top) * ih;
    }
    const x = (i) => m.left + (iw * i) / (YEARS.length - 1);
    const surface = css("--surface-1");

    const topTick = Math.max(...ticks);
    for (const t of ticks) {
      el("line", { x1: m.left, x2: W - m.right + 8, y1: y(t), y2: y(t), stroke: css("--grid"), "stroke-width": 1 }, svg);
      const lab = el("text", { x: m.left - 8, y: y(t) + 4, "text-anchor": "end" }, svg);
      // the unit rides on the top tick only, so it reads left to right and is said once
      lab.textContent = t === topTick && opts.topTickFmt ? opts.topTickFmt(t) : opts.tickFmt ? opts.tickFmt(t) : t.toLocaleString("en-US");
    }
    // Reference lines (e.g. a pre-war level), thin and dashed, labelled at the right.
    for (const r of opts.refs || []) {
      if (r.value == null) continue;
      el("line", { x1: m.left, x2: W - m.right + 8, y1: y(r.value), y2: y(r.value), stroke: css(r.color), "stroke-width": 1.25, "stroke-dasharray": "1 3", "stroke-opacity": r.opacity || 0.9 }, svg);
      if (r.label) { const t = el("text", { x: m.left + 4, y: y(r.value) + (r.below ? 13 : -5), class: "ref-lbl" }, svg); t.textContent = r.label; }
    }
    if (opts.baseline) {
      el("line", { x1: m.left, x2: W - m.right + 8, y1: y(opts.baseline), y2: y(opts.baseline), stroke: css("--axis"), "stroke-width": 1 }, svg);
    }
    YEARS.forEach((yr, i) => {
      const t = el("text", { x: x(i), y: H - 6, "text-anchor": "middle" }, svg);
      t.textContent = small && i > 0 ? "’" + String(yr).slice(2) : yr;
    });

    // Event marks: numbered, explained in the list under the chart.
    if (opts.events) {
      const rowsEnd = [];
      for (const e of opts.events) {
        if (!(e.pos >= -0.5 && e.pos <= YEARS.length - 0.5)) continue;
        const ex = x(e.pos);
        // the first label row that is free at this x
        const label = e.short || e.label;
        const wEst = label.length * 6.2 + 6;
        let row = rowsEnd.findIndex((end) => end < ex - 2);
        if (row < 0) { row = rowsEnd.length; rowsEnd.push(0); }
        rowsEnd[row] = ex + wEst;
        const ly = m.top - 40 + row * 13;
        el("line", { x1: ex, x2: ex, y1: ly - 9, y2: m.top + ih, stroke: css("--axis"), "stroke-dasharray": "3 3" }, svg);
        const t = el("text", { x: ex + 3, y: ly, class: "ev-lbl" }, svg);
        t.textContent = label;
      }
    } else {
      const ex = x(datePos("2022-02-24"));
      el("line", { x1: ex, x2: ex, y1: m.top - 6, y2: m.top + ih, stroke: css("--axis"), "stroke-dasharray": "3 3" }, svg);
    }

    const ends = [];
    for (const s of opts.series) {
      const col = css(s.color);
      let d = "", pen = false;
      s.values.forEach((v, i) => {
        if (v == null || (opts.log && v <= 0)) { pen = false; return; }
        d += `${pen ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        pen = true;
      });
      const pa = el("path", { d, fill: "none", stroke: col, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
      if (s.dash) pa.setAttribute("stroke-dasharray", s.dash);
      if (s.tint) pa.setAttribute("stroke-opacity", s.tint);
      const mo = s.tint ? { "fill-opacity": Math.min(1, s.tint + 0.25) } : {};
      s.values.forEach((v, i) => {
        if (v == null || (opts.log && v <= 0)) return;
        if (s.marker === "square") el("rect", { x: x(i) - 4, y: y(v) - 4, width: 8, height: 8, rx: 1, fill: col, stroke: surface, "stroke-width": 2, "paint-order": "stroke", ...mo }, svg);
        else if (s.marker === "triangle") el("path", { d: `M${x(i)},${y(v) - 5.5}L${x(i) + 5},${y(v) + 3.5}L${x(i) - 5},${y(v) + 3.5}Z`, fill: col, stroke: surface, "stroke-width": 2, "paint-order": "stroke", ...mo }, svg);
        else el("circle", { cx: x(i), cy: y(v), r: 4, fill: col, stroke: surface, "stroke-width": 2, "paint-order": "stroke", ...mo }, svg);
      });
      let li = s.values.length - 1;
      while (li >= 0 && (s.values[li] == null || (opts.log && s.values[li] <= 0))) li--;
      if (li >= 0) ends.push({ x: x(li), y: y(s.values[li]), text: opts.fmt(s.values[li]), name: s.endName || s.label });
    }
    // A note inside each gap of a line (missing years), and labels on chosen points.
    for (const s of opts.series) {
      const v = s.values;
      if (s.gapNote) {
        for (let a = 1; a < v.length; a++) {
          if (v[a] != null || v[a - 1] == null) continue;
          let b = a;
          while (b < v.length && v[b] == null) b++;
          const right = b < v.length ? v[b] : null;
          // in the gap; or at the foot of the plot when another line runs through the gap
          const yy = opts.gapAtFoot ? m.top + ih + 2 : right != null ? (y(v[a - 1]) + y(right)) / 2 : y(v[a - 1]);
          const t = el("text", { x: x((a + b - 1) / 2), y: yy - 8, "text-anchor": "middle", class: "gap-note" }, svg);
          t.textContent = s.gapNote;
          a = b;
        }
      }
      for (const L of s.labels || []) {
        if (v[L.i] == null) continue;
        const t = el("text", { x: x(L.i), y: y(v[L.i]) + (L.below ? 18 : -10), "text-anchor": "middle", class: "pt-lbl" }, svg);
        t.textContent = L.text;
      }
    }
    ends.sort((a, b) => a.y - b.y);
    const step = opts.endNames ? 32 : 16;
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < step) ends[i].y = ends[i - 1].y + step;
    // keep the last label above the year axis
    const maxY = m.top + ih - (opts.endNames ? 16 : 2);
    for (let i = ends.length - 1; i >= 0; i--) ends[i].y = Math.min(ends[i].y, maxY - (ends.length - 1 - i) * step);
    for (const e of ends) {
      // Direct label: the value, and (when named) the series name under it. Text in ink, not series colour.
      const t = el("text", { x: e.x + 9, y: e.y + (opts.endNames ? 0 : 4), class: "end" }, svg);
      t.textContent = e.text;
      if (opts.endNames) {
        const n = el("text", { x: e.x + 9, y: e.y + 14, class: "end-name" }, svg);
        n.textContent = e.name;
      }
    }

    const cross = el("line", { y1: m.top - 6, y2: m.top + ih, stroke: css("--text-muted"), "stroke-width": 1, visibility: "hidden" }, svg);
    const hit = el("rect", { x: m.left - 12, y: 0, width: iw + 24, height: H, fill: "transparent", tabindex: 0 }, svg);
    let curI = -1;
    const at = (i, cx, cy) => {
      curI = i;
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i));
      cross.setAttribute("visibility", "visible");
      const rows = opts.series
        .map((s) => ({ color: css(s.color), value: opts.fmt(s.values[i]), label: s.label, raw: s.values[i] == null ? -Infinity : s.values[i] }))
        .sort((a, b) => b.raw - a.raw);
      showTip(cx, cy, String(YEARS[i]), rows);
    };
    hit.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect();
      const px = ((e.clientX - r.left) / r.width) * W;
      at(Math.max(0, Math.min(YEARS.length - 1, Math.round(((px - m.left) / iw) * (YEARS.length - 1)))), e.clientX, e.clientY);
    });
    const leave = () => { cross.setAttribute("visibility", "hidden"); hideTip(); curI = -1; };
    hit.addEventListener("pointerleave", leave);
    hit.addEventListener("blur", leave);
    const focusAt = (i) => { const r = svg.getBoundingClientRect(); at(i, r.left + (x(i) / W) * r.width, r.top + r.height * 0.3); };
    hit.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      focusAt(curI < 0 ? YEARS.length - 1 : Math.max(0, Math.min(YEARS.length - 1, curI + (e.key === "ArrowRight" ? 1 : -1))));
    });
    hit.addEventListener("focus", () => focusAt(YEARS.length - 1));
    container.replaceChildren(svg);
  }

  // ---------- controls ----------
  function seg(container, options, get, onChange) {
    if (!container) return;
    const render = () => {
      container.replaceChildren(...options.map((o) => {
        const b = h("button", { type: "button", role: "radio", "aria-checked": String(o.value === get()), text: o.label });
        b.addEventListener("click", () => { onChange(o.value); render(); });
        return b;
      }));
    };
    render();
  }

  // ---------- route diagram (hero) ----------
  // Bands to scale: EU -> Kazakhstan / Kyrgyzstan (leg 1), then -> Russia (leg 2).
  const route = { paths: null, first: true };
  function routeDiagram() {
    const box = document.getElementById("route");
    const W = box.clientWidth, H = box.clientHeight;
    if (W < 200 || H < 120) return;
    const small = W < 560;
    const yi = YEARS.indexOf(state.routeYear);
    const S = {};
    for (const c of D.countries) S[c] = { eu: series("eu", c), ru: series("ru", c) };
    // one scale for all years, so a year's bands can be compared with another year's
    let maxTot = 0;
    YEARS.forEach((_, i) => {
      const a = D.countries.reduce((t, c) => t + (S[c].eu[i] || 0), 0);
      const b = D.countries.reduce((t, c) => t + (S[c].ru[i] || 0), 0);
      maxTot = Math.max(maxTot, a, b);
    });
    const top = small ? 54 : 58, gap = small ? 40 : 46;
    const k = maxTot > 0 ? (H - top - gap - (small ? 70 : 64)) / maxTot : 0;
    const th = (v) => (v == null ? 0 : v * k); // true to scale; no minimum width
    const nodeW = 8;
    const xEU = 0, xMid = Math.round(W * 0.5) - nodeW / 2, xRU = W - nodeW;

    const kz = D.countries[0], kg = D.countries[1];
    const v = (c, f) => S[c][f][yi];
    const hIn = (c) => th(v(c, "eu")), hOut = (c) => th(v(c, "ru"));
    const hMid = (c) => Math.max(hIn(c), hOut(c), 2);
    const yKZ = top, yKG = top + hMid(kz) + gap;
    const midCentre = (yKZ + yKG + hMid(kg)) / 2;
    const euH = hIn(kz) + hIn(kg), ruH = hOut(kz) + hOut(kg);
    const yEU = Math.max(top, midCentre - euH / 2), yRU = Math.max(top, midCentre - ruH / 2);

    const band = (x1, a0, a1, x2, b0, b1) => {
      const xm = (x1 + x2) / 2;
      return `M${x1},${a0}C${xm},${a0} ${xm},${b0} ${x2},${b0}L${x2},${b1}C${xm},${b1} ${xm},${a1} ${x1},${a1}Z`;
    };
    const geo = {
      [`eu-${kz}`]: band(xEU + nodeW, yEU, yEU + hIn(kz), xMid, yKZ, yKZ + hIn(kz)),
      [`eu-${kg}`]: band(xEU + nodeW, yEU + hIn(kz), yEU + euH, xMid, yKG, yKG + hIn(kg)),
      [`ru-${kz}`]: band(xMid + nodeW, yKZ, yKZ + hOut(kz), xRU, yRU, yRU + hOut(kz)),
      [`ru-${kg}`]: band(xMid + nodeW, yKG, yKG + hOut(kg), xRU, yRU + hOut(kz), yRU + ruH),
    };

    // Build once; later calls move the bands (CSS transition on d).
    if (!route.paths || route.w !== W || route.h !== H) {
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
      route.svg = svg; route.w = W; route.h = H; route.paths = {}; route.nodes = {}; route.labels = el("g", { class: "lbl" });
      for (const key of Object.keys(geo)) {
        const [f, c] = key.split("-");
        const p = el("path", { class: `band leg${f === "eu" ? 1 : 2}`, fill: css(f === "eu" ? "--flow-eu" : "--flow-ru"), "fill-opacity": 0.88, tabindex: 0 }, svg);
        p.addEventListener("pointermove", (e) => bandTip(e.clientX, e.clientY, f, c));
        p.addEventListener("pointerleave", hideTip);
        p.addEventListener("focus", () => { const r = p.getBoundingClientRect(); bandTip(r.left + r.width / 2, r.top, f, c); });
        p.addEventListener("blur", hideTip);
        route.paths[key] = p;
      }
      for (const n of ["eu", kz, kg, "ru"]) route.nodes[n] = el("rect", { width: nodeW, fill: css("--text-primary"), rx: 1 }, svg);
      svg.appendChild(route.labels);
      box.replaceChildren(svg);
      if (route.first) { box.classList.add("enter"); route.first = false; setTimeout(() => box.classList.remove("enter"), 2000); }
    }
    for (const [key, d] of Object.entries(geo)) {
      const p = route.paths[key];
      p.setAttribute("d", d);
      p.style.d = `path("${d}")`;
      const [f, c] = key.split("-");
      p.setAttribute("aria-label", `${f === "eu" ? `EU exports to ${c}` : `${c} exports to Russia`}, ${state.routeYear}: ${fmtMoney(v(c, f))}`);
    }
    const setNode = (n, x, y, h) => { const r = route.nodes[n]; r.setAttribute("x", x); r.setAttribute("y", y); r.setAttribute("height", Math.max(h, 2)); };
    setNode("eu", xEU, yEU, euH); setNode(kz, xMid, yKZ, hMid(kz)); setNode(kg, xMid, yKG, hMid(kg)); setNode("ru", xRU, yRU, ruH);

    // Labels: node names on top, values beside each band.
    const L = route.labels;
    L.replaceChildren();
    const txt = (x, y, cls, t, anchor = "start") => { const n = el("text", { x, y, class: cls, "text-anchor": anchor }, L); n.textContent = t; return n; };
    txt(xEU, yEU - 30, "node", "EU-27");
    txt(xEU, yEU - 12, "node-sub", small ? "exports" : "exports, as the EU records them");
    txt(xRU + nodeW, yRU - 30, "node", "Russia", "end");
    txt(xRU + nodeW, yRU - 12, "node-sub", small ? "no own data" : "no data of its own since 2021", "end");
    txt(xMid + nodeW / 2, yKZ - 12, "node", kz, "middle");
    txt(xMid + nodeW / 2, yKG + hMid(kg) + 22, "node", kg, "middle");
    // A thick band carries its value inside; a thin one has it just under the band.
    const q1 = xEU + nodeW + (xMid - xEU - nodeW) / 2, q3 = xMid + nodeW + (xRU - xMid - nodeW) / 2;
    const bandLabel = (x, a0, a1, b0, b1, val, sub, leg) => {
      const t = ((a1 - a0) + (b1 - b0)) / 2, c = (a0 + a1 + b0 + b1) / 4;
      if (t >= 46) {
        txt(x, c + (small ? 5 : -1), `val val-in ${leg}`, val, "middle");
        if (!small) txt(x, c + 16, `val-sub val-in ${leg}`, sub, "middle");
      } else {
        const y = (a1 + b1) / 2 + 20;
        txt(x, y, "val", val, "middle");
        if (!small) txt(x, y + 16, "val-sub", sub, "middle");
      }
    };
    bandLabel(q1, yEU, yEU + hIn(kz), yKZ, yKZ + hIn(kz), fmtMoney(v(kz, "eu")), `EU to ${kz}`, "on1");
    bandLabel(q3, yKZ, yKZ + hOut(kz), yRU, yRU + hOut(kz), fmtMoney(v(kz, "ru")), `${kz} to Russia`, "on2");
    bandLabel(q1, yEU + hIn(kz), yEU + euH, yKG, yKG + hIn(kg), fmtMoney(v(kg, "eu")), `EU to ${kg}`, "on1");
    bandLabel(q3, yKG, yKG + hOut(kg), yRU + hOut(kz), yRU + ruH, fmtMoney(v(kg, "ru")), `${kg} to Russia`, "on2");
    route.svg.setAttribute("aria-label", `Route diagram for ${state.routeYear}. ${document.getElementById("route-caption").textContent}`);
  }
  function bandTip(x, y, f, c) {
    const vals = series(f, c), i = YEARS.indexOf(state.routeYear), b = baseOf(vals);
    showTip(x, y, `${state.routeYear}`, [
      { color: css(f === "eu" ? "--flow-eu" : "--flow-ru"), value: fmtMoney(vals[i]), label: f === "eu" ? `EU exports to ${c}` : `${c} exports to Russia` },
      ...(vals[i] != null && b ? [{ color: "transparent", value: fmtX(vals[i] / b), label: `vs the ${baseLabel()}` }] : []),
    ]);
  }
  function routeCaption() {
    const i = YEARS.indexOf(state.routeYear), yr = state.routeYear;
    const [kz, kg] = D.countries;
    const g = (c, f) => fmtMoney(series(f, c)[i]);
    const cap = document.getElementById("route-caption");
    cap.replaceChildren(
      `In ${yr} the EU sold `, h("b", { text: g(kz, "eu") }), ` of ${state.basket === "all" ? "these goods" : "the selected goods"} to ${kz} and `,
      h("b", { text: g(kg, "eu") }), ` to ${kg}. ${kz} reported `, h("b", { text: g(kz, "ru") }), ` of exports of these goods to Russia, and ${kg} reported `,
      h("b", { text: g(kg, "ru") }), ". The bands are drawn to scale. The two legs are measured separately. The second leg also includes goods from China and other suppliers.",
    );
  }
  // ---------- hero: flow map (EU and China through three countries into Russia) ----------
  const PLACES = {
    EU: { ll: [10.4, 50.9], name: "EU-27" }, CN: { ll: [103.0, 35.0], name: "China" }, RU: { ll: [37.6, 55.75], name: "Russia" },
    KZ: { ll: [71.4, 51.1], name: "Kazakhstan" }, KG: { ll: [74.6, 42.9], name: "Kyrgyzstan" },
    UZ: { ll: [69.3, 41.3], name: "Uzbekistan" }, HK: { ll: [114.17, 22.3], name: "Hong Kong" },
  };
  const HUBS = ["KZ", "KG", "UZ"];
  function mapValue(kind, from, to, i) {
    const y = YEARS[i];
    const basket = (code) => inBasket(code, state.basket);
    if (kind === "eu" || kind === "cn" || kind === "hk") {
      const SP = D.suppliers;
      if (!SP || SP.meta.missing.includes(`${kind}|${to}|${y}`)) return null;
      let t = 0;
      for (const r of SP.rows) if (r[0] === kind && r[1] === to && r[2] === y && basket(r[3]) && r[4] != null) t += r[4];
      return conv(t, y);
    }
    const C = D.control;
    if (!C || C.meta.missing.includes(`ru|${from}|${y}`)) return null;
    let t = 0;
    for (const r of C.rows) if (r[0] === "ru" && r[1] === from && r[2] === y && r[3] === "listed" && basket(r[4]) && r[5] != null) t += r[5];
    return conv(t, y);
  }
  function mapBands(i) {
    const b = [];
    // Hong Kong is drawn as its own band: in 2023 it shipped the three countries more than the whole EU.
    for (const h of HUBS) b.push({ kind: "eu", from: "EU", to: h }, { kind: "cn", from: "CN", to: h }, { kind: "hk", from: "HK", to: h });
    for (const h of HUBS) b.push({ kind: "ru", from: h, to: "RU" });
    for (const x of b) x.v = mapValue(x.kind, x.from, x.to, i);
    return b;
  }
  const map = { built: false };
  function routeMap() {
    const box = document.getElementById("route");
    const W = box.clientWidth;
    if (W < 200) return;
    const small = W < 640;
    const H = Math.round(Math.max(300, Math.min(520, W * (small ? 0.78 : 0.44))));
    box.style.height = `${H}px`;
    const yi = YEARS.indexOf(state.routeYear);
    const proj = d3.geoConicEqualArea().parallels([35, 55]).rotate([-58, 0]);
    // the frame reaches south to Hong Kong
    const frame = { type: "MultiPoint", coordinates: small ? [[3, 20], [117, 20], [3, 59], [117, 59]] : [[2, 20], [117, 20], [2, 58], [117, 58]] };
    proj.fitExtent([[10, 10], [W - 10, H - 10]], frame);
    const path = d3.geoPath(proj);
    const pt = (k) => proj(PLACES[k].ll);

    // one width scale for all years, so years can be compared
    let maxV = 0;
    YEARS.forEach((_, i) => mapBands(i).forEach((x) => { if (x.v != null) maxV = Math.max(maxV, x.v); }));
    const k = maxV ? (small ? 40 : 64) / maxV : 0;
    const color = { eu: css("--flow-eu"), cn: css("--text-primary"), hk: css("--text-primary"), ru: css("--flow-ru") };
    const opacity = { eu: 0.85, cn: 0.85, hk: 0.4, ru: 0.85 }; // Hong Kong: a lighter tint of China's colour

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", class: "flow-map" });
    box.replaceChildren(svg);
    const countries = topojson.feature(WORLD, WORLD.objects.countries).features;
    const ids = { Kazakhstan: "KZ", Kyrgyzstan: "KG", Uzbekistan: "UZ", Russia: "RU", China: "CN" };
    const BIG = new Set(["EU", "CN", "RU"]);
    const gLand = el("g", {}, svg);
    for (const f of countries) {
      const d = path(f);
      if (!d) continue;
      const hub = ids[f.properties.name];
      el("path", { d, class: hub ? (HUBS.includes(hub) ? "land hub" : "land big") : "land" }, gLand);
    }

    // curved bands: a quadratic curve that bows to one side
    const curve = (a, b, bend) => {
      const [x1, y1] = a, [x2, y2] = b, mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const cx = mx - (dy / len) * bend * len, cy = my + (dx / len) * bend * len;
      return { d: `M${x1},${y1}Q${cx},${cy} ${x2},${y2}`, at: (t) => [(1 - t) ** 2 * x1 + 2 * (1 - t) * t * cx + t * t * x2, (1 - t) ** 2 * y1 + 2 * (1 - t) * t * cy + t * t * y2] };
    };
    // EU bands bow south and the Russia legs north, so the two legs do not lie on top of each other.
    const bendOf = (x) => (x.kind === "ru" ? 0.12 : x.kind === "hk" ? -0.14 : 0.1); // Hong Kong bows the other way from China
    const bands = mapBands(yi);
    const gB = el("g", {}, svg), gL = el("g", {}, svg), gV = el("g", {}, svg);
    const labels = [];
    const order = [...bands].sort((a, b) => (b.v || 0) - (a.v || 0)); // wide bands behind narrow ones
    const yearMax = Math.max(...bands.map((b) => b.v || 0));
    for (const x of order) {
      const c = curve(pt(x.from), pt(x.to), bendOf(x));
      const wv = x.v == null ? 0 : x.v * k;
      const p = el("path", {
        d: c.d, fill: "none", stroke: x.v == null ? css("--text-muted") : color[x.kind],
        "stroke-width": x.v == null ? 1 : Math.max(wv, 0.5), "stroke-opacity": opacity[x.kind],
        "stroke-dasharray": x.v == null ? "3 3" : null, "stroke-linecap": "butt", class: "flow", tabindex: 0,
      }, gB);
      const what = x.kind === "ru" ? `${PLACES[x.from].name} to Russia` : `${PLACES[x.from].name} to ${PLACES[x.to].name}`;
      const tipAt = (cx, cy) => showTip(cx, cy, String(state.routeYear), [{ color: color[x.kind], value: x.v == null ? "no data" : fmtMoney(x.v), label: what }]);
      p.addEventListener("pointermove", (e) => tipAt(e.clientX, e.clientY));
      p.addEventListener("pointerleave", hideTip);
      p.addEventListener("focus", () => { const r = p.getBoundingClientRect(); tipAt(r.left + r.width / 2, r.top); });
      p.addEventListener("blur", hideTip);
      p.setAttribute("aria-label", `${what}, ${state.routeYear}: ${x.v == null ? "no data" : fmtMoney(x.v)}`);
      // Very thin bands carry no number on the map (hover or the table gives it); it only crowds the map.
      if (x.v != null && x.v < yearMax * 0.01) continue;
      labels.push({ v: x.v == null ? -1 : x.v, c, text: x.v == null ? "no data" : fmtMoney(x.v),
        ts: x.kind === "ru" ? [0.45, 0.3, 0.6] : [0.62, 0.78, 0.45] });
    }
    // places
    const placed = [];
    const overlaps = (b) => placed.some((q) => b.x < q.x + q.width + 3 && q.x < b.x + b.width + 3 && b.y < q.y + q.height + 1 && q.y < b.y + b.height + 1);
    for (const [key, pl] of Object.entries(PLACES)) {
      const [x, y] = pt(key);
      const dot = el("circle", { cx: x, cy: y, r: BIG.has(key) || key === "HK" ? 5 : 3.5, class: "node" }, gL);
      placed.push(dot.getBBox()); // a value label must not cover a place's dot
      // EU, China and Russia: name above the point (so it stays inside the map); hubs beside it
      const above = BIG.has(key);
      const right = key === "KG";
      const under = key === "UZ";
      // Kyrgyzstan's name sits below and right of its dot, under the China band that ends there
      const t = el("text", { x: x + (above || under ? 0 : right ? 4 : -8), y: y + (above ? -10 : key === "KZ" ? -8 : under ? 18 : key === "HK" ? -10 : right ? 20 : 16), "text-anchor": above || under ? "middle" : right ? "start" : "end", class: "node-lbl" + (above || key === "HK" ? " big" : "") }, gL);
      t.textContent = pl.name;
      placed.push(t.getBBox());
    }
    // the value on every band, largest first; a label that would cover another moves along its band, else is left out
    labels.sort((a, b) => b.v - a.v);
    for (const L of labels) {
      for (const tt of L.ts) {
        const [lx, ly] = L.c.at(tt);
        const t = el("text", { x: lx, y: ly + 4, "text-anchor": "middle", class: "flow-lbl" + (L.v >= 0 && L.v * k < 2 ? " thin" : "") }, gV);
        t.textContent = L.text;
        const bb = t.getBBox();
        if (!overlaps(bb)) { placed.push(bb); break; }
        t.remove();
      }
    }
    svg.setAttribute("aria-label", `Map of ${state.routeYear} flows. ${document.getElementById("route-caption").textContent}`);
  }

  function mapCaption() {
    const i = YEARS.indexOf(state.routeYear), yr = state.routeYear;
    const sum = (kind) => HUBS.reduce((t, hh) => { const v = mapValue(kind, kind === "ru" ? hh : kind.toUpperCase(), hh, i); return v == null ? t : t + v; }, 0);
    const eu = sum("eu"), cn = sum("cn"), hk = sum("hk"), ru = HUBS.reduce((t, hh) => { const v = mapValue("ru", hh, "RU", i); return v == null ? t : t + v; }, 0);
    const cap = document.getElementById("route-caption");
    cap.replaceChildren(
      `In ${yr} the EU sent `, h("b", { text: fmtMoney(eu) }), hk > 0 ? `, China ` : ` and China `, h("b", { text: fmtMoney(cn) }),
      ...(hk > 0 ? [` and Hong Kong `, h("b", { text: fmtMoney(hk) }), ``] : []),
      ` to the three countries. The three countries sent `, h("b", { text: fmtMoney(ru) }), ` of the same goods to Russia. The bands are drawn to scale, and the scale is the same for every year.`,
    );
  }

  function routeAll() {
    if (window.d3 && window.topojson && window.WORLD && D.suppliers && D.control) { mapCaption(); routeMap(); }
    else { routeCaption(); routeDiagram(); }
  }

  function summaryBox() {
    const el = document.getElementById("summary");
    if (!el) return;
    const ly = YEARS.length - 1, yr = YEARS[ly];
    const usd = (v) => (v == null ? "no data" : v >= 1000 ? `$${(v / 1000).toFixed(2)}bn` : `$${fmtM(v)}M`);
    const pre = (vals) => baseOf(vals, "avg");
    // one notation for every cell in a change column: a multiple of the pre-war level
    const chg = (a, b) => (a == null || b == null || a < MIN_BASE ? "—" : fmtX(b / a));
    const rows = [];
    // Always all codes, in 2025 US dollars (US CPI), whatever the filters say.
    const real = (v) => v.map((x, i) => (x == null ? null : deflate(x, YEARS[i], "USD")));
    for (const c of D.countries) { const v = real(series("ru", c, "all", true)); const pk = peakOf(v); rows.push([`${c} to Russia`, pre(v), v[ly], pk >= 0 ? v[pk] : null, pk >= 0 ? YEARS[pk] : null]); }

    // Mirror gap above the pre-war ratio, all codes, 2022 onwards, all route countries.
    let excess = 0;
    for (const c of D.countries) {
      const eu = real(series("eu", c, "all", true)), mi = real(series("mi", c, "all", true));
      let se = 0, sm = 0;
      for (const y of D.baselineYears) { const i = YEARS.indexOf(y); if (eu[i] && mi[i] != null) { se += eu[i]; sm += mi[i]; } }
      if (!se) continue;
      const r = sm / se;
      YEARS.forEach((y, i) => { if (y >= 2022 && eu[i] && mi[i] != null) excess += Math.max(0, eu[i] * r - mi[i]); });
    }
    const t = h("table", { class: "summary-table" }, [
      h("caption", { text: `Battlefield goods, all 49 codes, ${REF_YEAR} US dollars a year. This table stays on ${yr}; the year buttons change only the map.` }),
      h("thead", {}, h("tr", {}, ["", "2019–21 average", "Peak", "Change to peak", String(yr), "Change to " + yr].map((x) => h("th", { text: x })))),
      h("tbody", {}, [
        ...rows.map((r) => h("tr", {}, [h("th", { scope: "row", text: r[0] }), h("td", { text: usd(r[1]) }), h("td", { text: r[3] == null ? "—" : `${usd(r[3])} (${r[4]})` }), h("td", { text: chg(r[1], r[3]) }), h("td", { text: usd(r[2]) }), h("td", { text: chg(r[1], r[2]) })])),
      ]),
    ]);
    el.replaceChildren(t);
    // A total over several years does not belong in a table of yearly values, so it is a sentence.
    // The key ratio: recorded exports to Russia against all recorded supply (EU, China, Hong Kong), latest year.
    const SP = D.suppliers;
    const basketAll = new Set(D.chpl.map((r) => r.hs6).filter((c) => inBasket(c, "all")));
    const supply = SP ? SP.rows.filter((r) => r[1] !== "RU" && r[2] === yr && basketAll.has(r[3]) && r[4] != null).reduce((t, r) => t + r[4], 0) : null;
    const toRu = rows.reduce((t, r) => t + (r[2] || 0), 0);
    // China leg of the mirror check: shipments missing above each country's pre-war ratio, latest year.
    let cnGap = null;
    const MC = D.mirrorCn;
    if (MC) {
      const miss = new Set(MC.meta.missing);
      const val = (c, side, y) => {
        if (miss.has(`${side}|${c}|${y}`) || miss.has(`${side}-listed|${c}|${y}`)) return null;
        const r = MC.rows.find((x) => x[0] === c && x[1] === y && x[2] === side);
        return r ? r[3] : null;
      };
      cnGap = 0;
      for (const c of Object.keys(MC.meta.countries)) {
        let sc = 0, si = 0;
        for (const y of D.baselineYears) { const a = val(c, "cn", y), b = val(c, "imp", y); if (a && b != null) { sc += a; si += b; } }
        const a = val(c, "cn", yr), b = val(c, "imp", yr);
        if (sc && a && b != null) cnGap += Math.max(0, a * (si / sc) - b);
      }
    }
    // Prose carries the finding in words; the figures go in a small text-table (more than two numbers
    // in a sentence are hard to compare).
    const note = document.getElementById("summary-note");
    const kg = (() => {
      const E = D.estimate;
      const r = E ? E.rows.find((q) => q[0] === "KG" && q[1] === yr) : null;
      if (!r) return null;
      const i = (c) => E.cols.indexOf(c);
      return [r[i("low")] / 1e6, r[i("high")] / 1e6];
    })();
    const share = supply ? toRu / supply : null;
    const lede = share == null ? "" : `In ${yr} the three countries reported exports of battlefield goods to Russia equal to ${share < 0.1 ? "less than a tenth" : `about ${shareW(share)}`} of their imports of these goods from the EU, China and Hong Kong.` +
      (cnGap && cnGap > toRu ? ` In the same year, the value of Chinese shipments missing from their import records was larger than the value of their recorded exports to Russia.` : "");
    const rowsN = [
      supply ? [`Shipped to the three by the EU, China and Hong Kong, ${yr}`, usd(supply)] : null,
      [`Exported by the three to Russia, on record, ${yr}`, usd(toRu)],
      excess > 0 ? [`EU shipments missing from their import records, 2022–${yr} in total, beyond the pre-war gap`, usd(excess)] : null,
      cnGap ? [`China's shipments missing the same way, ${yr}`, usd(cnGap)] : null,
      kg ? [h("span", {}, [`Through Kyrgyzstan, ${yr}: on record, and the ceiling if every missing arrival went on (`, h("a", { href: "#estimate", text: "Section 4" }), `)`]), `${usd(kg[0])} – ${usd(kg[1])}`] : null,
    ].filter(Boolean);
    if (note) note.replaceChildren(
      h("p", { text: lede }),
      h("table", { class: "summary-table text-table" }, h("tbody", {}, rowsN.map(([a, b]) => h("tr", {}, [h("th", { scope: "row" }, [a]), h("td", { text: b })])))),
    );
  }

  // ---------- section 1 ----------
  function flows() {
    // One panel a country, two lines in plain dollars (EU in, Russia out), each panel on its own scale.
    const last = YEARS.length - 1, ly = YEARS[last];
    const C = D.countries.map((c) => {
      const eu = series("eu", c), ru = series("ru", c);
      const pre = rawBase(ru), pk = peakOf(ru);
      const preE = rawBase(eu), pkE = peakOf(eu);
      return { c, eu, ru, pre, pk, peak: pk >= 0 ? ru[pk] : null, lastv: ru[last], preE, pkE, peakE: pkE >= 0 ? eu[pkE] : null, lastE: eu[last] };
    });
    // words for "where the latest year stands against before the war"
    const levelW = (m) => {
      if (m == null || !isFinite(m)) return "";
      if (m >= 1.9) { const k = Math.round(m); return k === 2 ? "double the pre-war level" : `about ${k <= 12 ? NUMW[k] : k} times the pre-war level`; }
      if (m >= 1.1) return `about ${round10((m - 1) * 100)}% above the pre-war level`;
      if (m > 0.9) return "at about the pre-war level";
      return `below the pre-war level`;
    };
    const jumped = (x) => x.pre >= MIN_BASE && x.peak != null && x.peak / x.pre >= 1.9;
    const fellSince = (x) => x.pk >= 0 && x.pk !== last && x.lastv != null && x.lastv < x.peak * 0.9;
    {
      const up = C.filter((x) => jumped(x) && fellSince(x)), flat = C.filter((x) => !jumped(x));
      const names = (a) => a.map((x) => `${x.c}'s`).join(" and ");
      document.getElementById("flows-h").textContent = up.length
        ? `${names(up)} sales to Russia increased sharply after the invasion and then decreased` + (flat.length ? `; ${names(flat)} sales stayed small` : "")
        : "Both legs, country by country";
      document.getElementById("flows-sub").textContent = C.map((x) => {
        if (x.lastv == null || x.pre == null) return "";
        if (x.pre < MIN_BASE) return `${x.c} sold almost none of these goods to Russia before the war. In ${ly} it sold ${fmtMoney(x.lastv)}.`;
        if (jumped(x)) return `${x.c}'s sales to Russia ${grew(x.peak / x.pre)} by ${YEARS[x.pk]}.` + (fellSince(x) ? ` They then decreased. In ${ly} they were ${fmtMoney(x.lastv)}, ${levelW(x.lastv / x.pre)}.` : ` In ${ly} they were ${fmtMoney(x.lastv)}.`);
        return `${x.c}'s sales to Russia stayed small: ${fmtMoney(x.lastv)} in ${ly}.`;
      }).filter(Boolean).join(" ");
    }
    // the panels; the shared events only (the goods list's three steps are one mark)
    const ev = D.events.filter((e) => !e.country).map((e) => ({ ...e, pos: datePos(e.date) }));
    const listEv = ev.filter((e) => /codes/.test(e.short || ""));
    const chartEv = listEv.length > 1
      ? [...ev.filter((e) => !listEv.includes(e)), { ...listEv[0], short: `List: ${listEv.map((e) => (e.short.match(/\d+/) || [""])[0]).join(" → ")} codes` }]
      : ev;
    const grid = document.getElementById("flows-grid");
    grid.replaceChildren(...C.map((x) => h("figure", {}, [h("figcaption", { text: x.c }), h("div", { class: "chart sm" })])));
    C.forEach((x, k) => lineChart(grid.children[k].querySelector(".chart"), {
      series: [
        { label: `EU sales to ${x.c}`, endName: "from the EU", color: FLOW.eu.color, values: x.eu },
        { label: `${x.c}'s sales to Russia`, endName: "to Russia", color: FLOW.ru.color, values: x.ru },
      ],
      fmt: fmtMoney, events: chartEv, endNames: true,
      topTickFmt: (t) => `${cur()}${t.toLocaleString("en-US")}M`,
      aria: `${x.c}: EU exports to it and its exports to Russia, ${basketLabel()}, ${state.currency} million a year`,
    }));
    // the sizes, so countries can be compared without a log scale
    const cellPk = (v, i) => (v == null || i < 0 ? "—" : `${fmtMoney(v)} (${YEARS[i]})`);
    document.getElementById("flows-sum").replaceChildren(
      h("thead", {}, h("tr", {}, ["", `Before the war (${baseLabel()}, a year)`, "Peak", String(ly)].map((t) => h("th", { text: t })))),
      h("tbody", {}, C.flatMap((x) => [
        h("tr", {}, [h("th", { scope: "row", text: `${x.c} to Russia` }), h("td", { text: x.pre == null ? "—" : fmtMoney(x.pre) }), h("td", { text: cellPk(x.peak, x.pk) }), h("td", { class: "chg", text: x.lastv == null ? "—" : fmtMoney(x.lastv) })]),
        h("tr", { class: "legs-eu" }, [h("th", { scope: "row", text: `EU to ${x.c}` }), h("td", { text: x.preE == null ? "—" : fmtMoney(x.preE) }), h("td", { text: cellPk(x.peakE, x.pkE) }), h("td", { text: x.lastE == null ? "—" : fmtMoney(x.lastE) })]),
      ])),
    );
    const lastPos = YEARS.length - 0.5;
    document.getElementById("flows-events").replaceChildren(...ev.map((e) =>
      h("li", {}, [
        h("time", { datetime: e.date, text: new Date(e.date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) }),
        h("span", { text: e.label + (e.pos > lastPos || isNaN(e.pos) ? " (after the data period)" : "") }),
        h("a", { href: e.url, target: "_blank", rel: "noopener", text: "source" }),
      ])
    ));
    table(document.getElementById("flows-table"),
      ["Year", ...C.flatMap((x) => [`EU to ${x.c} (${state.currency} M)`, `${x.c} to Russia (${state.currency} M)`])],
      YEARS.map((yr, i) => [String(yr), ...C.flatMap((x) => [fmtM(x.eu[i]), fmtM(x.ru[i])])]));
  }

  // ---------- mirror check ----------
  function mirror() {
    const data = {};
    for (const c of D.countries) {
      const eu = series("eu", c), mi = series("mi", c);
      const ratio = YEARS.map((_, i) => (eu[i] && mi[i] != null ? (100 * mi[i]) / eu[i] : null));
      // Pre-war ratio: sum over the baseline years that have both values.
      const pick = state.baseline === "avg" ? D.baselineYears : [2021];
      let se = 0, sm = 0, used = [];
      for (const y of pick) {
        const i = YEARS.indexOf(y);
        if (eu[i] && mi[i] != null) { se += eu[i]; sm += mi[i]; used.push(y); }
      }
      const pre = se ? (100 * sm) / se : null;
      data[c] = {
        eu, mi, ratio, pre, used,
        gap: YEARS.map((_, i) => (eu[i] != null && mi[i] != null ? eu[i] - mi[i] : null)),
        excess: YEARS.map((_, i) => (pre != null && ratio[i] != null ? (eu[i] * (pre - ratio[i])) / 100 : null)),
      };
    }
    const s = D.countries.map((c) => {
      const r = data[c].ratio;
      let lo = -1;
      r.forEach((v, i) => { if (v != null && YEARS[i] >= 2022 && (lo < 0 || v < r[lo])) lo = i; });
      return {
        label: c, endName: c, color: FLOW.eu.color, marker: COUNTRY[c].marker, dash: COUNTRY[c].dash, tint: COUNTRY[c].marker === "square" ? 0.5 : null, values: r, gapNote: "no data",
        // the lowest point since 2022; not in the last year, where the end label already gives the value
        labels: lo >= 0 && lo !== YEARS.length - 1 ? [{ i: lo, text: `${Math.round(r[lo])}% in ${YEARS[lo]}`, below: true }] : [],
      };
    });
    const legendEl = document.getElementById("mirror-legend");
    legendEl.replaceChildren();
    // Small multiples by country: one panel answers "did both suppliers' goods vanish here?"
    const CN = chinaMirror() || {};
    const grid = document.getElementById("mirror-chart");
    const all = D.countries.flatMap((c) => [...data[c].ratio, ...((CN[c] || {}).ratio || []), data[c].pre, (CN[c] || {}).pre]).filter((v) => v != null);
    const ymax = Math.min(Math.max(...all, 100), 220);
    grid.replaceChildren(...D.countries.map((c) => h("figure", {}, [h("figcaption", { text: c }), h("div", { class: "chart sm" })])));
    D.countries.forEach((c, k) => {
      const lo = s[k].labels;
      const cn = CN[c];
      const close = cn && cn.pre != null && data[c].pre != null && Math.abs(cn.pre - data[c].pre) < 14;
      lineChart(grid.children[k].querySelector(".chart"), {
        series: [
          { label: "EU", endName: "EU", color: FLOW.eu.color, values: data[c].ratio, gapNote: "no data", labels: lo },
          ...(cn ? [{ label: "China", endName: "China", color: "--text-primary", marker: "square", values: cn.ratio }] : []),
        ],
        fmt: fmtPct, tickFmt: (t) => t + "%", baseline: 100, endNames: true, ymax, gapAtFoot: true,
        refs: [
          { value: data[c].pre, color: FLOW.eu.color, opacity: 0.6, label: data[c].pre == null ? "" : `EU pre-war ${fmtPct(data[c].pre)}`, below: close && data[c].pre < cn.pre },
          ...(cn ? [{ value: cn.pre, color: "--text-primary", opacity: 0.5, label: cn.pre == null ? "" : `China pre-war ${fmtPct(cn.pre)}`, below: close && cn.pre < data[c].pre }] : []),
        ],
        aria: `${c}: imports on record as a share of the EU's and China's exports to it, percent`,
      });
    });

    {
      let best = null;
      for (const c of D.countries) {
        const d = data[c];
        d.ratio.forEach((v, i) => {
          // In proportion to the country's own pre-war ratio: pre-war levels differ (61% to 136%).
          if (v != null && d.pre && YEARS[i] >= 2022 && (!best || 1 - v / d.pre > best.rel)) best = { c, i, v, drop: d.pre - v, rel: 1 - v / d.pre };
        });
      }
      const lv = best ? data[best.c].ratio[YEARS.length - 1] : null;
      const after = lv == null || best.i === YEARS.length - 1 ? ""
        : lv >= data[best.c].pre ? `; by ${YEARS[YEARS.length - 1]} the gap had closed`
        : lv > best.v ? `; the gap has since become smaller` : "";
      document.getElementById("mirror-h").textContent = best && best.drop > 5
        ? (best.v <= 95
          ? `In ${YEARS[best.i]}, ${shareW(1 - best.v / 100)} of EU shipments to ${best.c} were missing from its import records${after}`
          : `In ${YEARS[best.i]}, the share of EU shipments missing from ${best.c}'s import records was much larger than before the war${after}`)
        : "EU shipments appear in the importers' records";
    }
    // Summary: the year with the largest excess gap for each country.
    const parts = D.countries.map((c) => {
      const d = data[c];
      let bi = -1;
      d.excess.forEach((v, i) => { if (v != null && (bi < 0 || v > d.excess[bi])) bi = i; });
      if (bi < 0 || d.pre == null) return `${c}: too little data for this selection.`;
      const yr = YEARS[bi];
      return `${c}, ${yr}: imports on record equal ${fmtPct(d.ratio[bi])} of EU exports, against ${fmtPct(d.pre)} before the war (${d.used.length > 1 ? `${d.used[0]}–${String(d.used[d.used.length - 1]).slice(2)}` : d.used[0]}). ` +
        (d.gap[bi] >= 0
          ? `Of the ${fmtMoney(d.gap[bi])} gap, ${fmtMoney(Math.max(0, d.excess[bi]))} goes beyond the pre-war level.`
          : `The books show ${fmtMoney(-d.gap[bi])} more than the EU exported, yet ${fmtMoney(Math.max(0, d.excess[bi]))} less than the pre-war ratio would predict.`) +
        (bi !== YEARS.length - 1 && d.ratio[YEARS.length - 1] != null
          ? ` In ${YEARS[YEARS.length - 1]}: ${fmtPct(d.ratio[YEARS.length - 1])}, ${d.excess[YEARS.length - 1] > 0 ? `with ${fmtMoney(d.excess[YEARS.length - 1])} beyond the pre-war level` : "and no gap beyond the pre-war level"}.` : "");
    });
    const sum = document.getElementById("mirror-summary");
    const ly = YEARS.length - 1;
    const pctCell = (v, p) => (v == null ? "—" : `${fmtPct(v)}${p != null ? ` (pre-war ${fmtPct(p)})` : ""}`);
    const rowsT = D.countries.map((c) => {
      const d = data[c], cn = CN[c];
      let bi = -1;
      d.excess.forEach((v, i) => { if (v != null && (bi < 0 || v > d.excess[bi])) bi = i; });
      return h("tr", {}, [
        h("th", { scope: "row", text: c }),
        h("td", { text: bi < 0 ? "—" : String(YEARS[bi]) }),
        h("td", { text: bi < 0 ? "—" : pctCell(d.ratio[bi], d.pre) }),
        h("td", { class: "chg", text: bi < 0 ? "—" : fmtMoney(Math.max(0, d.excess[bi])) }),
        h("td", { text: pctCell(d.ratio[ly], null) }),
        h("td", { text: cn ? pctCell(cn.ratio[ly], cn.pre) : "—" }),
        h("td", { class: "chg", text: cn && cn.excess[ly] != null ? `$${fmtM(cn.excess[ly])}M` : "—" }),
      ]);
    });
    sum.replaceChildren(
      h("thead", {}, [
        h("tr", {}, [h("th", { text: "" }), h("th", { colspan: 4, text: `From the EU (${basketLabel().toLowerCase()})` }), h("th", { colspan: 2, text: "From China (all 49 codes)" })]),
        h("tr", {}, ["", "Worst year", "Recorded share", "Missing beyond pre-war", String(YEARS[ly]), `${YEARS[ly]} share`, "Missing beyond pre-war"].map((t) => h("th", { text: t }))),
      ]),
      h("tbody", {}, rowsT),
    );
    void parts;

    const head = ["Year"];
    for (const c of D.countries) head.push(`${c}: EU exports`, `${c}: recorded imports`, `${c}: ratio`, `${c}: excess gap`);
    table(document.getElementById("mirror-table"), head, YEARS.map((yr, i) => {
      const row = [String(yr)];
      for (const c of D.countries) {
        const d = data[c];
        row.push(fmtM(d.eu[i]), fmtM(d.mi[i]), fmtPct(d.ratio[i]), d.excess[i] == null ? "—" : fmtM(d.excess[i]));
      }
      return row;
    }));
  }

  // ---------- tier small multiples ----------
  function tiers() {
    const c = state.tiersCountry;
    const grid = document.getElementById("tiers-grid");
    const keys = Object.keys(TIER_NAMES);
    const panels = keys.map((t) => {
      const eu = series("eu", c, t), ru = series("ru", c, t);
      const be = usableBase(eu), br = usableBase(ru);
      return {
        t, eu, ru,
        xeu: eu.map((v) => (v == null || !be ? null : v / be)),
        xru: ru.map((v) => (v == null || !br ? null : v / br)),
      };
    });
    const all = panels.flatMap((p) => [...p.xeu, ...p.xru]).filter((v) => v > 0);
    const dom = [Math.min(...all, 1) * 0.8, Math.max(...all, 1) * 1.15];
    const last = YEARS.length - 1, ly = YEARS[last];
    grid.replaceChildren(...panels.map((p) => {
      const [name, what] = TIER_NAMES[p.t].split(": ");
      const box = h("div", { class: "chart sm" });
      const fig = h("figure", {}, [
        h("figcaption", {}, [`${name}, ${what}`,
          h("span", { text: `${ly}: ${fmtMoney(p.eu[last])} from the EU, ${fmtMoney(p.ru[last])} to Russia` })]),
        box,
        // under the chart, so that every panel's plot starts at the same height
        ...[["eu", "From the EU"], ["ru", "To Russia"]].filter(([k]) => p[`x${k}`].every((v) => v == null) && p[k].some((v) => v != null))
          .map(([k, w]) => h("p", { class: "panel-note", text: `${w}: no line, ${smallBaseNote(p[k])}.` })),
      ]);
      fig.dataset.tier = p.t;
      return fig;
    }));
    const xt = (t) => `×${t < 1 ? t : t.toLocaleString("en-US")}`;
    panels.forEach((p, i) => {
      lineChart(grid.children[i].querySelector(".chart"), {
        series: [
          { label: `from the EU`, endName: "from the EU", color: FLOW.eu.color, values: p.xeu },
          { label: `to Russia`, endName: "to Russia", color: FLOW.ru.color, values: p.xru },
        ],
        fmt: fmtX, tickFmt: xt, log: true, baseline: 1, domain: dom, endNames: true,
        aria: `${TIER_NAMES[p.t]}, ${c}: EU exports and exports to Russia as multiples of the ${baseLabel()}`,
      });
    });
    document.getElementById("tiers-legend").replaceChildren();
    // Finding: which tier grew most on the Russia leg (only tiers with a pre-war base large enough to divide by).
    const ranked = panels.filter((p) => p.xru[last] != null).sort((a, b) => b.xru[last] - a.xru[last]);
    let named = [];
    {
      const bySize = panels.filter((p) => p.ru[last] != null).sort((a, b) => b.ru[last] - a.ru[last]);
      const what = (p) => TIER_NAMES[p.t].split(": ")[1];
      const cap = (t) => t.replace(/^./, (x) => x.toUpperCase());
      let head = "Tier by tier";
      if (bySize.length && ranked.length) {
        const big = bySize[0], fast = ranked[0];
        // Short label for the headline: the tier and the first item of its contents (the full names are in the text under it).
        const tl = (p) => `${TIER_NAMES[p.t].split(": ")[0].replace("Tier", "tier")} (${what(p).split(",")[0]})`;
        // Growth leads; the largest tier is named with its own multiple, so its size does not read as growth.
        head = big === fast
          ? `${capW(TIER_NOUN[fast.t])} are ${c}'s largest and fastest-growing tier of sales to Russia; these sales ${grew(fast.xru[last])}`
          : `${c}'s sales of ${TIER_NOUN[fast.t]} to Russia ${grew(fast.xru[last])}; sales of ${TIER_NOUN[big.t]}, its largest tier, ` +
            (big.xru[last] == null ? "were too small before the war to compare" : grew(big.xru[last]));
        named = [big, fast];
      }
      document.getElementById("tiers-h").textContent = head;
    }
    {
      const cap = (t) => t.replace(/^./, (x) => x.toUpperCase());
      const full = (p) => `${TIER_NOUN[p.t]} (${TIER_NAMES[p.t].split(": ")[0].replace("Tier", "tier")})`;
      const rest = ranked.filter((p) => !named.includes(p)).map((p) => `${full(p)} ${grew(p.xru[last])}`);
      const small = panels.length - ranked.length;
      document.getElementById("tiers-sub").textContent = ranked.length
        ? (rest.length ? `Over the same years, ` + rest.join(", ").replace(/, ([^,]*)$/, " and $1") + "." : "") +
          (small ? ` ${small === 1 ? "One tier" : `${cap(NUMW[small])} tiers`} had sales under ${cur()}${MIN_BASE}M a year before the war, which is too small to compare.` : "")
        : "Too little data for this country.";
    }
  }

  // ---------- suppliers: the EU and China ----------
  function supplierStudy() {
    const SP = D.suppliers, meta = SP.meta;
    const missing = new Set(meta.missing);
    const basket = new Set(D.chpl.map((r) => r.hs6).filter((c) => inBasket(c, state.basket)));
    const ser = (sup, dest) => {
      const sum = Object.fromEntries(YEARS.map((y) => [y, 0]));
      for (const r of SP.rows) if (r[0] === sup && r[1] === dest && basket.has(r[3]) && r[4] != null) sum[r[2]] += r[4];
      return YEARS.map((y) => (missing.has(`${sup}|${dest}|${y}`) ? null : conv(sum[y], y)));
    };
    const dests = Object.keys(meta.destinations).filter((d) => d !== "RU"); // the detour only
    const rows = dests.map((d) => ({ d, name: meta.destinations[d], eu: ser("eu", d), cn: ser("cn", d), hk: ser("hk", d), ru: series("ru", meta.destinations[d]) }));
    const ly = YEARS.length - 1, yr = YEARS[ly];

    // Heading and finding, from the data (they follow the filters).
    const route = rows;
    const both = route.filter((r) => r.eu[ly] != null && r.cn[ly] != null);
    const sumEU = both.reduce((t, r) => t + r.eu[ly], 0), sumCN = both.reduce((t, r) => t + r.cn[ly], 0);
    const ratio = sumEU ? sumCN / sumEU : null;
    document.getElementById("sup-h").textContent = ratio == null ? "The EU and China as suppliers"
      : ratio >= 1 ? "China supplies more of these goods than the EU" : "The EU supplies more of these goods than China";
    const more = route.filter((r) => r.eu[ly] != null && r.cn[ly] != null && r.eu[ly] > r.cn[ly]).map((r) => r.name);
    document.getElementById("sup-sub").textContent =
      // one or two figures a sentence; the rest is in the panels and "Show the numbers"
      `In ${yr}, China shipped ${fmtMoney(sumCN)} of these goods to ${both.map((r) => r.name).join(", ").replace(/, ([^,]*)$/, " and $1")}` +
      (ratio ? `, ${ratio >= 1.9 ? `about ${Math.round(ratio) <= 12 ? NUMW[Math.round(ratio)] : Math.round(ratio)} times as much as the EU` : ratio >= 1 ? "more than the EU" : "less than the EU"}. ` : ". ") +
      (more.length ? `The EU ships more than China only to ${more.join(" and ")}. ` : "") +
      (() => {
        // Hong Kong: its largest year to one country, if it shipped more than China that year.
        let best = null;
        for (const r of route) r.hk.forEach((v, i) => { if (v != null && r.cn[i] != null && v > r.cn[i] && (!best || v > best.v)) best = { r, i, v }; });
        return best ? `Hong Kong mostly re-exports Chinese goods. In ${YEARS[best.i]} it sent more of these goods to ${best.r.name} than China did.${best.r.hk[ly] != null && best.r.hk[ly] < best.v / 10 ? ` By ${yr} this flow had almost stopped.` : ""}` : "";
      })();

    const grid = document.getElementById("sup-grid");
    // Small multiples on one shared log scale: the same height is the same money in every panel, and the
    // gap between the two lines is the China/EU ratio, readable for small and large countries alike.
    const pos = rows.flatMap((r) => [...r.eu, ...r.cn, ...r.hk, ...r.ru]).filter((v) => v != null && v > 0);
    const dom = [Math.min(...pos) * 0.8, Math.max(...pos) * 1.25];
    const tkf = (t) => (t >= 1000 ? `${t / 1000}bn` : t >= 1 ? `${t}M` : `${Math.round(t * 1000)}k`);
    grid.replaceChildren(...rows.map((r) => h("figure", { class: "sup-cell" }, [
      h("figcaption", { text: r.name }),
      h("div", { class: "chart sm" }),
    ])));
    rows.forEach((r, i) => lineChart(grid.children[i].querySelector(".chart"), {
      series: [
        { label: `EU exports to ${r.name}`, endName: "from the EU", color: "--flow-eu", values: r.eu },
        { label: `China's exports to ${r.name}`, endName: "from China", color: "--text-primary", values: r.cn, marker: "square", gapNote: "no Chinese data" },
        { label: `Hong Kong's exports to ${r.name}`, endName: "from Hong Kong", color: "--text-primary", values: r.hk, tint: 0.45 },
        { label: `${r.name}'s exports to Russia`, endName: "to Russia", color: "--flow-ru", values: r.ru },
      ],
      fmt: fmtMoney, endNames: true, log: true, domain: dom, gapAtFoot: true, tickFmt: tkf,
      tickFilter: isPow10, // powers of ten only ($1M, 10M, 100M, 1bn): fewer labels than data points
      topTickFmt: (t) => `${cur()}${t >= 1000 ? `${t / 1000}bn` : `${t}M`}`,
      aria: `${r.name}: exports of the listed goods from the EU, from China and from Hong Kong, ${state.currency} million`,
    }));

    table(document.getElementById("sup-table"), ["Destination", "Supplier", ...YEARS.map(String)],
      rows.flatMap((r) => [[r.name, "EU", ...r.eu.map(fmtM)], [r.name, "China", ...r.cn.map(fmtM)], [r.name, "Hong Kong", ...r.hk.map(fmtM)], [r.name, "To Russia", ...r.ru.map(fmtM)]]));
  }

  // ---------- sparkline: one row's values on its own scale ----------
  function sparkline(values, opts = {}) {
    const W = opts.w || 168, H = opts.h || 30, n = values.length;
    const svg = el("svg", { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: "spark", "aria-hidden": "true" });
    const vals = values.filter((v) => v != null);
    const max = opts.max != null ? Math.max(opts.max, 1e-9) : Math.max(...vals, 1e-9);
    const col = css(opts.color || "--text-primary");
    const bw = W / n;
    const y = (v) => H - 2 - (v / max) * (H - 5);
    if (opts.kind === "line") {
      let d = "", pen = false;
      values.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${(i + 0.5) * bw},${y(v).toFixed(1)}`; pen = true; });
      el("path", { d, fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linejoin": "round" }, svg);
      const li = values.length - 1;
      if (values[li] != null) el("circle", { cx: (li + 0.5) * bw, cy: y(values[li]), r: 2.2, fill: col }, svg);
    } else {
      values.forEach((v, i) => {
        if (v == null) { el("line", { x1: i * bw + 1, x2: (i + 1) * bw - 1, y1: H - 1, y2: H - 1, stroke: css("--text-muted"), "stroke-dasharray": "1 1.5" }, svg); return; }
        const lit = opts.lit ? opts.lit(i) : true;
        el("rect", { x: i * bw + 0.5, y: y(v), width: Math.max(bw - 1, 0.8), height: H - 2 - y(v), fill: col, "fill-opacity": lit ? 0.95 : 0.3 }, svg);
      });
    }
    if (opts.mark != null) {
      const mx = (opts.mark + 0.73) * bw;
      el("line", { x1: mx, x2: mx, y1: 0, y2: H, stroke: css("--text-primary"), "stroke-width": 1 }, svg);
    }
    el("line", { x1: 0, x2: W, y1: H - 1.5, y2: H - 1.5, stroke: css("--axis"), "stroke-width": 0.75 }, svg);
    return svg;
  }

  // ---------- listed goods as a share of all trade ----------
  function controlStudy() {
    const C = D.control, meta = C.meta;
    const missing = new Set(meta.missing);
    const basket = new Set(D.chpl.map((r) => r.hs6).filter((c) => inBasket(c, state.basket)));
    const ser = (flow, dest, kind) => {
      const sum = Object.fromEntries(YEARS.map((y) => [y, 0]));
      const seen = new Set();
      for (const r of C.rows) {
        if (r[0] !== flow || r[1] !== dest || r[3] !== kind || r[5] == null) continue;
        if (kind === "listed" && !basket.has(r[4])) continue;
        sum[r[2]] += r[5];
        seen.add(r[2]);
      }
      return YEARS.map((y) => (missing.has(`${flow}|${dest}|${y}`) || (kind === "total" && !seen.has(y)) ? null : sum[y]));
    };
    const rows = Object.keys(meta.destinations).map((d) => {
      const info = meta.destinations[d];
      const leg = (flow) => {
        if (flow === "ru" && !info.russia) return null;
        const L = ser(flow, d, "listed"), T = ser(flow, d, "total");
        const share = YEARS.map((_, i) => (L[i] == null || !T[i] ? null : (100 * L[i]) / T[i]));
        const pick = state.baseline === "avg" ? D.baselineYears : [2021];
        let sl = 0, st = 0;
        for (const y of pick) { const i = YEARS.indexOf(y); if (L[i] != null && T[i]) { sl += L[i]; st += T[i]; } }
        return { listed: L, total: T, share, pre: st ? (100 * sl) / st : null };
      };
      return { d, info, eu: leg("eu"), ru: leg("ru") };
    });
    {
      const routeRows = rows.filter((r) => r.info.group === "route");
      const ly = YEARS.length - 1;
      const up = (key) => routeRows.filter((r) => r[key] && r[key].pre != null && r[key].share[ly] != null && r[key].share[ly] > r[key].pre * 1.1).map((r) => r.info.name);
      const ue = up("eu"), ur = up("ru");
      const list = (a) => a.join(", ").replace(/, ([^,]*)$/, " and $1");
      document.getElementById("ctl-h").textContent =
        ur.length > ue.length
          ? `Battlefield goods increased as a share of ${list(ur.map((n) => `${n}'s`))} trade with Russia` +
            (ur.every((n) => !ue.includes(n)) ? `; as a share of ${ur.length > 1 ? "their" : "its"} trade with the EU, they did not increase` : "")
          : ue.length
            ? `Battlefield goods increased as a share of EU sales to ${list(ue)}`
            : "Battlefield goods kept the same share of trade";
    }
    // One supertable for every country, route and comparison alike: one sparkline a leg, all on one
    // scale (the same height is the same share), with the pre-war and latest shares as numbers.
    const ly = YEARS.length - 1;
    const pf = (v) => (v == null ? "—" : `${v < 10 ? v.toFixed(1) : Math.round(v)}%`);
    const shared = Math.max(...rows.flatMap((r) => [...(r.eu ? r.eu.share : []), ...(r.ru ? r.ru.share : [])]).filter((v) => v != null), 0.1);
    const lastNonNull = (v) => { for (let i = v.length - 1; i >= 0; i--) if (v[i] != null) return [v[i], YEARS[i]]; return [null, null]; };
    const legCells = (l, flowKey) => {
      if (!l) return [h("td", { class: "spark-cell" }), h("td", { text: "" }), h("td", { text: "" })];
      const [v, y] = lastNonNull(l.share);
      const hasLine = l.share.some((q) => q != null);
      return [
        h("td", { class: "spark-cell" }, hasLine ? sparkline(l.share, { kind: "line", color: FLOW[flowKey].color, w: 150, h: 30, max: shared }) : null),
        h("td", { text: pf(l.pre) }),
        h("td", { class: "chg", text: v == null ? "no data" : y === YEARS[ly] ? pf(v) : `${pf(v)} (${y})` }),
      ];
    };
    const tr = (r) => h("tr", {}, [h("th", { scope: "row", text: r.info.name }), ...legCells(r.eu, "eu"), ...legCells(r.ru, "ru")]);
    const route = rows.filter((r) => r.info.group === "route"), comp = rows.filter((r) => r.info.group !== "route");
    const head = h("thead", {}, [
      h("tr", {}, [h("th", { text: "" }), h("th", { colspan: 3, text: "From the EU" }), h("th", { colspan: 3, text: "To Russia" })]),
      h("tr", {}, ["", "2019–2025, one scale", baseLabel(), String(YEARS[ly]), "2019–2025, one scale", baseLabel(), String(YEARS[ly])].map((t) => h("th", { text: t }))),
    ]);
    const group = (t) => h("tr", { class: "group" }, h("th", { colspan: 7, scope: "rowgroup", text: t }));
    document.getElementById("ctl-grid").replaceChildren(h("div", { class: "table-wrap" }, h("table", { class: "supertable ctl-table" }, [head, h("tbody", {}, [
      group("Route countries"), ...route.map(tr), group("Comparison countries"), ...comp.map(tr),
    ])])));
  }


  // ---------- excess growth: listed goods against the other goods of the same chapters ----------
  // Dot plot for the excess-growth results: one row a group and control, two panels (EU, Russia), a log
  // axis around ×1. Filled dot: all codes; hollow: without bearings.
  function excessDots(box, R) {
    if (!box) return;
    const W = box.clientWidth;
    if (W < 200) return;
    const small = W < 600;
    // Group names sit on their own line above the group's rows, so long names never run into the labels.
    const LW = small ? 112 : 220, rowH = 24, headH = 20, gap = 28;
    const pw = small ? W - LW : (W - LW - gap) / 2;
    const ys = [];
    let y = 22;
    R.forEach((r, i) => { if (i === 0 || r.name !== R[i - 1].name) y += headH; ys.push(y + rowH / 2); y += rowH; });
    const blockH = y + 22;
    const H = small ? blockH * 2 : blockH;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, class: "exc-dots", role: "img", "aria-label": "Excess growth, dot plot" });
    const vals = R.flatMap((r) => [...r.eu, ...r.ru]).filter((v) => v > 0);
    const lo = Math.min(0.25, ...vals) * 0.85, hi = Math.max(4, ...vals) * 1.15;
    const ink = css("--text-primary"), grid = css("--grid"), axis = css("--axis");
    const labels = (dy) => R.forEach((r, i) => {
      if (i === 0 || r.name !== R[i - 1].name) {
        const g = el("text", { x: 0, y: dy + ys[i] - rowH / 2 - 6, class: "exc-dot-l" }, svg);
        g.textContent = r.name;
      }
      const c2 = el("text", { x: 10, y: dy + ys[i] + 4, class: "exc-dot-c" }, svg);
      c2.textContent = small ? r.ctrl.replace("against same HS4 headings", "same headings").replace("against same chapters", "same chapters") : r.ctrl;
    });
    const panel = (key, x0, dy, title) => {
      const sx = (v) => x0 + ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (pw - 34);
      const t = el("text", { x: x0, y: dy + 12, class: "exc-dot-h" }, svg); t.textContent = title;
      const yb = dy + ys[ys.length - 1] + rowH / 2;
      for (const tk of [0.25, 0.5, 1, 2, 4].filter((q) => q >= lo && q <= hi)) {
        el("line", { x1: sx(tk), x2: sx(tk), y1: dy + 20, y2: yb, stroke: tk === 1 ? axis : grid, "stroke-width": tk === 1 ? 1.25 : 1 }, svg);
        const l = el("text", { x: sx(tk), y: yb + 14, "text-anchor": "middle", class: "exc-dot-t" }, svg); l.textContent = `×${tk}`;
      }
      R.forEach((r, i) => {
        const cy = dy + ys[i];
        const [a, b] = r[key];
        if (a == null && b == null) { const n = el("text", { x: x0, y: cy + 4, class: "exc-dot-t" }, svg); n.textContent = "too small"; return; }
        if (a != null && b != null) el("line", { x1: sx(a), x2: sx(b), y1: cy, y2: cy, stroke: ink, "stroke-opacity": 0.35 }, svg);
        if (b != null) el("circle", { cx: sx(b), cy, r: 4.5, fill: css("--surface-1"), stroke: ink, "stroke-width": 1.5 }, svg);
        if (a != null) el("circle", { cx: sx(a), cy, r: 4.5, fill: ink }, svg);
        const right = a != null && (b == null || a >= b);
        const lab = el("text", { x: sx(a ?? b) + (right ? 9 : -9), y: cy + 4, "text-anchor": right ? "start" : "end", class: "exc-dot-v" }, svg);
        lab.textContent = a != null ? fmtX(a) : "";
      });
    };
    labels(0);
    panel("eu", LW, 0, "From the EU");
    if (small) { labels(blockH); panel("ru", LW, blockH, "To Russia"); }
    else panel("ru", LW + pw + gap, 0, "To Russia");
    box.replaceChildren(svg);
  }

  function excessStudy() {
    const E = D.excess, meta = E.meta, miss = new Set(meta.missing);
    const val = {};
    for (const r of E.rows) val[`${r[0]}|${r[1]}|${r[3]}|${r[2]}`] = r[4];
    const ser = (flow, dest, k) => YEARS.map((y) => (miss.has(`${flow}|${dest}|${y}`) ? null : val[`${flow}|${dest}|${k}|${y}`] ?? null));
    const idx = (v) => { const b = baseOf(v); return v.map((x) => (x == null || b == null || b < MIN_BASE ? null : x / b)); };
    const ROUTE = ["KZ", "KG", "UZ"].filter((c) => meta.countries[c]), COMP = ["GE", "AZ", "MN"].filter((c) => meta.countries[c]);
    const name = (c) => meta.countries[c].name;
    const after = YEARS.filter((y) => y >= 2022);
    // A leg is "too small" when the listed goods are under MIN_BASE a year before or after the war.
    const avgOf = (v, ys) => { const a = ys.map((y) => v[YEARS.indexOf(y)]).filter((x) => x != null); return a.length ? a.reduce((p, q) => p + q, 0) / a.length : null; };
    const tooSmall = (flow, c) => { const L = ser(flow, c, "listed"); const b = baseOf(L), a = avgOf(L, after); return b == null || b < MIN_BASE || a == null || a < MIN_BASE; };
    // Countries of a group added together; only years that all of them report.
    const pooled = (flow, cs, listed, other) => {
      const sum = (k) => YEARS.map((_, i) => { let t = 0; for (const c of cs) { const v = ser(flow, c, k)[i]; if (v == null) return null; t += v; } return t; });
      const L = sum(listed), O = sum(other);
      const bl = baseOf(L), bo = baseOf(O), al = avgOf(L, after), ao = avgOf(O, after);
      return bl && bo && al != null && ao && bl >= MIN_BASE ? (al / bl) / (ao / bo) : null;
    };
    const eaeu = ROUTE.filter((c) => meta.countries[c].eaeu), out = ROUTE.filter((c) => !meta.countries[c].eaeu);
    const list = (a) => a.map(name).join(", ").replace(/, ([^,]*)$/, " and $1");
    {
      const a = pooled("ru", eaeu, "listed", "other_ch"), b = pooled("ru", eaeu, "listed_nb", "other_ch");
      const c = pooled("ru", out, "listed", "other_ch"), d = pooled("ru", out, "listed_nb", "other_ch");
      const word = (v) => (v >= 1.1 ? "faster" : v <= 0.9 ? "more slowly" : "at the same rate");
      const than = (v) => (word(v) === "at the same rate" ? "at the same rate as" : `${word(v)} than`);
      const wa = a == null ? null : word(a), wb = b == null ? null : word(b);
      document.getElementById("exc-h").textContent = wa == null || wb == null ? "Battlefield goods compared with similar goods"
        : wa === wb ? `Battlefield goods sent to Russia grew ${than(a)} other machines and electronics`
        : wa !== "at the same rate" && wb !== "at the same rate" ? `Without bearings, battlefield goods sent to Russia grew ${than(b)} other machines and electronics`
        : `Battlefield goods sent to Russia grew ${than(a)} other machines and electronics; without bearings, they grew ${wb}`;
      document.getElementById("exc-sub").textContent = a == null ? "" :
        `${list(eaeu)} ${eaeu.length > 1 ? "are" : "is"} in the EAEU customs union, so there are no customs checks on ${eaeu.length > 1 ? "their borders" : "its border"} with Russia. In 2022–25, compared with the ${baseLabel()}, the battlefield goods that ${eaeu.length > 1 ? "they" : "it"} sent to Russia grew ${pace(a)} other machines and electronics. ` +
        `Without bearings, they grew ${pace(b)} the other goods.` +
        (c != null ? ` ${list(out)} ${out.length > 1 ? "are" : "is"} not in the customs union. ${out.length > 1 ? "Their" : "Its"} battlefield goods grew ${pace(c)} the other goods` + (pace(c) === pace(d) ? ", with and without bearings." : `. Without bearings, they grew ${pace(d)} the other goods.`) : "");
    }
    // One log scale for every chart in the grid.
    const all = [];
    const cells = {};
    for (const c of [...ROUTE, ...COMP]) for (const f of ["eu", "ru"]) {
      if (tooSmall(f, c) && f === "ru") continue;
      const [L, Lnb, O] = ["listed", "listed_nb", "other_ch"].map((k) => idx(ser(f, c, k)));
      const rel = (a) => a.map((v, i) => (v == null || O[i] == null || !O[i] ? null : v / O[i]));
      cells[`${f}|${c}`] = [rel(L), rel(Lnb)];
      all.push(...cells[`${f}|${c}`].flat().filter((v) => v > 0));
    }
    const dom = [Math.min(...all, 1) * 0.8, Math.max(...all, 1) * 1.15];
    const grid = document.getElementById("exc-grid");
    const kids = [];
    for (const c of [...ROUTE, ...COMP]) {
      if (c === COMP[0]) kids.push(h("h3", { class: "ctl-group", text: "Comparison countries, outside the EAEU" }));
      const ru = cells[`ru|${c}`]
        ? h("div", { class: "chart sm" })
        : h("p", { class: "exc-small", text: `Too small to compare. Battlefield goods were ${fmtMoney(baseOf(ser("ru", c, "listed")) || 0)} a year before the war and ${fmtMoney(avgOf(ser("ru", c, "listed"), after) || 0)} a year in 2022–25.` });
      kids.push(h("div", { class: "ctl-row", "data-c": c }, [
        h("div", { class: "ctl-name", text: name(c) + (meta.countries[c].eaeu ? " (EAEU)" : "") }),
        h("figure", {}, [h("figcaption", { class: "mobile-only", text: "From the EU" }), h("div", { class: "chart sm" })]),
        h("figure", {}, [h("figcaption", { class: "mobile-only", text: "To Russia" }), ru]),
      ]));
    }
    grid.replaceChildren(...kids);
    const xt = (t) => `×${t < 1 ? t : t.toLocaleString("en-US")}`;
    for (const row of grid.querySelectorAll(".ctl-row")) {
      const c = row.dataset.c, charts = row.querySelectorAll(".chart");
      ["eu", "ru"].forEach((f, i) => {
        const s = cells[`${f}|${c}`];
        if (!s || !charts[i]) return;
        lineChart(charts[i], {
          series: [
            { label: "all battlefield codes", endName: "all codes", color: FLOW[f].color, values: s[0] },
            { label: "without bearings", endName: "no bearings", color: FLOW[f].color, values: s[1], tint: 0.45 },
          ],
          fmt: fmtX, tickFmt: xt, log: true, baseline: 1, domain: dom, endNames: true,
          tickFilter: isPow10,
          aria: `${name(c)}, ${f === "eu" ? "EU exports" : "exports to Russia"}: growth of battlefield goods divided by growth of other goods, ×1 = alike`,
        });
      });
    }
    // The table: each group, two control groups, four results.
    const cell = (f, cs, l, o) => {
      if (f === "ru" && cs.every((c) => tooSmall("ru", c))) return h("td", { text: "too small" });
      const v = pooled(f, cs.filter((c) => !(f === "ru" && tooSmall("ru", c))), l, o);
      return h("td", { class: "chg", text: v == null ? "—" : fmtX(v) });
    };
    const groups = [[`${list(eaeu)} (EAEU)`, eaeu], [`${list(out)} (not EAEU)`, out], [list(COMP), COMP]];
    const ctrls = [["other_ch", "Other goods, same chapters"], ["other_hs4", "Other goods, same HS4 headings"]];
    const head = h("thead", {}, [
      h("tr", {}, [h("th", { text: "" }), h("th", { text: "" }), h("th", { colspan: 2, text: "From the EU" }), h("th", { colspan: 2, text: "To Russia" })]),
      h("tr", {}, [h("th", { text: "" }), h("th", { text: "Control goods" }), ...["All codes", "Without bearings", "All codes", "Without bearings"].map((t) => h("th", { text: t }))]),
    ]);
    const body = [];
    for (const [gname, cs] of groups) {
      if (!cs.length) continue;
      ctrls.forEach(([k, label], j) => body.push(h("tr", {}, [
        j === 0 ? h("th", { scope: "rowgroup", rowspan: 2, text: gname }) : null,
        h("td", { class: "lbl", text: label }),
        cell("eu", cs, "listed", k), cell("eu", cs, "listed_nb", k), cell("ru", cs, "listed", k), cell("ru", cs, "listed_nb", k),
      ].filter(Boolean))));
    }
    document.getElementById("exc-table").replaceChildren(head, h("tbody", {}, body));
    {
      const val2 = (f, cs, l, o) => {
        if (f === "ru" && cs.every((c) => tooSmall("ru", c))) return null;
        return pooled(f, cs.filter((c) => !(f === "ru" && tooSmall("ru", c))), l, o);
      };
      const R = [];
      for (const [gname, cs] of groups) if (cs.length) for (const [k, label] of ctrls) {
        R.push({ name: gname, ctrl: label.replace("Other goods, ", "against "), eu: [val2("eu", cs, "listed", k), val2("eu", cs, "listed_nb", k)], ru: [val2("ru", cs, "listed", k), val2("ru", cs, "listed_nb", k)] });
      }
      excessDots(document.getElementById("exc-dots"), R);
    }
    document.getElementById("exc-note").textContent =
      `The table divides the growth of battlefield goods by the growth of the other goods, for 2022–25 compared with the ${baseLabel()}. A value of ×1 means that both grew at the same rate. ` +
      `Countries in one group are added together. Both values are in the same currency, so prices and exchange rates do not change the ratio. ` +
      `The comparison within the same four-digit heading uses goods that are more similar. Goods can also move between codes inside one heading. Sales to Russia come from the exporting country's records, so they are a lower limit.`;
  }



  // ---------- mirror check, China leg ----------
  function chinaMirror() {
    if (!D.mirrorCn) return null;
    const M = D.mirrorCn, miss = new Set(M.meta.missing), names = M.meta.countries;
    const val = (c, side, y) => {
      if (miss.has(`${side}|${c}|${y}`) || miss.has(`${side}-listed|${c}|${y}`)) return null;
      const r = M.rows.find((x) => x[0] === c && x[1] === y && x[2] === side);
      return r ? r[3] : null;
    };
    const pick = state.baseline === "avg" ? D.baselineYears : [2021];
    const out = {};
    for (const c of Object.keys(names)) {
      const cn = YEARS.map((y) => val(c, "cn", y)), imp = YEARS.map((y) => val(c, "imp", y));
      const ratio = YEARS.map((_, i) => (cn[i] && imp[i] != null ? (100 * imp[i]) / cn[i] : null));
      let sc = 0, si = 0;
      for (const y of pick) { const i = YEARS.indexOf(y); if (cn[i] && imp[i] != null) { sc += cn[i]; si += imp[i]; } }
      const pre = sc ? (100 * si) / sc : null;
      out[names[c]] = { cn, imp, ratio, pre, excess: YEARS.map((_, i) => (pre != null && ratio[i] != null ? Math.max(0, (cn[i] * (pre - ratio[i])) / 100) : null)) };
    }
    return out;
  }
  function mirrorChina() {
    // Always current US dollars: the currency and price filters do not apply here.
    const usdM = (v) => (v == null ? "no data" : v >= 1000 ? `$${(v / 1000).toFixed(v >= 10000 ? 1 : 2)}bn` : `$${fmtM(v)}M`);
    const M = D.mirrorCn, miss = new Set(M.meta.missing), names = M.meta.countries;
    const val = (c, side, k, y) => {
      if (miss.has(`${side}|${c}|${y}`) || (k === "listed" && miss.has(`${side}-listed|${c}|${y}`))) return null;
      const r = M.rows.find((x) => x[0] === c && x[1] === y && x[2] === side);
      return r ? r[k === "listed" ? 3 : 4] : null;
    };
    const order = ["KZ", "KG", "UZ"].filter((c) => names[c]);
    const style = { KZ: { marker: "circle" }, KG: { marker: "square", tint: 0.5 }, UZ: { marker: "triangle" } };
    const pick = state.baseline === "avg" ? D.baselineYears : [2021];
    const data = {};
    for (const c of order) {
      const cn = YEARS.map((y) => val(c, "cn", "listed", y)), imp = YEARS.map((y) => val(c, "imp", "listed", y));
      const ratio = YEARS.map((_, i) => (cn[i] && imp[i] != null ? (100 * imp[i]) / cn[i] : null));
      let sc = 0, si = 0; const used = [];
      for (const y of pick) { const i = YEARS.indexOf(y); if (cn[i] && imp[i] != null) { sc += cn[i]; si += imp[i]; used.push(y); } }
      const pre = sc ? (100 * si) / sc : null;
      data[c] = { cn, imp, ratio, pre, used, excess: YEARS.map((_, i) => (pre != null && ratio[i] != null ? Math.max(0, (cn[i] * (pre - ratio[i])) / 100) : null)) };
    }
    const ly = YEARS.length - 1, yr = YEARS[ly];
    {
      let best = null;
      for (const c of order) data[c].ratio.forEach((v, i) => {
        // The largest fall relative to the country's own pre-war ratio (pre-war levels differ a lot).
        if (v != null && data[c].pre && YEARS[i] >= 2022 && (!best || 1 - v / data[c].pre > best.drop)) best = { c, i, v, drop: 1 - v / data[c].pre };
      });
      document.getElementById("mcn-h").textContent = best && best.drop > 0.1
        ? `Shipments from China are also missing: in ${YEARS[best.i]}, ${names[best.c]} recorded ${shareW(best.v / 100)} of what China reported, compared with ${shareW(data[best.c].pre / 100)} before the war`
        : "Check with Chinese records";
    }
    void style; void usdM;
    const head = ["Year"];
    for (const c of order) head.push(`${names[c]}: China's exports`, `${names[c]}: recorded imports`, `${names[c]}: ratio`);
    table(document.getElementById("mcn-table"), head, YEARS.map((y, i) => [String(y), ...order.flatMap((c) => [
      data[c].cn[i] == null ? "no data" : usdM(data[c].cn[i]), data[c].imp[i] == null ? "no data" : usdM(data[c].imp[i]), data[c].ratio[i] == null ? "—" : fmtPct(data[c].ratio[i]),
    ])]));
  }


  // ---------- price per kg: EU, China, to Russia ----------
  function uvStudy() {
    const U = D.unitValues, yr = state.uvYear;
    const NAMES = { KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const cell = {};
    for (const [leg, c, y, code, usd, kg, est] of U.rows) cell[`${leg}|${c}|${y}|${code}`] = { usd, kg, est, uv: usd / kg };
    const get = (leg, c, y, code) => cell[`${leg}|${c}|${y}|${code}`];
    const codesOf = (c, y) => [...new Set(U.rows.filter((r) => r[0] === "ru" && r[1] === c && r[2] === y).map((r) => r[3]))];
    const name = (code) => SHORT[code] || code;
    const fmtCode = (code) => `${code.slice(0, 4)}.${code.slice(4)}`;
    const uvf = (v) => (v == null ? "—" : v >= 100 ? `$${Math.round(v).toLocaleString("en-US")}` : `$${v.toFixed(v >= 10 ? 0 : 1)}`);
    const TOP = 6;
    // Rows: the largest codes to Russia with a weight, and an EU or China price to compare with.
    const blocks = ["KZ", "KG", "UZ"].map((c) => {
      const rows = codesOf(c, yr).map((code) => ({ code, ru: get("ru", c, yr, code), eu: get("eu", c, yr, code), cn: get("cn", c, yr, code) }))
        .filter((r) => r.ru && r.ru.usd >= 1e5 && (r.eu || r.cn) && !(c === "UZ" && r.ru.est))
        .sort((a, b) => b.ru.usd - a.ru.usd).slice(0, TOP);
      return { c, rows };
    }).filter((b) => b.rows.length);
    // Headline: for each country, the share of the value to Russia in codes priced nearer the EU than China.
    // China's price from China's own records ("cn"), or from the importer's records ("cm") as a check.
    const nearShare = (c, cnLeg) => {
      let e = 0, t = 0;
      for (const code of codesOf(c, yr)) {
        const r = get("ru", c, yr, code), eu = get("eu", c, yr, code), cn = get(cnLeg, c, yr, code);
        if (!r || !eu || !cn || r.est) continue;
        t += r.usd;
        if (Math.abs(Math.log(r.uv / eu.uv)) < Math.abs(Math.log(r.uv / cn.uv))) e += r.usd;
      }
      return t ? (100 * e) / t : null;
    };
    {
      const near = blocks.map(({ c }) => {
        let e = 0, t = 0;
        for (const code of codesOf(c, yr)) {
          const r = get("ru", c, yr, code), eu = get("eu", c, yr, code), cn = get("cn", c, yr, code);
          if (!r || !eu || !cn || r.est) continue;
          t += r.usd;
          if (Math.abs(Math.log(r.uv / eu.uv)) < Math.abs(Math.log(r.uv / cn.uv))) e += r.usd;
        }
        return { c, share: t ? (100 * e) / t : null };
      }).filter((x) => x.share != null && x.c !== "UZ");
      // Largest share first: "71% of Kyrgyzstan's ...; for Kazakhstan, 27%".
      near.sort((a, b) => b.share - a.share);
      document.getElementById("uv-h").textContent = near.length
        ? `${near[0].share >= 60 ? "Most" : near[0].share > 50 ? "More than half" : capW(shareW(near[0].share / 100))} of ${NAMES[near[0].c]}'s sales to Russia ${near[0].share > 50 ? "are" : "is"} at prices close to EU prices` +
          near.slice(1).map((x) => `; for ${NAMES[x.c]}, the share is ${shareW(x.share / 100)}`).join("")
        : "Price per kilogram";
      const k = get("ru", "KG", yr, "851762"), ke = get("eu", "KG", yr, "851762"), kc = get("cn", "KG", yr, "851762");
      const z = get("ru", "KZ", yr, "851762"), ze = get("eu", "KZ", yr, "851762"), zc = get("cn", "KZ", yr, "851762");
      const check = near.map((x) => ({ c: x.c, a: x.share, b: nearShare(x.c, "cm") })).filter((x) => x.b != null);
      const side = (r, e, cn) => (Math.abs(Math.log(r.uv / e.uv)) < Math.abs(Math.log(r.uv / cn.uv)) ? "about the EU price" : "about the Chinese price");
      document.getElementById("uv-sub").textContent = (k && ke && kc && z && ze && zc
        ? `One example is routers and data transmitters (8517.62). In ${yr}, Kyrgyzstan sold them to Russia at ${side(k, ke, kc)}. Kazakhstan sold them at ${side(z, ze, zc)}. `
        : "") + (check.length
          ? check.every((x) => Math.abs(x.b - x.a) < 5)
            ? "If China's prices are taken from the importers' records, the shares change very little."
            : "If China's prices are taken from the importers' records, the shares are " + check.map((x) => `${Math.round(x.b)}% for ${NAMES[x.c]}`).join(" and ") + "."
          : "");
    }
    // One log scale for all rows.
    const all = blocks.flatMap((b) => b.rows.flatMap((r) => [r.ru, r.eu, r.cn].filter(Boolean).map((x) => x.uv)));
    const lo = 10 ** Math.floor(Math.log10(Math.min(...all))), hi = 10 ** Math.ceil(Math.log10(Math.max(...all)));
    const box = document.getElementById("uv-plot");
    const W = box.clientWidth || 700, small = W < 560;
    const L = small ? 130 : 250, R = small ? 54 : 84, rowH = 24, top = 22;
    const x = (v) => L + ((Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * (W - L - R);
    const ticks = []; for (let t = lo; t <= hi * 1.0001; t *= 10) ticks.push(t);
    const kids = [];
    for (const b of blocks) {
      const H = top + b.rows.length * rowH + 6;
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", class: "uv-svg", role: "img",
        "aria-label": `${NAMES[b.c]}, ${yr}: price per kg of the largest listed codes, from the EU, from China and to Russia` });
      for (const t of ticks) {
        el("line", { x1: x(t), x2: x(t), y1: top - 4, y2: H - 4, class: "uv-grid" }, svg);
        const tx = el("text", { x: x(t), y: 12, "text-anchor": "middle", class: "uv-tick" }, svg);
        tx.textContent = t >= 1000 && small ? `$${t / 1000}k` : t >= 1 ? `$${t.toLocaleString("en-US")}` : `$${t}`;
      }
      if (!small) {
        const vt = el("text", { x: W - 2, y: 12, "text-anchor": "end", class: "uv-tick" }, svg);
        vt.textContent = "to Russia";
      }
      b.rows.forEach((r, i) => {
        const y = top + i * rowH + rowH / 2;
        const lab = el("text", { x: 0, y: y + 4, class: "uv-lbl" }, svg);
        // on phones a short name still says what the goods are; a code alone means nothing to most readers
        lab.textContent = small ? (name(r.code).length > 16 ? `${name(r.code).slice(0, 15)}…` : name(r.code)) : `${fmtCode(r.code)} ${name(r.code)}`;
        const pts = [["eu", r.eu, "--flow-eu"], ["cn", r.cn, "--text-primary"], ["ru", r.ru, "--flow-ru"]].filter((p) => p[1]);
        const xs = pts.map((p) => x(p[1].uv));
        el("line", { x1: Math.min(...xs), x2: Math.max(...xs), y1: y, y2: y, class: "uv-span" }, svg);
        for (const [leg, v, col] of pts) {
          const dot = el("circle", { cx: x(v.uv), cy: y, r: leg === "ru" ? 5.5 : 4.5, fill: v.est ? css("--paper") : css(col), stroke: css(col), "stroke-width": 2, tabindex: 0, class: "uv-dot" }, svg);
          const label = { eu: "from the EU", cn: "from China", ru: "to Russia" }[leg];
          const tip = (cx, cy) => showTip(cx, cy, `${fmtCode(r.code)} ${name(r.code)}, ${yr}`, [{ color: css(col), value: `${uvf(v.uv)} a kg`, label: `${label}${v.est ? " (weight estimated)" : ""}, ${moneyK(v.usd)}` }]);
          dot.addEventListener("pointermove", (e) => tip(e.clientX, e.clientY));
          dot.addEventListener("pointerleave", hideTip);
          dot.addEventListener("focus", () => { const q = dot.getBoundingClientRect(); tip(q.left, q.top); });
          dot.addEventListener("blur", hideTip);
        }
        const val = el("text", { x: W - 2, y: y + 4, "text-anchor": "end", class: "uv-val" }, svg);
        val.textContent = moneyK(r.ru.usd);
      });
      kids.push(h("div", { class: "uv-block" }, [h("h3", { class: "ctl-group", text: NAMES[b.c] }), svg]));
    }
    box.replaceChildren(...kids);

    // The price index table: per country, against the EU and against China, with and without bearings.
    const index = (c, y, ref, noBear) => {
      let v = 0, at = 0;
      for (const code of codesOf(c, y)) {
        if (noBear && code.startsWith("8482")) continue;
        const r = get("ru", c, y, code), s = get(ref, c, y, code);
        if (!r || !s) continue;
        v += r.usd; at += r.kg * s.uv;
      }
      return at ? v / at : null;
    };
    // Small multiples (one log scale, ×1 line) instead of 84 numbers; the "without bearings" lines only
    // where they differ from the full lines (bearings matter only where they are a large part of sales).
    const UVC = ["KZ", "KG", "UZ"];
    const IX = {};
    for (const c of UVC) {
      const s = { eu: YEARS.map((y) => index(c, y, "eu", false)), cn: YEARS.map((y) => index(c, y, "cn", false)),
        euNb: YEARS.map((y) => index(c, y, "eu", true)), cnNb: YEARS.map((y) => index(c, y, "cn", true)) };
      const differs = (a, b) => a.some((v, i) => v != null && b[i] != null && Math.abs(Math.log(v / b[i])) > 0.15);
      s.nb = differs(s.eu, s.euNb) || differs(s.cn, s.cnNb);
      IX[c] = s;
    }
    const ixAll = UVC.flatMap((c) => [...IX[c].eu, ...IX[c].cn, ...(IX[c].nb ? [...IX[c].euNb, ...IX[c].cnNb] : [])]).filter((v) => v > 0);
    const ixDom = [Math.min(...ixAll, 0.5) * 0.8, Math.max(...ixAll, 2) * 1.2];
    const ixBox = document.getElementById("uv-index");
    ixBox.replaceChildren(...UVC.map((c) => h("figure", {}, [h("figcaption", { text: NAMES[c] }), h("div", { class: "chart sm" })])));
    UVC.forEach((c, k) => lineChart(ixBox.children[k].querySelector(".chart"), {
      series: [
        { label: "against EU prices", endName: "vs EU", color: FLOW.eu.color, values: IX[c].eu },
        { label: "against China prices", endName: "vs China", color: "--text-primary", marker: "square", values: IX[c].cn },
        ...(IX[c].nb ? [
          { label: "against EU prices, without bearings", endName: "vs EU, no bearings", color: FLOW.eu.color, tint: 0.45, values: IX[c].euNb },
          { label: "against China prices, without bearings", endName: "vs China, no bearings", color: "--text-primary", marker: "square", tint: 0.45, values: IX[c].cnNb },
        ] : []),
      ],
      fmt: (v) => (v == null ? "—" : `×${v < 10 ? v.toFixed(2) : Math.round(v)}`), tickFmt: (t) => `×${t}`, log: true, baseline: 1, domain: ixDom, endNames: true,
      tickFilter: (t) => [0.1, 0.5, 1, 2, 10].includes(t),
      aria: `${NAMES[c]}: value of exports to Russia divided by the same kilograms at EU and at Chinese prices`,
    }));
    const head = h("thead", {}, h("tr", {}, [h("th", { text: "" }), h("th", { text: "Against" }), ...YEARS.map((y) => h("th", { text: String(y) }))]));
    const body = [];
    for (const c of UVC) {
      const lines = [["eu", "EU prices"], ["cn", "China prices"], ...(IX[c].nb ? [["euNb", "EU prices, without bearings"], ["cnNb", "China prices, without bearings"]] : [])];
      lines.forEach(([k, lab], j) => {
        body.push(h("tr", {}, [
          j === 0 ? h("th", { scope: "rowgroup", rowspan: lines.length, text: NAMES[c] }) : null,
          h("td", { class: "lbl", text: lab }),
          ...YEARS.map((y, i) => { const v = IX[c][k][i]; return h("td", { class: y === yr ? "chg" : "", text: v == null ? "—" : `×${v < 10 ? v.toFixed(2) : Math.round(v)}` }); }),
        ].filter(Boolean)));
      });
    }
    document.getElementById("uv-table").replaceChildren(head, h("tbody", {}, body));
    document.getElementById("uv-note").textContent =
      "In the index, ×1 means that the goods sent to Russia have the same price per kilogram as the supplier's goods under the same codes. Below ×1, the goods sent to Russia are cheaper. " +
      "Only codes with weights on both legs are counted. A few small codes can change the index for Kyrgyzstan and Uzbekistan by a large amount.";
  }


  // ---------- sanctions designations next to the flows ----------
  function designationStudy() {
    const S = D.designations;
    const NAMES = { KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const group = (l) => (l.startsWith("US") ? "US" : l);
    const COL = { US: "--text-primary", UK: "--c-kz", EU: "--flow-eu" };
    const order = ["KZ", "KG", "UZ"];
    const flows = S.flows;
    const months = [...new Set(order.flatMap((c) => (flows[c] || []).map((x) => x[0])))].sort().filter((m) => m >= "2022-01"); // the store starts in 2021, for the 6 months before early events
    const last = months[months.length - 1];
    const dmonths = [...new Set(S.rows.map((r) => r[2].slice(0, 7)))].filter((m) => m > last);
    const all = [...months, ...dmonths].sort();
    const fmtD = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    // Headline and summary from the data.
    {
      const count = Object.fromEntries(order.map((c) => [c, S.rows.filter((r) => r[1] === c).length]));
      const total = S.rows.length;
      const top = [...order].sort((a, b) => count[b] - count[a])[0];
      const avg = (c, from, to) => { const v = (flows[c] || []).filter((x) => x[0] >= from && x[0] <= to && x[1] != null).map((x) => x[1]); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
      const lastM = (c) => { const f = (flows[c] || []).filter((x) => x[1] != null); return f.length ? f[f.length - 1][0] : null; };
      const back12 = (m) => { const [y, mo] = m.split("-").map(Number); const t = y * 12 + mo - 1 - 11; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
      document.getElementById("des-h").textContent = `${capW(shareW(count[top] / total))} of the ${total} blacklisted organisations are in ${NAMES[top]}`;
      const and = (a) => a.join(", ").replace(/, ([^,]*)$/, " and $1");
      const chg = order.map((c) => {
        const lm = lastM(c), a = avg(c, "2023-01", "2023-12"), b = lm ? avg(c, back12(lm), lm) : null;
        return a && b != null ? { c, g: grew(b / a) } : null;
      }).filter(Boolean);
      // "Kazakhstan's sales to Russia fell by about 40%, Kyrgyzstan's by more than two thirds ...": drop a repeated verb.
      const verb = (g) => g.split(" ")[0];
      const phr = chg.map((x, i) => (i === 0 ? `${NAMES[x.c]}'s sales to Russia ${x.g}`
        : `${NAMES[x.c]}'s ${verb(x.g) === verb(chg[0].g) && /^(fell|rose) by/.test(x.g) ? x.g.replace(/^\S+ /, "") : x.g}`));
      document.getElementById("des-sub").textContent =
        `${and(order.map((c, i) => `${NAMES[c]} ${i ? "" : "has "}${count[c]}`))}. ` +
        (phr.length ? `Since 2023, ${and(phr)}.` : "");
    }
    // The monthly chart with every listing on it is in enforcementTimeline (Part 4 opener); here only the list.
    table(document.getElementById("des-table"), ["Date", "Country", "List", "Organisation", "Also listed with"],
      S.rows.map((r) => [r[2] + (r[4] ? " (first seen)" : ""), NAMES[r[1]], r[0], r[3], r[5] || ""]));
  }


  // ---------- how much reached Russia: through the country (a range), and sold by its companies ----------
  function estimateStudy() {
    const E = D.estimate, M = E.meta, N = M.names;
    const ix = Object.fromEntries(E.cols.map((c, i) => [c, i]));
    const rows = E.rows.map((r) => Object.fromEntries(E.cols.map((c) => [c, r[ix[c]]])));
    const get = (c, y) => rows.find((r) => r.country === c && r.year === y);
    const usd = (v) => (v == null ? "—" : v < 500 ? "$0" : v >= 1e9 ? `$${(v / 1e9).toFixed(2)}bn` : v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e8 ? 0 : 1)}M` : `$${Math.round(v / 1e3)}k`);
    const ly = Math.max(...rows.map((r) => r.year));
    {
      const kg = get("KG", ly);
      document.getElementById("est-h").textContent = kg && kg.high != null
        ? `In ${ly} Kyrgyzstan reported ${usd(kg.recorded)} of battlefield goods sold to Russia; up to ${usd(kg.high - kg.recorded)} more entered the country without an import record`
        : "How much reached Russia through each country";
      const ratioW = (q) => (q >= 1.9 ? `about ${Math.round(q) <= 12 ? NUMW[Math.round(q)] : Math.round(q / 10) * 10} times the recorded value` : q >= 1.1 ? `about ${round10((q - 1) * 100)}% above the recorded value` : "close to the recorded value");
      document.getElementById("est-sub").textContent = `In ${ly}, the ceiling for goods passing through was ` + ["KG", "KZ", "UZ"].map((c) => {
        const r = get(c, ly);
        return r ? (r.high != null && r.low > 0 ? `${ratioW(r.high / r.low)} for ${N[c]}` : `not measurable for ${N[c]}`) : "";
      }).filter(Boolean).join(", ").replace(/, ([^,]*)$/, " and $1") + ". The table under the chart gives all values." +
        (kg && kg.eu_priced_share != null ? ` ${kg.eu_priced_share > 0.5 ? "Most" : shareW(kg.eu_priced_share).replace(/^./, (x) => x.toUpperCase())} of the value of Kyrgyzstan's recorded exports to Russia is in codes with prices close to EU prices (see Price per kilogram).` : "");
      const S = M.sellers;
      document.getElementById("est-sellers").replaceChildren(
        `${S.KG > 1.5 * S.measured_recorded_KG ? "Russia's customs records give a larger value. " : ""}In ${S.period.replace("-", "–")} Russian customs recorded `, h("b", { text: usd(S.KG) }),
        ` of battlefield goods sold by Kyrgyz companies. ` +
        (S.KG >= 1.9 * S.measured_recorded_KG ? `This is about ${NUMW[Math.round(S.KG / S.measured_recorded_KG)] || Math.round(S.KG / S.measured_recorded_KG)} times the value that Kyrgyzstan reported as exports to Russia in the same months.` : `This is more than the value that Kyrgyzstan reported as exports to Russia in the same months.`) + ` The black mark on the chart shows this value. ` +
        `Most of these goods were shipped from other countries, mainly China and Hong Kong. By country of dispatch, Kyrgyzstan is not in the top ten. ` +
        `Kazakh and Uzbek companies are also not in the top ten sellers.`
      );
      document.getElementById("est-note").replaceChildren(
        "Source of the Russian customs data: ",
        h("a", { href: S.source, target: "_blank", rel: "noopener", text: "KSE, “Challenges of Export Controls Enforcement” (January 2024), Appendix 3" }),
        ". KSE states that these records do not include all trade inside the EAEU, so they cannot measure the physical movement of goods through Kazakhstan or Kyrgyzstan. The missing imports come from the ",
        h("a", { href: "methods.html#mirror", text: "mirror checks" }),
        ". Kazakhstan has no import data for 2022, so it has no ceiling for that year. The ceiling assumes that every missing shipment went on to Russia. Some shipments may have stayed in the country without a record, so the true value is below the ceiling. " +
        "Uzbekistan's ceiling is high because its recorded imports from China fell far below its pre-war ratio, which was above 100%. Part of this fall may come from a change in how Uzbekistan records the country of origin. ",
        ...(() => {
          // Hong Kong is not a leg of the ceiling: its largest year to one country, as a known gap.
          const SP = D.suppliers;
          if (!SP) return [];
          const by = {};
          for (const r of SP.rows) if (r[0] === "hk" && r[1] !== "RU" && r[4] != null) by[`${r[1]}|${r[2]}`] = (by[`${r[1]}|${r[2]}`] || 0) + r[4];
          const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
          if (!top) return [];
          const [c, y] = top[0].split("|");
          return [`Hong Kong is not part of the ceiling. In ${y} it shipped ${usd(top[1] * 1e6)} (current US dollars) of these goods to ${N[c]}. Importers record such goods by their country of origin, which is mostly China. If these goods were added to the China leg, they would be counted twice. This is a known gap.`];
        })(),
      );
    }
    // Range plot: one row a country and year, on a LINEAR dollar scale. The question is "how much", so the
    // bar's length must be dollars: on a log scale a $0.8M–$198M range looked wider than $229M–$869M.
    const box = document.getElementById("est-plot");
    const W = box.clientWidth || 700, small = W < 560;
    const L = small ? 92 : 140, R = small ? 8 : 150, rowH = 22, top = 22;
    const S2 = M.sellers;
    const vals = [...rows.flatMap((r) => [r.recorded, r.low, r.high]), S2 ? S2.KG : 0].filter((v) => v > 0);
    const ticksE = niceTicks(Math.max(...vals) / 1e6, small ? 3 : 5).map((t) => t * 1e6);
    const hi = ticksE[ticksE.length - 1];
    const x = (v) => L + (Math.max(0, v) / hi) * (W - L - R);
    const order = ["KG", "KZ", "UZ"];
    const list = order.flatMap((c) => rows.filter((r) => r.country === c).sort((a, b) => a.year - b.year));
    const H = top + list.length * rowH + order.length * 10 + 8;
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", class: "est-svg", role: "img", "aria-label": "Recorded exports to Russia and the estimated range, by country and year" });
    for (const t of ticksE) {
      el("line", { x1: x(t), x2: x(t), y1: top - 4, y2: H - 4, class: "uv-grid" }, svg);
      const tx = el("text", { x: x(t), y: 12, "text-anchor": "middle", class: "uv-tick" }, svg);
      tx.textContent = t === 0 ? "0" : t >= 1e9 ? `$${t / 1e9}bn` : `$${t / 1e6}M`;
    }
    let y = top, prev = null;
    for (const r of list) {
      if (r.country !== prev) { y += prev ? 10 : 0; prev = r.country; }
      const cy = y + rowH / 2;
      const lab = el("text", { x: 0, y: cy + 4, class: "uv-lbl" }, svg);
      lab.textContent = `${N[r.country]} ${small ? String(r.year).slice(2) : r.year}`;
      if (r.high != null) el("rect", { x: x(r.low), y: cy - 5, width: Math.max(1, x(r.high) - x(r.low)), height: 10, class: "est-range" }, svg);
      const dot = el("circle", { cx: x(r.recorded), cy, r: 4.5, class: "est-rec", tabindex: 0 }, svg);
      const tip = (px, py) => showTip(px, py, `${N[r.country]}, ${r.year}`, [
        { color: css("--flow-ru"), value: usd(r.recorded), label: "recorded exports to Russia" },
        { color: css("--ink-3"), value: `${usd(r.eu_gap)} + ${usd(r.china_gap)}`, label: "missing imports, EU + China legs" },
        { color: css("--ink-3"), value: r.high != null ? `${usd(r.low)}–${usd(r.high)}` : "no ceiling", label: "range" },
      ]);
      dot.addEventListener("pointermove", (e) => tip(e.clientX, e.clientY));
      dot.addEventListener("pointerleave", hideTip);
      dot.addEventListener("focus", () => { const q = dot.getBoundingClientRect(); tip(q.left, q.top); });
      dot.addEventListener("blur", hideTip);
      // the second method on the same scale: Russia's own records of Kyrgyz sellers (Jan–Oct only)
      if (S2 && r.country === "KG" && String(r.year) === (String(S2.period).match(/\d{4}/) || [""])[0]) {
        const sx = x(S2.KG);
        const mk = el("path", { d: `M${sx},${cy - 6}L${sx + 6},${cy}L${sx},${cy + 6}L${sx - 6},${cy}Z`, class: "est-seller", tabindex: 0 }, svg);
        const st = (px, py) => showTip(px, py, `Kyrgyzstan, ${S2.period.replace("-", "–")}`, [{ color: css("--ink"), value: usd(S2.KG), label: "sold by Kyrgyz companies, in Russia's customs records (KSE)" }]);
        mk.addEventListener("pointermove", (e) => st(e.clientX, e.clientY));
        mk.addEventListener("pointerleave", hideTip);
        mk.addEventListener("focus", () => { const q = mk.getBoundingClientRect(); st(q.left, q.top); });
        mk.addEventListener("blur", hideTip);
      }
      if (!small) {
        const v = el("text", { x: W - 2, y: cy + 4, "text-anchor": "end", class: "uv-val" }, svg);
        v.textContent = r.high != null ? `${usd(r.low)}–${usd(r.high)}` : `${usd(r.low)}, no ceiling`;
      }
      y += rowH;
    }
    box.replaceChildren(svg);
    // The table: every part, so each number can be checked.
    const head = h("thead", {}, h("tr", {}, ["", "Year", "Recorded", "Missing imports, EU leg", "Missing imports, China leg", "Through the country"].map((t) => h("th", { text: t }))));
    const body = list.map((r) => h("tr", {}, [
      h("th", { scope: "row", text: N[r.country] }), h("td", { text: String(r.year) }), h("td", { text: usd(r.recorded) }),
      h("td", { text: r.eu_gap == null ? "no data" : usd(r.eu_gap) }), h("td", { text: r.china_gap == null ? "no data" : usd(r.china_gap) }),
      h("td", { class: "chg", text: r.high != null ? `${usd(r.low)}–${usd(r.high)}` : `${usd(r.low)}, no ceiling` }),
    ]));
    document.getElementById("est-table").replaceChildren(head, h("tbody", {}, body));
  }


  // ---------- code explorer: one code, the whole route ----------
  function codeExplorer() {
    const code = state.xpCode;
    const NAME = { KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const order = ["KZ", "KG", "UZ"];
    const usdM = (v) => (v == null ? "—" : v >= 1000 ? `$${(v / 1000).toFixed(2)}bn` : v >= 1 ? `$${v.toFixed(v >= 100 ? 0 : 1)}M` : v >= 0.001 ? `$${Math.round(v * 1000)}k` : v > 0 ? "<$1k" : "$0");
    const meta = chplByCode[code] || {};
    // annual series in $M, current US dollars
    const fromCodes = (flow, iso) => {
      const name = NAME[iso];
      return YEARS.map((y) => {
        if (!isAvail(flow, name, y)) return null;
        let t = 0;
        for (const r of D.codes) if (r[0] === flow && r[1] === name && r[2] === y && r[3] === code && r[4] != null) t += r[4];
        return t;
      });
    };
    const sup = (s, iso) => {
      const miss = new Set((D.suppliers && D.suppliers.meta.missing) || []);
      return YEARS.map((y) => {
        if (miss.has(`${s}|${iso}|${y}`)) return null;
        let t = 0;
        for (const r of D.suppliers.rows) if (r[0] === s && r[1] === iso && r[2] === y && r[3] === code && r[4] != null) t += r[4];
        return t;
      });
    };
    const cnImp = (iso) => {
      const have = new Set((D.cnImports || []).filter((r) => r[0] === iso).map((r) => r[1]));
      return YEARS.map((y) => {
        if (!have.has(y)) return null;
        const r = D.cnImports.find((q) => q[0] === iso && q[1] === y && q[2] === code);
        return r ? r[3] : 0;
      });
    };
    const data = Object.fromEntries(order.map((iso) => [iso, {
      eu: sup("eu", iso), cn: sup("cn", iso), hk: sup("hk", iso), ru: fromCodes("ru", iso), mi: fromCodes("mi", iso), cm: cnImp(iso),
    }]));
    const ly = YEARS.length - 1, yr = YEARS[ly];

    // what the code is
    const tier = meta.tier;
    document.getElementById("xp-what").replaceChildren(
      h("b", { text: `${fmtCode(code)} ${SHORT[code] || meta.description || ""}` }),
      `. ${meta.description || ""}. ${TIER_NAMES[tier] || ""}${TIER_USE[tier] ? ` (${TIER_USE[tier].toLowerCase()})` : ""}.` +
      (CODE_USE[code] ? ` ${CODE_USE[code]}.` : "") +
      (D.art12f.includes(code) ? " Covered by the EU's April 2026 export ban on Kyrgyzstan." : "") +
      (D.excluded.includes(code) ? " Left out of the 49-code basket, as there is no comparable data before 2022." : ""),
    );
    // found in Russian weapons (IISS/CAR teardowns, part types linked to codes by us)
    {
      const W = (D.weapons || []).filter((r) => r[0] === code);
      const src = h("a", { href: "https://www.iiss.org/globalassets/media-library---content--migration/files/research-papers/2025/09/pub25-094-tracking-the-components-of-missiles-and-uavs-used-by-russia-in-ukraine.pdf", target: "_blank", rel: "noopener", text: "IISS and Conflict Armament Research (2025)" });
      document.getElementById("xp-weapons").replaceChildren(
        h("h3", { class: "ctl-group", text: "Found in Russian weapons" }),
        W.length
          ? h("ul", { class: "xp-wlist" }, W.map((r) => h("li", {}, [h("b", { text: r[1] }), `: ${r[2]} (${String(r[3]).includes(";") ? `pp. ${String(r[3]).replace(/;\s*/g, ", ")}` : `p. ${r[3]}`})` + (r[4] ? `; ${r[4]}` : "") + "."])))
          : h("p", { class: "aside", text: "The IISS/CAR report names no part under this code. The EU put each code on its list because the goods were found in, or are critical to, Russian weapon systems used in Ukraine." }),
        h("p", { class: "aside" }, ["Source: ", src, ". The report lists types of parts. We matched the parts to customs codes ourselves, and some parts fit more than one code. In CAR's sample, more than 25% of Shahed-136 parts and about 40% of Kh-69 parts are in tier 1. Less than 10% of all parts are outside the list (p. 11; page numbers as printed)."]),
      );
    }
    // the finding: largest route to Russia, and the supply into it
    {
      const best = order.map((iso) => ({ iso, v: data[iso].ru[ly] })).filter((x) => x.v != null).sort((a, b) => b.v - a.v)[0];
      const tot = (k) => order.reduce((t, iso) => t + (data[iso][k][ly] || 0), 0);
      document.getElementById("xp-sub").textContent =
        `In ${yr} the EU shipped ${usdM(tot("eu"))} of this code to the three countries, China ${usdM(tot("cn"))} and Hong Kong ${usdM(tot("hk"))}. ` +
        (best && best.v > 0
          ? `The three recorded ${usdM(tot("ru"))} of exports to Russia, most of it from ${NAME[best.iso]} (${usdM(best.v)}).`
          : "The three recorded no exports of it to Russia.");
    }

    // small multiples: EU, China, Hong Kong into each country, and the country's exports to Russia
    const grid = document.getElementById("xp-grid");
    const pos = order.flatMap((iso) => ["eu", "cn", "hk", "ru"].flatMap((k) => data[iso][k])).filter((v) => v != null && v > 0);
    const dom = pos.length ? [Math.min(...pos) * 0.8, Math.max(...pos) * 1.25] : [0.01, 1];
    grid.replaceChildren(...order.map((iso) => h("figure", { class: "sup-cell" }, [h("figcaption", { text: NAME[iso] }), h("div", { class: "chart sm" })])));
    const tkf = (t) => (t >= 1000 ? `${t / 1000}bn` : t >= 1 ? `${t}M` : `${Math.round(t * 1000)}k`);
    order.forEach((iso, i) => lineChart(grid.children[i].querySelector(".chart"), {
      series: [
        { label: `EU exports to ${NAME[iso]}`, endName: "from the EU", color: "--flow-eu", values: data[iso].eu },
        { label: `China's exports to ${NAME[iso]}`, endName: "from China", color: "--text-primary", values: data[iso].cn, marker: "square" },
        { label: `Hong Kong's exports to ${NAME[iso]}`, endName: "from Hong Kong", color: "--text-primary", values: data[iso].hk, tint: 0.45 },
        { label: `${NAME[iso]} to Russia`, endName: "to Russia", color: "--flow-ru", values: data[iso].ru, gapNote: "no data" },
      ],
      fmt: usdM, endNames: true, log: true, domain: dom, gapAtFoot: true, tickFmt: tkf, topTickFmt: (t) => `$${tkf(t)}`,
      tickFilter: isPow10,
      aria: `${fmtCode(code)}, ${NAME[iso]}: exports from the EU, China and Hong Kong, and exports to Russia, US dollars`,
    }));

    // mirror ratios: pre-war and the latest year, EU leg and China leg
    // A ratio needs a supplier value large enough to divide by: at least $100k a year (pre-war: on average).
    const MINR = 0.1;
    const pre = (num, den) => { let a = 0, b = 0, n = 0; for (const y of D.baselineYears) { const i = YEARS.indexOf(y); if (den[i] != null && num[i] != null) { a += num[i]; b += den[i]; n++; } } return n && b / n >= MINR ? (100 * a) / b : null; };
    const at = (num, den, i) => (den[i] != null && den[i] >= MINR && num[i] != null ? (100 * num[i]) / den[i] : null);
    const pct = (v) => (v == null ? "—" : v > 999 ? ">999%" : `${Math.round(v)}%`);
    document.getElementById("xp-mirror").replaceChildren(
      h("thead", {}, [
        h("tr", {}, [h("th", { text: "" }), h("th", { colspan: 3, text: "From the EU: recorded imports ÷ EU exports" }), h("th", { colspan: 3, text: "From China: recorded imports ÷ China's exports" })]),
        h("tr", {}, [h("th", { text: "" }), ...["Pre-war", "2023", String(yr), "Pre-war", "2023", String(yr)].map((t) => h("th", { text: t }))]),
      ]),
      h("tbody", {}, order.map((iso) => {
        const d = data[iso], i23 = YEARS.indexOf(2023);
        return h("tr", {}, [h("th", { scope: "row", text: NAME[iso] }),
          ...[pre(d.mi, d.eu), at(d.mi, d.eu, i23), at(d.mi, d.eu, ly), pre(d.cm, d.cn), at(d.cm, d.cn, i23), at(d.cm, d.cn, ly)].map((v) => h("td", { text: pct(v) }))]);
      })),
    );

    // price per kg, latest year with any weight
    const U = (D.unitValues && D.unitValues.rows) || [];
    const uvOf = (leg, iso, y) => { const r = U.find((q) => q[0] === leg && q[1] === iso && q[2] === y && q[3] === code); return r && r[5] ? { uv: r[4] / r[5], est: r[6], usd: r[4] } : null; };
    const uvYear = [...YEARS].reverse().find((y) => order.some((iso) => uvOf("ru", iso, y))) || yr;
    const uvf = (x) => (x == null ? "—" : `${x.uv >= 100 ? `$${Math.round(x.uv).toLocaleString("en-US")}` : `$${x.uv.toFixed(x.uv >= 10 ? 0 : 1)}`}${x.est ? "*" : ""}`);
    document.getElementById("xp-uv-h").textContent = `Price per kg, ${uvYear} (* weight estimated by the reporter)`;
    document.getElementById("xp-uv").replaceChildren(
      h("thead", {}, h("tr", {}, ["", "From the EU", "From China (China's records)", "From China (importer's records)", "To Russia", "To Russia is nearer"].map((t) => h("th", { text: t })))),
      h("tbody", {}, order.map((iso) => {
        const e = uvOf("eu", iso, uvYear), c = uvOf("cn", iso, uvYear), m = uvOf("cm", iso, uvYear), r = uvOf("ru", iso, uvYear);
        const near = !(r && e && c) ? "—" : r.est || e.est || c.est ? "not decided (estimated weight)"
          : Math.abs(Math.log(r.uv / e.uv)) < Math.abs(Math.log(r.uv / c.uv)) ? "EU price" : "China price";
        return h("tr", {}, [h("th", { scope: "row", text: NAME[iso] }), h("td", { text: uvf(e) }), h("td", { text: uvf(c) }), h("td", { text: uvf(m) }), h("td", { class: "chg", text: uvf(r) }), h("td", { text: near })]);
      })),
    );

    // the April 2026 ban, for the two banned codes: monthly flows of this code, Kyrgyzstan and Kazakhstan
    const banBox = document.getElementById("xp-ban");
    if (D.ban && D.art12f.includes(code)) {
      const B = D.ban, S = B.summary.series;
      const rowsB = [];
      for (const iso of ["KG", "KZ"]) for (const [f, lab, col] of [["eu", "From the EU", "--flow-eu"], ["cn", "From China", "--text-primary"], ["ru", "To Russia", "--flow-ru"]]) {
        const m = B.monthly.filter((r) => r[0] === f && r[1] === iso && r[2] === code);
        if (!m.length) continue;
        const s = S[`${f}|${iso}|${code}`] || {};
        const ch = s.year_ago_avg >= MIN_BASE_MONTH && s.after_avg != null ? `${s.after_avg >= s.year_ago_avg ? "+" : "−"}${Math.abs(Math.round(100 * (s.after_avg / s.year_ago_avg - 1)))}%` : s.after_avg != null && s.year_ago_avg != null ? `${s.after_avg - s.year_ago_avg >= 0 ? "+" : "−"}${moneyK(Math.abs(s.after_avg - s.year_ago_avg))}` : "—";
        rowsB.push(h("tr", {}, [h("th", { scope: "row", text: `${NAME[iso]}: ${lab.replace(/^From/, "from").replace(/^To/, "to")}` }),
          h("td", { class: "spark-cell" }, sparkline(m.map((r) => r[4]), { color: col, mark: m.map((r) => r[3]).indexOf(B.transition) })),
          h("td", { text: s.year_ago_avg != null ? moneyK(s.year_ago_avg) : "—" }), h("td", { text: s.after_avg != null ? moneyK(s.after_avg) : "—" }), h("td", { class: "chg", text: ch })]));
      }
      // folded: Findings has the ban table for the two codes together; this is the one-code detail
      banBox.replaceChildren(h("details", { class: "table-view" }, [h("summary", { text: "The April 2026 EU ban, this code only (Findings has both codes together)" }),
        h("div", { class: "table-wrap" }, h("table", { class: "supertable" }, [
          h("thead", {}, h("tr", {}, ["", "Months (line: the ban)", "Same months of 2025, a month", "After the ban, a month", "Change"].map((t) => h("th", { text: t })))),
          h("tbody", {}, rowsB)]))]));
    } else banBox.replaceChildren();

    // inside the code: Kazakhstan's exports to Russia by 10-digit line (statistics bureau, 2024 onwards)
    {
      const box = document.getElementById("xp-hs10");
      const T = D.hs10;
      const rows10 = T ? T.rows.filter((r) => r[0] === "RU" && r[2] === code) : [];
      if (!rows10.length) box.replaceChildren();
      else {
        const years = [...new Set(rows10.map((r) => r[1]))].sort();
        const lines = [...new Set(rows10.map((r) => r[3]))];
        const tot = (l) => rows10.filter((r) => r[3] === l).reduce((t, r) => t + (r[6] || 0), 0);
        lines.sort((a, b) => tot(b) - tot(a));
        const lastY = years[years.length - 1], lastLab = T.last.slice(0, 4) === String(lastY) && T.last.slice(5) !== "12" ? `${lastY} (Jan–${monthName(T.last).split(" ")[0]})` : String(lastY);
        const k = (v) => (v == null ? "—" : moneyK(v));
        const body = lines.slice(0, 10).map((l) => {
          const any = rows10.find((r) => r[3] === l);
          const cells = years.map((y) => { const r = rows10.find((q) => q[3] === l && q[1] === y); return h("td", { text: r ? k(r[6]) : "—" }); });
          const r = rows10.find((q) => q[3] === l && q[1] === lastY);
          const perKg = r && r[7] ? r[6] / (r[7] * 1000) : null;
          return h("tr", {}, [h("td", { class: "code", text: `${l.slice(0, 4)}.${l.slice(4, 6)}.${l.slice(6)}` }), h("td", { class: "lbl xp-ru", text: (T.en && T.en[l]) || any[4], title: `The bureau's text: ${any[4]}` }),
            ...cells, h("td", { class: "chg", text: perKg == null ? "—" : `$${perKg >= 100 ? Math.round(perKg).toLocaleString("en-US") : perKg.toFixed(1)}` })]);
        });
        box.replaceChildren(
          h("h3", { class: "ctl-group", text: "Inside this code: Kazakhstan's exports to Russia by 10-digit line" }),
          h("div", { class: "table-wrap" }, h("table", { class: "supertable" }, [
            h("thead", {}, h("tr", {}, ["Line", "Goods", ...years.map((y) => (y === lastY ? lastLab : String(y))), `Per kg, ${lastY}`].map((t) => h("th", { text: t })))),
            h("tbody", {}, body)])),
          h("p", { class: "aside", text: `Source: Kazakhstan's Bureau of National Statistics, EAEU trade by 10-digit code (company reports on form 1-TS). The English names are our short translations of the bureau's Russian names. Hover over a name to see the Russian text. ${lines.length > 10 ? `The table shows the 10 largest of ${lines.length} lines. ` : ""}Kyrgyzstan and Uzbekistan do not publish data at this level.` }),
        );
      }
    }

    // the numbers
    const head = ["Country", "Flow", ...YEARS.map(String)];
    const L = { eu: "EU exports to the country", cn: "China's exports to the country", hk: "Hong Kong's exports to the country", mi: "Recorded imports from the EU", cm: "Recorded imports from China", ru: "Exports to Russia" };
    table(document.getElementById("xp-table"), head, order.flatMap((iso) => Object.keys(L).map((k) => [NAME[iso], L[k], ...data[iso][k].map((v) => (v == null ? "no data" : usdM(v)))])));
  }


  // ---------- the common test for every enforcement step ----------
  // The same method as src/chpl_trade/designation_effect.py: the country's listed exports to Russia over
  // the 6 months after the step's month against the 6 before (the month itself left out), net of the other
  // two route countries: effect = ln(after/before) − ln(others' after/before). At least 3 months after;
  // under $50k a month before is too small for a ratio.
  const shiftM = (m, k) => { const [y, mo] = m.split("-").map(Number); const t = y * 12 + mo - 1 + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
  let flowMaps = null;
  function netEffect(c, m) {
    const FL = D.designations && D.designations.flows;
    if (!FL) return { reason: "no data" };
    if (!flowMaps) flowMaps = Object.fromEntries(Object.entries(FL).map(([cc, rows]) => [cc, Object.fromEntries(rows.map((x) => [x[0], x[1]]))]));
    const win = (s) => {
      const before = []; for (let k = -6; k <= -1; k++) before.push(s[shiftM(m, k)]);
      const after = []; for (let k = 1; k <= 6; k++) { const v = s[shiftM(m, k)]; if (v == null) break; after.push(v); }
      if (before.some((v) => v == null)) return { reason: "no data before" };
      if (after.length < 3) return { reason: "under 3 months after" };
      return { b: before.reduce((a, x) => a + x, 0) / 6, a: after.reduce((a, x) => a + x, 0) / after.length };
    };
    const own = win(flowMaps[c] || {});
    if (own.reason) return own;
    if (own.b < MIN_BASE_MONTH || own.a <= 0) return { reason: "too small", own };
    const others = Object.keys(flowMaps).filter((o) => o !== c).map((o) => win(flowMaps[o]));
    if (others.some((x) => x.reason)) return { reason: "no data for the others" };
    const ob = others.reduce((t, x) => t + x.b, 0), oa = others.reduce((t, x) => t + x.a, 0);
    if (ob <= 0 || oa <= 0) return { reason: "no data for the others" };
    const e = Math.log(own.a / own.b) - Math.log(oa / ob);
    return { pct: 100 * (Math.exp(e) - 1), own: 100 * (own.a / own.b - 1), others: 100 * (oa / ob - 1) };
  }
  const sgnPct = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`);

  // ---------- what the governments said and did ----------
  // Two shapes in one ink, not five hues: hollow for what a government said, filled for what it or its
  // banks did. The kind in words is in the table.
  const RESP_KIND = {
    promise: { label: "promise", col: "--ink", hollow: true },
    measure: { label: "own measure", col: "--ink" },
    bank: { label: "banks", col: "--ink" },
    "plays down": { label: "plays down", col: "--ink", hollow: true },
    objection: { label: "objection", col: "--ink", hollow: true },
  };
  function responsesStudy() {
    const R = D.responses, FL = D.designations && D.designations.flows;
    if (!R || !FL) return;
    const NAMES = { KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const order = ["KZ", "KG", "UZ"];
    const items = R.map((r, i) => ({ n: i + 1, c: r[0], date: r[1], kind: r[2], actor: r[3], what: r[4], src: r[5], srcType: r[6], checked: r[7] }));
    const fmtD = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const shift = (m, k) => { const [y, mo] = m.split("-").map(Number); const t = y * 12 + mo - 1 + k; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };
    // The common test (the same as for blacklistings): 6 months after against 6 before, net of the other two.
    const START = (D.designationEffect && D.designationEffect.start) || "2022-09";
    const change = (c, date) => {
      const m = date.slice(0, 7);
      if (m < START) return { text: "before Sept 2022", v: null };
      const r = netEffect(c, m);
      if (r.reason) return { text: r.reason === "under 3 months after" ? "under 3 months" : r.reason, v: null };
      return { text: sgnPct(r.pct), v: r.pct };
    };
    for (const it of items) it.chg = change(it.c, it.date);
    {
      const kz = items.filter((x) => x.c === "KZ" && x.kind === "promise");
      const kgM = items.filter((x) => x.c === "KG" && x.kind === "measure");
      const kgO = items.filter((x) => x.c === "KG" && (x.kind === "objection" || x.kind === "plays down"));
      const yr = (d) => d.slice(0, 4);
      document.getElementById("resp-h").textContent = kz.length && kgM.length
        ? `Kazakhstan has promised since ${yr(kz[0].date)} that it will not help Russia avoid sanctions; Kyrgyzstan took its first restrictive measure in ${yr(kgM[0].date)}`
        : "What the governments said and did";
      const firstKzMeasure = items.find((x) => x.c === "KZ" && x.kind === "measure");
      document.getElementById("resp-sub").textContent = [
        kz.length ? `Kazakhstan made the promise ${timesW(kz.length)} between ${fmtD(kz[0].date)} and ${fmtD(kz[kz.length - 1].date)}.` : "",
        firstKzMeasure && firstKzMeasure.chg.v != null ? `In the six months after it announced a goods-tracking system on ${fmtD(firstKzMeasure.date)}, its sales of battlefield goods to Russia ${firstKzMeasure.chg.v < 0 ? `fell by about ${round10(-firstKzMeasure.chg.v)}% more than the sales of the other two countries` : `rose by about ${round10(firstKzMeasure.chg.v)}% more than the sales of the other two countries`}.` : "",
        kgO.length ? `Before its first measure on ${fmtD(kgM[0].date)}, Kyrgyzstan made ${kgO.length === 1 ? "one statement" : `${kgO.length <= 12 ? NUMW[kgO.length] : kgO.length} statements`} that played down or rejected the sanctions on its banks.` : "",
      ].filter(Boolean).join(" ");
    }
    // The monthly chart with every step on it is in enforcementTimeline (Part 4 opener); here only the table.
    // the table
    const head = h("thead", {}, h("tr", {}, ["#", "Date", "", "Who", "What", "Source", "Exports to Russia, 6 months after, net of the other two"].map((t) => h("th", { text: t }))));
    const body = [];
    for (const c of order) {
      body.push(h("tr", { class: "group" }, h("th", { colspan: 7, scope: "rowgroup", text: NAMES[c] })));
      for (const it of items.filter((x) => x.c === c)) {
        const K = RESP_KIND[it.kind] || RESP_KIND.measure;
        body.push(h("tr", {}, [
          h("td", { text: String(it.n) }), h("td", { text: fmtD(it.date) }), h("td", { class: "lbl", text: K.label }),
          h("td", { class: "lbl", text: it.actor }), h("td", { class: "lbl resp-what", text: it.what + (it.checked === "yes" ? "" : " (Not confirmed by a Kazakh source.)") }),
          h("td", { class: "lbl" }, h("a", { href: it.src, target: "_blank", rel: "noopener", text: it.srcType })),
          h("td", { class: "chg", text: it.chg.text }),
        ]));
      }
    }
    document.getElementById("resp-table").replaceChildren(head, h("tbody", {}, body));
  }


  // ---------- EU member states: who ships the goods ----------
  // Comext by member state. The 27 add up to the EU-27 line used everywhere else. Current US dollars.
  function membersStudy() {
    const M = D.members;
    if (!M) return;
    const NAMES = M.names, BORDER = new Set(M.border);
    const ROUTE = { all: "the three countries", KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const dest = state.memDest;
    const inDest = (d) => dest === "all" || d === dest;
    const val = {}; // member|year -> $M
    for (const [d, m, y, v] of M.rows) if (inDest(d) && v != null) val[`${m}|${y}`] = (val[`${m}|${y}`] || 0) + v;
    const members = Object.keys(NAMES);
    const get = (m, y) => val[`${m}|${y}`] || 0;
    const preYears = [2019, 2020, 2021];
    const pre = (m) => preYears.reduce((a, y) => a + get(m, y), 0) / preYears.length;
    const total = (y) => members.reduce((a, m) => a + get(m, y), 0);
    const last = Math.max(...M.rows.map((r) => r[2]));
    const peak = YEARS.filter((y) => y >= 2022).reduce((a, y) => (total(y) > total(a) ? y : a), 2022);
    const usd = (v) => (v == null ? "—" : v >= 1000 ? `$${(v / 1000).toFixed(2)}bn` : v >= 1 ? `$${v.toFixed(v >= 100 ? 0 : 1)}M` : v >= 0.001 ? `$${Math.round(v * 1000)}k` : "$0");
    const sum = (set, f) => members.filter((m) => set(m)).reduce((a, m) => a + f(m), 0);
    const PN = (m) => (m === "NL" ? "the Netherlands" : NAMES[m]); // name inside a sentence
    const usd1 = (v) => (v >= 100 ? `$${v.toFixed(1)}M` : usd(v)); // one more digit where two values are close
    const listAnd = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);

    // text, computed
    const bPre = sum((m) => BORDER.has(m), pre), bPeak = sum((m) => BORDER.has(m), (m) => get(m, peak));
    const rPre = sum((m) => !BORDER.has(m), pre), rPeak = sum((m) => !BORDER.has(m), (m) => get(m, peak));
    const bLast = sum((m) => BORDER.has(m), (m) => get(m, last)), rLast = sum((m) => !BORDER.has(m), (m) => get(m, last));
    const nRest = members.length - BORDER.size;
    // "fell by about 40% by 2024 and again by 2025", not the same words twice
    const after = (a, b) => (last === peak ? "" : grew(b / a) === grew(a / bPre) ? ` and again by ${last}` : ` and ${grew(b / a)} by ${last}`);
    const to = dest === "all" ? "" : ` to ${ROUTE[dest]}`;
    document.getElementById("mem-h").textContent =
      `Exports${to} from the EU's border states ${grew(bPeak / bPre)} by ${peak}${after(bPeak, bLast)}`;
    const byLast = [...members].sort((a, b) => get(b, last) - get(a, last));
    const risers = members.filter((m) => get(m, peak) >= 5 && pre(m) > 0).sort((a, b) => get(b, peak) / pre(b) - get(a, peak) / pre(a)).slice(0, 3);
    document.getElementById("mem-sub").textContent =
      `In the same years, exports from the other ${nRest} member states ${grew(rPeak / rPre)}${last !== peak ? ` and then ${grew(rLast / rPeak)}` : ""}. ` +
      `${capW(PN(byLast[0]))} and ${PN(byLast[1])} shipped the most in ${last}` + (Math.abs(get(byLast[0], last) / get(byLast[1], last) - 1) < 0.05 ? `, about ${usd(get(byLast[0], last))} each. ` : `: ${usd1(get(byLast[0], last))} and ${usd1(get(byLast[1], last))}. `) +
      (risers.length
        ? `Of the states that shipped at least $5M in ${peak}, ${PN(risers[0])} had the fastest rise: its exports ${grew(get(risers[0], peak) / pre(risers[0]))}.` +
          (risers.length > 1 ? ` ${capW(listAnd(risers.slice(1).map(PN)))} had the next fastest rises.` : "")
        : "");
    // why the importers' records by member state are not compared: they follow the country of origin
    {
      const I = {};
      for (const [d, m, y, v] of M.imports || []) if (d === "KZ") I[`${m}|${y}`] = v;
      const ky = Math.max(...(M.imports || []).filter((r) => r[0] === "KZ").map((r) => r[2]));
      const ex = {};
      for (const [d, m, y, v] of M.rows) if (d === "KZ" && y === ky) ex[m] = v;
      const diff = members.filter((m) => ex[m] != null && I[`${m}|${ky}`] != null).map((m) => ({ m, e: ex[m], i: I[`${m}|${ky}`] }));
      const less = diff.sort((a, b) => (b.e - b.i) - (a.e - a.i))[0], more = [...diff].sort((a, b) => (b.i - b.e) - (a.i - a.e))[0];
      const mo = document.getElementById("mem-origin");
      if (less && more && isFinite(ky)) {
        mo.replaceChildren(
          `The importers' records cannot be compared with EU records for each member state. Importers record goods by the country where the goods were made. The EU records goods by the member state that shipped them. In ${ky} Kazakhstan recorded ${usd(less.i)} of imports from ${PN(less.m)}, which shipped ${usd(less.e)}, and ${usd(more.i)} from ${PN(more.m)}, which shipped ${usd(more.e)}. The `,
          h("a", { href: "methods.html#mirror", text: "mirror checks" }),
          ` compare the two records for the EU as a whole. At that level, the shipping state does not matter.`
        );
      } else mo.textContent = "";
    }

    // A supertable with sparklines: one row a member state, grouped (totals, border states, the rest) and
    // ordered to tell the story. Each sparkline is the full 2019–2025 series on its own linear scale from
    // zero, so its shape is honest within the row; the numbers beside it give the size.
    const box = document.getElementById("mem-plot");
    const SW = 132, SH = 28, pad = 3;
    const fx = (v) => (v >= 10 ? `×${v.toFixed(0)}` : `×${v.toFixed(1)}`);
    const pct = (v) => { const p = Math.round(100 * (v - 1)); return p === 0 ? "0%" : `${p > 0 ? "+" : "−"}${Math.abs(p)}%`; };
    const series = (f) => YEARS.map((yy) => f(yy));
    const rowOf = (label, f, border, note) => {
      const s = series(f);
      const p0 = preYears.reduce((a, yy) => a + f(yy), 0) / preYears.length;
      const pk = YEARS.filter((yy) => yy >= 2022).reduce((a, yy) => (f(yy) > f(a) ? yy : a), 2022);
      return { label, s, pre: p0, pk, pkv: f(pk), lastv: f(last), border, note };
    };
    const spark = (r) => {
      const max = Math.max(...r.s, 1e-9);
      const X = (i) => pad + (i * (SW - 2 * pad)) / (YEARS.length - 1);
      const Y = (v) => SH - pad - (v / max) * (SH - 2 * pad);
      const svg = el("svg", { width: SW, height: SH, viewBox: `0 0 ${SW} ${SH}`, class: "mem-spark", role: "img",
        "aria-label": `${r.label}: ${YEARS.map((yy, i) => `${yy} ${usd(r.s[i])}`).join(", ")}` });
      const b1 = X(preYears.length - 1) + (X(1) - X(0)) / 2;
      el("rect", { x: 0, y: 0, width: b1, height: SH, class: "mem-pre" }, svg); // the pre-war years
      const col = r.border ? css("--c-kg") : css("--ink-2");
      el("polyline", { points: r.s.map((v, i) => `${X(i)},${Y(v)}`).join(" "), fill: "none", stroke: col, "stroke-width": 1.5, "stroke-linejoin": "round" }, svg);
      const ip = YEARS.indexOf(r.pk), il = YEARS.length - 1;
      el("circle", { cx: X(ip), cy: Y(r.s[ip]), r: 2.4, fill: col }, svg);
      if (il !== ip) el("circle", { cx: X(il), cy: Y(r.s[il]), r: 1.8, fill: css("--ink-3") }, svg);
      const hit = el("rect", { x: 0, y: 0, width: SW, height: SH, fill: "transparent", tabindex: 0 }, svg);
      const tip = (px, py, i) => showTip(px, py, `${r.label} to ${ROUTE[dest]}`, [{ color: col, value: usd(r.s[i]), label: String(YEARS[i]) }], r.note || "");
      hit.addEventListener("pointermove", (e) => { const q = svg.getBoundingClientRect(); const i = Math.max(0, Math.min(il, Math.round(((e.clientX - q.left) / q.width * SW - pad) / ((SW - 2 * pad) / il)))); tip(e.clientX, e.clientY, i); });
      hit.addEventListener("pointerleave", hideTip);
      hit.addEventListener("focus", () => { const q = svg.getBoundingClientRect(); tip(q.right, q.top, ip); });
      hit.addEventListener("blur", hideTip);
      return svg;
    };
    const topNote = (m) => {
      const agg = {};
      for (const r of M.top) if (inDest(r[0]) && r[1] === m && r[2] === peak) agg[r[3]] = (agg[r[3]] || 0) + r[4];
      const t = Object.entries(agg).sort((a, b) => b[1] - a[1]).slice(0, 3);
      return t.length ? `Largest codes in ${peak}: ` + t.map(([c, v]) => `${fmtCode(c)} ${(chplByCode[c] || {}).description || ""} (${usd(v)})`).join("; ") : "";
    };
    let barMax = 1e-9; // set below from the member states' latest values
    const sizeBar = (v) => {
      const BW = 72, w = Math.max(v > 0 ? 1 : 0, (v / barMax) * BW);
      const svg = el("svg", { width: BW, height: 10, viewBox: `0 0 ${BW} 10`, class: "mem-bar", "aria-hidden": "true" });
      el("rect", { x: 0, y: 2, width: Math.min(w, BW), height: 6, class: "mem-bar-fill" }, svg);
      return svg;
    };
    // Four columns a reader needs: who, the shape over time, the size before the war, the size now (with a
    // bar on one scale). The peak shows in the line; the cases are in Part 4.
    const tr = (r, cls) => h("tr", cls ? { class: cls } : {}, [
      h("th", { scope: "row", class: "lbl" }, [r.label, r.border && r.state ? h("span", { class: "mem-tag", text: "border" }) : null]),
      h("td", { class: "spark-cell" }, spark(r)),
      h("td", { text: usd(r.pre) }),
      h("td", { class: "chg", text: usd(r.lastv) }),
      h("td", { class: "bar-cell" }, sizeBar(r.lastv)),
    ]);
    void fx; void pct;
    const state1 = (m) => Object.assign(rowOf(NAMES[m], (yy) => get(m, yy), BORDER.has(m), topNote(m)), { state: true });
    const rowsAll = members.map(state1).sort((a, b) => b.lastv - a.lastv);
    barMax = Math.max(...rowsAll.map((r) => r.lastv), 1e-9);
    const head = () => h("thead", {}, h("tr", {}, ["", "2019–2025 (shape)", "Before the war, a year", String(last), `${last}, to scale`].map((t) => h("th", { scope: "col", text: t }))));
    const TOP = 10;
    const topShare = rowsAll.slice(0, TOP).reduce((s, r) => s + r.lastv, 0) / Math.max(rowsAll.reduce((s, r) => s + r.lastv, 0), 1e-9);
    box.replaceChildren(
      h("p", { class: "mem-cap", text: `The ${TOP} largest in ${last}: ${Math.round(100 * topShare)}% of all EU shipments` }),
      h("div", { class: "table-wrap" }, h("table", { class: "supertable mem-table" }, [head(), h("tbody", {}, rowsAll.slice(0, TOP).map((r) => tr(r)))])),
      h("details", { class: "table-view" }, [h("summary", { text: `Show all ${members.length} member states` }),
        h("div", { class: "table-wrap" }, h("table", { class: "supertable mem-table" }, [head(), h("tbody", {}, rowsAll.map((r) => tr(r)))]))]),
    );

    // The story chart: the five border states against the other 22, each a line in dollars on its own scale.
    {
      const g = document.getElementById("mem-groups");
      if (g) {
        const usdF = (v) => (v == null ? "—" : usd(v));
        const bS = YEARS.map((yy) => sum((m) => BORDER.has(m), (m) => get(m, yy))), oS = YEARS.map((yy) => sum((m) => !BORDER.has(m), (m) => get(m, yy)));
        const panels = [[`The ${NUMW[BORDER.size] || BORDER.size} border states`, bS, "--c-kg"], [`The other ${nRest}`, oS, "--flow-eu"]];
        g.replaceChildren(...panels.map(([t]) => h("figure", {}, [h("figcaption", { text: t }), h("div", { class: "chart sm" })])));
        panels.forEach(([t, v, col], k) => lineChart(g.children[k].querySelector(".chart"), {
          series: [{ label: t, color: col, values: v }], fmt: usdF,
          topTickFmt: (q) => `$${q.toLocaleString("en-US")}M`, tickCount: 3,
          aria: `${t}: EU exports of the listed goods to ${ROUTE[dest]}, current US dollars a year`,
        }));
      }
    }

    // the numbers: every member state, every year
    const yHead = ["Member state", ...YEARS.map(String)];
    const yRows = [...members].sort((a, b) => get(b, last) - get(a, last)).map((m) => [NAMES[m] + (BORDER.has(m) ? " (border)" : ""), ...YEARS.map((yy) => usd(get(m, yy)))]);
    yRows.push(["All 27 (EU-27)", ...YEARS.map((yy) => usd(total(yy)))]);
    table(document.getElementById("mem-table"), yHead, yRows);
  }


  // ---------- EU enforcement cases that name the route ----------
  // The usual standard for enforcement data: a league table by country (as in the European sanctions
  // enforcement league tables) and one row per case (as in enforcement trackers). Ten cases are too few for
  // a chart; the words carry the data.
  const CASE_STAGE = {
    investigation: { label: "investigation", g: "open" }, arrest: { label: "arrest", g: "open" },
    charge: { label: "charged", g: "charged" }, "sent to prosecutor": { label: "sent to prosecutor", g: "charged" },
    conviction: { label: "convicted", g: "decided" }, fine: { label: "fined", g: "decided" },
  };
  function casesStudy() {
    const C = D.cases;
    if (!C) return;
    const EU = { AT: "Austria", BE: "Belgium", BG: "Bulgaria", CZ: "Czechia", DE: "Germany", EE: "Estonia", FI: "Finland", FR: "France", LT: "Lithuania", LV: "Latvia", NL: "Netherlands", PL: "Poland", SE: "Sweden", ...((D.members || {}).names || {}) };
    const RN = { KZ: "Kazakhstan", KG: "Kyrgyzstan", UZ: "Uzbekistan" };
    const steps = C.map((r) => ({ id: r[0], date: r[1], dk: r[2], c: r[3], stage: r[4], who: r[5], route: r[6].split(";"), also: r[7], goods: r[8], value: r[9], outcome: r[10], src: r[11], srcType: r[12], primary: r[13] === "yes" }))
      .sort((a, b) => (a.date < b.date ? -1 : 1));
    const mon = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
    const listW = (a) => (a.length <= 1 ? a.join("") : `${a.slice(0, -1).join(", ")} and ${a[a.length - 1]}`);
    const PN = (c) => (c === "NL" ? "the Netherlands" : EU[c] || c);
    const w = (n) => (n <= 12 ? NUMW[n] : String(n));
    // one record a case: its steps in order, the latest step decides its status
    const cases = [...new Set(steps.map((s) => s.id))].map((id) => {
      const st = steps.filter((s) => s.id === id), last = st[st.length - 1];
      const g = (CASE_STAGE[last.stage] || {}).g || "open";
      const penalty = g === "decided" ? last.outcome.split(/;|\. /)[0].replace(/\.$/, "") : "";
      return { id, c: last.c, steps: st, last, decided: g === "decided", penalty, route: [...new Set(st.flatMap((s) => s.route))] };
    });
    const decided = cases.filter((x) => x.decided), open = cases.filter((x) => !x.decided);
    // shipments by member state, latest year (all three route countries)
    const ship = {};
    let sy = null;
    if (D.members) {
      sy = Math.max(...D.members.rows.map((r) => r[2]));
      for (const [, m, y, v] of D.members.rows) if (y === sy && v != null) ship[m] = (ship[m] || 0) + v;
    }
    const byShip = Object.keys(ship).sort((p, q) => ship[q] - ship[p]);
    const withCase = new Set(cases.map((x) => x.c));
    const bigNone = byShip.slice(0, 5).filter((m) => !withCase.has(m));
    const rank = (m) => byShip.indexOf(m) + 1;
    const ordW = (n) => ["", "largest", "second-largest", "third-largest", "fourth-largest", "fifth-largest"][n] || `number ${n}`;
    document.getElementById("case-h").textContent = bigNone.length
      ? `${capW(listW(bigNone.map(PN)))} ${bigNone.length > 1 ? "are" : "is"} among the largest shippers and ${bigNone.length > 1 ? "have" : "has"} no public case about the route`
      : `${capW(w(cases.length))} public EU cases concern the route through Central Asia`;
    document.getElementById("case-sub").textContent =
      `${capW(w(cases.length))} cases in ${w(new Set(cases.map((x) => x.c)).size)} member states say that goods went to Russia through Central Asia. ` +
      `${capW(w(decided.length))} ended in a conviction or a fine, and ${w(open.length)} are still open. ` +
      (bigNone.length ? `${capW(listW(bigNone.map(PN)))} ${bigNone.length > 1 ? "were" : "was"} the ${listW(bigNone.map((m) => ordW(rank(m)).replace("-largest", bigNone.length > 1 ? "-" : "-largest")))}${bigNone.length > 1 ? "largest shippers" : " shipper"} in ${sy}, and ${bigNone.length > 1 ? "have" : "has"} no such case. ` : "") +
      `The list has only public cases. EU states report thousands of sanctions investigations and name few of them.`;

    // A. the league table by member state: who ships, who prosecutes
    const rowsL = byShip.filter((m, i) => i < 8 || withCase.has(m));
    const maxS = Math.max(...rowsL.map((m) => ship[m] || 0), 1e-9);
    const usdS = (v) => (v >= 100 ? `$${Math.round(v)}M` : v >= 1 ? `$${v.toFixed(1)}M` : `$${Math.round(v * 1000)}k`);
    const count = (m, f) => cases.filter((x) => x.c === m && f(x)).length;
    const blank = (n) => (n ? String(n) : "");
    document.getElementById("case-plot").replaceChildren(h("table", { class: "supertable case-league" }, [
      h("thead", {}, h("tr", {}, ["", `Shipped to the three, ${sy}`, "", "Cases", "Convicted or fined", "Still open"].map((t) => h("th", { text: t })))),
      h("tbody", {}, rowsL.map((m) => h("tr", { class: withCase.has(m) ? "" : "case-none" }, [
        h("th", { scope: "row", text: EU[m] || m }),
        h("td", { text: ship[m] != null ? usdS(ship[m]) : "—" }),
        h("td", { class: "bar-cell" }, h("div", { class: "case-bar", style: { width: `${(100 * (ship[m] || 0) / maxS).toFixed(1)}%` } })),
        h("td", { class: "chg", text: withCase.has(m) ? String(count(m, () => true)) : "none" }),
        h("td", { text: blank(count(m, (x) => x.decided)) }),
        h("td", { text: blank(count(m, (x) => !x.decided)) }),
      ]))),
    ]));

    // B. the case list: one row a case, decided first, newest first; the full outcome folded under each row
    const STEPW = { investigation: "investigation opened", arrest: "arrest", charge: "charged", "sent to prosecutor": "sent to prosecutor", conviction: "convicted", fine: "fined" };
    const row = (x) => {
      const what = `${x.steps[x.steps.length - 1].goods}, through ${listW(x.route.map((r) => RN[r]))}`;
      const dates = x.steps.map((s) => `${STEPW[s.stage] || s.stage} ${mon(s.date)}${s.dk === "report" ? " (first report)" : ""}`).join(" · ");
      const src = x.steps[x.steps.length - 1];
      return h("tr", {}, [
        h("th", { scope: "row", text: EU[x.c] || x.c }),
        h("td", { class: "lbl" }, [h("div", { class: "case-what", text: what }), h("div", { class: "case-dates", text: dates }),
          h("details", { class: "case-more" }, [h("summary", { text: "details" }), ...x.steps.map((s) => h("p", { text: `${mon(s.date)}, ${s.who}: ${s.outcome}${s.value && s.value !== "not stated" ? ` Value: ${s.value}.` : ""}` }))])]),
        h("td", { class: "lbl case-pen", text: x.decided ? x.penalty : (CASE_STAGE[x.last.stage] || {}).label || x.last.stage }),
        h("td", { class: "lbl" }, [h("a", { href: src.src, target: "_blank", rel: "noopener", text: src.primary ? "official" : "news" }), h("span", { class: "case-srcw", text: ` ${src.srcType}` })]),
      ]);
    };
    const newest = (p, q) => (p.last.date < q.last.date ? 1 : -1);
    const grp = (t, n) => h("tr", { class: "group" }, h("th", { colspan: 4, scope: "rowgroup", text: `${t} (${n})` }));
    document.getElementById("case-table").replaceChildren(
      h("thead", {}, h("tr", {}, ["", "Case", "Result so far", "Source"].map((t) => h("th", { text: t })))),
      h("tbody", {}, [
        grp("Convicted or fined", decided.length), ...decided.sort(newest).map(row),
        grp("Still open", open.length), ...open.sort(newest).map(row),
      ]),
    );
  }

  // ---------- do designations work? waves against all other months ----------
  function designationEffect() {
    const X = D.designationEffect, N = X.names;
    const order = ["KZ", "KG", "UZ"];
    const COL = { US: "--text-primary", UK: "--c-kz", EU: "--flow-eu" };
    const sg = (v) => (v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}%`);
    const fmtM = (m) => monthName(m);
    // headline and text from the data
    {
      const bc = X.by_country;
      const word = (w, o) => (w == null || o == null ? null : w < o - 10 ? "fell more" : w > o + 10 ? "did not fall more" : "changed as in other months");
      const kz = bc.KZ, kg = bc.KG;
      const kzW = kz.waves && kz.waves.median_effect_pct, kzO = kz.other_months && kz.other_months.median_effect_pct;
      const kgW = kg.waves && kg.waves.median_effect_pct, kgO = kg.other_months && kg.other_months.median_effect_pct;
      const strong = X.waves.filter((w) => w.share_as_low != null && w.share_as_low <= 0.1).sort((a, b) => a.effect_pct - b.effect_pct);
      document.getElementById("dx-h").textContent = kzW != null && kgW != null
        ? `After waves of blacklistings, Kazakhstan's sales to Russia ${({ "fell more": "usually fell more than the sales of the other two countries", "did not fall more": "usually did not fall more than the sales of the other two countries" })[word(kzW, kzO)] || "changed as in other months"}; Kyrgyzstan's sales ${({ "fell more": "usually fell more", "did not fall more": "usually did not" })[word(kgW, kgO)] || "changed as in other months"}`
        : "Sales after blacklistings";
      const rel = (v) => (v == null ? "—" : `${Math.abs(Math.round(v))}% ${v < 0 ? "below" : "above"}`);
      const and = (a) => a.join(", ").replace(/, ([^,]*)$/, " and $1");
      document.getElementById("dx-sub").textContent =
        `In the six months after a wave, the median change in Kazakhstan's sales to Russia was ${rel(kzW)} the change for the other two countries. In other months, it was ${rel(kzO)}. ` +
        `For Kyrgyzstan, the median after a wave was ${rel(kgW)}, and in other months ${rel(kgO)}. ` +
        (strong.length ? `${strong.length === 1 ? "One wave was" : `${capW(NUMW[strong.length])} waves were`} followed by a fall larger than in 90% of other months: ` +
          and(strong.map((w) => `the ${w.lists.join(" and ")} wave on ${N[w.country]} in ${fmtM(w.month)}`)) + "." : "");
      // Payment channels against trading firms, Kyrgyzstan (where nearly all payment-channel waves are).
      const T = X.by_type, kgP = T && T.payment.KG, kgT = T && T.trade.KG;
      document.getElementById("dx-pay").textContent = kgP && kgT
        ? `In Kyrgyzstan, after the ${kgP.n <= 12 ? NUMW[kgP.n] : kgP.n} waves that included banks, payment firms or crypto firms, the median change in sales to Russia was ${rel(kgP.median_effect_pct)} the change for the other two countries. ` +
          `After the ${kgT.n <= 12 ? NUMW[kgT.n] : kgT.n} waves with trading firms only, it was ${rel(kgT.median_effect_pct)}. ` +
          `No listing of a single bank was followed by a fall. The two falls came after the actions of August and October 2025 against the A7A5 network. These actions put a bank, a crypto exchange, the stablecoin firm and its issuer on several lists at the same time. The two six-month periods overlap, so the two falls count as one event.`
        : "";
      document.getElementById("dx-note").textContent =
        `Waves that are close together share months, so they are not independent tests. Other events, such as the EU ban of April 2026, also fall in the same periods. ` +
        `Uzbekistan's sales to Russia fell in most months, so the effect of its waves cannot be separated from the general fall. Months with sales under $${X.min_base / 1000}k a month before the wave are left out. ` +
        `Sales to Russia come from the exporting country's records, so they are a lower limit. The listings are the ones in the list below.`;
    }
    // The strip of waves is now the first row of each country in the Part 4 opener (enforcementTimeline).
    // the table
    const row = (label, w, o) => h("tr", {}, [h("th", { scope: "row", text: label }), h("td", { text: w ? String(w.n) : "0" }),
      h("td", { class: "chg", text: w ? sg(w.median_effect_pct) : "—" }), h("td", { text: o ? sg(o.median_effect_pct) : "—" }),
      h("td", { text: w ? `${Math.round(100 * w.share_negative)}%` : "—" })]);
    document.getElementById("dx-table").replaceChildren(
      h("thead", {}, h("tr", {}, ["", "Waves", "Median after a wave", "Median, other months", "Waves with a fall"].map((t) => h("th", { text: t })))),
      h("tbody", {}, [
        ...order.map((c) => row(N[c], X.by_country[c].waves, X.by_country[c].other_months)),
        h("tr", { class: "group" }, h("th", { colspan: 5, scope: "rowgroup", text: "By type of organisation" })),
        row("Payment channels, Kyrgyzstan", X.by_type.payment.KG, X.by_country.KG.other_months),
        row("Trading and other firms, Kyrgyzstan", X.by_type.trade.KG, X.by_country.KG.other_months),
        row("Payment channels, all three", X.by_type.payment.all, X.all.other_months),
        row("Trading and other firms, all three", X.by_type.trade.all, X.all.other_months),
        h("tr", { class: "group" }, h("th", { colspan: 5, scope: "rowgroup", text: "By designating list (all three countries)" })),
        ...["US", "UK", "EU"].map((g) => row(g, X.by_list[g], X.all.other_months)),
      ]),
    );
  }


  // ---------- did enforcement change trade? one monthly line a country, every step marked under it ----------
  // A plain reader sees a line and dates. Kyrgyzstan, where something happened, is drawn large; Kazakhstan
  // and Uzbekistan small, in the same design. The neighbour-comparison test is a folded table for experts.
  function enforcementTimeline() {
    const X = D.designationEffect, E = D.eventStudy, R = D.responses, DS = D.designations;
    const box = document.getElementById("enf-plot");
    if (!X || !DS || !box) return;
    const N = X.names, START = X.start;
    const FL = DS.flows;
    const mi = (m) => { const [y, mo] = m.split("-").map(Number); return y * 12 + mo; };
    const mn = (m) => monthName(m);
    const fmtD = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const usdK = (v) => (v == null ? "—" : v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e7 ? 0 : 1)}M` : `$${Math.round(v / 1e3)}k`);
    // 3-month average of monthly sales to Russia
    const avg3 = {};
    for (const c of ["KZ", "KG", "UZ"]) {
      const f = Object.fromEntries((FL[c] || []).map((x) => [x[0], x[1]]));
      const ms = Object.keys(f).sort();
      avg3[c] = ms.map((m) => { const v = [shiftM(m, -2), shiftM(m, -1), m].map((k) => f[k]); return [m, v.some((q) => q == null) ? null : (v[0] + v[1] + v[2]) / 3]; }).filter((x) => x[0] >= "2022-01");
    }
    // every step, by country: Western sanctions (listings, packages, bans) and the country's own government and banks
    const steps = { KZ: [], KG: [], UZ: [] };
    const byMonth = {};
    for (const r of DS.rows) { const k = `${r[1]}|${r[2].slice(0, 7)}`; (byMonth[k] = byMonth[k] || []).push(r); }
    for (const [k, rs] of Object.entries(byMonth)) {
      const [c, m] = k.split("|");
      if (!steps[c]) continue;
      const lists = [...new Set(rs.map((r) => (r[0].startsWith("US") ? "US" : r[0])))].join(", ");
      steps[c].push({ west: true, m, what: `${lists} blacklist ${rs.length} organisation${rs.length > 1 ? "s" : ""}`, detail: rs.map((r) => r[3]).slice(0, 4).join("; ") });
    }
    for (const e of (E ? E.events : [])) for (const c of (e.focus ? [e.focus] : ["KZ", "KG", "UZ"])) {
      if (!steps[c]) continue;
      const own = e.focus === c && (e.id === "kz-checks" || e.id === "kg-suspend");
      steps[c].push({ west: !own, m: e.month, what: e.label, detail: fmtD(e.date), id: e.id });
    }
    for (const x of (R || [])) if (steps[x[0]]) steps[x[0]].push({ west: false, m: x[1].slice(0, 7), what: `${x[3]}: ${x[2]}`, detail: x[4] });

    // the expert test (net of the other two countries) for steps it can measure, and the episode it finds
    const band = {};
    for (const c of ["KZ", "KG", "UZ"]) { const b = [...X.base[c].effects_pct].sort((p, q) => p - q); band[c] = { lo: b[Math.floor(0.1 * (b.length - 1))], hi: b[Math.floor(0.9 * (b.length - 1))] }; }
    const tested = [];
    for (const c of ["KZ", "KG", "UZ"]) for (const s of steps[c]) {
      if (s.m < START) continue;
      const allThree = s.id && !E.events.find((e) => e.id === s.id).focus;
      if (allThree) continue;
      const r = netEffect(c, s.m);
      if (r.reason) continue;
      s.net = r.pct; s.odd = r.pct <= band[c].lo;
      tested.push({ c, ...s });
    }
    const odd = tested.filter((s) => s.odd).sort((p, q) => mi(p.m) - mi(q.m));
    const episodes = [];
    for (const s of odd) { const l = episodes[episodes.length - 1]; if (l && l.c === s.c && mi(s.m) - mi(l.end) <= 3) { l.n++; l.end = s.m; l.a7 = l.a7 || s.id === "a7a5"; } else episodes.push({ c: s.c, start: s.m, end: s.m, n: 1, a7: s.id === "a7a5" }); }
    const ep = episodes.filter((e) => e.n >= 3).sort((p, q) => q.n - p.n)[0];

    // the story, from the line
    const series = (c) => avg3[c].filter((x) => x[1] != null);
    let story = null;
    if (ep) {
      const S = series(ep.c);
      const pre = S.filter((x) => mi(x[0]) >= mi(ep.start) - 12 && mi(x[0]) <= mi(ep.start));
      const peak = pre.reduce((p, q) => (q[1] > p[1] ? q : p), pre[0]);
      const after = S.filter((x) => mi(x[0]) >= mi(ep.end) && mi(x[0]) <= mi(ep.end) + 5);
      const low = after.reduce((t, x) => t + x[1], 0) / after.length;
      const last = S[S.length - 1];
      story = { peak, low, last, fall: 1 - low / peak[1], back: last[1] / peak[1] };
    }
    const fallW = (f) => (f >= 0.7 && f < 0.8 ? "about three quarters" : f >= 0.6 && f < 0.7 ? "about two thirds" : `about ${round10(100 * f)}%`);
    const kzS = series("KZ").filter((x) => x[0] >= "2024-01"), uzS = series("UZ").filter((x) => x[0] >= "2024-01").map((x) => x[1]).sort((p, q) => p - q);
    const kzMin = Math.min(...kzS.map((x) => x[1])), kzMax = Math.max(...kzS.map((x) => x[1]));
    const uzMed = uzS.length ? uzS[Math.floor(uzS.length / 2)] : null;
    const epName = ep && ep.a7 ? "the 2025 actions against the A7A5 payment network" : ep ? `the steps of ${mn(ep.start)}–${mn(ep.end)}` : "";
    document.getElementById("enf-h").textContent = story
      ? `Kyrgyzstan's sales to Russia fell by ${fallW(story.fall)} during ${epName}`
      : "Sales of battlefield goods to Russia did not change for long after any enforcement step";
    document.getElementById("enf-sub").textContent = story
      ? `The fall started in ${new Date(story.peak[0] + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })}${mi(story.peak[0]) < mi(ep.start) ? ", before the first step" : ""}. In ${new Date(story.last[0] + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" })} sales were about ${round10(100 * story.back)}% of the peak. ` +
        `Kazakhstan's sales are about ten times larger. Since 2024 they have stayed between ${usdK(kzMin)} and ${usdK(kzMax)} a month, through all steps. Uzbekistan's sales are too small and irregular for this chart.`
      : "";
    // ten times larger: say what the data say
    if (story) {
      const kgLast = story.last[1], kzLast = kzS.length ? kzS[kzS.length - 1][1] : null;
      if (kzLast && kgLast) document.getElementById("enf-sub").textContent = document.getElementById("enf-sub").textContent.replace("about ten times larger", `about ${Math.round(kzLast / kgLast) <= 12 ? NUMW[Math.round(kzLast / kgLast)] : Math.round(kzLast / kgLast)} times larger`);
    }

    // drawing: one block a country
    const W = box.clientWidth || 700, small = W < 560;
    const L = small ? 46 : 64, Rm = small ? 8 : 16;
    const allM = []; for (let m = "2022-01"; m <= [...Object.values(steps).flat().map((s) => s.m), ...Object.values(avg3).flat().map((x) => x[0])].reduce((p, q) => (q > p ? q : p)); m = shiftM(m, 1)) allM.push(m);
    const x = (m) => L + ((mi(m) - mi(allM[0])) / (allM.length - 1)) * (W - L - Rm);
    const blocks = [["KG", small ? 190 : 240], ["KZ", small ? 90 : 110], ["UZ", small ? 90 : 110]];
    const kids = [];
    for (const [c, ph] of blocks) {
      const S = avg3[c];
      const vmax = Math.max(...S.map((q) => q[1] || 0), 1);
      const ticks = niceTicks(vmax / 1e6, c === "KG" ? 4 : 2).map((t) => t * 1e6);
      const ymax = ticks[ticks.length - 1];
      const top = c === "KG" ? 34 : 12, rowGap = 18;
      const yb = top + ph;
      const H = yb + 22 + 2 * rowGap + 6;
      const y = (v) => yb - (v / ymax) * ph;
      const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", class: "tl-svg", role: "img",
        "aria-label": `${N[c]}: sales of battlefield goods to Russia, 3-month average, with enforcement steps marked` });
      // the episode, shaded across the plot and the step rows
      if (ep && ep.c === c) {
        el("rect", { x: x(ep.start) - 2, y: top - 4, width: x(ep.end) - x(ep.start) + 4, height: H - top - 2, class: "tl-ep" }, svg);
        const t = el("text", { x: x(ep.start) - 6, y: top - 12, "text-anchor": "end", class: "tl-ann" }, svg);
        t.textContent = ep.a7 ? (small ? `A7A5 actions, ${mn(ep.start).split(" ")[0]}–${mn(ep.end)}` : `${mn(ep.start).split(" ")[0]}–${mn(ep.end)}: US, UK and EU actions against the A7A5 payment network`) : `${mn(ep.start)}–${mn(ep.end)}: ${ep.n} steps`;
      }
      for (const t of ticks) {
        el("line", { x1: L, x2: W - Rm, y1: y(t), y2: y(t), class: t === 0 ? "tl-base" : "tl-grid" }, svg);
        const lab = el("text", { x: L - 6, y: y(t) + 4, "text-anchor": "end", class: "tl-tick" }, svg);
        lab.textContent = t === 0 ? "0" : usdK(t);
      }
      allM.forEach((m) => {
        if (!m.endsWith("-01")) return;
        el("line", { x1: x(m), x2: x(m), y1: top, y2: H - 4, class: "tl-year" }, svg);
        const t = el("text", { x: x(m) + 3, y: yb + 14, class: "tl-tick" }, svg); t.textContent = m.slice(0, 4);
      });
      // the line
      let d = "", pen = false;
      for (const [m, v] of S) { if (v == null) { pen = false; continue; } d += `${pen ? "L" : "M"}${x(m).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }
      el("path", { d, class: "tl-line" }, svg);
      // the peak before the episode, named on the line
      if (story && ep.c === c) {
        const [pm, pv] = story.peak;
        el("circle", { cx: x(pm), cy: y(pv), r: 3.5, class: "tl-peak" }, svg);
        const t = el("text", { x: x(pm) - 8, y: y(pv) + (small ? -6 : 4), "text-anchor": "end", class: "tl-ann2" }, svg);
        t.textContent = small ? `peak, ${mn(pm)}` : `peak ${mn(pm)}${mi(pm) < mi(ep.start) ? ": the fall starts before the first step" : ""}`;
      }
      // the step rows
      const rows = [[true, small ? "Sanctions" : "US, UK, EU steps"], [false, small ? "Own govt" : "Own government, banks"]];
      rows.forEach(([west, label], k) => {
        const ry = yb + 22 + k * rowGap + 8;
        const lab = el("text", { x: L - 6, y: ry + 4, "text-anchor": "end", class: "tl-row" }, svg); lab.textContent = label;
        for (const s of steps[c].filter((q) => q.west === west)) {
          if (s.m < allM[0]) continue;
          const mk = el("rect", { x: x(s.m) - 1.5, y: ry - 6, width: 3, height: 12, class: `tl-step${s.odd ? " odd" : ""}`, tabindex: 0 }, svg);
          const tip = (px, py) => showTip(px, py, `${N[c]}, ${mn(s.m)}`, [{ color: css(west ? "--ink" : "--ink-3"), value: west ? "sanctions" : "own step", label: s.what }], s.detail);
          mk.addEventListener("pointermove", (e) => tip(e.clientX, e.clientY));
          mk.addEventListener("pointerleave", hideTip);
          mk.addEventListener("focus", () => { const q = mk.getBoundingClientRect(); tip(q.left, q.top); });
          mk.addEventListener("blur", hideTip);
        }
      });
      const cap = c === "KG" ? "" : c === "KZ" ? `between ${usdK(kzMin)} and ${usdK(kzMax)} a month since 2024` : uzMed != null ? `too small and irregular for this chart: half the months since 2024 are under ${usdK(uzMed)}` : "";
      kids.push(h("figure", { class: `tl-block${c === "KG" ? " tl-main" : ""}` }, [
        h("figcaption", {}, [N[c], cap ? h("span", { text: cap }) : null]), svg]));
    }
    box.replaceChildren(h("p", { class: "tl-scale", text: "Sales of battlefield goods to Russia, US dollars a month (3-month average) · each country on its own scale" }), ...kids);

    // the test, folded, for experts
    const tb = document.getElementById("enf-test");
    if (tb) tb.replaceChildren(h("thead", {}, h("tr", {}, ["Month", "Country", "Step", "Change against neighbours, 6 months", "Usual range"].map((t) => h("th", { text: t })))),
      h("tbody", {}, tested.sort((p, q) => mi(p.m) - mi(q.m)).map((s) => h("tr", {}, [
        h("td", { text: mn(s.m) }), h("td", { text: N[s.c] }), h("td", { class: "lbl", text: s.what }),
        h("td", { class: s.odd ? "chg" : "", text: sgnPct(s.net) + (s.odd ? " (below)" : "") }),
        h("td", { text: `${sgnPct(band[s.c].lo)} to ${sgnPct(band[s.c].hi)}` }),
      ]))));
  }

  // ---------- sanctions events: three questions ----------
  const pctChange = (after, before, n) => {
    if (n != null && n < 3) return "under 3 months";
    if (after == null || before == null) return "no data";
    if (before < MIN_BASE_MONTH) { const d = after - before; return `${d >= 0 ? "+" : "−"}${moneyK(Math.abs(d))}`; }
    const v = Math.round(100 * (after / before - 1));
    return v === 0 ? "0%" : `${v > 0 ? "+" : "−"}${Math.abs(v).toLocaleString("en-US")}%`;
  };
  const pctOf = (c) => (c && c.before >= MIN_BASE_MONTH && c.after != null ? 100 * (c.after / c.before - 1) : null);

  function eventStudy() {
    const E = D.eventStudy, N = E.names;
    const evById = Object.fromEntries(E.events.map((e) => [e.id, e]));
    const fmtDate = (d) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const list = (a) => a.map((c) => N[c]).join(", ").replace(/, ([^,]*)$/, " and $1");
    {
      const rows = E.table.map((r) => ({ r, v: pctOf(r.q1.ru) })).filter((x) => x.v != null);
      const fell = rows.filter((x) => x.v <= -30);
      document.getElementById("ev-h").textContent =
        `Sales to Russia fell by more than 30% after ${fell.length} of ${rows.length} sanctions events`;
      // Two rules that small, noisy rows cannot win: the largest fall beyond the comparison countries
      // (events aimed at one country), and the largest fall in dollars.
      const sgn = (v) => `${v < 0 ? "−" : "+"}${Math.abs(Math.round(v))}%`;
      const SHORT_EV = { "kz-checks": "Kazakhstan's re-export checks", "eu-11": "the EU's 11th package", "dec-2023": "EO 14114 and the EU 'no Russia' clause",
        keremet: "the Keremet Bank designation", a7a5: "the UK sanctions on the A7A5 network", "eu-19": "the EU's 19th package",
        "kg-suspend": "Kyrgyzstan's suspension of 50 companies", "eu-21": "the EU's 21st package" };
      const evn = (r) => `${SHORT_EV[r.event] || evById[r.event].label} (${fmtDate(evById[r.event].date)})`;
      const beyond = rows.map((x) => ({ ...x, c: x.r.q3.ru ? pctOf(x.r.q3.ru) : null })).filter((x) => x.c != null).sort((a, b) => (a.v - a.c) - (b.v - b.c))[0];
      const dollars = rows.map((x) => ({ ...x, d: x.r.q1.ru.after - x.r.q1.ru.before })).sort((a, b) => a.d - b.d)[0];
      document.getElementById("ev-sub").textContent = [
        beyond && beyond.v - beyond.c < 0 ? `Compared with the benchmark, the largest fall was in ${N[beyond.r.country]} after ${evn(beyond.r)}. Its sales to Russia ${grew(1 + beyond.v / 100)}. In the same period, the sales of ${list(beyond.r.q3.ru_who)} ${grew(1 + beyond.c / 100)}.` : "",
        dollars && dollars.d < 0 ? `In dollars, the largest fall came after ${evn(dollars.r)}. ${N[dollars.r.country]}'s sales to Russia fell by about ${moneyK(-dollars.d)} a month.` : "",
      ].filter(Boolean).join(" ");
    }
    const head = h("thead", {}, [
      h("tr", {}, [
        h("th", { text: "" }), h("th", { class: "spark-cell", text: "" }),
        h("th", { colspan: 3, text: "1. Listed goods" }),
        h("th", { text: "2. Neighbour codes" }),
        h("th", { colspan: 2, text: "3. Other countries" }),
      ]),
      h("tr", {}, [
        h("th", { text: "" }),
        h("th", { class: "spark-cell" }, ["Exports to Russia, a month", h("span", { class: "use", text: "12 months either side; line: the event; bright: the windows" })]),
        h("th", { text: "From the EU" }), h("th", { text: "From China" }), h("th", { text: "To Russia" }),
        h("th", { text: "Other codes, to Russia" }),
        h("th", { text: "Comparison, from the EU" }), h("th", { text: "Comparison, to Russia" }),
      ]),
    ]);
    const body = [];
    let last = null;
    for (const r of E.table) {
      const e = evById[r.event];
      if (r.event !== last) {
        body.push(h("tr", { class: "group" }, h("th", { colspan: 8, scope: "rowgroup" }, [
          `${fmtDate(e.date)}: ${e.label} `, h("a", { href: e.url, target: "_blank", rel: "noopener", text: "source" }),
        ])));
        last = r.event;
      }
      const lit = (i) => (i >= 6 && i < 12) || (i > 12 && i <= 18);
      const cmpEu = r.q3.eu ? h("td", { text: pctChange(r.q3.eu.after, r.q3.eu.before, r.q3.eu.n), title: `EU exports to ${list(r.q3.eu_who)}` }) : h("td", { text: "—" });
      const cmpRu = r.q3.ru ? h("td", { text: pctChange(r.q3.ru.after, r.q3.ru.before, r.q3.ru.n), title: `${list(r.q3.ru_who)} to Russia` }) : h("td", { text: "—", title: "The event covered all three route countries" });
      body.push(h("tr", {}, [
        h("th", { scope: "row", text: N[r.country] }),
        h("td", { class: "spark-cell" }, sparkline(r.spark, { color: "--flow-ru", lit, mark: 12, w: 125 })),
        ...["eu", "cn", "ru"].map((leg) => h("td", { class: leg === "ru" ? "chg" : "", text: r.q1[leg] ? pctChange(r.q1[leg].after, r.q1[leg].before, r.q1[leg].n) : "no data" })),
        h("td", { text: r.q2.ru ? pctChange(r.q2.ru.after, r.q2.ru.before, r.q2.ru.n) : "no data" }),
        cmpEu, cmpRu,
      ]));
    }
    document.getElementById("ev-table").replaceChildren(head, h("tbody", {}, body));
  }

  // ---------- the April 2026 ban: one supertable ----------
  const monthName = (mm) => new Date(mm + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });
  const moneyK = (v) => (v == null ? "no data" : v >= 1e6 ? `$${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}k` : `$${Math.round(v)}`);

  function banStudy() {
    const B = D.ban, S = B.summary.series;
    const group = state.banGoods;
    const get = (flow, country) => {
      const rows = B.monthly.filter((r) => r[0] === flow && r[1] === country && r[2] === group);
      return { months: rows.map((r) => r[3]), values: rows.map((r) => r[4]), s: S[`${flow}|${country}|${group}`] };
    };
    // A change in percent needs a base large enough to divide by; under MIN_BASE_MONTH the table gives
    // the change in money instead (+1,589% from $4k a month says nothing about size).
    const change = (after, base) => {
      if (after == null || base == null) return "—";
      if (base < MIN_BASE_MONTH) { const d = after - base; return `${d >= 0 ? "+" : "−"}${moneyK(Math.abs(d))}`; }
      const v = 100 * (after / base - 1);
      return `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v)).toLocaleString("en-US")}%`;
    };
    {
      // The headline uses the same months of 2025 as the comparison, so the season does not count as an effect.
      const p = (x) => (x && x.year_ago_avg >= MIN_BASE_MONTH && x.after_avg != null ? 100 * (x.after_avg / x.year_ago_avg - 1) : null);
      const a = p(S["eu|KG|banned"]), bb = p(S["cn|KG|banned"]), c = p(S["ru|KG|banned"]);
      document.getElementById("ban-h").textContent = a == null ? "The April 2026 EU ban on Kyrgyzstan"
        // Short: the comparison months and exports to Russia are in the text under it.
        : `After the ban, EU shipments of the banned goods to Kyrgyzstan ${grew(1 + a / 100)}` +
          (bb == null ? "" : `; Kyrgyz imports of the same goods from China ${grew(1 + bb / 100)}`);
      const n = (k) => (S[k] || {}).after_months;
      // Kazakhstan is the comparison: same customs union, same goods, no ban. The difference in points is
      // the change in Kyrgyzstan beyond the change that both countries had.
      const pt = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(Math.round(v))}`;
      const did = [["eu", "EU shipments"], ["cn", "imports from China"], ["ru", "exports to Russia"]]
        .map(([f, what]) => ({ what, g: p(S[`${f}|KG|${group}`]), z: p(S[`${f}|KZ|${group}`]) }))
        .filter((x) => x.g != null && x.z != null);
      // The three checks as a text-table, not three paragraphs of figures: one sentence says what they show.
      const NB = D.eventStudy && D.eventStudy.ban_neighbours;
      const nb = (leg, c, g) => { const x = NB && NB[`${leg}|${c}|${g}`]; return x ? pctChange(x.after, x.year_ago) : null; };
      const BU = D.unitValues && D.unitValues.ban && D.unitValues.ban.prices;
      const pk = (leg, c, w) => { const x = BU && BU[`${leg}|${c}|851762`]; return x && x[w].usd_per_kg != null && x[w].kg >= 1000 ? x[w].usd_per_kg : null; };
      const pr = (leg, c) => { const x = pk(leg, c, "before"), y = pk(leg, c, "after"); return [x == null ? "too little weight" : `$${Math.round(x)}`, y == null ? "too little weight" : `$${Math.round(y)}`]; };
      const dd = Object.fromEntries(did.map((x) => [x.what, x]));
      const ptCell = (k) => (dd[k] ? `${pt(dd[k].g - dd[k].z)} points` : "—");
      const worse = did.filter((x) => x.g - x.z < -10).map((x) => x.what), better = did.filter((x) => x.g - x.z > 10).map((x) => x.what);
      const andW = (q) => q.join(", ").replace(/, ([^,]*)$/, " and $1");
      document.getElementById("ban-did").textContent = did.length
        ? `The ban does not apply to Kazakhstan, so Kazakhstan is the comparison.` +
          (worse.length || better.length ? ` Compared with Kazakhstan, the change for Kyrgyzstan was` : "") +
          (worse.length ? ` lower for ${andW(worse)}` : "") +
          (better.length ? `${worse.length ? ", and higher for" : " higher for"} ${andW(better)}` : "") + (worse.length || better.length ? "." : "")
        : "";
      const T = [
        ["Kyrgyzstan against Kazakhstan, same months of 2025", ptCell("EU shipments"), ptCell("imports from China"), ptCell("exports to Russia")],
        ...(NB && nb("eu", "KG", "ban") != null ? [["Other codes under 8457 and 8517, Kyrgyzstan, same months of 2025", nb("eu", "KG", "bansib"), nb("cn", "KG", "bansib"), nb("ru", "KG", "bansib")]] : []),
      ];
      const P = pk("ru", "KG", "before") != null ? [
        ["Kyrgyzstan to Russia", ...pr("ru", "KG")], ["Kazakhstan to Russia", ...pr("ru", "KZ")],
        ["EU to Kyrgyzstan", ...pr("eu", "KG")], ["China to Kyrgyzstan (Kyrgyz records)", ...pr("cn", "KG")],
      ] : [];
      document.getElementById("ban-nb").replaceChildren(
        h("table", { class: "supertable text-table" }, [
          h("thead", {}, h("tr", {}, ["", "EU to Kyrgyzstan", "China to Kyrgyzstan", "Kyrgyzstan to Russia"].map((t) => h("th", { text: t })))),
          h("tbody", {}, T.map((r) => h("tr", {}, [h("th", { scope: "row", text: r[0] }), ...r.slice(1).map((v) => h("td", { text: v == null ? "—" : v }))]))),
        ]),
        ...(P.length ? [h("table", { class: "supertable text-table" }, [
          h("thead", {}, h("tr", {}, ["Price per kg, routers and data transmitters (8517.62)", "Before the ban", "After"].map((t) => h("th", { text: t })))),
          h("tbody", {}, P.map((r) => h("tr", {}, [h("th", { scope: "row", text: r[0] }), h("td", { text: r[1] }), h("td", { text: r[2] })]))),
        ])] : []),
      );
      document.getElementById("ban-uv").textContent = "";
      document.getElementById("ban-months").textContent =
        `There is little data after the ban: ${n("eu|KG|banned")} months of EU exports, ${n("cn|KG|banned")} months of Chinese exports and ${n("ru|KG|banned")} months of exports to Russia. ` +
        `Where the flow was under ${moneyK(MIN_BASE_MONTH)} a month before the ban, the change is given in dollars.`;
    }
    const name = (c) => B.summary.names[c];
    const flows = [["eu", "From the EU", "--flow-eu"], ["cn", "From China", "--text-primary"], ["ru", "To Russia", "--flow-ru"]];
    const allMonths = B.monthly.filter((r) => r[0] === "eu" && r[1] === "KG" && r[2] === group).map((r) => r[3]);
    const first = allMonths[0], lastM = allMonths[allMonths.length - 1];
    const lit = (months) => (i) => (months[i] >= D.ban.before[0] && months[i] <= D.ban.before[1]) || months[i] >= "2026-05";
    const row = (label, d, color, extraClass) => {
      const cells = [
        h("th", { scope: "row", text: label }),
        h("td", { class: "spark-cell" }, d.months.length ? sparkline(d.values, { color, lit: lit(d.months), mark: d.months.indexOf(D.ban.transition) }) : null),
        h("td", { text: d.s && d.s.before_avg != null ? moneyK(d.s.before_avg) : "no data" }),
        h("td", { text: d.s && d.s.after_avg != null ? moneyK(d.s.after_avg) : "no data" }),
        h("td", { text: d.s && d.s.after_months != null ? String(d.s.after_months) : "—" }),
        h("td", { class: "chg", text: d.s ? change(d.s.after_avg, d.s.year_ago_avg) : "—" }),
        h("td", { text: d.s ? change(d.s.after_avg, d.s.before_avg) : "—" }),
      ];
      const tr = h("tr", { class: extraClass || "" }, cells);
      const sp = tr.querySelector(".spark");
      if (sp) {
        sp.addEventListener("pointermove", (e) => {
          const r = sp.getBoundingClientRect(), i = Math.max(0, Math.min(d.months.length - 1, Math.floor(((e.clientX - r.left) / r.width) * d.months.length)));
          showTip(e.clientX, e.clientY, monthName(d.months[i]), [{ color: css(color), value: moneyK(d.values[i]), label }]);
        });
        sp.addEventListener("pointerleave", hideTip);
      }
      return tr;
    };
    const head = h("thead", {}, h("tr", {}, [
      h("th", { text: "" }),
      h("th", { class: "spark-cell" }, [`${monthName(first)} – ${monthName(lastM)}`, h("span", { class: "use", text: "bright: months in the averages; line: the ban" })]),
      h("th", { text: "Before, a month" }), h("th", { text: "After, a month" }), h("th", { text: "Months after" }),
      h("th", { text: "Against the same months of 2025" }), h("th", { text: "Against the 12 months before" }),
    ]));
    const body = [];
    for (const c of B.summary.rows) {
      body.push(h("tr", { class: "group" }, h("th", { colspan: 7, scope: "rowgroup", text: name(c) })));
      for (const [f, label, color] of flows) body.push(row(label, get(f, c), color));
    }
    const others = Object.keys(B.summary.neighbours).filter((c) => !B.summary.rows.includes(c));
    body.push(h("tr", { class: "group" }, h("th", { colspan: 7, scope: "rowgroup", text: "Other neighbours, EU exports only" })));
    for (const c of others) body.push(row(`To ${name(c)}`, get("eu", c), "--flow-eu"));
    document.getElementById("ban-super").replaceChildren(head, h("tbody", {}, body));
  }

  // ---------- section 3 ----------
  // Short plain names for the codes (the customs descriptions are long).
  const SHORT = {
    "854231": "Processors and controllers", "854232": "Memory chips", "854233": "Amplifier chips", "854239": "Other chips",
    "851762": "Routers, switches, data transmitters", "852691": "Radio navigation receivers", "853221": "Tantalum capacitors",
    "853224": "Ceramic capacitors", "854800": "Other electrical parts", "847150": "Computer processing units", "850440": "Power converters",
    "851769": "Other radio and data transmitters", "852589": "Cameras", "852910": "Antennas", "852990": "Parts of radio and TV equipment",
    "853669": "Plugs and sockets", "853690": "Other connectors", "854110": "Diodes", "854121": "Small transistors",
    "854129": "Other transistors", "854130": "Thyristors", "854149": "Light sensors", "854151": "Semiconductor sensors",
    "854159": "Other semiconductor devices", "854160": "Quartz crystals", "848210": "Ball bearings", "848220": "Tapered roller bearings",
    "848230": "Spherical roller bearings", "848250": "Cylindrical roller bearings", "880730": "Parts of aircraft and drones",
    "901310": "Telescopic sights and periscopes", "901380": "Other optical devices", "901420": "Aircraft navigation instruments",
    "901480": "Other navigation instruments", "847180": "Computer units", "848610": "Wafer-making machines",
    "848620": "Chip-making machines", "848640": "Other chip-industry machines", "853400": "Printed circuit boards",
    "854320": "Signal generators", "902750": "Optical measuring instruments", "903020": "Oscilloscopes", "903032": "Multimeters",
    "903039": "Electrical test instruments", "903082": "Wafer and chip testers", "845710": "CNC machining centres",
    "845811": "CNC horizontal lathes", "845891": "Other CNC lathes", "845961": "CNC milling machines", "846693": "Machine-tool parts",
  };
  // What each tier is used for (EU list, Feb 2024), and the two codes of the April 2026 ban (Regulation 2026/506).
  const TIER_USE = {
    "1": "Chips found in Russian missiles and drones", "2": "Radio links and satellite navigation",
    "3A": "Electronic parts, cameras, navigation", "3B": "Bearings and optics", "4A": "Tools to make and test electronics",
    "4B": "Machine tools for metal parts",
  };
  const CODE_USE = { "845710": "Precision metal parts for arms", "851762": "Field networks, drone telemetry" };

  // ---------- which goods: one ranked bar list a country (the main view) ----------
  // The finding is about shares, so the main view shows shares: the largest codes to Russia in the latest
  // year as bars in dollars, with the pre-war value as a thin mark. The full code table is folded below.
  function goodsBars() {
    const box = document.getElementById("goods-bars");
    if (!box) return;
    const ly = YEARS.length - 1, yr = YEARS[ly], TOP = 8;
    const weap = new Set((D.weapons || []).map((w) => w[0]));
    const nameOf = (code) => SHORT[code] || (chplByCode[code] || {}).description || fmtCode(code);
    const C = D.countries.map((c) => {
      const vals = {};
      for (const r of D.codes) if (r[0] === "ru" && r[1] === c && inBasket(r[3], state.basket) && r[4] != null) (vals[r[3]] = vals[r[3]] || YEARS.map(() => 0))[YEARS.indexOf(r[2])] += r[4];
      const rows = Object.entries(vals).map(([code, v]) => {
        const s = v.map((x, i) => (isAvail("ru", c, YEARS[i]) ? conv(x, YEARS[i]) : null));
        return { code, now: s[ly] || 0, pre: rawBase(s) || 0 };
      }).filter((r) => r.now > 0).sort((a, b) => b.now - a.now);
      const total = rows.reduce((t, r) => t + r.now, 0);
      const top = rows.slice(0, TOP), rest = rows.slice(TOP);
      if (rest.length) top.push({ code: null, now: rest.reduce((t, r) => t + r.now, 0), pre: rest.reduce((t, r) => t + r.pre, 0), n: rest.length });
      return { c, rows, top, total };
    });
    // the heading and text, in words, from the largest country
    const K = C.reduce((p, q) => (q.total > p.total ? q : p), C[0]);
    // in a sentence: lower-case the first letter only, keep acronyms (CNC), and use short names without commas
    const IN_TEXT = { "851762": "routers", "848250": "cylindrical bearings" };
    const lower = (s) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
    const nameIn = (code) => IN_TEXT[code] || lower(nameOf(code));
    if (K && K.rows.length >= 2) {
      const two = (K.rows[0].now + K.rows[1].now) / K.total;
      document.getElementById("goods-h").textContent = two >= 0.5
        ? `Two kinds of goods, ${nameIn(K.rows[0].code)} and ${nameIn(K.rows[1].code)}, made up ${shareW(two)} of ${K.c}'s sales to Russia in ${yr}`
        : `${capW(nameIn(K.rows[0].code))} made up ${shareW(K.rows[0].now / K.total)} of ${K.c}'s sales to Russia in ${yr}, the largest share`;
    }
    document.getElementById("goods-sub").textContent = C.filter((x) => x !== K && x.rows.length).map((x) => {
      const t3 = x.rows.slice(0, 3).reduce((t, r) => t + r.now, 0) / x.total;
      return x.rows[0].now / x.total >= 0.6
        ? `In ${x.c}, one code, ${nameIn(x.rows[0].code)}, made up ${shareW(x.rows[0].now / x.total)}.`
        : `In ${x.c}, the three largest codes made up ${shareW(t3)}.`;
    }).join(" ");
    // the bars: one panel a country, each on its own scale
    box.replaceChildren(...C.map((x) => {
      const max = Math.max(...x.top.map((r) => Math.max(r.now, r.pre)), 1e-9);
      const pct = (v) => `${Math.min(100, (100 * v) / max).toFixed(2)}%`;
      return h("figure", { class: "gb-panel" }, [
        h("figcaption", {}, [x.c, h("span", { text: `${fmtMoney(x.total)} in ${yr}` })]),
        ...x.top.map((r) => h("div", { class: `gb-row${r.code ? "" : " gb-rest"}` }, [
          h("div", { class: "gb-name" }, [
            r.code ? nameOf(r.code) : `All other codes (${r.n})`,
            r.code && D.art12f.includes(r.code) ? h("span", { class: "ban-key", text: "EU ban" }) : null,
            r.code && weap.has(r.code) ? h("span", { class: "weapon-key", text: "in weapons" }) : null,
          ]),
          h("div", { class: "gb-track", title: `${fmtCode(r.code || "")} ${r.code ? nameOf(r.code) : "other codes"}: ${fmtMoney(r.now)} in ${yr}, ${fmtMoney(r.pre)} a year before the war` }, [
            h("div", { class: "gb-bar", style: { width: pct(r.now) } }),
            r.pre > 0 ? h("div", { class: "gb-pre", style: { left: pct(r.pre) } }) : null,
          ]),
          h("div", { class: "gb-val" }, [h("b", { text: fmtMoney(r.now) }), ` · ${shareW(r.now / x.total)}`]),
        ])),
      ]);
    }));
  }

  function goods() {
    const { goodsCountry: c, goodsFlow: f } = state;
    const ly = YEARS.length - 1;
    const vals = {};
    for (const r of D.codes) {
      if (r[0] !== f || r[1] !== c || !inBasket(r[3], state.basket)) continue;
      (vals[r[3]] = vals[r[3]] || YEARS.map(() => 0))[YEARS.indexOf(r[2])] += r[4] || 0;
    }
    const avail = YEARS.map((y) => isAvail(f, c, y));
    const rowsByTier = {};
    for (const [code, v] of Object.entries(vals)) {
      const series_ = v.map((x, i) => (avail[i] ? conv(x, YEARS[i]) : null));
      if (!series_.some((x) => x)) continue;
      const tier = (chplByCode[code] || {}).tier;
      (rowsByTier[tier] = rowsByTier[tier] || []).push({ code, v: series_ });
    }
    const total = Object.values(rowsByTier).flat().reduce((t, r) => t + (r.v[ly] || 0), 0);
    const all = Object.values(rowsByTier).flat().sort((a, b) => (b.v[ly] || 0) - (a.v[ly] || 0));
    void all; void total;
    document.getElementById("goods-cap").textContent =
      `${FLOW[f].label(c)} by code, in millions of ${priceLabel()}. Codes are grouped by the tiers of the EU list, and each tier's row gives its use. The trend lines in one tier use the same scale. Codes with less than ${cur()}${MIN_BASE}M a year before the war have no multiple (—).`;

    const fmt = (x) => (x == null ? "—" : x === 0 ? "" : x < 0.05 ? "<0.1" : x >= 100 ? x.toFixed(0) : x.toFixed(1));
    const cell = (x) => h("td", { class: x != null && x > 0 && x < 0.05 ? "tiny" : "", text: fmt(x) });
    const head = h("thead", {}, h("tr", {}, [h("th", { text: "Code" }), h("th", { text: "Goods" }), ...YEARS.map((y) => h("th", { text: String(y) })),
      h("th", { class: "spark-cell", text: "Trend" }),
      h("th", {}, [`×${baseLabel().replace(" average", "")}`, h("span", { class: "use", text: `—: base under ${cur()}${MIN_BASE}M` })])]));
    const body = [];
    for (const t of Object.keys(TIER_NAMES)) {
      const rows = (rowsByTier[t] || []).sort((a, b) => (b.v[ly] || 0) - (a.v[ly] || 0));
      if (!rows.length) continue;
      const [tname, what] = TIER_NAMES[t].split(": ");
      body.push(h("tr", { class: "group" }, h("th", { colspan: YEARS.length + 4, scope: "rowgroup" }, [`${tname}, ${what}`, h("span", { class: "use", text: TIER_USE[t] })])));
      // one scale for every sparkline in the tier, so a tall line is a large flow
      const tierMax = Math.max(...rows.flatMap((r) => r.v).filter((x) => x != null), 1e-9);
      for (const r of rows) {
        const b0 = usableBase(r.v), anyBase = rawBase(r.v) != null;
        const tr = h("tr", { tabindex: 0 }, [
          h("td", { class: "code" }, h("a", { href: "#explorer", class: "xp-link", "data-code": r.code, text: fmtCode(r.code), title: "Open in the code explorer" })),
          h("th", { scope: "row" }, [SHORT[r.code] || (chplByCode[r.code] || {}).description,
            D.art12f.includes(r.code) ? h("span", { class: "ban-key", text: "EU ban" }) : null,
            (D.weapons || []).some((w) => w[0] === r.code) ? h("span", { class: "weapon-key", text: "in weapons", title: (D.weapons || []).filter((w) => w[0] === r.code).map((w) => `${w[1]}: ${w[2]}`).join("; ") + " (IISS/CAR 2025)" }) : null,
            CODE_USE[r.code] ? h("span", { class: "use", text: CODE_USE[r.code] }) : null]),
          ...r.v.map(cell),
          h("td", { class: "spark-cell" }, sparkline(r.v, { kind: "line", color: FLOW[f].color, w: 90, h: 22, max: tierMax })),
          b0 && r.v[ly] != null ? h("td", { class: "chg", text: fmtX(r.v[ly] / b0) })
            : h("td", { class: "chg small", title: anyBase ? smallBaseNote(r.v) : "", text: "—" }),
        ]);
        const show = (x, y) => showTip(x, y, `${fmtCode(r.code)}: ${(chplByCode[r.code] || {}).description}`, [
          { color: css(FLOW[f].color), value: fmtMoney(r.v[ly]), label: `${YEARS[ly]}, ${total ? ((100 * (r.v[ly] || 0)) / total).toFixed(1) : 0}% of total` },
        ], noteFor(r.code));
        tr.addEventListener("pointermove", (e) => show(e.clientX, e.clientY));
        tr.addEventListener("pointerleave", hideTip);
        body.push(tr);
      }
    }
    body.push(h("tr", { class: "total" }, [h("td"), h("th", { scope: "row", text: "All codes shown" }),
      ...YEARS.map((_, i) => h("td", { text: avail[i] ? fmt(Object.values(rowsByTier).flat().reduce((tt, r) => tt + (r.v[i] || 0), 0)) : "—" })), h("td"), h("td")]));
    document.getElementById("goods-super").replaceChildren(head, h("tbody", {}, body));
  }

  // ---------- cross-checks (always full basket, USD) ----------
  function crossChecks() {
    const at = (vals, y) => vals[YEARS.indexOf(y)];
    const kzru = series("ru", "Kazakhstan", "all", true);
    const kgru = series("ru", "Kyrgyzstan", "all", true);
    const kgeu = series("eu", "Kyrgyzstan", "all", true);
    const pctV = (a, b) => (a == null || !b ? null : Math.round(100 * (a / b - 1)));
    const pct = (a, b) => { const v = pctV(a, b); return v == null ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v).toLocaleString("en-US")}%`; };
    // "Match" only within 2 points of the published figure; otherwise say how far off we are.
    const verdict = (ours, published) => {
      if (ours == null) return "—";
      const d = ours - published;
      return Math.abs(d) <= 2 ? "Match" : `Close (${Math.abs(d)} points ${d < 0 ? "lower" : "higher"})`;
    };
    const x = (a, b) => (a == null || !b ? "—" : `×${(a / b).toFixed(1)}`);
    const avg = (v) => baseOf(v, "avg"), y21 = (v) => baseOf(v, "2021");
    // The rest of the page uses 2025 prices; give that value too, so one flow does not show two unexplained multiples.
    const real = (v) => v.map((q, i) => (q == null ? null : deflate(q, YEARS[i], "USD")));
    const kgeuR = real(kgeu), kgruR = real(kgru);
    const kgmi = series("mi", "Kyrgyzstan", "all", true);
    const kgRatio = (y) => { const e = at(kgeu, y), m = at(kgmi, y); return e && m != null ? (100 * m) / e : null; };
    const kgPre = (() => { let se = 0, sm = 0; for (const y of D.baselineYears) { const e = at(kgeu, y), m = at(kgmi, y); if (e && m != null) { se += e; sm += m; } } return se ? (100 * sm) / se : null; })();
    const rows = [
      ["Mirror ratio, Kyrgyzstan: 2022 vs pre-war", "about −50 points (Armenia and Kyrgyzstan, sanctioned goods)", "EBRD, “The Eurasian roundabout” (2023)", "https://users.ox.ac.uk/~econ0247/Roundabout.pdf",
        kgRatio(2022) == null || kgPre == null ? "—" : `${String(Math.round(kgRatio(2022) - kgPre)).replace("-", "−")} points (${Math.round(kgPre)}% → ${Math.round(kgRatio(2022))}%)`,
        "Same direction. EBRD covers a wider list of sanctioned goods and only March to December."],
      ["Kazakhstan → Russia, 2022 vs 2021", "+401%", "The Moscow Times, from Comtrade", "https://www.themoscowtimes.com/2024/09/16/should-the-west-sanction-russias-neighbors-in-central-asia-a86310/pdf",
        pct(at(kzru, 2022), at(kzru, 2021)), verdict(pctV(at(kzru, 2022), at(kzru, 2021)), 401)],
      ["Kazakhstan → Russia, 2023 vs 2022", "−5%", "The Moscow Times, from Comtrade", "https://www.themoscowtimes.com/2024/09/16/should-the-west-sanction-russias-neighbors-in-central-asia-a86310/pdf",
        pct(at(kzru, 2023), at(kzru, 2022)), verdict(pctV(at(kzru, 2023), at(kzru, 2022)), -5)],
      ["EU → Kyrgyzstan, Jan–Oct 2025 vs pre-war", "almost +800% (×9)", "Regulation (EU) 2026/506, recital 34", "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32026R0506",
        `2025: ${x(at(kgeu, 2025), avg(kgeu))} vs 2019–21 (${x(at(kgeuR, 2025), avg(kgeuR))} in 2025 prices), ${x(at(kgeu, 2025), y21(kgeu))} vs 2021`, "Ours comes out lower. The regulation states neither its baseline nor its exact codes."],
      ["Kyrgyzstan → Russia, Jan–Oct 2025 vs pre-war", "+1,200% (×13)", "Regulation (EU) 2026/506, recital 34", "https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32026R0506",
        `2025: ${x(at(kgru, 2025), avg(kgru))} vs 2019–21 (${x(at(kgruR, 2025), avg(kgruR))} in 2025 prices), ${x(at(kgru, 2025), y21(kgru))} vs 2021`,
        `Ours comes out lower. Our pre-war base is just $${fmtM(avg(kgru))}M a year ($${fmtM(avg(kgruR))}M in 2025 prices), so small moves swing the multiple.`],
      ["Kyrgyz companies' sales to Russia, 2023", "$98M (Jan–Oct, by country of seller)", "KSE, Russian customs records, earlier 45-code version of the list", "https://sanctions.kse.ua/wp-content/uploads/2024/01/Challenges-of-Export-Controls-Enforcement.pdf",
        `$${fmtM(at(kgru, 2023))}M (full year, Kyrgyzstan's exports to Russia)`, "A different measure. KSE counts sales by Kyrgyz companies, mostly of goods shipped from elsewhere; by country of dispatch, Kyrgyzstan is outside KSE's top ten (the tenth is $75M)."],
    ];
    // Monthly exports to Russia of the three countries (from the designations data), for the Commission's check.
    const FL = D.designations && D.designations.flows;
    if (FL) {
      const sumM = (ms) => { let t = 0; for (const c of ["KZ", "KG", "UZ"]) for (const m of ms) { const r = (FL[c] || []).find((x) => x[0] === m); if (!r || r[1] == null) return null; t += r[1]; } return t / ms.length; };
      const y23 = sumM(Array.from({ length: 12 }, (_, i) => `2023-${String(i + 1).padStart(2, "0")}`)), e25 = sumM(["2025-01", "2025-02", "2025-03", "2025-04"]);
      rows.push(["Kazakhstan, Kyrgyzstan and Uzbekistan → Russia, Jan–Apr 2025 vs the 2023 average", "−32%", "European Commission, answer to Parliament question E-10-2025-004532",
        "https://www.europarl.europa.eu/doceo/document/E-10-2025-004532-ASW_EN.html", pct(e25, y23), verdict(pctV(e25, y23), -32)]);
    }
    const kzru25 = at(kzru, 2025), kzru24 = at(kzru, 2024);
    rows.push(["Kazakhstan → Russia, 2024 and 2025", "$229M and $77M (“controlled” high-priority goods)", "CISES (Sep 2026)",
      "https://cises.org/2026/09/24/why-kyrgyzstan-is-central-asias-most-persistent-sanctions-evasion-pathway/",
      kzru24 == null ? "—" : `$${fmtM(kzru24)}M and $${fmtM(kzru25)}M`,
      "2024 matches, 2025 does not. CISES does not publish its codes, and bearings alone make up a third of our 2025 value."]);
    const MC = D.mirrorCn;
    if (MC) {
      const tot = (side) => { const r = MC.rows.find((q) => q[0] === "KG" && q[1] === 2025 && q[2] === side); return r ? r[4] : null; };
      const cnT = tot("cn"), imT = tot("imp");
      rows.push(["China → Kyrgyzstan, all goods, 2025: China's records against Kyrgyzstan's", "nearly $22bn against $4.8bn", "Kharon", "https://www.kharon.com/brief/eu-russia-sanctions-kyrgyzstan-ukraine-war-trade",
        cnT && imT ? `$${(cnT / 1000).toFixed(1)}bn against $${(imT / 1000).toFixed(2)}bn` : "—", cnT && imT ? "Match" : "—"]);
    }
    const t = document.getElementById("xc-table");
    t.replaceChildren(
      h("thead", {}, h("tr", {}, ["Check", "Published", "Source", "Ours", "Result"].map((c) => h("th", { text: c })))),
      h("tbody", {}, rows.map((r) => h("tr", {}, [
        h("td", { text: r[0], "data-label": "Check" }), h("td", { text: r[1], "data-label": "Published" }),
        h("td", { "data-label": "Source" }, h("a", { href: r[3], target: "_blank", rel: "noopener", text: r[2] })),
        h("td", { text: r[4], "data-label": "Ours" }), h("td", { text: r[5], "data-label": "Result" }),
      ])))
    );
  }

  // ---------- wire up ----------
  const has = (id) => !!document.getElementById(id);
  const basketSel = document.getElementById("f-basket");
  if (basketSel) {
    basketSel.replaceChildren(
      h("option", { value: "all", text: "All 49 codes" }),
      ...Object.entries(TIER_NAMES).map(([k, v]) => h("option", { value: k, text: v })),
      h("option", { value: "art12f", text: "The two EU-ban codes (8457.10, 8517.62)" }),
    );
    basketSel.addEventListener("change", () => { state.basket = basketSel.value; renderFiltered(); });
  }
  seg(document.getElementById("f-currency"), [{ value: "USD", label: "USD" }, { value: "EUR", label: "EUR" }], () => state.currency, (v) => { state.currency = v; renderFiltered(); });
  seg(document.getElementById("f-prices"), [{ value: "real", label: `${REF_YEAR} prices` }, { value: "nominal", label: "Current prices" }], () => state.prices, (v) => { state.prices = v; renderFiltered(); });
  seg(document.getElementById("f-baseline"), [{ value: "avg", label: "Base 2019–21" }, { value: "2021", label: "Base 2021" }], () => state.baseline, (v) => { state.baseline = v; renderFiltered(); });

  seg(document.getElementById("route-years"), YEARS.map((y) => ({ value: y, label: String(y) })), () => state.routeYear, (v) => { state.routeYear = v; routeAll(); });

  const countryOpts = D.countries.map((c) => ({ value: c, label: c }));
  {
    // the explorer's code list: grouped by tier, short names
    const sel = document.getElementById("xp-code");
    if (sel) {
      const byTier = {};
      for (const r of D.chpl) if (!D.excluded.includes(r.hs6)) (byTier[r.tier] = byTier[r.tier] || []).push(r);
      for (const t of Object.keys(TIER_NAMES)) {
        if (!byTier[t]) continue;
        const g = h("optgroup", { label: TIER_NAMES[t] });
        for (const r of byTier[t]) g.appendChild(h("option", { value: r.hs6, text: `${fmtCode(r.hs6)} ${SHORT[r.hs6] || r.description}` }));
        sel.appendChild(g);
      }
      const qCode = new URLSearchParams(window.location.search).get("code");
      if (qCode && chplByCode[qCode] && !D.excluded.includes(qCode)) state.xpCode = qCode;
      sel.value = state.xpCode;
      sel.addEventListener("change", () => { state.xpCode = sel.value; codeExplorer(); });
      // a code in the goods table opens it here
      document.addEventListener("click", (e) => {
        const a = e.target.closest && e.target.closest("a.xp-link");
        if (!a) return;
        state.xpCode = a.dataset.code; sel.value = state.xpCode; codeExplorer();
      });
    }
  }
  if (D.unitValues) seg(document.getElementById("uv-year"), [2021, 2022, 2023, 2024, 2025].map((y) => ({ value: y, label: String(y) })), () => state.uvYear, (v) => { state.uvYear = v; uvStudy(); });
  if (D.ban) seg(document.getElementById("ban-goods"), [{ value: "banned", label: "The two banned codes" }, { value: "other", label: "The other 47 codes" }], () => state.banGoods, (v) => { state.banGoods = v; banStudy(); });
  if (D.members) seg(document.getElementById("mem-dest"), [{ value: "all", label: "All three" }, { value: "KZ", label: "Kazakhstan" }, { value: "KG", label: "Kyrgyzstan" }, { value: "UZ", label: "Uzbekistan" }], () => state.memDest, (v) => { state.memDest = v; membersStudy(); });
  seg(document.getElementById("tiers-country"), countryOpts, () => state.tiersCountry, (v) => { state.tiersCountry = v; tiers(); });
  seg(document.getElementById("goods-country"), countryOpts, () => state.goodsCountry, (v) => { state.goodsCountry = v; goods(); });
  seg(document.getElementById("goods-flow"), [{ value: "eu", label: FLOW.eu.short }, { value: "mi", label: "Recorded imports" }, { value: "ru", label: FLOW.ru.short }], () => state.goodsFlow, (v) => { state.goodsFlow = v; goods(); });

  {
    const dd = document.getElementById("data-dates");
    const B = D.ban && D.ban.summary;
    const mn = (m) => (m ? monthName(m) : "—");
    if (dd) dd.textContent = `Data: yearly ${YEARS[0]}–${YEARS[YEARS.length - 1]}` +
      (B ? `; monthly, EU exports to ${mn(B.comext_last_month)}, exports to Russia to ${mn(B.comtrade_last_month.KZ)} (Kazakhstan), ` +
        `${mn(B.comtrade_last_month.KG)} (Kyrgyzstan), ${mn(B.comtrade_last_month.UZ)} (Uzbekistan)` : "") +
      (B && B.comext_updated ? `. EU data as Eurostat published it on ${new Date(B.comext_updated + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}` : "") +
      `. Built ${D.built}.`;
  }
  const builtEl = document.getElementById("built");
  if (builtEl) builtEl.textContent =
    `Site built ${D.built}. Sources: Eurostat Comext (DS-045409), UN Comtrade, Kazakhstan Bureau of National Statistics, OpenSanctions (CC BY-NC 4.0), ECB exchange rates, European Commission CHPL list (Feb 2024). Code: MIT licence.`;

  // A line above each chart that the filters change, so the reader sees what it shows.
  function scopes() {
    const goods = basketLabel(), money = priceLabel(), base = `against the ${baseLabel()}`;
    const set = (id, parts) => { const n = document.getElementById(id); if (n) n.textContent = parts.filter(Boolean).join(" · "); };
    set("scope-legs", [goods, money, base]);
    set("scope-sup", [goods, money, "one log scale for all three"]);
    set("scope-mirror", [goods, `pre-war ratio: ${baseLabel()}`]);
    set("scope-ctl", [goods, `pre-war share: ${baseLabel()}`]);
    set("scope-exc", ["All 49 codes (goods filter does not apply)", `against the ${baseLabel()}`, "one log scale"]);
    set("scope-tiers", ["Each tier separately (goods filter does not apply)", money, base]);
    set("scope-goods", [goods, money, base]);
  }
  function renderPresent(forResize = false) {
    if (has("route")) routeAll();
    if (has("flows-grid")) flows();
    if (has("mirror-chart")) mirror();
    if (has("tiers-grid")) tiers();
    if (!forResize && has("goods-super")) goods();
    if (!forResize && has("goods-bars")) goodsBars();
    if (D.mirrorCn && has("mcn-table")) mirrorChina();
    if (D.unitValues && has("uv-plot")) uvStudy();
    if (D.designations && has("des-table")) designationStudy();
    if (D.responses && has("resp-table")) responsesStudy();
    if (D.cases && has("case-plot")) casesStudy();
    if (D.members && has("mem-plot")) membersStudy();
    if (D.designationEffect && has("dx-table")) designationEffect();
    if (has("enf-plot")) enforcementTimeline();
    if (D.estimate && has("est-plot")) estimateStudy();
    if (has("xp-grid")) codeExplorer();
    if (D.eventStudy && has("ev-table")) eventStudy();
    if (D.ban && has("ban-super")) banStudy();
    if (D.control && has("ctl-grid")) controlStudy();
    if (D.excess && has("exc-grid")) excessStudy();
    if (D.suppliers && has("sup-grid")) supplierStudy();
    if (!forResize && has("summary")) summaryBox();
  }
  function renderFiltered() {
    const fn = document.getElementById("f-note");
    if (fn) fn.textContent = has("f-prices")
      ? `Applies to the trade charts below (the goods filter does not apply to Tier by tier). Prices: ${state.prices === "real" ? `${state.currency === "EUR" ? "euro-area HICP" : "US consumer prices (CPI-U)"}, ${REF_YEAR} = 100` : "as recorded each year"}.`
      : "Applies to the mirror-check and control charts below (only the baseline filter applies to the similar-goods test).";
    scopes();
    renderPresent(false);
  }
  function renderAll() { renderFiltered(); if (has("xc-table")) crossChecks(); }
  renderAll();
  let rt;
  window.addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(() => { route.paths = null; renderPresent(true); }, 120); });
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { route.paths = null; renderAll(); });
  window.addEventListener("scroll", hideTip, { passive: true });
})();
