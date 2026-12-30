"use client";

import { useState } from "react";
import { ESTADOS, RAMAS, TIPOS_VEHICULO } from "@/types/database";
import { estadoBadgeClass } from "@/lib/estadoBadge";
import { CasoCabeceraProps, formatCurrency, useCasoCabecera } from "./useCasoCabecera";
import TramitadorSelect from "./TramitadorSelect";
import SelectorNotificacion from "./SelectorNotificacion";
import { avanceCaso } from "@/lib/avanceCaso";
import AnulacionCaso from "./AnulacionCaso";
import SeguimientoProductor from "./SeguimientoProductor";
import AvanceBar from "@/components/AvanceBar";

export default function CasoCabeceraMobile(props: CasoCabeceraProps) {
  const { caso, aseguradoras, registros, tiposBaja, usuarios, gestores, tramitadores = [], proveedoresReposicion = [], soloLectura, esAdministrador } =
    props;
  const {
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
    etiquetaAvisoDocumentacion,
    copiarMensajeDocumentacionLista,
    regenerandoDesarmadero,
    copiarMensajeDesarmadero,
    regenerarEnlaceDesarmadero,
    registrosPorProvincia
  } = useCasoCabecera(props);

  const estadoAbierto = caso.estado !== "cerrado";

  const [descargandoAutorizacion, setDescargandoAutorizacion] = useState(false);

  // Instalada como PWA en pantalla de inicio de iOS, la app corre en un
  // WebView sin gestor de descargas propio — ni navegar directo ni el
  // atributo `download` disparan nada ahí (no hay Safari real debajo).
  // La hoja nativa de compartir (Web Share API con archivos) sí funciona
  // en ese modo, y deja elegir "Guardar en Archivos". Si el navegador no
  // soporta compartir archivos (desktop, Android viejo), se cae a un
  // link de blob normal, que en esos casos sí descarga solo.
  async function descargarAutorizacion() {
    const url = `/api/casos/${caso.id}/autorizacion-retiro?formato=pdf`;
    const filename = `autorizacion_retiro_traslado_${caso.numero_siniestro}.pdf`;
    setDescargandoAutorizacion(true);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error("No se pudo generar el PDF.");
      const blob = await res.blob();
      const file = new File([blob], filename, { type: "application/pdf" });
      const nav = navigator as Navigator & {
        canShare?: (data: { files: File[] }) => boolean;
        share?: (data: { files: File[]; title?: string }) => Promise<void>;
      };
      if (nav.canShare?.({ files: [file] }) && nav.share) {
        await nav.share({ files: [file], title: filename });
        return;
      }
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
    } catch (e) {
      // AbortError: el usuario cerró la hoja de compartir sin elegir nada
      // — no es un error real, no hay nada que avisar.
      if ((e as { name?: string })?.name !== "AbortError") {
        alert("No se pudo descargar la autorización. Probá de nuevo.");
      }
    } finally {
      setDescargandoAutorizacion(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2.5">
          <span className={`mv-badge ${estadoAbierto ? "" : "mv-badge-closed"}`}>
            {ESTADOS.find((e) => e.value === caso.estado)?.label ?? caso.estado}
          </span>
          {caso.anulado && (
            <span className="mv-badge" style={{ background: "#fdecea", color: "#c0392b" }}>
              Anulado
            </span>
          )}
          <AvanceBar {...avanceCaso(caso.estado)} size="sm" />
        </div>
        {!editing ? (
          <div className="flex gap-2">
            {!soloLectura && (
              <button className="mv-btn mv-btn-secondary text-xs px-3 py-1.5" onClick={iniciarEdicion}>
                Editar
              </button>
            )}
            {esAdministrador && (
              <button
                className="mv-btn text-xs px-3 py-1.5"
                style={{ border: "1px solid #c0392b", color: "#c0392b" }}
                disabled={deleting}
                onClick={handleDelete}
              >
                {deleting ? "Eliminando..." : "Eliminar"}
              </button>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <button
              className="mv-btn mv-btn-secondary text-xs px-3 py-1.5"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
            >
              Cancelar
            </button>
            <button className="mv-btn mv-btn-primary text-xs px-3 py-1.5" disabled={saving} onClick={handleSave}>
              {saving ? "Guardando..." : "Guardar"}
            </button>
          </div>
        )}
      </div>

      <AnulacionCaso
        casoId={caso.id}
        estado={caso.estado}
        anulado={caso.anulado}
        motivo={caso.anulado_motivo}
        anuladoAt={caso.anulado_at}
        soloLectura={soloLectura}
        esAdministrador={esAdministrador}
        mobile
      />

      <SeguimientoProductor
        casoId={caso.id}
        productorContacto={caso.productor_contacto}
        anulado={caso.anulado}
        soloLectura={soloLectura}
        mobile
      />

      {error && (
        <div
          className="mb-4 text-sm rounded-md p-3"
          style={{ color: "var(--mv-accent-700)", background: "var(--mv-accent-100)" }}
        >
          {error}
        </div>
      )}

      <div className="flex flex-col gap-4">
        <MobileSection title="Datos del caso">
          <Row label="N° de siniestro">
            {editing ? (
              <input className="mv-input" value={form.numero_siniestro} onChange={(e) => update("numero_siniestro", e.target.value)} />
            ) : (
              caso.numero_siniestro
            )}
          </Row>
          <Row label="N° de póliza">
            {editing ? (
              <input className="mv-input" value={form.numero_poliza} onChange={(e) => update("numero_poliza", e.target.value)} />
            ) : (
              caso.numero_poliza || "—"
            )}
          </Row>
          <Row label="Aseguradora">
            {editing ? (
              <select className="mv-input" value={form.aseguradora_id} onChange={(e) => update("aseguradora_id", e.target.value)}>
                {aseguradoras.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nombre}
                  </option>
                ))}
              </select>
            ) : (
              caso.aseguradora?.nombre ?? "—"
            )}
          </Row>
          <Row label="Tipo de baja">
            {editing ? (
              <select className="mv-input" value={form.tipo_baja_id} onChange={(e) => update("tipo_baja_id", e.target.value)}>
                <option value="">Sin definir</option>
                {tiposBaja.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nombre}
                  </option>
                ))}
              </select>
            ) : (
              caso.tipo_baja?.nombre ?? "—"
            )}
          </Row>
          <Row label="Responsable">
            {editing ? (
              <select className="mv-input" value={form.responsable_id} onChange={(e) => update("responsable_id", e.target.value)}>
                <option value="">Sin asignar</option>
                {usuarios.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre}
                  </option>
                ))}
              </select>
            ) : (
              caso.responsable?.nombre ?? "—"
            )}
          </Row>
          <Row label="Nombre de productor">
            {editing ? (
              <input className="mv-input" value={form.productor_nombre} onChange={(e) => update("productor_nombre", e.target.value)} />
            ) : (
              caso.productor_nombre || "—"
            )}
          </Row>
          <Row label="Contacto de productor">
            {editing ? (
              <input className="mv-input" value={form.productor_contacto} onChange={(e) => update("productor_contacto", e.target.value)} />
            ) : (
              caso.productor_contacto || "—"
            )}
          </Row>
          <Row label="Trámitador de la Cía">
            {editing ? (
              <TramitadorSelect
                aseguradoraId={form.aseguradora_id}
                tramitadores={tramitadores}
                value={form.tramitador_id}
                onChange={(t) => {
                  update("tramitador_id", t?.id ?? "");
                  update("tramitador_nombre", t?.nombre ?? "");
                  update("tramitador_email", t?.email ?? "");
                }}
              />
            ) : (
              caso.tramitador_nombre || "—"
            )}
          </Row>
          <Row label="Email del trámitador">
            {caso.tramitador_email || "—"}
          </Row>
          <Row label="Proveedor de reposición" last>
            {editing ? (
              <select
                className="input"
                value={form.proveedor_reposicion_id}
                onChange={(e) => update("proveedor_reposicion_id", e.target.value)}
              >
                <option value="">Sin proveedor de reposición</option>
                {proveedoresReposicion.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
              </select>
            ) : (
              proveedoresReposicion.find((p) => p.id === caso.proveedor_reposicion_id)?.nombre || "—"
            )}
          </Row>
        </MobileSection>

        <MobileSection title="Trámite">
          <Row label="Rama">
            {editing ? (
              <select className="mv-input" value={form.rama} onChange={(e) => update("rama", e.target.value)}>
                <option value="">Sin definir</option>
                {RAMAS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            ) : (
              RAMAS.find((r) => r.value === caso.rama)?.label ?? "—"
            )}
          </Row>
          <Row label="Tipo de trámite">
            {editing ? (
              <select className="mv-input" value={form.tipo_tramite} onChange={(e) => update("tipo_tramite", e.target.value)}>
                <option value="">Sin definir</option>
                <option value="fisica">Física</option>
                <option value="digital">Digital</option>
              </select>
            ) : caso.tipo_tramite === "fisica" ? (
              "Física"
            ) : caso.tipo_tramite === "digital" ? (
              "Digital"
            ) : (
              "—"
            )}
          </Row>
          <Row label="Registro automotor">
            {editing ? (
              <select className="mv-input" value={form.registro_id} onChange={(e) => update("registro_id", e.target.value)}>
                <option value="">Sin asignar</option>
                {registrosPorProvincia.map(([provincia, regs]) => (
                  <optgroup key={provincia} label={provincia}>
                    {regs.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.numero}
                        {r.seccional ? ` (${r.seccional})` : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            ) : caso.registro ? (
              `${caso.registro.numero}${caso.registro.seccional ? ` (${caso.registro.seccional})` : ""}`
            ) : (
              "—"
            )}
          </Row>
          <Row label="Ingreso">{new Date(caso.fecha_ingreso + "T00:00:00").toLocaleDateString("es-AR")}</Row>
          <Row label="Cierre" last>
            {editing ? (
              <input type="date" className="mv-input" value={form.fecha_cierre} onChange={(e) => update("fecha_cierre", e.target.value)} />
            ) : caso.fecha_cierre ? (
              new Date(caso.fecha_cierre + "T00:00:00").toLocaleDateString("es-AR")
            ) : (
              "—"
            )}
          </Row>
        </MobileSection>

        <MobileSection title="Asegurado / titular">
          <Row label="Nombre y apellido">
            {editing ? (
              <input className="mv-input" value={form.asegurado_nombre} onChange={(e) => update("asegurado_nombre", e.target.value)} />
            ) : (
              caso.asegurado?.nombre || "—"
            )}
          </Row>
          <Row label="DNI">
            {editing ? (
              <input className="mv-input" value={form.asegurado_dni} onChange={(e) => update("asegurado_dni", e.target.value)} />
            ) : (
              caso.asegurado?.dni || "—"
            )}
          </Row>
          <Row label="Teléfono">
            {editing ? (
              <input className="mv-input" value={form.asegurado_telefono} onChange={(e) => update("asegurado_telefono", e.target.value)} />
            ) : (
              caso.asegurado?.telefono || "—"
            )}
          </Row>
          <Row label="Email">
            {editing ? (
              <input type="email" className="mv-input" value={form.asegurado_email} onChange={(e) => update("asegurado_email", e.target.value)} />
            ) : (
              caso.asegurado?.email || "—"
            )}
          </Row>
          <Row label="Dirección">
            {editing ? (
              <input className="mv-input" value={form.asegurado_direccion} onChange={(e) => update("asegurado_direccion", e.target.value)} />
            ) : (
              caso.asegurado?.direccion || "—"
            )}
          </Row>
          <Row label="Entre calles">
            {editing ? (
              <input
                className="mv-input"
                value={form.asegurado_entre_calles}
                onChange={(e) => update("asegurado_entre_calles", e.target.value)}
              />
            ) : (
              caso.asegurado?.entre_calles || "—"
            )}
          </Row>
          <Row label="Localidad">
            {editing ? (
              <input
                className="mv-input"
                value={form.asegurado_localidad}
                onChange={(e) => update("asegurado_localidad", e.target.value)}
              />
            ) : (
              caso.asegurado?.localidad || "—"
            )}
          </Row>
          <Row label="Partido">
            {editing ? (
              <input className="mv-input" value={form.asegurado_partido} onChange={(e) => update("asegurado_partido", e.target.value)} />
            ) : (
              caso.asegurado?.partido || "—"
            )}
          </Row>
          <Row label="Provincia" last>
            {editing ? (
              <input
                className="mv-input"
                value={form.asegurado_provincia}
                onChange={(e) => update("asegurado_provincia", e.target.value)}
              />
            ) : (
              caso.asegurado?.provincia || "—"
            )}
          </Row>
        </MobileSection>

        <MobileSection title="Vehículo">
          <Row label="Dominio">
            {editing ? (
              <input className="mv-input uppercase" value={form.vehiculo_dominio} onChange={(e) => update("vehiculo_dominio", e.target.value)} />
            ) : (
              caso.vehiculo?.dominio || "—"
            )}
          </Row>
          <Row label="Marca / modelo">
            {editing ? (
              <div className="flex gap-2">
                <input className="mv-input" value={form.vehiculo_marca} onChange={(e) => update("vehiculo_marca", e.target.value)} />
                <input className="mv-input" value={form.vehiculo_modelo} onChange={(e) => update("vehiculo_modelo", e.target.value)} />
              </div>
            ) : (
              [caso.vehiculo?.marca, caso.vehiculo?.modelo].filter(Boolean).join(" ") || "—"
            )}
          </Row>
          <Row label="Año">
            {editing ? (
              <input
                type="number"
                className="mv-input"
                value={form.vehiculo_anio}
                onChange={(e) => update("vehiculo_anio", e.target.value)}
              />
            ) : (
              caso.vehiculo?.anio || "—"
            )}
          </Row>
          <Row label="Tipo de unidad">
            {editing ? (
              <select className="mv-input" value={form.vehiculo_tipo} onChange={(e) => update("vehiculo_tipo", e.target.value)}>
                <option value="">Sin elegir</option>
                {TIPOS_VEHICULO.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            ) : (
              caso.vehiculo?.tipo_vehiculo ?? "Sin cargar"
            )}
          </Row>
          <Row label="Desarmadero" last={!(!soloLectura && !editing && caso.desarmadero_id)}>
            {caso.desarmadero?.nombre ?? "—"}
          </Row>

          {!soloLectura && !editing && caso.desarmadero_id && (
            <div className="pt-3 pb-1 text-sm space-y-2">
              <div style={{ color: "var(--mv-neutral-700)" }}>
                Enlace para que {caso.desarmadero?.nombre} vea el estado del trámite, sin
                necesitar cuenta:
              </div>
              <div className="text-xs break-all" style={{ fontFamily: "ui-monospace, monospace", color: "var(--mv-neutral-800)" }}>
                {enlaceDesarmadero || "Generando..."}
              </div>
              <div className="flex gap-2 flex-wrap">
                <button type="button" className="mv-btn mv-btn-secondary text-xs px-3 py-1.5" onClick={copiarMensajeDesarmadero}>
                  {copiadoDesarmadero ? "¡Copiado!" : "Copiar mensaje"}
                </button>
                <button type="button" className="mv-btn mv-btn-secondary text-xs px-3 py-1.5" onClick={copiarMensajeDocumentacionLista}>
                  {copiadoDocumentacion ? "¡Copiado!" : etiquetaAvisoDocumentacion}
                </button>
                <button
                  type="button"
                  className="mv-btn mv-btn-secondary text-xs px-3 py-1.5"
                  disabled={regenerandoDesarmadero}
                  onClick={regenerarEnlaceDesarmadero}
                >
                  {regenerandoDesarmadero ? "Regenerando..." : "Regenerar enlace"}
                </button>
              </div>
            </div>
          )}
        </MobileSection>

        <MobileSection title="Gestor de campo">
          <Row label="Gestor asignado" last={!(!soloLectura && !editing && caso.gestor_id)}>
            {editing ? (
              <select className="mv-input" value={form.gestor_id} onChange={(e) => update("gestor_id", e.target.value)}>
                <option value="">Sin asignar</option>
                {gestores.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nombre}
                  </option>
                ))}
              </select>
            ) : (
              caso.gestor?.nombre ?? "—"
            )}
          </Row>

          {!soloLectura && !editing && caso.gestor_id && (
            <div className="pt-3 pb-1 text-sm space-y-2">
              <div style={{ color: "var(--mv-neutral-700)" }}>
                Enlace para que {caso.gestor?.nombre} vea los datos del caso, sin necesitar cuenta:
              </div>
              <div className="text-xs break-all" style={{ fontFamily: "ui-monospace, monospace", color: "var(--mv-neutral-800)" }}>
                {enlaceGestor || "Generando..."}
              </div>
              <div className="flex gap-2 flex-wrap">
                <button type="button" className="mv-btn mv-btn-secondary text-xs px-3 py-1.5" onClick={copiarMensajeGestor}>
                  {copiado ? "¡Copiado!" : "Copiar mensaje"}
                </button>
                <button
                  type="button"
                  className="mv-btn mv-btn-secondary text-xs px-3 py-1.5"
                  disabled={regenerando}
                  onClick={regenerarEnlaceGestor}
                >
                  {regenerando ? "Regenerando..." : "Regenerar enlace"}
                </button>
              </div>
            </div>
          )}

          {notificarGestor && (
            <div className="pt-3">
              <SelectorNotificacion
                casoId={caso.id}
                caso={notificarGestor}
                tipo="gestor_asignado"
                onClose={() => setNotificarGestor(null)}
              />
            </div>
          )}
        </MobileSection>

        <MobileSection title="Datos económicos">
          <Row label="Suma asegurada">
            {editing ? (
              <input
                type="number"
                step="0.01"
                className="mv-input"
                value={form.suma_asegurada}
                onChange={(e) => update("suma_asegurada", Number(e.target.value))}
              />
            ) : (
              formatCurrency(caso.suma_asegurada)
            )}
          </Row>
          <Row label="Valor InfoAuto">
            {editing ? (
              <input
                type="number"
                step="0.01"
                className="mv-input"
                value={form.valor_infoauto}
                onChange={(e) => update("valor_infoauto", Number(e.target.value))}
              />
            ) : (
              formatCurrency(caso.valor_infoauto)
            )}
          </Row>
          <Row label="Deuda patentes">
            {editing ? (
              <input
                type="number"
                step="0.01"
                className="mv-input"
                value={form.deuda_patentes}
                onChange={(e) => update("deuda_patentes", Number(e.target.value))}
              />
            ) : (
              formatCurrency(caso.deuda_patentes)
            )}
          </Row>
          <Row label="Deuda multas" last>
            {editing ? (
              <input
                type="number"
                step="0.01"
                className="mv-input"
                value={form.deuda_multas}
                onChange={(e) => update("deuda_multas", Number(e.target.value))}
              />
            ) : (
              formatCurrency(caso.deuda_multas)
            )}
          </Row>
        </MobileSection>

        {!soloLectura && (
          <MobileSection title="Observaciones del caso">
            <div className="py-2.5">
              {editing ? (
                <textarea
                  className="mv-input"
                  rows={4}
                  value={form.observaciones}
                  onChange={(e) => update("observaciones", e.target.value)}
                />
              ) : caso.observaciones ? (
                <p className="text-[13.5px] whitespace-pre-wrap break-words">{caso.observaciones}</p>
              ) : (
                <p className="text-[13px]" style={{ color: "var(--mv-neutral-500)" }}>
                  Sin observaciones. Usá Editar para cargar una.
                </p>
              )}
            </div>
          </MobileSection>
        )}

        {!editing && (
          <div className="flex gap-2.5">
            <a href={`tel:${caso.asegurado?.telefono ?? ""}`} className="mv-btn mv-btn-primary flex-1 py-3">
              Llamar al asegurado
            </a>
            {!soloLectura && (
              <button
                type="button"
                disabled={descargandoAutorizacion}
                onClick={descargarAutorizacion}
                className="mv-btn mv-btn-secondary flex-1 py-3 disabled:opacity-50"
              >
                {descargandoAutorizacion ? "Generando..." : "Autorización .pdf"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function MobileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mv-card px-3.5">
      <h3 className="mv-heading text-[15px] pt-3.5 pb-1">{title}</h3>
      <div>{children}</div>
    </div>
  );
}

function Row({
  label,
  children,
  last
}: {
  label: string;
  children: React.ReactNode;
  last?: boolean;
}) {
  return (
    <div
      className="flex items-start justify-between gap-3.5 py-2.5"
      style={{ borderBottom: last ? "none" : "1px solid var(--mv-divider)" }}
    >
      <span className="mv-label shrink-0 pt-0.5">{label}</span>
      <span
        className="text-[13.5px] text-right flex-1 min-w-0"
        style={{ color: "var(--mv-text)", overflowWrap: "anywhere", wordBreak: "break-word" }}
      >
        {children}
      </span>
    </div>
  );
}
