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
