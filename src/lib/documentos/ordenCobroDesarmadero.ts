import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export interface DatosOrdenCobro {
  numeroFactura: number;
  numeroSiniestro: string;
  fechaEmision: string;
  fechaVencimiento: string | null;
  formaPago: string | null;
  desarmaderoNombre: string;
  tipoBajaNombre: string | null;
  vehiculoDominio: string;
  vehiculoMarca: string | null;
  vehiculoModelo: string | null;
  vehiculoAnio: number | null;
  servicios: { concepto: string; monto: number }[];
  valorMercado: number | null;
  valorOtros: number;
  total: number;
  cuentasPago: { cuenta_bancaria: string; monto: number }[];
}

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN_X = 67.5;
const MARGIN_TOP = 72;
const MARGIN_BOTTOM = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

function formatearFecha(fecha: string | null): string {
  if (!fecha) return "—";
  const [anio, mes, dia] = fecha.split("-");
  return `${dia}/${mes}/${anio}`;
}

function formatearMoneda(valor: number | null): string {
  if (valor === null) return "—";
  return valor.toLocaleString("es-AR", { style: "currency", currency: "ARS" });
}

// Las cuentas bancarias se cargan como texto libre y pueden ser largas
// (CBU + CUIT + titular + banco en una sola línea) — se parten para
// que no se corten fuera del margen de la página.
function partirEnLineas(
  texto: string,
  font: import("pdf-lib").PDFFont,
  size: number,
  anchoMaximo: number
): string[] {
  // Una "palabra" más ancha que la línea (un CBU, una URL) se corta por
  // caracteres para que tampoco se salga del margen.
  const palabras = texto.split(" ").flatMap((palabra) => {
    if (font.widthOfTextAtSize(palabra, size) <= anchoMaximo) return [palabra];
    const trozos: string[] = [];
    let trozo = "";
    for (const c of Array.from(palabra)) {
      if (trozo && font.widthOfTextAtSize(trozo + c, size) > anchoMaximo) {
        trozos.push(trozo);
        trozo = c;
      } else {
        trozo += c;
      }
    }
    if (trozo) trozos.push(trozo);
    return trozos;
  });
  const lineas: string[] = [];
  let actual = "";
  for (const palabra of palabras) {
    const candidata = actual ? `${actual} ${palabra}` : palabra;
    if (font.widthOfTextAtSize(candidata, size) > anchoMaximo && actual) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = candidata;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

// Documento corto (lista campo/valor + detalle de servicios), generado
// directo con pdf-lib, mismo criterio de fuentes que
// autorizacionRetiroPdf.ts. Con `asegurarEspacio` puede saltar de
// página si el detalle de servicios es largo, aunque en la práctica
// suele entrar en una sola.
export async function generarOrdenCobroDesarmadero(datosOriginales: DatosOrdenCobro): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Los textos libres (cuenta bancaria, nombres, observaciones) suelen
  // llegar pegados desde Excel o un mail, con tabulaciones, saltos de línea
  // o símbolos que la fuente estándar del PDF no sabe dibujar — y pdf-lib
  // corta con error en vez de omitirlos (daba HTTP 500 al descargar la
  // orden). Se normalizan antes de dibujar.
  const caracteresSoportados = new Set(regular.getCharacterSet());
  const sanear = (texto: string): string =>
    Array.from(texto.replace(/[\r\n\t]+/g, " "))
      .map((c) => (caracteresSoportados.has(c.codePointAt(0)!) ? c : c === "\u00a0" ? " " : "?"))
      .join("")
      .replace(/ {2,}/g, " ")
      .trim();
  const saneadoOpcional = (t: string | null) => (t === null ? null : sanear(t));
  const datos: DatosOrdenCobro = {
    ...datosOriginales,
    numeroSiniestro: sanear(datosOriginales.numeroSiniestro),
    formaPago: saneadoOpcional(datosOriginales.formaPago),
    desarmaderoNombre: sanear(datosOriginales.desarmaderoNombre),
    tipoBajaNombre: saneadoOpcional(datosOriginales.tipoBajaNombre),
    vehiculoDominio: sanear(datosOriginales.vehiculoDominio),
    vehiculoMarca: saneadoOpcional(datosOriginales.vehiculoMarca),
    vehiculoModelo: saneadoOpcional(datosOriginales.vehiculoModelo),
    servicios: datosOriginales.servicios.map((sv) => ({ ...sv, concepto: sanear(sv.concepto) })),
    cuentasPago: datosOriginales.cuentasPago.map((c) => ({ ...c, cuenta_bancaria: sanear(c.cuenta_bancaria) }))
  };

  const TITLE_SIZE = 14;
  const LABEL_SIZE = 10;
  const LINE_HEIGHT = 22;
  // Interlineado de las líneas de continuación de un mismo valor largo.
  const LINE_WRAP = 13;
  const VALOR_X = 180;
  const ANCHO_VALOR = CONTENT_WIDTH - VALOR_X;

  let page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN_TOP;

  function asegurarEspacio(alturaNecesaria: number) {
    if (y - alturaNecesaria < MARGIN_BOTTOM) {
      page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN_TOP;
    }
  }

  // Etiqueta a la izquierda y valor a la derecha. Un valor largo (por
  // ejemplo el detalle de la forma de pago) se parte en varias líneas dentro
  // de la columna del valor, en vez de salirse de la página.
  function fila(etiqueta: string, valor: string, separadorAntes = false) {
    const lineas = partirEnLineas(valor, regular, LABEL_SIZE, ANCHO_VALOR);
    const alto = LINE_HEIGHT + (lineas.length - 1) * LINE_WRAP;
    asegurarEspacio(alto + (separadorAntes ? 10 : 0));
    if (separadorAntes) {
      page.drawLine({
        start: { x: MARGIN_X, y: y + 8 },
        end: { x: MARGIN_X + CONTENT_WIDTH, y: y + 8 },
        thickness: 0.5,
        color: rgb(0.8, 0.8, 0.8)
      });
      y -= 10;
    }
    page.drawText(etiqueta, { x: MARGIN_X, y, size: LABEL_SIZE, font: bold, color: rgb(0.2, 0.2, 0.2) });
    lineas.forEach((linea, i) => {
      page.drawText(linea, {
        x: MARGIN_X + VALOR_X,
        y: y - i * LINE_WRAP,
        size: LABEL_SIZE,
        font: regular,
        color: rgb(0, 0, 0)
      });
    });
    y -= alto;
  }

  page.drawText("Orden de cobro — Desarmadero", {
    x: MARGIN_X,
    y,
    size: TITLE_SIZE,
    font: bold,
    color: rgb(0, 0, 0)
  });
  y -= TITLE_SIZE + 6;
  page.drawText(`Factura N° ${datos.numeroFactura} · Siniestro N° ${datos.numeroSiniestro}`, {
    x: MARGIN_X,
    y,
    size: LABEL_SIZE,
    font: regular,
    color: rgb(0.35, 0.35, 0.35)
  });
  y -= LINE_HEIGHT + 10;

  fila("Fecha", formatearFecha(datos.fechaEmision));
  fila("Desarmadero", datos.desarmaderoNombre);
  fila("Tipo de baja", datos.tipoBajaNombre ?? "—");

  fila("Patente", datos.vehiculoDominio, true);
  fila("Marca", datos.vehiculoMarca ?? "—");
  fila("Modelo", datos.vehiculoModelo ?? "—");
  fila("Año", datos.vehiculoAnio ? String(datos.vehiculoAnio) : "—");

  // Detalle de servicios/movimientos que componen la factura — antes
  // solo se veía el agregado "Valor otros", sin decir qué se estaba
  // facturando en concreto.
  asegurarEspacio(LINE_HEIGHT + 10);
  page.drawLine({
    start: { x: MARGIN_X, y: y + 8 },
    end: { x: MARGIN_X + CONTENT_WIDTH, y: y + 8 },
    thickness: 0.5,
    color: rgb(0.8, 0.8, 0.8)
  });
  y -= 10;
  page.drawText("Servicios / movimientos facturados", {
    x: MARGIN_X,
    y,
    size: LABEL_SIZE,
    font: bold,
    color: rgb(0.2, 0.2, 0.2)
  });
  y -= LINE_HEIGHT;
  if (datos.servicios.length === 0) {
    asegurarEspacio(LINE_HEIGHT);
    page.drawText("Sin movimientos cargados.", {
      x: MARGIN_X,
      y,
      size: LABEL_SIZE,
      font: regular,
      color: rgb(0.4, 0.4, 0.4)
    });
    y -= LINE_HEIGHT;
  } else {
    for (const servicio of datos.servicios) {
      const montoTexto = formatearMoneda(servicio.monto);
      const anchoMonto = regular.widthOfTextAtSize(montoTexto, LABEL_SIZE);
      // El concepto se parte para no pisar el monto de la derecha.
      const lineasConcepto = partirEnLineas(servicio.concepto, regular, LABEL_SIZE, CONTENT_WIDTH - anchoMonto - 16);
      asegurarEspacio(LINE_HEIGHT + (lineasConcepto.length - 1) * LINE_WRAP);
      lineasConcepto.forEach((linea, i) => {
        page.drawText(linea, { x: MARGIN_X, y: y - i * LINE_WRAP, size: LABEL_SIZE, font: regular, color: rgb(0, 0, 0) });
      });
      page.drawText(montoTexto, {
        x: MARGIN_X + CONTENT_WIDTH - anchoMonto,
        y,
        size: LABEL_SIZE,
        font: regular,
        color: rgb(0, 0, 0)
      });
      y -= LINE_HEIGHT + (lineasConcepto.length - 1) * LINE_WRAP;
    }
  }

  fila("Valor InfoAuto", formatearMoneda(datos.valorMercado), true);
  fila("Valor otros", formatearMoneda(datos.valorOtros));
  fila("Total", formatearMoneda(datos.total));

  fila("Fecha de vencimiento", formatearFecha(datos.fechaVencimiento), true);
  fila("Forma de pago", datos.formaPago ?? "—");

  if (datos.cuentasPago.length > 0) {
    asegurarEspacio(LINE_HEIGHT + 10);
    page.drawLine({
      start: { x: MARGIN_X, y: y + 8 },
      end: { x: MARGIN_X + CONTENT_WIDTH, y: y + 8 },
      thickness: 0.5,
      color: rgb(0.8, 0.8, 0.8)
    });
    y -= 10;
    page.drawText("Cuenta(s) de pago", {
      x: MARGIN_X,
      y,
      size: LABEL_SIZE,
      font: bold,
      color: rgb(0.2, 0.2, 0.2)
    });
    y -= LINE_HEIGHT;
    for (const cuenta of datos.cuentasPago) {
      const texto = `Transferir ${formatearMoneda(cuenta.monto)} a: ${cuenta.cuenta_bancaria}`;
      for (const linea of partirEnLineas(texto, regular, LABEL_SIZE, CONTENT_WIDTH)) {
        asegurarEspacio(LINE_HEIGHT);
        page.drawText(linea, { x: MARGIN_X, y, size: LABEL_SIZE, font: regular, color: rgb(0, 0, 0) });
        y -= LINE_HEIGHT;
      }
    }
  }

  return Buffer.from(await doc.save());
}
