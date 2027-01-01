# Regia Pro · accesso Google permanente

Senza server, Google dà a Regia un permesso che dura un'ora. La funzione Supabase `google-auth` conserva cifrato il permesso di lunga durata e dà a Regia un permesso nuovo quando serve: ti colleghi una volta sola.

- Gratuita: piano gratuito di Supabase, nessuna API a pagamento.
- Il permesso di lunga durata non arriva mai sul dispositivo. La tabella `regia_google_tokens` ha RLS attiva e nessuna policy: la legge solo la funzione.
- Non tocca `vaults` né Netto.
- Si disattiva da Regia (Impostazioni › Google › Disattiva) o da myaccount.google.com › Sicurezza › App di terze parti.

## Installazione (una volta)

1. **Tabella**: Supabase › SQL Editor › incolla ed esegui `google-auth.sql`.
2. **Funzione**: Supabase › Edge Functions › Deploy a new function › Via Editor. Nome `google-auth`, incolla `google-auth/index.ts`, Deploy. Lascia attiva la verifica del JWT.
3. **Segreti**: Edge Functions › Secrets:
   - `GOOGLE_CLIENT_ID`: lo stesso ID client di Regia (Impostazioni › Google).
   - `GOOGLE_CLIENT_SECRET`: Google Cloud › API e servizi › Credenziali › il client web di Regia › *Add secret*, poi copialo.
   - Facoltativi: `ALLOWED_EMAILS` (la tua email, per accettare solo il tuo account), `TOKEN_ENC_KEY` (chiave di cifratura dedicata; senza, la si ricava dalla chiave di servizio di Supabase).
4. **Regia**: Impostazioni › Google › Accesso permanente › **Attiva**. Si apre una sola finestra di Google.

