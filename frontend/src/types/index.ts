export type DocType =
  | 'cedula'
  | 'cedula_titular'
  | 'cedula_beneficiario'
  | 'licencia'
  | 'certificado'
  | 'rif'
  | 'pasaporte'
  /** Documento de compra-venta del vehículo usado (iTop R-095526). */
  | 'compra_venta'
  | 'embarcacion'
  | 'renave'
  | 'navegabilidad'
  | 'acta_constitutiva'
  | 'cedula_rep_legal'
  | 'recibo_servicio'
  | 'referencia_bancaria'
  | 'declaracion_islr';

export type { DiligenciaState, TipoDiligencia } from '../lib/diligencia';

/** Producto de seguro que se está suscribiendo en el flujo. */
export type ProductId = 'rcv' | 'funerario' | 'patrimoniales' | 'bien';

export type CampoEmbarcacion = 'nombre' | 'tipo' | 'materialCasco' | 'marca' | 'modelo' | 'ano' | 'serial' | 'matricula'
  | 'puerto' | 'uso' | 'arqueoBruto' | 'arqueoNeto' | 'motores' | 'nacionalidad' | 'adquisicion' | 'navegacion';

export interface PatrimonialesData {
  embarcacion?: Partial<Record<CampoEmbarcacion, string>>;
  xdescrip1?: string;
  xdescrip2?: string;
  xdescrip3?: string;
  xdescrip4?: string;
  datosBien: string;
  tipo: string;
  descripcion: string;
}

export type BienData = PatrimonialesData;

export type DocStatus = 'idle' | 'uploading' | 'processing' | 'done' | 'error';

export interface DocumentFile {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  url: string;
}

export interface NauticalOcrFields {
  documentoTipo?: 'embarcacion' | 'renave' | 'navegabilidad' | 'desconocido';
  nombreEmbarcacion?: string | null;
  matricula?: string | null;
  tipoEmbarcacion?: string | null;
  materialCasco?: string | null;
  uso?: string | null;
  marca?: string | null;
  modelo?: string | null;
  ano?: string | null;
  serial?: string | null;
  motores?: string | null;
  arqueoBruto?: string | null;
  arqueoNeto?: string | null;
  puertoBase?: string | null;
  nacionalidad?: string | null;
  fechaAdquisicion?: string | null;
  areaNavegacion?: string | null;
  fechaVencimiento?: string | null;
  propietario?: string | null;
  identificacionPropietario?: string | null;
  tipoDocPropietario?: string | null;
  domicilioPropietario?: string | null;
}

export interface OcrResult extends NauticalOcrFields {
  nombre?: string;
  apellido?: string;
  identificacion?: string;
  tipoDoc?: string;
  fechaNacimiento?: string;
  sexo?: string;
  estadoCivil?: string;
  numeroLicencia?: string;
  categoria?: string;
  vencimiento?: string;
  placa?: string;
  linea?: string;
  año?: string;
  serialMotor?: string;
  cilindrada?: string;
  tipoCarnet?: 'nacional' | 'binacional';
  tipoPlaca?: 'nacional' | 'extranjera' | 'binacional';
  color?: string;
  rif?: string;
  razonSocial?: string | null;
  /** RIF (SENIAT): domicilio fiscal sin estado ni zona postal. */
  direccionFiscal?: string | null;
  estadoFiscal?: string | null;
  zonaPostal?: string | null;
  fechaInscripcion?: string | null;
  nComprobante?: string | null;
  /** Documento de compra-venta (iTop R-095526): comprador = titular asegurado propuesto. */
  nombreComprador?: string | null;
  apellidoComprador?: string | null;
  identificacionComprador?: string | null;
  tipoDocComprador?: string | null;
}

export interface DocumentState {
  status: DocStatus;
  progress: number;
  file?: DocumentFile;
  ocr?: OcrResult;
  error?: string;
  hash?: string;
}

export type TomadorData = {
  tipoDoc: string;
  identificacion: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  email2: string;
  fechaNac: string;
  sexo: string;
  estadoCivil: string;
  estado: string;
  ciudad: string;
  direccion: string;
  /** Declara ser Persona Políticamente Expuesta (requerido por La Mundial). */
  personaPoliticamenteExpuesta: boolean;
  /** Declaración de fe: datos ciertos, completos y autorización de consulta (emisiones La Mundial). */
  declaraVeracidad?: boolean;
  /** Acepta los Términos y Condiciones de contratación electrónica La Mundial. */
  aceptaTerminos?: boolean;
  /** País de la dirección (mapaises.cpais): 58 Venezuela (default), 57 Colombia (placa extranjera). */
  cpais?: number;
  /** Código numérico La Mundial del estado (cestado). Se obtiene del selector de catálogo. */
  cestado?: number;
  /** Código numérico La Mundial de la ciudad (cciudad). Se obtiene del selector de catálogo. */
  cciudad?: number;
  /** Circular SAA-02-1079-2026 — código profesión La Mundial (maprofes). */
  cprofesion?: number | string;
  /** Código ocupación La Mundial (maocupac). */
  cocupacion?: number | string;
  cactividad?: number | string;
  xprofesion?: string;
  xocupacion?: string;
  xactividad?: string;
  /**
   * true: cprofesion es profesión y cocupacion ocupación. Sin la marca, cprofesion trae la ocupación
   * (versión anterior del formulario) y la emisión la guarda como ocupación.
   */
  ocupacionSeparada?: boolean;
  itipoDiligencia?: 'S' | 'C';
  peso?: string;
  estatura?: string;
};

/** Profesión, ocupación y actividad económica (mismos campos que el tomador). */
export type ProfesionOcupacionFields = Pick<
  TomadorData,
  'cprofesion' | 'xprofesion' | 'cocupacion' | 'xocupacion' | 'cactividad' | 'xactividad' | 'ocupacionSeparada'
>;

export type PersonData = ProfesionOcupacionFields & {
  nombre: string;
  apellido: string;
  identificacion: string;
  tipoDoc?: string;
  fechaNac?: string;
  parentesco?: string;
  pporcen?: number;
  licencia?: string;
  relacion?: string;
  telefono?: string;
  email?: string;
  sexo?: string;
  estadoCivil?: string;
  estado?: string;
  /** País de la dirección (mapaises.cpais): 58 Venezuela (default), 57 Colombia. */
  cpais?: number;
  cestado?: number;
  ciudad?: string;
  cciudad?: number;
  direccion?: string;
  /** Peso en kg (maclient.npeso). */
  peso?: string;
  /** Estatura en metros (maclient.nestatura). */
  estatura?: string;
};

export interface PlanParentesco {
  cparen: number;
  xparentesco: string;
  min_edad: number;
  max_edad: number;
}

export interface Plan {
  /** Código del plan en Sis2000 (ej. "RCVBAS", "Auto"). Se envía al backend en quote/emit. */
  cplan?: string;
  name: string;
  price: string;
  priceNum: number;
  tag: string;
  desc: string;
  benefits: string[];
  /** Suma asegurada (USD) — máximo cubierto por la póliza */
  sumaAsegurada: number;
  /** Sufijo opcional para la suma asegurada (ej. "/unidad") */
  sumaAseguradaUnit?: string;
  /** Parentescos admitidos por el plan (GET/POST personas/planes). */
  parentescos?: PlanParentesco[];
}

export type PaymentMethod = 'card' | 'transfer' | 'mobile' | 'otp';

/**
 * Persona (asegurado o beneficiario) del producto Funerario.
 * Mapea a los campos de la API de Personas de La Mundial:
 *  - tipoDoc          → icedula_* (V, E, J, G)
 *  - identificacion   → xrif_*
 *  - parentesco       → nparentesco_* (1=Titular, 2=Cónyuge, 3=Hijo…)
 */
export interface FuneralPerson extends ProfesionOcupacionFields {
  tipoDoc: string;
  identificacion: string;
  nombre: string;
  apellido: string;
  fechaNac: string;
  sexo: string;
  /** Código de parentesco La Mundial (1=Titular, 2=Cónyuge, 3=Hijo(a)…). */
  parentesco: string;
  /** % de beneficio (pebenefi.pporce). La suma de todos debe ser 100. */
  pporcen?: number;
  telefono?: string;
  email?: string;
  estadoCivil?: string;
  estado?: string;
  /** País de la dirección (mapaises.cpais): 58 Venezuela (default), 57 Colombia. */
  cpais?: number;
  cestado?: number;
  ciudad?: string;
  cciudad?: number;
  direccion?: string;
  /** Peso en kg (maclient.npeso). */
  peso?: string;
  /** Estatura en metros (maclient.nestatura). */
  estatura?: string;
}

/**
 * Datos del producto Funerario (personas). Se llena en el paso 3 cuando el
 * producto activo es `funerario`, en lugar de los datos de vehículo.
 */
export interface FuneralData {
  /** Personas aseguradas. El primer elemento es el titular (parentesco=1). */
  asegurados: FuneralPerson[];
  /** Beneficiarios de la póliza (opcional según el plan). */
  beneficiarios: FuneralPerson[];
  /** Frecuencia de pago (A, S, C, T, M). */
  frecuencia: string;
  /** Declara haber sido diagnosticado con alguna enfermedad. */
  diagnosticoEnfermedad: boolean;
  /** Descripción de la enfermedad (si diagnosticoEnfermedad = true). */
  descripcionEnfermedad: string;
  /** Acepta términos y condiciones (obligatorio para emitir). */
  aceptaTerminos: boolean;
  /** Respuestas del cuestionario de salud (paso emisión / modal). */
  healthAnswers?: Record<string, unknown>;
  /** true cuando el cuestionario fue completado. */
  healthQuestionnaireDone?: boolean;
}

export interface VehicleData {
  placa: string;
  /** Tipo de placa: nacional (VE), extranjera o binacional (Colombia). */
  tipoPlaca: 'nacional' | 'extranjera' | 'binacional';
  marca: string;   // nombre descriptivo (ej. "TOYOTA") — para display
  modelo: string;  // nombre descriptivo (ej. "COROLLA") — para display
  año: string;
  color: string;
  serial: string;
  uso: string;
  /** Código INMA de marca (ej. "074") — set al elegir en selector de catálogo */
  cmarca?: string;
  /** Código INMA de modelo (ej. "005") — set al elegir en selector de catálogo */
  cmodelo?: string;
  /** Código INMA de versión (ej. "05") — set al elegir en selector de catálogo */
  cversion?: string;
  /** Uso tarifario de la versión INMA (ccategotr) — se matchea con ccategoria_uso */
  ccategotr?: number | string;
  /** Código La Mundial de categoría de uso (numérico) — set por getCategoriasUso al elegir versión */
  ccategoria_uso?: number | string;
  /** Etiqueta legible de la categoría de uso (ej. "Auto particular") — para display */
  xcategoria_uso?: string;
  /** Tipo de vehículo INMA (1=particular, 2=rústico, 3=carga…) — set al elegir versión. Usado en planesRcv. */
  ctipo?: number;
  /** Serial del motor — opcional, máx. 20 caracteres. Aparece en el documento del vehículo. */
  serialMotor?: string;
  /** Cilindrada CC (carnet binacional Colombia). */
  cilindrada?: string;
  /** Variante del carnet OCR: nacional (VE) o binacional (CO). */
  tipoCarnet?: 'nacional' | 'binacional';
  /** Peso del vehículo en toneladas — solo categoría de uso 11 (>12 TM). */
  ntoneladas?: number;
  /** Porcentaje recargo RCV (masustac.porcenta). 0 = No aplica. */
  precargorcv?: number;
  /** Código masustac.csustanc del recargo seleccionado (auditoría). */
  csustanc_rcv?: string;
  /** Etiqueta masustac.xsustanc del recargo seleccionado. */
  xsustanc_rcv?: string;
}

export interface PolicyQuote {
  /** Prima anual en bolivares (VES). */
  mprima: number;
  /** Prima anual en dolares (USD). */
  mprimaext: number;
  /** Tasa de cambio Bs/USD usada en la cotizacion. */
  ptasa: number;
  /** Etiqueta legible del vehiculo cotizado (ej. "TOYOTA / COROLLA"). */
  vehicleLabel?: string;
  /** Indica si La Mundial uso el catalogo por defecto (vehiculo no encontrado). */
  vehicleFallback?: boolean;
}

export type QuoteState = 'idle' | 'loading' | 'ready' | 'error';

export interface IssuedPolicy {
  /** Numero de poliza La Mundial (ej. "18-1-0000048127"). Tambien expuesto como `number`. */
  number: string;
  cnpoliza: string;
  /** Numero de recibo La Mundial (ej. "18-100143232"). */
  cnrecibo?: string;
  /** URL al PDF emitido por La Mundial. */
  urlpoliza?: string;
  /** Identificador interno (no es el numero oficial). */
  internalPolicyId?: string;
  ncuota?: number;
  emittedAt: string;
  quote?: PolicyQuote;
}

export interface WizardState {
  step: number;
  /** Producto activo del flujo (rcv | funerario). Se propaga entre módulos. */
  product: ProductId;
  documents: Record<DocType, DocumentState>;
  ocrDone: boolean;
  tomador: TomadorData;
  /** Datos del producto Funerario (personas). Solo se usa si product = 'funerario'. */
  funeral: FuneralData;
  /** Datos del bien asegurado cuando product = 'patrimoniales' o flujo de bienes. */
  patrimoniales: PatrimonialesData;
  sameInsured: boolean;
  asegurado: PersonData;
  /** True cuando quien rellena el formulario NO es quien va a pagar la póliza. */
  differentPayer: boolean;
  /** Datos del pagador alternativo cuando differentPayer = true. */
  pagador: PersonData;
  hasBeneficiary: boolean;
  beneficiario: PersonData;
  /** Beneficiario final del tomador J (contrato nest-api `beneficiario_final`). null si no aplica. */
  beneficiario_final: import('../lib/beneficiario-final').BeneficiarioFinal | null;
  /** Beneficiario final del titular J distinto del tomador (solo RCV; `beneficiario_final_titular`). */
  beneficiario_final_titular: import('../lib/beneficiario-final').BeneficiarioFinal | null;
  /** Estado del BF del J por persona (tom_/aseg_): ya cargado, actual y decisión «mismo/cambió». */
  bfMeta: import('../lib/beneficiario-final').BfMetaMap;
  hasDriver: boolean;
  conductor: PersonData;
  vehicle: VehicleData;
  category: string;
  selectedPlan: Plan | null;
  paymentMethod: PaymentMethod;
  policy: IssuedPolicy | null;
  /** Cotizacion vigente desde La Mundial (mprima/mprimaext/ptasa). */
  quote: PolicyQuote | null;
  /** Estado de la cotizacion para feedback en UI. */
  quoteState: QuoteState;
  /** Mensaje de error de la cotizacion (si quoteState === 'error'). */
  quoteError: string | null;
  /** Snapshot del vehiculo con el que se hizo la ultima cotizacion. Sirve para
   *  invalidar la quote si cambian datos relevantes (placa, marca, modelo, año, uso). */
  quoteVehicleSignature: string | null;
  /** Circular SAA-02-1079-2026 — clasificación DDS/DDC. */
  diligencia: import('../lib/diligencia').DiligenciaState | null;
  /** Metadata SSO del token Nexus (cproductor, cusuario, etc.). */
  metadataCanal: Record<string, unknown> | null;
}
