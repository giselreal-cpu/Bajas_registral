import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Aseguradora,
  CasoConRelaciones,
  Gestor,
  ProveedorReposicion,
  RegistroAutomotor,
  TipoBaja,
  Tramitador,
  Usuario
} from "@/types/database";
import { mensajeDocumentacionLista, mensajeLlegaVehiculo } from "@/lib/mensajesDesarmadero";
import { esBajaDigital } from "@/lib/tipoBaja";

export interface CasoCabeceraProps {
  caso: CasoConRelaciones;
  aseguradoras: Aseguradora[];
  registros: RegistroAutomotor[];
  tiposBaja: TipoBaja[];
  usuarios: Usuario[];
  gestores: Gestor[];
  tramitadores?: Tramitador[];
  proveedoresReposicion?: ProveedorReposicion[];
  soloLectura?: boolean;
  esAdministrador?: boolean;
}

export function formatCurrency(value: number | null): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
}

// Toda la lógica de edición del caso (form, guardado, borrado, enlace de
// gestor) vive acá para que la vista de escritorio (CasoCabecera) y la de
// mobile (CasoCabeceraMobile) compartan el mismo comportamiento sin
// duplicarlo — solo cambia cómo se dibuja.
function formDesdeCaso(caso: CasoConRelaciones) {
  return {
    numero_siniestro: caso.numero_siniestro,
    vehiculo_dominio: caso.vehiculo?.dominio ?? "",
    vehiculo_marca: caso.vehiculo?.marca ?? "",
    vehiculo_modelo: caso.vehiculo?.modelo ?? "",
    vehiculo_anio: caso.vehiculo?.anio ?? "",
    vehiculo_tipo: caso.vehiculo?.tipo_vehiculo ?? "",
    numero_poliza: caso.numero_poliza ?? "",
    aseguradora_id: caso.aseguradora_id,
    rama: caso.rama ?? "",
    tipo_tramite: caso.tipo_tramite ?? "",
    registro_id: caso.registro_id ?? "",
    tipo_baja_id: caso.tipo_baja_id ?? "",
    responsable_id: caso.responsable_id ?? "",
    gestor_id: caso.gestor_id ?? "",
    deuda_patentes: caso.deuda_patentes ?? 0,
    deuda_multas: caso.deuda_multas ?? 0,
    suma_asegurada: caso.suma_asegurada ?? 0,
    valor_infoauto: caso.valor_infoauto ?? 0,
    fecha_cierre: caso.fecha_cierre ?? "",
    observaciones: caso.observaciones ?? "",
    productor_nombre: caso.productor_nombre ?? "",
    productor_contacto: caso.productor_contacto ?? "",
    tramitador_id: caso.tramitador_id ?? "",
    proveedor_reposicion_id: caso.proveedor_reposicion_id ?? "",
    tramitador_nombre: caso.tramitador_nombre ?? "",
    tramitador_email: caso.tramitador_email ?? "",
    asegurado_nombre: caso.asegurado?.nombre ?? "",
    asegurado_dni: caso.asegurado?.dni ?? "",
    asegurado_telefono: caso.asegurado?.telefono ?? "",
    asegurado_email: caso.asegurado?.email ?? "",
    asegurado_direccion: caso.asegurado?.direccion ?? "",
    asegurado_localidad: caso.asegurado?.localidad ?? "",
    asegurado_provincia: caso.asegurado?.provincia ?? "",
    asegurado_entre_calles: caso.asegurado?.entre_calles ?? "",
    asegurado_partido: caso.asegurado?.partido ?? ""
  };
}

export function useCasoCabecera({ caso, registros, soloLectura }: CasoCabeceraProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [copiado, setCopiado] = useState(false);
  const [regenerando, setRegenerando] = useState(false);
  const [notificarGestor, setNotificarGestor] = useState<CasoConRelaciones | null>(null);
  const [copiadoDesarmadero, setCopiadoDesarmadero] = useState(false);
  const [copiadoDocumentacion, setCopiadoDocumentacion] = useState(false);
  const [regenerandoDesarmadero, setRegenerandoDesarmadero] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const [form, setForm] = useState(() => formDesdeCaso(caso));

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  // Si el caso cambió desde afuera mientras se estaba editando (por
  // ejemplo, se completó "Cierre de Caso" en la bitácora, que pone
  // fecha_cierre solo) — el formulario ya estaba abierto con una foto
  // vieja del caso, y "Guardar" pisaría ese cambio con el valor
  // desactualizado. Por eso el snapshot del formulario se toma recién al
  // entrar en modo edición, nunca al montar el componente.
  // Fecha de cierre con la que se abrió la edición: si el usuario no la
  // tocó, no se manda al guardar (ver handleSave).
  const fechaCierreAlEditar = useRef(caso.fecha_cierre ?? "");
  const proveedorAlEditar = useRef(caso.proveedor_reposicion_id ?? "");
  function iniciarEdicion() {
    setForm(formDesdeCaso(caso));
    fechaCierreAlEditar.current = caso.fecha_cierre ?? "";
    proveedorAlEditar.current = caso.proveedor_reposicion_id ?? "";
    setEditing(true);
  }

  async function handleSave() {
    setSaving(true);
    setError(null);

    // La fecha de cierre la pone sola el evento "Cierre de Caso" de la
    // bitácora. Si el usuario no la editó a mano, no se manda: así un
    // formulario abierto antes del cierre no la pisa con el valor viejo
    // (el caso quedaba "Cerrado" sin fecha y desaparecía de los reportes).
    const { fecha_cierre: _fechaCierreForm, proveedor_reposicion_id: proveedorForm, ...formSinFechaCierre } = form;
    // El proveedor de reposición solo se manda si cambió.
    const proveedorEditado = proveedorForm !== proveedorAlEditar.current;
    const fechaCierreEditada = form.fecha_cierre !== fechaCierreAlEditar.current;

    const [resCaso, resVehiculo, resAsegurado] = await Promise.all([
      fetch(`/api/casos/${caso.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...formSinFechaCierre,
          ...(fechaCierreEditada ? { fecha_cierre: form.fecha_cierre || null } : {}),
          ...(proveedorEditado ? { proveedor_reposicion_id: proveedorForm || null } : {}),
          rama: form.rama || null,
          tipo_tramite: form.tipo_tramite || null,
          registro_id: form.registro_id || null,
          tipo_baja_id: form.tipo_baja_id || null,
          responsable_id: form.responsable_id || null,
          gestor_id: form.gestor_id || null
        })
      }),
      fetch(`/api/vehiculos/${caso.vehiculo_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          casoId: caso.id,
          dominio: form.vehiculo_dominio.toUpperCase(),
          marca: form.vehiculo_marca || null,
          modelo: form.vehiculo_modelo || null,
          anio: form.vehiculo_anio ? Number(form.vehiculo_anio) : null,
          tipo_vehiculo: form.vehiculo_tipo || null
        })
      }),
      fetch(`/api/asegurados/${caso.asegurado_id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          casoId: caso.id,
          nombre: form.asegurado_nombre,
          dni: form.asegurado_dni || null,
          telefono: form.asegurado_telefono || null,
          email: form.asegurado_email || null,
          direccion: form.asegurado_direccion || null,
          localidad: form.asegurado_localidad || null,
          provincia: form.asegurado_provincia || null,
          entre_calles: form.asegurado_entre_calles || null,
          partido: form.asegurado_partido || null
        })
      })
    ]);

    const [jsonCaso, jsonVehiculo, jsonAsegurado] = await Promise.all([
      resCaso.json(),
      resVehiculo.json(),
      resAsegurado.json()
    ]);
    setSaving(false);

    if (!resCaso.ok || !resVehiculo.ok || !resAsegurado.ok) {
      setError(
        jsonCaso.error ?? jsonVehiculo.error ?? jsonAsegurado.error ?? "No se pudo guardar el caso."
      );
      return;
    }

    const gestorNuevo = form.gestor_id && form.gestor_id !== (caso.gestor_id ?? "");
    if (gestorNuevo) {
      setNotificarGestor(jsonCaso.data as CasoConRelaciones);
    }

    setEditing(false);
    router.refresh();
  }

  async function handleDelete() {
    if (!confirm(`¿Eliminar el caso ${caso.numero_siniestro}? Esta acción no se puede deshacer.`)) {
      return;
    }

    setDeleting(true);
    setError(null);

    const res = await fetch(`/api/casos/${caso.id}`, { method: "DELETE" });
    const json = await res.json();
    setDeleting(false);

    if (!res.ok) {
      setError(json.error ?? "No se pudo eliminar el caso.");
      return;
    }

    router.push("/casos");
  }

  const enlaceGestor = origin ? `${origin}/g/${caso.token_gestor}` : "";

  async function copiarMensajeGestor() {
    const registroTexto = caso.registro
      ? `${caso.registro.seccional ? `${caso.registro.seccional} ` : ""}N° ${caso.registro.numero}`
      : "sin asignar todavía";
    const mensaje = [
      `Se te asignó un nuevo caso: siniestro ${caso.numero_siniestro}.`,
      `Tipo de Baja: ${caso.tipo_baja?.nombre ?? "—"}`,
      `Dominio: ${caso.vehiculo?.dominio ?? "—"}`,
      `Asegurado: ${caso.asegurado?.nombre ?? "—"} - Contacto: ${caso.asegurado?.telefono ?? "—"}`,
      `Registro de radicación: ${registroTexto}`,
      `Entrá a este enlace para ver los datos y cargar la documentación: ${enlaceGestor}`
    ].join("\n");

    await navigator.clipboard.writeText(mensaje);
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2000);
  }

  async function regenerarEnlaceGestor() {
    if (!confirm("¿Regenerar el enlace? El enlace anterior va a dejar de funcionar para el gestor.")) {
      return;
    }

    setRegenerando(true);
    const res = await fetch(`/api/casos/${caso.id}/regenerar-enlace-gestor`, {
      method: "POST"
    });
    setRegenerando(false);

    if (res.ok) {
      router.refresh();
    }
  }

  const enlaceDesarmadero = origin ? `${origin}/d/${caso.token_desarmadero}` : "";

  const datosMensajeDesarmadero = {
    dominio: caso.vehiculo?.dominio,
    marca: caso.vehiculo?.marca,
    modelo: caso.vehiculo?.modelo,
    anio: caso.vehiculo?.anio,
    tipoBaja: caso.tipo_baja?.nombre,
    enlace: enlaceDesarmadero
  };

  async function copiarMensajeDesarmadero() {
    await navigator.clipboard.writeText(mensajeLlegaVehiculo(datosMensajeDesarmadero));
    setCopiadoDesarmadero(true);
    setTimeout(() => setCopiadoDesarmadero(false), 2000);
  }

  // Aviso de "documentación lista": puede cargarla en RUDAC o revisarla y
  // completar la carga desde el enlace.
  async function copiarMensajeDocumentacionLista() {
    await navigator.clipboard.writeText(mensajeDocumentacionLista(datosMensajeDesarmadero));
    setCopiadoDocumentacion(true);
    setTimeout(() => setCopiadoDocumentacion(false), 2000);
  }

  async function regenerarEnlaceDesarmadero() {
    if (!confirm("¿Regenerar el enlace? El enlace anterior va a dejar de funcionar para el desarmadero.")) {
      return;
    }

    setRegenerandoDesarmadero(true);
    const res = await fetch(`/api/casos/${caso.id}/regenerar-enlace-desarmadero`, {
      method: "POST"
    });
    setRegenerandoDesarmadero(false);

    if (res.ok) {
      router.refresh();
    }
  }

  const registrosPorProvincia = (() => {
    const grupos = new Map<string, RegistroAutomotor[]>();
    for (const r of registros) {
      const clave = r.provincia || "Sin provincia";
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave)!.push(r);
    }
    return Array.from(grupos.entries()).sort(([a], [b]) => a.localeCompare(b));
  })();

  return {
    editing,
    setEditing,
    iniciarEdicion,
    saving,
    deleting,
    error,
    setError,
    copiado,
    regenerando,
    notificarGestor,
    setNotificarGestor,
    form,
    update,
    handleSave,
    handleDelete,
    enlaceGestor,
    copiarMensajeGestor,
    regenerarEnlaceGestor,
    enlaceDesarmadero,
    copiadoDesarmadero,
    copiadoDocumentacion,
    etiquetaAvisoDocumentacion: esBajaDigital(caso.tipo_baja?.nombre)
      ? "Copiar aviso: firmar y cargar en RUDAC"
      : "Copiar aviso: documentación lista",
    copiarMensajeDocumentacionLista,
    regenerandoDesarmadero,
    copiarMensajeDesarmadero,
    regenerarEnlaceDesarmadero,
    registrosPorProvincia,
    soloLectura
  };
}
