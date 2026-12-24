"use client";

import { useEffect, useState } from "react";
import {
  Anticipo,
  Caja,
  CasoConRelaciones,
  ComercialAseguradora,
  ConceptoMovimiento,
  CuentaContable,
  ESTADOS_FACTURA,
  Factura,
  MovimientoCaso,
  RolUsuario,
  TipoReceptor
} from "@/types/database";
import { puedeAprobarMovimiento } from "@/lib/permisosFinancieros";
import { aReintegrar, netoCobrado } from "@/lib/saldoFactura";
import MovimientoPagadoToggle from "./MovimientoPagadoToggle";
import FacturaCompaniaMovimiento from "./FacturaCompaniaMovimiento";

function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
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

interface Props {
  casoId: string;
  caso: CasoConRelaciones;
  esAdministrador: boolean;
  rol?: RolUsuario | null;
}

interface FormMovimiento {
  concepto_id: string;
  monto: string;
  fecha: string;
  observacion: string;
  pagado: boolean;
  factura_a: boolean;
  caja_id: string;
  cuenta_contable_id: string;
}

function formVacio(): FormMovimiento {
  return {
    concepto_id: "",
    monto: "",
    fecha: new Date().toISOString().slice(0, 10),
    observacion: "",
    pagado: false,
    factura_a: false,
    caja_id: "",
    cuenta_contable_id: ""
  };
}

export default function RentabilidadSection({ casoId, caso, esAdministrador, rol }: Props) {
  const [conceptos, setConceptos] = useState<ConceptoMovimiento[]>([]);
  const [cajas, setCajas] = useState<Caja[]>([]);
  const [cuentas, setCuentas] = useState<CuentaContable[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoCaso[] | null>(null);
  const [facturas, setFacturas] = useState<Factura[] | null>(null);
  const [comercial, setComercial] = useState<ComercialAseguradora | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState<FormMovimiento>(formVacio());
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<FormMovimiento>(formVacio());

  const [showFacturaForm, setShowFacturaForm] = useState(false);
  const [tipoReceptor, setTipoReceptor] = useState<TipoReceptor>("compania");
  const [seleccionados, setSeleccionados] = useState<string[]>([]);
  const [facturaFechaVencimiento, setFacturaFechaVencimiento] = useState("");
  const [facturaFormaPagoTipo, setFacturaFormaPagoTipo] = useState("");
  const [facturaFormaPagoOtro, setFacturaFormaPagoOtro] = useState("");
  const [facturaCuentasModo, setFacturaCuentasModo] = useState<"completo" | "fraccionado">("completo");
  const [facturaCuentaCompleta, setFacturaCuentaCompleta] = useState("");
  const [facturaCuentasFraccionado, setFacturaCuentasFraccionado] = useState<
    { cuenta_bancaria: string; monto: string }[]
  >([{ cuenta_bancaria: "", monto: "" }]);
  const [savingFactura, setSavingFactura] = useState(false);

  const [cobroFacturaId, setCobroFacturaId] = useState<string | null>(null);
  const [cobroMonto, setCobroMonto] = useState("");
  const [cobroMedioPago, setCobroMedioPago] = useState("");
  const [cobroFecha, setCobroFecha] = useState("");
  const [editandoCobroId, setEditandoCobroId] = useState<string | null>(null);
  const [editandoCobroFecha, setEditandoCobroFecha] = useState("");
  const [cobroCajaId, setCobroCajaId] = useState("");
  const [cobroCuentaContableId, setCobroCuentaContableId] = useState("");
  const [savingCobro, setSavingCobro] = useState(false);

  const [anticiposCompania, setAnticiposCompania] = useState<Anticipo[]>([]);
  const [anticiposDesarmadero, setAnticiposDesarmadero] = useState<Anticipo[]>([]);
  const [anticipoFacturaId, setAnticipoFacturaId] = useState<string | null>(null);
  const [anticipoId, setAnticipoId] = useState("");
  const [anticipoMonto, setAnticipoMonto] = useState("");
  const [savingAnticipo, setSavingAnticipo] = useState(false);

  const [notaFacturaId, setNotaFacturaId] = useState<string | null>(null);
  const [notaMonto, setNotaMonto] = useState("");
  const [notaMotivo, setNotaMotivo] = useState("");
  const [savingNota, setSavingNota] = useState(false);

  async function loadMovimientos() {
    const res = await fetch(`/api/casos/${casoId}/movimientos`);
    const json = await res.json();
    if (res.ok) setMovimientos(json.data);
    else setError(json.error);
  }

  async function loadFacturas() {
    // Cobros y notas de crédito cambian los saldos a favor: se recargan juntos.
    loadAnticipos();
    const res = await fetch(`/api/casos/${casoId}/facturas`);
    const json = await res.json();
    if (res.ok) setFacturas(json.data);
    else setError(json.error);
  }

  async function loadAnticipos() {
    if (caso.aseguradora_id) {
      const res = await fetch(`/api/anticipos?tipo=compania&receptor_id=${caso.aseguradora_id}`);
      const json = await res.json();
      if (res.ok) setAnticiposCompania(json.data ?? []);
    }
    if (caso.desarmadero_id) {
      const res = await fetch(`/api/anticipos?tipo=desarmadero&receptor_id=${caso.desarmadero_id}`);
      const json = await res.json();
      if (res.ok) setAnticiposDesarmadero(json.data ?? []);
    }
  }

  useEffect(() => {
    fetch("/api/conceptos-movimiento")
      .then((r) => r.json())
      .then((j) => setConceptos(j.data ?? []));
    fetch("/api/cajas")
      .then((r) => r.json())
      .then((j) => setCajas(j.data ?? []));
    fetch("/api/cuentas-contables")
      .then((r) => r.json())
      .then((j) => setCuentas(j.data ?? []));
    loadMovimientos();
    loadFacturas();
    if (caso.aseguradora_id) {
      fetch(`/api/aseguradoras/${caso.aseguradora_id}/comercial`)
        .then((r) => r.json())
        .then((j) => setComercial(j.data ?? null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [casoId]);

  // Solo cuentas imputables (no las de agrupación del plan de cuentas) y
  // del mismo tipo que el concepto elegido — evita mezclar cuentas de
  // Activo/Pasivo/PN (que son parte del plan de cuentas completo pero no
  // se imputan movimientos de caso contra ellas) en un selector pensado
  // para ingresos/egresos.
  function cuentasParaConcepto(conceptoId: string) {
    const concepto = conceptos.find((c) => c.id === conceptoId);
    return cuentas.filter(
      (cc) =>
        cc.imputable &&
        (cc.tipo === "ingreso" || cc.tipo === "egreso") &&
        (!concepto || cc.tipo === concepto.tipo)
    );
  }

  function anticiposDe(f: Factura): Anticipo[] {
    const lista = f.tipo_receptor === "compania" ? anticiposCompania : anticiposDesarmadero;
    return lista.filter((a) => a.saldo_disponible > 0);
  }

  function montoSugerido(conceptoId: string): string {
    const concepto = conceptos.find((c) => c.id === conceptoId);
    if (!concepto || !comercial) return "";

    if (concepto.nombre === "Cobro al desarmadero" && comercial.porcentaje_desarmadero && caso.valor_infoauto) {
      return String(
        Math.round(caso.valor_infoauto * (comercial.porcentaje_desarmadero / 100) * 100) / 100
      );
    }
    if (concepto.nombre === "Pago a la compañía" && comercial.porcentaje_compania) {
      const base =
        comercial.base_calculo_compania === "suma_asegurada"
          ? caso.suma_asegurada
          : caso.valor_infoauto;
      if (base) {
        return String(Math.round(base * (comercial.porcentaje_compania / 100) * 100) / 100);
      }
    }
    return "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.concepto_id || !form.monto) {
      setError("Elegí un concepto y cargá un monto.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/casos/${casoId}/movimientos`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concepto_id: form.concepto_id,
          monto: Number(form.monto),
          fecha: form.fecha,
          observacion: form.observacion,
          pagado: form.pagado,
          ...(form.factura_a ? { factura_a: true } : {}),
          caja_id: form.caja_id || null,
          cuenta_contable_id: form.cuenta_contable_id || null
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      setForm(formVacio());
      setShowForm(false);
      loadMovimientos();
    } finally {
      setSaving(false);
    }
  }

  function empezarEdicion(m: MovimientoCaso) {
    setError(null);
    setEditingId(m.id);
    setEditForm({
      concepto_id: m.concepto_id,
      monto: String(m.monto),
      fecha: m.fecha,
      observacion: m.observacion ?? "",
      pagado: m.pagado,
      factura_a: !!m.factura_a,
      caja_id: m.caja_id ?? "",
      cuenta_contable_id: m.cuenta_contable_id ?? ""
    });
  }

  async function guardarEdicion(id: string) {
    setError(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/movimientos/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          concepto_id: editForm.concepto_id,
          monto: Number(editForm.monto),
          fecha: editForm.fecha,
          observacion: editForm.observacion,
          pagado: editForm.pagado,
          // solo se manda si cambia o está tildado (así no depende de la migración si no se usa)
          ...(editForm.factura_a
            ? { factura_a: true }
            : (movimientos ?? []).find((x) => x.id === id)?.factura_a
              ? { factura_a: false }
              : {}),
          caja_id: editForm.caja_id || null,
          cuenta_contable_id: editForm.cuenta_contable_id || null
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      setEditingId(null);
      loadMovimientos();
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(m: MovimientoCaso) {
    setError(null);
    let motivo: string | undefined;

    // Un egreso ya pagado es plata real que salió — no se borra, se
    // anula con motivo (el backend también lo exige).
    if (m.pagado) {
      const respuesta = prompt("Este egreso ya está pagado — no se puede borrar. Indicá el motivo de la anulación:");
      if (respuesta === null) return;
      motivo = respuesta.trim();
      if (!motivo) {
        setError("La anulación necesita un motivo.");
        return;
      }
    } else if (!confirm("¿Eliminar este movimiento?")) {
      return;
    }

    const res = await fetch(`/api/movimientos/${m.id}`, {
      method: "DELETE",
      headers: motivo ? { "Content-Type": "application/json" } : undefined,
      body: motivo ? JSON.stringify({ motivo }) : undefined
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    loadMovimientos();
  }

  async function aprobarMovimiento(id: string) {
    setError(null);
    const res = await fetch(`/api/movimientos/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ aprobado: true })
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    loadMovimientos();
  }

  const movimientosSinFacturar = (movimientos ?? []).filter(
    (m) => !m.factura_id && m.concepto?.tipo === "ingreso" && !m.anulado
  );
  const montoTotalSeleccionado = movimientosSinFacturar
    .filter((m) => seleccionados.includes(m.id))
    .reduce((acc, m) => acc + Number(m.monto), 0);
  const montoFraccionadoCargado = facturaCuentasFraccionado.reduce(
    (acc, c) => acc + (Number(c.monto) || 0),
    0
  );

  function resetFormFactura() {
    setSeleccionados([]);
    setFacturaFechaVencimiento("");
    setFacturaFormaPagoTipo("");
    setFacturaFormaPagoOtro("");
    setFacturaCuentasModo("completo");
    setFacturaCuentaCompleta("");
    setFacturaCuentasFraccionado([{ cuenta_bancaria: "", monto: "" }]);
    setShowFacturaForm(false);
  }

  async function handleGenerarFactura(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (seleccionados.length === 0) {
      setError("Elegí al menos un movimiento para facturar.");
      return;
    }
    const receptorId = tipoReceptor === "compania" ? caso.aseguradora_id : caso.desarmadero_id;
    if (!receptorId) {
      setError(
        tipoReceptor === "compania"
          ? "El caso no tiene aseguradora asignada."
          : "El caso no tiene desarmadero asignado."
      );
      return;
    }
    const formaPago = facturaFormaPagoTipo === "Otro" ? facturaFormaPagoOtro.trim() : facturaFormaPagoTipo;
    const esTransferencia = facturaFormaPagoTipo === "Transferencia";
    if (esTransferencia && facturaCuentasModo === "completo" && !facturaCuentaCompleta.trim()) {
      setError("Cargá la cuenta bancaria a donde va a transferir.");
      return;
    }
    if (esTransferencia && facturaCuentasModo === "fraccionado") {
      const validas = facturaCuentasFraccionado.filter((c) => c.cuenta_bancaria.trim() && Number(c.monto) > 0);
      if (validas.length === 0) {
        setError("Cargá al menos una cuenta con monto para el pago fraccionado.");
        return;
      }
    }

    const cuentasPago = !esTransferencia
      ? []
      : facturaCuentasModo === "completo"
        ? [{ cuenta_bancaria: facturaCuentaCompleta.trim(), monto: montoTotalSeleccionado }]
        : facturaCuentasFraccionado
            .filter((c) => c.cuenta_bancaria.trim() && Number(c.monto) > 0)
            .map((c) => ({ cuenta_bancaria: c.cuenta_bancaria.trim(), monto: Number(c.monto) }));

    setSavingFactura(true);
    try {
      const res = await fetch(`/api/casos/${casoId}/facturas`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tipo_receptor: tipoReceptor,
          receptor_id: receptorId,
          movimiento_ids: seleccionados,
          fecha_vencimiento: facturaFechaVencimiento || null,
          forma_pago: formaPago || null,
          cuentas_pago: cuentasPago
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      resetFormFactura();
      loadFacturas();
      loadMovimientos();
    } finally {
      setSavingFactura(false);
    }
  }

  async function handleRegistrarCobro(facturaId: string) {
    if (!cobroMonto) {
      setError("Cargá el monto del cobro.");
      return;
    }
    setSavingCobro(true);
    setError(null);
    try {
      const res = await fetch(`/api/facturas/${facturaId}/cobros`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          monto: Number(cobroMonto),
          fecha: cobroFecha || undefined,
          medio_pago: cobroMedioPago,
          caja_id: cobroCajaId || null,
          cuenta_contable_id: cobroCuentaContableId || null
        })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      setCobroFacturaId(null);
      setCobroMonto("");
      setCobroFecha("");
      setCobroMedioPago("");
      setCobroCajaId("");
      setCobroCuentaContableId("");
      loadFacturas();
    } finally {
      setSavingCobro(false);
    }
  }

  async function handleGuardarFechaCobro(facturaId: string, cobroId: string) {
    if (!editandoCobroFecha) {
      setError("Elegí la fecha del cobro.");
      return;
    }
    setError(null);
    const res = await fetch(`/api/facturas/${facturaId}/cobros/${cobroId}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fecha: editandoCobroFecha })
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    setEditandoCobroId(null);
    setEditandoCobroFecha("");
    loadFacturas();
  }

  async function handleEliminarCobro(facturaId: string, cobroId: string) {
    // Un cobro es siempre plata real ya recibida — no se borra, se
    // anula con motivo (el backend también lo exige). Si venía de un
    // anticipo, se le devuelve el saldo.
    const motivo = prompt("Este cobro no se puede borrar — indicá el motivo de la anulación:");
    if (motivo === null) return;
    if (!motivo.trim()) {
      setError("La anulación necesita un motivo.");
      return;
    }
    setError(null);
    const res = await fetch(`/api/facturas/${facturaId}/cobros/${cobroId}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo: motivo.trim() })
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    loadFacturas();
  }

  async function handleEliminarNotaCredito(facturaId: string, notaId: string) {
    // Una nota de crédito ya ajustó el saldo de la factura — no se
    // borra, se anula con motivo.
    const motivo = prompt("Esta nota de crédito no se puede borrar — indicá el motivo de la anulación:");
    if (motivo === null) return;
    if (!motivo.trim()) {
      setError("La anulación necesita un motivo.");
      return;
    }
    setError(null);
    const res = await fetch(`/api/facturas/${facturaId}/notas-credito/${notaId}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ motivo: motivo.trim() })
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    loadFacturas();
  }

  async function handleEliminarFactura(facturaId: string) {
    if (!confirm("¿Eliminar esta factura? Sus movimientos volverán a quedar sin facturar.")) return;
    setError(null);
    const res = await fetch(`/api/facturas/${facturaId}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return;
    }
    loadFacturas();
    loadMovimientos();
  }

  async function handleAplicarAnticipo(facturaId: string) {
    if (!anticipoId || !anticipoMonto) {
      setError("Elegí un anticipo y cargá un monto.");
      return;
    }
    setSavingAnticipo(true);
    setError(null);
    try {
      const res = await fetch(`/api/facturas/${facturaId}/aplicar-anticipo`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ anticipo_id: anticipoId, monto: Number(anticipoMonto) })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      setAnticipoFacturaId(null);
      setAnticipoId("");
      setAnticipoMonto("");
      loadFacturas();
      loadAnticipos();
    } finally {
      setSavingAnticipo(false);
    }
  }

  async function handleEmitirNota(facturaId: string) {
    if (!notaMonto || !notaMotivo.trim()) {
      setError("Cargá el monto y el motivo de la nota de crédito.");
      return;
    }
    setSavingNota(true);
    setError(null);
    try {
      const res = await fetch(`/api/facturas/${facturaId}/notas-credito`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ monto: Number(notaMonto), motivo: notaMotivo })
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error);
        return;
      }
      setNotaFacturaId(null);
      setNotaMonto("");
      setNotaMotivo("");
      loadFacturas();
    } finally {
      setSavingNota(false);
    }
  }

  // Ingresos = plata efectivamente cobrada de las facturas de este caso,
  // menos lo que haya que reintegrar por notas de crédito (una nota de crédito
  // no es plata que entra). No es lo devengado al cargar el movimiento.
  // Un ingreso sin facturar o facturado pero no cobrado todavía no suma
  // acá, aunque siga listado abajo como pendiente.
  // Solo pesos: mezclar montos en ARS y USD en el mismo total sería un
  // número sin sentido (mismo criterio que ya usa Liquidez, agrupando
  // por caja/moneda). Si hay algo en USD, se avisa aparte en vez de
  // sumarlo.
  const totalIngresos = (facturas ?? []).reduce((acc, f) => {
    const cobradoFactura = (f.cobros ?? [])
      .filter((c) => !c.anulado && c.moneda === "ARS")
      .reduce((a, c) => a + Number(c.monto), 0);
    const notas = (f.notas_credito ?? []).filter((n) => !n.anulado).reduce((a, n) => a + Number(n.monto), 0);
    return acc + netoCobrado(Number(f.monto_total), cobradoFactura, notas);
  }, 0);
  const totalIngresosUsd = (facturas ?? []).reduce(
    (acc, f) =>
      acc + (f.cobros ?? []).filter((c) => !c.anulado && c.moneda === "USD").reduce((a, c) => a + Number(c.monto), 0),
    0
  );
  // Egresos = solo lo efectivamente pagado, no lo cargado pendiente de
  // pago — mismo criterio de caja que Ingresos, para no mezclar caja
  // con devengado en la misma "Ganancia neta" (antes esto sumaba TODO
  // egreso aprobado sin importar si ya se había pagado). Un egreso
  // anulado tampoco cuenta — ya no representa plata real.
  const totalEgresos = (movimientos ?? [])
    .filter((m) => m.concepto?.tipo === "egreso" && m.aprobado && m.pagado && !m.anulado && m.moneda === "ARS")
    .reduce((acc, m) => acc + Number(m.monto), 0);
  const totalEgresosUsd = (movimientos ?? [])
    .filter((m) => m.concepto?.tipo === "egreso" && m.aprobado && m.pagado && !m.anulado && m.moneda === "USD")
    .reduce((acc, m) => acc + Number(m.monto), 0);
  const gananciaNeta = totalIngresos - totalEgresos;

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="font-medium text-slate-800">Rentabilidad</h2>
        <button className="btn-secondary text-xs" onClick={() => setShowForm((s) => !s)}>
          {showForm ? "Cancelar" : "+ Agregar movimiento"}
        </button>
      </div>
      <p className="text-xs text-slate-400 mb-3">
        Ingresos = plata efectivamente cobrada, no lo facturado pendiente. Egresos = solo lo
        efectivamente pagado, no lo cargado pendiente de pago.
      </p>

      {error && <p className="text-sm text-red-600 mb-3">{error}</p>}

      <div className="grid grid-cols-3 gap-3 mb-4 text-sm">
        <div className="rounded-md bg-emerald-50 border border-emerald-100 p-2">
          <div className="text-xs text-emerald-700">Ingresos</div>
          <div className="font-semibold text-emerald-800">{formatCurrency(totalIngresos)}</div>
        </div>
        <div className="rounded-md bg-red-50 border border-red-100 p-2">
          <div className="text-xs text-red-700">Egresos</div>
          <div className="font-semibold text-red-800">{formatCurrency(totalEgresos)}</div>
        </div>
        <div
          className={`rounded-md border p-2 ${
            gananciaNeta >= 0
              ? "bg-accent-50 border-accent-200"
              : "bg-red-50 border-red-200"
          }`}
        >
          <div className="text-xs text-slate-600">Ganancia neta</div>
          <div className={`font-semibold ${gananciaNeta >= 0 ? "text-accent-700" : "text-red-800"}`}>
            {formatCurrency(gananciaNeta)}
          </div>
          {(totalIngresosUsd > 0 || totalEgresosUsd > 0) && (
            <div className="text-[11px] text-slate-500 mt-1">
              + USD {totalIngresosUsd.toFixed(2)} cobrado / USD {totalEgresosUsd.toFixed(2)} pagado (no
              incluido acá)
            </div>
          )}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="mb-4 space-y-3 border-b border-slate-100 pb-4">
          <div>
            <label className="label">Concepto *</label>
            <select
              required
              className="input"
              value={form.concepto_id}
              onChange={(e) => {
                const concepto_id = e.target.value;
                const concepto = conceptos.find((c) => c.id === concepto_id);
                setForm((f) => ({
                  ...f,
                  concepto_id,
                  monto: montoSugerido(concepto_id) || f.monto,
                  cuenta_contable_id: concepto?.cuenta_contable_id || f.cuenta_contable_id
                }));
              }}
            >
              <option value="">Seleccionar...</option>
              {conceptos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre} ({c.tipo})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Monto *</label>
            <input
              required
              type="number"
              step="0.01"
              className="input"
              value={form.monto}
              onChange={(e) => setForm((f) => ({ ...f, monto: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">Fecha</label>
            <input
              type="date"
              className="input"
              value={form.fecha}
              onChange={(e) => setForm((f) => ({ ...f, fecha: e.target.value }))}
            />
          </div>
          <div>
            <label className="label">Observación</label>
            <input
              className="input"
              value={form.observacion}
              onChange={(e) => setForm((f) => ({ ...f, observacion: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Caja</label>
              <select
                className="input"
                value={form.caja_id}
                onChange={(e) => setForm((f) => ({ ...f, caja_id: e.target.value }))}
              >
                <option value="">Sin asignar</option>
                {cajas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Cuenta contable</label>
              <select
                className="input"
                value={form.cuenta_contable_id}
                onChange={(e) => setForm((f) => ({ ...f, cuenta_contable_id: e.target.value }))}
              >
                <option value="">Sin asignar</option>
                {cuentasParaConcepto(form.concepto_id).map((cc) => (
                  <option key={cc.id} value={cc.id}>
                    {cc.codigo} · {cc.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {conceptos.find((c) => c.id === form.concepto_id)?.tipo === "egreso" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.pagado}
                onChange={(e) => setForm((f) => ({ ...f, pagado: e.target.checked }))}
              />
              Ya está pagado (si no, queda como pendiente de pago)
            </label>
          )}
          {conceptos.find((c) => c.id === form.concepto_id)?.tipo === "egreso" && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.factura_a}
                onChange={(e) => setForm((f) => ({ ...f, factura_a: e.target.checked }))}
              />
              Es con factura A (se descuenta el IVA del gasto en el cierre mensual)
            </label>
          )}
          <button className="btn-primary" disabled={saving} type="submit">
            {saving ? "Guardando..." : "Guardar movimiento"}
          </button>
        </form>
      )}

      <ul className="space-y-2 mb-5">
        {movimientos?.map((m) => {
          const enEdicion = editingId === m.id;
          if (enEdicion) {
            return (
              <li
                key={m.id}
                className="border border-brand-200 bg-brand-50/40 rounded-lg p-3 text-sm space-y-2"
              >
                <select
                  className="input"
                  value={editForm.concepto_id}
                  onChange={(e) => setEditForm((f) => ({ ...f, concepto_id: e.target.value }))}
                >
                  {conceptos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre} ({c.tipo})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.01"
                  className="input"
                  value={editForm.monto}
                  onChange={(e) => setEditForm((f) => ({ ...f, monto: e.target.value }))}
                />
                <input
                  type="date"
                  className="input"
                  value={editForm.fecha}
                  onChange={(e) => setEditForm((f) => ({ ...f, fecha: e.target.value }))}
                />
                <input
                  className="input"
                  value={editForm.observacion}
                  onChange={(e) => setEditForm((f) => ({ ...f, observacion: e.target.value }))}
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    className="input"
                    value={editForm.caja_id}
                    onChange={(e) => setEditForm((f) => ({ ...f, caja_id: e.target.value }))}
                  >
                    <option value="">Sin caja</option>
                    {cajas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.nombre}
                      </option>
                    ))}
                  </select>
                  <select
                    className="input"
                    value={editForm.cuenta_contable_id}
                    onChange={(e) =>
                      setEditForm((f) => ({ ...f, cuenta_contable_id: e.target.value }))
                    }
                  >
                    <option value="">Sin cuenta</option>
                    {cuentasParaConcepto(editForm.concepto_id).map((cc) => (
                      <option key={cc.id} value={cc.id}>
                        {cc.codigo} · {cc.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                {conceptos.find((c) => c.id === editForm.concepto_id)?.tipo === "egreso" && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editForm.pagado}
                      onChange={(e) => setEditForm((f) => ({ ...f, pagado: e.target.checked }))}
                    />
                    Ya está pagado
                  </label>
                )}
                {conceptos.find((c) => c.id === editForm.concepto_id)?.tipo === "egreso" && (
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={editForm.factura_a}
                      onChange={(e) => setEditForm((f) => ({ ...f, factura_a: e.target.checked }))}
                    />
                    Con factura A
                  </label>
                )}
                <div className="flex gap-2">
                  <button
                    className="btn-primary text-xs"
                    disabled={saving}
                    onClick={() => guardarEdicion(m.id)}
                  >
                    Guardar
                  </button>
                  <button className="btn-secondary text-xs" onClick={() => setEditingId(null)}>
                    Cancelar
                  </button>
                </div>
              </li>
            );
          }
          return (
            <li
              key={m.id}
              className={`flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${
                m.anulado ? "border-red-100 bg-red-50/40" : "border-slate-100"
              }`}
            >
              <div className={`min-w-0 ${m.anulado ? "line-through opacity-60" : ""}`}>
                <p className="font-medium text-slate-800">
                  {m.concepto?.nombre ?? "—"}
                  {m.anulado && (
                    <span className="badge ml-2 bg-red-100 text-red-700">Anulado</span>
                  )}
                  <span
                    className={`badge ml-2 ${
                      m.concepto?.tipo === "ingreso"
                        ? "bg-emerald-100 text-emerald-700"
                        : "bg-red-100 text-red-700"
                    }`}
                  >
                    {m.concepto?.tipo === "ingreso" ? "Ingreso" : "Egreso"}
                  </span>
                  {m.factura_id && (
                    <span className="badge ml-1 bg-slate-100 text-slate-500">Facturado</span>
                  )}
                  {m.factura_a && (
                    <span className="badge ml-1 bg-sky-100 text-sky-700">Factura A</span>
                  )}
                  {!m.aprobado && (
                    <span className="badge ml-1 bg-amber-100 text-amber-700">
                      Gasto de campo · pendiente de aprobar
                    </span>
                  )}
                  {m.concepto?.tipo === "egreso" && (
                    <span className="ml-1 inline-block">
                      <MovimientoPagadoToggle
                        movimientoId={m.id}
                        pagado={m.pagado}
                        puedeMarcarPagado={puedeAprobarMovimiento(rol, m.concepto?.nombre)}
                        onChange={loadMovimientos}
                      />
                    </span>
                  )}
                </p>
                {m.observacion && <p className="text-slate-500">{m.observacion}</p>}
                {m.concepto?.nombre === "Pago a la compañía" && !m.anulado && (
                  <p className="mt-0.5">
                    <FacturaCompaniaMovimiento
                      movimientoId={m.id}
                      recibida={!!m.factura_compania_recibida}
                      numero={m.factura_compania_numero ?? null}
                      fecha={m.factura_compania_fecha ?? null}
                      onChange={loadMovimientos}
                    />
                  </p>
                )}
                <p className="text-xs text-slate-400">
                  {new Date(m.fecha + "T00:00:00").toLocaleDateString("es-AR")}
                  {m.caja && ` · ${m.caja.nombre}`}
                  {m.cuenta_contable && ` · ${m.cuenta_contable.codigo}`}
                </p>
              </div>
              {m.anulado ? (
                <div className="text-right shrink-0">
                  <span className="font-medium text-slate-400 line-through">{formatCurrency(m.monto)}</span>
                  {m.anulado_motivo && (
                    <p className="text-xs text-red-600 max-w-[220px]">{m.anulado_motivo}</p>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-medium text-slate-800">{formatCurrency(m.monto)}</span>
                  {!m.factura_id && (
                    <div className="flex flex-col items-end gap-1">
                      {!m.aprobado && puedeAprobarMovimiento(rol, m.concepto?.nombre) && (
                        <button
                          className="text-xs text-accent-700 hover:underline"
                          onClick={() => aprobarMovimiento(m.id)}
                        >
                          Aprobar
                        </button>
                      )}
                      <button
                        className="text-xs text-slate-400 hover:text-brand-700"
                        onClick={() => empezarEdicion(m)}
                      >
                        Editar
                      </button>
                      {(!m.pagado || esAdministrador) && (
                        <button
                          className="text-xs text-slate-400 hover:text-red-600"
                          onClick={() => handleDelete(m)}
                        >
                          {m.pagado ? "Anular" : "Eliminar"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {movimientos?.length === 0 && (
          <p className="text-sm text-slate-500">Todavía no hay movimientos cargados.</p>
        )}
      </ul>

      <div className="pt-4 border-t border-slate-100">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-heading text-sm font-semibold text-slate-700">Facturas</h3>
          {movimientosSinFacturar.length > 0 && (
            <button
              className="btn-secondary text-xs"
              onClick={() => setShowFacturaForm((s) => !s)}
            >
              {showFacturaForm ? "Cancelar" : "+ Generar factura"}
            </button>
          )}
        </div>

        {showFacturaForm && (
          <form
            onSubmit={handleGenerarFactura}
            className="mb-4 space-y-3 border border-slate-100 rounded-lg p-3"
          >
            <div>
              <label className="label">Receptor</label>
              <select
                className="input"
                value={tipoReceptor}
                onChange={(e) => setTipoReceptor(e.target.value as TipoReceptor)}
              >
                <option value="compania">Compañía ({caso.aseguradora?.nombre ?? "—"})</option>
                <option value="desarmadero">
                  Desarmadero ({caso.desarmadero?.nombre ?? "sin asignar"})
                </option>
              </select>
            </div>
            <div>
              <label className="label">Movimientos a incluir</label>
              <div className="space-y-1">
                {movimientosSinFacturar.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={seleccionados.includes(m.id)}
                      onChange={(e) =>
                        setSeleccionados((s) =>
                          e.target.checked ? [...s, m.id] : s.filter((id) => id !== m.id)
                        )
                      }
                    />
                    {m.concepto?.nombre} — {formatCurrency(m.monto)}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="label">Fecha de vencimiento</label>
                <input
                  type="date"
                  className="input"
                  value={facturaFechaVencimiento}
                  onChange={(e) => setFacturaFechaVencimiento(e.target.value)}
                />
              </div>
              <div>
                <label className="label">Forma de pago</label>
                <select
                  className="input"
                  value={facturaFormaPagoTipo}
                  onChange={(e) => setFacturaFormaPagoTipo(e.target.value)}
                >
                  <option value="">Sin definir</option>
                  <option value="Efectivo">Efectivo</option>
                  <option value="Transferencia">Transferencia</option>
                  <option value="Cheque">Cheque</option>
                  <option value="Otro">Otro</option>
                </select>
              </div>
            </div>

            {facturaFormaPagoTipo === "Otro" && (
              <div>
                <label className="label">¿Cuál?</label>
                <input
                  className="input"
                  value={facturaFormaPagoOtro}
                  onChange={(e) => setFacturaFormaPagoOtro(e.target.value)}
                />
              </div>
            )}

            {facturaFormaPagoTipo === "Transferencia" && (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-3">
                <div>
                  <label className="label">¿A cuántas cuentas transfiere?</label>
                  <div className="flex gap-4 text-sm">
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        checked={facturaCuentasModo === "completo"}
                        onChange={() => setFacturaCuentasModo("completo")}
                      />
                      Monto completo a una cuenta
                    </label>
                    <label className="flex items-center gap-1.5">
                      <input
                        type="radio"
                        checked={facturaCuentasModo === "fraccionado"}
                        onChange={() => setFacturaCuentasModo("fraccionado")}
                      />
                      Fraccionado en varias cuentas
                    </label>
                  </div>
                </div>

                {facturaCuentasModo === "completo" ? (
                  <div>
                    <label className="label">Cuenta bancaria destino</label>
                    <input
                      className="input"
                      placeholder="Banco, CBU/alias, titular..."
                      value={facturaCuentaCompleta}
                      onChange={(e) => setFacturaCuentaCompleta(e.target.value)}
                    />
                    <p className="text-xs text-slate-400 mt-1">
                      Se transfiere el total: {formatCurrency(montoTotalSeleccionado)}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {facturaCuentasFraccionado.map((c, i) => (
                      <div key={i} className="flex gap-2 items-start">
                        <input
                          className="input flex-1 min-w-0"
                          placeholder="Banco, CBU/alias, titular..."
                          value={c.cuenta_bancaria}
                          onChange={(e) =>
                            setFacturaCuentasFraccionado((filas) =>
                              filas.map((f, idx) => (idx === i ? { ...f, cuenta_bancaria: e.target.value } : f))
                            )
                          }
                        />
                        <input
                          type="number"
                          step="0.01"
                          className="input w-32"
                          placeholder="Monto"
                          value={c.monto}
                          onChange={(e) =>
                            setFacturaCuentasFraccionado((filas) =>
                              filas.map((f, idx) => (idx === i ? { ...f, monto: e.target.value } : f))
                            )
                          }
                        />
                        {facturaCuentasFraccionado.length > 1 && (
                          <button
                            type="button"
                            className="text-xs text-slate-400 hover:text-red-600 pt-2.5"
                            onClick={() =>
                              setFacturaCuentasFraccionado((filas) => filas.filter((_, idx) => idx !== i))
                            }
                          >
                            Quitar
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      className="text-xs text-brand-600 hover:underline"
                      onClick={() =>
                        setFacturaCuentasFraccionado((filas) => [...filas, { cuenta_bancaria: "", monto: "" }])
                      }
                    >
                      + Agregar cuenta
                    </button>
                    <p
                      className={`text-xs ${
                        montoFraccionadoCargado === montoTotalSeleccionado ? "text-slate-400" : "text-amber-700"
                      }`}
                    >
                      Cargado: {formatCurrency(montoFraccionadoCargado)} de {formatCurrency(montoTotalSeleccionado)}
                    </p>
                  </div>
                )}
              </div>
            )}

            <button className="btn-primary text-sm" disabled={savingFactura} type="submit">
              {savingFactura ? "Generando..." : "Generar factura"}
            </button>
          </form>
        )}

        <ul className="space-y-2">
          {facturas?.map((f) => {
            const cobrado = (f.cobros ?? [])
              .filter((c) => !c.anulado)
              .reduce((acc, c) => acc + Number(c.monto), 0);
            const acreditadoPorNotas = (f.notas_credito ?? [])
              .filter((n) => !n.anulado)
              .reduce((acc, n) => acc + Number(n.monto), 0);
            const saldo = f.monto_total - cobrado - acreditadoPorNotas;
            const reintegro = aReintegrar(Number(f.monto_total), cobrado, acreditadoPorNotas);
            // Lo cobrado de más ya quedó como saldo a favor del cliente (0080).
            const saldoAFavor = [...anticiposCompania, ...anticiposDesarmadero].find((a) => a.factura_origen_id === f.id);
            const anticiposDisponibles = anticiposDe(f);
            const tieneHistorialCobros = (f.cobros?.length ?? 0) > 0 || (f.notas_credito?.length ?? 0) > 0;
            return (
              <li key={f.id} className="rounded-md border border-slate-100 p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="font-medium text-slate-800">N° {f.numero_factura}</span>{" "}
                    <span className="text-slate-500">
                      · {f.tipo_receptor === "compania" ? "Compañía" : "Desarmadero"} ·{" "}
                      {new Date(f.fecha_emision + "T00:00:00").toLocaleDateString("es-AR")}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`badge ${estadoFacturaBadgeClass(f.estado)}`}>
                      {ESTADOS_FACTURA.find((e) => e.value === f.estado)?.label ?? f.estado}
                    </span>
                    {f.tipo_receptor === "desarmadero" && (
                      <a
                        href={`/api/facturas/${f.id}/orden-cobro`}
                        className="text-xs text-brand-600 hover:underline"
                      >
                        Descargar detalle
                      </a>
                    )}
                    {!tieneHistorialCobros && (
                      <button
                        className="text-xs text-slate-400 hover:text-red-600"
                        onClick={() => handleEliminarFactura(f.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                </div>
                <div className="mt-1 text-slate-600">
                  Total: {formatCurrency(f.monto_total)} · Cobrado: {formatCurrency(cobrado)}
                  {acreditadoPorNotas > 0 && (
                    <> · Notas de crédito: {formatCurrency(acreditadoPorNotas)}</>
                  )}{" "}
                  ·{" "}
                  {reintegro > 0 && saldoAFavor ? (
                    <span className="font-medium text-red-700">
                      Saldo a favor del cliente: {formatCurrency(reintegro)} (pendiente de imputar{" "}
                      {formatCurrency(saldoAFavor.saldo_disponible)})
                    </span>
                  ) : reintegro > 0 ? (
                    <span className="font-medium text-red-700">A reintegrar al cliente: {formatCurrency(reintegro)}</span>
                  ) : (
                    <>Saldo: {formatCurrency(saldo)}</>
                  )}
                  {f.forma_pago && <> · {f.forma_pago}</>}
                </div>
                {(f.cuentas_pago ?? []).length > 0 && (
                  <ul className="mt-1 text-xs text-slate-500 space-y-0.5">
                    {f.cuentas_pago?.map((c) => (
                      <li key={c.id}>
                        Transferir {formatCurrency(c.monto)} a: {c.cuenta_bancaria}
                      </li>
                    ))}
                  </ul>
                )}
                {(f.cobros ?? []).length > 0 && (
                  <ul className="mt-1 text-xs text-slate-500 space-y-0.5">
                    {f.cobros?.map((c) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <span className={c.anulado ? "line-through opacity-60" : ""}>
                          Cobro {formatCurrency(c.monto)}
                          {c.medio_pago && ` — ${c.medio_pago}`} —{" "}
                          {new Date(c.fecha + "T00:00:00").toLocaleDateString("es-AR")}
                          {c.caja_id && ` · ${cajas.find((cj) => cj.id === c.caja_id)?.nombre ?? "—"}`}
                          {c.cuenta_contable_id &&
                            ` · ${cuentas.find((cc) => cc.id === c.cuenta_contable_id)?.codigo ?? "—"}`}
                        </span>
                        {c.anulado ? (
                          <span className="text-red-600">Anulado{c.anulado_motivo ? ` — ${c.anulado_motivo}` : ""}</span>
                        ) : (
                          esAdministrador &&
                          (editandoCobroId === c.id ? (
                            <span className="flex items-center gap-1">
                              <input
                                type="date"
                                className="input !w-36 !py-0.5 text-xs"
                                max={new Date().toISOString().slice(0, 10)}
                                value={editandoCobroFecha}
                                onChange={(e) => setEditandoCobroFecha(e.target.value)}
                              />
                              <button
                                className="text-brand-600 hover:underline"
                                onClick={() => handleGuardarFechaCobro(f.id, c.id)}
                              >
                                Guardar
                              </button>
                              <button
                                className="text-slate-400 hover:underline"
                                onClick={() => {
                                  setEditandoCobroId(null);
                                  setEditandoCobroFecha("");
                                }}
                              >
                                Cancelar
                              </button>
                            </span>
                          ) : (
                            <>
                              <button
                                className="text-slate-400 hover:text-brand-700"
                                onClick={() => {
                                  setEditandoCobroId(c.id);
                                  setEditandoCobroFecha(c.fecha);
                                }}
                              >
                                Cambiar fecha
                              </button>
                              <button
                                className="text-slate-400 hover:text-red-600"
                                onClick={() => handleEliminarCobro(f.id, c.id)}
                              >
                                Anular
                              </button>
                            </>
                          ))
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {(f.notas_credito ?? []).length > 0 && (
                  <ul className="mt-1 text-xs text-slate-500 space-y-0.5">
                    {f.notas_credito?.map((n) => (
                      <li key={n.id} className="flex items-center gap-2">
                        <span className={n.anulado ? "line-through opacity-60" : ""}>
                          Nota de crédito {formatCurrency(n.monto)} — {n.motivo}
                        </span>
                        {n.anulado ? (
                          <span className="text-red-600">Anulada{n.anulado_motivo ? ` — ${n.anulado_motivo}` : ""}</span>
                        ) : (
                          esAdministrador && (
                            <button
                              className="text-slate-400 hover:text-red-600"
                              onClick={() => handleEliminarNotaCredito(f.id, n.id)}
                            >
                              Anular
                            </button>
                          )
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {/* La nota de crédito también se puede emitir sobre una factura ya
                    cobrada (queda un importe a reintegrar); cobrar o aplicar un
                    anticipo, solo si falta cobrar. */}
                {(f.estado !== "cobrado_total" || f.monto_total - acreditadoPorNotas > 0) && (
                  <div className="mt-2 space-y-2">
                    {cobroFacturaId === f.id && (
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label className="label">Monto cobrado</label>
                          <input
                            type="number"
                            step="0.01"
                            className="input w-32"
                            value={cobroMonto}
                            onChange={(e) => setCobroMonto(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label">Fecha del cobro</label>
                          <input
                            type="date"
                            className="input w-40"
                            max={new Date().toISOString().slice(0, 10)}
                            value={cobroFecha}
                            onChange={(e) => setCobroFecha(e.target.value)}
                          />
                          <span className="block text-xs text-slate-400">Vacío = hoy</span>
                        </div>
                        <div>
                          <label className="label">Medio de pago</label>
                          <input
                            className="input w-40"
                            value={cobroMedioPago}
                            onChange={(e) => setCobroMedioPago(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label">Caja</label>
                          <select
                            className="input w-40"
                            value={cobroCajaId}
                            onChange={(e) => setCobroCajaId(e.target.value)}
                          >
                            <option value="">Sin asignar</option>
                            {cajas.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.nombre}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label">Cuenta contable</label>
                          <select
                            className="input w-48"
                            value={cobroCuentaContableId}
                            onChange={(e) => setCobroCuentaContableId(e.target.value)}
                          >
                            <option value="">Sin asignar</option>
                            {cuentas
                              .filter((cc) => cc.imputable && cc.tipo === "ingreso")
                              .map((cc) => (
                                <option key={cc.id} value={cc.id}>
                                  {cc.codigo} · {cc.nombre}
                                </option>
                              ))}
                          </select>
                        </div>
                        <button
                          className="btn-primary text-xs"
                          disabled={savingCobro}
                          onClick={() => handleRegistrarCobro(f.id)}
                        >
                          Registrar
                        </button>
                        <button
                          className="btn-secondary text-xs"
                          onClick={() => {
                            setCobroFacturaId(null);
                            setCobroFecha("");
                            setCobroCajaId("");
                            setCobroCuentaContableId("");
                          }}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                    {anticipoFacturaId === f.id && (
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label className="label">Anticipo</label>
                          <select
                            className="input w-52"
                            value={anticipoId}
                            onChange={(e) => setAnticipoId(e.target.value)}
                          >
                            <option value="">Seleccionar...</option>
                            {anticiposDisponibles.map((a) => (
                              <option key={a.id} value={a.id}>
                                {formatCurrency(a.saldo_disponible)} disponibles
                                {a.observacion ? ` — ${a.observacion}` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="label">Monto a aplicar</label>
                          <input
                            type="number"
                            step="0.01"
                            className="input w-32"
                            value={anticipoMonto}
                            onChange={(e) => setAnticipoMonto(e.target.value)}
                          />
                        </div>
                        <button
                          className="btn-primary text-xs"
                          disabled={savingAnticipo}
                          onClick={() => handleAplicarAnticipo(f.id)}
                        >
                          Aplicar
                        </button>
                        <button
                          className="btn-secondary text-xs"
                          onClick={() => setAnticipoFacturaId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                    {notaFacturaId === f.id && (
                      <div className="flex flex-wrap items-end gap-2">
                        <div>
                          <label className="label">Monto</label>
                          <input
                            type="number"
                            step="0.01"
                            className="input w-32"
                            value={notaMonto}
                            onChange={(e) => setNotaMonto(e.target.value)}
                          />
                        </div>
                        <div>
                          <label className="label">Motivo</label>
                          <input
                            className="input w-52"
                            value={notaMotivo}
                            onChange={(e) => setNotaMotivo(e.target.value)}
                          />
                        </div>
                        <button
                          className="btn-primary text-xs"
                          disabled={savingNota}
                          onClick={() => handleEmitirNota(f.id)}
                        >
                          Emitir
                        </button>
                        <button
                          className="btn-secondary text-xs"
                          onClick={() => setNotaFacturaId(null)}
                        >
                          Cancelar
                        </button>
                      </div>
                    )}
                    {cobroFacturaId !== f.id && anticipoFacturaId !== f.id && notaFacturaId !== f.id && (
                      <div className="flex flex-wrap gap-3">
                        {f.estado !== "cobrado_total" && (
                          <button
                            className="text-xs text-brand-600 hover:underline"
                            onClick={() => setCobroFacturaId(f.id)}
                          >
                            Registrar cobro
                          </button>
                        )}
                        {f.estado !== "cobrado_total" && anticiposDisponibles.length > 0 && (
                          <button
                            className="text-xs text-brand-600 hover:underline"
                            onClick={() => setAnticipoFacturaId(f.id)}
                          >
                            Aplicar anticipo
                          </button>
                        )}
                        <button
                          className="text-xs text-brand-600 hover:underline"
                          onClick={() => setNotaFacturaId(f.id)}
                        >
                          Emitir nota de crédito
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
          {facturas?.length === 0 && (
            <p className="text-sm text-slate-500">Todavía no hay facturas generadas.</p>
          )}
        </ul>
      </div>
    </section>
  );
}
