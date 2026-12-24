import { describe, expect, it, vi, beforeEach } from "vitest";

// Base de datos mínima en memoria para probar el saldo a favor.
type Fila = Record<string, unknown>;
const tablas: Record<string, Fila[]> = {};
let conColumna = true;

function consulta(tabla: string) {
  const filtros: [string, unknown][] = [];
  let accion: "select" | "update" | "delete" = "select";
  let cambios: Fila = {};
  const filas = () => (tablas[tabla] ?? []).filter((f) => filtros.every(([k, v]) => f[k] === v));
  const ejecutar = () => {
    if (!conColumna && filtros.some(([k]) => k === "factura_origen_id")) return { data: null, error: { message: "sin columna" } };
    if (accion === "update") filas().forEach((f) => Object.assign(f, cambios));
    if (accion === "delete") tablas[tabla] = tablas[tabla].filter((f) => !filas().includes(f));
    return { data: filas(), error: null };
  };
  const q = {
    select: () => q,
    eq: (k: string, v: unknown) => (filtros.push([k, v]), q),
    update: (c: Fila) => ((accion = "update"), (cambios = c), q),
    delete: () => ((accion = "delete"), q),
    insert: (f: Fila) => {
      tablas[tabla].push({ id: `${tabla}-${tablas[tabla].length + 1}`, ...f });
      return Promise.resolve({ error: null });
    },
    maybeSingle: () => {
      const r = ejecutar();
      return Promise.resolve({ data: r.data?.[0] ?? null, error: r.error });
    },
    then: (ok: (v: unknown) => unknown) => Promise.resolve(ejecutar()).then(ok)
  };
  return q;
}

vi.mock("@/lib/supabase/server", () => ({ createClient: () => ({ from: consulta }) }));

import { motivoNoSePuedeAnular, sincronizarSaldoAFavor } from "../saldoAFavor";

beforeEach(() => {
  conColumna = true;
  tablas.facturas = [{ id: "f1", monto_total: 1000, tipo_receptor: "desarmadero", receptor_id: "d1", numero_factura: 186 }];
  tablas.cobros = [{ id: "c1", factura_id: "f1", monto: 1000, anulado: false }];
  tablas.notas_credito = [{ id: "n1", factura_id: "f1", monto: 500, fecha: "2026-12-10", anulado: false }];
  tablas.anticipos = [];
});

describe("saldo a favor por nota de crédito", () => {
  it("lo cobrado de más queda como saldo pendiente de imputar, sin caja", async () => {
    await sincronizarSaldoAFavor("f1");
    await sincronizarSaldoAFavor("f1"); // no se duplica
    expect(tablas.anticipos).toHaveLength(1);
    expect(tablas.anticipos[0]).toMatchObject({ monto: 500, saldo_disponible: 500, factura_origen_id: "f1", receptor_id: "d1" });
    expect(tablas.anticipos[0].caja_id).toBeUndefined();
  });

  it("si se anula la nota sin haberlo usado, el saldo desaparece", async () => {
    await sincronizarSaldoAFavor("f1");
    expect(await motivoNoSePuedeAnular("f1", { notaId: "n1" })).toBeNull();
    tablas.notas_credito[0].anulado = true;
    await sincronizarSaldoAFavor("f1");
    expect(tablas.anticipos).toHaveLength(0);
  });

  it("si ya se imputó a otra factura, no deja anular la nota ni el cobro", async () => {
    await sincronizarSaldoAFavor("f1");
    tablas.cobros.push({ id: "c2", factura_id: "f2", monto: 300, anulado: false, anticipo_id: tablas.anticipos[0].id });
    expect(await motivoNoSePuedeAnular("f1", { notaId: "n1" })).toContain("ya se imputó");
    expect(await motivoNoSePuedeAnular("f1", { cobroId: "c1" })).toContain("ya se imputó");
    await sincronizarSaldoAFavor("f1");
    expect(tablas.anticipos[0]).toMatchObject({ monto: 500, saldo_disponible: 200 });
  });

  it("sin la migración aplicada no hace nada", async () => {
    conColumna = false;
    await sincronizarSaldoAFavor("f1");
    expect(tablas.anticipos).toHaveLength(0);
    expect(await motivoNoSePuedeAnular("f1", { notaId: "n1" })).toBeNull();
  });
});
