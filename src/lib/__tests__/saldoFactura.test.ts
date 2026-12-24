import { describe, expect, it } from "vitest";
import { aReintegrar, netoCobrado } from "../saldoFactura";

describe("notas de crédito y lo cobrado", () => {
  it("factura cobrada y luego con nota de crédito: se resta y queda a reintegrar", () => {
    expect(netoCobrado(432877.5, 432877.5, 216438.75)).toBe(216438.75);
    expect(aReintegrar(432877.5, 432877.5, 216438.75)).toBe(216438.75);
  });
  it("nota de crédito como descuento antes de cobrar: no resta de lo cobrado", () => {
    expect(netoCobrado(100, 70, 30)).toBe(70);
    expect(aReintegrar(100, 70, 30)).toBe(0);
    expect(netoCobrado(100, 0, 30)).toBe(0);
  });
  it("cobro parcial que supera lo que corresponde tras la nota", () => {
    expect(netoCobrado(100, 80, 50)).toBe(50);
    expect(aReintegrar(100, 80, 50)).toBe(30);
  });
  it("sin notas de crédito no cambia nada", () => {
    expect(netoCobrado(100, 100, 0)).toBe(100);
    expect(netoCobrado(100, 120, 0)).toBe(120);
  });
});
