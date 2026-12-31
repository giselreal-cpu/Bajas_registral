-- ==========================================================
-- 0081 — Cuándo entra un caso en el resultado del mes
-- ==========================================================
-- Hasta ahora un caso contaba en el Cierre mensual recién el mes en que se
-- cerraba. Desde diciembre 2026 entra en el mes en que se envía la
-- documentación a la compañía, si ya tiene la factura al desarmadero y los
-- honorarios del gestor, aunque se cierre después.
-- Solo cambia la vista; no se modifica ningún dato. Para volver atrás, ejecutar
-- de nuevo la vista v_comprobantes de la migración 0070.

create or replace view v_comprobantes with (security_invoker = true) as
with hitos as (
  -- Los tres pasos que dejan el trámite hecho: documentación enviada a la
  -- compañía, factura al desarmadero generada y, si el caso tiene gestor, sus
  -- honorarios cargados.
  select
    c.id as caso_id,
    c.fecha_cierre,
    c.anulado,
    c.gestor_id,
    (select min(coalesce(b.fecha_fin, b.fecha_inicio))
       from bitacora b
      where b.caso_id = c.id and b.completado and b.tipo_evento = 'Envío de documentación Cía') as fecha_docs,
    (select min(f.fecha_emision)
       from facturas f
      where f.caso_id = c.id and f.tipo_receptor = 'desarmadero') as fecha_factura,
    (select min(m.fecha)
       from movimientos_caso m
       join conceptos_movimiento cm on cm.id = m.concepto_id
      where m.caso_id = c.id and m.aprobado and not m.anulado and cm.nombre = 'Honorarios por Gestoría') as fecha_gestoria
  from casos c
),
devengo_caso as (
  -- En qué fecha entra el caso en el resultado. Solo se adelanta al cierre si la
  -- documentación se envió desde el 01/12/2026: lo anterior no se arrastra, se
  -- sigue contando al cerrarse. Cada caso se cuenta una sola vez.
  select
    caso_id,
    case
      when anulado or fecha_docs is null or fecha_docs < date '2026-12-01' then fecha_cierre
      when fecha_factura is null or (gestor_id is not null and fecha_gestoria is null) then fecha_cierre
      when fecha_cierre < date '2026-12-01' then fecha_cierre
      else least(fecha_cierre, greatest(fecha_docs, fecha_factura, coalesce(fecha_gestoria, fecha_docs)))
    end as fecha
  from hitos
)
select
  'fac:' || f.id::text as comprobante_id,
  'factura'::text as origen,
  f.id as origen_id,
  'ingreso'::text as tipo,
  f.caso_id,
  c.aseguradora_id,
  f.tipo_receptor as contraparte_tipo,
  f.receptor_id as contraparte_id,
  coalesce(a.nombre, d.nombre) as contraparte_nombre,
  coalesce(agg.categorias, 'Facturación') as categoria,
  'Factura interna'::text as tipo_comprobante,
  f.numero_factura::text as numero,
  coalesce(dv.fecha, f.fecha_emision) as fecha_devengo,
  f.fecha_vencimiento,
  'ARS'::text as moneda,
  f.monto_total as monto_total,
  coalesce(agg.neto, f.monto_total) as monto_neto,
  f.monto_total - coalesce(agg.neto, f.monto_total) as iva,
  f.retenciones as retenciones,
  false as anulado,
  (dv.fecha is null) as caso_abierto,
  f.forma_pago,
  null::uuid as caja_prevista_id,
  false as factura_a
from facturas f
join casos c on c.id = f.caso_id
left join devengo_caso dv on dv.caso_id = c.id
left join aseguradoras a on f.tipo_receptor = 'compania' and a.id = f.receptor_id
left join desarmaderos d on f.tipo_receptor = 'desarmadero' and d.id = f.receptor_id
left join lateral (
  select
    round(sum(m.monto / (1 + coalesce(m.iva_alicuota, 21) / 100)), 2) as neto,
    string_agg(distinct cm.nombre, ', ') as categorias
  from movimientos_caso m
  join conceptos_movimiento cm on cm.id = m.concepto_id
  where m.factura_id = f.id and not m.anulado
) agg on true

union all

select
  'mov:' || m.id::text,
  'movimiento_caso',
  m.id,
  'egreso',
  m.caso_id,
  c.aseguradora_id,
  null,
  null,
  null,
  cm.nombre,
  'Gasto de caso',
  null,
  coalesce(dv.fecha, m.fecha),
  null,
  m.moneda,
  m.monto,
  round(m.monto / (1 + coalesce(m.iva_alicuota, 21) / 100), 2),
  m.monto - round(m.monto / (1 + coalesce(m.iva_alicuota, 21) / 100), 2),
  m.retenciones,
  m.anulado,
  (dv.fecha is null),
  null,
  m.caja_id,
  m.factura_a
from movimientos_caso m
join conceptos_movimiento cm on cm.id = m.concepto_id and cm.tipo = 'egreso'
join casos c on c.id = m.caso_id
left join devengo_caso dv on dv.caso_id = c.id
where m.aprobado

union all

select
  'gen:' || g.id::text,
  'movimiento_general',
  g.id,
  g.tipo,
  null,
  null,
  null,
  null,
  null,
  coalesce(cc.nombre, 'Movimiento general'),
  'Movimiento general',
  null,
  g.fecha,
  null,
  g.moneda,
  g.monto,
  round(g.monto / (1 + g.iva_alicuota / 100), 2),
  g.monto - round(g.monto / (1 + g.iva_alicuota / 100), 2),
  g.retenciones,
  g.anulado,
  false,
  null,
  g.caja_id,
  g.factura_a
from movimientos_generales g
left join cuentas_contables cc on cc.id = g.cuenta_contable_id

union all

select
  'ing:' || m.id::text,
  'movimiento_ingreso',
  m.id,
  'ingreso',
  m.caso_id,
  c.aseguradora_id,
  null,
  null,
  null,
  cm.nombre,
  'Ingreso sin facturar',
  null,
  coalesce(dv.fecha, m.fecha),
  null,
  m.moneda,
  m.monto,
  round(m.monto / (1 + coalesce(m.iva_alicuota, 21) / 100), 2),
  m.monto - round(m.monto / (1 + coalesce(m.iva_alicuota, 21) / 100), 2),
  m.retenciones,
  m.anulado,
  (dv.fecha is null),
  null,
  null,
  false
from movimientos_caso m
join conceptos_movimiento cm on cm.id = m.concepto_id and cm.tipo = 'ingreso'
join casos c on c.id = m.caso_id
left join devengo_caso dv on dv.caso_id = c.id
where m.aprobado and m.factura_id is null;
