-- Storico stati: si può scrivere solo per le PROPRIE misurazioni (prima bastava essere loggati).
drop policy if exists "Authenticated users can insert status history" on public.status_history;
create policy "Users insert status history for own measurements"
  on public.status_history for insert to authenticated
  with check (exists (
    select 1 from public.measurements m
    where m.id = status_history.measurement_id and m.user_id = (select auth.uid())
  ));

-- Security Advisor: search_path fisso.
alter function public.set_updated_at() set search_path = public;
