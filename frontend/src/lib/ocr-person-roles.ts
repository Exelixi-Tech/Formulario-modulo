import type { PersonData } from '../types';
import type { OcrFields } from './exelixi-handoff-types';
import { extractTomadorFromCertificado, resolveOwnerTipoDoc } from './carnet-propietario';
import { compradorDesdeCompraVenta } from './compra-venta';

/**
 * Titular distinto del tomador sin estado, ciudad o dirección. Pasa cuando el OCR del carnet (paso 3)
 * crea el titular solo con identidad después de validar el paso 2; el Core y emision-api rechazan esa
 * emisión y Arys no puede registrar la membresía.
 */
export function titularSinDireccion(
  sameInsured: boolean | undefined,
  asegurado: Partial<PersonData> | undefined,
): boolean {
  if (sameInsured !== false) return false;
  const codigo = (v: unknown) => v != null && String(v).trim() !== '' && Number(v) > 0;
  return !codigo(asegurado?.cestado) || !codigo(asegurado?.cciudad) || !String(asegurado?.direccion ?? '').trim();
}

function normalizeIdentificacionDigits(raw?: string | null): string {
  return String(raw ?? '').replace(/\D/g, '');
}

const TIPOS_PERSONA_JURIDICA = new Set(['J', 'G', 'C']);

/**
 * Misma persona aunque un documento traiga la cédula y otro el RIF personal: el carnet INTT suele mostrar
 * V-19529692-0 (cédula + dígito verificador, a veces con un cero adelante: V-01234567-8). Con RIF de persona
 * jurídica (J/G/C) solo cuenta la coincidencia exacta.
 */
export function mismaIdentificacion(a: string, b: string, tipoDocB?: string | null): boolean {
  const x = a.replace(/^0+/, '');
  const y = b.replace(/^0+/, '');
  if (!x || !y) return false;
  if (x === y) return true;
  if (TIPOS_PERSONA_JURIDICA.has(String(tipoDocB ?? '').toUpperCase())) return false;
  const [corta, larga] = x.length < y.length ? [x, y] : [y, x];
  return larga.length === corta.length + 1 && larga.startsWith(corta);
}

function inferTipoDocFromRaw(raw?: string | null): string | null {
  const m = String(raw ?? '').trim().toUpperCase().match(/^([VEJGP])[-\s.]*\d/);
  if (!m) return null;
  return m[1] === 'G' ? 'J' : m[1];
}

function normalizePersonName(nombre?: string, apellido?: string): string {
  return `${nombre ?? ''} ${apellido ?? ''}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function extractPersonFromOcrFields(ocr?: OcrFields | null): Partial<PersonData> | null {
  if (!ocr) return null;

  const identificacion = normalizeIdentificacionDigits(ocr.identificacion);
  const nombre = ocr.nombre ?? '';
  const apellido = ocr.apellido ?? '';

  if (!identificacion && !nombre && !apellido) return null;

  return {
    nombre,
    apellido,
    identificacion,
    tipoDoc: ocr.tipoDoc ?? inferTipoDocFromRaw(ocr.identificacion) ?? 'V',
    licencia: ocr.numeroLicencia ?? '',
    fechaNac: ocr.fechaNacimiento ?? '',
  };
}

function resolveCarnetId(cert?: OcrFields | null): string {
  if (!cert) return '';
  return normalizeIdentificacionDigits(
    cert.identificacion
    || cert.identificacionPropietario
    || cert.propietarioIdentificacion,
  );
}

export interface OcrPersonRolesResult {
  sameInsured: boolean;
  /** El titular sale del documento de compra-venta (comprador ≠ tomador). */
  titularFromCompraVenta?: boolean;
  asegurado?: Partial<PersonData>;
  hasDriver: boolean;
  conductor?: Partial<PersonData>;
}

/**
 * Titular del carnet + conductor habitual según discrepancias OCR (RCV).
 * Con documento de compra-venta (iTop R-095526) el titular es el comprador, no el dueño del certificado
 * (que sigue a nombre de quien vende): si el comprador es la persona de la cédula, tomador = asegurado.
 */
export function resolveOcrPersonRoles(
  cedula?: OcrFields | null,
  certificado?: OcrFields | null,
  licencia?: OcrFields | null,
  compraVenta?: OcrFields | null,
): OcrPersonRolesResult {
  const cedulaId = normalizeIdentificacionDigits(cedula?.identificacion);
  const comprador = compradorDesdeCompraVenta(compraVenta);
  const carnetId = comprador ? normalizeIdentificacionDigits(comprador.identificacion) : resolveCarnetId(certificado);
  const licenciaId = normalizeIdentificacionDigits(licencia?.identificacion);

  let sameInsured = true;
  let titularFromCompraVenta = false;
  let asegurado: Partial<PersonData> | undefined;

  const carnetTipoDoc = comprador ? (comprador.tipoDoc ?? null) : certificado ? resolveOwnerTipoDoc(certificado) : null;
  const hayDiscrepanciaCarnet = !!cedulaId && !!carnetId && !mismaIdentificacion(cedulaId, carnetId, carnetTipoDoc);
  if (comprador) {
    if (hayDiscrepanciaCarnet) {
      sameInsured = false;
      titularFromCompraVenta = true;
      asegurado = comprador;
    }
  } else if (hayDiscrepanciaCarnet && certificado) {
    const titularCarnet = extractTomadorFromCertificado(certificado);
    sameInsured = false;
    asegurado = {
      identificacion: titularCarnet?.identificacion ?? carnetId,
      tipoDoc:
        carnetTipoDoc
        ?? titularCarnet?.tipoDoc
        ?? inferTipoDocFromRaw(certificado.identificacion ?? certificado.propietarioIdentificacion)
        ?? 'V',
      nombre: titularCarnet?.nombre ?? '',
      apellido: titularCarnet?.apellido ?? '',
      fechaNac: '',
    };
  }

  const fromLicencia = extractPersonFromOcrFields(licencia);
  const cedulaName = normalizePersonName(cedula?.nombre, cedula?.apellido);
  // Con compra-venta, el «dueño» del vehículo para comparar la licencia es el comprador.
  const titularCarnet = comprador ?? (certificado ? extractTomadorFromCertificado(certificado) : null);
  const carnetName = titularCarnet
    ? normalizePersonName(titularCarnet.nombre, titularCarnet.apellido)
    : '';
  const licenciaName = normalizePersonName(licencia?.nombre, licencia?.apellido);

  const idDistinta =
    !!licenciaId
    && (!cedulaId || !mismaIdentificacion(licenciaId, cedulaId))
    && (!carnetId || !mismaIdentificacion(licenciaId, carnetId, carnetTipoDoc));

  const nombreDistinto =
    !licenciaId
    && !!licenciaName
    && (!cedulaName || licenciaName !== cedulaName)
    && (!carnetName || licenciaName !== carnetName);

  if (fromLicencia && (idDistinta || nombreDistinto)) {
    return {
      sameInsured,
      titularFromCompraVenta,
      asegurado,
      hasDriver: true,
      conductor: fromLicencia,
    };
  }

  return { sameInsured, titularFromCompraVenta, asegurado, hasDriver: false };
}

export interface OcrPersonRoleSetters {
  setSameInsured: (v: boolean) => void;
  setAsegurado: (data: Partial<PersonData>) => void;
  setHasDriver: (v: boolean) => void;
  setConductor: (data: Partial<PersonData>) => void;
  /** Titular actual del store: si es la misma persona del carnet, no se pisa lo que ya se llenó. */
  getAsegurado?: () => Partial<PersonData> | undefined;
}

/**
 * Datos del titular del carnet a aplicar sin borrar lo ya completado. Si el titular actual es la misma
 * persona (misma identificación), solo se llenan los campos vacíos: al volver del paso 2 al 3 el OCR se
 * reaplica y antes ponía fechaNac '' (y pisaba nombre/apellido corregidos), y Pagos bloqueaba el cobro.
 */
export function titularOcrSinPisar(
  actual: Partial<PersonData> | undefined,
  delCarnet: Partial<PersonData>,
): Partial<PersonData> {
  const id = (v: unknown) => normalizeIdentificacionDigits(String(v ?? ''));
  if (!actual || !id(actual.identificacion) || id(actual.identificacion) !== id(delCarnet.identificacion)) {
    return delCarnet;
  }
  const out: Partial<PersonData> = {};
  for (const [k, v] of Object.entries(delCarnet) as [keyof PersonData, unknown][]) {
    const previo = actual[k];
    if (previo == null || String(previo).trim() === '') (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function applyOcrPersonRoles(
  cedula: OcrFields | undefined,
  certificado: OcrFields | undefined,
  licencia: OcrFields | undefined,
  setters: OcrPersonRoleSetters,
  /** Documento de compra-venta (iTop R-095526): el comprador es el titular. */
  compraVenta?: OcrFields,
): void {
  const roles = resolveOcrPersonRoles(cedula, certificado, licencia, compraVenta);

  setters.setSameInsured(roles.sameInsured);
  if (roles.asegurado) {
    const patch = titularOcrSinPisar(setters.getAsegurado?.(), roles.asegurado);
    if (Object.keys(patch).length) setters.setAsegurado(patch);
  }

  if (roles.hasDriver && roles.conductor) {
    setters.setHasDriver(true);
    setters.setConductor(roles.conductor);
  }
}

export function applyOcrPersonRolesFromDocuments(
  documents: Partial<Record<'cedula' | 'licencia' | 'certificado' | 'compra_venta', { ocr?: OcrFields }>>,
  setters: OcrPersonRoleSetters,
): void {
  applyOcrPersonRoles(
    documents.cedula?.ocr,
    documents.certificado?.ocr,
    documents.licencia?.ocr,
    setters,
    documents.compra_venta?.ocr,
  );
}
