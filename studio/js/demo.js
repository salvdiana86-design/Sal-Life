// Dati di esempio, tutti segnati con demo:true e rimovibili in un tocco. Nomi e importi inventati.
import * as store from './store.js';
import * as U from './util.js';

export function hasDemo() {
  const st = store.state();
  return ['projects', 'tasks', 'moves', 'time'].some((c) => Object.values(st[c]).some((r) => r.demo));
}
export function removeDemo() {
  const st = store.state();
  const pairs = [];
  for (const c of ['projects', 'tasks', 'moves', 'time']) for (const r of Object.values(st[c])) if (r.demo) pairs.push([c, r.id]);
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
  // fatture e incassi
  const bill = (k, pct, issued, paidAfter, num) => {
    const p = P.find((x) => x.k === k);
    const amount = Math.round(p.fee * pct);
    mv({ type: 'fattura', date: d(issued), number: `${num}/2026`, amount, client: p.client, project: id[k], due: d(issued + 30), paid: paidAfter === null ? '' : d(issued + paidAfter) });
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
  mv({ type: 'spesa', date: U.addMonths(U.startOfMonth(t), -11), amount: 49, cat: 'Software e abbonamenti', label: 'Licenza software CAD', rec: 'm' });
  mv({ type: 'spesa', date: U.addMonths(U.startOfMonth(t), -10), amount: 320, cat: 'Ordine e assicurazione', label: 'Polizza RC professionale', rec: 'y' });
  mv({ type: 'spesa', date: d(-70), amount: 900, cat: 'Collaboratori', label: 'Grafica identità festival', project: id.fest });
  mv({ type: 'spesa', date: d(-35), amount: 640, cat: 'Costi diretti di progetto', label: 'Materiali workshop', project: id.work });
  mv({ type: 'spesa', date: d(-28), amount: 180, cat: 'Spostamenti e trasferte', label: 'Treno Roma – sopralluogo', project: id.hotel });
  mv({ type: 'spesa', date: d(-12), amount: 350, cat: 'Collaboratori', label: 'Rilievo laser scanner', project: id.vomero });
  mv({ type: 'spesa', date: d(-50), amount: 1200, cat: 'Contributi Inarcassa', label: 'Acconto contributi' });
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
}
