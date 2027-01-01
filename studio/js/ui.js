// Componenti di interfaccia: icone, pannelli, finestre, conferme, campi dei moduli.
import { esc, AREAS, AREA_IDS, AREA_COLORS as U_AREA_COLORS, norm, debounce, parseAmount, parseDuration } from './util.js';
import * as store from './store.js';

const P = {
  dashboard: '<rect x="3" y="3" width="7" height="8" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="3" y="15" width="7" height="6" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  check: '<path d="M9 11l3 3L21 5"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7"/><path d="M18 14a6 6 0 0 1 3.5 6"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  wallet: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 9h-5a3 3 0 0 0 0 6h5z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flag: '<path d="M4 21V4"/><path d="M4 4h12l-2 4 2 4H4"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  settings: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  play: '<path d="M8 5.5v13l11-6.5z"/>',
  stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  collapse: '<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6"/>',
  inbox: '<path d="M3 13h5l2 3h4l2-3h5"/><path d="M5.5 5h13l2.5 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6z"/>',
  building: '<path d="M4 21V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v16"/><path d="M15 9h4a1 1 0 0 1 1 1v11"/><path d="M8 8h3M8 12h3M8 16h3M2 21h20"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>',
  download: '<path d="M12 4v11m0 0-4-4m4 4 4-4M4 20h16"/>',
  upload: '<path d="M12 20V9m0 0-4 4m4-4 4 4M4 4h16"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10"/>',
  kanban: '<rect x="3" y="4" width="5" height="15" rx="1.5"/><rect x="10" y="4" width="5" height="9" rx="1.5"/><rect x="17" y="4" width="4" height="12" rx="1.5"/>',
  gantt: '<path d="M4 6h9M8 12h10M6 18h8"/>',
  pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  cloud: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1 0 8z"/>',
  ok: '<path d="M5 12l5 5L20 7"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>',
  slides: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8M8 9h5M8 12h8"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
};
// ---------- Forme dei fronti (aiutano chi distingue male i colori) ----------
export function shape(a, size = 10) {
  const st = `width:${size}px;height:${size}px;color:var(--${a || 'ink3'})`;
  if (a === 'needle') return `<svg class="fshape" style="${st}" viewBox="0 0 10 10" aria-hidden="true"><circle cx="5" cy="5" r="5" fill="currentColor"/></svg>`;
  if (a === 'domotek') return `<svg class="fshape" style="${st};width:${size + 1}px" viewBox="0 0 10 10" aria-hidden="true"><path d="M0 4L4 2V10H0Z M5 0L10 2V10H5Z" fill="currentColor"/></svg>`;
  if (a === 'dianica') return `<svg class="fshape" style="${st}" viewBox="0 0 10 10" aria-hidden="true"><rect width="10" height="10" rx="1.5" fill="currentColor"/></svg>`;
  return `<svg class="fshape" style="${st}" viewBox="0 0 10 10" aria-hidden="true"><path d="M5 0L10 5L5 10L0 5Z" fill="currentColor"/></svg>`;
}
export const fpill = (a) => (a && AREAS[a] ? `<span class="fp ${a}" style="background:var(--${a});color:var(--${a}-on,#141414)">${esc(AREAS[a].short)}</span>` : '<span class="fp">—</span>');

export const icon = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[n] || ''}</svg>`;

// ---------- Avvisi ----------
let toastEl = null;
let toastT = null;
export function toast(msg, opt = {}) {
  toastEl?.remove();
  clearTimeout(toastT);
  toastEl = document.createElement('div');
  toastEl.className = 'toast';
  toastEl.setAttribute('role', 'status');
  const span = document.createElement('span');
  span.textContent = msg;
  toastEl.append(span);
  if (opt.action) {
    const b = document.createElement('button');
    b.textContent = opt.action;
    b.onclick = () => {
      opt.onAction?.();
      toastEl?.remove();
    };
    toastEl.append(b);
  }
  document.body.append(toastEl);
  toastT = setTimeout(() => toastEl?.remove(), opt.ms || 3500);
}

// ---------- Finestre ----------
const MODALS = [];
export function modal({ title, body, ok = 'Salva', cancel = 'Annulla', danger, onOk, onOpen, noFooter }) {
  const scrim = document.createElement('div');
  scrim.className = 'scrim top';
  const m = document.createElement('form');
  m.className = 'modal';
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.innerHTML = `<div class="mh">${esc(title)}</div><div class="mb">${body}</div>${
    noFooter ? '' : `<div class="mf">${cancel === '' ? '' : `<button type="button" class="btn ghost" data-x>${esc(cancel)}</button>`}<button class="btn ${danger ? 'danger' : 'primary'}" type="submit">${esc(ok)}</button></div>`
  }`;
  const prevFocus = document.activeElement;
  MODALS.push(m);
  // finestre una sopra l'altra: ognuna con il suo fondo scuro sopra la precedente
  if (MODALS.length > 1) {
    scrim.style.zIndex = String(60 + MODALS.length * 2);
    m.style.zIndex = String(61 + MODALS.length * 2);
    m.style.marginTop = `${(MODALS.length - 1) * 14}px`;
  }
  const close = () => {
    const i = MODALS.indexOf(m);
    if (i >= 0) MODALS.splice(i, 1);
    scrim.remove();
    m.remove();
    document.removeEventListener('keydown', onKey, true);
    prevFocus?.focus?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' && MODALS[MODALS.length - 1] === m) {
      e.stopPropagation();
      close();
    }
  };
  document.addEventListener('keydown', onKey, true);
  scrim.onclick = close;
  m.querySelectorAll('[data-x]').forEach((b) => (b.onclick = close));
  let busy = false;
  m.onsubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    const btn = m.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      const r = onOk ? await onOk(m) : true;
      if (r !== false) close();
    } catch (err) {
      toast(err.message || String(err));
    } finally {
      busy = false;
      if (btn) btn.disabled = false;
    }
  };
  document.body.append(scrim, m);
  onOpen?.(m, close);
  setTimeout(() => m.querySelector('[autofocus],input:not([type=hidden]),select,textarea')?.focus(), 30);
  return { el: m, close };
}

export function confirmDialog({ title, text, ok = 'Conferma', danger = true, typeWord }) {
  return new Promise((res) => {
    let done = false;
    const body = `<p style="margin:0 0 10px" class="muted">${esc(text)}</p>${
      typeWord ? `<label class="field"><span>Scrivi ${esc(typeWord)} per confermare</span><input class="ctl" name="w" autocomplete="off"></label>` : ''
    }`;
    const { el } = modal({
      title,
      body,
      ok,
      danger,
      onOk: (f) => {
        if (typeWord && f.w.value.trim().toUpperCase() !== typeWord) {
          toast(`Scrivi ${typeWord} per confermare`);
          return false;
        }
        done = true;
        res(true);
      },
    });
    const obs = new MutationObserver(() => {
      if (!el.isConnected) {
        obs.disconnect();
        if (!done) res(false);
      }
    });
    obs.observe(document.body, { childList: true });
  });
}

// ---------- Pannello laterale (schede) ----------
let drawer = null;
export function openDrawer(build) {
  closeDrawer();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const el = document.createElement('aside');
  el.className = 'drawer';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  document.body.append(scrim, el);
  const d = { el, scrim, cleanup: [], close: closeDrawer };
  drawer = d;
  scrim.onclick = closeDrawer;
  build(el, d);
  return d;
}
export function closeDrawer() {
  if (!drawer) return;
  const d = drawer;
  drawer = null;
  d.cleanup.forEach((f) => f());
  d.scrim.remove();
  d.el.remove();
}
export const drawerOpen = () => !!drawer;

// ---------- Menu a comparsa ----------
export function popMenu(anchor, items) {
  document.querySelector('.menu')?.remove();
  const m = document.createElement('div');
  m.className = 'menu';
  m.setAttribute('role', 'menu');
  items.forEach((it, i) => {
    if (it.sep) {
      const s = document.createElement('div');
      s.style.cssText = 'height:1px;background:var(--line);margin:4px 6px';
      m.append(s);
      return;
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'menuitem');
    b.innerHTML = `${it.icon ? icon(it.icon) : ''}<span></span>${it.kbd ? `<kbd>${esc(it.kbd)}</kbd>` : ''}`;
    b.querySelector('span').textContent = it.label;
    if (it.danger) b.style.color = 'var(--danger)';
    b.onclick = () => {
      close();
      it.onClick();
    };
    m.append(b);
    if (i === 0) setTimeout(() => b.focus(), 10);
  });
  document.body.append(m);
  const r = anchor.getBoundingClientRect();
  const w = m.offsetWidth;
  const h = m.offsetHeight;
  let left = Math.min(r.right - w, innerWidth - w - 8);
  left = Math.max(8, left);
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  m.style.left = left + 'px';
  m.style.top = top + 'px';
  const close = () => {
    m.remove();
    document.removeEventListener('pointerdown', out, true);
    document.removeEventListener('keydown', key, true);
  };
  const out = (e) => {
    if (!m.contains(e.target)) close();
  };
  const key = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const bs = [...m.querySelectorAll('button')];
      const i = bs.indexOf(document.activeElement);
      bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]?.focus();
      e.preventDefault();
    }
  };
  setTimeout(() => {
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('keydown', key, true);
  });
  return close;
}

// ---------- Suggerimenti al passaggio ----------
let tipEl = null;
export function initTips() {
  const show = (t, x, y) => {
    const txt = t.getAttribute('data-tip');
    if (!txt) return;
    tipEl = tipEl || document.createElement('div');
    tipEl.className = 'tip';
    tipEl.innerHTML = txt
      .split('\n')
      .map((l, i) => (i === 0 ? `<b>${esc(l)}</b>` : esc(l)))
      .join('<br>');
    document.body.append(tipEl);
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    tipEl.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px';
    tipEl.style.top = (y - h - 12 < 8 ? y + 18 : y - h - 12) + 'px';
  };
  const hide = () => tipEl?.remove();
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (!t) return hide();
    const r = t.getBoundingClientRect();
    show(t, e.clientX || r.left + r.width / 2, e.clientY || r.top);
  });
  document.addEventListener('pointermove', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t && tipEl?.isConnected) show(t, e.clientX, e.clientY);
  });
  document.addEventListener('focusin', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t) {
      const r = t.getBoundingClientRect();
      show(t, r.left + r.width / 2, r.top);
    }
  });
  document.addEventListener('focusout', hide);
  document.addEventListener('scroll', hide, true);
}

// ---------- Campi dei moduli ----------
// data-t indica il tipo con cui leggere il valore: num, eur, dur, bool
const attr = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== false).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(' ');
export function fText(name, label, val, o = {}) {
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><input class="ctl" ${attr({ name, value: val ?? '', type: o.type || 'text', placeholder: o.ph, list: o.list, autocomplete: 'off', required: o.req, autofocus: o.af, inputmode: o.im })}>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label>`;
}
export function fEur(name, label, val, o = {}) {
  const v = val === undefined || val === null || val === '' ? '' : String(val).replace('.', ',');
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><input class="ctl num" data-t="eur" ${attr({ name, value: v, inputmode: 'decimal', placeholder: o.ph || '0,00', required: o.req, autofocus: o.af })}>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label>`;
}
export function fNum(name, label, val, o = {}) {
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><input class="ctl num" data-t="num" ${attr({ name, value: val ?? '', inputmode: 'decimal', placeholder: o.ph })}>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label>`;
}
export function fDur(name, label, min, o = {}) {
  const v = min ? `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}` : '';
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><input class="ctl num" data-t="dur" ${attr({ name, value: v, placeholder: o.ph || '1:30', inputmode: 'text', required: o.req, autofocus: o.af })}><small>${esc(o.hint || 'Ore:minuti (1:30) oppure decimali (1,5)')}</small></label>`;
}
export function fDate(name, label, val, o = {}) {
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><input class="ctl" type="date" ${attr({ name, value: val || '', required: o.req })}>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label>`;
}
export function fArea(name, label, val, o = {}) {
  return fSelect(name, label, val, [...(o.none === false ? [] : [['', o.noneLabel || '—']]), ...AREA_IDS.map((a) => [a, AREAS[a].name])], { add: 'area', ...o });
}
// Voce "+ Nuovo…" dentro i menu a tendina: la gestisce forms.js
export const ADD_LABEL = { project: '＋ Nuovo progetto…', area: '＋ Nuova area…', client: '＋ Nuovo cliente…', entity: '＋ Nuova entità…' };
export const ADD_VALUE = '__new__';
export function fSelect(name, label, val, opts, o = {}) {
  let list = opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val ?? '') ? 'selected' : ''}>${esc(l)}</option>`);
  if (o.add) {
    const at = opts.length && opts[0][0] === '' ? 1 : 0;
    list.splice(at, 0, `<option value="${ADD_VALUE}">${esc(ADD_LABEL[o.add])}</option>`);
  }
  return `<label class="field ${o.full ? 'full' : ''}"><span>${esc(label)}</span><select class="ctl" ${attr({ name, required: o.req, 'data-add': o.add || undefined, 'data-prev': o.add ? String(val ?? '') : undefined })}>${list.join('')}</select>${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</label>`;
}
// Clienti già usati (contatti, progetti, attività, movimenti), senza doppioni
export function clientNames() {
  const all = [...store.list('contacts').map((c) => c.name), ...store.list('projects').map((p) => p.client), ...store.list('tasks').map((t) => t.client), ...store.list('moves').map((m) => m.client)];
  const seen = new Map();
  for (const c of all) if (c && String(c).trim() && !seen.has(norm(c))) seen.set(norm(c), String(c).trim());
  return [...seen.values()].sort((a, b) => a.localeCompare(b, 'it'));
}
export function fClient(name, label, val, o = {}) {
  const names = clientNames();
  if (val && !names.some((n) => norm(n) === norm(val))) names.unshift(val);
  const cur = names.find((n) => norm(n) === norm(val || '')) ?? '';
  return fSelect(name, label, cur, [['', o.noneLabel || 'Nessun cliente'], ...names.map((n) => [n, n])], { add: 'client', ...o });
}
// Entità contraente (chi firma, incassa e paga): Salvatore, DIANICA S.r.l., DOMOTEK S.r.l., NEEDLE APS…
export function entityOptions(val) {
  const list = store
    .list('entities')
    .filter((e) => e.status !== 'cessata' || e.id === val)
    .sort((a, b) => (a.id === 'salvatore' ? -1 : b.id === 'salvatore' ? 1 : a.name.localeCompare(b.name, 'it')));
  return list.map((e) => [e.id, e.name + (e.status === 'in_costituzione' ? ' (in costituzione)' : e.status === 'cessata' ? ' (cessata)' : '')]);
}
export function fEntity(name, label, val, o = {}) {
  return fSelect(name, label, val, entityOptions(val), { add: 'entity', ...o });
}

// Colori delle aree create da te
export function areaStyles() {
  const custom = AREA_IDS.filter((a) => AREAS[a].custom);
  const pal = (a) => U_AREA_COLORS.find((c) => c.id === AREAS[a].color) || U_AREA_COLORS[0];
  const css = custom.length
    ? `:root{${custom.map((a) => `--${a}:${pal(a).light};--${a}-t:color-mix(in srgb,${pal(a).light} 16%,var(--panel));--${a}-k:${pal(a).light};--${a}-on:#FFFFFF`).join(';')}}:root[data-theme=dark]{${custom.map((a) => `--${a}:${pal(a).dark};--${a}-k:${pal(a).dark};--${a}-on:#141414`).join(';')}}@media (prefers-color-scheme:dark){:root:not([data-theme=light]){${custom.map((a) => `--${a}:${pal(a).dark};--${a}-k:${pal(a).dark};--${a}-on:#141414`).join(';')}}}${custom.map((a) => `.dot.${a}{background:var(--${a})}`).join('')}`
    : '';
  let el = document.getElementById('area-css');
  if (!el) {
    el = document.createElement('style');
    el.id = 'area-css';
    document.head.appendChild(el);
  }
  if (el.textContent !== css) el.textContent = css;
}
export function projectOptions(current, none = 'Nessun progetto') {
  const ps = store
    .list('projects')
    .filter((p) => p.status !== 'archiviato' || p.id === current)
    .sort((a, b) => a.name.localeCompare(b.name, 'it'));
  return [['', none], ...ps.map((p) => [p.id, `${p.name}${p.area ? ' · ' + AREAS[p.area].short : ''}`])];
}
export function fProject(name, label, val, o = {}) {
  return fSelect(name, label, val, projectOptions(val, o.none), { add: 'project', ...o });
}
export function fArea2(name, val) {
  return fArea(name, 'Area', val);
}
export function fTextarea(name, label, val, o = {}) {
  return `<label class="field ${o.full !== false ? 'full' : ''}"><span>${esc(label)}</span><textarea class="ctl" ${attr({ name, placeholder: o.ph, rows: o.rows || 3 })}>${esc(val || '')}</textarea></label>`;
}
export function fCheck(name, label, val, o = {}) {
  return `<label class="check ${o.full ? 'full' : ''}"><input type="checkbox" data-t="bool" ${attr({ name, checked: !!val })}><span>${esc(label)}</span></label>`;
}

export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    const t = el.dataset.t;
    if (t === 'bool') out[el.name] = el.checked;
    else if (t === 'eur') out[el.name] = el.value.trim() === '' ? '' : parseAmount(el.value);
    else if (t === 'num') out[el.name] = el.value.trim() === '' ? '' : parseAmount(el.value);
    else if (t === 'dur') out[el.name] = parseDuration(el.value);
    else out[el.name] = el.value.trim();
  }
  return out;
}

// Salvataggio automatico: ogni modifica viene scritta dopo una breve pausa
export function autosave(form, save, statusEl) {
  const run = debounce(() => {
    save(readForm(form));
    if (statusEl) {
      statusEl.textContent = 'Salvato';
      clearTimeout(statusEl._t);
      statusEl._t = setTimeout(() => (statusEl.textContent = ''), 1800);
    }
  }, 450);
  form.dataset.autosave = '1';
  form.addEventListener('input', () => {
    if (statusEl) statusEl.textContent = 'Salvataggio…';
    run();
  });
  form.addEventListener('change', run);
  form.addEventListener('submit', (e) => e.preventDefault());
}

// ---------- Ordinamento tabelle ----------
export function sortBy(rows, key, dir, getters) {
  const g = getters[key] || ((r) => r[key]);
  const m = dir === 'asc' ? 1 : -1;
  return rows.slice().sort((a, b) => {
    const x = g(a);
    const y = g(b);
    if (x === y) return 0;
    if (x === null || x === undefined || x === '') return 1;
    if (y === null || y === undefined || y === '') return -1;
    if (typeof x === 'number' && typeof y === 'number') return (x - y) * m;
    return String(x).localeCompare(String(y), 'it', { numeric: true }) * m;
  });
}
export function th(label, key, sort, cls = '') {
  const on = sort.key === key;
  return `<th data-sort="${key}" class="${cls} ${on ? 'sorted ' + (sort.dir === 'asc' ? 'asc' : '') : ''}" ${on ? `aria-sort="${sort.dir === 'asc' ? 'ascending' : 'descending'}"` : ''}>${esc(label)}</th>`;
}
export function toggleSort(sort, key) {
  if (sort.key === key) sort.dir = sort.dir === 'asc' ? 'desc' : 'asc';
  else {
    sort.key = key;
    sort.dir = 'desc';
  }
}

export function areaTag(a) {
  if (!a) return '<span class="atag faint">—</span>';
  return `<span class="atag"><i class="dot ${a}"></i>${esc(AREAS[a]?.short || a)}</span>`;
}
