// Se muestra al entrar a Casos (la lista o un caso) desde otra pantalla mientras
// el servidor arma los datos, en vez de dejar la pantalla anterior congelada.
export default function CargandoCasos() {
  return (
    <div className="space-y-4 animate-pulse" role="status" aria-label="Cargando">
      <div className="h-8 w-56 rounded bg-slate-200" />
      <div className="h-24 rounded-lg bg-slate-200" />
      <div className="h-80 rounded-lg bg-slate-200" />
    </div>
  );
}
