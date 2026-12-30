import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { registrarCambio } from "@/lib/historial";
import { TIPOS_VEHICULO, TipoVehiculo } from "@/types/database";
import { usaAnexo04 } from "@/lib/tipoBaja";

const ALLOWED_FIELDS = ["dominio", "marca", "modelo", "anio", "chasis", "motor", "tipo_vehiculo"];

// No exponemos DELETE acá (un vehículo con un caso asociado no debería
// poder borrarse desde esta pantalla).
export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const supabase = createClient();
  const body = await request.json();

  const update: Record<string, unknown> = {};
  for (const field of ALLOWED_FIELDS) {
    if (field in body) update[field] = body[field] === "" ? null : body[field];
  }

  if (update.tipo_vehiculo && !TIPOS_VEHICULO.includes(update.tipo_vehiculo as TipoVehiculo)) {
    return NextResponse.json({ error: "Tipo de unidad inválido." }, { status: 400 });
  }

  const { data, error } = await supabase
    .from("vehiculos")
    .update(update)
    .eq("id", params.id)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // El caller (CasoCabecera) manda el id del caso desde el que se está
  // editando, para poder registrar el cambio en el historial de ese caso
  // puntual (un mismo vehículo, en teoría, podría estar en más de uno).
  // Con el tipo de unidad cargado, el Anexo 04 del caso precompleta las piezas
  // según las reglas (igual que al dar de alta). No pisa lo ya decidido.
  if (typeof body.casoId === "string" && update.tipo_vehiculo) {
    const { data: caso } = await supabase
      .from("casos")
      .select("vehiculo_id, tipo_baja:tipos_baja(nombre)")
      .eq("id", body.casoId)
      .maybeSingle();
    const c = caso as unknown as { vehiculo_id: string; tipo_baja: { nombre: string } | null } | null;
    if (c && c.vehiculo_id === params.id && usaAnexo04(c.tipo_baja?.nombre)) {
      const { data: reglas } = await supabase
        .from("reglas_piezas_rudac")
        .select("codigo, decision")
        .eq("tipo_vehiculo", update.tipo_vehiculo)
        .in("decision", ["SI", "NO"]);
      if (reglas && reglas.length > 0) {
        await supabase.from("caso_piezas_rudac").upsert(
          reglas.map((r) => ({ caso_id: body.casoId, codigo: r.codigo, decision: r.decision })),
          { onConflict: "caso_id,codigo", ignoreDuplicates: true }
        );
      }
    }
  }

  if (typeof body.casoId === "string") {
    await registrarCambio(
      body.casoId,
      "Editó datos del vehículo",
      Object.keys(update).join(", ") || null
    );
  }

  return NextResponse.json({ data });
}
