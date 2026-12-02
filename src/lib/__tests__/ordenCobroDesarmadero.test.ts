import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { generarOrdenCobroDesarmadero } from "../documentos/ordenCobroDesarmadero";

const base = {
  numeroFactura: 193,
  numeroSiniestro: "0042601912179",
  fechaEmision: "2026-12-02",
  fechaVencimiento: "2026-12-14",
  formaPago:
    "DEPOSITO BANCO GALICIA CUENTA 2109/8/068/3 - ALLIANZ ARGENTINA COMPAÑIA DE SEGUROS S.A. CUIT 30-50000000-1 CBU 00700210200000000000000 - enviar comprobante a cobranzas",
  desarmaderoNombre: "SOSA, ULISES DANIEL",
  tipoBajaNombre: "04 Digital",
  vehiculoDominio: "OPV127",
  vehiculoMarca: "FIAT",
  vehiculoModelo: "PALIO (326) ESSENCE 5P 1.6 16V",
  vehiculoAnio: 2015,
  servicios: [{ concepto: "Cobro al desarmadero", monto: 1869750 }],
  valorMercado: 13850000,
  valorOtros: 0,
  total: 1869750,
  cuentasPago: []
};

describe("orden de cobro al desarmadero", () => {
  it("genera el PDF con una forma de pago larga (se parte en varias líneas)", async () => {
    const pdf = await generarOrdenCobroDesarmadero(base);
    const doc = await PDFDocument.load(pdf);
    expect(doc.getPageCount()).toBe(1);
    if (process.env.GUARDAR_PDF) fs.writeFileSync(process.env.GUARDAR_PDF, pdf);
  });

  it("tolera palabras sin espacios más anchas que la columna y conceptos largos", async () => {
    const pdf = await generarOrdenCobroDesarmadero({
      ...base,
      formaPago: "X".repeat(300),
      servicios: [{ concepto: "Concepto muy largo ".repeat(12), monto: 1000 }]
    });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBeGreaterThanOrEqual(1);
  });
});
