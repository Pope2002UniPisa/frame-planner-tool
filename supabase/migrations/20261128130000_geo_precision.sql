-- Mappa: precisione dichiarata di ogni posizione + reset quando cambia l'indirizzo.
--   geo_precision: 'civico' | 'via' | 'comune' | 'manuale' | 'nessuna' | NULL (mai calcolata / dato storico)
alter table public.end_clients  add column if not exists geo_precision text;
alter table public.leads        add column if not exists geo_precision text;
alter table public.measurements add column if not exists geo_precision text;

do $$ begin
  alter table public.end_clients  add constraint end_clients_geo_precision_chk  check (geo_precision in ('civico','via','comune','manuale','nessuna'));
  alter table public.leads        add constraint leads_geo_precision_chk        check (geo_precision in ('civico','via','comune','manuale','nessuna'));
  alter table public.measurements add constraint measurements_geo_precision_chk check (geo_precision in ('civico','via','comune','manuale','nessuna'));
exception when duplicate_object then null; end $$;

-- Se cambia l'indirizzo la vecchia posizione non vale più: si azzera e la mappa la ricalcola.
create or replace function public.reset_geo_on_address_change()
returns trigger language plpgsql set search_path = public as $$
begin
  if TG_TABLE_NAME = 'measurements' then
    if new.client_address is distinct from old.client_address
       and new.lat is not distinct from old.lat and new.lng is not distinct from old.lng then
      new.lat := null; new.lng := null; new.geocoded_at := null; new.geo_precision := null;
    end if;
  else
    if (new.address is distinct from old.address or new.city is distinct from old.city)
       and new.lat is not distinct from old.lat and new.lng is not distinct from old.lng then
      new.lat := null; new.lng := null; new.geocoded_at := null; new.geo_precision := null;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.reset_geo_on_address_change() from public, anon, authenticated;

drop trigger if exists trg_reset_geo on public.end_clients;
create trigger trg_reset_geo before update on public.end_clients
  for each row execute function public.reset_geo_on_address_change();
drop trigger if exists trg_reset_geo on public.leads;
create trigger trg_reset_geo before update on public.leads
  for each row execute function public.reset_geo_on_address_change();
drop trigger if exists trg_reset_geo on public.measurements;
create trigger trg_reset_geo before update on public.measurements
  for each row execute function public.reset_geo_on_address_change();
