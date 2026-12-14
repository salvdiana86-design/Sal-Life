// Dati di esempio, tutti segnati con demo:true e rimovibili in un tocco. Nomi e importi inventati.
import * as store from './store.js';
import * as U from './util.js';

export function hasDemo() {
  const st = store.state();
  return ['projects', 'tasks', 'moves', 'time', 'contacts', 'opps', 'goals'].some((c) => Object.values(st[c] || {}).some((r) => r.demo));
}
export function removeDemo() {
  const st = store.state();
  const pairs = [];
  for (const c of ['projects', 'tasks', 'moves', 'time', 'contacts', 'opps', 'goals']) for (const r of Object.values(st[c] || {})) if (r.demo) pairs.push([c, r.id]);
  store.removeMany(pairs);
  return pairs.length;
}

export function loadDemo() {
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const t = U.today();
  const d = (n) => U.addDays(t, n);
  const P = [
    { k: 'fest', name: 'Festival Cortili Aperti 2027', area: 'needle', client: 'Associazione Quartieri Vivi', fee: 9000, budget: 60000, start: d(-120), due: d(75), status: 'in_corso', progress: 45, hoursPlan: 180, costPlan: 1500, place: 'Napoli', nextAction: 'Chiudere il programma con i partner' },
    { k: 'work', name: 'Workshop di autocostruzione in piazzetta', area: 'needle', client: 'Comune di Montelago', fee: 4500, start: d(-60), due: d(20), status: 'in_corso', progress: 70, hoursPlan: 90, costPlan: 800, place: 'Montelago' },
    { k: 'inst', name: 'Installazione temporanea ex mercato', area: 'needle', client: 'Fondazione Lumen', fee: 6000, budget: 25000, start: d(15), due: d(140), status: 'da_avviare', progress: 0, hoursPlan: 110 },
    { k: 'hotel', name: 'Supervisione centrale termica hotel', area: 'domotek', client: 'Impresa Esempio Srl', fee: 3200, start: d(-90), due: d(-5), status: 'in_corso', progress: 85, hoursPlan: 60, place: 'Roma' },
    { k: 'scuola', name: 'Contabilità lavori scuola media', area: 'domotek', client: 'Impresa Esempio Srl', fee: 2400, start: d(-150), due: d(-20), status: 'completato', progress: 100, hoursPlan: 45 },
    { k: 'cond', name: 'Preventivi impianti condominio', area: 'domotek', client: 'Condominio Parco Verde', fee: 900, start: d(-10), due: d(12), status: 'in_corso', progress: 30, hoursPlan: 16 },
    { k: 'vomero', name: 'Ristrutturazione appartamento Vomero', area: 'dianica', client: 'Fam. Bianchi', fee: 7500, start: d(-100), due: d(90), status: 'in_corso', progress: 55, hoursPlan: 140, costPlan: 600, place: 'Napoli', pratica: 'CILA', protocollo: '12345/2026', dataPres: d(-40), catasto: 'Foglio 12, part. 345, sub 8' },
    { k: 'chiosco', name: 'Studio di fattibilità chiosco sul lungolago', area: 'dianica', client: 'Comune di Montelago', fee: 3000, start: d(-30), due: d(30), status: 'in_attesa', progress: 40, hoursPlan: 50, nextAction: 'Attendere il parere della Soprintendenza' },
    { k: 'villa', name: 'Direzione lavori villa unifamiliare', area: 'dianica', client: 'Sig.ra Romano', fee: 5200, start: d(-200), due: d(160), status: 'in_corso', progress: 35, hoursPlan: 120, place: 'Caserta' },
  ];
  const id = {};
  for (const p of P) {
    const { k, ...rest } = p;
    id[k] = store.put('projects', { ...rest, demo: true, log: [{ id: U.uid(), d: rest.start < t ? rest.start : t, k: 'note', t: 'Incarico confermato (dato di esempio)' }] }).id;
  }
  const mv = (o) => store.put('moves', { ...o, demo: true });
  // incassi (o entrate previste, se non ancora arrivati)
  const bill = (k, pct, issued, paidAfter, num) => {
    const p = P.find((x) => x.k === k);
    const amount = Math.round(p.fee * pct);
    if (paidAfter === null) mv({ type: 'prevista', date: d(issued + 30), amount, client: p.client, project: id[k], label: `SAL ${num}` });
    else mv({ type: 'incasso', date: d(issued + paidAfter), amount, client: p.client, project: id[k], label: `Acconto ${num}` });
  };
  bill('fest', 0.3, -110, 25, 1);
  bill('fest', 0.2, -40, null, 7);
  bill('work', 0.5, -55, 20, 4);
  bill('hotel', 0.4, -80, 30, 2);
  bill('hotel', 0.4, -25, null, 9);
  bill('scuola', 1, -60, 35, 5);
  bill('vomero', 0.3, -95, 15, 3);
  bill('villa', 0.2, -190, 30, 0);
  bill('villa', 0.15, -70, 40, 6);
  bill('chiosco', 0.3, -20, 10, 10);
  mv({ type: 'incasso', date: d(-200), amount: 600, client: 'Associazione Quartieri Vivi', label: 'Rimborso spese progettazione', project: id.fest });
  // entrate previste
  mv({ type: 'prevista', date: d(25), amount: 2250, client: 'Comune di Montelago', label: 'Saldo workshop', project: id.work });
  mv({ type: 'prevista', date: d(45), amount: 2250, client: 'Fam. Bianchi', label: 'SAL progetto esecutivo', project: id.vomero });
  mv({ type: 'prevista', date: d(80), amount: 4500, client: 'Associazione Quartieri Vivi', label: 'Saldo festival', project: id.fest });
  mv({ type: 'prevista', date: d(-6), amount: 900, client: 'Condominio Parco Verde', label: 'Compenso preventivi', project: id.cond });
  // spese
  mv({ type: 'spesa', date: U.addMonths(U.startOfMonth(t), -11), amount: 49, cat: 'Spese varie', label: 'Licenza software CAD', rec: 'm' });
  mv({ type: 'spesa', date: U.addMonths(U.startOfMonth(t), -10), amount: 320, cat: 'Spese varie', label: 'Polizza RC professionale', rec: 'y' });
  mv({ type: 'spesa', date: d(-70), amount: 900, cat: 'Spese varie', label: 'Grafica identità festival', project: id.fest });
  mv({ type: 'spesa', date: d(-35), amount: 640, cat: 'Spese varie', label: 'Materiali workshop', project: id.work });
  mv({ type: 'spesa', date: d(-28), amount: 180, cat: 'Spese varie', label: 'Treno Roma – sopralluogo', project: id.hotel });
  mv({ type: 'spesa', date: d(-12), amount: 350, cat: 'Spese varie', label: 'Rilievo laser scanner', project: id.vomero });
  mv({ type: 'spesa', date: d(-50), amount: 1200, cat: 'Spese generali', label: 'Acconto contributi Inarcassa' });
  mv({ type: 'spesa', date: d(-25), amount: 950, cat: 'Spese generali', label: 'F24 imposta sostitutiva' });
  // ore: ultime 8 settimane
  const weights = [['fest', 3], ['work', 2], ['hotel', 2], ['cond', 1], ['vomero', 3], ['chiosco', 1], ['villa', 2], ['scuola', 1]];
  const totW = weights.reduce((a, [, w]) => a + w, 0);
  for (let i = 56; i >= 1; i--) {
    const day = d(-i);
    const wd = U.parse(day).getDay();
    if (wd === 0 || wd === 6) continue;
    let left = Math.round((5 + rnd() * 3) * 4) * 15;
    while (left > 0) {
      let r = rnd() * totW;
      const k = weights.find(([, w]) => (r -= w) < 0)[0];
      const m = Math.min(left, Math.round((1 + rnd() * 2.5) * 4) * 15);
      if (P.find((x) => x.k === k).start > day) {
        left -= m;
        continue;
      }
      store.put('time', { date: day, min: m, project: id[k], bill: rnd() > 0.15, dev: false, src: 'manuale', demo: true });
      left -= m;
    }
    if (wd === 5) store.put('time', { date: day, min: 90, area: 'needle', bill: false, dev: true, note: 'Ricerca bandi e contatti', src: 'manuale', demo: true });
  }
  // attività
  const tk = (o) => store.put('tasks', { prio: 'media', status: 'da_fare', est: 0, rec: '', notes: '', demo: true, ...o });
  tk({ title: 'Inviare SAL e fattura al Condominio', project: id.cond, due: d(-3), prio: 'alta', fase: 'Computo e preventivo' });
  tk({ title: 'Verbale di sopralluogo centrale termica', project: id.hotel, due: d(-1), fase: 'Direzione lavori' });
  tk({ title: 'Call con i partner del festival', project: id.fest, due: t, time: '10:30', est: 60 });
  tk({ title: 'Rivedere tavole progetto esecutivo', project: id.vomero, due: t, prio: 'alta', est: 180, fase: 'Progetto esecutivo' });
  tk({ title: 'Controllare scadenze bandi regionali', area: 'needle', due: t, rec: 'w', est: 45 });
  tk({ title: 'Ordine materiali workshop', project: id.work, due: d(2), fase: 'Organizzazione' });
  tk({ title: 'Sopralluogo villa con impresa', project: id.villa, due: d(3), time: '09:00', est: 120, fase: 'Direzione lavori' });
  tk({ title: 'Preparare relazione di fattibilità', project: id.chiosco, due: d(6), est: 240, fase: 'Progetto preliminare' });
  tk({ title: 'Computo metrico impianti', project: id.cond, due: d(9), est: 180, fase: 'Computo e preventivo' });
  tk({ title: 'Aggiornare portfolio sito DIANICA', area: 'dianica', prio: 'bassa' });
  tk({ title: 'Contattare Fondazione Lumen per avvio', project: id.inst, prio: 'alta' });
  tk({ title: 'Definire budget allestimenti', project: id.fest, fase: 'Progetto definitivo' });
  tk({ title: 'Chiusura contabilità finale scuola', project: id.scuola, due: d(-22), status: 'fatto', done: d(-21), fase: 'Contabilità lavori' });
  tk({ title: 'Presentare CILA', project: id.vomero, due: d(-40), status: 'fatto', done: d(-40), fase: 'Pratiche e autorizzazioni' });
  // contatti
  const ct = (o) => store.put('contacts', { log: [], demo: true, ...o }).id;
  const C = {
    quartieri: ct({ name: 'Associazione Quartieri Vivi', type: 'associazione', ref: 'Marta (presidente)', email: 'info@esempio.it', geo: 'Napoli', areas: ['needle'], lastContact: d(-9), nextFollow: d(5) }),
    montelago: ct({ name: 'Comune di Montelago', type: 'ente', ref: 'Ufficio tecnico', geo: 'Campania', areas: ['needle', 'dianica'], lastContact: d(-20), nextFollow: d(-2) }),
    lumen: ct({ name: 'Fondazione Lumen', type: 'culturale', ref: 'Direzione progetti', geo: 'Milano', areas: ['needle'], lastContact: d(-15) }),
    impresa: ct({ name: 'Impresa Esempio Srl', type: 'impresa', ref: 'Geom. Neri', phone: '081 000 0000', geo: 'Napoli', areas: ['domotek'], lastContact: d(-3) }),
    bianchi: ct({ name: 'Fam. Bianchi', type: 'privato', geo: 'Napoli', areas: ['dianica'], lastContact: d(-12), nextFollow: d(10) }),
    verdi: ct({ name: 'Studio Tecnico Verdi', type: 'professionista', ref: 'Ing. Verdi', geo: 'Caserta', areas: ['dianica'], notes: 'Partner per strutture e impianti nelle gare' }),
    regione: ct({ name: 'Regione Esempio – Ufficio cultura', type: 'ente', geo: 'Campania', areas: ['needle'], nextFollow: d(1) }),
  };
  void C;
  // opportunità
  const op = (o) => store.put('opps', { links: [], log: [{ id: U.uid(), d: d(-30), t: 'Opportunità individuata' }], demo: true, ...o }).id;
  const bando = op({ name: 'Bando rigenerazione spazi pubblici 2027', kind: 'bando', area: 'needle', ente: 'Regione Esempio – Ufficio cultura', contact: C.regione, amount: 12000, budget: 150000, due: d(9), expected: d(95), stage: 'preparazione', prob: 40, nextAction: 'Chiudere il partenariato con Quartieri Vivi' });
  op({ name: 'Gara di progettazione scuola – Montelago', kind: 'gara', area: 'dianica', ente: 'Comune di Montelago', contact: C.montelago, amount: 18000, budget: 1200000, due: d(25), expected: d(130), stage: 'valutazione', prob: 30, nextAction: 'Verificare requisiti e RTP con Studio Verdi' });
  op({ name: 'Allestimento mostra Fondazione Lumen', kind: 'affidamento', area: 'needle', ente: 'Fondazione Lumen', contact: C.lumen, amount: 5000, expected: d(50), stage: 'inviata', prob: 50, nextAction: 'Sollecitare risposta', nextDate: d(4) });
  op({ name: 'Consulenza impianti bagni hotel', kind: 'preventivo', area: 'domotek', ente: 'Impresa Esempio Srl', contact: C.impresa, amount: 1500, expected: d(30), stage: 'negoziazione', prob: 70, nextAction: 'Rivedere l’offerta' });
  op({ name: 'Festival estivo sul lungolago', kind: 'idea', area: 'needle', amount: 3000, stage: 'individuata', prob: 10 });
  op({ name: 'Workshop di autocostruzione in piazzetta', kind: 'affidamento', area: 'needle', ente: 'Comune di Montelago', contact: C.montelago, amount: 4500, stage: 'acquisita', prob: 100, closed: d(-62), project: id.work });
  op({ name: 'Concorso piazza del porto', kind: 'gara', area: 'dianica', amount: 9000, stage: 'persa', prob: 0, closed: d(-30), lostReason: 'Classificati terzi' });
  for (const k of [-12, -8, -5, -2]) store.put('time', { date: d(k), min: 120, opp: bando, area: 'needle', dev: true, bill: false, note: 'Proposta bando', src: 'manuale', demo: true });
  // obiettivi
  const gl = (o) => store.put('goals', { demo: true, ...o });
  gl({ title: 'Netto mensile totale', metric: 'netto', area: '', period: 'mese', target: 3000 });
  gl({ title: 'Netto mensile NEEDLE', metric: 'netto', area: 'needle', period: 'mese', target: 1500 });
  gl({ title: 'Ore per nuove opportunità', metric: 'ore_dev', area: '', period: 'mese', target: 16 });
  gl({ title: 'Incarichi acquisiti nell’anno', metric: 'valore_acq', area: '', period: 'anno', target: 30000 });
}
