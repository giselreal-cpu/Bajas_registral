"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

interface Props {
  movimientoId: string;
  pagado: boolean;
  puedeMarcarPagado: boolean;
  onChange?: (pagado: boolean) => void;
}

// Toggle "Pagado" / "Pendiente de pago" para un movimiento de egreso. Se
// usa tanto dentro de la sección Rentabilidad de un caso (que ya tiene su
// propio estado y refresca por fetch) como en la página de seguimiento
// financiero (Server Component, que refresca con router.refresh()).
// Marcar pagado mueve plata real (cuenta para Libro/Liquidez), por eso
// queda reservado a administrador (operador solo en pagos de gestoría,
// ver permisosFinancieros.ts) — para el resto solo es un badge de estado,
// sin acción.
export default function MovimientoPagadoToggle({ movimientoId, pagado, puedeMarcarPagado, onChange }: Props) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/movimientos/${movimientoId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pagado: !pagado })
      });
      if (res.ok) {
        if (onChange) onChange(!pagado);
        else router.refresh();
      } else {
        // Antes un rechazo (período cerrado, movimiento ya facturado, sin
        // permiso) no mostraba nada y parecía que el botón no andaba.
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? "No se pudo cambiar el estado de pago.");
      }
    } catch {
      setError("No se pudo conectar con el servidor.");
    } finally {
      setSaving(false);
    }
  }

  const clase = `badge ${pagado ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`;

  if (!puedeMarcarPagado) {
    return <span className={clase}>{pagado ? "Pagado" : "Pendiente"}</span>;
  }

  return (
    <>
      <button
        type="button"
        onClick={toggle}
        disabled={saving}
        title={pagado ? "Hacé clic para volver a pendiente de pago" : "Hacé clic para marcar como pagado"}
        className={`${clase} cursor-pointer hover:ring-1 hover:ring-slate-300 disabled:opacity-60`}
      >
        {saving ? "Guardando…" : pagado ? "Pagado" : "Pendiente"}
      </button>
      {error && (
        <span role="alert" className="ml-2 text-xs text-red-600">
          {error}
        </span>
      )}
    </>
  );
}
