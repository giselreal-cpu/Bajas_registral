// Cuentas de una factura con notas de crédito. Una nota de crédito NO es plata
// que entra: achica lo que corresponde cobrar. Si la factura ya estaba cobrada,
// lo cobrado de más hay que reintegrárselo al cliente y deja de ser ingreso.
//
// Funciones puras (se usan en pantalla y en el servidor).

const r2 = (n: number) => Math.round(n * 100) / 100;

// Plata cobrada de más por efecto de las notas de crédito: se le debe al cliente.
export function aReintegrar(total: number, cobrado: number, notas: number): number {
  if (notas <= 0) return 0;
  return r2(Math.max(cobrado - Math.max(total - notas, 0), 0));
}

// Lo cobrado que de verdad queda como ingreso.
export function netoCobrado(total: number, cobrado: number, notas: number): number {
  return r2(cobrado - aReintegrar(total, cobrado, notas));
}
