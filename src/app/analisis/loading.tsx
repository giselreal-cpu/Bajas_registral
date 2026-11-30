// Se muestra al entrar a Análisis desde otra pantalla mientras el servidor arma
// los datos, en vez de dejar la pantalla anterior congelada.
export default function CargandoAnalisis() {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-label="Cargando el análisis">
      <div className="h-8 w-48 rounded bg-slate-200" />
      <div className="h-20 rounded-lg bg-slate-200" />
      <div className="h-72 rounded-lg bg-slate-200" />
      <div className="h-48 rounded-lg bg-slate-200" />
    </div>
  );
}
