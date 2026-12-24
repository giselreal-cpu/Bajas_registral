// Mantiene el saldo a favor que genera una nota de crédito sobre una factura ya
// cobrada: un anticipo sin caja (la plata ya entró con el cobro), atado a la
// factura (migración 0080), que queda pendiente de imputar a otra factura del
// mismo cliente. Solo se usa en el servidor.
//
// Si la migración todavía no se aplicó, no hace nada.

import { createClient } from "@/lib/supabase/server";
import { aReintegrar } from "@/lib/saldoFactura";

type Cliente = ReturnType<typeof createClient>;

interface Estado {
  // null = la migración 0080 no está aplicada
  existente: { id: string; monto: number; saldo_disponible: number } | null;
  aplicado: number; // parte del saldo a favor ya imputada a otras facturas
}

async function leerSaldo(supabase: Cliente, facturaId: string): Promise<Estado | null> {
  const { data, error } = await supabase
    .from("anticipos")
    .select("id, monto, saldo_disponible")
    .eq("factura_origen_id", facturaId)
    .maybeSingle();
  if (error) return null;
  if (!data) return { existente: null, aplicado: 0 };
  const { data: usos } = await supabase.from("cobros").select("monto").eq("anticipo_id", data.id).eq("anulado", false);
  return { existente: data, aplicado: (usos ?? []).reduce((acc, c) => acc + Number(c.monto), 0) };
}

async function leerFactura(supabase: Cliente, facturaId: string) {
  const [{ data: factura }, { data: cobros }, { data: notas }] = await Promise.all([
    supabase.from("facturas").select("monto_total, tipo_receptor, receptor_id, numero_factura").eq("id", facturaId).maybeSingle(),
    supabase.from("cobros").select("id, monto").eq("factura_id", facturaId).eq("anulado", false),
    supabase.from("notas_credito").select("id, monto, fecha").eq("factura_id", facturaId).eq("anulado", false)
  ]);
  return { factura, cobros: cobros ?? [], notas: notas ?? [] };
}

const sumar = (lista: { monto: number }[]) => lista.reduce((acc, x) => acc + Number(x.monto), 0);

// Antes de anular un cobro o una nota de crédito: si el saldo a favor ya se
// imputó a otra factura por más de lo que quedaría, no se puede. Devuelve el
// motivo, o null si se puede seguir.
export async function motivoNoSePuedeAnular(
  facturaId: string,
  sin: { cobroId?: string; notaId?: string }
): Promise<string | null> {
  const supabase = createClient();
  const saldo = await leerSaldo(supabase, facturaId);
  if (!saldo || saldo.aplicado <= 0) return null;
  const { factura, cobros, notas } = await leerFactura(supabase, facturaId);
  if (!factura) return null;
  const quedaria = aReintegrar(
    Number(factura.monto_total),
    sumar(cobros.filter((c) => c.id !== sin.cobroId)),
    sumar(notas.filter((n) => n.id !== sin.notaId))
  );
  return saldo.aplicado > quedaria + 0.005
    ? `El saldo a favor que generó esta factura ya se imputó a otra ($${saldo.aplicado}). Anulá primero ese cobro.`
    : null;
}

// Después de cargar o anular un cobro o una nota de crédito.
export async function sincronizarSaldoAFavor(facturaId: string): Promise<void> {
  const supabase = createClient();
  const saldo = await leerSaldo(supabase, facturaId);
  if (!saldo) return;
  const { factura, cobros, notas } = await leerFactura(supabase, facturaId);
  if (!factura) return;
  const devolver = aReintegrar(Number(factura.monto_total), sumar(cobros), sumar(notas));
  const { existente, aplicado } = saldo;

  if (!existente) {
    if (devolver <= 0) return;
    await supabase.from("anticipos").insert({
      tipo_receptor: factura.tipo_receptor,
      receptor_id: factura.receptor_id,
      monto: devolver,
      saldo_disponible: devolver,
      fecha: notas.map((n) => n.fecha).sort().at(-1),
      observacion: `Saldo a favor por nota de crédito — Factura N° ${factura.numero_factura}`,
      factura_origen_id: facturaId
    });
    return;
  }

  if (devolver <= 0 && aplicado <= 0) {
    // Si nunca se usó se borra; si tiene cobros anulados atados, queda en cero.
    const { error } = await supabase.from("anticipos").delete().eq("id", existente.id);
    if (error) await supabase.from("anticipos").update({ saldo_disponible: 0 }).eq("id", existente.id);
    return;
  }

  await supabase
    .from("anticipos")
    .update({ monto: Math.max(devolver, aplicado), saldo_disponible: Math.max(devolver - aplicado, 0) })
    .eq("id", existente.id);
}
