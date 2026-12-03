// Catálogo cerrado de tipos de evento de bitácora. A diferencia de la
// versión anterior (que era una secuencia numerada de 18 pasos), acá cada
// tipo de evento indica puntualmente cuál/cuáles son los eventos
// anteriores que deben estar completados antes de poder completar este
// (campo `requiere`). Un evento con `requiere: null` no tiene ninguna
// dependencia; puede pedir un solo prerequisito (string) o varios a la
// vez (string[], deben estar TODOS completados) — es el caso de "Cierre
// de Caso", que no se puede cerrar si queda algún evento clave pendiente.

import { TIPO_BAJA_DIGITAL } from "@/lib/tipoBaja";

export interface TipoEventoDef {
  value: string;
  label: string;
  requiere: string | string[] | null;
}

export const TIPOS_EVENTO: TipoEventoDef[] = [
  { value: "ingreso_caso", label: "Ingreso de caso", requiere: null },
  { value: "peticion_informes", label: "Petición de Informes", requiere: null },
  // Paso propio de los trámites "Solo Informes": se revisa la documentación
  // que llegó antes de mandársela a la compañía.
  { value: "revision_documentacion", label: "Revisión de documentación", requiere: null },
  { value: "contacto_asegurado", label: "Contacto con el asegurado", requiere: null },
  {
    value: "autorizacion_traslado",
    label: "Autorización de traslado",
    requiere: "Contacto con el asegurado"
  },
  {
    value: "asignacion_desarmadero",
    label: "Asignación de desarmadero",
    requiere: "Autorización de traslado"
  },
  { value: "traslado", label: "Traslado", requiere: "Petición de Informes" },
  {
    value: "formulario_baja",
    label: "Formulario de Baja",
    // En la práctica el 04D a veces se completa antes de que la unidad
    // termine de trasladarse (no siempre van en ese orden estricto), así
    // que este evento ya no exige "Traslado" completado — BitacoraSection
    // muestra un aviso (no bloqueante) si se completa sin Traslado. El
    // bloqueo real sigue estando en "Cierre de Caso", que sí exige
    // "Traslado" completado.
    requiere: null
  },
  // Solo bajas 04 Digital. El desarmadero recibe dos avisos: primero completar
  // el formulario (IPV) y después, con la documentación lista, cargarla en el
  // sistema RUDAC. Este evento sigue ese segundo paso: se carga (pendiente) al
  // avisarle y se completa cuando el desarmadero ya cargó todo en RUDAC. Así
  // el Panel lista los casos que todavía esperan esa carga, sin usar
  // "Presentación de Baja" (que es la presentación en el registro).
  {
    value: "carga_rudac",
    label: "Carga en RUDAC (desarmadero)",
    requiere: "Formulario de Baja"
  },
  {
    value: "presentacion_baja",
    label: "Presentación de Baja",
    requiere: "Asignación de desarmadero"
  },
  {
    value: "envio_documentacion_cia",
    label: "Envío de documentación Cía",
    requiere: "Asignación de desarmadero"
  },
  {
    value: "cierre_caso",
    label: "Cierre de Caso",
    // No se puede cerrar el caso si queda alguno de estos eventos clave
    // sin completar (a pedido explícito del usuario).
    requiere: [
      "Petición de Informes",
      "Autorización de traslado",
      "Traslado",
      "Formulario de Baja",
      "Presentación de Baja",
      "Envío de documentación Cía"
    ]
  },
  { value: "baja_patentes", label: "Baja de Patentes", requiere: null },
  { value: "observaciones", label: "Observaciones", requiere: null }
];

// Tipo de baja "Solo Informes": se piden y entregan los informes del dominio y
// nada más — no hay gestor, traslado, formularios ni presentación en el
// registro. Su bitácora es siempre esta secuencia corta.
export const TIPO_BAJA_SOLO_INFORMES = "Solo Informes";
export const EVENTOS_SOLO_INFORMES = [
  "Ingreso de caso",
  "Petición de Informes",
  "Revisión de documentación",
  "Envío de documentación Cía",
  "Cierre de Caso"
];
// Además de la secuencia, "Observaciones" sigue disponible (registro libre).
export const EVENTOS_PERMITIDOS_SOLO_INFORMES = [...EVENTOS_SOLO_INFORMES, "Observaciones"];

export function esSoloInformes(nombreTipoBaja: string | null | undefined): boolean {
  return nombreTipoBaja === TIPO_BAJA_SOLO_INFORMES;
}

// Prerrequisitos propios de "Solo Informes": para cerrar el caso alcanza con
// haber pedido los informes, revisado y enviado la documentación; el envío a
// la compañía no depende de ningún desarmadero.
const REQUISITOS_SOLO_INFORMES: Record<string, string | string[] | null> = {
  "Envío de documentación Cía": null,
  "Cierre de Caso": ["Petición de Informes", "Revisión de documentación", "Envío de documentación Cía"]
};

export const EVENTO_CARGA_RUDAC = "Carga en RUDAC (desarmadero)";

// Tipo de baja "Baja por robo": la unidad no está, así que no hay autorización
// de traslado, desarmadero, retiro de la unidad, formulario de baja ni carga en
// RUDAC. Después del inicio, los informes y el contacto con el asegurado, queda
// la presentación de la baja en el registro y la baja de patentes.
export const TIPO_BAJA_ROBO = "Baja por robo";
export const EVENTOS_SIN_UNIDAD = [
  "Autorización de traslado",
  "Asignación de desarmadero",
  "Traslado",
  "Formulario de Baja",
  EVENTO_CARGA_RUDAC
];

export function esBajaPorRobo(nombreTipoBaja: string | null | undefined): boolean {
  return (nombreTipoBaja ?? "").trim().toLowerCase() === TIPO_BAJA_ROBO.toLowerCase();
}

// En la baja por robo, la presentación y el envío de la documentación no
// dependen de ningún desarmadero, y el cierre no exige los pasos de la unidad.
const REQUISITOS_ROBO: Record<string, string | string[] | null> = {
  "Presentación de Baja": null,
  "Envío de documentación Cía": null,
  "Cierre de Caso": ["Petición de Informes", "Presentación de Baja", "Envío de documentación Cía"]
};

// ¿Este evento se ofrece para este tipo de baja? "Carga en RUDAC" es solo de
// la baja digital; los pasos de la unidad no existen en la baja por robo.
export function eventoAplicaATipoBaja(label: string, tipoBaja: string | null | undefined): boolean {
  if (esBajaPorRobo(tipoBaja) && EVENTOS_SIN_UNIDAD.includes(label)) return false;
  if (label === EVENTO_CARGA_RUDAC) return tipoBaja === TIPO_BAJA_DIGITAL;
  return true;
}

export function tipoEventoDe(label: string): TipoEventoDef | undefined {
  return TIPOS_EVENTO.find((t) => t.label === label);
}

// Devuelve el mensaje de bloqueo si el evento `label` no puede marcarse
// como completado todavía (porque algún prerequisito no está completado),
// o null si se puede completar sin problema. `idEventoActual` se excluye
// de la búsqueda (útil al editar un evento existente).
export function motivoBloqueo(
  label: string,
  eventosExistentes: { id: string; tipo_evento: string; completado: boolean }[],
  idEventoActual?: string,
  tipoBaja?: string | null
): string | null {
  const tipo = tipoEventoDe(label);
  if (!tipo) return null;
  const requiere =
    esSoloInformes(tipoBaja) && label in REQUISITOS_SOLO_INFORMES
      ? REQUISITOS_SOLO_INFORMES[label]
      : esBajaPorRobo(tipoBaja) && label in REQUISITOS_ROBO
        ? REQUISITOS_ROBO[label]
        : tipo.requiere;
  // No se cierra un caso mientras el desarmadero tenga pendiente la carga en
  // RUDAC (si ese evento está cargado y sin completar). No se exige a los casos
  // que nunca lo cargaron, así los casos en curso no quedan trabados.
  if (
    label === "Cierre de Caso" &&
    eventosExistentes.some((ev) => ev.tipo_evento === EVENTO_CARGA_RUDAC && !ev.completado && ev.id !== idEventoActual)
  ) {
    return `No se puede completar "Cierre de Caso" porque "${EVENTO_CARGA_RUDAC}" todavía no está completado.`;
  }
  if (!requiere) return null;

  const requisitos = Array.isArray(requiere) ? requiere : [requiere];
  const faltantes = requisitos.filter(
    (req) =>
      !eventosExistentes.some(
        (ev) => ev.tipo_evento === req && ev.completado && ev.id !== idEventoActual
      )
  );

  if (faltantes.length > 0) {
    return faltantes.length === 1
      ? `No se puede completar "${label}" porque "${faltantes[0]}" todavía no está completado.`
      : `No se puede completar "${label}" porque todavía no están completados: ${faltantes.join(", ")}.`;
  }
  return null;
}
