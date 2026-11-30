import { describe, expect, it } from "vitest";
import { IDS_POR_LOTE, porLotes } from "../panelData";

describe("porLotes", () => {
  it("sin ids no consulta nada", async () => {
    let llamadas = 0;
    const r = await porLotes<number>([], async () => {
      llamadas++;
      return { data: [1] };
    });
    expect(r.data).toEqual([]);
    expect(llamadas).toBe(0);
  });

  it("parte la lista en lotes, los consulta en paralelo y junta el resultado", async () => {
    const ids = Array.from({ length: IDS_POR_LOTE * 2 + 5 }, (_, i) => `id-${i}`);
    const tamanios: number[] = [];
    const r = await porLotes<string>(ids, async (lote) => {
      tamanios.push(lote.length);
      return { data: lote };
    });
    expect(tamanios).toEqual([IDS_POR_LOTE, IDS_POR_LOTE, 5]);
    expect(r.data).toEqual(ids); // mismo contenido y orden
  });

  it("una cartera chica sigue siendo una sola consulta", async () => {
    let llamadas = 0;
    await porLotes<string>(["a", "b", "c"], async (lote) => {
      llamadas++;
      return { data: lote };
    });
    expect(llamadas).toBe(1);
  });

  it("tolera lotes que devuelven null", async () => {
    const r = await porLotes<string>(["a"], async () => ({ data: null }));
    expect(r.data).toEqual([]);
  });
});
