/**
 * Documento de compra-venta de un vehículo usado (iTop R-095526).
 *
 * Cuando el certificado sigue a nombre de quien vende, el OCR lee además el documento de compra-venta.
 * El comprador (a quien se le «da en venta pura y simple, perfecta e irrevocable») es el titular
 * asegurado propuesto, no el dueño que aparece en el certificado.
 */
import type { PersonData } from '../types';

/** Campos del comprador que devuelve el OCR en documents.compra_venta.ocr. */
export interface CompraVentaFields {
  nombreComprador?: string | null;
  apellidoComprador?: string | null;
  identificacionComprador?: string | null;
  tipoDocComprador?: string | null;
}

/** Comprador según el documento de compra-venta, con la forma de una persona del flujo. */
export function compradorDesdeCompraVenta(cv?: CompraVentaFields | null): Partial<PersonData> | null {
  const identificacion = String(cv?.identificacionComprador ?? '').replace(/\D/g, '');
  if (!identificacion) return null;
  const tipo = String(cv?.tipoDocComprador ?? '').trim().toUpperCase().charAt(0);
  return {
    identificacion,
    tipoDoc: ['V', 'E', 'J', 'P'].includes(tipo) ? tipo : 'V',
    nombre: String(cv?.nombreComprador ?? '').trim(),
    apellido: String(cv?.apellidoComprador ?? '').trim(),
    fechaNac: '',
  };
}
