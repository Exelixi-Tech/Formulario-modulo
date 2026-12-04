/**
 * Regla de negocio de personas (vida, AP, salud, funerario, viajero): solo el tomador puede ser
 * persona jurídica (J/G/C); titular y asegurados son V, E o P (pasaporte). Sin dependencias.
 */

export const TITULAR_ASEGURADO_NATURAL_MSG =
  'El titular y los asegurados deben ser persona natural (V, E o pasaporte). El RIF jurídico (J/G/C) solo aplica al tomador';

function tipo(tipoDoc?: string): string {
  return String(tipoDoc ?? '').trim().toUpperCase().charAt(0);
}

/** Tipo de documento permitido para titular y asegurados: V, E o P (vacío = V). */
export function esTipoDocPersonaNatural(tipoDoc?: string): boolean {
  return ['V', 'E', 'P'].includes(tipo(tipoDoc) || 'V');
}

/** Error si el titular/asegurado es J/G/C por tipo o por la letra del número («J-15678901»). */
export function validateTitularAseguradoNatural(
  tipoDoc?: string,
  identificacion?: string,
): string | undefined {
  const t = tipo(tipoDoc);
  if (['J', 'G', 'C'].includes(t)) return TITULAR_ASEGURADO_NATURAL_MSG;
  if (t !== 'P' && /^\s*[JGC]\s*-?\s*\d/i.test(String(identificacion ?? ''))) {
    return TITULAR_ASEGURADO_NATURAL_MSG;
  }
  return undefined;
}
