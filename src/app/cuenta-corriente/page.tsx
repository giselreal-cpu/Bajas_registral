import { createClient } from "@/lib/supabase/server";
import { aReintegrar } from "@/lib/saldoFactura";
import { getUsuarioActual } from "@/lib/auth/usuarioActual";
import { Anticipo, Cobro, EstadoFactura, ESTADOS_FACTURA, NotaCredito } from "@/types/database";
import AnticipoForm from "@/components/cuentaCorriente/AnticipoForm";
import FacturasTable from "@/components/cuentaCorriente/FacturasTable";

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

interface FacturaConDetalle {
  id: string;
  numero_factura: number;
  caso_id: string;
  tipo_receptor: "compania" | "desarmadero";
  receptor_id: string;
  monto_total: number;
  estado: EstadoFactura;
  fecha_emision: string;
  cobros: Cobro[] | null;
  notas_credito: NotaCredito[] | null;
  caso: {
    numero_siniestro: string;
    vehiculo: { dominio: string; marca: string | null; modelo: string | null } | null;
  } | null;
  movimientos_caso: { concepto: { nombre: string } | null }[] | null;
}

export default async function CuentaCorrientePage() {
  const usuarioActual = await getUsuarioActual();

  if (usuarioActual?.rol === "compania") {
    return (
      <div className="max-w-md mx-auto text-center py-16">
        <h1 className="text-lg font-semibold text-slate-900 mb-2">Sin acceso</h1>
        <p className="text-sm text-slate-500">
          Esta sección es solo para el equipo de Oltra.
        </p>
      </div>
    );
  }

  const supabase = createClient();

  const [
    { data: facturas, error },
    { data: aseguradoras },
    { data: desarmaderos },
    { data: anticipos },
    { data: cajas },
    { data: cuentas }
  ] = await Promise.all([
    supabase
      .from("facturas")
      .select(
        "*, cobros(*), notas_credito(*), caso:casos(numero_siniestro, vehiculo:vehiculos(dominio, marca, modelo)), movimientos_caso(concepto:conceptos_movimiento(nombre))"
      )
      .order("fecha_emision", { ascending: false }),
    supabase.from("aseguradoras").select("id, nombre"),
    supabase.from("desarmaderos").select("id, nombre"),
    supabase.from("anticipos").select("*"),
    supabase.from("cajas").select("*").eq("activa", true).order("nombre"),
    supabase.from("cuentas_contables").select("*").eq("imputable", true).order("codigo")
  ]);

  if (error) {
    return (
      <div className="card p-4 text-sm text-red-600">
        Error al cargar la cuenta corriente: {error.message}
      </div>
    );
  }

  const nombreDe = (tipo: string, id: string) => {
    const lista = tipo === "compania" ? aseguradoras : desarmaderos;
    return lista?.find((x) => x.id === id)?.nombre ?? "—";
  };

  interface Resumen {
    tipo: string;
    id: string;
    nombre: string;
    facturado: number;
    cobrado: number; // solo cobros (plata que entró)
    notas: number; // notas de crédito vigentes
    facturas: FacturaConDetalle[];
  }

  const resumenPorTercero = new Map<string, Resumen>();
  for (const f of (facturas as unknown as FacturaConDetalle[] | null) ?? []) {
    const clave = `${f.tipo_receptor}:${f.receptor_id}`;
    if (!resumenPorTercero.has(clave)) {
      resumenPorTercero.set(clave, {
        tipo: f.tipo_receptor,
        id: f.receptor_id,
        nombre: nombreDe(f.tipo_receptor, f.receptor_id),
        facturado: 0,
        cobrado: 0,
        notas: 0,
        facturas: []
      });
    }
    const entrada = resumenPorTercero.get(clave)!;
    entrada.facturado += Number(f.monto_total);
    entrada.cobrado += (f.cobros ?? []).filter((c) => !c.anulado).reduce((acc, c) => acc + Number(c.monto), 0);
    entrada.notas += (f.notas_credito ?? []).filter((n) => !n.anulado).reduce((acc, n) => acc + Number(n.monto), 0);
    entrada.facturas.push(f);
  }

  // Parte cobrada de más de una factura que ya está como saldo a favor.
  const conSaldoAFavor = new Set(
    ((anticipos ?? []) as { factura_origen_id?: string | null }[]).map((a) => a.factura_origen_id).filter(Boolean)
  );
  const vigente = (lista: { monto: number; anulado: boolean }[] | null | undefined) =>
    (lista ?? []).filter((x) => !x.anulado).reduce((acc, x) => acc + Number(x.monto), 0);
  function reintegroTrasladado(f: FacturaConDetalle): number {
    if (!conSaldoAFavor.has(f.id)) return 0;
    return aReintegrar(Number(f.monto_total), vigente(f.cobros), vigente(f.notas_credito));
  }

  const terceros = Array.from(resumenPorTercero.values()).sort(
    (a, b) => b.facturado - b.notas - b.cobrado - (a.facturado - a.notas - a.cobrado)
  );

  const anticiposDisponiblesDe = (tipo: string, id: string) =>
    ((anticipos as Anticipo[] | null) ?? []).filter(
      (a) => a.tipo_receptor === tipo && a.receptor_id === id && Number(a.saldo_disponible) > 0
    );

  const anticipoDisponibleDe = (tipo: string, id: string) =>
    anticiposDisponiblesDe(tipo, id).reduce((acc, a) => acc + Number(a.saldo_disponible), 0);

  const serviciosDe = (f: FacturaConDetalle) => {
    const nombres = (f.movimientos_caso ?? [])
      .map((m) => m.concepto?.nombre)
      .filter((n): n is string => !!n);
    return Array.from(new Set(nombres)).join(", ") || "—";
  };

  return (
    <div>
      <h1 className="text-xl font-semibold text-slate-900 mb-1">Cuenta corriente</h1>
      <p className="text-sm text-slate-500 mb-6">
        Saldo pendiente por compañía y desarmadero, sumando todos sus casos.
      </p>

      <div className="space-y-3">
        {terceros.map((t) => {
          // Lo cobrado de más que ya pasó a saldo a favor no se resta otra vez
          // acá: figura aparte, como pendiente de imputar. Negativo = a favor
          // sin trasladar todavía.
          const trasladado = t.facturas.reduce((acc, f) => acc + reintegroTrasladado(f), 0);
          const saldo = t.facturado - t.notas - t.cobrado + trasladado;
          const aFavorPendiente = anticiposDisponiblesDe(t.tipo, t.id)
            .filter((a) => a.factura_origen_id)
            .reduce((acc, a) => acc + Number(a.saldo_disponible), 0);
          return (
            <details key={`${t.tipo}:${t.id}`} className="card overflow-hidden">
              <summary className="cursor-pointer list-none px-4 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="font-medium text-slate-800 min-w-[180px]">{t.nombre}</span>
                <span className="text-sm text-slate-500 w-24">
                  {t.tipo === "compania" ? "Compañía" : "Desarmadero"}
                </span>
                <span className="text-sm text-slate-600">
                  Facturado <b className="font-medium">{formatCurrency(t.facturado)}</b>
                </span>
                <span className="text-sm text-slate-600">
                  Cobrado <b className="font-medium">{formatCurrency(t.cobrado)}</b>
                </span>
                {t.notas > 0 && (
                  <span className="text-sm text-slate-600">
                    Notas de crédito <b className="font-medium">{formatCurrency(t.notas)}</b>
                  </span>
                )}
                <span className={`text-sm font-medium ${saldo < -0.005 ? "text-red-700" : "text-slate-800"}`}>
                  {saldo < -0.005 ? `A favor del cliente ${formatCurrency(-saldo)}` : `Saldo ${formatCurrency(saldo)}`}
                </span>
                {aFavorPendiente > 0 && (
                  <span className="text-sm font-medium text-red-700">
                    Saldo a favor pendiente de imputar {formatCurrency(aFavorPendiente)}
                  </span>
                )}
                <span className="text-xs text-slate-400 ml-auto">
                  {t.facturas.length} factura{t.facturas.length === 1 ? "" : "s"} — ver detalle
                </span>
              </summary>

              <div className="border-t border-slate-100 px-4 py-3 space-y-3">
                <div className="flex flex-wrap justify-end gap-2">
                  <a
                    href={`/api/cuenta-corriente/export-seleccion?tipo=${t.tipo}&id=${t.id}`}
                    className="btn-secondary text-xs"
                    title="Dominio, tipo de baja, marca/modelo/año, Valor InfoAuto, % y saldo de todas las facturas, estén saldadas o no"
                  >
                    Descargar Excel de todas las facturas
                  </a>
                  <a
                    href={`/api/cuenta-corriente/export?tipo=${t.tipo}&id=${t.id}`}
                    className="btn-secondary text-xs"
                  >
                    Descargar reporte (Excel)
                  </a>
                </div>
                <AnticipoForm
                  tipo={t.tipo as "compania" | "desarmadero"}
                  receptorId={t.id}
                  saldoDisponible={anticipoDisponibleDe(t.tipo, t.id)}
                  anticipos={anticiposDisponiblesDe(t.tipo, t.id)}
                  cajas={cajas ?? []}
                  cuentas={cuentas ?? []}
                />

                <FacturasTable
                  anticipos={anticiposDisponiblesDe(t.tipo, t.id)}
                  facturas={[...t.facturas]
                    .sort((a, b) => (a.fecha_emision < b.fecha_emision ? 1 : -1))
                    .map((f) => {
                      const cobradoFactura = (f.cobros ?? [])
                        .filter((c) => !c.anulado)
                        .reduce((acc, c) => acc + Number(c.monto), 0);
                      const notasFactura = (f.notas_credito ?? [])
                        .filter((n) => !n.anulado)
                        .reduce((acc, n) => acc + Number(n.monto), 0);
                      return {
                        id: f.id,
                        numero_factura: f.numero_factura,
                        caso_id: f.caso_id,
                        casoTexto:
                          [f.caso?.vehiculo?.marca, f.caso?.vehiculo?.modelo].filter(Boolean).join(" ") ||
                          f.caso?.numero_siniestro ||
                          "—",
                        dominio: f.caso?.vehiculo?.dominio ?? null,
                        servicios: serviciosDe(f),
                        fecha: f.fecha_emision,
                        total: Number(f.monto_total),
                        cobrado: cobradoFactura,
                        saldo: Number(f.monto_total) - notasFactura - cobradoFactura + reintegroTrasladado(f),
                        estadoLabel: ESTADOS_FACTURA.find((e) => e.value === f.estado)?.label ?? f.estado,
                        estadoClase: estadoFacturaBadgeClass(f.estado)
                      };
                    })}
                />
              </div>
            </details>
          );
        })}
        {terceros.length === 0 && (
          <div className="card p-8 text-center text-slate-500">Todavía no hay facturas generadas.</div>
        )}
      </div>
    </div>
  );
}
