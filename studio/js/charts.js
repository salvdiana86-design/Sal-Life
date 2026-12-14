// Grafici semplici: barre orizzontali in HTML e colonne mensili in SVG disegnate alla larghezza reale.
import { esc, AREAS, AREA_IDS, fmtEur0, fmtEurK, monthLabel } from './util.js';

// Barre orizzontali con etichetta diretta, valore e (facoltativo) obiettivo
export function hbars(rows, opt = {}) {
  const max = opt.max || Math.max(1, ...rows.map((r) => Math.max(r.value || 0, r.target || 0)));
  if (!rows.length) return `<div class="empty small">${esc(opt.empty || 'Nessun dato nel periodo')}</div>`;
  return `<div class="hbars">${rows
    .map((r) => {
      const w = Math.max(0, (r.value / max) * 100);
      const tip = r.tip || `${r.label}\n${r.valueLabel ?? r.value}`;
      return `<div class="hbar" ${r.open ? `data-open="${esc(r.open)}" style="cursor:pointer"` : ''}>
        <div class="lab">${r.area !== undefined ? `<i class="dot ${esc(r.area)}"></i>` : ''}<span>${esc(r.label)}</span></div>
        <div class="track" data-tip="${esc(tip)}"><i class="fill-${esc(r.area || 'nd')}" style="width:${w.toFixed(2)}%;${r.color ? 'background:' + r.color : ''}"></i>${
          r.target !== undefined && r.target !== null ? `<span class="tgt" style="left:calc(${((r.target / max) * 100).toFixed(2)}% - 1px)"></span>` : ''
        }</div>
        <div class="val">${esc(r.valueLabel ?? r.value)}</div></div>`;
    })
    .join('')}</div>`;
}

// Distribuzione per area: barra unica segmentata + righe con valore e obiettivo
export function areaSplit(values, fmt, targets) {
  const tot = Object.values(values).reduce((a, b) => a + b, 0);
  const ids = AREA_IDS;
  if (!tot) return `<div class="empty small">Nessun dato nel periodo</div>`;
  const rows = ids.map((a) => {
    const pct = (values[a] / tot) * 100;
    return {
      label: AREAS[a].short,
      area: a,
      value: pct,
      target: targets ? targets[a] : undefined,
      valueLabel: `${Math.round(pct)}% · ${fmt(values[a])}`,
      tip: `${AREAS[a].short}\n${fmt(values[a])} · ${Math.round(pct)}%${targets ? `\nObiettivo ${targets[a]}%` : ''}`,
    };
  });
  if (values['']) rows.push({ label: 'Non assegnato', area: 'nd', value: (values[''] / tot) * 100, valueLabel: `${Math.round((values[''] / tot) * 100)}% · ${fmt(values[''])}` });
  return `${hbars(rows, { max: 100 })}${targets ? '<div class="legend"><span><i style="width:2px;height:12px;background:var(--ink);border-radius:1px"></i>obiettivo</span></div>' : ''}`;
}

// ---------- Colonne mensili ----------
const observers = new Set();
export function resetCharts() {
  for (const o of observers) o.disconnect();
  observers.clear();
}
export function columns(el, cfg) {
  const draw = () => drawColumns(el, cfg);
  const ro = new ResizeObserver(draw);
  ro.observe(el);
  observers.add(ro);
}
function niceMax(v) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= v) return m * p;
  return 10 * p;
}
function drawColumns(el, { keys, labels, series, stacked, line, height = 220, fmt = fmtEur0, axisFmt = fmtEurK, max: fixedMax }) {
  const lab = (i, long) => (labels ? labels[i] : monthLabel(keys[i], long));
  const W = Math.max(280, el.clientWidth);
  const H = height;
  const pad = { l: 46, r: 8, t: 10, b: 26 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const n = keys.length;
  const totals = keys.map((_, i) => (stacked ? series.reduce((a, s) => a + (s.values[i] || 0), 0) : Math.max(...series.map((s) => s.values[i] || 0))));
  const lineVals = line ? line.values : [];
  const max = fixedMax || niceMax(Math.max(...totals, ...lineVals, 0));
  const min = line ? Math.min(0, ...lineVals) : 0;
  const span = max - (min < 0 ? niceMax(-min) * -1 : 0);
  const lo = min < 0 ? -niceMax(-min) : 0;
  const y = (v) => pad.t + ih - ((v - lo) / (max - lo || 1)) * ih;
  const band = iw / n;
  const gw = Math.min(band * 0.7, stacked ? 34 : 44);
  const bw = stacked ? gw : Math.max(3, (gw - 2 * (series.length - 1)) / series.length);
  let s = `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(cfg_label(series, line))}">`;
  s += '<g class="grid">';
  for (let i = 0; i <= 4; i++) {
    const v = lo + ((max - lo) * i) / 4;
    const yy = y(v);
    s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}"/><text x="${pad.l - 6}" y="${yy + 4}" text-anchor="end">${esc(axisFmt(v))}</text>`;
  }
  s += '</g>';
  const every = n > 8 && W < 560 ? 2 : 1;
  keys.forEach((k, i) => {
    const cx = pad.l + band * i + band / 2;
    let x0 = cx - gw / 2;
    let acc = 0;
    series.forEach((se, j) => {
      const v = se.values[i] || 0;
      if (v <= 0) {
        if (!stacked) x0 += bw + 2;
        return;
      }
      if (stacked) {
        const y1 = y(acc + v);
        const y0 = y(acc);
        const h = Math.max(0, y0 - y1 - (acc > 0 ? 2 : 0));
        s += `<rect x="${x0}" y="${y1}" width="${gw}" height="${h}" rx="3" fill="${se.color}"/>`;
        acc += v;
      } else {
        const yy = y(v);
        s += `<rect x="${x0}" y="${yy}" width="${bw}" height="${Math.max(0, y(0) - yy)}" rx="3" fill="${se.color}"/>`;
        x0 += bw + 2;
      }
    });
    if (i % every === 0) s += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${esc(lab(i))}</text>`;
  });
  if (line) {
    const pts = lineVals.map((v, i) => `${pad.l + band * i + band / 2},${y(v)}`);
    s += `<polyline points="${pts.join(' ')}" fill="none" stroke="${line.color}" stroke-width="2" stroke-dasharray="${line.dash || ''}" stroke-linejoin="round"/>`;
    lineVals.forEach((v, i) => (s += `<circle cx="${pad.l + band * i + band / 2}" cy="${y(v)}" r="3.5" fill="${line.color}" stroke="var(--panel)" stroke-width="2"/>`));
  }
  if (lo < 0) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--ink3)" stroke-width="1"/>`;
  // aree di passaggio per il suggerimento
  keys.forEach((k, i) => {
    const lines = [lab(i, true), ...series.map((se) => `${se.name}: ${fmt(se.values[i] || 0)}`)];
    if (line) lines.push(`${line.name}: ${fmt(lineVals[i] || 0)}`);
    s += `<rect x="${pad.l + band * i}" y="${pad.t}" width="${band}" height="${ih}" fill="transparent" data-tip="${esc(lines.join('\n'))}"/>`;
  });
  s += '</svg>';
  el.innerHTML = s;
  void span;
}
function cfg_label(series, line) {
  return 'Grafico mensile: ' + series.map((s) => s.name).join(', ') + (line ? ', ' + line.name : '');
}
export function legend(items) {
  return `<div class="legend">${items
    .map((i) => `<span><i style="background:${i.color};${i.line ? 'height:2px;width:14px;border-radius:1px' : ''}"></i>${esc(i.name)}</span>`)
    .join('')}</div>`;
}
export const C = {
  s1: 'var(--ink)',
  s2: '#C9C1B3',
  s3: 'var(--ink2)',
};
