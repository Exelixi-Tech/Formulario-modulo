import type { CampoEmbarcacion, NauticalOcrFields } from '../types';
import { sanitizeOcrField } from './vehicle-carnet-labels';

export const nauticalDocTypes = ['embarcacion', 'renave', 'navegabilidad'] as const;
type Documents = Partial<Record<typeof nauticalDocTypes[number], { status?: string; ocr?: NauticalOcrFields }>>;
type Embarcacion = Partial<Record<CampoEmbarcacion, string>>;

export function isEmbarcacionesMetadata(meta?: Record<string, unknown> | null): boolean {
  return String(meta?.cproducto ?? '').trim().toUpperCase() === 'EMB'
    || String(meta?.xform ?? '').toLowerCase().includes('embarcacion');
}

const fields = {
  nombre: 'nombreEmbarcacion', tipo: 'tipoEmbarcacion', uso: 'uso', matricula: 'matricula',
  ano: 'ano', marca: 'marca', modelo: 'modelo', serial: 'serial', motores: 'motores',
  arqueoBruto: 'arqueoBruto', arqueoNeto: 'arqueoNeto', puerto: 'puertoBase',
  nacionalidad: 'nacionalidad', adquisicion: 'fechaAdquisicion', navegacion: 'areaNavegacion',
} as const satisfies Record<CampoEmbarcacion, keyof NauticalOcrFields>;

function normalizeField(key: CampoEmbarcacion, raw?: string | null): string {
  const value = sanitizeOcrField(raw);
  if (!value || /^(N\/T|--)$/i.test(value)) return '';
  if (key === 'ano') return /^\d{4}$/.test(value) && +value >= 1900 && +value <= 2100 ? value : '';
  if (key === 'adquisicion') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString().startsWith(value) ? value : '';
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

export function extractEmbarcacionFromOcrDocs(docs: Documents): Embarcacion {
  const result: Embarcacion = {};
  for (const key of Object.keys(fields) as CampoEmbarcacion[]) {
    for (const slot of nauticalDocTypes) {
      const doc = docs[slot];
      if (!doc?.ocr || (doc.status && doc.status !== 'done')) continue;
      const value = normalizeField(key, doc.ocr[fields[key]]);
      if (value) {
        result[key] = value;
        break;
      }
    }
  }
  return result;
}

export function mergeEmbarcacionFromOcr(current: Embarcacion = {}, docs: Documents): Embarcacion {
  // El formulario guarda los campos borrados como ''. Los campos vírgenes no tienen clave.
  const values = extractEmbarcacionFromOcrDocs(docs);
  const missing = (Object.keys(values) as CampoEmbarcacion[]).filter(key => current[key] === undefined);
  if (!missing.length) return current;
  const merged = { ...current };
  for (const key of missing) merged[key] = values[key];
  return merged;
}
