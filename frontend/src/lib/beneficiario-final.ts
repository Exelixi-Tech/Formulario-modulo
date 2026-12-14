/**
 * Beneficiario final (BF) de tomadores/titulares jurídicos tipo J (no G ni C), como SysIP.
 * Contrato único con nest-api: campo `beneficiario_final` (y `beneficiario_final_titular` en RCV).
 * Sin imports: se prueba con `node --test`.
 */

export type BeneficiarioFinalTipoCedula = 'V' | 'E' | 'J';

export interface BeneficiarioFinal {
  tipo_cedula: BeneficiarioFinalTipoCedula | '';
  /** Solo dígitos. */
  rif: string;
  /** Primer nombre; si el BF es J, razón social. */
  nombre: string;
  segundo_nombre?: string;
  /** Obligatorio si V/E. */
  apellido?: string;
  segundo_apellido?: string;
  /** YYYY-MM-DD */
  fnac?: string;
  sexo?: 'M' | 'F' | '';
  estado_civil?: string;
  /** true solo cuando el J ya tenía otro BF y el usuario indicó que cambió (nest-api lo reemplaza). */
  reemplazar?: boolean;
}

export const BENEFICIARIO_FINAL_VACIO = (): BeneficiarioFinal => ({
  tipo_cedula: 'V',
  rif: '',
  nombre: '',
  segundo_nombre: '',
  apellido: '',
  segundo_apellido: '',
  fnac: '',
  sexo: '',
});

const soloDigitos = (v?: string) => String(v ?? '').replace(/\D/g, '');

/** El BF solo se exige cuando el documento es J (G y C no entran). */
/**
 * Bandera de build (VITE_BF_JURIDICO): off (defecto, comportamiento de hoy) | required (1/true).
 * Debe coincidir con NEST_BF_JURIDICO de nest-api.
 */
export function beneficiarioFinalActivo(raw?: unknown): boolean {
  const v = raw === undefined
    ? (import.meta as unknown as { env?: Record<string, unknown> }).env?.VITE_BF_JURIDICO
    : raw;
  return ['required', '1', 'true'].includes(String(v ?? 'off').trim().toLowerCase());
}

export function exigeBeneficiarioFinal(tipoDoc?: string): boolean {
  return String(tipoDoc ?? '').trim().toUpperCase() === 'J';
}

export type BeneficiarioFinalErrors = Partial<Record<
  'tipo_cedula' | 'rif' | 'nombre' | 'apellido' | 'fnac' | 'sexo',
  string
>>;

/**
 * @param docsProhibidos documentos (dígitos) del tomador/titular a quien pertenece el BF:
 *   el BF no puede ser el mismo cliente.
 */
export function validateBeneficiarioFinal(
  bf: BeneficiarioFinal | null | undefined,
  docsProhibidos: Array<string | undefined>,
  hoyIso: string = new Date().toISOString().slice(0, 10),
): BeneficiarioFinalErrors {
  const e: BeneficiarioFinalErrors = {};
  const b = bf ?? BENEFICIARIO_FINAL_VACIO();
  const tipo = String(b.tipo_cedula ?? '').toUpperCase();
  if (!['V', 'E', 'J'].includes(tipo)) {
    e.tipo_cedula = 'Elige V, E o J';
  }
  const digits = soloDigitos(b.rif);
  if (!digits) {
    e.rif = 'El número de documento es obligatorio';
  } else if (tipo === 'J' && digits.length !== 9) {
    e.rif = 'El RIF debe tener 9 dígitos (ej. J-400849020)';
  } else if ((tipo === 'V' || tipo === 'E') && (digits.length < 6 || digits.length > 9)) {
    e.rif = 'La cédula debe tener entre 6 y 9 dígitos';
  } else if (docsProhibidos.some((d) => soloDigitos(d) && soloDigitos(d) === digits)) {
    e.rif = 'El beneficiario final no puede ser la misma persona o empresa';
  }
  if (!String(b.nombre ?? '').trim()) {
    e.nombre = tipo === 'J' ? 'La razón social es obligatoria' : 'El primer nombre es obligatorio';
  }
  if (tipo !== 'J' && !String(b.apellido ?? '').trim()) {
    e.apellido = 'El primer apellido es obligatorio';
  }
  const f = String(b.fnac ?? '').trim();
  if (f && tipo !== 'J') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f) || Number.isNaN(Date.parse(f))) {
      e.fnac = 'Fecha no válida';
    } else if (f > hoyIso) {
      e.fnac = 'La fecha no puede ser futura';
    }
  }
  return e;
}

/** Forma exacta del contrato: sin claves vacías y sin datos de persona natural si es J. */
export function normalizarBeneficiarioFinal(bf: BeneficiarioFinal): BeneficiarioFinal {
  const tipo = String(bf.tipo_cedula).toUpperCase() as BeneficiarioFinalTipoCedula;
  const out: BeneficiarioFinal = {
    tipo_cedula: tipo,
    rif: soloDigitos(bf.rif),
    nombre: String(bf.nombre ?? '').trim(),
  };
  if (bf.reemplazar === true) out.reemplazar = true;
  if (tipo === 'J') return out;
  const put = (k: 'segundo_nombre' | 'apellido' | 'segundo_apellido' | 'fnac' | 'estado_civil') => {
    const v = String(bf[k] ?? '').trim();
    if (v) out[k] = v;
  };
  put('segundo_nombre');
  put('apellido');
  put('segundo_apellido');
  put('fnac');
  put('estado_civil');
  if (bf.sexo === 'M' || bf.sexo === 'F') out.sexo = bf.sexo;
  return out;
}

/** BF que Sis2000 ya tiene asociado al J (viene de nest-api: beneficiario_final_actual). */
export interface BeneficiarioFinalActual {
  nombre: string;
  /** Documento con letra (ej. V-12345678); vacío si no se pudo leer. */
  documento: string;
}

export type BfDecision = '' | 'mismo' | 'cambio';

/**
 * Lee el BF ya asociado desde la fila de búsqueda del cliente.
 * Devuelve null si el J no tiene BF; si lo tiene pero no se pudo leer el detalle,
 * devuelve {nombre:'', documento:''} (la tarjeta muestra solo «tiene BF»).
 */
export function leerBeneficiarioFinalActual(row: unknown): BeneficiarioFinalActual | null {
  const r = (row ?? {}) as Record<string, unknown>;
  const atrRaw = r.clientAtr;
  const atr = (Array.isArray(atrRaw) ? atrRaw[0] : atrRaw) as Record<string, unknown> | undefined;
  const cb = Number(atr?.cbenefenj ?? r.cbenefenj ?? 0);
  if (!(cb > 0)) return null;
  const a = (r.beneficiario_final_actual ?? null) as Record<string, unknown> | null;
  const nombre = String(a?.nombre ?? atr?.cbenefenj_nombre ?? '').trim();
  const cid = String(a?.cid ?? atr?.cbenefenj_cid ?? '').trim();
  return { nombre, documento: cid };
}

/** «NOMBRE · DOCUMENTO» para la tarjeta; omite lo que falte. */
export function etiquetaBeneficiarioFinalActual(a: BeneficiarioFinalActual | null | undefined): string {
  if (!a) return '';
  return [a.nombre, a.documento].filter(Boolean).join(' · ');
}

export type BfEstado = 'nuevo' | 'preguntar' | 'mismo' | 'cambio';

/**
 * Qué muestra el formulario para un J:
 *  - nuevo: sin BF en Sis2000 -> se pide el bloque (como siempre).
 *  - preguntar: tiene BF y no ha respondido -> tarjeta «¿Sigue siendo el mismo?».
 *  - mismo: no se manda bloque BF.
 *  - cambio: se pide el bloque vacío y viaja con reemplazar: true.
 */
export function estadoBeneficiarioFinal(tieneBf: boolean, decision: BfDecision): BfEstado {
  if (!tieneBf) return 'nuevo';
  if (decision === 'mismo') return 'mismo';
  if (decision === 'cambio') return 'cambio';
  return 'preguntar';
}
