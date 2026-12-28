// Mensajes (para pegar en WhatsApp) que se le mandan al desarmadero con el
// enlace de seguimiento del caso.

import { esBajaDigital } from "@/lib/tipoBaja";

interface DatosMensaje {
  dominio: string | null | undefined;
  marca?: string | null;
  modelo?: string | null;
  anio?: number | string | null;
  tipoBaja?: string | null;
  enlace: string;
}

// Al desarmadero la unidad se le nombra por marca, modelo y año (nunca por el
// número de siniestro, que a él no le dice nada).
const limpio = (x: number | string | null | undefined) => String(x ?? "").trim();

// "VOLKSWAGEN GOL TREND 1.6 2017"; los datos que falten se omiten.
function descripcionVehiculo(d: DatosMensaje): string {
  return [d.marca, d.modelo, d.anio].map(limpio).filter(Boolean).join(" ");
}

// Primer aviso: llega un vehículo.
export function mensajeLlegaVehiculo(d: DatosMensaje): string {
  const modeloAnio = [d.modelo, d.anio].map(limpio).filter(Boolean).join(" ");
  return [
    `Te llega un vehículo ${limpio(d.marca)}`.trim(),
    ...(modeloAnio ? ["Modelo", modeloAnio] : []),
    `Dominio: ${d.dominio ?? "—"}`,
    `Podés seguir el estado del trámite acá: ${d.enlace}`
  ].join("\n");
}

// Segundo aviso: la documentación ya está lista para cargar en RUDAC.
//
// En 04 Digital tiene que distinguirse sin dudas del primer aviso (cuando hay
// que crear el IPV): acá el IPV ya existe y está firmado por el titular, y lo
// que falta es la firma del desarmadero y la carga. Los *asteriscos* se ven en
// negrita en WhatsApp.
export function mensajeDocumentacionLista(d: DatosMensaje): string {
  if (esBajaDigital(d.tipoBaja)) {
    return [
      "⚠️ *FALTA FIRMAR Y LA CARGA EN RUDAC*",
      `Vehículo: ${descripcionVehiculo(d) || "—"}`,
      `Dominio: ${d.dominio ?? "—"}`,
      "",
      "✅ El *IPV ya está FIRMADO POR EL TITULAR* y el resto de la documentación está lista.",
      "*No tenés que crear un IPV nuevo.*",
      "",
      "*Lo que tenés que hacer:*",
      "1️⃣ *FIRMAR* el IPV como desarmadero.",
      "2️⃣ *CARGARLO en el RUDAC* con el resto de la documentación.",
      "",
      "Descargá todo desde acá:",
      d.enlace
    ].join("\n");
  }
  return [
    `Ya tenés la documentación del vehículo ${descripcionVehiculo(d) || d.dominio || ""}. Podés cargarla en el sistema del RUDAC, o bien revisar la documentación y completar la carga desde el enlace.`,
    `Dominio: ${d.dominio ?? "—"}`,
    d.enlace
  ].join("\n");
}
