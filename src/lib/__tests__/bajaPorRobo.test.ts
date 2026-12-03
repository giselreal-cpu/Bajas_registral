import { describe, expect, it } from "vitest";
import { EVENTO_CARGA_RUDAC, esBajaPorRobo, eventoAplicaATipoBaja, motivoBloqueo } from "../eventosBitacora";
import { construirSeguimiento, DatosSeguimiento } from "../seguimientoProductor";

const ev = (tipo_evento: string, completado = true) => ({ id: tipo_evento, tipo_evento, completado });

describe("Baja por robo", () => {
  it("reconoce el tipo de baja", () => {
    expect(esBajaPorRobo("Baja por robo")).toBe(true);
    expect(esBajaPorRobo("baja por robo ")).toBe(true);
    expect(esBajaPorRobo("04D")).toBe(false);
  });

  it("no ofrece los pasos de la unidad (no hay retiro ni traslado)", () => {
    for (const label of ["Autorización de traslado", "Asignación de desarmadero", "Traslado", "Formulario de Baja", EVENTO_CARGA_RUDAC]) {
      expect(eventoAplicaATipoBaja(label, "Baja por robo")).toBe(false);
    }
    for (const label of ["Ingreso de caso", "Petición de Informes", "Contacto con el asegurado", "Presentación de Baja", "Baja de Patentes", "Envío de documentación Cía", "Cierre de Caso", "Observaciones"]) {
      expect(eventoAplicaATipoBaja(label, "Baja por robo")).toBe(true);
    }
    // en los otros tipos sigue todo como antes
    expect(eventoAplicaATipoBaja("Traslado", "04D")).toBe(true);
  });

  it("la presentación no exige desarmadero y el cierre no exige los pasos de la unidad", () => {
    expect(motivoBloqueo("Presentación de Baja", [], undefined, "Baja por robo")).toBeNull();
    expect(motivoBloqueo("Presentación de Baja", [], undefined, "04D")).toContain("Asignación de desarmadero");
    const listos = [ev("Petición de Informes"), ev("Presentación de Baja"), ev("Envío de documentación Cía")];
    expect(motivoBloqueo("Cierre de Caso", listos, undefined, "Baja por robo")).toBeNull();
    expect(motivoBloqueo("Cierre de Caso", listos.slice(0, 2), undefined, "Baja por robo")).toContain("Envío de documentación Cía");
  });

  it("el seguimiento al productor no muestra retiro ni traslado y sí la baja de patentes", () => {
    const d: DatosSeguimiento = {
      numero_siniestro: "1",
      dominio: "AB123CD",
      aseguradora: "Allianz",
      asegurado: "Juan",
      tipo_baja: "Baja por robo",
      rama: null,
      estado: "en_verificacion",
      deuda_patentes: null,
      deuda_multas: null,
      tieneGestor: false,
      responsable: null,
      eventos: [
        { tipo_evento: "Ingreso de caso", completado: true, fecha_inicio: "2026-11-02", fecha_fin: null },
        { tipo_evento: "Petición de Informes", completado: true, fecha_inicio: "2026-11-02", fecha_fin: "2026-11-03" },
        { tipo_evento: "Contacto con el asegurado", completado: true, fecha_inicio: "2026-11-04", fecha_fin: "2026-11-04" }
      ]
    };
    const s = construirSeguimiento(d);
    const titulos = s.hitos.map((h) => h.titulo);
    expect(titulos).not.toContain("Retiro de la unidad");
    expect(titulos).not.toContain("Autorización de traslado");
    expect(titulos).toContain("Baja de patentes");
    expect(s.esperando).toBe("La presentación de la baja en el registro");
    expect(s.luego).toBe("La baja de patentes");
  });
});
