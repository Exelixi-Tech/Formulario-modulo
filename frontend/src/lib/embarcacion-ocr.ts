import type { CampoEmbarcacion, DocumentFile, NauticalOcrFields, PatrimonialesData } from '../types';
import { decodeNexusTokenMetadata, getNexusToken } from './nexus-token-client';
import { sanitizeOcrField } from './vehicle-carnet-labels';

export const nauticalDocTypes = ['embarcacion', 'renave', 'navegabilidad'] as const;
export const EMBARCACION_MAX_ANTIGUEDAD = 20;
export const DEFAULT_AREA_NAVEGACION = 'Aguas Venezolanas';
export const MATERIALES_CASCO_RECREO = ['Fibra de Vidrio'] as const;
export const MATERIALES_CASCO_COMERCIAL = ['Fibra de Vidrio', 'Aluminio', 'Acero', 'Madera'] as const;

export function isUsoRecreo(uso?: string | null): boolean {
  return String(uso ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .includes('recreo');
}

export function getAllowedMaterialesCasco(uso?: string | null): readonly string[] {
  if (isUsoRecreo(uso)) return MATERIALES_CASCO_RECREO;
  return MATERIALES_CASCO_COMERCIAL;
}

export function normalizeMaterialCasco(raw?: string | null): string {
  const value = sanitizeOcrField(raw);
  if (!value || /^(N\/T|--)$/i.test(value)) return '';
  const label = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (label.includes('fibra')) return 'Fibra de Vidrio';
  if (label.includes('aluminio')) return 'Aluminio';
  if (label.includes('acero')) return 'Acero';
  if (label.includes('madera')) return 'Madera';
  return '';
}
type Documents = Partial<Record<typeof nauticalDocTypes[number], {
  status?: string;
  ocr?: NauticalOcrFields;
  file?: Partial<Pick<DocumentFile, 'id' | 'url'>>;
  hash?: string;
}>>;
type Embarcacion = Partial<Record<CampoEmbarcacion, string>>;

export function isEmbarcacionesMetadata(meta?: Record<string, unknown> | null): boolean {
  return String(meta?.cproducto ?? '').trim().toUpperCase() === 'EMB'
    || String(meta?.xform ?? '').toLowerCase().includes('embarcacion');
}

export function readSyncProductMetadata(
  storageKey = 'nexus_access_token_formulario',
): Record<string, unknown> | null {
  if (typeof window === 'undefined') return null;
  const result: Record<string, unknown> = {};
  const token = getNexusToken(storageKey);
  if (token) {
    const tokenMeta = decodeNexusTokenMetadata(token);
    if (tokenMeta) Object.assign(result, tokenMeta);
  }
  try {
    const params = new URLSearchParams(window.location.search);
    const cproducto = params.get('cproducto')?.trim();
    const xform = params.get('xform')?.trim();
    if (cproducto) result.cproducto = cproducto;
    if (xform) result.xform = xform;
  } catch {
    /* ignore */
  }
  return Object.keys(result).length > 0 ? result : null;
}

export function resolveIsEmbarcaciones(
  metadataCanal?: Record<string, unknown> | null,
  storageKey = 'nexus_access_token_formulario',
): boolean {
  const hasExplicitProductMeta = Boolean(
    String(metadataCanal?.cproducto ?? '').trim()
    || String(metadataCanal?.xform ?? '').trim(),
  );
  if (hasExplicitProductMeta) {
    return isEmbarcacionesMetadata(metadataCanal);
  }
  const syncMeta = readSyncProductMetadata(storageKey);
  return isEmbarcacionesMetadata(metadataCanal) || isEmbarcacionesMetadata(syncMeta);
}

const fields = {
  nombre: 'nombreEmbarcacion', tipo: 'tipoEmbarcacion', materialCasco: 'materialCasco', uso: 'uso', matricula: 'matricula',
  ano: 'ano', marca: 'marca', modelo: 'modelo', serial: 'serial', motores: 'motores',
  arqueoBruto: 'arqueoBruto', arqueoNeto: 'arqueoNeto', puerto: 'puertoBase',
  nacionalidad: 'nacionalidad', adquisicion: 'fechaAdquisicion', navegacion: 'areaNavegacion',
} as const satisfies Record<CampoEmbarcacion, keyof NauticalOcrFields>;

export function todayYmd(referenceDate = new Date()): string {
  return `${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, '0')}-${String(referenceDate.getDate()).padStart(2, '0')}`;
}

export function isValidEmbarcacionAdquisicion(value: string, referenceDate = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value)
    && value <= todayYmd(referenceDate);
}

function normalizeField(key: CampoEmbarcacion, raw?: string | null, referenceDate = new Date()): string {
  if (key === 'materialCasco') return normalizeMaterialCasco(raw);
  const value = sanitizeOcrField(raw);
  if (!value || /^(N\/T|--)$/i.test(value)) return '';
  if (key === 'ano') return /^\d{4}$/.test(value) && +value >= 1900 && +value <= referenceDate.getFullYear() ? value : '';
  if (key === 'adquisicion') {
    return isValidEmbarcacionAdquisicion(value, referenceDate) ? value : '';
  }
  if (key !== 'tipo' && key !== 'uso') return value;
  const label = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (key === 'tipo') {
    if (label.includes('vela') && label.includes('motor')) return 'Vela y Motor';
    if (/velero|eolic/.test(label)) return 'Velero';
    if (label.includes('lancha')) return 'Lancha';
    if (label.includes('yate')) return 'Yate';
    if (/motor|mecan/.test(label)) return 'Motor';
    return /carga|traccion|buque|otro/.test(label) ? 'Otro' : '';
  }
  if (/carga|granel|tanquer|mercant|comercial/.test(label)) return 'Transporte de Carga';
  if (label.includes('pasaj')) return 'Transporte de Pasajeros';
  return /recreo|deport|placer/.test(label) ? 'Recreo y Deportivas' : '';
}

export function extractEmbarcacionFromOcrDocs(docs: Documents, referenceDate = new Date()): Embarcacion {
  const result: Embarcacion = {};
  for (const key of Object.keys(fields) as CampoEmbarcacion[]) {
    for (const slot of nauticalDocTypes) {
      const doc = docs[slot];
      if (!doc?.ocr || (doc.status && doc.status !== 'done')) continue;
      const value = normalizeField(key, doc.ocr[fields[key]], referenceDate);
      if (value) {
        result[key] = value;
        break;
      }
    }
  }
  if (isUsoRecreo(result.uso) && result.materialCasco && result.materialCasco !== 'Fibra de Vidrio') {
    result.materialCasco = '';
  }
  const hasOcrDoc = nauticalDocTypes.some(slot => {
    const doc = docs[slot];
    return Boolean(doc?.ocr && (!doc.status || doc.status === 'done'));
  });
  if (hasOcrDoc) {
    result.navegacion = DEFAULT_AREA_NAVEGACION;
  }
  return result;
}

export function mergeEmbarcacionFromOcr(current: Embarcacion = {}, docs: Documents, referenceDate = new Date()): Embarcacion {
  // El formulario guarda los campos borrados como ''. Los campos vírgenes no tienen clave.
  const values = extractEmbarcacionFromOcrDocs(docs, referenceDate);
  const missing = (Object.keys(values) as CampoEmbarcacion[]).filter(key => current[key] === undefined);
  const needsFixedNavegacion = current.navegacion !== DEFAULT_AREA_NAVEGACION;
  if (!missing.length && !needsFixedNavegacion) return current;
  const merged = { ...current };
  for (const key of missing) merged[key] = values[key];
  if (needsFixedNavegacion) merged.navegacion = DEFAULT_AREA_NAVEGACION;
  return merged;
}

export function getNauticalOcrSignature(docs: Documents): string {
  const entries = nauticalDocTypes.flatMap(slot => {
    const doc = docs[slot];
    if (doc?.status !== 'done' || !doc.ocr) return [];
    const values = Object.values(fields).map(field => {
      const value = sanitizeOcrField(doc.ocr?.[field]);
      return /^(N\/T|--)$/i.test(value) ? '' : value;
    });
    if (!values.some(Boolean)) return [];
    return [[slot, doc.file?.id || '', doc.file?.url || '', doc.hash || '', values]];
  });
  return entries.length ? JSON.stringify(entries) : '';
}

function isDefaultEmptyEmbarcacion(current: Embarcacion): boolean {
  const keys = (Object.keys(current) as CampoEmbarcacion[]).filter(key => current[key] !== undefined);
  return keys.length === 1 && keys[0] === 'navegacion' && current.navegacion === DEFAULT_AREA_NAVEGACION;
}

function parseNauticalOcrSignature(signature: string): Map<string, string> | null {
  if (!signature) return null;
  try {
    const parsed: unknown = JSON.parse(signature);
    if (!Array.isArray(parsed)) return null;
    const bySlot = new Map<string, string>();
    for (const item of parsed) {
      if (!Array.isArray(item) || typeof item[0] !== 'string') return null;
      bySlot.set(item[0], JSON.stringify(item));
    }
    return bySlot;
  } catch {
    return null;
  }
}

function isAdditiveNauticalOcrSignature(previousSignature: string, nextSignature: string): boolean {
  const prevMap = parseNauticalOcrSignature(previousSignature);
  const nextMap = parseNauticalOcrSignature(nextSignature);
  if (!prevMap || !nextMap || prevMap.size === 0) return false;
  for (const [slot, serialized] of prevMap.entries()) {
    if (nextMap.get(slot) !== serialized) return false;
  }
  return true;
}

export function syncEmbarcacionFromOcr(
  current: Embarcacion = {},
  docs: Documents,
  previousSignature = '',
  referenceDate = new Date(),
): { embarcacion: Embarcacion; ocrSignature: string; changed: boolean } {
  const nextSignature = getNauticalOcrSignature(docs);
  if (!nextSignature) {
    if (!previousSignature) {
      return { embarcacion: current, ocrSignature: '', changed: false };
    }
    if (isDefaultEmptyEmbarcacion(current)) {
      return { embarcacion: current, ocrSignature: '', changed: false };
    }
    return {
      embarcacion: { navegacion: DEFAULT_AREA_NAVEGACION },
      ocrSignature: '',
      changed: true,
    };
  }
  const shouldMerge = !previousSignature
    || nextSignature === previousSignature
    || isAdditiveNauticalOcrSignature(previousSignature, nextSignature);
  const embarcacion = shouldMerge
    ? mergeEmbarcacionFromOcr(current, docs, referenceDate)
    : extractEmbarcacionFromOcrDocs(docs, referenceDate);
  return { embarcacion, ocrSignature: nextSignature, changed: embarcacion !== current };
}

export type PatrimonialesWithLegacyOcrSig = PatrimonialesData & { embarcacionOcrSig?: string };

export function hasResidualNauticalPatrimoniales(
  patrimoniales?: Partial<PatrimonialesWithLegacyOcrSig> | null,
): boolean {
  if (!patrimoniales) return false;
  return patrimoniales.embarcacion !== undefined
    || patrimoniales.xdescrip1 !== undefined
    || patrimoniales.xdescrip2 !== undefined
    || patrimoniales.xdescrip3 !== undefined
    || patrimoniales.xdescrip4 !== undefined
    || patrimoniales.embarcacionOcrSig !== undefined;
}

export function sanitizePatrimonialesForProduct(
  patrimoniales: PatrimonialesWithLegacyOcrSig,
  isEmbarcacion: boolean,
): PatrimonialesData {
  if (isEmbarcacion) return patrimoniales;
  const hadResidualNautical = hasResidualNauticalPatrimoniales(patrimoniales);
  const clean: PatrimonialesWithLegacyOcrSig = { ...patrimoniales };
  delete clean.embarcacion;
  delete clean.xdescrip1;
  delete clean.xdescrip2;
  delete clean.xdescrip3;
  delete clean.xdescrip4;
  delete clean.embarcacionOcrSig;
  if (hadResidualNautical) {
    clean.datosBien = '';
    clean.tipo = '';
    clean.descripcion = '';
  }
  return clean;
}
