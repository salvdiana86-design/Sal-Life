# Studio · Gestionale

Web app gestionale di Salvatore Diana per le tre aree NEEDLE, DOMOTEK e DIANICA (che comprende i servizi di architettura).
Si installa su iPhone e PC come app e funziona anche offline.

**Fase 1:** dashboard, progetti e commesse, attività e scadenze, controllo economico, gestione del tempo e impostazioni.

## Rapporto con Netto

Questa cartella è indipendente da Netto (`dipendente/` e `pro/`): non ne modifica file né dati.

- **Accesso**: usa lo stesso account della sincronizzazione di Netto. Quando esci dal gestionale, chiude solo la propria sessione.
- **Lettura da Netto Pro**: legge il vault cifrato di Netto Pro, solo in lettura, per mostrare fatture, incassi e spese della P.IVA.
- **Dati del gestionale**: il gestionale salva i propri dati cifrati in un record separato, `app = studio-gestionale`.
- **Cifratura**: la stessa di Netto, AES-GCM 256 con chiave derivata con PBKDF2 a 310.000 iterazioni. La password non lascia il dispositivo.

## Struttura

Non serve nessuna compilazione: i file pubblicati sono i sorgenti.

- `index.html`, `manifest.webmanifest`, `sw.js`: pagina, installazione e funzionamento offline.
- `css/app.css`: stile.
- `js/util.js`, `store.js`, `calc.js`: utilità, archivio locale (IndexedDB) e calcoli economici e di tempo.
- `js/sync.js`, `netto.js`: sincronizzazione cifrata e lettura di Netto Pro.
- `js/gcal.js`: Google Calendar, con lettura dei calendari e scrittura nel solo calendario "Studio – Gestionale".
- `js/io.js`: esportazione in Excel, CSV e formato Notion, importazione CSV (anche da Notion) e backup.
- `js/views/*`: le sezioni dell'app.
- `vendor/`: supabase-js 2.120.0 e SheetJS 0.18.5, copiati qui così l'app funziona anche offline.

Per pubblicare un aggiornamento, alza `VERSION` in `sw.js` e in `js/app.js`.
