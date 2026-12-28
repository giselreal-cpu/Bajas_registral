import { describe, expect, it } from "vitest";
import { mensajeDocumentacionLista, mensajeLlegaVehiculo } from "../mensajesDesarmadero";

const datos = {
  dominio: "OIM398",
  marca: "VOLKSWAGEN",
  modelo: "GOL TREND 1.6",
  anio: 2017,
  enlace: "https://ogi.com.ar/d/abc"
};

describe("mensajes al desarmadero", () => {
  it("el primer aviso nombra la unidad por marca, modelo y año, sin número de siniestro", () => {
    expect(mensajeLlegaVehiculo(datos)).toBe(
      "Te llega un vehículo VOLKSWAGEN\nModelo\nGOL TREND 1.6 2017\nDominio: OIM398\nPodés seguir el estado del trámite acá: https://ogi.com.ar/d/abc"
    );
  });

  it("si faltan datos del vehículo, se omiten", () => {
    expect(mensajeLlegaVehiculo({ ...datos, marca: null, modelo: " ", anio: null })).toBe(
      "Te llega un vehículo\nDominio: OIM398\nPodés seguir el estado del trámite acá: https://ogi.com.ar/d/abc"
    );
  });

  it("el aviso de documentación lista ofrece cargar en RUDAC o revisar y completar la carga", () => {
    const m = mensajeDocumentacionLista(datos);
    expect(m).toContain("Ya tenés la documentación del vehículo VOLKSWAGEN GOL TREND 1.6 2017.");
    expect(m).toContain("cargarla en el sistema del RUDAC, o bien revisar la documentación y completar la carga");
    expect(m).toContain("Dominio: OIM398");
    expect(m.endsWith("https://ogi.com.ar/d/abc")).toBe(true);
  });

  it("en 04 Digital deja claro que el IPV ya está firmado y falta firmar y cargar", () => {
    const m = mensajeDocumentacionLista({ ...datos, tipoBaja: "04 Digital" });
    expect(m).toContain("*FALTA FIRMAR Y LA CARGA EN RUDAC*");
    expect(m).toContain("*IPV ya está FIRMADO POR EL TITULAR*");
    expect(m).toContain("*No tenés que crear un IPV nuevo.*");
    expect(m).toContain("*FIRMAR* el IPV como desarmadero");
    expect(m).toContain("*CARGARLO en el RUDAC*");
    expect(m).toContain("Dominio: OIM398");
    expect(m.endsWith(datos.enlace)).toBe(true);
    // los demás tipos de baja no tienen IPV
    expect(mensajeDocumentacionLista({ ...datos, tipoBaja: "04D" })).not.toContain("IPV");
  });

  it("sin datos del vehículo se lo nombra por el dominio", () => {
    expect(mensajeDocumentacionLista({ ...datos, marca: null, modelo: " ", anio: null })).toContain("del vehículo OIM398.");
  });
});
