import { createClient } from "@/lib/supabase/server";
import { netoCobrado } from "@/lib/saldoFactura";

// Ingresos "cobrados" (cash real, no devengado): lo cobrado contra las facturas
// de los casos indicados, menos lo que haya que reintegrar por notas de crédito.
// Un ingreso cargado como movimiento pero todavía no facturado/cobrado no cuenta
// acá — la ganancia neta tiene que reflejar plata que realmente entró, no lo
// que se facturó.
export async function ingresosCobradosPorCasos(casoIds: string[]): Promise<number> {
  if (casoIds.length === 0) return 0;
  const supabase = createClient();

  const { data: facturas } = await supabase
    .from("facturas")
    .select("monto_total, cobros(monto, anulado), notas_credito(monto, anulado)")
    .in("caso_id", casoIds);

  const vigente = (lista: { monto: number; anulado: boolean }[] | null) =>
    (lista ?? []).filter((x) => !x.anulado).reduce((acc, x) => acc + Number(x.monto), 0);

  return (
    (facturas ?? []) as unknown as {
      monto_total: number;
      cobros: { monto: number; anulado: boolean }[] | null;
      notas_credito: { monto: number; anulado: boolean }[] | null;
    }[]
  ).reduce((acc, f) => acc + netoCobrado(Number(f.monto_total), vigente(f.cobros), vigente(f.notas_credito)), 0);
}
