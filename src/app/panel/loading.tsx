// Se muestra al entrar al Panel desde otra pantalla mientras el servidor arma los
// datos, en vez de dejar la pantalla anterior congelada.
export default function CargandoPanel() {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-label="Cargando el panel">
      <div className="h-8 w-64 rounded bg-slate-200" />
      <div className="h-24 rounded-lg bg-slate-200" />
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="h-24 rounded-lg bg-slate-200" />
        ))}
      </div>
      <div className="h-64 rounded-lg bg-slate-200" />
    </div>
  );
}
