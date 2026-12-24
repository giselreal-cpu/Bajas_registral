import { describe, expect, it } from "vitest";
import { todasLasFilas } from "../todasLasFilas";

describe("consultas de más de 1000 filas", () => {
  it("trae todo de a páginas y ordena una sola vez", async () => {
    const filas = Array.from({ length: 2350 }, (_, i) => ({ id: i }));
    let ordenes = 0;
    const { data } = await todasLasFilas({
      order: () => ordenes++,
      range: async (d: number, h: number) => ({ data: filas.slice(d, h + 1), error: null })
    });
    expect(data).toHaveLength(2350);
    expect(data.at(-1)).toEqual({ id: 2349 });
    expect(ordenes).toBe(1);
  });

  it("si la consulta falla, no devuelve un total parcial", async () => {
    await expect(
      todasLasFilas({ order: () => 0, range: async () => ({ data: null, error: { message: "sin conexión" } }) })
    ).rejects.toThrow("sin conexión");
  });
});
