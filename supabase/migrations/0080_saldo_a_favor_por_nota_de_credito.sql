-- ==========================================================
-- 0080 — Saldo a favor del cliente por nota de crédito
-- ==========================================================
-- Cuando una nota de crédito deja una factura ya cobrada con plata de más, ese
-- importe queda como saldo a favor del cliente, pendiente de imputar a otra
-- factura. Se guarda como un anticipo SIN caja (no es plata nueva: ya entró con
-- el cobro), atado a la factura que lo generó.

alter table public.anticipos
  add column if not exists factura_origen_id uuid references public.facturas(id) on delete set null;

create unique index if not exists anticipos_factura_origen_uniq
  on public.anticipos (factura_origen_id)
  where factura_origen_id is not null;

-- Facturas que hoy ya están en esa situación.
insert into public.anticipos
  (tipo_receptor, receptor_id, monto, saldo_disponible, fecha, observacion, factura_origen_id)
select
  t.tipo_receptor,
  t.receptor_id,
  t.devolver,
  t.devolver,
  t.fecha_nota,
  'Saldo a favor por nota de crédito — Factura N° ' || t.numero_factura,
  t.id
from (
  select
    f.id,
    f.numero_factura,
    f.tipo_receptor,
    f.receptor_id,
    n.fecha_nota,
    round(greatest(c.cobrado - greatest(f.monto_total - n.notas, 0), 0), 2) as devolver
  from public.facturas f
  cross join lateral (
    select coalesce(sum(monto), 0) as cobrado
    from public.cobros where factura_id = f.id and not anulado
  ) c
  cross join lateral (
    select coalesce(sum(monto), 0) as notas, max(fecha) as fecha_nota
    from public.notas_credito where factura_id = f.id and not anulado
  ) n
  where n.notas > 0
) t
where t.devolver > 0
  and not exists (select 1 from public.anticipos a where a.factura_origen_id = t.id);
