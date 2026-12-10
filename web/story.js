'use strict';
/* What the Shortest Walk Misses — interactive story. Yizhang Mu (ym3178), PLA6619.
   Every number shown is read from web/data/*.json, written by analysis/ym3178_methodology.ipynb. */
const DATA = 'web/data/';
const C = { s1: '#3d8bff', s2: '#ff7a3d', s3: '#19d3a2', ink: '#f2f2f0', ink2: '#a3a3a0', ink3: '#6c6c69', grid: '#202020', dim: '#3a3a3a', bg: '#0a0a0a', accent: '#d7ff3d' };
const WALKERS = [['Hurried commuter', C.s1], ['Curious local', C.s2], ['Quiet nature walker', C.s3]];
const RAMP = ['#27301f', '#3d5624', '#5d8527', '#88b52b', '#b4df33', '#e9ff8a'];
const BASEMAP = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
const tip = document.getElementById('tip');
const fmt = (v, d = 1) => Number(v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d });
const pct = v => `${Math.round(v * 100)} %`;
function showTip(html, x, y) { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth;
  tip.style.left = Math.min(window.innerWidth - w - 8, x + 14) + 'px'; tip.style.top = (y + 14) + 'px'; }
function hideTip() { tip.hidden = true; }
const NS = 'http://www.w3.org/2000/svg';
function el(tag, attrs = {}, parent) { const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (parent) parent.appendChild(e); return e; }
function txt(parent, x, y, s, attrs = {}) { const t = el('text', { x, y, ...attrs }, parent); t.textContent = s; return t; }
function svgBox(host, w, h) { host.innerHTML = ''; return el('svg', { viewBox: `0 0 ${w} ${h}`, role: 'img' }, host); }
const cw = (id, min = 340) => Math.max(min, Math.round(document.getElementById(id).clientWidth || 760));
const scale = (d0, d1, r0, r1) => v => r0 + (v - d0) / (d1 - d0) * (r1 - r0);

Promise.all(['h1', 'redundancy', 'reality', 'h2', 'h3'].map(n => fetch(DATA + n + '.json').then(r => r.json())))
  .then(([h1, red, real, h2, h3]) => {
    const etaMax = Math.max(...Object.values(h1.eta2));
    const capRow = h3.caps.find(r => r.cap === 25);
    const bind = { 'h2.mean_gain': fmt(h2.summary.mean_gain), 'h2.mean_detour': fmt(h2.summary.mean_detour_pct),
      'h2.rho_len': fmt(h2.rho_len, 2), 'h3.mean_distinct_profiles': fmt(h3.mean_distinct_profiles), 'h3.distinct': fmt(h3.distinct_median, 0),
      'h1.max_eta': pct(etaMax), 'red.pc1': pct(red.explained[0]), 'real.vib_rho': fmt(real.vibrancy.rho, 2),
      'real.noise_rho': fmt(real.income.rho.noise_k, 2), 'real.quiet_rho': fmt(real.income.rho.quiet, 2), 'real.arch_rho': fmt(real.income.rho.architecture, 2) };
    document.querySelectorAll('[data-k]').forEach(n => { n.textContent = bind[n.dataset.k] ?? '?'; });
    tripMap(h3); etaChart(h1); pcaChart(red); h2Chart(h2); lenTiles(h2); balChart(h3); capChart(h3);
    vibChart(real); incChart(real);
    streetMap(h1.dims);
  });

/* 1 · trip map */
function tripMap(h3) {
  const sel = document.getElementById('tripSel');
  h3.trips.forEach((t, i) => sel.add(new Option(`${t.from} → ${t.to}`, i)));
  sel.value = h3.trips.findIndex(t => t.id === 'cityhall-tompkins');
  const on = Object.fromEntries(WALKERS.map(([n]) => [n, true]));
  const tg = document.getElementById('walkerToggles');
  WALKERS.forEach(([n, c]) => { const b = document.createElement('button'); b.className = 'toggle'; b.setAttribute('aria-pressed', 'true');
    b.innerHTML = `<i class="sw" style="background:${c}"></i>${n}`;
    b.onclick = () => { on[n] = !on[n]; b.setAttribute('aria-pressed', on[n]); draw(); }; tg.appendChild(b); });
  const map = new maplibregl.Map({ container: 'tripMap', style: BASEMAP, center: [-73.98, 40.75], zoom: 13, attributionControl: { compact: true }, cooperativeGestures: true });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }));
  let markers = [], ready = false;
  map.on('load', () => {
    WALKERS.forEach(([n, c], i) => {
      map.addSource('w' + i, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'w' + i + '-case', type: 'line', source: 'w' + i, paint: { 'line-color': C.bg, 'line-width': 9 - i * 1.5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
      map.addLayer({ id: 'w' + i, type: 'line', source: 'w' + i, paint: { 'line-color': c, 'line-width': 6 - i * 1.5 }, layout: { 'line-cap': 'round', 'line-join': 'round' } });
    });
    ready = true; draw(true);
  });
  sel.onchange = () => draw(true);
  function draw(fit) {
    const t = h3.trips[+sel.value]; if (!ready) return;
    const b = new maplibregl.LngLatBounds();
    WALKERS.forEach(([n], i) => { const r = t.routes[n];
      map.getSource('w' + i).setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: on[n] ? r.coords : [] } });
      r.coords.forEach(c => b.extend(c)); });
    markers.forEach(m => m.remove());
    const r0 = t.routes[WALKERS[0][0]].coords;
    markers = [[r0[0], t.from], [r0[r0.length - 1], t.to]].map(([c, name], k) => {
      const d = document.createElement('div'); d.style.cssText = `width:14px;height:14px;border-radius:50%;background:${k ? C.ink : C.bg};border:3px solid ${C.ink}`; d.title = name;
      return new maplibregl.Marker({ element: d }).setLngLat(c).addTo(map); });
    if (fit) map.fitBounds(b, { padding: 60, duration: 600 });
    cards(t);
  }
  function cards(t) {
    const host = document.getElementById('tripCards'); host.innerHTML = '';
    const show = [['Architecture', 'Architecture'], ['Culture', 'Culture'], ['Nature', 'Nature'], ['Quiet & Relax', 'Quiet']];
    WALKERS.forEach(([n, c]) => { const r = t.routes[n];
      const same = n !== WALKERS[0][0] && r.sig === t.routes[WALKERS[0][0]].sig;
      host.insertAdjacentHTML('beforeend', `<div class="card"><h4><i class="sw" style="background:${c}"></i>${n}</h4>
        <div class="big">${(r.distance_m / 1000).toFixed(2)} km · ${r.minutes} min</div>
        <div class="sub">${same ? 'Same route as the shortest' : r.detour_pct > 0 ? `+${fmt(r.detour_pct)} % distance vs shortest` : 'Shortest route'}</div>
        <div class="bars">${show.map(([k, lab]) => `<span>${lab}</span><span class="bar"><i style="width:${r.scores[k]}%;background:${c}"></i></span><span>${r.scores[k]}</span>`).join('')}</div></div>`); });
  }
}

/* 2 · street map */
function streetMap(dims) {
  const chips = document.getElementById('dimChips');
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
  function paint() { document.getElementById('lgTitle').textContent = keys.find(k => k[0] === cur)[1] + ' · percentile';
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

/* 3 · eta² bars */
function etaChart(h1) {
  const rows = Object.entries(h1.eta2).sort((a, b) => b[1] - a[1]);
  const W = cw('etaChart'), rowH = 30, L = 170, H = rows.length * rowH + 30; const svg = svgBox(document.getElementById('etaChart'), W, H);
  const x = scale(0, 0.4, L, W - 50);
  [0, .1, .2, .3, .4].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 0, y2: H - 22, stroke: C.grid }, svg); txt(svg, x(t), H - 6, pct(t), { 'text-anchor': 'middle' }); });
  rows.forEach(([d, v], i) => { const y = i * rowH + 4;
    txt(svg, L - 10, y + 14, d, { 'text-anchor': 'end', class: 'lbl' });
    const top = i === 0;
    el('line', { x1: L, x2: x(v), y1: y + 10, y2: y + 10, stroke: top ? C.accent : C.dim, 'stroke-width': 2 }, svg);
    el('circle', { cx: x(v), cy: y + 10, r: 5, fill: top ? C.accent : C.ink }, svg);
    txt(svg, x(v) + 12, y + 14, pct(v), top ? { class: 'hi' } : {});
    const r = el('rect', { x: L, y, width: W - L, height: rowH, fill: 'transparent' }, svg);
    r.addEventListener('mousemove', e => showTip(`<b>${d}</b><br>${pct(v)} of the variation is between districts;<br>${pct(1 - v)} is within them`, e.clientX, e.clientY));
    r.addEventListener('mouseleave', hideTip); });
}

/* 4 · PCA */
function pcaChart(red) {
  const ex = red.explained; let cum = 0; const cs = ex.map(v => (cum += v));
  const W = cw('pcaChart'), H = 300, L = 44, B = 30; const svg = svgBox(document.getElementById('pcaChart'), W, H);
  const y = scale(0, 1, H - B, 10); const bw = (W - L - 10) / ex.length;
  [0, .25, .5, .75, 1].forEach(t => { el('line', { x1: L, x2: W, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, pct(t), { 'text-anchor': 'end' }); });
  el('line', { x1: L, x2: W, y1: y(.8), y2: y(.8), stroke: C.ink3, 'stroke-dasharray': '3 5' }, svg); txt(svg, W - 4, y(.8) - 6, '80 %', { 'text-anchor': 'end' });
  ex.forEach((v, i) => { const x0 = L + i * bw + 4;
    const r = el('rect', { x: x0, y: y(v), width: bw - 8, height: y(0) - y(v), fill: i < red.k80 ? C.ink : C.dim }, svg);
    txt(svg, x0 + (bw - 8) / 2, H - 10, 'PC' + (i + 1), { 'text-anchor': 'middle' });
    r.addEventListener('mousemove', e => showTip(`<b>Component ${i + 1}</b><br>${pct(v)} on its own · ${pct(cs[i])} cumulative`, e.clientX, e.clientY)); r.addEventListener('mouseleave', hideTip); });
  el('polyline', { points: cs.map((v, i) => `${L + i * bw + bw / 2},${y(v)}`).join(' '), fill: 'none', stroke: C.accent, 'stroke-width': 2 }, svg);
  cs.forEach((v, i) => el('circle', { cx: L + i * bw + bw / 2, cy: y(v), r: 4, fill: C.accent, stroke: C.bg, 'stroke-width': 2 }, svg));
  txt(svg, L + (red.k80 - 1) * bw + bw / 2 + 10, y(cs[red.k80 - 1]) + 22, `${red.k80} components → ${pct(cs[red.k80 - 1])}`, { class: 'hi' });
}

/* 5 · H2 scatter */
function h2Chart(h2) {
  const sel = document.getElementById('h2Sel');
  [...new Set(h2.runs.map(r => r.dimension))].forEach(d => sel.add(new Option(d, d)));
  const W = cw('h2Chart'), H = 440, L = 46, B = 40; const host = document.getElementById('h2Chart');
  const xMax = 25, yMax = Math.ceil(Math.max(...h2.runs.map(r => r.gain)) / 10) * 10;
  function draw() {
    const svg = svgBox(host, W, H); const x = scale(0, xMax, L, W - 10), y = scale(0, yMax, H - B, 10);
    for (let t = 0; t <= xMax; t += 5) { el('line', { x1: x(t), x2: x(t), y1: 10, y2: H - B, stroke: C.grid }, svg); txt(svg, x(t), H - B + 18, `+${t} %`, { 'text-anchor': 'middle' }); }
    for (let t = 0; t <= yMax; t += 10) { el('line', { x1: L, x2: W - 10, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 8, y(t) + 4, '+' + t, { 'text-anchor': 'end' }); }
    txt(svg, W - 10, H - 4, 'extra distance vs shortest route →', { 'text-anchor': 'end' });
    txt(svg, L, -4, 'gain, percentile points ↑', {});
    const f = sel.value;
    const pts = h2.runs.filter(r => !f || r.dimension === f);
    h2.runs.forEach(r => { if (f && r.dimension !== f) el('circle', { cx: x(r.detour_pct), cy: y(r.gain), r: 3, fill: '#262626' }, svg); });
    pts.forEach(r => { const c = el('circle', { cx: x(r.detour_pct), cy: y(r.gain), r: 3.6, fill: r.same ? C.bg : C.ink, stroke: r.same ? '#777' : C.ink, 'stroke-width': 1.2, 'fill-opacity': r.same ? 1 : .8 }, svg);
      c.addEventListener('mousemove', e => showTip(`<b>${r.pair.replace('-', ' → ')}</b><br>${r.dimension}<br>${r.same ? 'shortest route kept' : `+${fmt(r.detour_pct)} % distance, +${r.gain} points`}`, e.clientX, e.clientY));
      c.addEventListener('mouseleave', hideTip); });
    const m = pts.reduce((s, r) => s + r.gain, 0) / pts.length, md = pts.reduce((s, r) => s + r.detour_pct, 0) / pts.length;
    el('circle', { cx: x(md), cy: y(m), r: 10, fill: 'none', stroke: C.accent, 'stroke-width': 2.5 }, svg);
    el('line', { x1: x(md) + 9, y1: y(m) - 9, x2: x(md) + 40, y2: y(m) - 40, stroke: C.accent, 'stroke-width': 1 }, svg);
    txt(svg, x(md) + 44, y(m) - 44, `average: +${fmt(m)} pts for +${fmt(md)} %`, { class: 'hi', 'font-weight': 600, 'paint-order': 'stroke', stroke: C.bg, 'stroke-width': 4 });
    document.getElementById('h2Key').textContent = `Hollow dots: the shortest route was kept (${pts.filter(r => r.same).length} of ${pts.length} runs). Filled: the router chose a different street.`;
  }
  sel.onchange = draw; draw();
}
function lenTiles(h2) {
  const order = ['short (< 1.5 km)', 'medium (1.5–3 km)', 'long (≥ 3 km)'];
  document.getElementById('lenTiles').innerHTML = order.map(k => { const r = h2.by_len.find(x => x.bucket === k);
    return `<div class="tile"><span>${k[0].toUpperCase() + k.slice(1)} · ${r.runs} runs</span><b>+${fmt(r.gain)} pts</b><span>for +${fmt(r.detour)} % distance · shortest kept in ${pct(r.same)}</span></div>`; }).join('');
}

/* 6 · H3 */
function balChart(h3) {
  const host = document.getElementById('balChart'); const groups = [...new Set(h3.balance.map(r => r.pair_dims))];
  const W = cw('balChart'), PH = 170, L = 34, gap = 52, H = groups.length * (PH + gap); const svg = svgBox(host, W, H);
  groups.forEach((g, gi) => { const [a, b] = g.split(' vs '); const rows = h3.balance.filter(r => r.pair_dims === g); const top = gi * (PH + gap) + 18;
    const x = scale(0, 100, L, W - 90), y = scale(0, 100, top + PH - 22, top);
    txt(svg, L, top - 6, g, { class: 'lbl', 'font-weight': 600 });
    [0, 50, 100].forEach(t => { el('line', { x1: L, x2: W - 90, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, t, { 'text-anchor': 'end' }); });
    [0, 25, 50, 75, 100].forEach(t => txt(svg, x(t), top + PH - 6, t + '%', { 'text-anchor': 'middle' }));
    [['score_a', C.s1, a], ['score_b', C.s2, b]].forEach(([k, c, lab]) => {
      el('polyline', { points: rows.map(r => `${x(r.share_a)},${y(r[k])}`).join(' '), fill: 'none', stroke: c, 'stroke-width': 2 }, svg);
      rows.forEach(r => { const p = el('circle', { cx: x(r.share_a), cy: y(r[k]), r: 4.5, fill: c, stroke: C.bg, 'stroke-width': 2 }, svg);
        p.addEventListener('mousemove', e => showTip(`${r.share_a} % of weight on ${a}<br><b>${lab}: ${fmt(r[k])}</b> · detour ${fmt(r.detour)} %`, e.clientX, e.clientY)); p.addEventListener('mouseleave', hideTip); });
      const last = rows[rows.length - 1]; txt(svg, W - 84, y(last[k]) + 4, lab, {});
    });
    const d = h3.balance_distinct.find(r => r.pair_dims === g); txt(svg, L, top + PH + 12, `${fmt(d.mean)} different routes per trip across the 5 settings`, {});
  });
}
function capChart(h3) {
  const W = cw('capChart'), H = 300, L = 44, B = 34; const svg = svgBox(document.getElementById('capChart'), W, H);
  const y = scale(0, 1, H - B, 14); const bw = (W - L) / h3.caps.length;
  [0, .25, .5, .75, 1].forEach(t => { el('line', { x1: L, x2: W, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, pct(t), { 'text-anchor': 'end' }); });
  const barW = Math.min(64, bw - 28);
  h3.caps.forEach((r, i) => { const x0 = L + i * bw + (bw - barW) / 2;
    const rect = el('rect', { x: x0, y: y(r.changed), width: barW, height: y(0) - y(r.changed), fill: C.ink }, svg);
    txt(svg, x0 + barW / 2, y(r.changed) - 8, pct(r.changed), { 'text-anchor': 'middle', class: 'lbl', 'font-weight': 600 });
    txt(svg, x0 + barW / 2, H - 14, `≤ ${r.cap} % detour`, { 'text-anchor': 'middle' });
    rect.addEventListener('mousemove', e => showTip(`Detour cap ${r.cap} %<br>${pct(r.changed)} of 228 runs leave the shortest route<br>average gain +${fmt(r.gain)} pts for +${fmt(r.detour)} %`, e.clientX, e.clientY)); rect.addEventListener('mouseleave', hideTip); });
}

/* 7 · reality checks */
function vibChart(real) {
  const pts = real.vibrancy.points; const W = cw('vibChart'), H = 340, L = 40, B = 38; const svg = svgBox(document.getElementById('vibChart'), W, H);
  const lx = scale(Math.log10(100), Math.log10(10000), L, W - 10), y = scale(50, 100, H - B, 10);
  [100, 300, 1000, 3000, 10000].forEach(t => { el('line', { x1: lx(Math.log10(t)), x2: lx(Math.log10(t)), y1: 10, y2: H - B, stroke: C.grid }, svg); txt(svg, lx(Math.log10(t)), H - B + 16, t.toLocaleString(), { 'text-anchor': 'middle' }); });
  [50, 75, 100].forEach(t => { el('line', { x1: L, x2: W - 10, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, t, { 'text-anchor': 'end' }); });
  txt(svg, W - 10, H - 4, 'people per hour (DOT count, log scale) →', { 'text-anchor': 'end' });
  pts.forEach(p => { const c = el('circle', { cx: lx(Math.log10(Math.max(100, p.flow))), cy: y(p.score), r: 5.5, fill: C.accent, 'fill-opacity': .9, stroke: C.bg, 'stroke-width': 1.5 }, svg);
    c.addEventListener('mousemove', e => showTip(`<b>${p.name}</b><br>${p.flow.toLocaleString()} people/hour · vibrancy ${fmt(p.score)}`, e.clientX, e.clientY)); c.addEventListener('mouseleave', hideTip); });
}
function incChart(real) {
  const pts = real.income.points; const W = cw('incChart'), H = 340, L = 40, B = 38; const svg = svgBox(document.getElementById('incChart'), W, H);
  const x = scale(0, 250000, L, W - 10), y = scale(0, 80, H - B, 10);
  [0, 50000, 100000, 150000, 200000, 250000].forEach(t => { el('line', { x1: x(t), x2: x(t), y1: 10, y2: H - B, stroke: C.grid }, svg); txt(svg, x(t), H - B + 16, t ? `$${t / 1000}k` : '$0', { 'text-anchor': 'middle' }); });
  [0, 20, 40, 60, 80].forEach(t => { el('line', { x1: L, x2: W - 10, y1: y(t), y2: y(t), stroke: C.grid }, svg); txt(svg, L - 6, y(t) + 4, t, { 'text-anchor': 'end' }); });
  txt(svg, W - 10, H - 4, 'tract median household income →', { 'text-anchor': 'end' });
  txt(svg, L, -4, '"Quiet" score, tract average ↑', {});
  pts.forEach(p => { const c = el('circle', { cx: x(Math.min(250000, p.income)), cy: y(Math.min(80, p.quiet)), r: 3.4, fill: C.ink, 'fill-opacity': .7 }, svg);
    c.addEventListener('mousemove', e => showTip(`Income $${p.income.toLocaleString()}<br>Quiet ${fmt(p.quiet)} · Safety ${fmt(p.safety)}`, e.clientX, e.clientY)); c.addEventListener('mouseleave', hideTip); });
}
