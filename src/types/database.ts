export type Estado =
  | "iniciado"
  | "informes_solicitados"
  | "en_verificacion"
  | "autorizacion_traslado"
  | "desarmadero_asignado"
  | "traslado_realizado"
  | "baja_en_tramite"
  | "gestor_asignado"
  | "presentado_en_registro"
  | "documentacion_enviada"
  | "baja_patentes_pendiente"
  | "cierre_pendiente"
  | "cerrado";

export const ESTADOS: { value: Estado; label: string }[] = [
  { value: "iniciado", label: "Iniciado" },
  { value: "informes_solicitados", label: "Informes solicitados" },
  { value: "en_verificacion", label: "En verificación" },
  { value: "autorizacion_traslado", label: "Autorización de traslado" },
  { value: "desarmadero_asignado", label: "Desarmadero asignado" },
  { value: "traslado_realizado", label: "Traslado realizado" },
  { value: "baja_en_tramite", label: "Formulario de baja presentado" },
  { value: "gestor_asignado", label: "Gestor Asignado" },
  { value: "presentado_en_registro", label: "Presentado en el registro" },
  { value: "documentacion_enviada", label: "Documentación enviada a la Cía" },
  { value: "baja_patentes_pendiente", label: "Baja de Patentes Pendiente" },
  { value: "cierre_pendiente", label: "Cierre de Caso Pendiente" },
  { value: "cerrado", label: "Cerrado" }
];

export type Rama =
  | "normal"
  | "denuncia_robo"
  | "sucesion"
  | "inhibido_embargado"
  | "prendado"
  | "denuncia_venta"
  | "baja_04c";

export const RAMAS: { value: Rama; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "denuncia_robo", label: "Denuncia de robo" },
  { value: "sucesion", label: "Sucesión" },
  { value: "inhibido_embargado", label: "Inhibido / embargado" },
  { value: "prendado", label: "Prendado" },
  { value: "denuncia_venta", label: "Denuncia de venta" },
  { value: "baja_04c", label: "Baja 04C" }
];

export type TipoTramite = "fisica" | "digital";

export interface Aseguradora {
  id: string;
  nombre: string;
  cuit: string | null;
  contacto: string | null;
  email: string | null;
  telefono: string | null;
  logo_path: string | null;
}

export type BaseCalculoCompania = "valor_infoauto" | "suma_asegurada";

export interface ComercialAseguradora {
  id: string;
  aseguradora_id: string;
  porcentaje_desarmadero: number | null;
  porcentaje_compania: number | null;
  base_calculo_compania: BaseCalculoCompania | null;
}

export interface Asegurado {
  id: string;
  nombre: string;
  dni: string | null;
  telefono: string | null;
  email: string | null;
  direccion: string | null;
  localidad: string | null;
  provincia: string | null;
  entre_calles: string | null;
  partido: string | null;
}

export type TipoVehiculo = "Auto/Sedán" | "Pickup" | "SUV/Furgón" | "Camión" | "Moto";

export const TIPOS_VEHICULO: TipoVehiculo[] = ["Auto/Sedán", "Pickup", "SUV/Furgón", "Camión", "Moto"];

export interface Vehiculo {
  id: string;
  dominio: string;
  marca: string | null;
  modelo: string | null;
  anio: number | null;
  chasis: string | null;
  motor: string | null;
  tipo_vehiculo: TipoVehiculo | null;
}

export interface Desarmadero {
  id: string;
  nombre: string;
  cuit: string | null;
  contacto: string | null;
  direccion: string | null;
  provincia: string | null;
  token_acceso: string | null;
  // "activo" | "inactivo": un desarmadero inactivo no se ofrece al asignar.
  estado?: string | null;
}

export interface RegistroAutomotor {
  id: string;
  numero: string;
  seccional: string | null;
  provincia: string | null;
  tipo: "automotor" | "motovehiculo";
}

export interface TipoBaja {
  id: string;
  nombre: string;
  descripcion: string | null;
}

export interface Gestor {
  id: string;
  nombre: string;
  contacto: string | null;
  direccion: string | null;
  email: string | null;
  zona_cobertura: string | null;
  token_acceso: string;
}

export type RolUsuario = "operador" | "administrador" | "compania";

export const ROLES: { value: RolUsuario; label: string }[] = [
  { value: "operador", label: "Operador" },
  { value: "administrador", label: "Administrador" },
  { value: "compania", label: "Compañía" }
];

export interface Usuario {
  id: string;
  nombre: string;
  email: string | null;
  auth_user_id: string | null;
  rol: RolUsuario;
  aseguradora_id: string | null;
}

export interface Caso {
  id: string;
  numero_caso: number;
  numero_siniestro: string;
  numero_poliza: string | null;
  item_poliza: string | null;
  aseguradora_id: string;
  asegurado_id: string;
  vehiculo_id: string;
  desarmadero_id: string | null;
  registro_id: string | null;
  tipo_baja_id: string | null;
  responsable_id: string | null;
  gestor_id: string | null;
  token_gestor: string;
  token_desarmadero: string;
  estado: Estado;
  rama: Rama | null;
  tipo_tramite: TipoTramite | null;
  fecha_ingreso: string;
  fecha_cierre: string | null;
  deuda_patentes: number | null;
  deuda_multas: number | null;
  observaciones: string | null;
  tercero_nombre: string | null;
  tercero_dni: string | null;
  tercero_contacto: string | null;
  suma_asegurada: number | null;
  valor_infoauto: number | null;
  productor_nombre: string | null;
  productor_contacto: string | null;
  tramitador_nombre: string | null;
  tramitador_email: string | null;
  tramitador_id: string | null;
  // Proveedor que gestiona la reposición de la unidad (opcional).
  proveedor_reposicion_id?: string | null;
  // Caso anulado (no avanzó): conserva todo, queda el motivo.
  anulado?: boolean;
  anulado_motivo?: string | null;
  anulado_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Tramitador {
  id: string;
  nombre: string;
  email: string | null;
  aseguradora_id: string | null;
}

export interface ProveedorReposicion {
  id: string;
  nombre: string;
  // Mails de contacto separados por coma (puede tener más de uno).
  emails: string | null;
  telefono: string | null;
}

// Caso con los catálogos relacionados ya resueltos (para la vista de detalle/listado)
export interface CasoConRelaciones extends Caso {
  proveedor_reposicion?: ProveedorReposicion | null;
  aseguradora: Aseguradora | null;
  asegurado: Asegurado | null;
  vehiculo: Vehiculo | null;
  desarmadero: Desarmadero | null;
  registro: RegistroAutomotor | null;
  tipo_baja: TipoBaja | null;
  responsable: Usuario | null;
  gestor: Gestor | null;
}

export interface BitacoraEvento {
  id: string;
  caso_id: string;
  tipo_evento: string;
  observacion: string | null;
  es_interna: boolean;
  completado: boolean;
  fecha_inicio: string;
  fecha_fin: string | null;
  gruero_nombre: string | null;
  gruero_contacto: string | null;
  // Localidad donde está la unidad a trasladar (evento "Traslado").
  traslado_localidad?: string | null;
  token_gruero: string;
  formulario_baja_nombre: string | null;
  formulario_baja_contacto: string | null;
  token_formulario_baja: string;
  desarmadero_id: string | null;
  creado_por: string | null;
  excepcion_financiera: boolean;
  motivo_excepcion: string | null;
  created_at: string;
}

export type CategoriaDocumento =
  | "imagen_dominio"
  | "documento_compania"
  | "turno_registro"
  | "observaciones_gestor"
  | "recibos_gestor"
  | "otros_gestor"
  | "formulario_baja"
  | "comprobante_gasto"
  | "anexo04_rudac"
  | "multa_desarmadero"
  | "patente_desarmadero"
  | "otro_desarmadero";

export const CATEGORIAS_GESTOR: { value: CategoriaDocumento; label: string }[] = [
  { value: "turno_registro", label: "Turno en Registro" },
  { value: "observaciones_gestor", label: "Observaciones" },
  { value: "recibos_gestor", label: "Recibos" },
  { value: "otros_gestor", label: "Otros" }
];

export const CATEGORIAS_DESARMADERO: { value: CategoriaDocumento; label: string }[] = [
  { value: "imagen_dominio", label: "Fotos" },
  { value: "multa_desarmadero", label: "Multas" },
  { value: "patente_desarmadero", label: "Patentes" },
  { value: "otro_desarmadero", label: "Otros" }
];

export interface Documento {
  id: string;
  caso_id: string;
  categoria: CategoriaDocumento;
  nombre: string;
  url: string;
  url_firmada?: string;
  created_at: string;
}

export interface HistorialCambio {
  id: string;
  caso_id: string;
  usuario_id: string | null;
  tipo_cambio: string;
  detalle: string | null;
  created_at: string;
  usuario: { nombre: string } | null;
}

// ==========================================================
// Módulo financiero (rentabilidad / facturación interna)
// ==========================================================

export type TipoMovimiento = "ingreso" | "egreso";

// Tipo de cuenta contable: para las cuentas de Resultados (las únicas que
// se pueden imputar en un movimiento de caso) es "ingreso"/"egreso", igual
// que TipoMovimiento; "activo"/"pasivo"/"pn" y el nodo raíz "resultado" son
// del plan de cuentas completo (Activo/Pasivo/Patrimonio Neto), que hoy
// solo se importa como catálogo de referencia — no se imputan movimientos
// contra ellas todavía (eso requeriría partida doble, fuera de alcance).
export type TipoCuentaContable = "activo" | "pasivo" | "pn" | "resultado" | TipoMovimiento;

export type TipoCaja = "efectivo" | "banco" | "billetera" | "fondo_fijo" | "financiera" | "custodia";

export const TIPOS_CAJA: { value: TipoCaja; label: string }[] = [
  { value: "efectivo", label: "Efectivo" },
  { value: "banco", label: "Cuenta bancaria" },
  { value: "billetera", label: "Billetera virtual" },
  { value: "fondo_fijo", label: "Fondo fijo" },
  { value: "financiera", label: "Financiera" },
  { value: "custodia", label: "Caja de seguridad / custodia" }
];

export type Moneda = "ARS" | "USD";

export const MONEDAS: { value: Moneda; label: string }[] = [
  { value: "ARS", label: "Pesos (ARS)" },
  { value: "USD", label: "Dólares (USD)" }
];

export interface Caja {
  id: string;
  nombre: string;
  tipo: TipoCaja;
  moneda: Moneda;
  saldo_inicial: number;
  activa: boolean;
  created_at: string;
}

export interface CuentaContable {
  id: string;
  codigo: string;
  codigo_padre: string | null;
  nombre: string;
  tipo: TipoCuentaContable;
  imputable: boolean;
  created_at: string;
}

export interface ConceptoMovimiento {
  id: string;
  nombre: string;
  tipo: TipoMovimiento;
  cuenta_contable_id: string | null;
  cuenta_contable?: CuentaContable | null;
}

export interface MovimientoCaso {
  factura_a?: boolean;
  // Solo "Pago a la compañía": si la compañía ya mandó su factura.
  factura_compania_recibida?: boolean;
  factura_compania_numero?: string | null;
  factura_compania_fecha?: string | null;
  id: string;
  caso_id: string;
  concepto_id: string;
  monto: number;
  fecha: string;
  observacion: string | null;
  factura_id: string | null;
  pagado: boolean;
  caja_id: string | null;
  cuenta_contable_id: string | null;
  documento_id: string | null;
  aprobado: boolean;
  moneda: Moneda;
  anulado: boolean;
  anulado_motivo: string | null;
  anulado_at: string | null;
  anulado_por: string | null;
  creado_por: string | null;
  created_at: string;
  concepto: ConceptoMovimiento | null;
  caja?: Caja | null;
  cuenta_contable?: CuentaContable | null;
}

// Ingresos/egresos que no son de un caso puntual (sueldos, hosting,
// alquiler, etc.) — ver 0043_movimientos_generales.sql. Comparte cajas y
// cuentas_contables con MovimientoCaso, pero no tiene caso_id ni concepto
// (la clasificación es directamente por cuenta contable).
export interface MovimientoGeneral {
  id: string;
  fecha: string;
  descripcion: string;
  tipo: TipoMovimiento;
  monto: number;
  caja_id: string | null;
  cuenta_contable_id: string | null;
  moneda: Moneda;
  anulado: boolean;
  anulado_motivo: string | null;
  anulado_at: string | null;
  anulado_por: string | null;
  creado_por: string | null;
  created_at: string;
  caja?: Caja | null;
  cuenta_contable?: CuentaContable | null;
}

export type TipoReceptor = "compania" | "desarmadero";
export type EstadoFactura = "pendiente" | "cobrado_parcial" | "cobrado_total";

export const ESTADOS_FACTURA: { value: EstadoFactura; label: string }[] = [
  { value: "pendiente", label: "Pendiente" },
  { value: "cobrado_parcial", label: "Cobrado parcial" },
  { value: "cobrado_total", label: "Cobrado total" }
];

export interface Factura {
  id: string;
  numero_factura: number;
  caso_id: string;
  tipo_receptor: TipoReceptor;
  receptor_id: string;
  monto_total: number;
  estado: EstadoFactura;
  fecha_emision: string;
  fecha_vencimiento: string | null;
  forma_pago: string | null;
  created_at: string;
  receptor_nombre?: string;
  cobros?: Cobro[];
  notas_credito?: NotaCredito[];
  cuentas_pago?: FacturaCuentaPago[];
}

export interface FacturaCuentaPago {
  id: string;
  factura_id: string;
  cuenta_bancaria: string;
  monto: number;
  created_at: string;
}

export interface Cobro {
  id: string;
  factura_id: string;
  monto: number;
  fecha: string;
  medio_pago: string | null;
  observacion: string | null;
  anticipo_id: string | null;
  caja_id: string | null;
  cuenta_contable_id: string | null;
  moneda: Moneda;
  anulado: boolean;
  anulado_motivo: string | null;
  anulado_at: string | null;
  anulado_por: string | null;
  created_at: string;
  caja?: Caja | null;
  cuenta_contable?: CuentaContable | null;
}

export interface NotaCredito {
  id: string;
  factura_id: string;
  monto: number;
  motivo: string;
  fecha: string;
  anulado: boolean;
  anulado_motivo: string | null;
  anulado_at: string | null;
  anulado_por: string | null;
  creado_por: string | null;
  created_at: string;
}

export interface Anticipo {
  id: string;
  // Saldo a favor generado por una nota de crédito sobre esa factura (0080).
  factura_origen_id?: string | null;
  tipo_receptor: TipoReceptor;
  receptor_id: string;
  monto: number;
  saldo_disponible: number;
  fecha: string;
  observacion: string | null;
  caja_id: string | null;
  cuenta_contable_id: string | null;
  moneda: Moneda;
  creado_por: string | null;
  created_at: string;
  caja?: Caja | null;
  cuenta_contable?: CuentaContable | null;
}

// Mes cerrado (formato "AAAA-MM") — ver 0051_cierres_mensuales.sql.
export interface CierreMensual {
  id: string;
  mes: string;
  cerrado_por: string | null;
  cerrado_at: string;
  cerrado_por_usuario?: { nombre: string } | null;
}

// Presupuesto por cuenta contable y mes — ver 0053_presupuestos.sql.
export interface Presupuesto {
  id: string;
  cuenta_contable_id: string;
  mes: string;
  monto: number;
  creado_por: string | null;
  created_at: string;
  cuenta_contable?: CuentaContable | null;
}

export interface EncuestaSatisfaccion {
  id: string;
  caso_id: string;
  token: string;
  calificacion_contacto: number | null;
  calificacion_traslado: number | null;
  calificacion_gestoria: number | null;
  comentario: string | null;
  respondida: boolean;
  respondida_at: string | null;
  ultimo_contacto_at: string;
  created_at: string;
}
