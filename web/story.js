/* Whose city does walking data describe? — one dot per street segment (10,533). The dots never
   leave the page: each step moves them from the map into the next chart. Every number shown is read
   from web/data/*.json, which the methodology notebook writes. */
(() => {
const $ = id => document.getElementById(id);
const sgn = (v, d = 2) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d);
const pct = v => Math.round(v * 100) + '%';
const qf = q => q < 0.001 ? '< 0.001' : '= ' + q.toFixed(q < 0.01 ? 3 : 2);
const LIGHT = document.body.dataset.mode === 'deck';   // presentation: editorial grid layout and motion (original colours)
const PINK = '#ff4f8b';
const RAMP = d3.interpolateRgbBasis(['#24232c', '#5a2347', '#b8326a', '#ff4f8b', '#ffd6e5']);
const LUT = d3.range(101).map(v => { const c = d3.rgb(RAMP(v / 100)); return [c.r, c.g, c.b]; });
const rgb = h => { const c = d3.rgb(h); return [c.r, c.g, c.b]; };
const GREY = rgb('#8a8a8a'), DIMG = rgb('#3a3a3a'), WHITE = [255, 255, 255], PK = rgb(PINK);
const H2C = [190, 190, 190];   // the unsupported hypothesis is drawn in neutral grey

let S, H1, H2, H3, P, H4, N, DIMS;
let dim = 2;                          // selected quality (index into DIMS); Culture to start
let step = 0, W = 0, Hh = 0, DPR = 1;
const STATIC = /[?&]static=1/.test(location.search);   // final frame only, for exporting slide images
if (STATIC) {   // no animation frames in a headless capture: make every transition apply at once
  document.body.classList.add('static');   // fixed 1280×720 stage, so a late viewport resize cannot stretch the canvas
  const sp = d3.selection.prototype, self = function () { return this; };
  sp.transition = self; sp.duration = self; sp.delay = self; sp.ease = self;
}
const cv = $('dots'), ctx = cv.getContext('2d'), svg = d3.select('#ov');

/* ---------- per-dot state ---------- */
let cx, cy, sx, sy, tx, ty, cc, sc, tc, cs, ss, ts, dl, u1, u2, u3, perm;
let anim = null, last = -1, vx = null, vy = null;   // last step shown; via points for curved paths

function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

Promise.all(['story', 'h1', 'h2', 'h3', 'poc', 'h4'].map(n => fetch(`web/data/${n}.json?v=32`).then(r => r.json())))
  .then(([s, a, b, c, d, e]) => { S = s; H1 = a; H2 = b; H3 = c; P = d; H4 = e; init(); });

/* ---------- derived data ---------- */
let tmean, nmean, cdOrder, xmax, ymax, pedIdx, staOf;
function derive() {
  DIMS = H1.dims; N = S.x.length;
  xmax = d3.max(S.x); ymax = d3.max(S.y);
  const T = S.tracts.length;
  // tract means (unweighted, as in the notebook) and random-group means for the H1 null
  const rnd = mulberry(42), shuf = S.tract.slice();
  for (let i = shuf.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [shuf[i], shuf[j]] = [shuf[j], shuf[i]]; }
  const means = lab => DIMS.map((_, k) => {
    const sum = new Float64Array(T), n = new Float64Array(T);
    for (let i = 0; i < N; i++) { const t = lab[i], v = S.d[k][i]; if (t >= 0 && v >= 0) { sum[t] += v; n[t]++; } }
    return { m: Array.from(sum, (s, t) => n[t] ? s / n[t] : -1), n: Array.from(n) };
  });
  tmean = means(S.tract); nmean = means(shuf);
  // districts ordered by median score, per quality
  const cds = [...new Set(S.cd)].filter(c => c > 0).sort((a, b) => a - b);
  cdOrder = DIMS.map((_, k) => cds.map(c => {
    const v = []; for (let i = 0; i < N; i++) if (S.cd[i] === c && S.d[k][i] >= 0) v.push(S.d[k][i]);
    return { c, med: d3.median(v) };
  }).sort((a, b) => a.med - b.med));
  pedIdx = Object.keys(S.pedv).map(Number);
  staOf = new Map(H4.sta.map((s, k) => [s[0], k]));   // street index → station (one street per station: its dot)
  const r = mulberry(7);
  u1 = new Float32Array(N); u2 = new Float32Array(N); u3 = new Float32Array(N);
  for (let i = 0; i < N; i++) { u1[i] = r(); u2[i] = r(); u3[i] = r(); }
  perm = d3.shuffle(d3.range(N), r);
}

/* ---------- plot box: the free area not covered by the text ---------- */
const mobile = () => W <= 820;
function box() {
  const head = $('head').getBoundingClientRect(), cap = $('cap').getBoundingClientRect();
  if (mobile()) return { x0: 16, x1: W - 16, y0: head.bottom + 14, y1: Math.max(head.bottom + 160, cap.top - 14) };
  return { x0: Math.max(head.right, cap.right) + 48, x1: W - (LIGHT ? 48 : 40), y0: LIGHT ? 76 : 44, y1: Hh - 44 };
}
function mapXY(b) {
  const pad = 6, bw = b.x1 - b.x0 - pad * 2, bh = b.y1 - b.y0 - pad * 2, k = Math.min(bw / xmax, bh / ymax);
  const ox = b.x0 + pad + (bw - xmax * k) / 2, oy = b.y0 + pad + (bh - ymax * k) / 2;
  return [i => ox + S.x[i] * k, i => oy + (ymax - S.y[i]) * k, k];
}
const ds = () => mobile() ? 1.3 : 1.7;          // base dot size, CSS px

/* ---------- layouts: each writes target position, colour, alpha and size for every dot ---------- */
function put(i, x, y, c, a, s) { tx[i] = x; ty[i] = y; tc[i * 4] = c[0]; tc[i * 4 + 1] = c[1]; tc[i * 4 + 2] = c[2]; tc[i * 4 + 3] = a; ts[i] = s; }
function hold(i) { tx[i] = cx[i]; ty[i] = cy[i]; tc[i * 4 + 3] = 0; ts[i] = cs[i]; }
const score = (k, i) => S.d[k][i];

const L = {
  grey(b) { const [X, Y] = mapXY(b); for (let i = 0; i < N; i++) put(i, X(i), Y(i), GREY, .55, ds()); },
  map(b) { const [X, Y] = mapXY(b);
    for (let i = 0; i < N; i++) { const v = score(dim, i); put(i, X(i), Y(i), v < 0 ? DIMG : LUT[v], .95, ds()); } },
  districts(b) {
    const ord = cdOrder[dim], cw = (b.x1 - b.x0 - 34) / ord.length, col = new Map(ord.map((o, j) => [o.c, j]));
    const y = d3.scaleLinear([0, 100], [b.y1 - 26, b.y0 + 10]);
    for (let i = 0; i < N; i++) { const v = score(dim, i), j = col.get(S.cd[i]);
      if (j === undefined || v < 0) { hold(i); continue; }
      put(i, b.x0 + 34 + (j + .5 + (u1[i] - .5) * .72) * cw, y(v) + (u2[i] - .5) * 2.4, LUT[v], .8, ds() * .9); }
    return { ord, cw, y };
  },
  tracts(b, which) { const [X, Y] = mapXY(b), m = (which === 'null' ? nmean : tmean)[dim].m;
    for (let i = 0; i < N; i++) { const t = S.tract[i], v = t >= 0 ? m[t] : -1;
      put(i, X(i), Y(i), v < 0 ? DIMG : LUT[Math.round(v)], v < 0 ? .3 : .95, ds()); } },
  scatter(b) {
    const used = S.tracts.map(t => t.used), m = tmean[dim];
    const vals = m.m.filter((v, t) => used[t]);
    const lo = Math.floor(d3.min(vals) / 10) * 10, hi = Math.ceil(d3.max(vals) / 10) * 10;
    const x = d3.scaleLog([10000, 260000], [b.x0 + 44, b.x1 - 10]), y = d3.scaleLinear([lo, hi], [b.y1 - 30, b.y0 + 10]);
    const R = mobile() ? .5 : .75;
    for (let i = 0; i < N; i++) { const t = S.tract[i];
      if (t < 0 || !used[t]) { hold(i); continue; }
      const r = Math.sqrt(u1[i]) * Math.sqrt(m.n[t]) * R, a = u2[i] * Math.PI * 2;
      put(i, x(S.tracts[t].inc) + Math.cos(a) * r, y(m.m[t]) + Math.sin(a) * r, LUT[Math.round(m.m[t])], .75, ds() * .9); }
    return { x, y };
  },
  /* bars filled with dots: rows = [{key,label,v,col,head?}] */
  bars(b, rows, dom) {
    const labW = mobile() ? 104 : 168, valW = 52, n = rows.length;
    const rh = Math.min(n <= 4 ? 72 : mobile() ? 30 : 44, (b.y1 - b.y0 - 24) / n), th = rh * .62;
    const top = b.y0 + Math.max(12, ((b.y1 - b.y0) - rh * n) / 2);
    const x = d3.scaleLinear(dom, [b.x0 + labW, b.x1 - valW]);
    const geo = rows.map((r, j) => r.head ? { ...r, j } : { ...r, j, x0: x(Math.min(0, r.v)), x1: x(Math.max(0, r.v)), yc: top + (j + .5) * rh });
    const area = d3.sum(geo, g => g.head ? 0 : (g.x1 - g.x0) * th), use = Math.min(N, Math.round(area * .3));
    let k = 0;
    geo.forEach(g => { if (g.head) return; g.n = Math.round(use * (g.x1 - g.x0) * th / area); g.from = k; k += g.n; });
    let gi = 0; const real = geo.filter(g => !g.head);
    for (let p = 0; p < N; p++) { const i = perm[p];
      while (gi < real.length && p >= real[gi].from + real[gi].n) gi++;
      if (gi >= real.length) { hold(i); continue; }
      const g = real[gi]; put(i, g.x0 + u1[i] * (g.x1 - g.x0), g.yc + (u2[i] - .5) * th, g.col, .9, ds()); }
    return { geo, x, rh, top, th, labW };
  },
  pedmap(b) { const [X, Y] = mapXY(b);
    for (let i = 0; i < N; i++) put(i, X(i), Y(i), DIMG, .5, ds() * .8);
    pedIdx.forEach(i => put(i, X(i), Y(i), PK, 1, 7)); },
  truth(b) { const [X, Y] = mapXY(b), r = d3.scaleSqrt([0, d3.max(H4.sta, s => s[2])], [3, 22]);
    for (let i = 0; i < N; i++) put(i, X(i), Y(i), DIMG, .5, ds() * .8);
    H4.sta.forEach(s => put(s[0], X(s[0]), Y(s[0]), PK, .6, r(s[2])));
    pedIdx.forEach(i => put(i, X(i), Y(i), WHITE, 1, 7)); },
  sta(b) {
    const x = d3.scaleLinear([70, 100], [b.x0 + 64, b.x1 - 16]), y = d3.scaleLog([8000, 1200000], [b.y1 - 32, b.y0 + 12]);
    for (let i = 0; i < N; i++) hold(i);
    H4.sta.forEach(s => put(s[0], x(s[1]), y(s[2]), PK, .95, 8));
    return { x, y };
  },
  both(b) {   // the last two charts, side by side: every station and count site keeps its own dot
    const gap = 76, h = (b.y1 - b.y0 - gap) / 2, x0 = b.x0 + 54, x1 = b.x1 - 230;
    const P1 = { y0: b.y0 + 18, y1: b.y0 + h }, P2 = { y0: b.y0 + h + gap + 18, y1: b.y1 - 20 };
    const x1s = d3.scaleLinear([70, 100], [x0, x1]), y1s = d3.scaleLog([8000, 1200000], [P1.y1, P1.y0]);
    const x2s = d3.scaleLinear([d3.min(pedIdx, i => S.d[VIBRANCY][i]), 100], [x0, x1]).nice(), y2s = d3.scaleLog([200, 8000], [P2.y1, P2.y0]);
    for (let i = 0; i < N; i++) hold(i);
    H4.sta.forEach(s => put(s[0], x1s(s[1]), y1s(s[2]), PK, .9, 6));
    pedIdx.forEach(i => put(i, x2s(S.d[VIBRANCY][i]), y2s(S.ped[i]), H2C, .95, 6));
    return { P1, P2, x1s, y1s, x2s, y2s, x0, x1 };
  },
  vscore(b) {
    const x = d3.scaleLinear([d3.min(pedIdx, i => S.d[VIBRANCY][i]), 100], [b.x0 + 54, b.x1 - 16]).nice(), y = d3.scaleLog([200, 8000], [b.y1 - 32, b.y0 + 12]);
    for (let i = 0; i < N; i++) hold(i);
    pedIdx.forEach(i => put(i, x(S.d[VIBRANCY][i]), y(S.ped[i]), PK, 1, 8));
    return { x, y, j: 'score', xl: 'Urban Vibrancy score →' };
  },
  ped(b, which) {
    const j = which === 'sub' ? 1 : 0, xs = pedIdx.map(i => S.pedv[i][j]);
    const x = d3.scaleLinear(d3.extent(xs), [b.x0 + 54, b.x1 - 16]).nice(), y = d3.scaleLog([200, 8000], [b.y1 - 32, b.y0 + 12]);
    for (let i = 0; i < N; i++) hold(i);
    pedIdx.forEach(i => put(i, x(S.pedv[i][j]), y(S.ped[i]), PK, 1, 8));
    return { x, y, j };
  },
  park(b) { const [X, Y] = mapXY(b);
    for (let i = 0; i < N; i++) { if (S.park[i]) put(i, X(i), Y(i), S.notree[i] ? PK : WHITE, 1, ds() * 1.6);
      else put(i, X(i), Y(i), DIMG, .45, ds() * .8); } }
};

/* ---------- SVG overlay: one group per chart family, keyed marks morph inside it ---------- */
const T = () => d3.transition().duration(STATIC ? 0 : 900).ease(d3.easeCubicInOut);
function family(name) {
  const g = svg.selectAll('g.fam').data([name], d => d);
  g.exit().transition(T()).style('opacity', 0).remove();
  return g.enter().append('g').attr('class', 'fam').style('opacity', 0).call(e => e.transition(T()).style('opacity', 1)).merge(g);
}
function axisText(g, cls, data, attrs) {
  return g.selectAll('text.' + cls).data(data, d => d.k).join(
    e => e.append('text').attr('class', cls).style('opacity', 0).call(attrs),
    u => u, x => x.transition(T()).style('opacity', 0).remove()).call(s => s.transition(T()).style('opacity', 1).call(attrs)).text(d => d.t);
}
/* hairline grid: each line grows from its start point, one after another */
function grid(g, data, set = 'a') {
  const full = s => s.attr('x1', d => d.x1).attr('y1', d => d.y1).attr('x2', d => d.x2).attr('y2', d => d.y2);
  g.selectAll('line.gl.' + set).data(data, d => d.k).join(
    e => e.append('line').attr('class', d => 'gl ' + set + ' ' + (d.c || '')).attr('x1', d => d.x1).attr('y1', d => d.y1).attr('x2', d => d.x1).attr('y2', d => d.y1)
      .call(e => e.transition().delay((d, j) => STATIC ? 0 : 350 + j * 70).duration(STATIC ? 0 : 900).ease(d3.easeCubicOut).call(full)),
    u => u.call(u => u.transition(T()).call(full)),
    x => x.transition(T()).style('opacity', 0).remove());
}
function frame2(b, x, y, xt, yt, pre = '') {   // axis frame for one scatter: y gridlines, x ticks, baseline
  return [...yt.map(v => ({ k: pre + 'gy' + v, x1: x.range()[0] - 6, x2: x.range()[1], y1: y(v), y2: y(v) })),
          ...xt.map(v => ({ k: pre + 'gx' + v, x1: x(v), x2: x(v), y1: y.range()[0] + 6, y2: y.range()[0], c: 'tk' })),
          { k: pre + 'base', x1: x.range()[0] - 6, x2: x.range()[1], y1: y.range()[0], y2: y.range()[0], c: 'base' }];
}
const OV = {
  none() { family('none'); },
  districts(b, L) {
    const g = family('districts'), y = L.y;
    axisText(g, 'cap', [0, 50, 100].map(v => ({ k: v, t: v, v })), s => s.attr('x', b.x0).attr('y', d => y(d.v) + 4));
    axisText(g, 'cdl', L.ord.map((o, j) => ({ k: o.c, t: (mobile() ? '' : 'MN ') + (o.c % 100), j })),
      s => s.attr('x', d => b.x0 + 34 + (d.j + .5) * L.cw).attr('y', b.y1 - 4).attr('text-anchor', 'middle'));
    g.selectAll('line.med').data(L.ord, d => d.c).join('line').attr('class', 'med').transition(T())
      .attr('x1', (d, j) => b.x0 + 34 + (j + .16) * L.cw).attr('x2', (d, j) => b.x0 + 34 + (j + .84) * L.cw)
      .attr('y1', d => y(d.med)).attr('y2', d => y(d.med));
  },
  scatter(b, L) {
    const g = family('scatter');
    const xt = [25000, 50000, 100000, 200000].map(v => ({ k: v, t: '$' + v / 1000 + 'k', v }));
    axisText(g, 'cap', xt, s => s.attr('x', d => L.x(d.v)).attr('y', b.y1 - 8).attr('text-anchor', 'middle'));
    const yt = L.y.ticks(4).map(v => ({ k: 'y' + v, t: v, v }));
    axisText(g, 'yt', yt, s => s.attr('x', b.x0 + 30).attr('y', d => L.y(d.v) + 4).attr('text-anchor', 'end').attr('class', 'yt cap'));
    axisText(g, 'ttl', [{ k: 'x', t: 'Tract median household income →' }, { k: 'yl', t: '↑ ' + DIMS[dim] + ' (tract mean)' }],
      s => s.attr('x', d => d.k === 'x' ? b.x1 : b.x0 + 36).attr('y', d => d.k === 'x' ? b.y1 - 22 : b.y0 + 2)
        .attr('text-anchor', d => d.k === 'x' ? 'end' : 'start').attr('class', 'ttl cap'));
  },
  bars(b, L, opt = {}) {
    const g = family('bars');
    const rows = L.geo, right = r => r.v >= 0 || r.x0 - L.x.range()[0] < 44;
    g.selectAll('line.zero').data([0]).join('line').attr('class', 'zero').transition(T())
      .attr('x1', L.x(0)).attr('x2', L.x(0)).attr('y1', L.top - 6).attr('y2', L.top + rows.length * L.rh);
    axisText(g, 'lab', rows.map(r => ({ k: r.key, t: r.label, r })), s => s.attr('x', d => d.r.head ? b.x0 : b.x0 + L.labW - 12)
      .attr('y', d => L.top + (d.r.j + .5) * L.rh + 4).attr('text-anchor', d => d.r.head ? 'start' : 'end')
      .attr('class', d => 'lab' + (d.r.head ? ' cap' : '') + (d.r.hi ? ' hi' : '')));
    axisText(g, 'val', rows.filter(r => !r.head).map(r => ({ k: r.key, t: r.vt, r })),
      s => s.attr('x', d => right(d.r) ? Math.max(d.r.x1, L.x(0)) + 8 : d.r.x0 - 8).attr('y', d => d.r.yc + 4)
        .attr('text-anchor', d => right(d.r) ? 'start' : 'end').attr('class', 'val'));
    const tk = rows.flatMap(r => (r.ticks || []).map(t => ({ k: r.key + t.cls, cls: t.cls, x: L.x(t.v), y: r.yc })));
    const pos = s => s.attr('x1', d => d.x).attr('x2', d => d.x).attr('y1', d => d.y - L.th * .8).attr('y2', d => d.y + L.th * .8);
    g.selectAll('line.tk').data(tk, d => d.k).join(e => e.append('line').style('opacity', 0).call(pos), u => u, x => x.transition(T()).style('opacity', 0).remove())
      .attr('class', d => 'tk ' + d.cls).transition(T()).style('opacity', 1).call(pos);
    axisText(g, 'axl', opt.axis ? [{ k: 'a', t: opt.axis }] : [], s => s.attr('x', b.x1 - 52).attr('y', L.top - 12).attr('text-anchor', 'end').attr('class', 'axl cap'));
  },
  both(b, L) {
    const g = family('both');
    const rows = [
      { k: 'h1', P: L.P1, x: L.x1s, y: L.y1s, xt: [70, 80, 90, 100], yt: [10000, 100000, 1000000], fy: v => v >= 1e6 ? '1M' : v / 1000 + 'k',
        t: 'H1 · Transit score vs subway riders', r: H4.H1, v: 'supported', hi: true },
      { k: 'h2', P: L.P2, x: L.x2s, y: L.y2s, xt: L.x2s.ticks(5), yt: [300, 1000, 3000], fy: v => v.toLocaleString(),
        t: 'H2 · Vibrancy score vs people counted', r: H4.H2, v: 'not supported', hi: false }];
    if (LIGHT) grid(g, rows.flatMap(d => frame2(b, d.x, d.y, d.xt, d.yt, d.k)));
    trend(g, H4.sta.map(s => [L.x1s(s[1]), L.y1s(s[2]), s[1], s[2]]), 't1');
    trend(g, pedIdx.map(i => [L.x2s(S.d[VIBRANCY][i]), L.y2s(S.ped[i]), S.d[VIBRANCY][i], S.ped[i]]), 't2');
    axisText(g, 'pt', rows.map(d => ({ k: d.k, t: d.t, d })), s => s.attr('x', L.x0 - 6).attr('y', d => d.d.P.y0 - 12).attr('class', 'pt cap'));
    axisText(g, 'pyt', rows.flatMap(d => d.yt.map(v => ({ k: d.k + v, t: d.fy(v), v, d }))),
      s => s.attr('x', L.x0 - 12).attr('y', o => o.d.y(o.v) + 4).attr('text-anchor', 'end').attr('class', 'pyt cap'));
    axisText(g, 'pxt', rows.flatMap(d => d.xt.map(v => ({ k: d.k + 'x' + v, t: v, v, d }))),
      s => s.attr('x', o => o.d.x(o.v)).attr('y', o => o.d.P.y1 + 18).attr('text-anchor', 'middle').attr('class', 'pxt cap'));
    // the result column: rho, verdict, and the 95% interval on a small scale
    const cx0 = L.x1 + 44, cx1 = b.x1, ci = d3.scaleLinear([-0.5, 0.75], [cx0, cx1]);
    axisText(g, 'prho', rows.map(d => ({ k: d.k, t: 'ρ ' + sgn(d.r.rho), d })),
      s => s.attr('x', cx0).attr('y', d => d.d.P.y0 + 30).attr('class', d => 'prho' + (d.d.hi ? ' hi' : '')));
    axisText(g, 'pv', rows.map(d => ({ k: d.k, t: d.v, d })),
      s => s.attr('x', cx0).attr('y', d => d.d.P.y0 + 54).attr('class', d => 'pv cap' + (d.d.hi ? ' hi' : '')));
    const cy = d => d.P.y0 + 92;
    grid(g, rows.flatMap(d => [{ k: d.k + 'cax', x1: cx0, x2: cx1, y1: cy(d), y2: cy(d), c: 'cax' },
                               { k: d.k + 'c0', x1: ci(0), x2: ci(0), y1: cy(d) - 7, y2: cy(d) + 7, c: 'czero' }]), 'b');
    g.selectAll('line.cib').data(rows, d => d.k).join(e => e.append('line').attr('class', d => 'cib' + (d.hi ? ' hi' : ''))
        .attr('x1', d => ci(d.r.rho)).attr('x2', d => ci(d.r.rho)).attr('y1', cy).attr('y2', cy))
      .transition().delay(STATIC ? 0 : 1200).duration(STATIC ? 0 : 900).ease(d3.easeCubicOut).attr('x1', d => ci(d.r.ci95[0])).attr('x2', d => ci(d.r.ci95[1]));
    g.selectAll('circle.cip').data(rows, d => d.k).join('circle').attr('class', d => 'cip' + (d.hi ? ' hi' : ''))
      .attr('cx', d => ci(d.r.rho)).attr('cy', cy).attr('r', 4.5);
    axisText(g, 'cil', rows.flatMap(d => [{ k: d.k + 'a', t: sgn(d.r.ci95[0]), x: ci(d.r.ci95[0]), d, a: 'middle' }, { k: d.k + 'b', t: sgn(d.r.ci95[1]), x: ci(d.r.ci95[1]), d, a: 'middle' }]),
      s => s.attr('x', o => o.x).attr('y', o => cy(o.d) + 20).attr('text-anchor', o => o.a).attr('class', 'cil cap'));
    axisText(g, 'cin', rows.map(d => ({ k: d.k + 'n', t: '95% interval · 0 = no link', d })),
      s => s.attr('x', cx0).attr('y', o => cy(o.d) - 14).attr('class', 'cin cap'));
  },
  answer(b, L) {
    OV.bars(b, L, { axis: 'Spearman ρ: score vs real behaviour' });
    const g = family('bars');
    const ci = L.geo.filter(r => r.ci).map(r => ({ k: r.key, x0: L.x(r.ci[0]), x1: L.x(r.ci[1]), y: r.yc }));
    g.selectAll('line.ci').data(ci, d => d.k).join(e => e.append('line').attr('class', 'ci').attr('x1', d => (d.x0 + d.x1) / 2).attr('x2', d => (d.x0 + d.x1) / 2).attr('y1', d => d.y).attr('y2', d => d.y))
      .transition(T()).delay(STATIC ? 0 : 900).duration(STATIC ? 0 : 900).attr('x1', d => d.x0).attr('x2', d => d.x1);
    axisText(g, 'rho', L.geo.filter(r => r.ci).map(r => ({ k: r.key, t: 'ρ ' + sgn(r.v), r })),
      s => s.attr('x', d => L.x(d.r.ci[1]) + 12).attr('y', d => d.r.yc + 6).attr('class', d => 'rho' + (d.r.hi ? ' hi' : '')));
    axisText(g, 'cil', [{ k: 'c', t: 'line = 95% interval' }], s => s.attr('x', b.x1 - 52).attr('y', L.top + L.rh * L.geo.length + 18).attr('text-anchor', 'end').attr('class', 'cil cap'));
  },
  sta(b, L) {
    const g = family('sta');
    if (LIGHT) grid(g, frame2(b, L.x, L.y, [70, 80, 90, 100], [10000, 100000, 1000000]));
    trend(g, H4.sta.map(s => [L.x(s[1]), L.y(s[2]), s[1], s[2]]));
    axisText(g, 'yt', [10000, 100000, 1000000].map(v => ({ k: v, t: v >= 1e6 ? '1M' : v / 1000 + 'k', v })),
      s => s.attr('x', b.x0 + 54).attr('y', d => L.y(d.v) + 4).attr('text-anchor', 'end').attr('class', 'yt cap'));
    axisText(g, 'xt', [70, 80, 90, 100].map(v => ({ k: v, t: v, v })),
      s => s.attr('x', d => L.x(d.v)).attr('y', b.y1 - 12).attr('text-anchor', 'middle').attr('class', 'xt cap'));
    axisText(g, 'ttl', [{ k: 'y', t: '↑ Subway entries in one week (MTA, log)' }, { k: 'x', t: 'Transit Connectivity of streets within 400 m →' }],
      s => s.attr('x', d => d.k === 'y' ? b.x0 + 60 : b.x1).attr('y', d => d.k === 'y' ? b.y0 + 2 : b.y1 - (LIGHT ? -10 : 26))
        .attr('text-anchor', d => d.k === 'y' ? 'start' : 'end').attr('class', 'ttl cap'));
  },
  ped(b, L) {
    const g = family('ped');
    if (LIGHT) grid(g, frame2(b, L.x, L.y, L.x.ticks(5), [300, 1000, 3000]));
    if (L.j === 'score') trend(g, pedIdx.map(i => [L.x(S.d[VIBRANCY][i]), L.y(S.ped[i]), S.d[VIBRANCY][i], S.ped[i]]));
    axisText(g, 'yt', [300, 1000, 3000].map(v => ({ k: v, t: v.toLocaleString(), v })),
      s => s.attr('x', b.x0 + 44).attr('y', d => L.y(d.v) + 4).attr('text-anchor', 'end').attr('class', 'yt cap'));
    axisText(g, 'xt', L.x.ticks(5).map(v => ({ k: L.j + ':' + v, t: v, v })),
      s => s.attr('x', d => L.x(d.v)).attr('y', b.y1 - 12).attr('text-anchor', 'middle').attr('class', 'xt cap'));
    axisText(g, 'ttl', [{ k: 'y', t: '↑ People per hour (DOT count)' }, { k: 'x' + L.j, t: L.xl || (L.j ? 'Subway entrances nearby' : 'Urban Vibrancy index') + ' →' }],
      s => s.attr('x', d => d.k === 'y' ? b.x0 + 50 : b.x1).attr('y', d => d.k === 'y' ? b.y0 + 2 : b.y1 - (LIGHT ? -10 : 26))
        .attr('text-anchor', d => d.k === 'y' ? 'start' : 'end').attr('class', 'ttl cap'));
  }
};

/* a trend line (median of each fifth of the points, left to right) that draws itself after the dots land */
function trend(g, pts, key = 'one') {
  const srt = pts.slice().sort((a, b) => a[2] - b[2]), k = 5, line = [];
  for (let j = 0; j < k; j++) { const c = srt.slice(Math.floor(j * srt.length / k), Math.floor((j + 1) * srt.length / k));
    line.push([d3.median(c, p => p[0]), d3.median(c, p => p[1])]); }
  const path = g.selectAll('path.trend.' + key).data([line]).join('path').attr('class', 'trend ' + key).attr('d', d3.line().curve(d3.curveMonotoneX));
  const len = path.node().getTotalLength();
  if (STATIC) return;
  path.interrupt().attr('stroke-dasharray', len + ' ' + len).attr('stroke-dashoffset', len)
    .transition().delay(1500).duration(1200).ease(d3.easeCubicInOut).attr('stroke-dashoffset', 0);
}

/* ---------- steps ---------- */
const sig = r => r.q < 0.05;
function incomeLine(r) {
  return sig(r) ? `the ${r.dimension} score ${r.rho > 0 ? 'rises' : 'falls'} with income (Spearman ρ ${sgn(r.rho)}, q ${qf(r.q)})`
    : `there is no reliable link with income (ρ ${sgn(r.rho)}, q ${qf(r.q)})`;
}
const h1r = () => H1.rows[dim], h2r = () => H2.dims[dim];
const ramp = () => `0<span class="ramp"></span>100 · ${DIMS[dim]}`;
const ALL = [
  { sec: 'Intro', title: 'Whose<br>city?', kicker: 'Walking data in Manhattan · Yizhang Mu (ym3178) · PLA6619 Fall 2026',
    num: () => N.toLocaleString(),
    txt: () => `<p>Manhattan street segments. Each one is scored 0–100 on twelve walking qualities built from ${H1.n_sources_loaded} public datasets.</p><p>Every dot on this page is one street. The same dots carry the whole story.</p>`,
    lay: b => L.grey(b) },
  { sec: 'Intro', title: 'The<br>streets', kicker: 'Main hypothesis', chips: true,
    txt: () => `<p><b>Public data can describe walking quality street by street, but part of what it shows is how the data was recorded.</b></p><p>Pick a quality: each draws a different Manhattan. Three tests follow: space (H1), income (H2) and the record itself (H3).</p>`,
    legend: ramp, lay: b => L.map(b) },
  { sec: 'H1 · Space', title: 'Space', kicker: 'H1 · A district pattern or a block pattern?', chips: true, dim: 10,
    num: () => pct(h1r().eta2_cd),
    txt: () => `<p>Sort every street into its community district, the ${H1.n_cd} units the city plans with. Districts explain only ${pct(h1r().eta2_cd)} of the variation in ${DIMS[dim]} scores (η²). White lines are district medians.</p>`,
    legend: ramp, lay: b => L.districts(b), ov: (b, l) => OV.districts(b, l) },
  { sec: 'H1 · Space', title: 'Space', kicker: 'H1 · Same streets, smaller units', chips: true,
    num: () => pct(h1r().eta2_tract),
    txt: () => `<p>Back on the map, colour each street by its census tract's average instead. The ${H1.n_tract} tracts explain ${pct(h1r().eta2_tract)} of the variation. Walking quality changes block to block, not district to district.</p>`,
    legend: ramp, lay: b => L.tracts(b, 'tract') },
  { sec: 'H1 · Space', title: 'Space', kicker: 'H1 · Is it only because tracts are small?', chips: true,
    num: () => pct(h1r().eta2_tract_null),
    txt: () => `<p>Shuffle the streets into random groups of the same sizes and η² falls to ${pct(h1r().eta2_tract_null)}. The colour goes flat. The tract pattern is real, not an artefact of small groups.</p>`,
    legend: ramp, lay: b => L.tracts(b, 'null') },
  { sec: 'H1 · Space', title: 'Space', kicker: 'H1 · All twelve qualities', num: () => '12 / 12',
    txt: () => { const r = H1.rows; return `<p>Every quality behaves the same way. Tracts explain ${pct(d3.min(r, d => d.eta2_tract))}–${pct(d3.max(r, d => d.eta2_tract))} of the variation, districts ${pct(d3.min(r, d => d.eta2_cd))}–${pct(d3.max(r, d => d.eta2_cd))}, random groups ${pct(d3.max(r, d => d.eta2_tract_null))} at most.</p><p><b>H1 supported:</b> walking quality is a local pattern, and district averages hide most of it.</p>`; },
    legend: () => '<span><i></i>Tracts</span><span><i class="tk"></i>Districts</span><span><i class="tn"></i>Random groups</span>',
    lay: b => L.bars(b, [...H1.rows].sort((p, q) => q.eta2_tract - p.eta2_tract).map(r => {
      const k = DIMS.indexOf(r.dimension);
      return { key: r.dimension, label: r.dimension, v: r.eta2_tract, vt: pct(r.eta2_tract), hi: k === dim, col: k === dim ? PK : rgb('#b8326a'),
        ticks: [{ v: r.eta2_cd, cls: 'tick-cd' }, { v: r.eta2_tract_null, cls: 'tick-null' }] }; }), [0, 1]),
    ov: (b, l) => OV.bars(b, l, { axis: 'Variance explained (η²)' }) },
  { sec: 'H2 · Income', title: 'Income', kicker: 'H2 · Do richer tracts score higher?', chips: true, dim: 0,
    num: () => 'ρ ' + sgn(h2r().rho),
    txt: () => `<p>Each street moves to its tract: across, median household income (ACS 2020–24); up, the tract's average ${DIMS[dim]} score. Across ${H2.tracts} tracts, ${incomeLine(h2r())}.</p>`,
    legend: ramp, lay: b => L.scatter(b), ov: (b, l) => OV.scatter(b, l) },
  { sec: 'H2 · Income', title: 'Income', kicker: 'H2 · Not every quality follows money', chips: true, dim: 1,
    num: () => 'ρ ' + sgn(h2r().rho),
    txt: () => `<p>Same tracts, now ${DIMS[dim]}: ${incomeLine(h2r())}. The cloud of streets flattens. Try the other qualities.</p>`,
    legend: ramp, lay: b => L.scatter(b), ov: (b, l) => OV.scatter(b, l) },
  { sec: 'H2 · Income', title: 'Income', kicker: 'H2 · All twelve qualities',
    num: () => `${H2.dims.filter(sig).length} of 12`,
    txt: () => { const up = H2.dims.filter(r => sig(r) && r.rho > 0).length, dn = H2.dims.filter(r => sig(r) && r.rho < 0).length;
      return `<p>${up} of twelve qualities rise with income after Benjamini–Hochberg correction; ${dn ? dn + ' fall' : 'none fall'}. The rest show no reliable link.</p>`; },
    legend: () => '<span><i></i>Significant (q &lt; 0.05)</span><span><i class="g"></i>Not significant</span>',
    lay: b => L.bars(b, [...H2.dims].sort((p, q) => q.rho - p.rho).map(r => ({ key: r.dimension, label: r.dimension, v: r.rho, vt: sgn(r.rho),
      hi: DIMS.indexOf(r.dimension) === dim, col: sig(r) ? PK : rgb('#5c5c5c') })), [-0.2, 0.5]),
    ov: (b, l) => OV.bars(b, l, { axis: 'Spearman ρ with tract income' }) },
  { sec: 'H2 · Income', title: 'Income', kicker: 'H2 · What is mapped vs what is built', num: () => { const I = Object.fromEntries(H2.indicators.map(r => [r.indicator, r.rho_income])); return `${sgn(d3.max(H2.mapped, k => I[k]))} vs ${sgn(d3.max(H2.built, k => Math.abs(I[k])))}`; },
    txt: () => { const I = Object.fromEntries(H2.indicators.map(r => [r.indicator, r.rho_income])), m = H2.mapped.map(k => I[k]), bl = H2.built.map(k => I[k]);
      return `<p>What drives the gap? Features that get mapped and listed (landmark lots, food places, the vibrancy index, cultural venues) track income, ρ ${sgn(d3.min(m))} to ${sgn(d3.max(m))}. The built street features I tested barely differ, |ρ| ≤ ${d3.max(bl, Math.abs).toFixed(2)}.</p><p>The scores are partly built from those same listings, so richer tracts may score higher partly because more of them is on record. <b>H2 partly supported.</b></p>`; },
    legend: () => '<span><i></i>Mapped &amp; listed</span><span><i class="w"></i>Built street</span>',
    lay: b => { const I = Object.fromEntries(H2.indicators.map(r => [r.indicator, r.rho_income]));
      const NM = { lpc_k: 'Landmark lots', food_k: 'Food places', vibr_idx: 'Vibrancy index', cult_k: 'Cultural venues',
        width_ft: 'Street width', sidewalk_pct: 'Sidewalk share', seat_access_m: 'Distance to seating', inter_n: 'Junctions', tree_km: 'Street trees' };
      const row = (k, col) => ({ key: k, label: NM[k], v: I[k], vt: sgn(I[k]), col });
      return L.bars(b, [{ key: 'hm', label: 'Mapped & listed', head: true }, ...H2.mapped.map(k => row(k, PK)),
        { key: 'hb', label: 'Built street', head: true }, ...H2.built.map(k => row(k, WHITE))], [-0.1, 0.5]); },
    ov: (b, l) => OV.bars(b, l, { axis: 'Spearman ρ with tract income' }) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Records, or who makes them?', num: () => 'ρ ' + sgn(H3.controls.noise_k.raw),
    txt: () => { const c = H3.controls; return `<p>Three indicators come from reports. Noise complaints per km fall in richer tracts (ρ ${sgn(c.noise_k.raw)}). Crime reports fall a little (${sgn(c.crime_k.raw)}); crashes barely move (${sgn(c.crash_k.raw)}).</p>`; },
    legend: () => '<span><i></i>Raw rank correlation with income</span>',
    lay: b => L.bars(b, ctlRows('raw'), [-0.75, 0.2]), ov: (b, l) => OV.bars(b, l, { axis: 'Income effect' }) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Comparable streets', num: () => 'β ' + sgn(H3.controls.noise_k.controlled),
    txt: () => { const c = H3.controls; return `<p>Now hold activity, food places, street width, highway distance, subway access and density equal. All three gaps widen: β ${sgn(c.noise_k.controlled)}, ${sgn(c.crime_k.controlled)}, ${sgn(c.crash_k.controlled)}.</p><p>Comparable streets produce fewer reports where incomes are higher. That is lower reporting, calmer streets, or both; this test cannot separate them.</p>`; },
    legend: () => '<span><i></i>Income coefficient with controls (rank OLS)</span>',
    lay: b => L.bars(b, ctlRows('controlled'), [-0.75, 0.2]), ov: (b, l) => OV.bars(b, l, { axis: 'Income effect' }) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Ground truth', num: () => String(H3.ped_truth.n),
    txt: () => `<p>Locations where NYC DOT counts pedestrians by hand, the only foot-traffic ground truth in the data. Does the Urban Vibrancy score, built from mapped places, know where people walk?</p>`,
    legend: () => '<span><i></i>DOT count location</span>', lay: b => L.pedmap(b) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Vibrancy vs people counted', num: () => 'ρ ' + sgn(H3.ped_truth.vibr_idx),
    txt: () => `<p>At these ${H3.ped_truth.n} sites, counted people per hour do not rise with the vibrancy index. It shows where places are listed, not where people walk. Hover a dot for the street.</p>`,
    lay: b => L.ped(b, 'vibr'), ov: (b, l) => OV.ped(b, l) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Subway entrances vs people counted', num: () => 'ρ ' + sgn(H3.ped_truth.sub_n),
    txt: () => `<p>Against nearby subway entrances, the same counts line up (p = ${H3.ped_truth.sub_n_p.toFixed(3)}). Infrastructure predicts footfall better than listings do.</p>`,
    lay: b => L.ped(b, 'sub'), ov: (b, l) => OV.ped(b, l) },
  { sec: 'H3 · Record', title: 'The<br>record', kicker: 'H3 · Gaps in the record', num: () => pct(H3.park.zero / H3.park.n),
    txt: () => `<p>Inside parks, ${H3.park.zero} of ${H3.park.n} street segments have no trees on record: the street-tree census stops at the park edge. Their Nature score (median ${H3.park.median_nature.toFixed(1)}) leans on other layers. A gap in the record, not on the ground.</p><p><b>H3 supported, with a caveat.</b></p>`,
    legend: () => '<span><i></i>Park street, no trees recorded</span><span><i class="w"></i>Park street with trees</span>', lay: b => L.park(b) },
  { sec: 'Conclusion', title: 'Whose<br>city?', kicker: 'Conclusion', chips: true,
    txt: () => `<p>Public data does describe Manhattan's walking environment block by block (H1). But it describes the city that gets recorded: richer tracts score higher through what is mapped more than what is built (H2), and some records measure who reports as much as what happens (H3).</p>
<p>Limits: the scores are partly built from the listings they are tested against; only ${H3.ped_truth.n} sites have counted footfall; tract averages are not anyone's experience; there is no sound or canopy data.</p>
<p><a href="analysis/ym3178_methodology.ipynb">Methodology notebook</a> · <a href="ym3178_submission/ym3178_methodology_report.pdf">Methodology report (PDF)</a></p>
<p class="src">Data: NYC DCP LION; NYC Parks trees and properties; LPC landmark lots; NYC 311 noise; NYPD complaints and collisions; NYC DOT sidewalks, seating, curb ramps and pedestrian counts; waterfront access; MTA subway entrances; OpenStreetMap; ACS 2020–24 B19013 and B01003 via Census Reporter. Street scores from the STROLLANE pipeline.</p>`,
    legend: ramp, lay: b => L.map(b) }
];

/* ---------- presentation mode (ym3178_presentation.html): can city data measure the walking experience? 6 slides, ~3 minutes ---------- */
const DECK = document.body.dataset.mode === 'deck';
const K = v => v.toLocaleString('en-US');
const TRANSIT = 11, VIBRANCY = 5;   // indices into DIMS (h1.json): Transit Connectivity, Urban Vibrancy
const pp = r => r.p_perm === 0 ? 'p < 0.0001' : 'p = ' + r.p_perm.toFixed(2);
const ci = r => `95% CI ${sgn(r.ci95[0])} to ${sgn(r.ci95[1])}`;
const say = h => h.replace(/<p class="src">[\s\S]*?<\/p>/g, '').replace(/<span>(\d)<\/span>/g, '$1. ').replace(/<br>/g, ' ').replace(/<\/p>\s*<p[^>]*>/g, '\n\n').replace(/<[^>]+>/g, '');   // speaker notes = the slide text, minus the small print
const SLIDES = [
  { i: 1, dim: TRANSIT, sec: 'Context', title: 'Strollane', kicker: 'Proof of concept · Manhattan · Yizhang Mu (ym3178) · PLA6619',
    num: () => K(P.segments),
    txt: () => `<p>STROLLANE is my capstone: an app that recommends walking routes. It scores the walking experience of every Manhattan street, ${K(P.segments)} segments, on twelve qualities from New York City open data.</p><p>This map is one of them, <b>Transit Connectivity</b>.</p><p class="key">But can city data really measure the walking experience? I check two of the twelve scores against real data.</p>` },
  { i: 1, dim: VIBRANCY, sec: 'Question', title: 'Question', kicker: 'Research question and hypotheses', num: null,
    txt: () => `<p><b>My question:</b> can city data measure the walking experience? Two parts:</p><p class="q"><span>1</span>To what extent does <b>subway entrance</b> data reflect <b>transit convenience</b>?</p><p class="q"><span>2</span>To what extent do <b>mapped shops and venues</b> reflect <b>street vibrancy</b>?</p><p class="key"><b>My hypotheses: both can.</b><br><b>H1:</b> streets with a high Transit score sit by busier stations.<br><b>H2:</b> streets with a high Vibrancy score, this map, have more people walking.</p>` },
  { i: 12, sec: 'Data', title: 'Data', kicker: 'Extraction and cleaning · two observed truths', num: () => `${H4.stations} · ${H4.sites}`,
    txt: () => `<p><b>For transit:</b> MTA subway ridership, people entering each of ${H4.stations} Manhattan stations in one week of October 2025, linked to the streets within 400 metres. A station's score is the average Transit score of those streets.</p><p><b>For vibrancy:</b> Department of Transportation hand counts at ${P.ped_sites} sites, in people per hour, the median of four rounds.</p><p class="key">Neither dataset is used in any score, so the test is fair.</p><p class="src">MTA Subway Hourly Ridership, 6–12 Oct 2025: ${K(d3.sum(H4.sta, s => s[2]))} entries · entry-allowed entrances only · DOT counts snapped within ${P.ped_snap_m} m, median of 4 rounds (Oct 2024 – May 2026)</p>`,
    legend: () => '<span><i></i>Subway station (size = entries)</span><span><i class="w"></i>DOT count site</span>',
    lay: b => L.truth(b), ov: OV.none },
  { i: 14, sec: 'H1 · Transit', title: 'H1', kicker: 'H1 · Transit score vs real subway use', num: () => 'ρ ' + sgn(H4.H1.rho),
    txt: () => `<p>Each dot is a station. Across: the Transit score of its streets. Up: riders in one week.</p><p>The dots rise together: correlation ${sgn(H4.H1.rho)}, and none of 10,000 random shuffles came this high. A second week gives ${sgn(H4.H1_may.rho)}, and station rankings barely change between weeks, ${H4.week_rho.toFixed(2)}, so one week is enough.</p><p class="key"><b>H1 is supported:</b> subway entrance data partly reflects transit convenience.</p><p class="src">Spearman ρ ${sgn(H4.H1.rho)}, ${ci(H4.H1)}, ${pp(H4.H1)}, n = ${H4.H1.n} stations · hover a dot for the station</p>`,
    legend: null, lay: b => L.sta(b), ov: (b, l) => OV.sta(b, l) },
  { i: 13, sec: 'H2 · Vibrancy', title: 'H2', kicker: 'H2 · Vibrancy score vs people counted', num: () => 'ρ ' + sgn(H4.H2.rho),
    txt: () => `<p>Each dot is a count site. Across: the Vibrancy score. Up: people per hour.</p><p>No pattern: the correlation is ${sgn(H4.H2.rho)}. Streets with similar scores carry very different crowds. Where shops are listed does not show where people walk.</p><p class="key no"><b>H2 is not supported:</b> mapped shops and venues do not reflect street vibrancy.</p><p class="src">Spearman ρ ${sgn(H4.H2.rho)}, ${ci(H4.H2)}, ${pp(H4.H2)}, n = ${H4.H2.n} sites · hover a dot for the street</p>`,
    legend: null, lay: b => L.vscore(b), ov: (b, l) => OV.ped(b, l) },
  { i: 0, sec: 'Answer', title: 'Partly', kicker: 'Conclusion · limitations · next steps', num: null, legend: null,
    lay: b => L.both(b), ov: (b, l) => OV.both(b, l),
    txt: () => `<p class="key">So, can city data measure the walking experience? <b>Partly.</b> Transit: yes. Vibrancy: no. STROLLANE can trust its Transit score and should flag Vibrancy as unverified.</p><p><b>Limits:</b> behaviour, not feelings; one week; ${P.ped_sites} busy-street sites; ten qualities untested.</p><p><b>Next:</b> rebuild Vibrancy from activity data, test other qualities with tree canopy, noise and user ratings, then Brooklyn and Queens. Thank you.</p><p class="src">Yizhang Mu (ym3178) · PLA6619 · elianmu.github.io/urban_data_final</p>` }
].map(d => ({ ...d, notes: () => say(d.txt()) }));
let STEPS = SLIDES.map(d => ({ ...ALL[d.i], ...d, chips: false, legend: d.legend || ALL[d.i].legend,
  num: d.num !== undefined ? d.num : ALL[d.i].num, dim: d.dim !== undefined ? d.dim : ALL[d.i].dim }));  // both pages tell the proof-of-concept story
function ctlRows(kind) {
  const NM = { noise_k: 'Noise complaints', crime_k: 'Crime reports', crash_k: 'Crashes' };
  return Object.entries(H3.controls).map(([k, c]) => ({ key: k, label: NM[k], v: c[kind], vt: sgn(c[kind]), col: PK }));
}

/* ---------- navigation ---------- */
function buildChrome() {
  if (LIGHT) { const r = document.createElement('div'); r.id = 'run'; r.innerHTML = '<span>STROLLANE · Can city data measure the walking experience?</span><i></i>'; $('stage').appendChild(r); }
  const ch = $('chips');
  ch.innerHTML = DIMS.map((d, k) => `<button data-k="${k}">${d}</button>`).join('');
  ch.onclick = e => { const k = e.target.dataset && e.target.dataset.k; if (k === undefined) return; dim = +k; render(true); };
  let prev = null;
  $('ticks').innerHTML = STEPS.map((s, i) => { const g = prev !== null && prev !== s.sec ? ' class="gap"' : ''; prev = s.sec;
    return `<b${g} data-i="${i}" title="${s.sec}"></b>`; }).join('');
  $('ticks').onclick = e => { const i = e.target.dataset.i; if (i !== undefined) go(+i); };
  $('prev').onclick = () => go(step - 1); $('next').onclick = () => go(step + 1);
  addEventListener('keydown', e => {
    if (['ArrowRight', 'ArrowDown', 'PageDown', ' '].includes(e.key)) { e.preventDefault(); go(step + 1); }
    if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) { e.preventDefault(); go(step - 1); }
  });
  if (DECK) {
    const notes = () => { document.body.classList.toggle('notes-on'); dispatchEvent(new Event('resize')); };
    let t0 = null, run = false, acc0 = 0, iv;
    const show = () => { const sec = Math.floor((acc0 + (run ? Date.now() - t0 : 0)) / 1000); $('timer').textContent = String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
    const toggle = () => { if (run) { acc0 += Date.now() - t0; run = false; clearInterval(iv); } else { t0 = Date.now(); run = true; iv = setInterval(show, 250); } $('timer').classList.toggle('run', run); show(); };
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'n') notes();
      if (k === 't') toggle();
      if (k === 'r') { acc0 = 0; t0 = Date.now(); show(); }
      if (k === 'f') document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
      if (k === 'home') go(0); if (k === 'end') go(STEPS.length - 1);
    });
    $('timer').onclick = toggle; $('notesBtn').onclick = notes;
    $('stage').addEventListener('click', e => { if (!e.target.closest('a,button')) go(step + 1); });
    show();
  }
  let acc = 0, lock = 0;
  addEventListener('wheel', e => { if (e.target.closest('#cap,.chips')) return; e.preventDefault(); const now = Date.now();
    if (now < lock) return; acc += e.deltaY; if (Math.abs(acc) > 40) { go(step + Math.sign(acc)); acc = 0; lock = now + 900; } }, { passive: false });
  let t0 = null;
  $('stage').addEventListener('touchstart', e => { t0 = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
  $('stage').addEventListener('touchend', e => { if (!t0) return; const dx = e.changedTouches[0].clientX - t0[0], dy = e.changedTouches[0].clientY - t0[1]; t0 = null;
    const d = Math.abs(dx) > Math.abs(dy) ? -dx : -dy; if (Math.abs(d) > 40 && !e.target.closest('.chips')) go(step + Math.sign(d)); });
}
function go(i) {
  i = Math.max(0, Math.min(STEPS.length - 1, i));
  if (i === step) return;
  step = i; history.replaceState(null, '', '#' + (i + 1)); $('hint').classList.add('gone');
  if (STEPS[i].dim !== undefined) dim = STEPS[i].dim;
  if (!LIGHT || STATIC) return render(false);
  // the old text slides up behind its mask, then the new slide builds
  document.body.classList.add('out'); clearTimeout(go.t);
  go.t = setTimeout(() => { document.body.classList.remove('out'); render(false); }, 260);
}
// Short windows: shrink the type step by step until the caption sits below the title.
// Layout boxes (offsetTop/offsetHeight) ignore the entrance transforms, so the check is exact.
function fit(num) {
  const st = document.body.style, head = $('head'), cap = $('cap'), n = $('num'), was = n.textContent;
  n.textContent = num;   // measure with the final number; the count-up may still show the last slide's
  let k = 1;
  const set = () => { st.setProperty('--k', k); st.setProperty('--k2', Math.max(k, .8)); };
  set();
  while (k > .5 && cap.offsetTop < head.offsetTop + head.offsetHeight + 20) { k = +(k - .04).toFixed(2); set(); }
  n.textContent = was;
}
function render(soft) {
  if (STATIC) size();   // headless capture: the window may be resized after the first frame
  const s = STEPS[step];
  $('title').innerHTML = LIGHT ? `<span>${s.title}</span>` : s.title; $('kicker').textContent = s.kicker;
  countUp($('num'), s.num ? s.num() : ''); $('txt').innerHTML = s.txt(); $('legend').innerHTML = s.legend ? s.legend() : '';
  if (DECK) $('notes').textContent = s.notes ? s.notes() : '';
  const ch = $('chips'); ch.hidden = !s.chips;
  ch.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.k === dim));
  const on = ch.querySelector('.on'); if (on && s.chips) on.scrollIntoView({ block: 'nearest', inline: 'center' });
  $('count').textContent = String(step + 1).padStart(2, '0') + ' / ' + STEPS.length; $('sec').textContent = s.sec;
  $('ticks').querySelectorAll('b').forEach((b, j) => { b.classList.toggle('on', j === step); b.classList.toggle('done', j < step); });
  $('prev').disabled = step === 0; $('next').disabled = step === STEPS.length - 1;
  if (LIGHT) fit(s.num ? s.num() : '');
  const b = box(), l = s.lay(b) || {};
  (s.ov || OV.none)(b, l);
  if (LIGHT && !soft && !STATIC) {   // replay the entrance: kicker wipe, title rises, paragraphs follow, charts wipe in
    for (const el of [$('kicker'), $('legend'), $('num')]) { el.classList.remove('in'); void el.offsetWidth; el.classList.add('in'); }
    if (s.ov && s.ov !== OV.none) $('ov').animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }],
      { duration: 1300, delay: 250, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'backwards' });
  }
  if (LIGHT) $('run').style.setProperty('--p', (step + 1) / STEPS.length);
  const mode = soft ? 'soft' : last < 0 ? 'intro' : (Math.min(last, step) === 0 && Math.max(last, step) === 1) ? 'burst' : 'move';
  last = step;
  start(mode);
  tipOff();
}

/* ---------- big number counts up from zero ---------- */
function countUp(el, target) {
  d3.select(el).interrupt();
  if (STATIC) { el.textContent = target; return; }
  const parts = target.split(/([+−-]?\d[\d,]*(?:\.\d+)?)/);
  if (parts.length < 2) { el.textContent = target; return; }
  const fmt = parts.map(t => { const m = /^([+−-]?)(\d[\d,]*)(?:\.(\d+))?$/.exec(t);
    return m ? { sign: m[1] === '-' || m[1] === '−' ? -1 : 1, plus: m[1] === '+', v: +m[2].replace(/,/g, '') + (m[3] ? +('0.' + m[3]) : 0), d: m[3] ? m[3].length : 0, comma: m[2].includes(',') } : null; });
  d3.select(el).transition().delay(250).duration(1300).ease(d3.easeCubicOut).tween('n', () => t => {
    el.textContent = parts.map((p, j) => { const f = fmt[j]; if (!f) return p;
      const v = f.v * t, txt = f.comma ? Math.round(v).toLocaleString('en-US') : v.toFixed(f.d);
      return (f.sign < 0 ? '−' : f.plus ? '+' : '') + txt; }).join('');
  }).on('end', () => { el.textContent = target; });
}

/* ---------- animation ---------- */
function start(mode) {
  if (STATIC) { cx.set(tx); cy.set(ty); cc.set(tc); cs.set(ts); draw(); return; }
  const soft = mode === 'soft';
  if (!vx) { vx = new Float32Array(N); vy = new Float32Array(N); }
  if (mode === 'intro') {   // scattered dust gathers into Manhattan
    for (let i = 0; i < N; i++) { cx[i] = u1[i] * W; cy[i] = u2[i] * Hh; cs[i] = ts[i];
      for (let c = 0; c < 3; c++) cc[i * 4 + c] = tc[i * 4 + c]; cc[i * 4 + 3] = 0; }
  }
  sx.set(cx); sy.set(cy); sc.set(cc); ss.set(cs);
  let via = false, dur = soft ? 700 : 1100;
  if (mode === 'intro') {
    for (let i = 0; i < N; i++) dl[i] = u3[i] * 1100;
    dur = 1700;
  } else if (mode === 'burst') {   // the map bursts apart, then re-forms street by street in order of the new score
    via = true; dur = 1700;
    const mx = d3.mean(tx), my = d3.mean(ty);
    for (let i = 0; i < N; i++) {
      const k = 1.7 + u1[i] * 1.1;
      vx[i] = mx + (tx[i] - mx) * k + (u2[i] - .5) * 160; vy[i] = my + (ty[i] - my) * k + (u3[i] - .5) * 160;
      const v = score(dim, i); dl[i] = (v < 0 ? 0 : v / 100) * 900 + u3[i] * 250;
    }
  } else {
    // stagger: a sweep from left to right of the target, plus a little noise
    const ext = d3.extent(tx);
    for (let i = 0; i < N; i++) dl[i] = soft ? u3[i] * 120 : ((tx[i] - ext[0]) / (ext[1] - ext[0] || 1)) * 420 + u3[i] * 260;
  }
  anim = { t0: performance.now(), dur, via };
  if (LIGHT && !soft) {   // camera: a slow dolly-in on the map, a short settle when charts form
    const z = mode === 'intro' ? 1.18 : mode === 'burst' ? 1.06 : 1.025;
    cv.animate([{ transform: `scale(${z})` }, { transform: 'scale(1)' }], { duration: dur + 900, easing: 'cubic-bezier(.16,.84,.24,1)' });
  }
  requestAnimationFrame(frame);
}
const ease = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function frame(now) {
  if (!anim) return;
  const el = now - anim.t0; let live = false;
  for (let i = 0; i < N; i++) {
    let t = (el - dl[i]) / anim.dur; if (t < 1) live = true; t = t <= 0 ? 0 : t >= 1 ? 1 : ease(t);
    if (anim.via) { const a = (1 - t) * (1 - t), m = 2 * (1 - t) * t, z = t * t;   // quadratic curve through the burst point
      cx[i] = a * sx[i] + m * vx[i] + z * tx[i]; cy[i] = a * sy[i] + m * vy[i] + z * ty[i]; }
    else { cx[i] = sx[i] + (tx[i] - sx[i]) * t; cy[i] = sy[i] + (ty[i] - sy[i]) * t; }
    cs[i] = ss[i] + (ts[i] - ss[i]) * t;
    for (let c = 0; c < 4; c++) { const j = i * 4 + c; cc[j] = sc[j] + (tc[j] - sc[j]) * t; }
  }
  draw();
  if (live) requestAnimationFrame(frame); else anim = null;
}
function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, Hh);
  for (let i = 0; i < N; i++) { const a = cc[i * 4 + 3]; if (a < .01) continue;
    ctx.fillStyle = `rgba(${cc[i * 4] | 0},${cc[i * 4 + 1] | 0},${cc[i * 4 + 2] | 0},${a.toFixed(2)})`;
    const s = cs[i];
    if (s > 4) { ctx.beginPath(); ctx.arc(cx[i], cy[i], s / 2, 0, 6.2832); ctx.fill(); } else ctx.fillRect(cx[i] - s / 2, cy[i] - s / 2, s, s); }
}

/* ---------- hover ---------- */
const tip = $('tip');
function tipOff() { tip.hidden = true; }
function tipFor(i) {
  const s = STEPS[step], lay = s.lay.toString(), nm = S.name[S.nm[i]] || 'Unnamed segment';
  if (lay.includes('L.sta(') || lay.includes('L.truth(')) { const k = staOf.get(i);
    if (k !== undefined) { const t = H4.sta[k]; return `<small>Subway station · one week, Oct 2025</small>${t[3]}<br>${K(t[2])} entries · Transit score ${t[1].toFixed(1)}`; }
    return S.ped[i] != null ? `<small>DOT count location</small>${nm}<br>${S.ped[i].toLocaleString()} people per hour` : null; }
  if (lay.includes('L.vscore(')) return `<small>DOT count location</small>${nm}<br>${S.ped[i].toLocaleString()} people per hour · Vibrancy ${S.d[VIBRANCY][i]}`;
  if (lay.includes('L.ped(')) return `<small>DOT count location</small>${nm}<br>${S.ped[i].toLocaleString()} people per hour`;
  if (lay.includes('L.scatter')) { const t = S.tract[i], tr = S.tracts[t];
    return `<small>Census tract ${tr.g.slice(-6)}</small>Income $${tr.inc.toLocaleString()}<br>${DIMS[dim]} ${tmean[dim].m[t].toFixed(1)} (${tmean[dim].n[t]} streets)`; }
  if (lay.includes('L.bars')) return null;
  if (lay.includes('L.park')) return `<small>${S.park[i] ? 'Park street' : 'Street'}</small>${nm}`;
  if (lay.includes('L.pedmap')) return S.ped[i] != null ? `<small>DOT count location</small>${nm}<br>${S.ped[i].toLocaleString()} people per hour` : null;
  if (lay.includes("'null'")) return null;
  if (lay.includes("'tract'")) { const t = S.tract[i]; return t < 0 ? null : `<small>${nm}</small>Tract mean ${DIMS[dim]}: ${tmean[dim].m[t].toFixed(1)}`; }
  const v = S.d[dim][i]; return `<small>${nm}${S.cd[i] > 0 ? ' · MN ' + (S.cd[i] % 100) : ''}</small>${DIMS[dim]}: ${v < 0 ? 'n/a' : v}`;
}
function hover(e) {
  if (anim) return;
  const mx = e.clientX, my = e.clientY; let best = -1, bd = 100;
  for (let i = 0; i < N; i++) { if (cc[i * 4 + 3] < .3) continue; const dx = cx[i] - mx, dy = cy[i] - my, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  const h = best >= 0 ? tipFor(best) : null;
  if (!h) return tipOff();
  tip.innerHTML = h; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.min(mx + 14, W - r.width - 8) + 'px'; tip.style.top = Math.max(8, my - r.height - 10) + 'px';
}

/* ---------- boot ---------- */
function size() {
  DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; Hh = $('stage').clientHeight;
  cv.width = W * DPR; cv.height = Hh * DPR;
}
function init() {
  derive();
  const F = n => new Float32Array(n);
  cx = F(N); cy = F(N); sx = F(N); sy = F(N); tx = F(N); ty = F(N); cs = F(N); ss = F(N); ts = F(N); dl = F(N);
  cc = F(N * 4); sc = F(N * 4); tc = F(N * 4);
  size(); buildChrome();
  // dots start scattered and fall into the map
  for (let i = 0; i < N; i++) { cx[i] = u1[i] * W; cy[i] = u2[i] * Hh; cs[i] = 1.4; cc[i * 4] = cc[i * 4 + 1] = cc[i * 4 + 2] = 140; cc[i * 4 + 3] = 0; }
  const h = parseInt(location.hash.slice(1)); step = h >= 1 && h <= STEPS.length ? h - 1 : 0;
  if (STEPS[step].dim !== undefined) dim = STEPS[step].dim;
  render(false);
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { size(); render(true); }, 150); });
  $('stage').addEventListener('mousemove', hover); $('stage').addEventListener('mouseleave', tipOff);
}
})();
