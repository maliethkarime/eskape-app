-- Eskape: base de datos en la nube (Supabase).
-- Pega todo esto en Supabase > SQL Editor > New query y pulsa "Run". Solo se hace una vez.

create table if not exists public.records (
  id   text primary key,
  t    text not null,          -- tabla lógica: orders, prods, users, movs, turnos...
  data jsonb not null,         -- el registro completo
  upd  bigint not null,        -- hora del cambio en el equipo (ms)
  del  smallint not null default 0,
  dev  text,
  seq  bigint                  -- orden de llegada al servidor, para descargar solo lo nuevo
);
create sequence if not exists public.records_seq;
create index if not exists records_seq_idx on public.records (seq);

-- Gana el cambio más reciente; cada escritura recibe un número de secuencia nuevo.
create or replace function public.records_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.upd < old.upd then
    return null;                -- llegó un cambio viejo: se ignora
  end if;
  new.seq := nextval('public.records_seq');
  return new;
end $$;
drop trigger if exists records_guard on public.records;
create trigger records_guard before insert or update on public.records
for each row execute function public.records_guard();

-- Solo usuarios con sesión iniciada (las cuentas que tú crees) pueden leer y escribir.
alter table public.records enable row level security;
drop policy if exists "solo cuentas del restaurante" on public.records;
create policy "solo cuentas del restaurante" on public.records
  for all to authenticated using (true) with check (true);
grant select, insert, update on public.records to authenticated;
grant usage, select on sequence public.records_seq to authenticated;
