import { createClient } from "@/lib/supabase/server";
import { Caso, ESTADOS } from "@/types/database";
import { EVENTO_CARGA_RUDAC, TIPOS_EVENTO, TIPO_BAJA_SOLO_INFORMES, esBajaPorRobo } from "@/lib/eventosBitacora";
import { SIN_DESARMADERO } from "@/lib/desarmaderoFiltro";
import { obtenerIdsAnulados } from "@/lib/anulacion";
import { diasHabilesTranscurridos } from "@/lib/feriados";
import { netoCobrado } from "@/lib/saldoFactura";
import type { SupabaseClient } from "@supabase/supabase-js";
import { horasHabilesTranscurridas } from "@/lib/fechas";

// Toda la data del Panel de control (`/panel`) y de su página de
// detalle (`/panel/detalle`) sale de acá — mismas queries, mismos
// filtros (compañía/mes/tipo de baja), para que ambas páginas queden
// consistentes entre sí. El Panel muestra resúmenes/promedios; la
// página de detalle expande cada uno en listas completas de casos
// (mismo patrón que "Rentabilidad" en el detalle de un caso vs. su
// página `/casos/[id]/rentabilidad`).

export interface PanelFiltros {
  aseguradora_id?: string;
  mes?: string;
  tipo_baja_id?: string;
  tramitador_id?: string;
  // Responsable interno del caso (usuario que lo lleva). Solo se ofrece a
  // administrador/operador: separa los casos de cada persona.
  responsable_id?: string;
  // id de un desarmadero, o "sin_asignar" para los casos sin desarmadero.
  desarmadero_id?: string;
}

interface VencimientoRow {
  id: string;
  caso_id: string;
  tipo_evento: string;
  fecha_fin: string | null;
  completado: boolean;
  caso: {
    numero_siniestro: string;
    estado: string;
    asegurado: { nombre: string } | null;
    responsable: { nombre: string } | null;
  } | null;
}

export interface CasoResumen {
  id: string;
  estado: string;
  numero_siniestro: string;
  created_at: string;
  gestor_id: string | null;
  desarmadero_id?: string | null;
  gestor: { nombre: string } | null;
  asegurado: { nombre: string } | null;
  responsable: { nombre: string } | null;
  vehiculo: { dominio: string; marca: string | null; modelo: string | null } | null;
}

export interface EventoIncompletoRow {
  casoId: string;
  numeroSiniestro: string;
  dominio: string;
  estado: string;
}

export interface PendienteRudacRow {
  casoId: string;
  dominio: string;
  vehiculo: string;
  desarmadero: string;
  responsable: string | null;
  desde: string;
  dias: number; // días hábiles desde el aviso
}

export interface EncuestaRow {
  id: string;
  token: string;
  calificacion_contacto: number | null;
  calificacion_traslado: number | null;
  calificacion_gestoria: number | null;
  comentario: string | null;
  respondida: boolean;
  recordatorio_enviado: boolean;
  ultimo_contacto_at: string;
  created_at: string;
  caso: {
    id: string;
    numero_siniestro: string;
    vehiculo: { dominio: string } | null;
    asegurado: { nombre: string; telefono: string | null } | null;
  } | null;
}

export interface ResumenMes {
  mes: string;
  autosCerrados: number;
  gananciaNeta: number;
  cobradoDesarmadero: number;
  facturado: number;
}

export interface ItemAtencion {
  key: string;
  casoId: string;
  numero: string;
  detalle: string;
  meta: string;
  badgeTexto: string;
  badgeClase: string;
  prioridad: number;
}

// Días HÁBILES (sin sábados, domingos ni feriados argentinos) sin movimiento
// a partir de los cuales un caso aparece como "sin movimiento".
const DIAS_SIN_MOVIMIENTO = 3;

export const promedio = (valores: number[]) =>
  valores.length === 0
    ? null
    : Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10;

function diasEntre(desde: string, hasta: string) {
  return Math.round((new Date(hasta).getTime() - new Date(desde).getTime()) / (1000 * 60 * 60 * 24));
}

export const nombreMes = (mesKey: string) => {
  const [anio, mes] = mesKey.split("-").map(Number);
  const texto = new Date(anio, mes - 1, 1).toLocaleDateString("es-AR", {
    month: "long",
    year: "numeric"
  });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
};

// PostgREST corta cada consulta en 1000 filas: bitácora e historial ya lo
// superan, y al quedar afuera las filas más nuevas de algunos casos, el
// panel los daba por "sin movimiento". Se pide por páginas hasta traerlo todo.
async function traerTodo<T>(
  pagina: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null }>
): Promise<T[]> {
  const TAM = 1000;
  const todo: T[] = [];
  for (let desde = 0; ; desde += TAM) {
    const { data } = await pagina(desde, desde + TAM - 1);
    todo.push(...(data ?? []));
    if (!data || data.length < TAM) break;
  }
  return todo;
}

// Consulta por lista de ids en lotes y en paralelo: con cientos de casos, un
// único `.in("caso_id", [...])` arma una dirección tan larga que el servidor
// la rechaza (y el Panel dejaría de cargar al crecer la cartera).
export const IDS_POR_LOTE = 150;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function porLotes<T = any>(
  ids: string[],
  consulta: (lote: string[]) => PromiseLike<{ data: T[] | null }>
): Promise<{ data: T[] }> {
  if (ids.length === 0) return { data: [] };
  const lotes: string[][] = [];
  for (let i = 0; i < ids.length; i += IDS_POR_LOTE) lotes.push(ids.slice(i, i + IDS_POR_LOTE));
  const respuestas = await Promise.all(lotes.map((lote) => consulta(lote)));
  return { data: respuestas.flatMap((r) => r.data ?? []) };
}

export async function obtenerDatosPanel(filtros: PanelFiltros) {
  const supabase = createClient();

  let casosQuery = supabase
    .from("casos")
    .select(
      "id, estado, numero_siniestro, created_at, fecha_ingreso, aseguradora_id, tipo_baja_id, gestor_id, desarmadero_id, gestor:gestores(nombre), asegurado:asegurados(nombre), responsable:usuarios!responsable_id(nombre), vehiculo:vehiculos(dominio, marca, modelo)"
    );

  if (filtros.aseguradora_id) {
    casosQuery = casosQuery.eq("aseguradora_id", filtros.aseguradora_id);
  }
  if (filtros.tipo_baja_id) {
    casosQuery = casosQuery.eq("tipo_baja_id", filtros.tipo_baja_id);
  }
  if (filtros.tramitador_id) {
    casosQuery = casosQuery.eq("tramitador_id", filtros.tramitador_id);
  }
  if (filtros.responsable_id) {
    casosQuery = casosQuery.eq("responsable_id", filtros.responsable_id);
  }
  if (filtros.desarmadero_id) {
    casosQuery =
      filtros.desarmadero_id === SIN_DESARMADERO
        ? casosQuery.is("desarmadero_id", null)
        : casosQuery.eq("desarmadero_id", filtros.desarmadero_id);
  }
  if (filtros.mes) {
    const [anio, mes] = filtros.mes.split("-").map(Number);
    const desde = `${filtros.mes}-01`;
    const hastaDate = new Date(anio, mes, 1);
    const hasta = hastaDate.toISOString().slice(0, 10);
    casosQuery = casosQuery.gte("fecha_ingreso", desde).lt("fecha_ingreso", hasta);
  }

  let casosCerradosQuery = supabase
    .from("casos")
    .select("id, numero_siniestro, fecha_ingreso, fecha_cierre")
    .eq("estado", "cerrado")
    .not("fecha_cierre", "is", null);

  if (filtros.aseguradora_id) {
    casosCerradosQuery = casosCerradosQuery.eq("aseguradora_id", filtros.aseguradora_id);
  }
  if (filtros.tipo_baja_id) {
    casosCerradosQuery = casosCerradosQuery.eq("tipo_baja_id", filtros.tipo_baja_id);
  }
  if (filtros.tramitador_id) {
    casosCerradosQuery = casosCerradosQuery.eq("tramitador_id", filtros.tramitador_id);
  }
  if (filtros.responsable_id) {
    casosCerradosQuery = casosCerradosQuery.eq("responsable_id", filtros.responsable_id);
  }
  if (filtros.desarmadero_id) {
    casosCerradosQuery =
      filtros.desarmadero_id === SIN_DESARMADERO
        ? casosCerradosQuery.is("desarmadero_id", null)
        : casosCerradosQuery.eq("desarmadero_id", filtros.desarmadero_id);
  }
  if (filtros.mes) {
    const [anio, mes] = filtros.mes.split("-").map(Number);
    const desde = `${filtros.mes}-01`;
    const hastaDate = new Date(anio, mes, 1);
    const hasta = hastaDate.toISOString().slice(0, 10);
    casosCerradosQuery = casosCerradosQuery.gte("fecha_ingreso", desde).lt("fecha_ingreso", hasta);
  }

  // Con filtro por responsable, los vencimientos son solo los de sus casos
  // (join interno contra el caso); sin filtro, los de toda la cartera.
  let vencimientosQuery = supabase
    .from("bitacora")
    .select(
      `
        id, caso_id, tipo_evento, fecha_fin, completado,
        caso:casos${filtros.responsable_id || filtros.desarmadero_id ? "!inner" : ""}(numero_siniestro, estado, responsable_id, asegurado:asegurados(nombre), responsable:usuarios!responsable_id(nombre))
      `
    )
    .eq("completado", false)
    .not("fecha_fin", "is", null);
  if (filtros.responsable_id) {
    vencimientosQuery = vencimientosQuery.eq("caso.responsable_id", filtros.responsable_id);
  }
  if (filtros.desarmadero_id) {
    vencimientosQuery =
      filtros.desarmadero_id === SIN_DESARMADERO
        ? vencimientosQuery.is("caso.desarmadero_id", null)
        : vencimientosQuery.eq("caso.desarmadero_id", filtros.desarmadero_id);
  }
  vencimientosQuery = vencimientosQuery.order("fecha_fin", { ascending: true }).limit(8);

  const [
    { data: casosTodos, error: errorCasos },
    { data: vencimientosTodos, error: errorVenc },
    { data: ultimosMovimientos, error: errorVistaMovimientos },
    idsAnulados,
    { data: enviosCompletados },
    { data: casosCerradosConFechas, error: errorCerrados },
    { data: eventosPresentacion, error: errorPresentacion },
    { data: contactosExistentes, error: errorContactos },
    { data: aseguradoras },
    { data: tiposBaja },
    { data: tramitadores },
    { data: responsables },
    { data: desarmaderos }
  ] = await Promise.all([
    casosQuery,
    vencimientosQuery,
    // Una fila por caso con su último movimiento (migración 0079). Si la
    // migración todavía no se aplicó, más abajo se cae al método anterior.
    supabase.from("vista_ultimo_movimiento_caso").select("caso_id, ultimo_movimiento_ts, ultimo_movimiento_fecha"),
    // Los casos anulados no cuentan como casos en curso (ni sus vencimientos).
    obtenerIdsAnulados(supabase as unknown as SupabaseClient),
    // Envíos de documentación a la compañía ya completados (para los 04C que
    // solo esperan el cierre): una consulta global y liviana, en vez de una
    // por lote de casos.
    supabase.from("bitacora").select("caso_id").eq("tipo_evento", "Envío de documentación Cía").eq("completado", true),
    casosCerradosQuery,
    supabase
      .from("bitacora")
      .select("caso_id, fecha_inicio, fecha_fin")
      .eq("tipo_evento", "Presentación de Baja")
      .eq("completado", true),
    supabase.from("bitacora").select("caso_id").eq("tipo_evento", "Contacto con el asegurado"),
    supabase.from("aseguradoras").select("id, nombre").order("nombre"),
    supabase.from("tipos_baja").select("id, nombre").order("nombre"),
    supabase.from("tramitadores").select("id, nombre, aseguradora_id, aseguradora:aseguradoras(nombre)").order("nombre"),
    supabase.from("usuarios").select("id, nombre").in("rol", ["administrador", "operador"]).order("nombre"),
    supabase.from("desarmaderos").select("id, nombre").order("nombre")
  ]);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const casos: any[] = (casosTodos ?? []).filter((c) => !idsAnulados.has(c.id));
  const vencimientos = ((vencimientosTodos ?? []) as { caso_id: string }[]).filter((v) => !idsAnulados.has(v.caso_id));

  const hayFiltrosPanel = !!(
    filtros.aseguradora_id ||
    filtros.mes ||
    filtros.tipo_baja_id ||
    filtros.tramitador_id ||
    filtros.responsable_id ||
    filtros.desarmadero_id
  );

  const totalCasos = casos?.length ?? 0;
  const casosAbiertos = casos?.filter((c) => c.estado !== "cerrado").length ?? 0;
  const casosCerrados = totalCasos - casosAbiertos;

  const conteoPorEstado: Record<string, number> = {};
  for (const e of ESTADOS) conteoPorEstado[e.value] = 0;
  for (const c of (casos as Pick<Caso, "id" | "estado">[] | null) ?? []) {
    conteoPorEstado[c.estado] = (conteoPorEstado[c.estado] ?? 0) + 1;
  }
  const maxConteo = Math.max(1, ...Object.values(conteoPorEstado));

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);

  // Hubo movimiento si se cargó, completó o editó cualquier evento de
  // bitácora (queda en historial_cambios) o si algún evento tiene fecha de
  // inicio/fin reciente — no solo cuando se crea la fila.
  const ultimoMovimientoPorCaso = new Map<string, string>();
  const registrarMovimiento = (casoId: string, fecha: string | null | undefined) => {
    if (!fecha) return;
    const actual = ultimoMovimientoPorCaso.get(casoId);
    if (!actual || new Date(fecha).getTime() > new Date(actual).getTime()) {
      ultimoMovimientoPorCaso.set(casoId, fecha);
    }
  };
  if (!errorVistaMovimientos) {
    for (const m of (ultimosMovimientos ?? []) as {
      caso_id: string;
      ultimo_movimiento_ts: string | null;
      ultimo_movimiento_fecha: string | null;
    }[]) {
      registrarMovimiento(m.caso_id, m.ultimo_movimiento_ts);
      registrarMovimiento(m.caso_id, m.ultimo_movimiento_fecha);
    }
  } else {
    // Sin la migración 0079: método anterior (lento, trae toda la bitácora y
    // todo el historial en páginas de a 1000).
    const [movimientos, cambiosHistorial] = await Promise.all([
      traerTodo((d, h) =>
        supabase.from("bitacora").select("caso_id, created_at, fecha_inicio, fecha_fin").order("id").range(d, h)
      ),
      traerTodo((d, h) => supabase.from("historial_cambios").select("caso_id, created_at").order("id").range(d, h))
    ]);
    for (const m of movimientos) {
      registrarMovimiento(m.caso_id, m.created_at);
      registrarMovimiento(m.caso_id, m.fecha_inicio);
      registrarMovimiento(m.caso_id, m.fecha_fin);
    }
    for (const h of cambiosHistorial) registrarMovimiento(h.caso_id, h.created_at);
  }

  // Casos 04C abiertos que ya tienen completado el "Envío de documentación
  // Cía": solo les falta cerrar (por ejemplo, esperando el certificado de
  // compactación). No piden atención y, para el gestor, su trabajo terminó
  // (pasan a la lista de los listos para pagarle).
  const id04C = (tiposBaja ?? []).find((t) => t.nombre === "04C")?.id;
  const abiertos04c = new Set(
    ((casos as (CasoResumen & { tipo_baja_id?: string | null })[] | null) ?? [])
      .filter((c) => id04C && c.tipo_baja_id === id04C && c.estado !== "cerrado")
      .map((c) => c.id)
  );
  const envio04c = new Set<string>();
  for (const e of enviosCompletados ?? []) if (abiertos04c.has(e.caso_id)) envio04c.add(e.caso_id);

  const casosSinMovimiento = ((casos as CasoResumen[] | null) ?? [])
    .filter((c) => c.estado !== "cerrado" && !envio04c.has(c.id))
    .map((c) => {
      const ultimoMovimiento = ultimoMovimientoPorCaso.get(c.id) ?? c.created_at;
      // Días hábiles transcurridos desde el último movimiento (sin sábados,
      // domingos ni feriados del calendario laboral argentino).
      const dias = diasHabilesTranscurridos(ultimoMovimiento, hoy);
      return { ...c, dias };
    })
    .filter((c) => c.dias >= DIAS_SIN_MOVIMIENTO)
    .sort((a, b) => b.dias - a.dias);

  // "Solo Informes" no lleva contacto con el asegurado (no hay traslado ni
  // gestión en el terreno), así que no cuenta como "sin contactar".
  const idSoloInformes = (tiposBaja ?? []).find((t) => t.nombre === TIPO_BAJA_SOLO_INFORMES)?.id;
  const casosConContactoIniciado = new Set((contactosExistentes ?? []).map((c) => c.caso_id));
  const casosSinContactar = errorContactos
    ? []
    : ((casos as (CasoResumen & { tipo_baja_id?: string | null })[] | null) ?? []).filter(
        (c) =>
          c.estado !== "cerrado" &&
          !envio04c.has(c.id) &&
          !casosConContactoIniciado.has(c.id) &&
          !(idSoloInformes && c.tipo_baja_id === idSoloInformes)
      );

  // Casos abiertos que ya tienen autorizado el traslado y todavía no tienen
  // desarmadero asignado (los "Solo Informes" y las bajas por robo no pasan
  // por un desarmadero: no hay unidad).
  const rankAutorizacion = ESTADOS.findIndex((e) => e.value === "autorizacion_traslado");
  const idsRobo = new Set((tiposBaja ?? []).filter((t) => esBajaPorRobo(t.nombre)).map((t) => t.id));
  const casosSinDesarmadero = ((casos as (CasoResumen & { tipo_baja_id?: string | null })[] | null) ?? []).filter(
    (c) =>
      c.estado !== "cerrado" &&
      !c.desarmadero_id &&
      ESTADOS.findIndex((e) => e.value === c.estado) >= rankAutorizacion &&
      !(idSoloInformes && c.tipo_baja_id === idSoloInformes) &&
      !(c.tipo_baja_id && idsRobo.has(c.tipo_baja_id))
  );

  const casosPorGestorMap = new Map<
    string,
    { nombre: string; total: number; pendientes: CasoResumen[]; cerrados: CasoResumen[] }
  >();
  for (const c of (casos as CasoResumen[] | null) ?? []) {
    if (!c.gestor_id || !c.gestor) continue;
    if (!casosPorGestorMap.has(c.gestor_id)) {
      casosPorGestorMap.set(c.gestor_id, {
        nombre: c.gestor.nombre,
        total: 0,
        pendientes: [],
        cerrados: []
      });
    }
    const entrada = casosPorGestorMap.get(c.gestor_id)!;
    entrada.total++;
    const terminado04c = envio04c.has(c.id);
    if (c.estado !== "documentacion_enviada" && c.estado !== "cerrado" && !terminado04c) {
      entrada.pendientes.push(c);
    }
    // "cerrados" = casos cerrados + 04C con la documentación ya enviada.
    if (c.estado === "cerrado" || terminado04c) {
      entrada.cerrados.push(c);
    }
  }

  const presentacionPorCaso = new Map<string, string>();
  for (const ev of eventosPresentacion ?? []) {
    const fecha = ev.fecha_fin ?? ev.fecha_inicio;
    const actual = presentacionPorCaso.get(ev.caso_id);
    if (!actual || fecha > actual) presentacionPorCaso.set(ev.caso_id, fecha);
  }

  const casosConTiempos = (casosCerradosConFechas ?? []).map((c) => {
    const diasTramite = diasEntre(c.fecha_ingreso, c.fecha_cierre!);
    const fechaPresentacion = presentacionPorCaso.get(c.id);
    const diasPresentacionCierre = fechaPresentacion
      ? diasEntre(fechaPresentacion, c.fecha_cierre!)
      : null;
    return { ...c, diasTramite, diasPresentacionCierre };
  });

  const promedioTramite = promedio(casosConTiempos.map((c) => c.diasTramite));
  const casosConPresentacion = casosConTiempos.filter((c) => c.diasPresentacionCierre !== null);
  const promedioPresentacionCierre = promedio(
    casosConPresentacion.map((c) => c.diasPresentacionCierre as number)
  );

  const casosCerradosOrdenados = [...casosConTiempos].sort((a, b) =>
    b.fecha_cierre! > a.fecha_cierre! ? 1 : -1
  );
  const casosCerradosRecientes = casosCerradosOrdenados.slice(0, 8);

  const casoIds = (casos ?? []).map((c) => c.id);
  const casoIdsCerrados = casosConTiempos.map((c) => c.id);
  const casoIdsCerradosConGestor = Array.from(casosPorGestorMap.values()).flatMap((v) =>
    v.cerrados.map((c) => c.id)
  );

  // Con filtro por responsable o desarmadero, las facturas pendientes y los
  // gastos sin aprobar se limitan a esos casos; sin filtro, son de toda la
  // cartera (una sola consulta, sin lista de ids).
  const limitadoAEsosCasos = !!(filtros.responsable_id || filtros.desarmadero_id);
  const sinCasosDelResponsable = limitadoAEsosCasos && casoIds.length === 0;

  // Segunda y última tanda de consultas: todas juntas y en paralelo (antes eran
  // tres pasos en cadena). Las listas de ids van en lotes para que la dirección
  // del pedido no crezca con la cartera.
  const [
    { data: facturasCerrados },
    { data: movimientosCerrados },
    { data: facturasPendientes },
    { data: eventosSinCompletar },
    { data: honorariosGestoria },
    { data: encuestas },
    { data: rudacRaw },
    { data: facturasPendientesRaw },
    { data: movimientosSinAprobar }
  ] = await Promise.all([
    porLotes<any>(casoIdsCerrados, (lote) =>
      supabase
        .from("facturas")
        .select("caso_id, tipo_receptor, monto_total, cobros(monto, anulado, moneda), notas_credito(monto, anulado)")
        .in("caso_id", lote)
    ),
    porLotes<any>(casoIdsCerrados, (lote) =>
      supabase
        .from("movimientos_caso")
        .select("caso_id, monto, pagado, moneda, concepto:conceptos_movimiento(tipo)")
        .eq("aprobado", true)
        .eq("anulado", false)
        .in("caso_id", lote)
    ),
    porLotes<any>(casoIds, (lote) =>
      supabase
        .from("facturas")
        .select("id, numero_factura, caso_id, tipo_receptor, monto_total, estado, fecha_emision, caso:casos(numero_siniestro)")
        .in("caso_id", lote)
        .neq("estado", "cobrado_total")
        .order("fecha_emision", { ascending: false })
        .limit(8)
    ).then(({ data }) => ({
      // Cada lote trae sus 8 más nuevas: se juntan y quedan las 8 más nuevas en total.
      data: [...data].sort((a, b) => String(b.fecha_emision ?? "").localeCompare(String(a.fecha_emision ?? ""))).slice(0, 8)
    })),
    porLotes<any>(casoIds, (lote) =>
      supabase
        .from("bitacora")
        .select("tipo_evento, caso_id, caso:casos(numero_siniestro, estado, vehiculo:vehiculos(dominio))")
        .eq("completado", false)
        .in("caso_id", lote)
    ),
    porLotes<any>(casoIdsCerradosConGestor, (lote) =>
      supabase
        .from("movimientos_caso")
        .select("caso_id, pagado, concepto:conceptos_movimiento(nombre)")
        .eq("aprobado", true)
        .eq("anulado", false)
        .in("caso_id", lote)
    ),
    porLotes<any>(casoIds, (lote) =>
      supabase
        .from("encuestas_satisfaccion")
        .select(
          `
          id, token, calificacion_contacto, calificacion_traslado, calificacion_gestoria,
          comentario, respondida, recordatorio_enviado, ultimo_contacto_at, created_at,
          caso:casos(id, numero_siniestro, vehiculo:vehiculos(dominio), asegurado:asegurados(nombre, telefono))
        `
        )
        .in("caso_id", lote)
    ),
    // Bajas 04 Digital con "Carga en RUDAC (desarmadero)" cargado y sin completar.
    porLotes<any>(casoIds, (lote) =>
      supabase
        .from("bitacora")
        .select("caso_id, fecha_inicio, created_at")
        .eq("tipo_evento", EVENTO_CARGA_RUDAC)
        .eq("completado", false)
        .in("caso_id", lote)
    ),
    // A cobrar (toda la cartera, o los casos filtrados).
    sinCasosDelResponsable
      ? Promise.resolve({ data: [] as any[] })
      : limitadoAEsosCasos
        ? porLotes<any>(casoIds, (lote) =>
            supabase
              .from("facturas")
              .select("caso_id, monto_total, cobros(monto, anulado), notas_credito(monto, anulado)")
              .neq("estado", "cobrado_total")
              .in("caso_id", lote)
          )
        : supabase
            .from("facturas")
            .select("caso_id, monto_total, cobros(monto, anulado), notas_credito(monto, anulado)")
            .neq("estado", "cobrado_total"),
    // Gastos de campo sin aprobar.
    sinCasosDelResponsable
      ? Promise.resolve({ data: [] as any[] })
      : limitadoAEsosCasos
        ? porLotes<any>(casoIds, (lote) =>
            supabase.from("movimientos_caso").select("id, monto").eq("aprobado", false).eq("anulado", false).in("caso_id", lote)
          )
        : supabase.from("movimientos_caso").select("id, monto").eq("aprobado", false).eq("anulado", false)
  ]);

  const casosGestoriaPagada = new Set<string>();
  for (const m of (honorariosGestoria ?? []) as unknown as {
    caso_id: string;
    pagado: boolean;
    concepto: { nombre: string } | null;
  }[]) {
    if (m.concepto?.nombre === "Honorarios por Gestoría" && m.pagado) {
      casosGestoriaPagada.add(m.caso_id);
    }
  }

  const rankingGestores = Array.from(casosPorGestorMap.entries())
    .map(([id, v]) => ({
      id,
      ...v,
      cerradosSinPagar: v.cerrados.filter((c) => !casosGestoriaPagada.has(c.id))
    }))
    .sort((a, b) => b.pendientes.length - a.pendientes.length);

  const eventosPorTipo = new Map<string, EventoIncompletoRow[]>();
  for (const t of TIPOS_EVENTO) eventosPorTipo.set(t.label, []);
  for (const ev of (eventosSinCompletar ?? []) as unknown as {
    tipo_evento: string;
    caso_id: string;
    caso: { numero_siniestro: string; estado: string; vehiculo: { dominio: string } | null } | null;
  }[]) {
    const lista = eventosPorTipo.get(ev.tipo_evento) ?? [];
    lista.push({
      casoId: ev.caso_id,
      numeroSiniestro: ev.caso?.numero_siniestro ?? "—",
      dominio: ev.caso?.vehiculo?.dominio ?? "—",
      estado: ev.caso?.estado ?? ""
    });
    eventosPorTipo.set(ev.tipo_evento, lista);
  }

  // Bajas 04 Digital con el evento "Carga en RUDAC (desarmadero)" cargado y sin
  // completar: la documentación ya está en manos del desarmadero y falta que
  // la cargue en el sistema RUDAC. Se cuentan los días hábiles desde el aviso.
  const casoPorId = new Map((casos as CasoResumen[]).map((c) => [c.id, c]));
  const nombreDesarmadero = new Map((desarmaderos ?? []).map((d) => [d.id, d.nombre as string]));
  const pendientesRudac: PendienteRudacRow[] = (rudacRaw ?? [])
    .flatMap((ev) => {
      const c = casoPorId.get(ev.caso_id);
      if (!c || c.estado === "cerrado") return [];
      const desde = ev.fecha_inicio ?? ev.created_at;
      return [
        {
          casoId: c.id,
          dominio: c.vehiculo?.dominio ?? "—",
          vehiculo: [c.vehiculo?.marca, c.vehiculo?.modelo].filter(Boolean).join(" "),
          desarmadero: (c.desarmadero_id && nombreDesarmadero.get(c.desarmadero_id)) || "Sin desarmadero",
          responsable: c.responsable?.nombre ?? null,
          desde,
          dias: diasHabilesTranscurridos(desde, hoy)
        }
      ];
    })
    .sort((a, b) => b.dias - a.dias);

  const encuestasRows = (encuestas ?? []) as unknown as EncuestaRow[];
  const encuestasEnviadas = encuestasRows.length;
  const encuestasRespondidas = encuestasRows.filter((e) => e.respondida).length;
  const encuestasSinResponder = encuestasEnviadas - encuestasRespondidas;
  const promedioEncuesta = (
    campo: "calificacion_contacto" | "calificacion_traslado" | "calificacion_gestoria"
  ) =>
    promedio(
      encuestasRows.filter((e) => e.respondida && e[campo] !== null).map((e) => e[campo] as number)
    );
  const promedioContacto = promedioEncuesta("calificacion_contacto");
  const promedioTraslado = promedioEncuesta("calificacion_traslado");
  const promedioGestoria = promedioEncuesta("calificacion_gestoria");
  const comentariosDestacados = encuestasRows
    .filter((e) => e.respondida && e.comentario)
    .sort((a, b) => (b.created_at > a.created_at ? 1 : -1))
    .slice(0, 5);
  const ahora = new Date();
  // Sin respuesta y sin recordatorio todavía: aparece a partir de las 48hs
  // hábiles (primer aviso). Sin respuesta y con recordatorio ya reenviado
  // una vez: se le da una segunda ventana hasta las 96hs hábiles desde ese
  // reenvío — pasado ese plazo, se da por perdida y deja de aparecer acá
  // (ya no tiene sentido seguir mostrándola si no respondió ni al segundo
  // aviso). El botón "Reenviar recordatorio" reinicia el conteo cada vez,
  // así que solo se "pierde" definitivamente tras el segundo silencio.
  const encuestasPendientesRecordatorio = encuestasRows
    .filter((e) => !e.respondida)
    .map((e) => ({ ...e, horasHabiles: horasHabilesTranscurridas(e.ultimo_contacto_at, ahora) }))
    .filter((e) => e.horasHabiles >= 48)
    .filter((e) => !(e.recordatorio_enviado && e.horasHabiles >= 96))
    .sort((a, b) => b.horasHabiles - a.horasHabiles);

  // Ingresos cobrados (para "Rentabilidad": cash-basis, solo plata
  // efectivamente cobrada) vs. facturado total — con o sin cobrar (para
  // "Ganancia neta por mes": ahí interesa ver el valor total facturado
  // de un auto ya cerrado, esté o no cobrado todavía).
  const ingresosPorCaso = new Map<string, number>();
  const facturadoPorCaso = new Map<string, number>();
  const cobradoDesarmaderoPorCaso = new Map<string, number>();
  for (const f of (facturasCerrados ?? []) as unknown as {
    caso_id: string;
    tipo_receptor: string;
    monto_total: number;
    cobros: { monto: number; anulado: boolean; moneda: string }[];
    notas_credito: { monto: number; anulado: boolean }[];
  }[]) {
    // Solo pesos — mismo criterio que Liquidez, para no sumar ARS y USD
    // en el mismo total (ver 0052_moneda_movimientos.sql).
    const notas = (f.notas_credito ?? []).filter((n) => !n.anulado).reduce((acc, n) => acc + Number(n.monto), 0);
    const cobrado = netoCobrado(
      Number(f.monto_total),
      (f.cobros ?? []).filter((c) => !c.anulado && c.moneda === "ARS").reduce((acc, c) => acc + Number(c.monto), 0),
      notas
    );
    ingresosPorCaso.set(f.caso_id, (ingresosPorCaso.get(f.caso_id) ?? 0) + cobrado);
    // Facturado neto: las notas de crédito lo achican.
    facturadoPorCaso.set(f.caso_id, (facturadoPorCaso.get(f.caso_id) ?? 0) + Math.max(Number(f.monto_total) - notas, 0));
    if (f.tipo_receptor === "desarmadero") {
      cobradoDesarmaderoPorCaso.set(
        f.caso_id,
        (cobradoDesarmaderoPorCaso.get(f.caso_id) ?? 0) + cobrado
      );
    }
  }
  // Egresos pagados (para "Rentabilidad": ese resumen es cash-basis, solo
  // plata efectivamente pagada) vs. egresos totales — pagados + pendientes
  // de pago (para "Ganancia neta por mes": ahí interesa ver el costo real
  // del auto ya cerrado, sin importar si ese egreso todavía no se pagó).
  const egresosPorCaso = new Map<string, number>();
  const egresosTotalesPorCaso = new Map<string, number>();
  for (const m of (movimientosCerrados ?? []) as unknown as {
    caso_id: string;
    monto: number;
    pagado: boolean;
    moneda: string;
    concepto: { tipo: string } | null;
  }[]) {
    if (m.concepto?.tipo !== "egreso") continue;
    // egresosTotalesPorCaso alimenta "Ganancia neta por mes", que ya es
    // devengado y se muestra etiquetado como tal — se deja sin filtrar
    // por moneda (limitación conocida, no corresponde a esta pieza).
    egresosTotalesPorCaso.set(
      m.caso_id,
      (egresosTotalesPorCaso.get(m.caso_id) ?? 0) + Number(m.monto)
    );
    if (m.pagado && m.moneda === "ARS") {
      egresosPorCaso.set(m.caso_id, (egresosPorCaso.get(m.caso_id) ?? 0) + Number(m.monto));
    }
  }

  const totalIngresosPanel = Array.from(ingresosPorCaso.values()).reduce((a, b) => a + b, 0);
  const totalEgresosPanel = Array.from(egresosPorCaso.values()).reduce((a, b) => a + b, 0);
  const gananciaNetaPanel = totalIngresosPanel - totalEgresosPanel;

  const resumenPorMes = new Map<string, ResumenMes>();
  for (const c of casosConTiempos) {
    const mesKey = c.fecha_cierre!.slice(0, 7);
    if (!resumenPorMes.has(mesKey)) {
      resumenPorMes.set(mesKey, {
        mes: mesKey,
        autosCerrados: 0,
        gananciaNeta: 0,
        cobradoDesarmadero: 0,
        facturado: 0
      });
    }
    const entrada = resumenPorMes.get(mesKey)!;
    entrada.autosCerrados += 1;
    entrada.gananciaNeta += (facturadoPorCaso.get(c.id) ?? 0) - (egresosTotalesPorCaso.get(c.id) ?? 0);
    entrada.cobradoDesarmadero += cobradoDesarmaderoPorCaso.get(c.id) ?? 0;
    entrada.facturado += facturadoPorCaso.get(c.id) ?? 0;
  }
  const resumenMensual = Array.from(resumenPorMes.values()).sort((a, b) => b.mes.localeCompare(a.mes));

  // Agregados de nivel "cartera completa" para las 5 tarjetas del Panel
  // rediseñado — A cobrar = todas las facturas sin cobrar del todo, sean
  // a la compañía o al desarmadero; A rendir = gastos de campo con
  // aprobado=false — sumados en toda la cartera en vez de por caso.
  // Con filtro por responsable, se limitan a los casos de esa persona (las
  // consultas están en la segunda tanda de arriba).
  const facturasPendientesSaldo = (facturasPendientesRaw ?? []) as unknown as {
    caso_id: string;
    monto_total: number;
    cobros: { monto: number; anulado: boolean }[];
    notas_credito: { monto: number; anulado: boolean }[];
  }[];
  const totalACobrarCartera = facturasPendientesSaldo.reduce((acc, f) => {
    const saldo =
      f.monto_total -
      f.cobros.filter((c) => !c.anulado).reduce((a, c) => a + Number(c.monto), 0) -
      f.notas_credito.filter((n) => !n.anulado).reduce((a, n) => a + Number(n.monto), 0);
    return acc + Math.max(saldo, 0);
  }, 0);
  const casosACobrarCartera = new Set(facturasPendientesSaldo.map((f) => f.caso_id)).size;

  const pendienteAprobar = (movimientosSinAprobar ?? []) as unknown as { id: string; monto: number }[];
  const totalPendienteAprobar = pendienteAprobar.reduce((acc, m) => acc + Number(m.monto), 0);

  const mesActualKey = ahora.toISOString().slice(0, 7);
  const resumenMesActual = resumenPorMes.get(mesActualKey);
  const margenMesActual =
    resumenMesActual && resumenMesActual.facturado > 0
      ? Math.round((resumenMesActual.gananciaNeta / resumenMesActual.facturado) * 1000) / 10
      : null;

  const itemsAtencion: ItemAtencion[] = [];
  for (const v of (vencimientos as unknown as VencimientoRow[] | null) ?? []) {
    // El cierre de un 04C que solo espera el certificado de compactación no es un vencimiento a atender.
    if (v.tipo_evento === "Cierre de Caso" && envio04c.has(v.caso_id)) continue;
    const vencida = !!v.fecha_fin && new Date(v.fecha_fin + "T00:00:00") < hoy;
    itemsAtencion.push({
      key: `venc-${v.id}`,
      casoId: v.caso_id,
      numero: v.caso?.numero_siniestro ?? "Caso",
      detalle: v.tipo_evento,
      meta: `${v.caso?.asegurado?.nombre ?? ""} · ${v.caso?.responsable?.nombre ?? "Sin responsable"}`,
      badgeTexto: v.fecha_fin ? new Date(v.fecha_fin + "T00:00:00").toLocaleDateString("es-AR") : "",
      badgeClase: vencida ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700",
      prioridad: vencida ? 0 : 2
    });
  }
  for (const c of casosSinMovimiento) {
    itemsAtencion.push({
      key: `mov-${c.id}`,
      casoId: c.id,
      numero: c.numero_siniestro,
      detalle: "Sin movimiento en la bitácora",
      meta: `${c.asegurado?.nombre ?? ""} · ${c.responsable?.nombre ?? "Sin responsable"}`,
      badgeTexto: `${c.dias} días hábiles sin movimiento`,
      badgeClase: "bg-amber-100 text-amber-800",
      prioridad: 1
    });
  }
  itemsAtencion.sort((a, b) => a.prioridad - b.prioridad);
  // Los "sin movimiento" no se muestran en esta lista (el Panel los
  // arma aparte) — se dejan afuera para que, siendo cada vez más con un
  // umbral corto, no desplacen a los vencimientos del tope de 10.
  const itemsAtencionLimitados = itemsAtencion.filter((i) => !i.key.startsWith("mov-")).slice(0, 10);

  return {
    errores: { errorCasos, errorVenc, errorCerrados, errorPresentacion, errorContactos },
    aseguradoras: aseguradoras ?? [],
    tiposBaja: tiposBaja ?? [],
    tramitadores: tramitadores ?? [],
    responsables: responsables ?? [],
    desarmaderos: desarmaderos ?? [],
    hayFiltrosPanel,
    totalCasos,
    casosAbiertos,
    casosCerrados,
    conteoPorEstado,
    maxConteo,
    casosSinMovimiento,
    casosSinContactar,
    casosSinDesarmadero,
    rankingGestores,
    casosConTiempos,
    casosCerradosOrdenados,
    casosCerradosRecientes,
    promedioTramite,
    casosConPresentacion,
    promedioPresentacionCierre,
    eventosPorTipo,
    pendientesRudac,
    encuestasRows,
    encuestasEnviadas,
    encuestasRespondidas,
    encuestasSinResponder,
    promedioContacto,
    promedioTraslado,
    promedioGestoria,
    comentariosDestacados,
    encuestasPendientesRecordatorio,
    facturasPendientes: facturasPendientes ?? [],
    totalIngresosPanel,
    totalEgresosPanel,
    gananciaNetaPanel,
    resumenMensual,
    itemsAtencionLimitados,
    totalACobrarCartera,
    casosACobrarCartera,
    totalPendienteAprobar,
    cantidadPendienteAprobar: pendienteAprobar.length,
    margenMesActual
  };
}

export interface ActividadRecienteRow {
  id: string;
  casoId: string;
  numeroSiniestro: string;
  dominio: string | null;
  tipoEvento: string;
  fecha: string;
}

export interface VencimientoCompaniaRow {
  key: string;
  casoId: string;
  numeroSiniestro: string;
  detalle: string;
  fechaFin: string;
}

export interface DatosPanelCompania {
  error: string | null;
  mesFiltro: string | null;
  tramitadorFiltro: string | null;
  tramitadores: { id: string; nombre: string }[];
  casosAbiertos: number;
  casosCerradosLabel: string;
  casosCerrados: number;
  promedioTramite: number | null;
  conteoPorEstado: Record<string, number>;
  maxConteo: number;
  casosPorTipoBaja: { nombre: string; cantidad: number }[];
  actividadReciente: ActividadRecienteRow[];
  vencimientosSemana: VencimientoCompaniaRow[];
}

// Panel para el rol "compañía": vista ejecutiva de su propia cartera,
// pensada desde cero para lo que le importa a un cliente ver — no es
// un recorte del panel interno. Todas las queries acá se apoyan en
// RLS (0004_roles.sql) para quedar automáticamente scopeadas a la
// aseguradora del usuario, sin necesitar filtrar aseguradora_id a
// mano como sí hace `obtenerDatosPanel`.
//
// `mes` (formato "AAAA-MM", igual al filtro del panel interno) filtra
// toda la cartera por fecha de ingreso — cuando está activo, "Cerrados
// este mes" pasa a ser "Cerrados" sobre ese recorte (cuántos de los
// casos ingresados ese mes ya están cerrados), en vez del mes
// calendario real, para no mezclar dos criterios de fecha distintos.
export async function obtenerDatosPanelCompania(
  mes?: string,
  tramitadorId?: string
): Promise<DatosPanelCompania> {
  const supabase = createClient();

  let casosQuery = supabase
    .from("casos")
    .select("id, estado, numero_siniestro, fecha_ingreso, fecha_cierre, tipo_baja:tipos_baja(nombre)");
  if (mes) {
    const [anio, mesNum] = mes.split("-").map(Number);
    const desde = `${mes}-01`;
    const hasta = new Date(anio, mesNum, 1).toISOString().slice(0, 10);
    casosQuery = casosQuery.gte("fecha_ingreso", desde).lt("fecha_ingreso", hasta);
  }
  if (tramitadorId) {
    casosQuery = casosQuery.eq("tramitador_id", tramitadorId);
  }

  const [
    { data: casos, error: errorCasos },
    { data: actividad },
    { data: vencimientos },
    { data: casosConTramitador }
  ] = await Promise.all([
      casosQuery,
      supabase
        .from("bitacora")
        .select(
          "id, caso_id, tipo_evento, created_at, caso:casos(numero_siniestro, vehiculo:vehiculos(dominio))"
        )
        .eq("es_interna", false)
        .order("created_at", { ascending: false })
        .limit(8),
      supabase
        .from("bitacora")
        .select("id, caso_id, tipo_evento, fecha_fin, caso:casos(numero_siniestro)")
        .eq("es_interna", false)
        .eq("completado", false)
        .not("fecha_fin", "is", null)
        .lte("fecha_fin", new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10))
        .order("fecha_fin", { ascending: true })
        .limit(10),
      // Sin el filtro de mes/trámitador acá a propósito: son las opciones
      // del desplegable, tienen que quedar completas aunque haya un
      // filtro aplicado. RLS ya scopea esto a la propia aseguradora.
      supabase.from("casos").select("tramitador:tramitadores(id, nombre)").not("tramitador_id", "is", null)
    ]);

  const casosTyped = (casos ?? []) as unknown as {
    id: string;
    estado: string;
    numero_siniestro: string;
    fecha_ingreso: string;
    fecha_cierre: string | null;
    tipo_baja: { nombre: string } | null;
  }[];

  const casosAbiertos = casosTyped.filter((c) => c.estado !== "cerrado").length;

  let casosCerradosLabel: string;
  let casosCerrados: number;
  if (mes) {
    casosCerradosLabel = "Cerrados de ese ingreso";
    casosCerrados = casosTyped.filter((c) => c.estado === "cerrado").length;
  } else {
    const inicioMes = new Date();
    inicioMes.setDate(1);
    inicioMes.setHours(0, 0, 0, 0);
    casosCerradosLabel = "Cerrados este mes";
    casosCerrados = casosTyped.filter(
      (c) => c.estado === "cerrado" && c.fecha_cierre && new Date(c.fecha_cierre) >= inicioMes
    ).length;
  }

  const diasTramite = casosTyped
    .filter((c) => c.estado === "cerrado" && c.fecha_cierre)
    .map((c) => diasEntre(c.fecha_ingreso, c.fecha_cierre!));
  const promedioTramiteCompania = promedio(diasTramite);

  const conteoPorEstado: Record<string, number> = {};
  for (const e of ESTADOS) conteoPorEstado[e.value] = 0;
  for (const c of casosTyped) {
    conteoPorEstado[c.estado] = (conteoPorEstado[c.estado] ?? 0) + 1;
  }
  const maxConteo = Math.max(1, ...Object.values(conteoPorEstado));

  const tipoBajaMap = new Map<string, number>();
  for (const c of casosTyped) {
    const nombre = c.tipo_baja?.nombre ?? "Sin definir";
    tipoBajaMap.set(nombre, (tipoBajaMap.get(nombre) ?? 0) + 1);
  }
  const casosPorTipoBaja = Array.from(tipoBajaMap.entries())
    .map(([nombre, cantidad]) => ({ nombre, cantidad }))
    .sort((a, b) => b.cantidad - a.cantidad);

  const actividadTyped = (actividad ?? []) as unknown as {
    id: string;
    caso_id: string;
    tipo_evento: string;
    created_at: string;
    caso: { numero_siniestro: string; vehiculo: { dominio: string } | null } | null;
  }[];
  const actividadReciente: ActividadRecienteRow[] = actividadTyped.map((a) => ({
    id: a.id,
    casoId: a.caso_id,
    numeroSiniestro: a.caso?.numero_siniestro ?? "—",
    dominio: a.caso?.vehiculo?.dominio ?? null,
    tipoEvento: a.tipo_evento,
    fecha: a.created_at
  }));

  const vencimientosTyped = (vencimientos ?? []) as unknown as {
    id: string;
    caso_id: string;
    tipo_evento: string;
    fecha_fin: string;
    caso: { numero_siniestro: string } | null;
  }[];
  const vencimientosSemana: VencimientoCompaniaRow[] = vencimientosTyped.map((v) => ({
    key: v.id,
    casoId: v.caso_id,
    numeroSiniestro: v.caso?.numero_siniestro ?? "—",
    detalle: v.tipo_evento,
    fechaFin: v.fecha_fin
  }));

  const tramitadoresPorId = new Map<string, string>();
  for (const c of (casosConTramitador ?? []) as unknown as { tramitador: { id: string; nombre: string } | null }[]) {
    if (c.tramitador) tramitadoresPorId.set(c.tramitador.id, c.tramitador.nombre);
  }
  const tramitadores = Array.from(tramitadoresPorId, ([id, nombre]) => ({ id, nombre })).sort((a, b) =>
    a.nombre.localeCompare(b.nombre)
  );

  return {
    error: errorCasos?.message ?? null,
    mesFiltro: mes ?? null,
    tramitadorFiltro: tramitadorId ?? null,
    tramitadores,
    casosAbiertos,
    casosCerradosLabel,
    casosCerrados,
    promedioTramite: promedioTramiteCompania,
    conteoPorEstado,
    maxConteo,
    casosPorTipoBaja,
    actividadReciente,
    vencimientosSemana
  };
}
