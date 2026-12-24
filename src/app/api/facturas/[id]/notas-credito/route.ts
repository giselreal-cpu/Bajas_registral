import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUsuarioActualId } from "@/lib/auth/usuarioActual";
import { registrarCambio } from "@/lib/historial";
import { recalcularEstadoFactura } from "@/lib/facturas";
import { sincronizarSaldoAFavor } from "@/lib/saldoAFavor";
import { periodoCerrado, ERROR_PERIODO_CERRADO } from "@/lib/cierrePeriodo";

// POST /api/facturas/[id]/notas-credito -> ajusta el saldo pendiente de
// una factura ya emitida sin borrarla (error de facturación, descuento
// acordado, etc.), y recalcula su estado.
export async function POST(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const body = await request.json();
  const { monto, motivo, fecha } = body;

  if (!monto || Number(monto) <= 0) {
    return NextResponse.json({ error: "El monto de la nota de crédito es obligatorio." }, { status: 400 });
  }
  if (!motivo || !String(motivo).trim()) {
    return NextResponse.json({ error: "El motivo de la nota de crédito es obligatorio." }, { status: 400 });
  }

  const { data: factura, error: errorFactura } = await supabase
    .from("facturas")
    .select("id, caso_id, numero_factura, monto_total")
    .eq("id", params.id)
    .maybeSingle();

  if (errorFactura || !factura) {
    return NextResponse.json({ error: errorFactura?.message ?? "Factura no encontrada." }, { status: 404 });
  }

  // El tope es el total de la factura menos las notas ya emitidas, aunque ya
  // esté cobrada: en ese caso queda un importe a reintegrar al cliente.
  const { data: previas } = await supabase
    .from("notas_credito")
    .select("monto")
    .eq("factura_id", params.id)
    .eq("anulado", false);
  const disponible = Math.max(
    Number(factura.monto_total) - (previas ?? []).reduce((acc, n) => acc + Number(n.monto), 0),
    0
  );
  if (Number(monto) > disponible + 0.005) {
    return NextResponse.json(
      { error: `La nota de crédito no puede superar el total de la factura menos las notas ya emitidas (${disponible}).` },
      { status: 409 }
    );
  }

  const fechaFinal = fecha || new Date().toISOString().slice(0, 10);
  if (await periodoCerrado(supabase, fechaFinal)) {
    return NextResponse.json({ error: ERROR_PERIODO_CERRADO }, { status: 409 });
  }

  const usuarioActualId = await getUsuarioActualId();

  const { data: nota, error: errorNota } = await supabase
    .from("notas_credito")
    .insert({
      factura_id: params.id,
      monto,
      motivo,
      fecha: fechaFinal,
      creado_por: usuarioActualId
    })
    .select()
    .single();

  if (errorNota) {
    return NextResponse.json({ error: errorNota.message }, { status: 500 });
  }

  const nuevoEstado = await recalcularEstadoFactura(params.id);
  // Si ya estaba cobrada, lo cobrado de más queda como saldo a favor.
  await sincronizarSaldoAFavor(params.id);

  await registrarCambio(
    factura.caso_id,
    `Emitió nota de crédito de factura N° ${factura.numero_factura}`,
    `$${monto} — ${motivo}`
  );

  return NextResponse.json({ data: nota, estado: nuevoEstado }, { status: 201 });
}
