// Avvio dell'app: struttura, navigazione, filtri globali, ricerca, timer e stato di sincronizzazione.
import * as store from './store.js';
import * as U from './util.js';
import * as ui from './ui.js';
import * as calc from './calc.js';
import * as S from './sync.js';
import * as G from './gcal.js';
import * as Reg from './registro.js';
import * as GA from './gauth.js';
import * as F from './forms.js';
import * as D from './demo.js';
import * as Ch from './charts.js';
import { migrateTaskClients } from './io.js';
import * as Dash from './views/dashboard.js';
import * as Prog from './views/progetti.js';
import * as Att from './views/attivita.js';
import * as Eco from './views/economia.js';
import * as Tem from './views/tempo.js';
import * as Imp from './views/impostazioni.js';
import * as Cli from './views/clienti.js';
import * as Opp from './views/opportunita.js';
import * as Obi from './views/obiettivi.js';
import * as Pro from './views/proposte.js';
import { seedEntities, pendingCount } from './atlas.js';

const VERSION = '1.11.1';
const { esc, AREAS, AREA_IDS } = U;

const NAV = [
  { id: 'dashboard', name: 'Dashboard', icon: 'dashboard', view: Dash, filters: true },
  { id: 'progetti', name: 'Progetti e commesse', icon: 'folder', view: Prog, area: true },
  { id: 'attivita', name: 'Attività e scadenze', icon: 'check', view: Att, area: true },
  { id: 'clienti', name: 'Clienti e collaboratori', icon: 'users', view: Cli, area: true },
  { id: 'opportunita', name: 'Opportunità e bandi', icon: 'target', view: Opp, filters: true, noArea: true },
  { id: 'proposte', name: 'Proposte di ATLAS', icon: 'inbox', view: Pro },
  { id: 'economia', name: 'Controllo economico', icon: 'wallet', view: Eco, filters: true },
  { id: 'tempo', name: 'Gestione del tempo', icon: 'clock', view: Tem, filters: true },
  { id: 'obiettivi', name: 'Obiettivi e strategia', icon: 'flag', view: Obi, filters: true, noArea: true },
  { id: 'documenti', name: 'Documenti', icon: 'file', phase: 3 },
  { id: 'impostazioni', name: 'Impostazioni', icon: 'settings', view: Imp },
];
const TABS = ['dashboard', 'progetti', 'opportunita', 'proposte'];
// Menu a pillole (desktop): le sezioni principali, le altre stanno sotto «Studio»
const PNAV = [
  ['dashboard', 'Oggi'],
  ['progetti', 'Progetti'],
  ['attivita', 'Attività'],
  ['opportunita', 'Radar'],
  ['clienti', 'Rete'],
  ['proposte', 'Guido'],
];
const STUDIO = ['economia', 'tempo', 'obiettivi', 'impostazioni'];

const pref = (k, d) => {
  try {
    return localStorage.getItem('studio-' + k) ?? d;
  } catch {
    return d;
  }
};
const setPref = (k, v) => {
  try {
    localStorage.setItem('studio-' + k, v);
  } catch {}
};
const F_ = { period: pref('period', 'mese'), area: pref('area', 'all') };

let route = 'dashboard';
let sub = '';
let ctxCache = null;

function buildCtx() {
  const st = store.state();
  const netto = S.getNetto();
  const ledger = calc.buildLedger(st, netto);
  const stats = calc.projectStats(st, ledger);
  return {
    st,
    netto,
    ledger,
    stats,
    range: calc.periodRange(F_.period),
    periodId: F_.period,
    periodName: calc.PERIODS.find((p) => p.id === F_.period)?.name || '',
    area: F_.area,
    version: VERSION,
    rerender: () => render(),
    setArea: (a) => {
      F_.area = a || 'all';
      setPref('area', F_.area);
      render();
    },
    openProject: (id, tab) => Prog.openProject(id, tab),
    newProject: () => Prog.newProject(),
    newContact: (d) => Cli.newContact(d),
    openContact: (id) => Cli.openContact(id),
    newOpp: (d) => Opp.newOpp(d),
    openOpp: (id) => Opp.openOpp(id),
    loadDemo: () => {
      D.loadDemo();
      ui.toast('Dati di esempio caricati: li togli da Impostazioni → Dati');
      location.hash = '#dashboard';
    },
  };
}
const ctx = () => (ctxCache = ctxCache || buildCtx());

// ---------- Struttura ----------
function shell() {
  document.body.innerHTML = `
  <div class="app" id="app">
    <nav class="side" aria-label="Sezioni">
      <div class="brand"><span class="logo">${logo()}</span><div><b>${esc(U.APP_NAME)}</b><small>Gestionale</small></div></div>
      <div id="nav"></div>
      <div class="foot">
        <button class="sync" id="sync" aria-label="Stato della sincronizzazione"></button>
      </div>
    </nav>
    <div class="main">
      <header class="top" id="top">
        <button class="btn icon ghost mtop" id="menu" aria-label="Apri il menu">${ui.icon('menu')}</button>
        <a class="word" href="#dashboard" aria-label="${esc(U.APP_NAME)}: vai a Oggi">regia</a>
        <nav class="pnav" id="pnav" aria-label="Sezioni principali"></nav>
        <span class="grow"></span>
        <span id="timer"></span>
        <button class="sbtn" id="search" aria-label="Cerca (Ctrl K)">${ui.icon('search')}<span>Cerca</span><span class="kbd">Ctrl K</span></button>
        <button class="round" id="theme" aria-label="Passa alla modalità chiara o scura" data-tip="Chiaro o scuro"><svg class="i ic-moon" viewBox="0 0 24 24"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/></svg><svg class="i ic-sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
        <button class="round desk-only" id="sync-top" aria-label="Stato della sincronizzazione"></button>
        <button class="btn primary desk" id="new">${ui.icon('plus')}Nuovo</button>
      </header>
      <div id="install-banner"></div>
      <div id="demo-banner"></div>
      <div class="ptitle" id="ptitle"><h1 id="title"></h1><div id="filters"></div></div>
      <main class="content" id="content" tabindex="-1"></main>
    </div>
    <nav class="tabbar" aria-label="Sezioni principali">
      ${TABS.slice(0, 2).map(tabLink).join('')}
      <button class="plus" id="mnew" aria-label="Nuovo"><span>${ui.icon('plus')}</span></button>
      ${TABS.slice(2).map(tabLink).join('')}
    </nav>
  </div>`;
  document.getElementById('menu').onclick = () => document.getElementById('app').classList.toggle('menu-open');
  document.getElementById('new').onclick = (e) => F.newMenu(e.currentTarget, () => Prog.newProject());
  document.getElementById('mnew').onclick = (e) => F.newMenu(e.currentTarget, () => Prog.newProject());
  document.getElementById('search').onclick = openSearch;
  document.getElementById('theme').onclick = toggleTheme;
  addEventListener('regia-theme', (e) => setTheme(e.detail));
  document.getElementById('sync').onclick = () => (location.hash = '#impostazioni');
  document.getElementById('sync-top').onclick = () => (location.hash = '#impostazioni');
  addEventListener('scroll', () => document.getElementById('top').classList.toggle('scrolled', scrollY > 4), { passive: true });
}

// ---------- Tema: automatico, chiaro o scuro (scelta salvata su questo dispositivo) ----------
const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const curTheme = () => document.documentElement.dataset.theme || (sysDark() ? 'dark' : 'light');
function themeColor() {
  const c = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => {
    if (document.documentElement.dataset.theme) m.setAttribute('content', c);
  });
}
export function setTheme(t) {
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  setPref('theme', t === 'light' || t === 'dark' ? t : '');
  themeColor();
  Ch.resetCharts();
  render();
}
function toggleTheme() {
  setTheme(curTheme() === 'dark' ? 'light' : 'dark');
}

function tabLink(id) {
  const n = NAV.find((x) => x.id === id);
  const short = { dashboard: 'Oggi', progetti: 'Progetti', opportunita: 'Radar', proposte: 'Guido' }[id];
  return `<a href="#${id}" data-tab="${id}">${ui.icon(n.icon)}<span>${short}</span></a>`;
}
function logo() {
  // compasso: l'icona dell'app (versione semplificata per le piccole dimensioni)
  return `<svg width="30" height="30" viewBox="0 0 512 512" aria-hidden="true"><rect width="512" height="512" rx="96" fill="#FAF8F4"/>


<path d="M81.9,357.6 A296.2,296.2 0 0 0 147.9,393.7" fill="none" stroke="#F5C518" stroke-width="20" stroke-linecap="round"/><path d="M171.4,401.8 A296.2,296.2 0 0 0 238.4,413.6" fill="none" stroke="#80B300" stroke-width="20" stroke-linecap="butt"/><path d="M263.2,414.1 A296.2,296.2 0 0 0 333.0,404.0" fill="none" stroke="#B9572F" stroke-width="20" stroke-linecap="butt"/>
<line x1="256" y1="118" x2="172" y2="402" stroke="#2B2D30" stroke-width="26" stroke-linecap="round"/><line x1="256" y1="118" x2="340" y2="402" stroke="#2B2D30" stroke-width="26" stroke-linecap="round"/>
<line x1="172" y1="402" x2="166" y2="436" stroke="#2B2D30" stroke-width="7" stroke-linecap="round"/>
<line x1="256" y1="118" x2="256" y2="56" stroke="#2B2D30" stroke-width="26" stroke-linecap="round"/>
<circle cx="256" cy="118" r="34" fill="#2B2D30"/><circle cx="256" cy="118" r="13" fill="#80B300"/>
<circle cx="340" cy="402" r="15" fill="#B9572F" stroke="#FAF8F4" stroke-width="6"/></svg>`;
}

// Numeri accanto alle sezioni: scadute e di oggi, follow-up, scadenze vicine, proposte
function navCounts() {
  const st = store.state();
  const b = calc.taskBuckets(st);
  const out = {};
  const late = b.overdue.length;
  if (late || b.today.length) out.attivita = { n: late + b.today.length, alert: !!late, tip: `${late} scadute, ${b.today.length} oggi` };
  const f = Object.values(st.contacts).filter((c) => c.nextFollow && c.nextFollow <= U.today()).length;
  if (f) out.clienti = { n: f, tip: 'Follow-up da fare' };
  const o = Object.values(st.opps).filter((x) => U.OPP_OPEN.includes(x.stage) && x.due && x.due <= U.addDays(U.today(), 7)).length;
  if (o) out.opportunita = { n: o, alert: true, tip: 'Scadenze entro 7 giorni' };
  const pn = pendingCount(st);
  if (pn) out.proposte = { n: pn, tip: 'Proposte da valutare' };
  return out;
}
function pnavHtml() {
  const c = navCounts();
  const badge = (id) => (c[id] ? ` <b class="${c[id].alert ? 'alert' : ''}" title="${esc(c[id].tip)}">${c[id].n}</b>` : '');
  const studioOn = STUDIO.includes(route);
  return (
    PNAV.map(([id, label]) => `<a href="#${id}" class="${route === id ? 'on' : ''}" ${route === id ? 'aria-current="page"' : ''}>${esc(label)}${badge(id)}</a>`).join('') +
    `<button id="studio-menu" class="${studioOn ? 'on' : ''}" aria-haspopup="menu" ${studioOn ? 'aria-current="page"' : ''}>${studioOn ? { economia: 'Economia', tempo: 'Tempo', obiettivi: 'Obiettivi', impostazioni: 'Impostazioni' }[route] : 'Studio'}${ui.icon('down')}</button>`
  );
}
function navHtml() {
  const st = store.state();
  const b = calc.taskBuckets(st);
  const late = b.overdue.length;
  const todayN = b.today.length;
  const un = (S.getNetto()?.items || []).length ? ctx().ledger.filter((e) => e.src === 'netto' && !e.area && !e.project && e.kind === 'incasso').length : 0;
  return NAV.map((n) => {
    if (n.phase) return `<div class="nav off" aria-disabled="true" title="Arriva con la Fase ${n.phase}">${ui.icon(n.icon)}<span class="lbl">${esc(n.name)}</span><span class="tag">Fase ${n.phase}</span></div>`;
    let cnt = '';
    if (n.id === 'attivita' && (late || todayN)) cnt = `<span class="cnt ${late ? 'alert' : ''}" title="${late} scadute, ${todayN} oggi">${late + todayN}</span>`;
    if (n.id === 'economia' && un) cnt = `<span class="cnt" title="Incassi di Netto da assegnare a una commessa">${un}</span>`;
    if (n.id === 'clienti') {
      const f = Object.values(st.contacts).filter((c) => c.nextFollow && c.nextFollow <= U.today()).length;
      if (f) cnt = `<span class="cnt" title="Follow-up da fare">${f}</span>`;
    }
    if (n.id === 'opportunita') {
      const o = Object.values(st.opps).filter((x) => U.OPP_OPEN.includes(x.stage) && x.due && x.due <= U.addDays(U.today(), 7)).length;
      if (o) cnt = `<span class="cnt alert" title="Scadenze entro 7 giorni">${o}</span>`;
    }
    if (n.id === 'proposte') {
      const pn = pendingCount(st);
      if (pn) cnt = `<span class="cnt" title="Proposte da valutare">${pn}</span>`;
    }
    return `${n.id === 'impostazioni' ? '<div class="sep"></div>' : ''}<a class="nav ${route === n.id ? 'on' : ''}" href="#${n.id}" ${route === n.id ? 'aria-current="page"' : ''}>${ui.icon(n.icon)}<span class="lbl">${esc(n.name)}</span>${cnt}</a>`;
  }).join('');
}

function filtersHtml(n) {
  if (!n.filters && !n.area) return '';
  const period = n.filters ? `<select class="ctl" id="f-period" aria-label="Periodo" style="width:auto;min-width:140px">${calc.PERIODS.map((p) => `<option value="${p.id}" ${p.id === F_.period ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>` : '';
  if (n.noArea) return period;
  const area = `<select class="ctl" id="f-area" aria-label="Area" style="width:auto;min-width:130px"><option value="all">Tutte le aree</option>${AREA_IDS.map((a) => `<option value="${a}" ${a === F_.area ? 'selected' : ''}>${esc(AREAS[a].name)}</option>`).join('')}</select>`;
  return period + area;
}

function syncTop() {
  const b = document.getElementById('sync-top');
  if (!b) return;
  const s = S.getStatus();
  const label = s.phase === 'off' ? 'Solo su questo dispositivo' : s.phase === 'syncing' ? 'Sincronizzazione in corso' : s.phase === 'error' ? 'Non sincronizzato' : s.phase === 'local' ? 'Sincronizzazione spenta' : 'Sincronizzato';
  b.innerHTML = `<span class="sd ${s.phase}"></span>`;
  b.setAttribute('aria-label', label + ': apri le impostazioni');
  b.dataset.tip = label + (S.getNetto()?.items ? '\nNetto collegato in lettura' : '');
}
function syncHtml() {
  const s = S.getStatus();
  const label =
    s.phase === 'off' ? 'Solo su questo dispositivo' : s.phase === 'syncing' ? 'Sincronizzazione…' : s.phase === 'error' ? 'Non sincronizzato' : s.phase === 'local' ? 'Sincronizzazione spenta' : 'Sincronizzato';
  return `<span class="sd ${s.phase}"></span><span class="sync-lbl">${esc(label)}${S.getNetto()?.items ? ' · Netto ✓' : ''}</span>`;
}

let timerIv = null;
function timerHtml() {
  const tm = store.settings().timer;
  clearInterval(timerIv);
  const el = document.getElementById('timer');
  if (!tm) return (el.innerHTML = '');
  const p = store.get('projects', tm.project);
  el.innerHTML = `<button class="timer-pill" id="tpill" aria-label="Timer in corso: tocca per fermare" data-tip="${esc((p?.name || 'Timer in corso') + '\nTocca per fermare e salvare')}"><span class="rec"></span><span id="tlabel">${F.timerLabel(tm)}</span><span class="stop">${ui.icon('stop')}</span></button>`;
  document.getElementById('tpill').onclick = (e) =>
    ui.popMenu(e.currentTarget, [
      { label: 'Ferma e salva', icon: 'stop', onClick: () => F.stopTimer() },
      { label: 'Vai alla gestione del tempo', icon: 'clock', onClick: () => (location.hash = '#tempo') },
      { label: 'Annulla senza salvare', icon: 'x', danger: true, onClick: () => F.cancelTimer() },
    ]);
  timerIv = setInterval(() => {
    const l = document.getElementById('tlabel');
    if (l) l.textContent = F.timerLabel(tm);
  }, 1000);
}

// ---------- Installazione come app ----------
let installEvt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function installHtml() {
  if (standalone() || pref('install-off', '') === '1') return '';
  if (installEvt)
    return `<div class="content" style="padding-bottom:0"><div class="banner info" style="margin:6px 0 0">${ui.icon('download')}<span>Installa <b>${esc(U.APP_NAME)}</b> come app: icona, finestra sua e funziona anche offline.</span><span style="flex:1"></span><button class="btn sm primary" id="do-install">Installa</button><button class="btn sm ghost" id="no-install" aria-label="Non ora">${ui.icon('x')}</button></div></div>`;
  if (isIOS())
    return `<div class="content" style="padding-bottom:0"><div class="banner info" style="margin:6px 0 0">${ui.icon('download')}<span>Per installarla sull'iPhone: tocca <b>Condividi</b> in Safari e poi <b>“Aggiungi alla schermata Home”</b>. Se non vedi l'opzione, apri questa pagina direttamente in Safari.</span><button class="btn sm ghost" id="no-install" aria-label="Chiudi">${ui.icon('x')}</button></div></div>`;
  return '';
}
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvt = e;
  render();
});
addEventListener('appinstalled', () => {
  installEvt = null;
  render();
});
export async function promptInstall() {
  if (!installEvt) return false;
  installEvt.prompt();
  await installEvt.userChoice.catch(() => null);
  installEvt = null;
  render();
  return true;
}

// ---------- Disegno ----------
let raf = null;
function render() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(draw);
}
function draw() {
  // mentre scrivi in un campo a salvataggio automatico non ridisegno: aspetto che tu esca dal campo
  const ae = document.activeElement;
  const content = document.getElementById('content');
  if (ae && content.contains(ae) && ae.closest('[data-autosave],[data-keep]') && /INPUT|TEXTAREA/.test(ae.tagName) && ae.type !== 'checkbox' && ae.type !== 'range') {
    if (!ae._waitBlur) {
      ae._waitBlur = true;
      ae.addEventListener('blur', () => ((ae._waitBlur = false), render()), { once: true });
    }
    return;
  }
  ctxCache = null;
  // aree create da te (arrivano anche dalla sincronizzazione)
  U.setAreas(store.settings().areas);
  ui.areaStyles();
  const n = NAV.find((x) => x.id === route) || NAV[0];
  document.getElementById('nav').innerHTML = navHtml();
  document.getElementById('pnav').innerHTML = pnavHtml();
  document.getElementById('studio-menu').onclick = (e) =>
    ui.popMenu(
      e.currentTarget,
      STUDIO.map((id) => {
        const x = NAV.find((y) => y.id === id);
        return { label: x.name, icon: x.icon, onClick: () => (location.hash = '#' + id) };
      })
    );
  const longDate = U.parse(U.today()).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  document.getElementById('title').textContent = n.id === 'dashboard' ? longDate.charAt(0).toUpperCase() + longDate.slice(1) : n.id === 'opportunita' ? 'Radar opportunità' : n.id === 'proposte' ? 'Guido · ATLAS' : n.name;
  document.getElementById('ptitle').classList.toggle('home', n.id === 'dashboard');
  document.title = `${n.name} · ${U.APP_NAME}`;
  document.getElementById('filters').innerHTML = filtersHtml(n);
  document.getElementById('sync').innerHTML = syncHtml();
  syncTop();
  document.querySelectorAll('.tabbar [data-tab]').forEach((a) => a.classList.toggle('on', a.dataset.tab === route));
  document.getElementById('demo-banner').innerHTML = D.hasDemo() ? `<div class="content" style="padding-bottom:0"><div class="banner info" style="margin:6px 0 0">${ui.icon('alert')}<span>Stai guardando anche <b>dati di esempio</b> (nomi e importi inventati).</span><span style="flex:1"></span><button class="btn sm" id="nodemo">Rimuovili</button></div></div>` : '';
  document.getElementById('install-banner').innerHTML = installHtml();
  document.getElementById('do-install')?.addEventListener('click', promptInstall);
  document.getElementById('no-install')?.addEventListener('click', () => {
    setPref('install-off', '1');
    render();
  });
  document.getElementById('nodemo')?.addEventListener('click', () => {
    D.removeDemo();
    ui.toast('Dati di esempio rimossi');
  });
  timerHtml();
  const fp = document.getElementById('f-period');
  const fa = document.getElementById('f-area');
  fp?.addEventListener('change', () => {
    F_.period = fp.value;
    setPref('period', fp.value);
    render();
  });
  fa?.addEventListener('change', () => {
    F_.area = fa.value;
    setPref('area', fa.value);
    render();
  });
  const root = document.getElementById('content');
  Ch.resetCharts();
  // conserva lo scorrimento quando si ridisegna la stessa vista
  const y = scrollY;
  try {
    n.view.render(root, ctx(), sub);
  } catch (e) {
    console.error(e);
    root.innerHTML = `<div class="card"><b>Si è verificato un errore in questa sezione.</b><p class="muted small">${esc(e.message)}</p></div>`;
  }
  if (lastRoute === route) scrollTo(0, y);
  else {
    root.classList.remove('enter');
    void root.offsetWidth;
    root.classList.add('enter');
  }
  lastRoute = route;
}
let lastRoute = null;

function onHash() {
  const am = authReturn();
  if (am) setTimeout(() => ui.toast(am), 300);
  const [r, s] = (location.hash.slice(1) || 'dashboard').split('/');
  const n = NAV.find((x) => x.id === r && x.view);
  route = n ? r : 'dashboard';
  sub = s || '';
  document.getElementById('app')?.classList.remove('menu-open');
  ui.closeDrawer();
  render();
  if (lastRoute !== route) scrollTo(0, 0);
}

// ---------- Ricerca globale ----------
function openSearch() {
  const { el, close } = ui.modal({ title: 'Cerca', body: `<div class="search">${ui.icon('search')}<input class="ctl" data-s placeholder="Progetti, attività, clienti, fatture…" autocomplete="off"></div><div class="sres" data-r></div>`, noFooter: true });
  const inp = el.querySelector('[data-s]');
  const out = el.querySelector('[data-r]');
  const run = () => {
    const q = U.norm(inp.value);
    if (q.length < 2) return (out.innerHTML = '<p class="small faint" style="margin:10px">Scrivi almeno due lettere.</p>');
    const c = ctx();
    const P = Object.values(c.st.projects).filter((p) => U.norm(`${p.name} ${p.client} ${p.place} ${p.desc} ${p.protocollo}`).includes(q)).slice(0, 8);
    const T = Object.values(c.st.tasks).filter((t) => U.norm(`${t.title} ${t.notes} ${t.fase} ${t.client || ''}`).includes(q)).slice(0, 8);
    const M = c.ledger.filter((e) => !e.derived && U.norm(`${e.label} ${e.client} ${e.number}`).includes(q)).slice(0, 8);
    const C = Object.values(c.st.contacts).filter((x) => U.norm(`${x.name} ${x.ref} ${x.email} ${x.geo}`).includes(q)).slice(0, 6);
    const O = Object.values(c.st.opps).filter((x) => U.norm(`${x.name} ${x.ente} ${x.notes}`).includes(q)).slice(0, 6);
    const grp = (title, items, f) => (items.length ? `<div class="sg">${title}</div>${items.map(f).join('')}` : '');
    out.innerHTML =
      grp('Progetti', P, (p) => `<button class="nav" data-p="${p.id}"><i class="dot ${p.area}"></i><span>${esc(p.name)}</span><span class="cnt">${esc(p.client || '')}</span></button>`) +
      grp('Contatti', C, (x) => `<button class="nav" data-c="${x.id}">${ui.icon('users')}<span>${esc(x.name)}</span><span class="cnt">${esc(U.statusName(U.CONTACT_TYPES, x.type))}</span></button>`) +
      grp('Opportunità', O, (x) => `<button class="nav" data-o="${x.id}">${ui.icon('target')}<span>${esc(x.name)}</span><span class="cnt">${esc(U.OPP_STAGES.find((s) => s.id === x.stage)?.short || '')}</span></button>`) +
      grp('Attività', T, (t) => `<button class="nav" data-t="${t.id}">${ui.icon('check')}<span>${esc(t.title)}</span>${t.due ? `<span class="cnt">${esc(U.fmtDateShort(t.due))}</span>` : ''}</button>`) +
      grp('Movimenti', M, (e) => `<button class="nav" data-m="${esc(e.ref)}" data-src="${e.src}">${ui.icon('wallet')}<span>${esc(e.label || e.client)}</span><span class="cnt">${esc(U.fmtEur0(e.amount))}</span></button>`) ||
      '<p class="small faint" style="margin:10px">Nessun risultato.</p>';
    out.querySelectorAll('[data-p]').forEach((b) => (b.onclick = () => (close(), Prog.openProject(b.dataset.p, 'panoramica'))));
    out.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => (close(), F.openTask(b.dataset.t))));
    out.querySelectorAll('[data-c]').forEach((b) => (b.onclick = () => (close(), Cli.openContact(b.dataset.c))));
    out.querySelectorAll('[data-o]').forEach((b) => (b.onclick = () => (close(), Opp.openOpp(b.dataset.o))));
    out.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => (close(), b.dataset.src === 'netto' ? F.openNettoItem(b.dataset.m) : F.openMove(b.dataset.m.split(':')[0]))));
  };
  inp.addEventListener('input', U.debounce(run, 120));
  run();
}

// ---------- Scorciatoie ----------
function keys(e) {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openSearch();
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('.modal')) return;
  if (e.key === 'Escape' && ui.drawerOpen()) return ui.closeDrawer();
  const k = e.key.toLowerCase();
  if (k === '/') {
    e.preventDefault();
    openSearch();
  } else if (k === 'n') F.newMenu(document.getElementById('new'), () => Prog.newProject());
  else if (k === 'a') F.openTask(null);
  else if (k === 'p') Prog.newProject();
  else if (k === 'o') F.openTime(null);
  else if (k === 'i') F.openMove(null, 'incasso');
}

// ---------- Avvio ----------
// Il link di conferma dell'account riporta qui con i dati di accesso nell'indirizzo:
// li tolgo (l'accesso vero avviene con email e password, che servono anche a cifrare)
function authReturn() {
  const h = location.hash.slice(1);
  if (!/(^|&)(access_token|error_description|error_code)=/.test(h)) return '';
  const p = new URLSearchParams(h);
  history.replaceState(null, '', location.pathname + location.search + '#impostazioni');
  if (p.get('error_description')) return /expired|invalid/i.test(p.get('error_description')) ? 'Il link di conferma è scaduto: crea di nuovo l\'account o accedi se l\'avevi già confermato' : p.get('error_description').replace(/\+/g, ' ');
  return 'Email confermata. Ora accedi con email e password.';
}

async function boot() {
  const authMsg = authReturn();
  await store.init();
  U.setAreas(store.settings().areas);
  ui.areaStyles();
  shell();
  themeColor();
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => (Ch.resetCharts(), render()));
  ui.initTips();
  Prog.setCtxGetter(() => buildCtx());
  F.setContext(() => ctx());
  migrateTaskClients();
  seedEntities();
  store.onChange((ev) => {
    if (ev?.source && ev.source !== 'local')
      setTimeout(() => {
        migrateTaskClients();
        seedEntities();
      }, 0);
    render();
  });
  S.onStatus(() => {
    document.getElementById('sync').innerHTML = syncHtml();
    syncTop();
  });
  S.onNetto(() => render());
  G.onChange(() => render());
  G.init();
  Reg.onChange(() => render());
  document.addEventListener('keydown', keys);
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-gconnect]');
    if (!b) return;
    try {
      await G.connect();
      ui.toast('Google Calendar collegato');
    } catch (err) {
      ui.toast(err.message);
    }
  });
  addEventListener('hashchange', onHash);
  addEventListener('pagehide', () => store.flush());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && store.flush());
  onHash();
  if (authMsg) setTimeout(() => ui.toast(authMsg), 300);
  await S.start();
  render();
  Reg.startAuto();
  GA.onChange(() => render());
  GA.start();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();
