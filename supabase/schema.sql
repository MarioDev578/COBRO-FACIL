-- ============================================================
-- CobroFácil — acceso backend (CORRE ESTO EN SQL EDITOR)
-- Dashboard Supabase → SQL Editor → New query → pegar → Run
-- ============================================================
-- Las tablas clientes y movimientos YA existen en tu proyecto.
-- Este script habilita el acceso de usuarios LOGUEADOS (authenticated)
-- y configura los ajustes de cuenta. Es idempotente: puedes correrlo
-- varias veces sin romper nada.

alter table public.clientes enable row level security;
alter table public.movimientos enable row level security;
create table if not exists public.reinicios_cuenta (
  cliente_id text not null,
  created_at timestamptz not null default now()
);
create index if not exists reinicios_cuenta_cliente_fecha_idx
  on public.reinicios_cuenta (cliente_id, created_at desc);
alter table public.reinicios_cuenta enable row level security;

drop policy if exists "auth_all_clientes" on public.clientes;
create policy "auth_all_clientes"
  on public.clientes
  for all
  to authenticated
  using (true)
  with check (true);

drop policy if exists "auth_all_movimientos" on public.movimientos;
create policy "auth_all_movimientos"
  on public.movimientos
  for all
  to authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.clientes to authenticated;
grant select, insert, update, delete on public.movimientos to authenticated;

drop policy if exists "auth_all_reinicios_cuenta" on public.reinicios_cuenta;
create policy "auth_all_reinicios_cuenta"
  on public.reinicios_cuenta
  for all
  to authenticated
  using (true)
  with check (true);

grant select, insert, update, delete on public.reinicios_cuenta to authenticated;

-- La app necesita leer tu negocio (clientes.negocio_id es obligatorio).
alter table public.negocios enable row level security;

drop policy if exists "auth_read_negocios" on public.negocios;
create policy "auth_read_negocios"
  on public.negocios
  for select
  to authenticated
  using (true);

grant select on public.negocios to authenticated;

-- Días de crédito por cliente (opcional, ej. 15).
-- El plazo de crédito de una cuenta empieza con su primer movimiento
-- y vuelve a empezar después de registrar un ajuste a cero.
alter table public.clientes
  add column if not exists dias_credito integer;

-- Código de consulta del cliente: se conserva como texto para admitir ceros iniciales.
alter table public.clientes
  add column if not exists pin_usuario text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.clientes'::regclass
      and conname = 'clientes_pin_usuario_formato'
  ) then
    alter table public.clientes
      add constraint clientes_pin_usuario_formato
      check (pin_usuario is null or pin_usuario ~ '^[0-9]{4}$');
  end if;
end;
$$;

create unique index if not exists clientes_pin_usuario_unico
  on public.clientes (pin_usuario)
  where pin_usuario is not null;

create table if not exists public.consultas_pin_rate_limit (
  rate_key text primary key,
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);
alter table public.consultas_pin_rate_limit enable row level security;
revoke all on table public.consultas_pin_rate_limit from public, anon, authenticated;
grant all on table public.consultas_pin_rate_limit to service_role;

create or replace function public.registrar_intento_consulta_pin(
  p_ip_key text,
  p_pin_key text
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  ahora timestamptz := clock_timestamp();
  intentos_ip integer;
  intentos_pin integer;
begin
  if length(p_ip_key) <> 64 or length(p_pin_key) <> 64 then
    raise exception 'invalid rate-limit key';
  end if;

  insert into public.consultas_pin_rate_limit as limites
    (rate_key, window_started_at, attempts)
  values ('ip:' || p_ip_key, date_trunc('hour', ahora), 1)
  on conflict (rate_key) do update
    set attempts = case
      when limites.window_started_at < date_trunc('hour', ahora) then 1
      else limites.attempts + 1
    end,
    window_started_at = case
      when limites.window_started_at < date_trunc('hour', ahora) then date_trunc('hour', ahora)
      else limites.window_started_at
    end
  returning attempts into intentos_ip;

  insert into public.consultas_pin_rate_limit as limites
    (rate_key, window_started_at, attempts)
  values ('pin:' || p_pin_key, date_trunc('hour', ahora), 1)
  on conflict (rate_key) do update
    set attempts = case
      when limites.window_started_at < date_trunc('hour', ahora) then 1
      else limites.attempts + 1
    end,
    window_started_at = case
      when limites.window_started_at < date_trunc('hour', ahora) then date_trunc('hour', ahora)
      else limites.window_started_at
    end
  returning attempts into intentos_pin;

  return intentos_ip <= 60 and intentos_pin <= 30;
end;
$$;

revoke all on function public.registrar_intento_consulta_pin(text, text) from public, anon, authenticated;
grant execute on function public.registrar_intento_consulta_pin(text, text) to service_role;

-- ------------------------------------------------------------
-- Modo sin conexión y sincronización entre dispositivos
-- ------------------------------------------------------------
-- id_local: identificador que el teléfono le pone a cada movimiento hecho
-- sin conexión. Evita duplicados si la subida se reintenta.
alter table public.movimientos
  add column if not exists id_local text;

create unique index if not exists movimientos_id_local_unico
  on public.movimientos (id_local);

-- Índice para descargar solo los movimientos nuevos (más rápido).
create index if not exists movimientos_created_at_idx
  on public.movimientos (created_at);

-- Tiempo real: avisa a los demás dispositivos cuando algo cambia.
do $$
declare
  t text;
begin
  foreach t in array array['movimientos', 'clientes', 'reinicios_cuenta'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- NOTA: las tablas no tienen columna user_id, así que todos los
-- usuarios logueados ven los mismos datos (ideal para uso personal).
-- Si luego quieres separar por usuario, agrégala y avísame.
