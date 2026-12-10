'use strict';
/* Whose City Does Walking Data Describe? — interactive story. Yizhang Mu (ym3178), PLA6619.
   Every number shown is read from web/data/*.json, written by analysis/ym3178_methodology.ipynb. */
const DATA = 'web/data/';
const C = { ink: '#f2f2f0', ink2: '#a3a3a0', ink3: '#6c6c69', grid: '#202020', dim: '#3a3a3a', bg: '#0a0a0a', accent: '#d7ff3d', warm: '#ff7a3d' };
const RAMP = ['#27301f', '#3d5624', '#5d8527', '#88b52b', '#b4df33', '#e9ff8a'];
const BASEMAP = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const IND = { lpc_k: 'Landmark lots', food_k: 'Food places (OSM)', vibr_idx: 'Vibrancy index (OSM places)', cult_k: 'Cultural venues',
  width_ft: 'Street width', sidewalk_pct: 'Sidewalk share', seat_access_m: 'Distance to seating', inter_n: 'Junctions', tree_km: 'Street trees per km' };
/* short qualitative pointers; every number in the caption is added from the data below */
const NOTICE = { 'Nature': 'Park drives look low: the tree census counts street trees, not park woods.',
  'Quiet & Relax': 'Built from 311 noise complaints, so it partly ranks who calls.',
  'Access & Safety': 'Built from crime reports and crashes, not divided by how many people walk there.',
  'Environment': 'Mostly distance to a highway, so whole tracts share one value.',
  'Urban Vibrancy': 'Counts mapped places, not people: see H3.',
  'Architecture': 'Landmark designations: the quality most tied to income.',
  'Transit Connectivity': 'Subway entrances: the one indicator that tracks real foot traffic.' };
const tip = document.getElementById('tip');
const fmt = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
const pct = v => `${Math.round(v * 100)} %`;
const range = a => `${Math.round(Math.min(...a) * 100)}–${Math.round(Math.max(...a) * 100)} %`;
function showTip(html, x, y) { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth;
  tip.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px'; tip.style.top = (y + 14) + 'px'; }
function hideTip() { tip.hidden = true; }
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
function txt(parent, x, y, s, attrs = {}) { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; }
function svgBox(host, w, h) { host.innerHTML = ''; return el('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img' }, host); }
function hover(node, html) { node.addEventListener('mousemove', e => showTip(html, e.clientX, e.clientY)); node.addEventListener('mouseleave', hideTip); }
const cw = (id, min = 300) => Math.max(min, Math.round(document.getElementById(id).clientWidth || 700));
const scale = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);
const narrow = () => window.innerWidth < 560;

Promise.all(['h1', 'h2', 'h3'].map(n => fetch(DATA + n + '.json').then(r => r.json())))
  .then(([h1, h2, h3]) => {
    const nullMean = h1.rows.reduce((s, r) => s + r.eta2_tract_null, 0) / h1.rows.length;
    const bind = { seg: h1.n_segments.toLocaleString('en-US'), src: h1.n_sources_loaded, ind: h1.n_indicators, tracts: h2.tracts,
      ncd: h1.n_cd, ntract: h1.n_tract, 'h1.cd': range(h1.rows.map(r => r.eta2_cd)), 'h1.tr': range(h1.rows.map(r => r.eta2_tract)), 'h1.null': pct(nullMean),
      'h2.nsig': h2.dims.filter(d => d.q < 0.05).length, 'h3.noise': fmt(h3.controls.noise_k.controlled), 'h3.nped': h3.ped_truth.n,
      'h3.vib': fmt(h3.ped_truth.vibr_idx), 'h3.sub': fmt(h3.ped_truth.sub_n), 'h3.nat': h3.park.median_nature.toFixed(1) };
    document.querySelectorAll('[data-k]').forEach(n => { n.textContent = bind[n.dataset.k] ?? '?'; });
    const draw = () => { etaChart(h1, nullMean); rhoChart(h2); incChart(h2); indBars(h2); ctlChart(h3); pedChart(h3); treeChart(h3); };
    draw(); streetMap(h1, h2);
    let w = window.innerWidth; window.addEventListener('resize', () => { if (Math.abs(window.innerWidth - w) > 40) { w = window.innerWidth; draw(); } });
  });

/* 0 · street map with a "what to notice" caption per quality */
function streetMap(h1, h2) {
  const dims = h1.dims, chips = document.getElementById('dimChips'), notice = document.getElementById('notice');
  const keys = [['o', 'Overall'], ...dims.map((d, i) => ['d' + i, d])];
  let cur = 'd1';
  keys.forEach(([k, lab]) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = lab; b.dataset.k = k;
    b.setAttribute('aria-pressed', k === cur); b.onclick = () => { cur = k; chips.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x.dataset.k === cur)); paint(); };
    chips.appendChild(b); });
  const lg = document.getElementById('streetLegend');
  lg.innerHTML = `<div id="lgTitle"></div><div class="ramp" style="background:linear-gradient(90deg,${RAMP.join(',')})"></div><div class="ends"><span>0 · lowest</span><span>100 · highest</span></div><div style="margin-top:4px"><i class="sw" style="background:#333"></i>no data</div>`;
  const map = new maplibregl.Map({ container: 'streetMap', style: BASEMAP, center: [-73.966, 40.781], zoom: 11 + Math.log2(cw('streetMap', 300) * 0.92 / 727), bearing: -61, attributionControl: { compact: true }, cooperativeGestures: true });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  function color() { return ['case', ['==', ['get', cur], null], '#333333', ['interpolate', ['linear'], ['get', cur], 0, RAMP[0], 20, RAMP[1], 40, RAMP[2], 60, RAMP[3], 80, RAMP[4], 100, RAMP[5]]]; }
  function paint() {
    const lab = keys.find(k => k[0] === cur)[1];
    document.getElementById('lgTitle').textContent = lab + ' · percentile';
    if (cur === 'o') notice.innerHTML = '<b>What to notice:</b> the overall score averages all 12 qualities. Pick one quality to see the patches.';
    else { const r = h1.rows.find(x => x.dimension === lab), s = h2.dims.find(x => x.dimension === lab);
      notice.innerHTML = `<b>What to notice:</b> ${NOTICE[lab] ? NOTICE[lab] + ' ' : ''}Tracts explain ${pct(r.eta2_tract)} of its variation, districts ${pct(r.eta2_cd)}. Income ρ ${fmt(s.rho)}${s.q < 0.05 ? '' : ' (not significant)'}.`; }
    if (map.getLayer('seg')) map.setPaintProperty('seg', 'line-color', color()); }
  map.on('load', () => {
    map.addSource('seg', { type: 'geojson', data: DATA + 'segments.geojson' });
    map.addLayer({ id: 'seg', type: 'line', source: 'seg', paint: { 'line-color': color(), 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1.1, 14, 2.6, 16, 5] }, layout: { 'line-cap': 'round' } });
    map.addLayer({ id: 'seg-hit', type: 'line', source: 'seg', paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 12 } });
    paint();
    map.on('mousemove', 'seg-hit', e => { const p = e.features[0].properties; map.getCanvas().style.cursor = 'pointer';
      const v = p[cur]; const lab = keys.find(k => k[0] === cur)[1];
      showTip(`<b>${p.n || 'Unnamed street'}</b><br>${lab}: ${v === null || v === undefined || v === 'null' ? 'no data' : Math.round(v)}`, e.originalEvent.clientX, e.originalEvent.clientY); });
    map.on('mouseleave', 'seg-hit', () => { map.getCanvas().style.cursor = ''; hideTip(); });
  });
  paint();
}

/* H1 · dumbbell: districts vs tracts, random baseline */
function etaChart(h1, nullMean) {
  const rows = [...h1.rows].sort((a, b) => b.eta2_tract - a.eta2_tract);
  const W = cw('etaChart'), rowH = 30, L = narrow() ? 118 : 170, H = rows.length * rowH + 30; const svg = svgBox(document.getElementById('etaChart'), W, H);
  const x = scale(0, 1, L, W - 44);
  [0, .25, .5, .75, 1].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 0, y2: H - 22, stroke: C.grid }, svg); txt(svg, x(t), H - 6, pct(t), { 'text-anchor': 'middle' }); });
  el('line', { x1: x(nullMean), x2: x(nullMean), y1: 0, y2: H - 22, stroke: C.warm, 'stroke-dasharray': '4 4' }, svg);
  rows.forEach((r, i) => { const y = i * rowH + 4;
    txt(svg, L - 10, y + 14, r.dimension, { 'text-anchor': 'end', class: 'lbl' });
    el('line', { x1: x(r.eta2_cd), x2: x(r.eta2_tract), y1: y + 10, y2: y + 10, stroke: C.dim, 'stroke-width': 2 }, svg);
    el('circle', { cx: x(r.eta2_cd), cy: y + 10, r: 5, fill: C.ink3 }, svg);
    el('circle', { cx: x(r.eta2_tract), cy: y + 10, r: 5.5, fill: C.accent }, svg);
    txt(svg, x(r.eta2_tract) + 10, y + 14, pct(r.eta2_tract), { class: 'hi' });
    const hit = el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, svg);
    hover(hit, `<b>${r.dimension}</b><br>between ${h1.n_cd} districts: ${pct(r.eta2_cd)}<br>between ${h1.n_tract} tracts: ${pct(r.eta2_tract)}<br>random groups: ${pct(r.eta2_tract_null)}`); });
}

/* H2 · diverging bars of rho */
function rhoChart(h2) {
  const rows = [...h2.dims].sort((a, b) => b.rho - a.rho);
  const W = cw('rhoChart'), rowH = 28, L = narrow() ? 118 : 150, H = rows.length * rowH + 30; const svg = svgBox(document.getElementById('rhoChart'), W, H);
  const x = scale(-0.2, 0.5, L, W - 46);
  [-0.2, 0, 0.2, 0.4].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 0, y2: H - 22, stroke: t === 0 ? C.ink3 : C.grid }, svg); txt(svg, x(t), H - 6, t.toFixed(1), { 'text-anchor': 'middle' }); });
  rows.forEach((r, i) => { const y = i * rowH + 4, sig = r.q < 0.05;
    txt(svg, L - 10, y + 14, r.dimension, { 'text-anchor': 'end', class: 'lbl' });
    el('rect', { x: Math.min(x(0), x(r.rho)), y: y + 3, width: Math.abs(x(r.rho) - x(0)), height: rowH - 10, fill: sig ? C.accent : C.dim }, svg);
    txt(svg, r.rho >= 0 ? x(r.rho) + 6 : x(0) + 6, y + 14, fmt(r.rho), sig ? { class: 'hi' } : {});
    const hit = el('rect', { x: 0, y, width: W, height: rowH, fill: 'transparent' }, svg);
    hover(hit, `<b>${r.dimension}</b><br>ρ ${fmt(r.rho)} · ${sig ? 'significant' : 'not significant'} (q = ${r.q < 0.001 ? '< 0.001' : r.q.toFixed(3)})<br>richest 20 % of tracts minus poorest 20 %: ${fmt(r.gap, 1)} points`); });
}

/* H2 · tract scatter, one quality at a time */
function incChart(h2) {
  const sel = document.getElementById('incSel');
  if (!sel.options.length) { h2.dims.forEach((d, i) => sel.add(new Option(d.dimension, i))); sel.value = 0; sel.onchange = () => incChart(h2); }
  const k = +sel.value, d = h2.dims[k];
  const W = cw('incChart'), H = 300, L = 36, B = 36; const svg = svgBox(document.getElementById('incChart'), W, H);
  const xMax = 250000, x = scale(0, xMax, L, W - 10), y = scale(0, 100, H - B, 10);
  [0, 100000, 200000].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 10, y2: H - B, stroke: C.grid }, svg); txt(svg, x(t), H - B + 16, t ? `$${t / 1000}k` : '$0', { 'text-anchor': 'middle' }); });
  [0, 50, 100].forEach(t => { el('line', { x1: L, x2: W - 10, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, t, { 'text-anchor': 'end' }); });
  txt(svg, W - 10, H - 2, 'tract median household income →', { 'text-anchor': 'end' });
  h2.points.forEach(p => { const c = el('circle', { cx: x(Math.min(xMax, p.income)), cy: y(p.s[k]), r: 3.4, fill: d.q < 0.05 ? C.accent : C.ink, 'fill-opacity': .65 }, svg);
    hover(c, `Income $${p.income.toLocaleString('en-US')}${p.income > xMax ? ' (plotted at the edge)' : ''}<br>${d.dimension}: ${p.s[k]}`); });
  document.getElementById('incNote').textContent = `${d.dimension}: ρ ${fmt(d.rho)}${d.q < 0.05 ? '' : ', not significant'}. Richest 20 % of tracts average ${d.high20.toFixed(1)}, poorest 20 % ${d.low20.toFixed(1)} (${fmt(d.gap, 1)} points).`;
}

/* H2 · indicator-level bars */
function indBars(h2) {
  const by = Object.fromEntries(h2.indicators.map(r => [r.indicator, r]));
  const bar = (k, hi) => { const r = by[k], w = Math.abs(r.rho_income) / 0.5 * 100;
    return `<div class="ib"><span>${IND[k]}</span><span class="track"><i style="width:${w}%;background:${hi ? C.accent : C.dim}"></i></span><span class="${hi ? 'hi' : ''}">${fmt(r.rho_income)}</span></div>`; };
  document.getElementById('mappedBars').innerHTML = h2.mapped.map(k => bar(k, true)).join('');
  document.getElementById('builtBars').innerHTML = h2.built.map(k => bar(k, false)).join('') + '<p class="note">Spearman ρ with tract income. Bar length = size of ρ.</p>';
}

/* H3a · raw vs controlled */
function ctlChart(h3) {
  const rows = [['Noise complaints', 'noise_k'], ['Crime reports', 'crime_k'], ['Crashes', 'crash_k']];
  const W = cw('ctlChart', 260), grp = 64, L = 104, H = rows.length * grp + 30; const svg = svgBox(document.getElementById('ctlChart'), W, H);
  const x = scale(-0.6, 0.1, L, W - 44);
  [-0.6, -0.4, -0.2, 0].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 0, y2: H - 22, stroke: t === 0 ? C.ink3 : C.grid }, svg); txt(svg, x(t), H - 6, t.toFixed(1), { 'text-anchor': 'middle' }); });
  rows.forEach(([lab, k], i) => { const r = h3.controls[k], y = i * grp + 6;
    txt(svg, L - 10, y + 24, lab.split(' ')[0], { 'text-anchor': 'end', class: 'lbl' });
    [['raw', r.raw, C.ink3, 'raw ρ'], ['controlled', r.controlled, C.accent, 'β, held fixed']].forEach(([n, v, c, t], j) => {
      const yy = y + j * 22;
      el('rect', { x: Math.min(x(0), x(v)), y: yy, width: Math.abs(x(v) - x(0)), height: 16, fill: c }, svg);
      txt(svg, v < 0 ? x(0) + 6 : x(v) + 6, yy + 12, fmt(v), j ? { class: 'hi' } : {});
      const hit = el('rect', { x: 0, y: yy, width: W, height: 20, fill: 'transparent' }, svg);
      hover(hit, `<b>${lab}</b><br>${t}: ${fmt(v)}${j ? `<br>p = ${r.p.toExponential(1)} · R² ${r.r2}` : ''}`); }); });
}

/* H3b · DOT counts vs vibrancy or subway entrances */
function pedChart(h3) {
  const tg = document.getElementById('pedToggle'), opts = [['vibr', 'Vibrancy index', 'vibr_idx'], ['sub', 'Subway entrances', 'sub_n']];
  if (!tg.childElementCount) { tg.dataset.k = 'vibr';
    opts.forEach(([k, lab]) => { const b = document.createElement('button'); b.className = 'chip'; b.textContent = lab; b.dataset.k = k;
      b.onclick = () => { tg.dataset.k = k; pedChart(h3); }; tg.appendChild(b); }); }
  const k = tg.dataset.k, o = opts.find(v => v[0] === k); tg.querySelectorAll('.chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k));
  const pts = h3.ped_points, W = cw('pedChart', 260), H = 290, L = 40, B = 34; const svg = svgBox(document.getElementById('pedChart'), W, H);
  const vals = pts.map(p => p[k]), lo = Math.min(...vals), hi = Math.max(...vals);
  const x = scale(lo, hi === lo ? lo + 1 : hi, L + 6, W - 12), ly = scale(Math.log10(100), Math.log10(10000), H - B, 44);
  [100, 1000, 10000].forEach(t => { el('line', { x1: L, x2: W - 10, y1: ly(Math.log10(t)), y2: ly(Math.log10(t)), stroke: C.grid }, svg); txt(svg, L - 6, ly(Math.log10(t)) + 4, t.toLocaleString('en-US'), { 'text-anchor': 'end' }); });
  txt(svg, W - 10, H - 6, `${o[1].toLowerCase()} →`, { 'text-anchor': 'end' });
  txt(svg, L, H - 6, 'people/hour (log) ↑', {});
  pts.forEach(p => { const c = el('circle', { cx: x(p[k]), cy: ly(Math.log10(Math.max(100, p.flow))), r: 4.5, fill: k === 'sub' ? C.accent : C.ink, 'fill-opacity': .85, stroke: C.bg, 'stroke-width': 1 }, svg);
    hover(c, `<b>${p.name}</b><br>${p.flow.toLocaleString('en-US')} people/hour<br>${o[1]}: ${p[k]}`); });
  txt(svg, 0, 22, `ρ ${fmt(h3.ped_truth[o[2]])}`, { class: k === 'sub' ? 'hi big' : 'lbl big' });
}

/* H3c · trees on park streets */
function treeChart(h3) {
  const p = h3.park, W = cw('treeChart', 260), H = 150; const svg = svgBox(document.getElementById('treeChart'), W, H);
  const x = scale(0, p.n, 0, W), z = p.zero, rest = p.n - z;
  const a = el('rect', { x: 0, y: 30, width: x(z) - 2, height: 46, fill: C.accent }, svg); el('rect', { x: x(z), y: 30, width: x(rest), height: 46, fill: C.dim }, svg);
  txt(svg, 0, 18, `${p.n} street segments inside parks`, {});
  txt(svg, 0, 104, `${z}`, { class: 'hi big' }); txt(svg, 0, 124, 'zero trees recorded', {});
  txt(svg, W, 104, `${rest}`, { class: 'lbl big', 'text-anchor': 'end' }); txt(svg, W, 124, 'with trees', { 'text-anchor': 'end' });
  txt(svg, x(z) / 2, 60, pct(z / p.n), { 'text-anchor': 'middle', class: 'inbar' });
  hover(a, `${z} of ${p.n} park segments record no trees<br>median Nature score: ${p.median_nature}`);
}
