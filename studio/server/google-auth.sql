-- Regia Pro · tabella per l'accesso Google permanente (funzione «google-auth»).
-- Da eseguire una volta in Supabase › SQL Editor. Non tocca le tabelle esistenti (vaults, Netto).
-- Una riga per utente: il refresh token di Google cifrato (AES-GCM) dalla funzione.
-- RLS attiva e nessuna policy: dal browser non si legge né si scrive; solo la funzione, con la chiave di servizio.

create table if not exists public.regia_google_tokens (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_enc text not null,
  iv text not null,
  scope text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table public.regia_google_tokens enable row level security;
revoke all on table public.regia_google_tokens from anon, authenticated;

comment on table public.regia_google_tokens is 'Regia Pro: refresh token Google cifrati, accessibili solo dalla funzione google-auth';
