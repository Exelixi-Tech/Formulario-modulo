import { isPatrimoniales } from './product';
import { isEmbarcacionesMetadata, nauticalDocTypes } from './embarcacion-ocr';
import { mergeExelixiWizardHandoff, type ExelixiWizardHandoff } from './exelixi-wizard-handoff';
import type { DocType, DocumentState, TomadorData, VehicleData } from '../types';
import {
  EXELIXI_OCR_HANDOFF_KEY,
  type ExelixiOcrHandoff,
  type OcrDocType,
} from './exelixi-handoff-types';
import { resolveOcrModelo, resolveOcrTipoPlaca, sanitizeOcrField } from './vehicle-carnet-labels';
import { normalizeMotorSerial, normalizeVehicleSerial } from './vehicle-serial';
import { extractTomadorFromCertificado } from './carnet-propietario';
import { applyOcrPersonRoles } from './ocr-person-roles';
import { compradorDesdeCompraVenta } from './compra-venta';
import { applyFuneralOcrCedulas } from './funeral-ocr-apply';
import { toDiligenciaDocTypes, type DiligenciaDocType } from './diligencia';
import type { PersonData } from '../types';
import { persistTarjetaMetadataCanal, resolveTipoPlacaForTarjetaFlow } from './rcv-tarjeta-flow';
import { useWizardStore } from '../store/wizardStore';
import { PERSON_FIELD_LIMITS } from './field-limits';

/**
 * Domicilio fiscal del RIF → campo Dirección (xavecalle CHAR(60)): corta en el último
 * espacio antes del límite para no partir palabras. Sigue siendo editable.
 */
export function direccionFiscalParaForm(dir?: string | null): string {
  const limpio = String(dir ?? '').replace(/\s+/g, ' ').trim();
  const max = PERSON_FIELD_LIMITS.direccion;
  if (limpio.length <= max) return limpio;
  const corte = limpio.slice(0, max + 1);
  const espacio = corte.lastIndexOf(' ');
  return (espacio > 0 ? corte.slice(0, espacio) : limpio.slice(0, max)).replace(/[\s.,;-]+$/, '');
}

export type BuilderProductBranch =
  | 'AUTOMOVIL'
  | 'SALUD'
  | 'VIDA'
  | 'PATRIMONIAL'
  | 'INCLUSIVO'
  | 'RCV_OBLIGATORIO';

export interface BuilderCatalogProduct {
  id: string;
  commercialName: string;
  internalCode: string;
  branch: BuilderProductBranch;
  status: string;
  productPlans?: { id?: string; name: string; isActive?: boolean }[];
}

export const BUILDER_PRODUCT_STORAGE_KEY = 'exelixi_builder_product';

/** Ruta dedicada Exélixi: /ocr/exelixi/ (distinta de /ocr/?product=rcv La Mundial). */
export function isExelixiCatalogEntryPath(pathname?: string): boolean {
  const path = (pathname ?? window.location.pathname).replace(/\/$/, '') || '/';
  return path.endsWith('/exelixi') || path.includes('/ocr/exelixi');
}

/**
 * Detecta flujo Exélixi catálogo desde metadata Nexus (URL del submódulo / nombres).
 * Mismo patrón que rcv/funerario en persistProductFromHints.
 */
export function isExelixiCatalogFlowHint(hints?: {
  url?: string | null;
  nombre?: string | null;
  moduloNombre?: string | null;
}): boolean {
  if (hints?.url) {
    try {
      const parsed = new URL(hints.url, window.location.origin);
      if (parsed.searchParams.get('product') === 'rcv' || parsed.searchParams.get('product') === 'funerario' || parsed.searchParams.get('product') === 'patrimoniales') {
        return false;
      }
      const flow = parsed.searchParams.get('flow');
      if (flow === 'exelixi-catalog' || flow === 'exelixi') return true;
      if (isExelixiCatalogEntryPath(parsed.pathname)) return true;
    } catch {
      /* ignore */
    }
  }
  const label = `${hints?.nombre ?? ''} ${hints?.moduloNombre ?? ''}`.toLowerCase();
  return (
    label.includes('exelixi')
    && (
      label.includes('catalogo')
      || label.includes('catálogo')
      || label.includes('generica')
      || label.includes('genérica')
    )
  );
}

/**
 * Flujo Exélixi catálogo — solo URL actual (como ?product=rcv|funerario para La Mundial).
 * Sin flags en sessionStorage.
 */
export function isExelixiCatalogFlow(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    // ?flow=exelixi-catalog manda — igual que ?product=rcv para La Mundial.
    const flow = params.get('flow');
    if (flow === 'exelixi-catalog' || flow === 'exelixi') return true;
    const product = params.get('product');
    if (product === 'rcv' || product === 'funerario' || product === 'patrimoniales') return false;
    if (isExelixiCatalogEntryPath()) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** Sincroniza ?flow=exelixi-catalog en la URL — nunca sobre URLs La Mundial (?product=). */
export function ensureExelixiFlowQueryParam(active: boolean): void {
  if (!active || isExelixiCatalogFlow()) return;
  try {
    const url = new URL(window.location.href);
    if (url.searchParams.get('product') === 'rcv' || url.searchParams.get('product') === 'funerario' || url.searchParams.get('product') === 'patrimoniales') {
      return;
    }
    url.searchParams.set('flow', 'exelixi-catalog');
    window.history.replaceState({}, '', url.toString());
  } catch {
    /* ignore */
  }
}

export function readStoredBuilderProduct(): BuilderCatalogProduct | null {
  try {
    const raw = sessionStorage.getItem(BUILDER_PRODUCT_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as BuilderCatalogProduct;
  } catch {
    return null;
  }
}

export function branchHasVehicle(branch: BuilderProductBranch): boolean {
  return branch === 'AUTOMOVIL' || branch === 'RCV_OBLIGATORIO';
}

export function isFunerarioLikeProduct(product: BuilderCatalogProduct): boolean {
  const name = product.commercialName.toLowerCase();
  return name.includes('funerar') || name.includes('funeral');
}

export interface ExelixiCatalogProductView {
  label: string;
  fullLabel: string;
  hasVehicle: boolean;
  useFuneralStep: boolean;
  skipPersonasStep: boolean;
  builderProductId: string;
}

export function getExelixiCatalogProductView(): ExelixiCatalogProductView | null {
  const builder = readStoredBuilderProduct() ?? readOcrHandoff()?.product ?? null;
  if (!builder) return null;

  const hasVehicle = branchHasVehicle(builder.branch);
  const funeralStep = !hasVehicle && isFunerarioLikeProduct(builder);

  return {
    label: builder.commercialName,
    fullLabel: builder.commercialName,
    hasVehicle,
    useFuneralStep: funeralStep,
    skipPersonasStep: !hasVehicle && !funeralStep,
    builderProductId: builder.id,
  };
}

export function readOcrHandoff(): ExelixiOcrHandoff | null {
  try {
    // Preferir query (cross-port local OCR→Formulario) y luego sessionStorage (mismo origen).
    const fromUrl = new URLSearchParams(window.location.search).get('ocr_handoff');
    if (fromUrl) {
      const b64 = fromUrl.replace(/-/g, '+').replace(/_/g, '/');
      const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
      const binary = atob(b64 + pad);
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const json = new TextDecoder().decode(bytes);
      const parsed = JSON.parse(json) as ExelixiOcrHandoff;
      try {
        sessionStorage.setItem(EXELIXI_OCR_HANDOFF_KEY, json);
      } catch { /* ignore */ }
      // Limpiar el param de la URL para no rehidratar en cada refresh.
      const url = new URL(window.location.href);
      url.searchParams.delete('ocr_handoff');
      window.history.replaceState({}, '', url.toString());
      return parsed;
    }

    const raw = sessionStorage.getItem(EXELIXI_OCR_HANDOFF_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ExelixiOcrHandoff;
  } catch {
    return null;
  }
}

function defaultDoc(status: DocumentState['status'] = 'done'): DocumentState {
  return { status, progress: status === 'done' ? 100 : 0 };
}

/** Handoff OCR con activación tarjeta — no confundir con metadataCanal SSO del RCV normal. */
function isTarjetaOcrHandoff(handoff: ExelixiOcrHandoff): boolean {
  if (handoff.tarjeta) return true;
  const meta = handoff.metadataCanal;
  return meta != null && String(meta.flujo ?? '').trim().toLowerCase() === 'tarjeta';
}

function metadataFromTarjetaHandoff(
  tarjeta: NonNullable<ExelixiOcrHandoff['tarjeta']>,
): Record<string, unknown> {
  const raw = tarjeta.raw || {};
  return {
    flujo: 'tarjeta',
    skipPayment: tarjeta.bfactura === 1,
    bfactura: tarjeta.bfactura,
    xcodigo_unico: tarjeta.xcodigoUnico,
    ctarjeta: tarjeta.ctarjeta,
    cplan: tarjeta.cplan,
    cramo: tarjeta.cramo,
    ccanalalt: tarjeta.ccanalalt,
    cproductor: tarjeta.cproductor,
    cproducto: tarjeta.cproducto,
    cmoneda: raw.cmoneda != null ? String(raw.cmoneda) : '$',
    centidad: raw.centidad != null ? String(raw.centidad) : undefined,
    citem: raw.citem != null ? Number(raw.citem) : tarjeta.ccanalalt,
    nombre_producto:
      tarjeta.nombreProducto
      ?? (raw.nombre_producto != null ? String(raw.nombre_producto) : undefined),
    ...(tarjeta.nfactura
      ? { nfactura: String(tarjeta.nfactura).replace(/\D/g, '').slice(0, 16) }
      : {}),
  };
}

export function applyExelixiOcrHandoff(
  setters: {
    setDocState: (doc: DocType, state: Partial<DocumentState>) => void;
    setTomador: (data: Partial<TomadorData>) => void;
    setVehicle: (data: Partial<VehicleData>) => void;
    setOcrDone: (done: boolean) => void;
    setDiligencia?: (data: import('./diligencia').DiligenciaState | Partial<import('./diligencia').DiligenciaState> | null) => void;
    setSameInsured?: (v: boolean) => void;
    setAsegurado?: (data: Partial<PersonData>) => void;
    setHasDriver?: (v: boolean) => void;
    setConductor?: (data: Partial<PersonData>) => void;
    goTo: (step: number) => void;
  },
): boolean {
  const handoff = readOcrHandoff();
  if (!handoff) return false;
  // Local OCR→Formulario (?ocr_handoff) también aplica en La Mundial (?product=rcv).

  if (handoff.product) {
    try {
      sessionStorage.setItem(BUILDER_PRODUCT_STORAGE_KEY, JSON.stringify(handoff.product));
    } catch {
      /* ignore */
    }
  }

  const store = useWizardStore.getState();
  const meta = store.metadataCanal;
  const hasProductMetadata = Boolean(String(meta?.cproducto ?? '').trim() || String(meta?.xform ?? '').trim());
  const nauticalHandoff = isPatrimoniales() &&
    isEmbarcacionesMetadata(hasProductMetadata ? meta : handoff.metadataCanal);
  const hasSid = Boolean(new URLSearchParams(window.location.search).get('sid'));
  // Con sesión Nexus, los documentos recién hidratados pertenecen a esta emisión.
  const hasBridgeOcr = hasSid &&
    nauticalDocTypes.some(type => store.documents[type]?.status === 'done');
  const supportDocTypes: OcrDocType[] = [
    'acta_constitutiva',
    'cedula_rep_legal',
    'recibo_servicio',
    'referencia_bancaria',
    'declaracion_islr',
  ];
  const docTypes: OcrDocType[] = [
    'cedula',
    'cedula_titular',
    'cedula_beneficiario',
    'licencia',
    'certificado',
    'rif',
    'pasaporte',
    ...(nauticalHandoff && !hasBridgeOcr ? nauticalDocTypes.filter(type => handoff.ocrData[type]) : []),
    'compra_venta',
  ];
  for (const type of docTypes) {
    const fields = handoff.ocrData[type];
    const hash = handoff.documentHashes?.[type];
    if (fields) {
      setters.setDocState(type, { status: 'done', progress: 100, ocr: fields, hash });
    } else {
      setters.setDocState(type, defaultDoc('idle'));
    }
  }
  for (const type of supportDocTypes) {
    if (hasSid && store.documents[type]?.status === 'done') continue;
    const fields = handoff.ocrData[type];
    const hash = handoff.documentHashes?.[type];
    if (fields || hash) {
      setters.setDocState(type, { status: 'done', progress: 100, ...(fields ? { ocr: fields } : {}), hash });
    }
  }

  if (handoff.diligencia && setters.setDiligencia) {
    setters.setDiligencia(handoff.diligencia);
  } else if (handoff.itipoDiligencia && setters.setDiligencia) {
    setters.setDiligencia({
      itipoDiligencia: handoff.itipoDiligencia,
      documentosRequeridos: toDiligenciaDocTypes(handoff.documentosRequeridos),
      documentHashes: handoff.documentHashes as Partial<Record<DiligenciaDocType, string>>,
      clasificadoEn: 'ocr',
      camposObligatorios: ['direccion'],
    });
  }

  const cedula = handoff.ocrData.cedula;
  if (cedula?.nombre || cedula?.razonSocial || cedula?.identificacion) {
    // RIF jurídico (J/G/C): nombre = razón social, sin apellido; dirección y estado del domicilio fiscal.
    const esPJ = ['J', 'G', 'C'].includes(String(cedula.tipoDoc ?? '').toUpperCase());
    setters.setTomador({
      nombre: cedula.nombre ?? cedula.razonSocial ?? '',
      apellido: esPJ ? '' : (cedula.apellido ?? ''),
      identificacion: cedula.identificacion ?? '',
      tipoDoc: cedula.tipoDoc ?? 'V',
      fechaNac: cedula.fechaNacimiento ?? (esPJ ? (cedula.fechaInscripcion ?? '') : ''),
      sexo: esPJ ? '' : (cedula.sexo ?? ''),
      estadoCivil: esPJ ? '' : (cedula.estadoCivil ?? ''),
      ...(esPJ && cedula.direccionFiscal ? { direccion: direccionFiscalParaForm(cedula.direccionFiscal) } : {}),
      ...(esPJ && cedula.estadoFiscal ? { estado: cedula.estadoFiscal } : {}),
    });
  }

  const cert = handoff.ocrData.certificado;
  if (cert) {
    if (!cedula?.identificacion && !cedula?.nombre) {
      // Con compra-venta (iTop R-095526) el certificado es de quien vende: el tomador propuesto es el comprador.
      const comprador = compradorDesdeCompraVenta(handoff.ocrData.compra_venta);
      const tomadorFromCert = comprador
        ? { nombre: comprador.nombre ?? '', apellido: comprador.apellido ?? '', identificacion: comprador.identificacion ?? '', tipoDoc: comprador.tipoDoc ?? 'V' }
        : extractTomadorFromCertificado(cert);
      if (tomadorFromCert) setters.setTomador(tomadorFromCert);
    }
    const rcvHandoff = !isExelixiCatalogFlow();
    setters.setVehicle({
      placa: cert.placa ?? '',
      marca: cert.marca ?? '',
      modelo: resolveOcrModelo(cert),
      año: cert.año ?? cert.anio ?? '',
      color: cert.color ?? '',
      serial: normalizeVehicleSerial(sanitizeOcrField(cert.serial)),
      serialMotor: normalizeMotorSerial(sanitizeOcrField(cert.serialMotor)),
      cilindrada: rcvHandoff ? cert.cilindrada ?? '' : '',
      tipoCarnet: rcvHandoff ? cert.tipoCarnet : undefined,
      tipoPlaca: resolveTipoPlacaForTarjetaFlow(resolveOcrTipoPlaca(cert)),
    });
  }

  if (handoff.hasDriver === true && handoff.conductor && setters.setHasDriver && setters.setConductor) {
    setters.setHasDriver(true);
    setters.setConductor(handoff.conductor);
    if (typeof handoff.sameInsured === 'boolean' && setters.setSameInsured) {
      setters.setSameInsured(handoff.sameInsured);
    }
    if (handoff.asegurado && setters.setAsegurado) {
      setters.setAsegurado(handoff.asegurado);
    }
  } else if (
    setters.setSameInsured
    && setters.setAsegurado
    && setters.setHasDriver
    && setters.setConductor
  ) {
    applyOcrPersonRoles(
      handoff.ocrData.cedula,
      handoff.ocrData.certificado,
      handoff.ocrData.licencia,
      {
        setSameInsured: setters.setSameInsured,
        setAsegurado: setters.setAsegurado,
        setHasDriver: setters.setHasDriver,
        setConductor: setters.setConductor,
      },
      handoff.ocrData.compra_venta,
    );
  }

  applyFuneralOcrCedulas();

  if (nauticalHandoff && !hasProductMetadata && handoff.metadataCanal) {
    store.setMetadataCanal({ ...store.metadataCanal, ...handoff.metadataCanal });
  }

  if (isTarjetaOcrHandoff(handoff)) {
    const fromTarjeta = handoff.tarjeta ? metadataFromTarjetaHandoff(handoff.tarjeta) : {};
    const meta = {
      ...(handoff.metadataCanal || {}),
      ...fromTarjeta,
      flujo: 'tarjeta',
    };
    const store = useWizardStore.getState();
    store.setMetadataCanal({ ...(store.metadataCanal || {}), ...meta });
    persistTarjetaMetadataCanal(meta);
  }

  setters.setOcrDone(true);
  setters.goTo(2);
  return true;
}

/** Siguiente paso: módulo emisión (planes product-emission). */
export function getEmisionContinueUrl(): string {
  const configured = import.meta.env.VITE_EMISION_CONTINUE_BASE as string | undefined;
  const base = (configured?.replace(/\/$/, '') || '/emision').replace(/\/$/, '');
  const params = new URLSearchParams({ flow: 'exelixi-catalog', wizardStep: '4' });

  try {
    const current = new URL(window.location.href);
    const sid = current.searchParams.get('sid');
    const nexusToken =
      current.searchParams.get('nexus_token')
      || sessionStorage.getItem('nexus_access_token_formulario');
    if (sid) params.set('sid', sid);
    if (nexusToken) params.set('nexus_token', nexusToken);
  } catch {
    /* ignore */
  }

  return `${base}/?${params.toString()}`;
}

/** Avanza al módulo emisión en flujo Exélixi (bridge o redirect con ?flow=exelixi-catalog). */
export function continueToEmisionModule(snapshot?: Partial<ExelixiWizardHandoff>): void {
  if (snapshot) {
    mergeExelixiWizardHandoff(snapshot);
  }

  if (typeof window.__bridgeAdvance === 'function') {
    void window.__bridgeAdvance({ exelixiCatalogFlow: true });
    return;
  }

  window.location.href = getEmisionContinueUrl();
}
