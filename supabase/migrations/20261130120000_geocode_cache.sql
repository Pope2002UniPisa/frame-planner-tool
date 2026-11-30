-- Cache condivisa del geocoding (indirizzo normalizzato → coordinate + precisione).
-- Letta/scritta SOLO dall'edge function geocode-address con la chiave di servizio:
-- RLS attiva e nessuna policy → nessun accesso dal browser. Contiene solo indirizzi
-- normalizzati e coordinate, nessun nome o dato del cliente.
create table if not exists public.geocode_cache (
  key text primary key,
  lat double precision,
  lng double precision,
  precision text not null check (precision in ('civico', 'via', 'comune', 'nessuna')),
  provider text,
  updated_at timestamptz not null default now()
);

alter table public.geocode_cache enable row level security;
revoke all on public.geocode_cache from anon, authenticated;
