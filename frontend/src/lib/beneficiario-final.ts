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
  /** Cadena J→J→V: BF propio de este J (J que no existe o no tiene BF). `reemplazar` solo cuenta en el nivel 1. */
  beneficiario_final?: BeneficiarioFinal;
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
  'tipo_cedula' | 'rif' | 'nombre' | 'apellido' | 'fnac' | 'sexo' | 'cadena',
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

/**
 * BF que Sis2000 ya tiene asociado al J (viene de nest-api: beneficiario_final_actual).
 * Solo para MOSTRAR: el documento puede venir enmascarado y nunca se usa para comparar ni va en el payload.
 */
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

export type BfEstado = 'nuevo' | 'sin_consulta' | 'preguntar' | 'mismo' | 'cambio';

/**
 * Qué muestra el formulario para un J:
 *  - nuevo: sin BF en Sis2000 -> se pide el bloque (como siempre).
 *  - sin_consulta: no se pudo consultar a Sis2000 (tras reintentos): el bloque se puede llenar, pero no es
 *    «nuevo» ni «completo» hasta reintentar; nest-api protege con BENEFICIARIO_FINAL_DISTINTO.
 *  - preguntar: tiene BF y no ha respondido -> tarjeta «¿Sigue siendo el mismo?».
 *  - mismo: no se manda bloque BF.
 *  - cambio: se pide el bloque vacío y viaja con reemplazar: true.
 */
export function estadoBeneficiarioFinal(
  tieneBf: boolean, decision: BfDecision, consultaFallida = false,
): BfEstado {
  if (!tieneBf) return consultaFallida ? 'sin_consulta' : 'nuevo';
  if (decision === 'mismo') return 'mismo';
  if (decision === 'cambio') return 'cambio';
  return 'preguntar';
}

// ---------------------------------------------------------------------------
// Cadena J -> J -> V (hasta 2 niveles debajo del tomador; el último siempre persona natural)
// ---------------------------------------------------------------------------

/**
 * Máximo de niveles de BF debajo del tomador/titular. Igual que nest-api.
 * Se permiten J-V, J-E, J-J-V y J-J-E; nunca J-J-J: el último nivel solo admite persona natural.
 */
export const BF_MAX_NIVELES = 2;
export const BF_MSG_SOLO_NATURAL =
  'Este beneficiario final debe ser una persona natural (V o E): la cadena no puede tener otra empresa (J).';

/** Resultado de `POST /v1/beneficiario-final/consulta` (ya normalizado para la pantalla). */
export interface BfConsulta {
  existe: boolean;
  /** ipersona de Sis2000: N, J, G o C. */
  tipo: string;
  nombre: string;
  /** Solo J: true/false; otros tipos: null. */
  tiene_bf: boolean | null;
  /** Documento con letra (cid) para comparar repetidos. */
  cid: string;
  bf_nombre: string;
  /** Documento del BF ya enmascarado por nest-api; solo para mostrar. */
  bf_documento?: string;
}

/** Caché por documento: clave = claveBf(tipo, rif). undefined = sin consultar (o consulta fallida). */
export type BfConsultas = Record<string, BfConsulta | undefined>;

export const claveBf = (tipo?: string, rif?: string) =>
  `${String(tipo ?? '').trim().toUpperCase()}${soloDigitos(rif)}`;

/**
 * nest-api enmascara documentos ajenos (ej. «V-12•••678»): un cid enmascarado no sirve para comparar
 * repetidos, se descarta (la detección de ciclos la hace nest-api).
 */
export function cidUsable(v: unknown): string {
  const t = String(v ?? '').trim();
  return /[•*xX]/.test(t) ? '' : t;
}

/** Convierte la respuesta de nest-api; null si no aplica (bandera off, sin datos). */
export function parseConsultaBf(data: unknown): BfConsulta | null {
  const d = (data ?? null) as Record<string, unknown> | null;
  if (!d || d.activo === false) return null;
  const bf = (d.beneficiario_final ?? null) as Record<string, unknown> | null;
  return {
    existe: d.existe === true,
    tipo: String(d.tipo ?? ''),
    nombre: String(d.nombre ?? '').trim(),
    tiene_bf: typeof d.tiene_bf === 'boolean' ? d.tiene_bf : null,
    cid: cidUsable(d.cid),
    bf_nombre: String(bf?.nombre ?? '').trim(),
    ...(bf?.cid ? { bf_documento: String(bf.cid).trim() } : {}),
  };
}

/** Cliente que ya existe en Sis2000: basta el documento (no se piden más datos). */
export const bfYaExiste = (c?: BfConsulta | null): boolean => c?.existe === true;

/** ipersona de Sis2000 esperado según el tipo elegido: V/E = N (natural), J = J. */
export function bfTipoCoincide(tipoElegido: string | undefined, c?: BfConsulta | null): boolean {
  if (!c?.existe) return true;
  // ipersona vacía cuenta como N (igual que nest-api): válido para V/E, rechazado para J.
  const t = String(c.tipo ?? '').trim().toUpperCase();
  const e = String(tipoElegido ?? '').trim().toUpperCase();
  if (e === 'J') return t === 'J';
  if (e === 'V' || e === 'E') return t === 'N' || t === '';
  return true;
}

/** Mensaje de error cuando el documento existe pero con otro tipo de persona; '' si coincide. */
export function bfTipoMensaje(tipoElegido: string | undefined, c?: BfConsulta | null): string {
  if (bfTipoCoincide(tipoElegido, c)) return '';
  const t = String(c?.tipo ?? '').trim().toUpperCase();
  if (t === 'N') return 'Ese número está registrado como persona natural. Revisa el tipo de documento (V o E).';
  if (t === 'J') return 'Ese número está registrado como persona jurídica. Revisa el tipo de documento (J).';
  return 'Ese número está registrado con otro tipo de persona y no puede ser beneficiario final.';
}

/** Cliente que existe Y coincide con el tipo elegido (solo entonces se aceptan sus datos de Sis2000). */
export const bfExisteAplica = (tipoElegido: string | undefined, c?: BfConsulta | null): boolean =>
  bfYaExiste(c) && bfTipoCoincide(tipoElegido, c);

/** Espera tras una consulta fallida o inactiva (nest apagado, red, 403) antes de reintentar la misma clave. */
export const BF_ESPERA_FALLO_MS = 15000;

/**
 * Se consulta si no hay respuesta guardada ni una consulta en curso. Los fallos no se cachean,
 * pero tras uno se espera BF_ESPERA_FALLO_MS para no repetir el POST en cada blur.
 */
export function bfDebeConsultar(
  clave: string,
  cache: BfConsultas,
  enCurso: ReadonlySet<string>,
  fallos: Readonly<Record<string, number>> = {},
  ahora: number = Date.now(),
): boolean {
  if (!clave || cache[clave] || enCurso.has(clave)) return false;
  const f = fallos[clave];
  return f === undefined || ahora - f >= BF_ESPERA_FALLO_MS;
}

/** J que ya existe y ya tiene su BF: la cadena termina aquí. */
export const bfTerminaCadena = (c?: BfConsulta | null): boolean =>
  c?.existe === true && c.tiene_bf === true;

/** Un J necesita su propio BF salvo que ya exista con BF (sin consulta se asume que sí lo necesita). */
export function bfNecesitaAnidado(bf: BeneficiarioFinal | null | undefined, c?: BfConsulta | null): boolean {
  return String(bf?.tipo_cedula ?? '').toUpperCase() === 'J'
    && bfTipoCoincide(bf?.tipo_cedula, c) && !bfTerminaCadena(c);
}

export interface CadenaBfNivel {
  nivel: number;
  bf: BeneficiarioFinal;
  errores: BeneficiarioFinalErrors;
}

/**
 * Valida toda la cadena en pantalla (antes de emitir). Devuelve un elemento por nivel
 * (índice 0 = nivel 1). Un nivel que ya existe en Sis2000 solo exige tipo y documento válidos.
 * Repetidos: por documento (dígitos) y por cid de la consulta, incluidos los documentos del tomador.
 */
export function validateCadenaBeneficiarioFinal(
  bf: BeneficiarioFinal | null | undefined,
  docsProhibidos: Array<string | undefined>,
  consultas: BfConsultas = {},
  hoyIso: string = new Date().toISOString().slice(0, 10),
): CadenaBfNivel[] {
  const out: CadenaBfNivel[] = [];
  const vistos: string[] = docsProhibidos.map((d) => soloDigitos(d)).filter(Boolean);
  let actual: BeneficiarioFinal | undefined = bf ?? BENEFICIARIO_FINAL_VACIO();
  for (let nivel = 1; actual && nivel <= BF_MAX_NIVELES; nivel++) {
    const c = consultas[claveBf(actual.tipo_cedula, actual.rif)];
    let errores = validateBeneficiarioFinal(actual, vistos, hoyIso);
    const tipoMsg = bfTipoMensaje(actual.tipo_cedula, c);
    if (bfExisteAplica(actual.tipo_cedula, c)) {
      // Datos personales no se piden: solo tipo y documento.
      errores = {
        ...(errores.tipo_cedula ? { tipo_cedula: errores.tipo_cedula } : {}),
        ...(errores.rif ? { rif: errores.rif } : {}),
      };
    }
    // Último nivel: nunca otra empresa (J-J-J), aunque ese J ya exista con BF.
    const jNoPermitido = nivel === BF_MAX_NIVELES && String(actual.tipo_cedula ?? '').toUpperCase() === 'J';
    if (jNoPermitido) errores.tipo_cedula = BF_MSG_SOLO_NATURAL;
    if (tipoMsg && !errores.rif) errores.rif = tipoMsg;
    const cidDigits = soloDigitos(c?.cid);
    if (!errores.rif && cidDigits && vistos.includes(cidDigits)) {
      errores.rif = 'El beneficiario final no puede ser la misma persona o empresa';
    }
    out.push({ nivel, bf: actual, errores });
    const dg = soloDigitos(actual.rif);
    if (dg) vistos.push(dg);
    if (cidDigits) vistos.push(cidDigits);
    if (jNoPermitido || !bfNecesitaAnidado(actual, c)) break;
    actual = actual.beneficiario_final ?? BENEFICIARIO_FINAL_VACIO();
  }
  return out;
}

/** Hay algún error en la cadena. */
export const cadenaBfTieneErrores = (niveles: CadenaBfNivel[]): boolean =>
  niveles.some((n) => Object.values(n.errores).some(Boolean));

/**
 * Forma final del payload con cadena anidada. Cliente existente: solo tipo, documento y nombre;
 * J que ya tiene BF: sin anidado. `reemplazar` solo en el nivel 1.
 */
export function normalizarCadenaBeneficiarioFinal(
  bf: BeneficiarioFinal,
  consultas: BfConsultas = {},
  nivel = 1,
): BeneficiarioFinal {
  const c = consultas[claveBf(bf.tipo_cedula, bf.rif)];
  let out = normalizarBeneficiarioFinal(bf);
  if (bfExisteAplica(bf.tipo_cedula, c)) {
    out = {
      tipo_cedula: out.tipo_cedula,
      rif: out.rif,
      nombre: c?.nombre || out.nombre,
      ...(out.reemplazar ? { reemplazar: true } : {}),
    };
  }
  if (nivel > 1) delete out.reemplazar;
  if (bfNecesitaAnidado(bf, c) && bf.beneficiario_final && nivel < BF_MAX_NIVELES) {
    out.beneficiario_final = normalizarCadenaBeneficiarioFinal(bf.beneficiario_final, consultas, nivel + 1);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Decisión «¿sigue siendo el mismo?» persistida (sobrevive al desmontar el paso de emisión)
// ---------------------------------------------------------------------------

/** Estado por persona ('tom_' | 'aseg_'): vale solo para el documento consultado. */
export interface BfMeta {
  /** Solo dígitos del documento al que aplica. */
  doc: string;
  /** Sis2000 ya tiene BF para ese J. */
  tieneBf: boolean;
  /** Solo para mostrar. */
  actual: BeneficiarioFinalActual | null;
  decision: BfDecision;
}

export type BfMetaMap = Record<string, BfMeta | undefined>;

/** Meta vigente: null si no existe o si el documento cambió (la decisión guardada se invalida). */
export function bfMetaVigente(map: BfMetaMap, prefix: string, doc: string): BfMeta | null {
  const m = map[prefix];
  return m && m.doc === soloDigitos(doc) ? m : null;
}

/** Registra el resultado de la consulta del cliente; conserva la decisión si es el mismo documento. */
export function registrarBfMeta(
  map: BfMetaMap, prefix: string, doc: string, actual: BeneficiarioFinalActual | null,
): BfMetaMap {
  const d = soloDigitos(doc);
  const prev = bfMetaVigente(map, prefix, d);
  return {
    ...map,
    [prefix]: { doc: d, tieneBf: !!actual, actual, decision: actual && prev ? prev.decision : '' },
  };
}

/** Guarda la respuesta del usuario; ignorada si el documento ya no es el consultado. */
export function decidirBfMeta(map: BfMetaMap, prefix: string, doc: string, valor: BfDecision): BfMetaMap {
  const prev = bfMetaVigente(map, prefix, doc);
  if (!prev) return map;
  return { ...map, [prefix]: { ...prev, decision: valor } };
}

/** El bloque BF del nivel 1 está completo: «Sí, es el mismo» o la cadena ya valida sin errores. */
export function bfSeccionCompleta(
  estado: BfEstado,
  bf: BeneficiarioFinal | null | undefined,
  docsProhibidos: Array<string | undefined>,
  consultas: BfConsultas = {},
): boolean {
  if (estado === 'mismo') return true;
  if (estado === 'preguntar' || estado === 'sin_consulta') return false;
  return !!bf && !cadenaBfTieneErrores(validateCadenaBeneficiarioFinal(bf, docsProhibidos, consultas));
}

// ---------------------------------------------------------------------------
// ¿La empresa (J) ya tiene BF? Consulta automática al tener el documento
// ---------------------------------------------------------------------------

/** Intentos automáticos por documento cuando la consulta falla (espera BF_ESPERA_FALLO_MS entre ellos). */
export const BF_MAX_INTENTOS = 3;

/** Espera antes de consultar: corta con el RIF completo (9 dígitos), más larga mientras se escribe. */
export const bfEsperaConsulta = (doc: string): number => (soloDigitos(doc).length >= 9 ? 300 : 1200);

/**
 * Resultado de consultar un cliente en Sis2000, sin perder el motivo cuando no hay datos:
 *  - ok: respondió (la consulta puede traer `existe: false`).
 *  - inactivo: la consulta está apagada en nest-api (no es un fallo: se pide el bloque como siempre).
 *  - error: red, 4xx/5xx, timeout o respuesta vacía (no se sabe nada de la empresa).
 */
export type BfConsultaResultado =
  | { estado: 'ok'; consulta: BfConsulta }
  | { estado: 'inactivo' }
  | { estado: 'error' };

/** Interpreta el cuerpo `data` de la respuesta de bf-consulta (null = el servidor no pudo saber). */
export function resultadoConsultaBf(data: unknown): BfConsultaResultado {
  const d = (data ?? null) as Record<string, unknown> | null;
  if (!d) return { estado: 'error' };
  if (d.activo === false) return { estado: 'inactivo' };
  const consulta = parseConsultaBf(d);
  return consulta ? { estado: 'ok', consulta } : { estado: 'error' };
}

/**
 * ¿La empresa ya tiene BF en Sis2000? null = no tiene (o la consulta está apagada); undefined = no se pudo
 * saber (se reintenta; nunca se registra como «no tiene»). Misma regla que la emisión: el respaldo ante un
 * 403 lo hace el servidor.
 */
export async function buscarBfDeEmpresa(
  doc: string,
  consultarBf: (tipo: string, rif: string) => Promise<BfConsultaResultado>,
): Promise<BeneficiarioFinalActual | null | undefined> {
  const digits = soloDigitos(doc);
  if (!Number(digits)) return undefined;
  const r = await consultarBf('J', digits).catch((): BfConsultaResultado => ({ estado: 'error' }));
  if (r.estado === 'error') return undefined;
  if (r.estado === 'inactivo') return null;
  const c = r.consulta;
  return c.tiene_bf === true ? { nombre: c.bf_nombre, documento: c.bf_documento ?? '' } : null;
}
