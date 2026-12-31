import { createClient } from "@/lib/supabase/server";
import { todasLasFilas } from "@/lib/todasLasFilas";
import { MovimientoCaso, MovimientoGeneral } from "@/types/database";

// Arma las filas del Libro de movimientos (compartido entre la página
// de Administración y su exportación a CSV) — ver la nota de "libro de
// CAJA" en administracion/page.tsx: solo entra lo efectivamente pagado
// (egresos) o cobrado (cobros), nunca lo devengado.

export interface LibroFiltros {
  caja_id?: string;
  cuenta_contable_id?: string;
  aseguradora_id?: string;
  // Fecha en que se PAGÓ o COBRÓ (es un libro de caja: el filtro principal).
  desde?: string;
  hasta?: string;
  // Fecha del movimiento, como filtro aparte. Solo en los egresos de un caso
  // puede ser distinta de la de pago.
  mov_desde?: string;
  mov_hasta?: string;
  // "desc" = del más nuevo al más antiguo; cualquier otro valor = cronológico.
  orden?: string;
}

export interface FilaLibro {
  key: string;
  fecha: string;
  // Cuándo se pagó (egresos) o se cobró (ingresos); el Libro lo muestra en dos
  // columnas según el tipo. En los egresos de un caso puede ser posterior a
  // `fecha` (la del movimiento); en cobros, anticipos, movimientos generales y
  // transferencias el movimiento ya es el pago o el cobro.
  fechaPago: string | null;
  casoHref: string | null;
  casoLabel: string | null;
  descripcion: string;
  cuentaCodigo: string | null;
  cajaNombre: string | null;
  centroDeCosto: string;
  tipo: "ingreso" | "egreso";
  monto: number;
  // Pata de una transferencia interna entre cajas: mueve plata de una caja
  // a otra sin ser un ingreso ni un egreso del negocio.
  esTransferencia?: boolean;
}

interface MovimientoAdmin extends MovimientoCaso {
  fecha_pago: string | null; // la completa la base al marcarlo pagado (0066)
  caso: {
    numero_siniestro: string;
    aseguradora_id: string;
    aseguradora: { nombre: string } | null;
    vehiculo: { dominio: string } | null;
  };
}

interface CobroAdmin {
  id: string;
  monto: number;
  fecha: string;
  medio_pago: string | null;
  caja_id: string | null;
  cuenta_contable_id: string | null;
  caja: { nombre: string } | null;
  cuenta_contable: { codigo: string } | null;
  factura: {
    caso_id: string;
    tipo_receptor: string;
    caso: {
      numero_siniestro: string;
      aseguradora_id: string;
      aseguradora: { nombre: string } | null;
      vehiculo: { dominio: string } | null;
    };
  };
}

export async function obtenerFilasLibro(filtros: LibroFiltros) {
  const supabase = createClient();

  let query = supabase
    .from("movimientos_caso")
    .select(
      "*, concepto:conceptos_movimiento(*), caja:cajas(*), cuenta_contable:cuentas_contables(*), caso:casos!inner(numero_siniestro, aseguradora_id, aseguradora:aseguradoras(nombre), vehiculo:vehiculos(dominio))"
    )
    .eq("aprobado", true)
    .eq("pagado", true)
    .eq("anulado", false)
    .or("caja_id.not.is.null,cuenta_contable_id.not.is.null")
    .order("fecha_pago", { ascending: true })
    .order("created_at", { ascending: true });

  if (filtros.caja_id) query = query.eq("caja_id", filtros.caja_id);
  if (filtros.cuenta_contable_id) query = query.eq("cuenta_contable_id", filtros.cuenta_contable_id);
  if (filtros.aseguradora_id) query = query.eq("caso.aseguradora_id", filtros.aseguradora_id);
  if (filtros.desde) query = query.gte("fecha_pago", filtros.desde);
  if (filtros.hasta) query = query.lte("fecha_pago", filtros.hasta);
  if (filtros.mov_desde) query = query.gte("fecha", filtros.mov_desde);
  if (filtros.mov_hasta) query = query.lte("fecha", filtros.mov_hasta);

  const { data: movimientosRaw } = await todasLasFilas(query);
  const movimientos = ((movimientosRaw ?? []) as unknown as MovimientoAdmin[]).filter(
    (m) => m.concepto?.tipo === "egreso"
  );

  let queryCobros = supabase
    .from("cobros")
    .select(
      "id, monto, fecha, medio_pago, caja_id, cuenta_contable_id, caja:cajas(nombre), cuenta_contable:cuentas_contables(codigo), factura:facturas!inner(caso_id, tipo_receptor, caso:casos!inner(numero_siniestro, aseguradora_id, aseguradora:aseguradoras(nombre), vehiculo:vehiculos(dominio)))"
    )
    .eq("anulado", false)
    .or("caja_id.not.is.null,cuenta_contable_id.not.is.null")
    .order("fecha", { ascending: true });

  if (filtros.caja_id) queryCobros = queryCobros.eq("caja_id", filtros.caja_id);
  if (filtros.cuenta_contable_id)
    queryCobros = queryCobros.eq("cuenta_contable_id", filtros.cuenta_contable_id);
  if (filtros.aseguradora_id)
    queryCobros = queryCobros.eq("factura.caso.aseguradora_id", filtros.aseguradora_id);
  if (filtros.desde) queryCobros = queryCobros.gte("fecha", filtros.desde);
  if (filtros.hasta) queryCobros = queryCobros.lte("fecha", filtros.hasta);
  // En estos el movimiento ya es el pago o cobro: las dos fechas son la misma.
  if (filtros.mov_desde) queryCobros = queryCobros.gte("fecha", filtros.mov_desde);
  if (filtros.mov_hasta) queryCobros = queryCobros.lte("fecha", filtros.mov_hasta);

  const { data: cobrosRaw } = await todasLasFilas(queryCobros);
  const cobros = (cobrosRaw ?? []) as unknown as CobroAdmin[];

  // Anticipos: plata real recibida por adelantado (no atada todavía a
  // una factura puntual). El "cobro" que se genera al aplicarlos contra
  // una factura no lleva caja propia (no es plata nueva) — la plata
  // real se cuenta acá, una sola vez, al momento de recibirla.
  interface AnticipoAdmin {
    id: string;
    monto: number;
    fecha: string;
    observacion: string | null;
    tipo_receptor: string;
    receptor_id: string;
    caja_id: string | null;
    cuenta_contable_id: string | null;
    caja: { nombre: string } | null;
    cuenta_contable: { codigo: string } | null;
  }

  let queryAnticipos = supabase
    .from("anticipos")
    .select(
      "id, monto, fecha, observacion, tipo_receptor, receptor_id, caja_id, cuenta_contable_id, caja:cajas(nombre), cuenta_contable:cuentas_contables(codigo)"
    )
    .or("caja_id.not.is.null,cuenta_contable_id.not.is.null")
    .order("fecha", { ascending: true });

  if (filtros.caja_id) queryAnticipos = queryAnticipos.eq("caja_id", filtros.caja_id);
  if (filtros.cuenta_contable_id)
    queryAnticipos = queryAnticipos.eq("cuenta_contable_id", filtros.cuenta_contable_id);
  if (filtros.aseguradora_id)
    queryAnticipos = queryAnticipos.eq("tipo_receptor", "compania").eq("receptor_id", filtros.aseguradora_id);
  if (filtros.desde) queryAnticipos = queryAnticipos.gte("fecha", filtros.desde);
  if (filtros.hasta) queryAnticipos = queryAnticipos.lte("fecha", filtros.hasta);
  // En estos el movimiento ya es el pago o cobro: las dos fechas son la misma.
  if (filtros.mov_desde) queryAnticipos = queryAnticipos.gte("fecha", filtros.mov_desde);
  if (filtros.mov_hasta) queryAnticipos = queryAnticipos.lte("fecha", filtros.mov_hasta);

  const { data: anticiposRaw } = await todasLasFilas(queryAnticipos);
  const anticipos = (anticiposRaw ?? []) as unknown as AnticipoAdmin[];

  const receptorIds = { compania: new Set<string>(), desarmadero: new Set<string>() };
  for (const a of anticipos) {
    if (a.tipo_receptor === "compania") receptorIds.compania.add(a.receptor_id);
    else receptorIds.desarmadero.add(a.receptor_id);
  }
  const [{ data: aseguradorasAnt }, { data: desarmaderosAnt }] = await Promise.all([
    receptorIds.compania.size > 0
      ? supabase.from("aseguradoras").select("id, nombre").in("id", Array.from(receptorIds.compania))
      : Promise.resolve({ data: [] as { id: string; nombre: string }[] }),
    receptorIds.desarmadero.size > 0
      ? supabase.from("desarmaderos").select("id, nombre").in("id", Array.from(receptorIds.desarmadero))
      : Promise.resolve({ data: [] as { id: string; nombre: string }[] })
  ]);
  const nombreTercero = (tipo: string, id: string) =>
    (tipo === "compania" ? aseguradorasAnt : desarmaderosAnt)?.find((x) => x.id === id)?.nombre ?? "—";

  let queryGenerales = supabase
    .from("movimientos_generales")
    .select("*, caja:cajas(*), cuenta_contable:cuentas_contables(*)")
    .eq("anulado", false)
    .order("fecha", { ascending: true })
    .order("created_at", { ascending: true });
  if (filtros.caja_id) queryGenerales = queryGenerales.eq("caja_id", filtros.caja_id);
  if (filtros.cuenta_contable_id)
    queryGenerales = queryGenerales.eq("cuenta_contable_id", filtros.cuenta_contable_id);
  if (filtros.desde) queryGenerales = queryGenerales.gte("fecha", filtros.desde);
  if (filtros.hasta) queryGenerales = queryGenerales.lte("fecha", filtros.hasta);
  // En estos el movimiento ya es el pago o cobro: las dos fechas son la misma.
  if (filtros.mov_desde) queryGenerales = queryGenerales.gte("fecha", filtros.mov_desde);
  if (filtros.mov_hasta) queryGenerales = queryGenerales.lte("fecha", filtros.mov_hasta);
  const { data: generalesRaw } = await todasLasFilas(queryGenerales);
  const generales = (generalesRaw ?? []) as unknown as MovimientoGeneral[];

  // Transferencias internas entre cajas: cada una aparece como dos filas, la
  // salida en la caja de origen y la entrada en la de destino, para que el
  // saldo de cada caja del Libro cierre con el de Liquidez y el Cierre
  // mensual. No tienen cuenta contable ni caso, así que con esos filtros
  // puestos no corresponde mostrarlas.
  interface TransferenciaLibro {
    id: string;
    fecha: string;
    monto: number;
    referencia: string | null;
    origen: { id: string; nombre: string } | null;
    destino: { id: string; nombre: string } | null;
  }
  let transferencias: TransferenciaLibro[] = [];
  if (!filtros.cuenta_contable_id && !filtros.aseguradora_id) {
    let queryTransferencias = supabase
      .from("transferencias_internas")
      .select(
        "id, fecha, monto, referencia, origen:cajas!transferencias_internas_caja_origen_id_fkey(id, nombre), destino:cajas!transferencias_internas_caja_destino_id_fkey(id, nombre)"
      )
      .eq("anulado", false)
      .order("fecha", { ascending: true })
      .order("created_at", { ascending: true });
    if (filtros.desde) queryTransferencias = queryTransferencias.gte("fecha", filtros.desde);
    if (filtros.hasta) queryTransferencias = queryTransferencias.lte("fecha", filtros.hasta);
    if (filtros.mov_desde) queryTransferencias = queryTransferencias.gte("fecha", filtros.mov_desde);
    if (filtros.mov_hasta) queryTransferencias = queryTransferencias.lte("fecha", filtros.mov_hasta);
    const { data: transferenciasRaw } = await todasLasFilas(queryTransferencias);
    transferencias = (transferenciasRaw ?? []) as unknown as TransferenciaLibro[];
  }
  const filasTransferencias: FilaLibro[] = transferencias.flatMap((t) => {
    const ref = t.referencia ? ` — ${t.referencia}` : "";
    const filas: FilaLibro[] = [
      {
        key: `transf-sale-${t.id}`,
        fecha: t.fecha,
        fechaPago: t.fecha,
        casoHref: null,
        casoLabel: null,
        descripcion: `Transferencia interna a ${t.destino?.nombre ?? "otra caja"}${ref}`,
        cuentaCodigo: null,
        cajaNombre: t.origen?.nombre ?? null,
        centroDeCosto: "Transferencia interna",
        tipo: "egreso",
        monto: Number(t.monto),
        esTransferencia: true
      },
      {
        key: `transf-entra-${t.id}`,
        fecha: t.fecha,
        fechaPago: t.fecha,
        casoHref: null,
        casoLabel: null,
        descripcion: `Transferencia interna desde ${t.origen?.nombre ?? "otra caja"}${ref}`,
        cuentaCodigo: null,
        cajaNombre: t.destino?.nombre ?? null,
        centroDeCosto: "Transferencia interna",
        tipo: "ingreso",
        monto: Number(t.monto),
        esTransferencia: true
      }
    ];
    // Con filtro de caja se muestra solo la pata que toca esa caja.
    if (!filtros.caja_id) return filas;
    return [
      ...(t.origen?.id === filtros.caja_id ? [filas[0]] : []),
      ...(t.destino?.id === filtros.caja_id ? [filas[1]] : [])
    ];
  });

  const filasCaso: FilaLibro[] = movimientos.map((m) => ({
    key: `caso-${m.id}`,
    fecha: m.fecha,
    fechaPago: m.fecha_pago ?? null,
    casoHref: `/casos/${m.caso_id}`,
    casoLabel: m.caso?.vehiculo?.dominio ?? m.caso?.numero_siniestro ?? "—",
    descripcion: m.concepto?.nombre ?? "—",
    cuentaCodigo: m.cuenta_contable?.codigo ?? null,
    cajaNombre: m.caja?.nombre ?? null,
    centroDeCosto: m.caso?.aseguradora?.nombre ?? "—",
    tipo: "egreso",
    monto: m.monto
  }));
  const filasCobros: FilaLibro[] = cobros.map((c) => ({
    key: `cobro-${c.id}`,
    fecha: c.fecha,
    fechaPago: c.fecha,
    casoHref: `/casos/${c.factura.caso_id}`,
    casoLabel: c.factura.caso?.vehiculo?.dominio ?? c.factura.caso?.numero_siniestro ?? "—",
    descripcion: `Cobro${c.factura.tipo_receptor === "desarmadero" ? " (desarmadero)" : " (compañía)"}${
      c.medio_pago ? ` — ${c.medio_pago}` : ""
    }`,
    cuentaCodigo: c.cuenta_contable?.codigo ?? null,
    cajaNombre: c.caja?.nombre ?? null,
    centroDeCosto: c.factura.caso?.aseguradora?.nombre ?? "—",
    tipo: "ingreso",
    monto: c.monto
  }));
  const filasAnticipos: FilaLibro[] = anticipos.map((a) => ({
    key: `anticipo-${a.id}`,
    fecha: a.fecha,
    fechaPago: a.fecha,
    casoHref: null,
    casoLabel: null,
    descripcion: `Anticipo recibido${a.observacion ? ` — ${a.observacion}` : ""}`,
    cuentaCodigo: a.cuenta_contable?.codigo ?? null,
    cajaNombre: a.caja?.nombre ?? null,
    centroDeCosto: nombreTercero(a.tipo_receptor, a.receptor_id),
    tipo: "ingreso",
    monto: a.monto
  }));
  const filasGenerales: FilaLibro[] = filtros.aseguradora_id
    ? []
    : generales.map((m) => ({
        key: `general-${m.id}`,
        fecha: m.fecha,
        fechaPago: m.fecha,
        casoHref: null,
        casoLabel: null,
        descripcion: m.descripcion,
        cuentaCodigo: m.cuenta_contable?.codigo ?? null,
        cajaNombre: m.caja?.nombre ?? null,
        centroDeCosto: "Administración general",
        tipo: m.tipo,
        monto: m.monto
      }));

  const filasUnificadas = [...filasCaso, ...filasCobros, ...filasAnticipos, ...filasGenerales, ...filasTransferencias].sort(
    // Orden de caja: por fecha de pago o cobro (la del movimiento desempata).
    (a, b) => (a.fechaPago ?? a.fecha).localeCompare(b.fechaPago ?? b.fecha) || a.fecha.localeCompare(b.fecha)
  );

  let saldo = 0;
  const filas = filasUnificadas.map((f) => {
    const importe = f.tipo === "egreso" ? -f.monto : f.monto;
    saldo += importe;
    return { f, importe, saldo };
  });

  // Sin filtrar por caja, las transferencias se compensan (sale de una,
  // entra a otra) y solo inflarían los totales — se dejan afuera.
  const paraTotales = filtros.caja_id ? filasUnificadas : filasUnificadas.filter((f) => !f.esTransferencia);
  const entradas = paraTotales.filter((f) => f.tipo === "ingreso").reduce((a, f) => a + f.monto, 0);
  const salidas = paraTotales.filter((f) => f.tipo === "egreso").reduce((a, f) => a + f.monto, 0);

  // El saldo acumulado se calcula siempre en orden cronológico; si se pide
  // el orden inverso solo se da vuelta la lista (cada fila conserva su saldo).
  if (filtros.orden === "desc") {
    filasUnificadas.reverse();
    filas.reverse();
  }

  return { filasUnificadas, filas, entradas, salidas };
}
