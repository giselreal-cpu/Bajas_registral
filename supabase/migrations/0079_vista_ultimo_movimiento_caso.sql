-- ==========================================================
-- 0079 — Último movimiento por caso (Panel más rápido)
-- ==========================================================
-- El Panel calculaba los "días sin movimiento" trayendo TODA la bitácora y
-- TODO el historial de cambios (miles de filas, paginadas de a 1000 y en
-- serie) solo para quedarse con la fecha más reciente de cada caso. Esta vista
-- devuelve una sola fila por caso, así el Panel hace una consulta liviana en
-- vez de ~16 pedidos en cadena.
--
-- Dos columnas, como las usa el Panel:
--   ultimo_movimiento_ts    = lo más nuevo entre created_at de la bitácora y del
--                             historial de cambios (momento exacto)
--   ultimo_movimiento_fecha = lo más nuevo entre fecha_inicio y fecha_fin de los
--                             eventos (solo fecha)
--
-- security_invoker: la vista respeta las políticas de acceso (RLS) de quien la
-- consulta, igual que consultar las tablas directamente.

create or replace view public.vista_ultimo_movimiento_caso
with (security_invoker = true) as
select
  c.id as caso_id,
  greatest(
    (select max(b.created_at) from public.bitacora b where b.caso_id = c.id),
    (select max(h.created_at) from public.historial_cambios h where h.caso_id = c.id)
  ) as ultimo_movimiento_ts,
  (
    select max(f)
    from (
      select b.fecha_inicio as f from public.bitacora b where b.caso_id = c.id
      union all
      select b.fecha_fin as f from public.bitacora b where b.caso_id = c.id
    ) fechas
  ) as ultimo_movimiento_fecha
from public.casos c;

-- Permisos de las vistas nuevas (ver CLAUDE.md): sin acceso a anon.
grant select on public.vista_ultimo_movimiento_caso to authenticated;
grant select on public.vista_ultimo_movimiento_caso to service_role;

-- Índices para las consultas del Panel y los listados (hoy las tablas son
-- chicas, pero estos filtros se repiten en cada carga y crecen con la cartera).
create index if not exists idx_bitacora_tipo_evento_completado on public.bitacora (tipo_evento, completado);
create index if not exists idx_historial_caso_created on public.historial_cambios (caso_id, created_at desc);
create index if not exists idx_casos_fecha_ingreso on public.casos (fecha_ingreso);
create index if not exists idx_casos_tipo_baja on public.casos (tipo_baja_id);
create index if not exists idx_casos_desarmadero on public.casos (desarmadero_id);
create index if not exists idx_casos_gestor on public.casos (gestor_id);
create index if not exists idx_casos_tramitador on public.casos (tramitador_id);
