import type { BuilderCatalogProduct } from './exelixi-catalog';
import type { DiligenciaState } from './diligencia';
import type { PersonData } from '../types';

export const EXELIXI_OCR_HANDOFF_KEY = 'exelixi_ocr_handoff';

export type OcrDocType =
  | 'cedula'
  | 'cedula_titular'
  | 'cedula_beneficiario'
  | 'licencia'
  | 'certificado'
  | 'rif'
  | 'pasaporte'
  | 'compra_venta';

export interface OcrFields {
  nombre?: string;
  apellido?: string;
  identificacion?: string;
  tipoDoc?: string;
  placa?: string;
  marca?: string;
  modelo?: string;
  linea?: string;
  anio?: string;
  año?: string;
  serial?: string;
  serialMotor?: string;
  cilindrada?: string;
  color?: string;
  tipoCarnet?: 'nacional' | 'binacional';
  tipoPlaca?: 'nacional' | 'extranjera' | 'binacional';
  rif?: string;
  razonSocial?: string;
  /** RIF (SENIAT): domicilio fiscal sin estado ni zona postal. */
  direccionFiscal?: string | null;
  estadoFiscal?: string | null;
  zonaPostal?: string | null;
  fechaInscripcion?: string | null;
  fechaVencimiento?: string | null;
  nComprobante?: string | null;
  fechaNacimiento?: string;
  sexo?: string;
  estadoCivil?: string;
  numeroLicencia?: string;
  propietario?: string;
  propietarioIdentificacion?: string;
  identificacionPropietario?: string;
  tipoDocPropietario?: string;
  /** Documento de compra-venta (iTop R-095526). */
  nombreComprador?: string | null;
  apellidoComprador?: string | null;
  identificacionComprador?: string | null;
  tipoDocComprador?: string | null;
}

export interface ExelixiOcrHandoff {
  productId: string;
  product?: BuilderCatalogProduct;
  ocrData: Partial<Record<OcrDocType, OcrFields>>;
  itipoDiligencia?: 'S' | 'C';
  documentosRequeridos?: string[];
  documentHashes?: Record<string, string>;
  diligencia?: DiligenciaState | null;
  hasDriver?: boolean;
  conductor?: Partial<PersonData>;
  sameInsured?: boolean;
  asegurado?: Partial<PersonData>;
  tarjeta?: {
    cplan?: string | null;
    cproducto?: string | null;
    cproductor?: number | null;
    ccanalalt?: number | null;
    cramo?: string | null;
    bfactura?: 0 | 1;
    xcodigoUnico?: string;
    ctarjeta?: number | null;
    nombreProducto?: string | null;
    raw?: Record<string, unknown>;
  } | null;
  metadataCanal?: Record<string, unknown> | null;
  savedAt: number;
}
