// La base devuelve como máximo 1000 filas por consulta y corta el resto sin
// avisar: en una pantalla de dinero eso es un total mal calculado. Esto pide la
// consulta completa de a páginas.

import { traerTodo } from "@/lib/xlsxTabla";

// Una consulta de Supabase ya armada (con sus filtros y orden).
interface Consulta {
  order: (columna: string) => unknown;
  range: (desde: number, hasta: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
}

export async function todasLasFilas(consulta: unknown) {
  const q = consulta as Consulta;
  // Desempate estable entre páginas (se suma al orden que ya tenga).
  q.order("id");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const data = (await traerTodo((desde, hasta) => q.range(desde, hasta))) as any[];
  return { data };
}
