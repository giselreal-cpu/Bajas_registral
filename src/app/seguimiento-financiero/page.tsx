import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActual } from "@/lib/auth/usuarioActual";
import { ESTADOS, EstadoFactura, ESTADOS_FACTURA } from "@/types/database";
import MovimientoPagadoToggle from "@/components/casos/MovimientoPagadoToggle";
import { puedeAprobarMovimiento } from "@/lib/permisosFinancieros";
import { obtenerCashFlow } from "@/lib/cashFlow";
import { ETIQUETA_ESTADO_COBRO, obtenerCasos04cSinCobro } from "@/lib/seguimiento04c";
import { obtenerBajasPagadasSinFactura } from "@/lib/seguimientoFacturaCompania";
import type { SupabaseClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

function formatCurrency(value: number): string {
  return value.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
}

function estadoFacturaBadgeClass(estado: string) {
  switch (estado) {
    case "cobrado_total":
      return "bg-emerald-100 text-emerald-700";
    case "cobrado_parcial":
      return "bg-amber-100 text-amber-700";
    default:
      return "bg-slate-100 text-slate-600";
  }
}

const PAGO_COMPANIA = "Pago a la compañía";

// Este reporte es específico del trámite 04D/04 Digital (a pedido del
// usuario) — otros tipos de baja no pasan por el mismo circuito de
// "pago a la compañía" y no corresponde incluirlos acá.
const TIPOS_BAJA_PAGO_COMPANIA = ["04D", "04 Digital"];

interface CasoCerradoReporte {
  id: string;
  numero_siniestro: string;
  fecha_cierre: string | null;
  tramitador_nombre: string | null;
  aseguradora: { nombre: string } | null;
  desarmadero: { nombre: string } | null;
  tipo_baja: { nombre: string } | null;
  vehiculo: { dominio: string; marca: string | null; modelo: string | null; anio: number | null } | null;
  movimientos_caso: {
    monto: number;
    pagado: boolean;
    aprobado: boolean;
    anulado: boolean;
    concepto: { nombre: string } | null;
  }[];
}

interface CasoReporte {
  id: string;
  numero_siniestro: string;
  aseguradora: { nombre: string } | null;
  desarmadero: { nombre: string } | null;
  vehiculo: { dominio: string } | null;
  movimientos_caso: {
    id: string;
    monto: number;
    fecha: string;
    observacion: string | null;
    pagado: boolean;
    aprobado: boolean;
    anulado: boolean;
    concepto: { nombre: string; tipo: string } | null;
  }[];
  facturas: {
    id: string;
    numero_factura: number;
    tipo_receptor: "compania" | "desarmadero";
    monto_total: number;
    estado: EstadoFactura;
    fecha_emision: string;
    cobros: { monto: number; anulado: boolean }[];
    notas_credito: { monto: number; anulado: boolean }[];
  }[];
}

export default async function SeguimientoFinancieroPage({
  searchParams
}: {
  searchParams: { compania_04c?: string; compania_fc?: string };
}) {
  const usuarioActual = await getUsuarioActual();

  if (usuarioActual?.rol === "compania") {
    return (
      <div className="max-w-md mx-auto text-center py-16">
        <h1 className="text-lg font-semibold text-slate-900 mb-2">Sin acceso</h1>
        <p className="text-sm text-slate-500">Esta sección es solo para el equipo de Oltra.</p>
      </div>
    );
  }

  const supabase = createClient();
  const companiaFiltro04c = searchParams.compania_04c || "";

  const companiaFiltroFc = searchParams.compania_fc || "";

  const [casos04c, bajasSinFactura, { data: aseguradorasLista }] = await Promise.all([
    obtenerCasos04cSinCobro(supabase as unknown as SupabaseClient, companiaFiltro04c || null).catch(() => null),
    obtenerBajasPagadasSinFactura(supabase as unknown as SupabaseClient, companiaFiltroFc || null).catch(() => null),
    supabase.from("aseguradoras").select("id, nombre").order("nombre")
  ]);

  const [{ data: casos, error }, { data: casosCerrados, error: errorCerrados }, cashFlow] = await Promise.all([
    supabase
      .from("casos")
      .select(
        `
        id, numero_siniestro,
        aseguradora:aseguradoras(nombre),
        desarmadero:desarmaderos(nombre),
        vehiculo:vehiculos(dominio),
        movimientos_caso(id, monto, fecha, observacion, pagado, aprobado, anulado, concepto:conceptos_movimiento(nombre, tipo)),
        facturas(id, numero_factura, tipo_receptor, monto_total, estado, fecha_emision, cobros(monto, anulado), notas_credito(monto, anulado))
      `
      )
      .order("numero_caso", { ascending: false }),
    supabase
      .from("casos")
      .select(
        `
        id, numero_siniestro, fecha_cierre, tramitador_nombre,
        aseguradora:aseguradoras(nombre),
        desarmadero:desarmaderos(nombre),
        tipo_baja:tipos_baja(nombre),
        vehiculo:vehiculos(dominio, marca, modelo, anio),
        movimientos_caso(monto, pagado, aprobado, anulado, concepto:conceptos_movimiento(nombre))
      `
      )
      .eq("estado", "cerrado"),
    obtenerCashFlow()
  ]);

  if (error) {
    return (
      <div className="card p-4 text-sm text-red-600">
        Error al cargar el seguimiento financiero: {error.message}
      </div>
    );
  }

  // Casos cerrados con saldo pendiente en "Pago a la compañía" — sea
  // porque ni siquiera se cargó ese movimiento, o porque se cargó pero
  // queda algo sin tildar "pagado". Puede haber más de un movimiento con
  // ese concepto (ej. un pago parcial ya hecho y el resto pendiente), por
  // eso se suman todos en vez de mirar solo el primero.
  const casosPendientesPagoCompania = (
    (errorCerrados ? [] : (casosCerrados as unknown as CasoCerradoReporte[] | null)) ?? []
  )
    .filter((c) => c.tipo_baja?.nombre && TIPOS_BAJA_PAGO_COMPANIA.includes(c.tipo_baja.nombre))
    .map((c) => {
      const movimientosPago = c.movimientos_caso.filter(
        (m) => m.concepto?.nombre === PAGO_COMPANIA && m.aprobado && !m.anulado
      );
      const pendientePago = movimientosPago
        .filter((m) => !m.pagado)
        .reduce((acc, m) => acc + Number(m.monto), 0);
      const pagadoPago = movimientosPago
        .filter((m) => m.pagado)
        .reduce((acc, m) => acc + Number(m.monto), 0);
      return { ...c, movimientosPago, pendientePago, pagadoPago };
    })
    .filter((c) => c.movimientosPago.length === 0 || c.pendientePago > 0);

  interface GrupoMes {
    mes: string;
    casos: typeof casosPendientesPagoCompania;
  }
  const gruposPorCompania = new Map<string, { nombre: string; meses: Map<string, GrupoMes> }>();
  for (const c of casosPendientesPagoCompania) {
    const compania = c.aseguradora?.nombre ?? "Sin aseguradora";
    const mesKey = c.fecha_cierre ? c.fecha_cierre.slice(0, 7) : "Sin fecha de cierre";
    if (!gruposPorCompania.has(compania)) {
      gruposPorCompania.set(compania, { nombre: compania, meses: new Map() });
    }
    const grupo = gruposPorCompania.get(compania)!;
    if (!grupo.meses.has(mesKey)) grupo.meses.set(mesKey, { mes: mesKey, casos: [] });
    grupo.meses.get(mesKey)!.casos.push(c);
  }
  const companiasPendientes = Array.from(gruposPorCompania.values()).sort(
    (a, b) => b.meses.size - a.meses.size || a.nombre.localeCompare(b.nombre)
  );

  const nombreMes = (mesKey: string) => {
    if (mesKey === "Sin fecha de cierre") return mesKey;
    const [anio, mes] = mesKey.split("-").map(Number);
    const texto = new Date(anio, mes - 1, 1).toLocaleDateString("es-AR", {
      month: "long",
      year: "numeric"
    });
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  };

  const casosConActividad = ((casos as unknown as CasoReporte[]) ?? [])
    .map((c) => {
      const egresos = c.movimientos_caso.filter(
        (m) => m.concepto?.tipo === "egreso" && m.aprobado && !m.anulado
      );
      const egresosPendientes = egresos.filter((m) => !m.pagado);
      const egresosPagados = egresos.filter((m) => m.pagado);
      const totalPendientePago = egresosPendientes.reduce((acc, m) => acc + Number(m.monto), 0);
      const totalPagado = egresosPagados.reduce((acc, m) => acc + Number(m.monto), 0);

      const facturasConSaldo = c.facturas.map((f) => {
        // "Cobrado" es solo plata que entró; la nota de crédito achica el saldo.
        const cobrado = f.cobros.filter((cob) => !cob.anulado).reduce((acc, cob) => acc + Number(cob.monto), 0);
        const notas = f.notas_credito.filter((n) => !n.anulado).reduce((acc, n) => acc + Number(n.monto), 0);
        // Lo cobrado de más (saldo a favor del cliente) no resta de lo pendiente.
        return { ...f, cobrado, saldo: Math.max(Number(f.monto_total) - notas - cobrado, 0) };
      });
      const totalPendienteCobro = facturasConSaldo.reduce((acc, f) => acc + f.saldo, 0);

      return {
        ...c,
        egresos,
        totalPendientePago,
        totalPagado,
        facturasConSaldo,
        totalPendienteCobro
      };
    })
    .filter((c) => c.totalPendienteCobro > 0 || c.totalPendientePago > 0)
    .sort(
      (a, b) =>
        b.totalPendienteCobro + b.totalPendientePago - (a.totalPendienteCobro + a.totalPendientePago)
    );

  const totalGeneralPendienteCobro = casosConActividad.reduce((acc, c) => acc + c.totalPendienteCobro, 0);
  const totalGeneralPendientePago = casosConActividad.reduce((acc, c) => acc + c.totalPendientePago, 0);
  const totalGeneralPagado = casosConActividad.reduce((acc, c) => acc + c.totalPagado, 0);

  return (
    <div>
      <h1 className="text-xl font-semibold text-slate-900 mb-1">Seguimiento financiero</h1>
      <p className="text-sm text-slate-500 mb-6">
        Proyección de cobros y pagos, y el detalle por caso de lo que todavía falta cobrar
        (facturas sin saldar) o pagar (egresos aprobados sin marcar como pagados). Los casos ya
        saldados no aparecen en el listado de abajo.
      </p>

      <section className="card p-4 mb-6">
        <h2 className="font-medium text-slate-800 mb-1">Cash flow proyectado</h2>
        <p className="text-xs text-slate-400 mb-3">
          Semana a semana, a partir de lo que ya está cargado en el sistema: el saldo de las
          facturas sin cobrar (por su fecha de vencimiento) y los egresos aprobados sin marcar
          como pagados (por su fecha). No es una previsión de negocio nuevo, solo distribuye en
          el tiempo lo que ya se sabe que falta cobrar o pagar. Lo vencido se suma en la semana
          actual.
        </p>
        <div className="flex flex-wrap gap-4 mb-4 text-sm">
          <div>
            <span className="text-slate-500">Liquidez actual: </span>
            <b className="text-slate-800">{formatCurrency(cashFlow.liquidezActual)}</b>
          </div>
          {cashFlow.vencidoSinCobrar > 0 && (
            <div>
              <span className="text-slate-500">De lo cual vencido sin cobrar: </span>
              <b className="text-red-700">{formatCurrency(cashFlow.vencidoSinCobrar)}</b>
            </div>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-slate-500">
              <tr>
                <th className="py-1 pr-4 font-medium">Semana</th>
                <th className="py-1 pr-4 font-medium text-right">Por cobrar</th>
                <th className="py-1 pr-4 font-medium text-right">Por pagar</th>
                <th className="py-1 pr-4 font-medium text-right">Neto</th>
                <th className="py-1 pr-4 font-medium text-right">Liquidez proyectada</th>
              </tr>
            </thead>
            <tbody>
              {cashFlow.semanas.map((s, i) => (
                <tr key={s.inicio} className="border-t border-slate-100">
                  <td className="py-1.5 pr-4 whitespace-nowrap">
                    {i === 0 ? "Esta semana" : `Semana del ${new Date(s.inicio + "T00:00:00").toLocaleDateString("es-AR")}`}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-emerald-700">
                    {s.porCobrar > 0 ? formatCurrency(s.porCobrar) : "—"}
                  </td>
                  <td className="py-1.5 pr-4 text-right text-red-700">
                    {s.porPagar > 0 ? `− ${formatCurrency(s.porPagar)}` : "—"}
                  </td>
                  <td
                    className={`py-1.5 pr-4 text-right font-medium ${
                      s.neto >= 0 ? "text-slate-700" : "text-red-700"
                    }`}
                  >
                    {formatCurrency(s.neto)}
                  </td>
                  <td
                    className={`py-1.5 pr-4 text-right font-semibold ${
                      s.liquidezProyectada >= 0 ? "text-slate-800" : "text-red-800"
                    }`}
                  >
                    {formatCurrency(s.liquidezProyectada)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="card p-4 bg-emerald-50 border-emerald-100">
          <div className="text-xs text-emerald-700">Pendiente por cobrar</div>
          <div className="text-xl font-semibold text-emerald-800">
            {formatCurrency(totalGeneralPendienteCobro)}
          </div>
        </div>
        <div className="card p-4 bg-red-50 border-red-100">
          <div className="text-xs text-red-700">Pendiente por pagar</div>
          <div className="text-xl font-semibold text-red-800">
            {formatCurrency(totalGeneralPendientePago)}
          </div>
        </div>
        <div className="card p-4 bg-slate-50 border-slate-200">
          <div className="text-xs text-slate-500">Ya pagado</div>
          <div className="text-xl font-semibold text-slate-700">
            {formatCurrency(totalGeneralPagado)}
          </div>
        </div>
      </div>

      <section className="card p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="font-medium text-slate-800">
            Casos cerrados pendientes de pago a compañía ({casosPendientesPagoCompania.length})
          </h2>
          {casosPendientesPagoCompania.length > 0 && (
            <a
              href="/api/seguimiento-financiero/pendientes-pago-compania/export"
              className="btn-secondary text-xs"
            >
              Descargar reporte (Excel)
            </a>
          )}
        </div>
        <p className="text-xs text-slate-400 mb-3">
          Solo casos 04D / 04 Digital donde todavía no se cargó el movimiento de &quot;Pago a la
          compañía&quot;, o queda saldo sin tildar como pagado (incluye el caso de un pago parcial
          ya pagado y otro pendiente). Agrupados por compañía y mes de cierre.
        </p>

        {companiasPendientes.length === 0 ? (
          <p className="text-sm text-slate-500">No hay casos cerrados pendientes de pago a compañía.</p>
        ) : (
          <div className="space-y-2">
            {companiasPendientes.map((g) => {
              const totalCasos = Array.from(g.meses.values()).reduce((acc, m) => acc + m.casos.length, 0);
              return (
                <details key={g.nombre} className="rounded-md border border-slate-100 overflow-hidden">
                  <summary className="cursor-pointer list-none px-3 py-2 flex items-center justify-between text-sm hover:bg-slate-50">
                    <span className="text-slate-700">{g.nombre}</span>
                    <span className="badge bg-amber-100 text-amber-800">{totalCasos}</span>
                  </summary>
                  <div className="border-t border-slate-100 divide-y divide-slate-100">
                    {Array.from(g.meses.values())
                      .sort((a, b) => b.mes.localeCompare(a.mes))
                      .map((m) => {
                        const totalPendienteMes = m.casos.reduce((acc, c) => acc + c.pendientePago, 0);
                        return (
                        <div key={m.mes} className="px-3 py-2">
                          <p className="text-xs font-semibold uppercase tracking-wide mb-1 flex items-center justify-between gap-2">
                            <span className="text-slate-500">{nombreMes(m.mes)}</span>
                            <span className="text-red-700 normal-case tracking-normal">
                              Total pendiente: {formatCurrency(totalPendienteMes)}
                            </span>
                          </p>
                          <div className="space-y-1">
                            {m.casos.map((c) => (
                              <div
                                key={c.id}
                                className="flex items-center justify-between gap-3 text-sm py-1"
                              >
                                <Link
                                  href={`/casos/${c.id}`}
                                  className="text-brand-600 hover:underline"
                                >
                                  {c.numero_siniestro}
                                  {c.vehiculo?.dominio && (
                                    <span className="text-slate-400"> · {c.vehiculo.dominio}</span>
                                  )}
                                </Link>
                                <span className="text-slate-500">
                                  {c.movimientosPago.length === 0
                                    ? "Sin cargar"
                                    : c.pagadoPago > 0
                                      ? `Pendiente ${formatCurrency(c.pendientePago)} (ya pagado ${formatCurrency(c.pagadoPago)})`
                                      : formatCurrency(c.pendientePago)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                        );
                      })}
                  </div>
                </details>
              );
            })}
          </div>
        )}
      </section>

      <section className="card p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="font-medium text-slate-800">
            Casos 04C con documentación enviada y sin cobro a la compañía
            {casos04c ? ` (${casos04c.length})` : ""}
          </h2>
          {casos04c && casos04c.length > 0 && (
            <a
              href={`/api/seguimiento-financiero/04c-sin-cobro-compania/export${
                companiaFiltro04c ? `?aseguradora_id=${companiaFiltro04c}` : ""
              }`}
              className="btn-secondary text-xs"
            >
              Descargar reporte (Excel)
            </a>
          )}
        </div>
        <p className="text-xs text-slate-400 mb-3">
          Casos de tipo de baja 04C donde el evento &quot;Envío de documentación Cía&quot; ya está
          completado y todavía no se cobró a la compañía por completo: sin cargar el cobro, cargado
          sin facturar, facturado sin cobrar o cobrado en forma parcial. Ordenados del envío más
          antiguo al más reciente.
        </p>

        <form method="get" className="flex flex-wrap items-end gap-2 mb-3">
          {companiaFiltroFc && <input type="hidden" name="compania_fc" value={companiaFiltroFc} />}
          <div>
            <label className="label">Compañía</label>
            <select name="compania_04c" defaultValue={companiaFiltro04c} className="input w-64">
              <option value="">Todas</option>
              {(aseguradorasLista ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
          <button className="btn-secondary text-sm" type="submit">
            Filtrar
          </button>
          {companiaFiltro04c && (
            <Link
              href={`/seguimiento-financiero${companiaFiltroFc ? `?compania_fc=${companiaFiltroFc}` : ""}`}
              className="btn-secondary text-sm"
            >
              Quitar filtro
            </Link>
          )}
        </form>

        {casos04c === null ? (
          <p className="text-sm text-red-600">No se pudo cargar el listado de casos 04C.</p>
        ) : casos04c.length === 0 ? (
          <p className="text-sm text-slate-500">
            No hay casos 04C con documentación enviada pendientes de cobro a la compañía.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-slate-500">
                <tr>
                  <th className="py-1 pr-4 font-medium">Caso</th>
                  <th className="py-1 pr-4 font-medium">Compañía</th>
                  <th className="py-1 pr-4 font-medium">Estado</th>
                  <th className="py-1 pr-4 font-medium">Envío de documentación</th>
                  <th className="py-1 pr-4 font-medium">Situación del cobro</th>
                  <th className="py-1 pr-4 font-medium text-right">A cobrar</th>
                </tr>
              </thead>
              <tbody>
                {casos04c.map((c) => (
                  <tr key={c.id} className="border-t border-slate-100">
                    <td className="py-1.5 pr-4">
                      <Link href={`/casos/${c.id}`} className="text-brand-600 hover:underline">
                        {c.numero_siniestro}
                        {c.dominio && <span className="text-slate-400"> · {c.dominio}</span>}
                      </Link>
                    </td>
                    <td className="py-1.5 pr-4 text-slate-600">{c.aseguradora}</td>
                    <td className="py-1.5 pr-4 text-slate-500">
                      {ESTADOS.find((e) => e.value === c.estado)?.label ?? c.estado}
                    </td>
                    <td className="py-1.5 pr-4 text-slate-500 whitespace-nowrap">
                      {c.fecha_envio ? new Date(c.fecha_envio + "T00:00:00").toLocaleDateString("es-AR") : "—"}
                      {c.dias_desde_envio !== null && (
                        <span className="text-slate-400"> · hace {c.dias_desde_envio} d</span>
                      )}
                    </td>
                    <td className="py-1.5 pr-4">
                      <span
                        className={`badge ${
                          c.estado_cobro === "cobrado_parcial"
                            ? "bg-amber-100 text-amber-700"
                            : c.estado_cobro === "sin_cargar"
                              ? "bg-red-100 text-red-700"
                              : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ETIQUETA_ESTADO_COBRO[c.estado_cobro]}
                      </span>
                    </td>
                    <td className="py-1.5 pr-4 text-right font-medium">
                      {c.importe !== null ? formatCurrency(c.importe) : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card p-4 mb-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
          <h2 className="font-medium text-slate-800">
            Bajas pagadas sin factura de la compañía
            {bajasSinFactura ? ` (${bajasSinFactura.length})` : ""}
          </h2>
          {bajasSinFactura && bajasSinFactura.length > 0 && (
            <a
              href={`/api/seguimiento-financiero/bajas-pagadas-sin-factura/export${
                companiaFiltroFc ? `?aseguradora_id=${companiaFiltroFc}` : ""
              }`}
              className="btn-secondary text-xs"
            >
              Descargar reporte (Excel)
            </a>
          )}
        </div>
        <p className="text-xs text-slate-400 mb-3">
          Casos con &quot;Pago a la compañía&quot; ya pagado de los que todavía no se registró la factura
          que emite la compañía. Se marca como recibida desde el detalle financiero del caso, en el
          movimiento de pago. Ordenadas del pago más antiguo al más reciente.
        </p>

        <form method="get" className="flex flex-wrap items-end gap-2 mb-3">
          {companiaFiltro04c && <input type="hidden" name="compania_04c" value={companiaFiltro04c} />}
          <div>
            <label className="label">Compañía</label>
            <select name="compania_fc" defaultValue={companiaFiltroFc} className="input w-64">
              <option value="">Todas</option>
              {(aseguradorasLista ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
          <button className="btn-secondary text-sm" type="submit">
            Filtrar
          </button>
          {companiaFiltroFc && (
            <Link
              href={`/seguimiento-financiero${companiaFiltro04c ? `?compania_04c=${companiaFiltro04c}` : ""}`}
              className="btn-secondary text-sm"
            >
              Quitar filtro
            </Link>
          )}
        </form>

        {bajasSinFactura === null ? (
          <p className="text-sm text-red-600">
            No se pudo cargar el listado. Verificá que esté aplicada la migración 0072.
          </p>
        ) : bajasSinFactura.length === 0 ? (
          <p className="text-sm text-slate-500">No hay bajas pagadas pendientes de factura de la compañía.</p>
        ) : (
          <>
            <p className="text-sm text-slate-600 mb-2">
              Total pagado sin factura:{" "}
              <b className="font-medium">{formatCurrency(bajasSinFactura.reduce((a, b) => a + b.monto, 0))}</b>
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-left text-slate-500">
                  <tr>
                    <th className="py-1 pr-4 font-medium">Caso</th>
                    <th className="py-1 pr-4 font-medium">Compañía</th>
                    <th className="py-1 pr-4 font-medium">Tipo de baja</th>
                    <th className="py-1 pr-4 font-medium">Fecha de pago</th>
                    <th className="py-1 pr-4 font-medium text-right">Monto pagado</th>
                  </tr>
                </thead>
                <tbody>
                  {bajasSinFactura.map((b) => (
                    <tr key={b.caso_id} className="border-t border-slate-100">
                      <td className="py-1.5 pr-4">
                        <Link href={`/casos/${b.caso_id}/rentabilidad`} className="text-brand-600 hover:underline">
                          {b.numero_siniestro}
                          {b.dominio && <span className="text-slate-400"> · {b.dominio}</span>}
                        </Link>
                      </td>
                      <td className="py-1.5 pr-4 text-slate-600">{b.aseguradora}</td>
                      <td className="py-1.5 pr-4 text-slate-500">{b.tipo_baja || "—"}</td>
                      <td className="py-1.5 pr-4 text-slate-500 whitespace-nowrap">
                        {b.fecha_pago ? new Date(b.fecha_pago + "T00:00:00").toLocaleDateString("es-AR") : "—"}
                        {b.dias_desde_pago !== null && (
                          <span className="text-slate-400"> · hace {b.dias_desde_pago} d</span>
                        )}
                      </td>
                      <td className="py-1.5 pr-4 text-right font-medium">{formatCurrency(b.monto)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <div className="space-y-3">
        {casosConActividad.map((c) => (
          <details key={c.id} className="card overflow-hidden">
            <summary className="cursor-pointer list-none px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link
                href={`/casos/${c.id}`}
                className="font-medium text-brand-600 hover:underline min-w-[140px]"
              >
                {c.numero_siniestro}
              </Link>
              <span className="text-sm text-slate-500">
                {c.aseguradora?.nombre ?? "—"}
                {c.vehiculo?.dominio && ` · ${c.vehiculo.dominio}`}
              </span>
              {c.totalPendienteCobro > 0 && (
                <span className="text-sm text-emerald-700">
                  Pendiente de cobro <b className="font-medium">{formatCurrency(c.totalPendienteCobro)}</b>
                </span>
              )}
              {c.totalPendientePago > 0 && (
                <span className="text-sm text-red-700">
                  Pendiente de pago <b className="font-medium">{formatCurrency(c.totalPendientePago)}</b>
                </span>
              )}
              <span className="text-xs text-slate-400 ml-auto">ver detalle</span>
            </summary>

            <div className="border-t border-slate-100 px-4 py-3 space-y-4">
              {c.facturasConSaldo.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                    Facturas (pendiente de cobro)
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-slate-500">
                        <tr>
                          <th className="py-1 pr-4 font-medium">N°</th>
                          <th className="py-1 pr-4 font-medium">Receptor</th>
                          <th className="py-1 pr-4 font-medium">Fecha</th>
                          <th className="py-1 pr-4 font-medium">Total</th>
                          <th className="py-1 pr-4 font-medium">Cobrado</th>
                          <th className="py-1 pr-4 font-medium">Saldo</th>
                          <th className="py-1 pr-4 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.facturasConSaldo.map((f) => (
                          <tr key={f.id} className="border-t border-slate-100">
                            <td className="py-1.5 pr-4">N° {f.numero_factura}</td>
                            <td className="py-1.5 pr-4">
                              {f.tipo_receptor === "compania"
                                ? c.aseguradora?.nombre ?? "Compañía"
                                : c.desarmadero?.nombre ?? "Desarmadero"}
                            </td>
                            <td className="py-1.5 pr-4 text-slate-500">
                              {new Date(f.fecha_emision + "T00:00:00").toLocaleDateString("es-AR")}
                            </td>
                            <td className="py-1.5 pr-4">{formatCurrency(f.monto_total)}</td>
                            <td className="py-1.5 pr-4">{formatCurrency(f.cobrado)}</td>
                            <td className="py-1.5 pr-4 font-medium">{formatCurrency(f.saldo)}</td>
                            <td className="py-1.5 pr-4">
                              <span className={`badge ${estadoFacturaBadgeClass(f.estado)}`}>
                                {ESTADOS_FACTURA.find((e) => e.value === f.estado)?.label ?? f.estado}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {c.egresos.length > 0 && (
                <div>
                  <h3 className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                    Egresos cargados
                  </h3>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="text-left text-slate-500">
                        <tr>
                          <th className="py-1 pr-4 font-medium">Concepto</th>
                          <th className="py-1 pr-4 font-medium">Fecha</th>
                          <th className="py-1 pr-4 font-medium">Monto</th>
                          <th className="py-1 pr-4 font-medium">Observación</th>
                          <th className="py-1 pr-4 font-medium">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.egresos.map((m) => (
                          <tr key={m.id} className="border-t border-slate-100">
                            <td className="py-1.5 pr-4">{m.concepto?.nombre ?? "—"}</td>
                            <td className="py-1.5 pr-4 text-slate-500">
                              {new Date(m.fecha + "T00:00:00").toLocaleDateString("es-AR")}
                            </td>
                            <td className="py-1.5 pr-4 font-medium">{formatCurrency(m.monto)}</td>
                            <td className="py-1.5 pr-4 text-slate-500">{m.observacion || "—"}</td>
                            <td className="py-1.5 pr-4">
                              <MovimientoPagadoToggle
                                movimientoId={m.id}
                                pagado={m.pagado}
                                puedeMarcarPagado={puedeAprobarMovimiento(usuarioActual?.rol, m.concepto?.nombre)}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </details>
        ))}
        {casosConActividad.length === 0 && (
          <div className="card p-8 text-center text-slate-500">
            No hay casos con movimientos financieros pendientes.
          </div>
        )}
      </div>
    </div>
  );
}
