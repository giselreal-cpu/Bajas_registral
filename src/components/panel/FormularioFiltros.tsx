"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";

// Formulario de filtros por GET que NO recarga el documento entero: arma la
// dirección con los campos con valor y navega dentro de la aplicación. El
// navegador conserva el menú, los estilos y las tipografías, y mientras el
// servidor calcula la pantalla se ve que está trabajando (la pantalla actual se
// atenúa y aparece "Actualizando…") en vez de quedar congelada.
export default function FormularioFiltros({
  ruta,
  className,
  children
}: {
  ruta: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();

  return (
    <form
      className={`${className ?? ""} ${pendiente ? "opacity-60" : ""}`}
      aria-busy={pendiente}
      onSubmit={(e) => {
        e.preventDefault();
        const params = new URLSearchParams();
        new FormData(e.currentTarget).forEach((valor, clave) => {
          if (typeof valor === "string" && valor !== "") params.set(clave, valor);
        });
        const query = params.toString();
        iniciar(() => router.push(query ? `${ruta}?${query}` : ruta));
      }}
    >
      {children}
      {pendiente && (
        <span role="status" className="text-sm text-slate-500 self-center col-span-2 sm:col-span-1">
          Actualizando…
        </span>
      )}
    </form>
  );
}
