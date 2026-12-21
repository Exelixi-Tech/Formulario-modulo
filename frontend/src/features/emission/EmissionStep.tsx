import { useCallback, useEffect, useRef, useState } from 'react';
import { useWizardStore } from '../../store/wizardStore';
import { Field, Input, Textarea } from '../../components/ui/FormField';
import { IdentityInput } from '../../components/ui/IdentityInput';
import { useTomadorFijoDeCotizacion } from '../../lib/cotizacion-formulario';
import { ToggleSwitch } from '../../components/ui/ToggleSwitch';
import { SearchSelect } from '../../components/ui/SearchSelect';
import { PersonLocationFields } from '../../components/PersonLocationFields';
import { isExtranjeroCarnet } from '../../lib/ocr-binacional';
import { useCatalogs, useCiudades, useEstadosPais } from '../../hooks/useCatalogs';
import { useProductConfig } from '../../hooks/useProductConfig';
import { isExelixiCatalogFlow } from '../../lib/exelixi-catalog';
import { isCotizadorFlow } from '../../lib/cotizador-flow';
import { getProductId, isFunerario, isPatrimoniales, isRcvLaMundialFlow, usesFuneralStep, usesPatrimonialesStep } from '../../lib/product';
import {
  cedulaTienePolizaVigente,
  polizaVigenteCramo,
  polizaVigenteLabel,
} from '../../lib/funeral-cedula-check';
import { isViajeroPersonasCanal } from '../../lib/viajero-canal';
import {
  diligenciaLabel,
  isPersonaJuridica,
  preClasificarDiligencia,
} from '../../lib/diligencia';
import { consultarBeneficiarioFinal, searchProprietary } from '../../lib/api';
import {
  buildProprietaryCid,
  mapProprietaryToPerson,
  sis2000EmptyFill,
  type PersonFormPatch,
  type ProprietaryInfo,
} from '../../lib/map-proprietary';
import { funeralOcrIdentityPatch, funeralRoleFromPrefix } from '../../lib/funeral-ocr-apply';
import { toast } from '../../store/toastStore';
import { User, Heart, ShieldAlert, FileText, Users } from 'lucide-react';
import { BeneficiarioFinalBlock } from './BeneficiarioFinalBlock';
import { BeneficiarioFinalPregunta } from './BeneficiarioFinalPregunta';
import { BeneficiarioFinalAvisoConsulta } from './BeneficiarioFinalAvisoConsulta';
import { useBfDeEmpresa } from './useBfDeEmpresa';
import {
  exigeBeneficiarioFinal,
  beneficiarioFinalActivo,
  estadoBeneficiarioFinal,
  type BfDecision,
  type BeneficiarioFinalActual,
  bfMetaVigente,
  decidirBfMeta,
  bfDebeConsultar,
  bfSeccionCompleta,
  normalizarCadenaBeneficiarioFinal,
  validateCadenaBeneficiarioFinal,
  claveBf,
  type BfConsultas,
} from '../../lib/beneficiario-final';
import { formatTelefono, isValidPhonePrefix } from '../../lib/phone';
import { PERSON_FIELD_LIMITS, clipPersonField } from '../../lib/field-limits';
import {
  migrateOcupacionSeparada,
  pickProfesionOcupacion,
  resolveProfesionOcupacionCodes,
  validateProfesionOcupacion,
} from '../../lib/profesion-ocupacion';
import { ProfesionOcupacionFields } from '../../components/ProfesionOcupacionFields';
import {
  PASAPORTE_MAX_LENGTH,
  isPasaporteTipoDoc,
  secondaryIdentificacionMax,
  validatePasaporte,
  validateSecondaryPersonIdentificacion,
} from '../../lib/person-identificacion';
import { validateTitularAseguradoNatural } from '../../lib/persona-natural';
import {
  beneficiarioJuridicoPermitido,
  resolvePersonaJuridica,
  validateRifBeneficiarioJuridico,
  validateRifJuridicoEmitible,
} from '../../lib/tomador-juridico';
import {
  rcvIdentityKeepFromOcr,
  resolveRcvOcrIdentDigits,
  resolveRcvTitularTipoDocFromCert,
  shouldRunRcvSis2000Lookup,
} from '../../lib/rcv-titular-identity';
import type { FuneralPerson } from '../../types';
import { shouldUseTarjetaPublicApi } from '../../lib/rcv-tarjeta-flow';
import { syncTitularFromTomador } from '../../lib/funeral-sync';
import { mismaIdentificacion, resolveOcrPersonRoles } from '../../lib/ocr-person-roles';
import { compradorDesdeCompraVenta } from '../../lib/compra-venta';
import { errorNombreNoEsDato } from '../../lib/nombre-no-es-dato';
import { TitularDistintoOcrAlert, TITULAR_SECTION_ANCHOR } from './TitularDistintoOcrAlert';

/** Años cumplidos desde YYYY-MM-DD (calendario, sin UTC). */
function edadCumplida(iso?: string): number | null {
  const m = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const n = new Date();
  let e = n.getFullYear() - y;
  if (n.getMonth() + 1 < mo || (n.getMonth() + 1 === mo && n.getDate() < d)) e--;
  return e >= 0 ? e : null;
}

function validateFecha(iso?: string, isJuridica = false): string | undefined {
  const raw = String(iso || '').trim();
  if (!raw) {
    return isJuridica
      ? 'La fecha de constitución es obligatoria'
      : 'La fecha de nacimiento es obligatoria';
  }
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    return 'Ingresa una fecha válida';
  }
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900) {
    return 'El año no puede ser menor a 1900';
  }
  const dt = new Date(y, mo - 1, d);
  if (
    dt.getFullYear() !== y ||
    dt.getMonth() + 1 !== mo ||
    dt.getDate() !== d
  ) {
    return 'La fecha ingresada no es válida';
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (dt > today) {
    return 'La fecha no puede ser mayor a hoy';
  }
  return undefined;
}

function emptyFuneralBeneficiario(pporcen = 100): FuneralPerson {
  return {
    tipoDoc: 'V',
    identificacion: '',
    nombre: '',
    apellido: '',
    fechaNac: '',
    sexo: '',
    parentesco: '',
    pporcen,
  };
}

/** Hay datos de beneficiario (OCR o captura). Un renglón vacío no obliga el paso. */
function funeralBeneficiarioTieneDatos(b: FuneralPerson | undefined): boolean {
  if (!b) return false;
  return Boolean(
    (b.identificacion ?? '').trim()
    || (b.nombre ?? '').trim()
    || (b.apellido ?? '').trim()
    || (b.fechaNac ?? '').trim()
    || (b.parentesco ?? '').trim()
    || (b.sexo ?? '').trim(),
  );
}

function parseBodyMetric(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

function estaturaError(v: unknown): string | undefined {
  const n = parseBodyMetric(v);
  if (n == null) return 'La estatura es obligatoria';
  if (n < 0.5 || n > 2.5) return 'Indica la estatura en metros (ej. 1.70)';
  return undefined;
}

function pesoError(v: unknown): string | undefined {
  const n = parseBodyMetric(v);
  if (n == null) return 'El peso es obligatorio';
  if (n < 2 || n > 400) return 'Indica el peso en kilogramos';
  return undefined;
}

export function SectionCard({
  title,
  description,
  Icon,
  children,
  statusLabel,
  statusTone = 'neutral',
}: {
  title: string;
  description?: string;
  Icon: React.ElementType;
  children: React.ReactNode;
  statusLabel?: string;
  statusTone?: 'neutral' | 'warning' | 'success';
}) {
  const toneClasses =
    statusTone === 'warning'
      ? 'bg-amber-50 text-amber-700 border-amber-200'
      : statusTone === 'success'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';

  return (
    <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden hover:border-slate-300 transition-colors">
      <div className="flex items-start gap-3 p-4 sm:p-5 pb-4 border-b border-slate-100">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-500 grid place-items-center flex-shrink-0 shadow-[0_4px_14px_rgba(15, 26, 90,0.3)]">
          <Icon size={16} className="text-white" strokeWidth={2.2} />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-display font-bold text-slate-900 text-[0.95rem] leading-tight">{title}</h3>
          {description && (
            <p className="text-[0.78rem] text-slate-500 mt-1 leading-relaxed">{description}</p>
          )}
        </div>
        {statusLabel && (
          <div className="flex-shrink-0">
            <span
              className={`inline-flex items-center px-2 py-1 rounded-md border text-[0.6rem] font-bold uppercase tracking-wider ${toneClasses}`}
            >
              {statusLabel}
            </span>
          </div>
        )}
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
}

interface ValidationErrors {
  [key: string]: string;
}

const CLIENT_FIELD_ORDER = [
  'identificacion', 'nombre', 'apellido', 'telefono', 'email',
  'fechaNac', 'sexo', 'estatura', 'peso', 'estadoCivil', 'estado', 'ciudad', 'direccion',
];
const CLIENT_PREFIXES = ['tom_', 'aseg_', 'benef_'];

function focusClientError(errors: ValidationErrors) {
  const extras = Object.keys(errors)
    .filter((k) => !CLIENT_PREFIXES.some((p) => CLIENT_FIELD_ORDER.some((f) => k === `${p}${f}`)))
    .sort();
  const ordered = [
    ...CLIENT_PREFIXES.flatMap((p) => CLIENT_FIELD_ORDER.map((f) => `${p}${f}`)),
    'tom_profesion',
    'tom_ocupacion',
    'aseg_profesion',
    'aseg_ocupacion',
    ...extras,
  ];
  const first = ordered.find((k) => errors[k]);
  const msg = (first && errors[first]) || 'Revisa los campos obligatorios marcados en rojo.';
  toast.warning('No se puede continuar', msg, 6000);
  if (!first) return;
  window.requestAnimationFrame(() => {
    const box = document.getElementById(`cli-${first}`);
    box?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const control = box?.querySelector<HTMLElement>('input, select, textarea, button');
    control?.focus();
  });
}

const emailRe   = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const EMPRESA_ID = Number(import.meta.env.VITE_EMPRESA_ID ?? 1);

function onlyLetters(v: string): string {
  return v.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ\s]/g, '');
}

function clipLetters(v: string, max: number): string {
  return onlyLetters(v).slice(0, max);
}

export function EmissionStep() {
  const {
    tomador, setTomador,
    sameInsured, setSameInsured,
    asegurado, setAsegurado,
    hasBeneficiary, setHasBeneficiary,
    beneficiario, setBeneficiario,
    funeral, setFuneral,
    diligencia, setDiligencia,
    metadataCanal,
    beneficiario_final, setBeneficiarioFinal, bfMeta, setBfMeta,
    beneficiario_final_titular, setBeneficiarioFinalTitular,
  } = useWizardStore();

  const catalogs = useCatalogs();
  const exelixiFlow = isExelixiCatalogFlow();
  const tarjetaFlow = shouldUseTarjetaPublicApi();
  const isRcvEmision = isRcvLaMundialFlow() && !isCotizadorFlow();
  const tomadorFijo = useTomadorFijoDeCotizacion();
  const producto = getProductId();
  const { config: formConfig } = useProductConfig(EMPRESA_ID, producto, 'formulario');
  // Personas (funerario, vida, AP, salud…): profesión y ocupación del tomador y del titular.
  const personasProfesionFlow = (isFunerario() || usesFuneralStep()) && !exelixiFlow && !isCotizadorFlow();
  // Titular y asegurados de personas: solo V/E/P (J/G/C solo el tomador), también en flujo catálogo Exélixi.
  const personasNaturalesFlow = (isFunerario() || usesFuneralStep()) && !isCotizadorFlow();
  const pideProfesion = isRcvEmision || personasProfesionFlow;
  const showProfesion = pideProfesion && formConfig?.campos?.cprofesion?.activo !== false;
  const showOcupacion = pideProfesion && formConfig?.campos?.cocupacion?.activo !== false;
  const showActividad = pideProfesion && formConfig?.campos?.cactividad?.activo !== false;
  const profesionVisible = { profesion: showProfesion, ocupacion: showOcupacion, actividad: showActividad };
  const esPJ = isPersonaJuridica(tomador.tipoDoc);
  /** Regla común de persona jurídica (RCV, patrimoniales y tomador de personas). */
  const juridicaDe = (tipoDoc: string | undefined, prefix: string) =>
    resolvePersonaJuridica(tipoDoc, {
      prefix,
      rcv: isRcvEmision,
      patrimoniales: isPatrimoniales(),
      personas: personasProfesionFlow,
    });
  // Beneficiario final (como SysIP): obligatorio si el tomador es J (G y C no entran), en RCV,
  // patrimoniales y personas; en RCV también si el titular es J y distinto del tomador.
  const soloDigitos = (v: unknown) => String(v ?? '').replace(/\D/g, '');
  const bfFlow = beneficiarioFinalActivo() && (isRcvEmision || isPatrimoniales() || usesPatrimonialesStep() || personasNaturalesFlow);
  // Si Sis2000 ya trae el BF del J (clientAtr.cbenefenj) se pregunta «¿Sigue siendo el mismo?»:
  // «Sí» no manda bloque; «No, cambió» pide el bloque vacío y viaja con reemplazar: true.
  // Todo vive en el store (el paso se desmonta al salir): la respuesta vale solo para el documento
  // consultado (si cambia el documento, se invalida y se vuelve a preguntar).
  const bfMetaDe = (prefix: string, doc: string) => bfMetaVigente(bfMeta, prefix, doc);
  const bfDecisionDe = (prefix: string, doc: string): BfDecision => bfMetaDe(prefix, doc)?.decision ?? '';
  const bfActual: Record<string, BeneficiarioFinalActual | null> = {
    tom_: bfMetaDe('tom_', tomador.identificacion)?.actual ?? null,
    aseg_: bfMetaDe('aseg_', asegurado.identificacion)?.actual ?? null,
  };
  const bfEsJTomador = bfFlow && exigeBeneficiarioFinal(tomador.tipoDoc);
  const bfEsJTitular =
    bfFlow && isRcvEmision && sameInsured === false && exigeBeneficiarioFinal(asegurado.tipoDoc)
    && soloDigitos(asegurado.identificacion) !== soloDigitos(tomador.identificacion);
  // Automático con solo tener el documento J (OCR, precargado, V→J): no depende de salir del campo.
  // Si falla tras los reintentos NO se asume empresa nueva: estado 'sin_consulta' + aviso con «Reintentar».
  const bfConsTomador = useBfDeEmpresa('tom_', bfEsJTomador, tomador.identificacion);
  const bfConsTitular = useBfDeEmpresa('aseg_', bfEsJTitular, asegurado.identificacion);
  const bfDecTom = bfDecisionDe('tom_', soloDigitos(tomador.identificacion));
  const bfDecTit = bfDecisionDe('aseg_', soloDigitos(asegurado.identificacion));
  const bfEstadoTomador = estadoBeneficiarioFinal(
    bfMetaDe('tom_', tomador.identificacion)?.tieneBf === true, bfDecTom,
    bfConsTomador.error && !bfMetaDe('tom_', tomador.identificacion));
  const bfEstadoTitular = estadoBeneficiarioFinal(
    bfMetaDe('aseg_', asegurado.identificacion)?.tieneBf === true, bfDecTit,
    bfConsTitular.error && !bfMetaDe('aseg_', asegurado.identificacion));
  const bfTomador = bfEsJTomador && (bfEstadoTomador === 'nuevo' || bfEstadoTomador === 'sin_consulta' || bfEstadoTomador === 'cambio');
  const bfTitular = bfEsJTitular && (bfEstadoTitular === 'nuevo' || bfEstadoTitular === 'sin_consulta' || bfEstadoTitular === 'cambio');
  const bfPreguntaTomador = bfEsJTomador && bfEstadoTomador === 'preguntar';
  const bfPreguntaTitular = bfEsJTitular && bfEstadoTitular === 'preguntar';
  const bfCambioTomador = bfEsJTomador && bfEstadoTomador === 'cambio';
  const bfCambioTitular = bfEsJTitular && bfEstadoTitular === 'cambio';
  // Cadena J→J→V: consulta a Sis2000 por documento (si existe no se piden sus datos).
  const [bfConsultas, setBfConsultas] = useState<BfConsultas>({});
  const bfCompletoTomador = bfSeccionCompleta(bfEstadoTomador, beneficiario_final, [tomador.identificacion], bfConsultas);
  const bfCompletoTitular = bfSeccionCompleta(bfEstadoTitular, beneficiario_final_titular, [asegurado.identificacion], bfConsultas);
  // Solo consultas en curso: un fallo (red, 403) o null no se cachea y se reintenta al siguiente blur/cambio.
  const bfEnCurso = useRef<Set<string>>(new Set());
  const bfFallos = useRef<Record<string, number>>({});
  const bfConsultasRef = useRef<BfConsultas>(bfConsultas);
  bfConsultasRef.current = bfConsultas;
  const consultarBf = useCallback((tipo: string, rif: string) => {
    const k = claveBf(tipo, rif);
    if (!bfDebeConsultar(k, bfConsultasRef.current, bfEnCurso.current, bfFallos.current)) return;
    bfEnCurso.current.add(k);
    void consultarBeneficiarioFinal(tipo, rif.replace(/\D/g, ''))
      .then((c) => {
        if (c) setBfConsultas((st) => ({ ...st, [k]: c }));
        else bfFallos.current[k] = Date.now();
      })
      .finally(() => bfEnCurso.current.delete(k));
  }, []);
  const decidirBf = (prefix: string, doc: string, valor: BfDecision) =>
    setBfMeta((m) => decidirBfMeta(m, prefix, doc, valor));
  useEffect(() => {
    if (!bfTomador && beneficiario_final) setBeneficiarioFinal(null);
  }, [bfTomador, beneficiario_final, setBeneficiarioFinal]);
  useEffect(() => {
    if (!bfTitular && beneficiario_final_titular) setBeneficiarioFinalTitular(null);
  }, [bfTitular, beneficiario_final_titular, setBeneficiarioFinalTitular]);
  /** Personas: tomador jurídico no puede ser el asegurado (titular siempre persona natural). */
  const tomadorPjPersonas = personasProfesionFlow && esPJ;
  useEffect(() => {
    if (tomadorPjPersonas && sameInsured !== false) setSameInsured(false);
  }, [tomadorPjPersonas, sameInsured, setSameInsured]);
  useEffect(() => {
    // Sin apellido, sexo ni estado civil en el tomador jurídico (Emisión los manda en null al SP).
    if (!tomadorPjPersonas) return;
    if (tomador.apellido || tomador.sexo || tomador.estadoCivil) {
      setTomador({ apellido: '', sexo: '', estadoCivil: '' });
    }
  }, [tomadorPjPersonas, tomador.apellido, tomador.sexo, tomador.estadoCivil, setTomador]);
  // Placa extranjera: dirección en Venezuela o Colombia (catálogos por país; Sis2000 guarda cpais).
  const tipoPlaca = useWizardStore((s) => s.vehicle?.tipoPlaca);
  // vehicle.tipoPlaca se fija en el paso del vehículo (después de este); el OCR del
  // certificado ya dice si es extranjero (Licencia de Tránsito CO) desde el inicio.
  const certOcrPais = useWizardStore((s) => s.documents.certificado?.ocr);
  const placaExtranjera = tipoPlaca === 'extranjera' || isExtranjeroCarnet(certOcrPais);
  const showPaisDireccion = isRcvEmision && !exelixiFlow && placaExtranjera;
  // Un solo país por persona para el combo de país, los estados y las ciudades. Sin cpais es
  // Venezuela, como muestra el combo: con ?? 57 un estado venezolano de Sis2000 pedía ciudades de Colombia.
  const paisDireccion = (p: { cpais?: number }) => (showPaisDireccion ? (p.cpais ?? 58) : 58);
  const paisTomador = paisDireccion(tomador);
  const paisAsegurado = paisDireccion(asegurado);
  const estadosColombia = useEstadosPais(
    showPaisDireccion && (paisTomador === 57 || paisAsegurado === 57) ? 57 : null,
  );
  const ciudadesState = useCiudades(tomador.cestado, paisTomador);
  const aseguradoCiudades = useCiudades(asegurado.cestado, paisAsegurado);

  // Por defecto Colombia para placa extranjera (si aún no eligió país ni estado).
  useEffect(() => {
    if (!showPaisDireccion) return;
    if (tomador.cpais == null && !tomador.cestado) setTomador({ cpais: 57 });
    if (asegurado.cpais == null && !asegurado.cestado) setAsegurado({ cpais: 57 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showPaisDireccion]);

  // Profesión y ocupación viajan por separado a la emisión (ocupacionSeparada). Un tomador de la
  // versión anterior trae la ocupación en cprofesion: se pasa a cocupacion.
  useEffect(() => {
    if (!isRcvEmision) return;
    const patch = migrateOcupacionSeparada(tomador);
    if (patch) setTomador(patch);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRcvEmision, tomador.ocupacionSeparada]);

  // Sis2000 autollena solo el nombre de la profesión/ocupación: se busca el código en el catálogo.
  useEffect(() => {
    if (!pideProfesion || catalogs.loading) return;
    const patch = resolveProfesionOcupacionCodes(tomador, catalogs);
    if (patch) setTomador(patch);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pideProfesion, catalogs.loading, tomador.xprofesion, tomador.xocupacion]);
  /** Viajero: no bloquear por póliza funeraria vigente (ramo distinto / recompra). */
  const skipPolizaVigente = isViajeroPersonasCanal(metadataCanal);
  /** Viajero: sin cobertura para indemnizar a un beneficiario, no se piden beneficiarios. */
  const sinBeneficiarios = skipPolizaVigente;
  /** Ramo donde se busca la póliza vigente: el del producto que manda el SSO. */
  const polizaCramo = polizaVigenteCramo(metadataCanal);
  /** Solo consulta adpoliza (titular/asegurado). No afecta campos del formulario funerario. */
  const checkPolizaVigente = (isFunerario() || usesFuneralStep()) && !skipPolizaVigente;

  useEffect(() => {
    if (!isRcvEmision) return;
    const itipo = preClasificarDiligencia(tomador.tipoDoc);
    setDiligencia({
      itipoDiligencia: itipo,
      clasificadoEn: 'formulario',
    });
    setTomador({ itipoDiligencia: itipo });
  }, [isRcvEmision, tomador.tipoDoc, setDiligencia, setTomador]);
  // RCV persona jurídica: el OCR del RIF trae el estado como texto (ej. NUEVA ESPARTA);
  // se resuelve el código del catálogo. Si no coincide, se limpia para que lo elija el usuario.
  useEffect(() => {
    if (!isRcvEmision || !esPJ || catalogs.loading || !catalogs.estados?.length) return;
    if (!tomador.estado || (tomador.cestado != null && String(tomador.cestado).trim() !== '')) return;
    const norm = (v: string) =>
      v.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();
    const objetivo = norm(String(tomador.estado));
    const alias = objetivo === 'VARGAS' ? 'LA GUAIRA' : objetivo === 'LA GUAIRA' ? 'VARGAS' : '';
    const found =
      catalogs.estados.find((s) => norm(String(s.label)) === objetivo || (alias && norm(String(s.label)) === alias)) ??
      catalogs.estados.find((s) => norm(String(s.label)).includes(objetivo) || objetivo.includes(norm(String(s.label))));
    if (found) setTomador({ cestado: Number(found.code), estado: String(found.label) });
    else setTomador({ estado: '' });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRcvEmision, esPJ, catalogs.loading, catalogs.estados, tomador.estado, tomador.cestado]);
  const beneficiarioCiudades = useCiudades(beneficiario.cestado);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [lookupLoading, setLookupLoading] = useState<Record<string, boolean>>({});
  const lastLookupCid = useRef<Record<string, string>>({});
  const lastFuneralCedula = useRef<Record<string, string>>({});
  const lastFuneralOk = useRef<Record<string, boolean>>({});
  const ocrForced = useRef<Record<string, string>>({});
  /** true cuando el usuario editó la cédula a mano (no solo blur del OCR). */
  const manualIdentEdit = useRef<Record<string, boolean>>({});
  const checkFuneralFlow = isFunerario() || usesFuneralStep();
  const checkPatrimonialesFlow = isPatrimoniales() || usesPatrimonialesStep();
  /**
   * Personas (Vida y demás, salvo funerario y tarjeta): un beneficiario de la lista puede ser persona
   * jurídica J/G/C (p. ej. «ARCA FINANCE C.A.», J-40084902-0, parentesco «Socio (a)»).
   */
  const benefJuridicoOk = personasProfesionFlow && !tarjetaFlow && beneficiarioJuridicoPermitido(metadataCanal);
  /** Parentesco «Socio (a)» del catálogo (se preselecciona al elegir un RIF jurídico). */
  const parentescoSocio = (catalogs.parentescos ?? []).find((p) => /^socio/i.test(String(p.label ?? '').trim()));
  const tomOcrFnac = useWizardStore((s) => s.documents.cedula?.ocr?.fechaNacimiento ?? '');
  const titOcrFnac = useWizardStore((s) => s.documents.cedula_titular?.ocr?.fechaNacimiento ?? '');
  const certOcr = useWizardStore((s) => s.documents.certificado?.ocr);
  const cedulaOcr = useWizardStore((s) => s.documents.cedula?.ocr);
  const licenciaOcr = useWizardStore((s) => s.documents.licencia?.ocr);
  // Documento de compra-venta (iTop R-095526): el titular es el comprador, no el dueño del certificado.
  const compraVentaOcr = useWizardStore((s) => s.documents.compra_venta?.ocr);
  // El OCR activa «titular distinto» cuando el carnet está a nombre de otra cédula; se avisa arriba del paso.
  const ocrRoles = resolveOcrPersonRoles(cedulaOcr, certOcr, licenciaOcr, compraVentaOcr);
  const titularDistintoPorCarnet = isRcvEmision && sameInsured === false && !ocrRoles.sameInsured;

  useEffect(() => {
    if (!isRcvEmision || sameInsured !== false || !certOcr) return;
    const comprador = compradorDesdeCompraVenta(compraVentaOcr);
    if (comprador) {
      // El certificado es de quien vende: el tipo de documento del titular sale del comprador.
      const esComprador = mismaIdentificacion(
        String(asegurado.identificacion ?? '').replace(/\D/g, ''),
        comprador.identificacion ?? '',
        comprador.tipoDoc,
      );
      if (esComprador && comprador.tipoDoc && asegurado.tipoDoc !== comprador.tipoDoc) {
        setAsegurado({ tipoDoc: comprador.tipoDoc });
      }
      return;
    }
    const expected = resolveRcvTitularTipoDocFromCert(certOcr);
    if (asegurado.tipoDoc !== expected) {
      setAsegurado({ tipoDoc: expected });
    }
  }, [isRcvEmision, sameInsured, certOcr, compraVentaOcr, asegurado.identificacion, asegurado.tipoDoc, setAsegurado]);

  // RCV titular distinto y persona natural (V/E): precarga su fecha de nacimiento desde el OCR
  // (cédula del titular → licencia si está a nombre de la misma cédula). La excepción PJ (sin fecha)
  // aplica solo a la persona con tipoDoc J; un tomador J nunca aporta la fecha del titular.
  const licOcrFnac = licenciaOcr?.fechaNacimiento ?? '';
  const licOcrId = String(licenciaOcr?.identificacion ?? '').replace(/\D/g, '');
  const rcvTitularFnacAplicada = useRef<string>('');
  useEffect(() => {
    if (!isRcvEmision || sameInsured !== false) return;
    if ((asegurado.fechaNac ?? '').trim()) return;
    if (isPersonaJuridica(asegurado.tipoDoc)) return;
    const asegId = String(asegurado.identificacion ?? '').replace(/\D/g, '');
    const fnac = titOcrFnac || (licOcrFnac && asegId && asegId === licOcrId ? licOcrFnac : '');
    const key = `${asegId}|${fnac}`;
    if (!fnac || rcvTitularFnacAplicada.current === key) return;
    rcvTitularFnacAplicada.current = key;
    setAsegurado({ fechaNac: String(fnac).slice(0, 10) });
  }, [isRcvEmision, sameInsured, asegurado.fechaNac, asegurado.tipoDoc, asegurado.identificacion, titOcrFnac, licOcrFnac, licOcrId, setAsegurado]);

  useEffect(() => {
    if (!checkFuneralFlow || sameInsured === false) return;
    setAsegurado({
      tipoDoc: tomador.tipoDoc,
      identificacion: tomador.identificacion,
      nombre: tomador.nombre,
      apellido: tomador.apellido,
      telefono: tomador.telefono,
      email: tomador.email,
      fechaNac: tomador.fechaNac,
      sexo: tomador.sexo,
      estadoCivil: tomador.estadoCivil,
      estado: tomador.estado,
      cestado: tomador.cestado,
      ciudad: tomador.ciudad,
      cciudad: tomador.cciudad,
      direccion: tomador.direccion,
      ...pickProfesionOcupacion(tomador),
    });
  }, [
    checkFuneralFlow,
    sameInsured,
    tomador.cprofesion,
    tomador.cocupacion,
    tomador.cactividad,
    tomador.tipoDoc,
    tomador.identificacion,
    tomador.nombre,
    tomador.apellido,
    tomador.telefono,
    tomador.email,
    tomador.fechaNac,
    tomador.sexo,
    tomador.estadoCivil,
    tomador.estado,
    tomador.cestado,
    tomador.ciudad,
    tomador.cciudad,
    tomador.direccion,
    setAsegurado,
  ]);

  useEffect(() => {
    if (!checkFuneralFlow) return;
    const force = (prefix: 'tom_' | 'aseg_', setter: (p: PersonFormPatch) => void) => {
      const role = prefix === 'tom_' ? 'tomador' : 'asegurado';
      const ocr = funeralOcrIdentityPatch(role);
      const key = `${ocr.identificacion ?? ''}|${ocr.fechaNac ?? ''}`;
      if (!ocr.fechaNac && !ocr.nombre) return;
      if (ocrForced.current[prefix] === key) return;
      ocrForced.current[prefix] = key;
      setter(ocr);
    };
    force('tom_', setTomador);
    if (!sameInsured) force('aseg_', setAsegurado);
  }, [checkFuneralFlow, sameInsured, tomOcrFnac, titOcrFnac, setTomador, setAsegurado]);

  const parentescoOptions =
    catalogs.parentescos.length > 0
      ? catalogs.parentescos
          .filter((p) => String(p.code) !== '1')
          .map((p) => ({ value: String(p.code), label: p.label }))
      : [
          { value: '2', label: 'Cónyuge' },
          { value: '3', label: 'Hijo (a)' },
          { value: '4', label: 'Abuelos (as)' },
          { value: '5', label: 'Tíos (as)' },
          { value: '6', label: 'Padres' },
          { value: '7', label: 'Hermano (a)' },
        ];

  const patchFuneralBeneficiario = (idx: number, patch: Partial<FuneralPerson>) => {
    const next = [...(funeral.beneficiarios ?? [])];
    next[idx] = { ...next[idx], ...patch };
    setFuneral({ beneficiarios: next });
  };

  useEffect(() => {
    if (!checkFuneralFlow || sinBeneficiarios) return;
    if ((funeral.beneficiarios ?? []).length > 0) return;
    if (!(beneficiario.identificacion || beneficiario.nombre)) return;
    setFuneral({
      beneficiarios: [{
        tipoDoc: beneficiario.tipoDoc || 'V',
        identificacion: beneficiario.identificacion,
        nombre: beneficiario.nombre,
        apellido: beneficiario.apellido,
        fechaNac: beneficiario.fechaNac ?? '',
        sexo: beneficiario.sexo ?? '',
        parentesco: beneficiario.parentesco ?? '',
        pporcen: beneficiario.pporcen ?? 100,
        telefono: beneficiario.telefono ?? '',
        email: beneficiario.email ?? '',
      }],
    });
    setHasBeneficiary(true);
  }, [checkFuneralFlow, sinBeneficiarios, funeral.beneficiarios, beneficiario, setFuneral, setHasBeneficiary]);

  const lookupByCedula = useCallback(
    async (
      prefix: string,
      tipoDoc: string,
      identificacion: string,
      _current: PersonFormPatch,
      setPerson: (patch: PersonFormPatch) => void,
    ) => {
      // Funerario / personas: no consultar propietary RCV (placa/dueño). El beneficiario final del
      // tomador J lo consulta useBfDeEmpresa; aquí no se rellenan datos.
      if (isFunerario() || usesFuneralStep()) return;

      const digits = String(identificacion || '').replace(/\D/g, '');
      if (digits.length < 1) return;

      const cid = buildProprietaryCid(tipoDoc || 'V', digits);
      if (lastLookupCid.current[prefix] === cid) return;

      setLookupLoading((s) => ({ ...s, [prefix]: true }));
      try {
        // Preferir dígitos (cci_rif) y luego con letra (cid)
        const tryCids = [digits, cid].filter((v, i, arr) => v && arr.indexOf(v) === i);

        let row: ProprietaryInfo | undefined;
        let matchedCid = cid;

        for (const candidate of tryCids) {
          const result = await searchProprietary(candidate);
          const found = (result.data ?? result.info) as ProprietaryInfo | undefined;
          if (result.success && found) {
            row = found;
            matchedCid = candidate;
            break;
          }
        }

        if (!row) {
          lastLookupCid.current[prefix] = cid;
          toast.info(
            'Sin datos en Sis2000',
            'No encontramos ese documento. Complete el formulario manualmente.',
            3500,
          );
          return;
        }

        const patch = mapProprietaryToPerson(row, {
          sexos: catalogs.sexos,
          estadosCivil: catalogs.estadosCivil,
          estados: catalogs.estados,
        });
        if (!patch.identificacion) patch.identificacion = digits;

        const store = useWizardStore.getState();
        const latest: PersonFormPatch =
          prefix === 'tom_'
            ? store.tomador
            : prefix === 'aseg_'
              ? store.asegurado
              : store.beneficiario;
        const role = funeralRoleFromPrefix(prefix);
        const ocrIdentity = role ? funeralOcrIdentityPatch(role) : {};
        const documents = useWizardStore.getState().documents;
        // RCV: carnet/cédula OCR mandan en tipoDoc — Sis2000 ipersona no debe pisar (ej. E en maclient).
        const rcvIdentityKeep =
          isRcvEmision && (prefix === 'aseg_' || prefix === 'tom_')
            ? rcvIdentityKeepFromOcr(prefix, latest, digits, documents)
            : {};
        // OCR manda en identidad; Sis2000 solo rellena huecos (teléfono, dirección…).
        const fill = sis2000EmptyFill({ ...latest, ...ocrIdentity }, patch);
        setPerson({ ...fill, ...ocrIdentity, ...rcvIdentityKeep });

        const ocrFecha = String(ocrIdentity.fechaNac ?? '').slice(0, 10);
        const sisFecha = String(patch.fechaNac ?? '').slice(0, 10);
        const keptOcrFecha = Boolean(ocrFecha) && Boolean(sisFecha) && ocrFecha !== sisFecha;

        lastLookupCid.current[prefix] = matchedCid;
        toast.success(
          'Datos cargados',
          keptOcrFecha
            ? 'Se conservó la fecha de la cédula. El resto se completó desde Sis2000.'
            : 'Se completó el formulario con la información del cliente.',
          keptOcrFecha ? 4000 : 2800,
        );
      } catch {
        toast.warning(
          'Consulta no disponible',
          'No se pudo buscar el documento. Complete el formulario manualmente.',
          4000,
        );
      } finally {
        setLookupLoading((s) => ({ ...s, [prefix]: false }));
      }
    },
    [catalogs.sexos, catalogs.estadosCivil, catalogs.estados],
  );

  const checkFuneralCedula = useCallback(
    async (prefix: string, identificacion: string): Promise<boolean> => {
      const digits = String(identificacion || '').replace(/\D/g, '');
      if (digits.length < 6) return true;
      if (lastFuneralCedula.current[prefix] === digits) {
        return lastFuneralOk.current[prefix] !== false;
      }
      lastFuneralCedula.current[prefix] = digits;
      setLookupLoading((s) => ({ ...s, [prefix]: true }));
      try {
        const res = await cedulaTienePolizaVigente(digits, polizaCramo);
        if (res.blocked) {
          lastFuneralOk.current[prefix] = false;
          setErrors((prev) => ({
            ...prev,
            [`${prefix}identificacion`]: res.message,
          }));
          toast.warning(
            'No se puede asegurar',
            res.cnpoliza
              ? `Ya existe una ${polizaVigenteLabel(polizaCramo)} (${res.cnpoliza}).`
              : `Esta cédula ya tiene una ${polizaVigenteLabel(polizaCramo)}. No se puede continuar.`,
            8000,
          );
          return false;
        }
        lastFuneralOk.current[prefix] = true;
        setErrors((prev) => {
          const key = `${prefix}identificacion`;
          if (!prev[key]) return prev;
          const { [key]: _removed, ...rest } = prev;
          return rest;
        });
        toast.success(
          'Se puede asegurar',
          `No hay ${polizaVigenteLabel(polizaCramo)} para esta cédula.`,
          2800,
        );
        return true;
      } catch {
        lastFuneralCedula.current[prefix] = '';
        lastFuneralOk.current[prefix] = false;
        toast.warning(
          'No se pudo verificar la cédula',
          'Inténtalo de nuevo antes de continuar.',
          4000,
        );
        return false;
      } finally {
        setLookupLoading((s) => ({ ...s, [prefix]: false }));
      }
    },
    [polizaCramo],
  );

  const runFuneralCedulaAuto = useCallback(
    async (
      prefix: string,
      _tipoDoc: string,
      identificacion: string,
      _current: PersonFormPatch,
      _setPerson: (patch: PersonFormPatch) => void,
    ): Promise<boolean> => {
      const digits = String(identificacion || '').replace(/\D/g, '');
      if (digits.length < 6) return true;
      const ok = await checkFuneralCedula(prefix, identificacion);
      if (!ok) return false;
      // Funerario: no consultar /emissions/propietary (lookup de dueño de vehículo / RCV).
      return true;
    },
    [checkFuneralCedula],
  );

  // Tomador = pagador: nunca se bloquea por póliza vigente (puede pagar varias pólizas).
  // La póliza vigente se valida en el titular (aseg_), aunque sea la misma persona que el
  // tomador: así el aviso sale en "persona que será asegurada". Viajero: checkPolizaVigente=false.
  useEffect(() => {
    lastFuneralCedula.current['tom_'] = '';
    lastFuneralOk.current['tom_'] = true;
    setErrors((prev) => {
      if (!prev.tom_identificacion) return prev;
      const { tom_identificacion: _r, ...rest } = prev;
      return rest;
    });
  }, [checkPolizaVigente, sameInsured, tomador.identificacion, tomador.tipoDoc]);

  // Titular: si es el mismo tomador, sus datos ya vienen sincronizados del tomador.
  useEffect(() => {
    if (!checkPolizaVigente) return;
    const digits = String(asegurado.identificacion || '').replace(/\D/g, '');
    if (digits.length < 6) return;
    const timer = window.setTimeout(() => {
      if (checkFuneralFlow) {
        void runFuneralCedulaAuto(
          'aseg_',
          asegurado.tipoDoc ?? 'V',
          asegurado.identificacion,
          asegurado,
          setAsegurado,
        );
      } else {
        void lookupByCedula(
          'aseg_',
          asegurado.tipoDoc ?? 'V',
          asegurado.identificacion,
          asegurado,
          setAsegurado,
        );
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    checkPolizaVigente,
    sameInsured,
    asegurado.identificacion,
    asegurado.tipoDoc,
    runFuneralCedulaAuto,
    lookupByCedula,
    setAsegurado,
  ]);

  const validate = async () => {
    const e: ValidationErrors = {};
    const req  = (v?: string) => !(v ?? '').trim();
    const len  = (v?: string) => (v ?? '').trim().length;
    const digs = (v?: string) => (v ?? '').replace(/\D/g, '').length;

    const validatePerson = (
      person: any,
      prefix: string,
      opts?: { secondaryIdent?: boolean; funeralInsured?: boolean },
    ) => {
      // RCV y tomador de personas con RIF J/G/C: nombre = razón social, sin apellido/sexo/estado civil.
      const { isJuridica, isJuridicaRcv } = juridicaDe(person.tipoDoc, prefix);
      // Personas: titular y asegurado son siempre persona natural (el RIF jurídico solo va en el tomador).
      const soloPersonaNatural = personasNaturalesFlow && prefix !== 'tom_';
      // Personas: tomador y titular admiten pasaporte con letras (cid completo + cci_rif dígitos). RCV no.
      const permitirPasaporteAlfanumerico =
        personasProfesionFlow && (prefix === 'tom_' || prefix === 'aseg_');
      // RCV: sin validación nueva de pasaporte (igual que main).
      const pasaporteErr = !personasProfesionFlow ? undefined : validatePasaporte(person.identificacion, person.tipoDoc, {
        permitirAlfanumerico: permitirPasaporteAlfanumerico,
      });

      const naturalErr = soloPersonaNatural
        ? validateTitularAseguradoNatural(person.tipoDoc, person.identificacion)
        : undefined;
      if (naturalErr) {
        e[`${prefix}identificacion`] = naturalErr;
      } else if (opts?.secondaryIdent) {
        const idErr = validateSecondaryPersonIdentificacion(person.identificacion, person.tipoDoc, {
          soloPersonaNatural,
          permitirPasaporteAlfanumerico,
        });
        if (idErr) e[`${prefix}identificacion`] = idErr;
      } else if (pasaporteErr) {
        e[`${prefix}identificacion`] = pasaporteErr;
      } else if (req(person.identificacion)) {
        e[`${prefix}identificacion`] = 'La identificación es obligatoria';
      } else if (digs(person.identificacion) < 1) {
        e[`${prefix}identificacion`] = 'La identificación debe tener al menos 1 dígito';
      } else if (digs(person.identificacion) > PERSON_FIELD_LIMITS.identificacion) {
        e[`${prefix}identificacion`] = `La identificación no puede tener más de ${PERSON_FIELD_LIMITS.identificacion} dígitos`;
      }
      // RCV: Emisión solo trata J como persona jurídica (G/C → V) y V admite máx. 8 dígitos;
      // se frena aquí, antes del pago, lo que el servidor rechazaría al emitir.
      if (isRcvEmision && !e[`${prefix}identificacion`]) {
        const tipoRcv = String(person.tipoDoc ?? '').trim().toUpperCase();
        if (tipoRcv === 'G' || tipoRcv === 'C') {
          e[`${prefix}identificacion`] = 'Para RCV solo se admite RIF jurídico J (G y C no están habilitados)';
        } else if (tipoRcv === 'V' && digs(person.identificacion) > PERSON_FIELD_LIMITS.venezuelanCedulaDigitsMax) {
          e[`${prefix}identificacion`] = `La cédula venezolana tiene máximo ${PERSON_FIELD_LIMITS.venezuelanCedulaDigitsMax} dígitos (no el RIF con dígito verificador)`;
        }
      } else if (personasProfesionFlow && prefix === 'tom_' && !e[`${prefix}identificacion`]) {
        // Tomador de personas: mismas reglas G/C/V9 que RCV.
        const pjErr = validateRifJuridicoEmitible(
          person.tipoDoc,
          person.identificacion,
          PERSON_FIELD_LIMITS.venezuelanCedulaDigitsMax,
        );
        if (pjErr) e[`${prefix}identificacion`] = pjErr;
      }

      if (req(person.nombre)) {
        e[`${prefix}nombre`] = 'El nombre es obligatorio';
      } else if (len(person.nombre) < 2) {
        e[`${prefix}nombre`] = 'El nombre debe tener al menos 2 caracteres';
      } else if (len(person.nombre) > PERSON_FIELD_LIMITS.nombre) {
        e[`${prefix}nombre`] = `El nombre no puede superar ${PERSON_FIELD_LIMITS.nombre} caracteres`;
      } else if (!isJuridica && errorNombreNoEsDato(person.nombre, 'nombre')) {
        // El OCR pudo precargar el sexo o un rótulo como nombre (foto girada): no se continúa así.
        e[`${prefix}nombre`] = errorNombreNoEsDato(person.nombre, 'nombre')!;
      }

      if (isJuridicaRcv) {
        // Sin apellido: la razón social va completa en nombre.
      } else if (req(person.apellido)) {
        e[`${prefix}apellido`] = 'El apellido es obligatorio';
      } else if (len(person.apellido) < 2) {
        e[`${prefix}apellido`] = 'El apellido debe tener al menos 2 caracteres';
      } else if (len(person.apellido) > PERSON_FIELD_LIMITS.apellido) {
        e[`${prefix}apellido`] = `El apellido no puede superar ${PERSON_FIELD_LIMITS.apellido} caracteres`;
      } else if (!isJuridica && errorNombreNoEsDato(person.apellido, 'apellido')) {
        e[`${prefix}apellido`] = errorNombreNoEsDato(person.apellido, 'apellido')!;
      }

      if (!isJuridica) {
        if (req(person.sexo))       e[`${prefix}sexo`]        = 'Selecciona el sexo';
        if (req(person.estadoCivil)) e[`${prefix}estadoCivil`] = 'Selecciona el estado civil';
      }

      if (req(person.telefono)) {
        e[`${prefix}telefono`] = 'El teléfono es obligatorio';
      } else if (digs(person.telefono) !== 11) {
        e[`${prefix}telefono`] = 'El teléfono debe tener exactamente 11 dígitos';
      } else if (!isValidPhonePrefix(person.telefono || '')) {
        e[`${prefix}telefono`] = 'El prefijo no es válido (Digitel 0412/0422 · Movistar 0414/0424 · Movilnet 0416/0426 · fijos 02XX)';
      }

      if (req(person.email)) {
        e[`${prefix}email`] = 'El correo electrónico es obligatorio';
      } else if (!emailRe.test((person.email || '').trim())) {
        e[`${prefix}email`] = 'Ingresa un correo válido';
      } else if (len(person.email) > PERSON_FIELD_LIMITS.email) {
        e[`${prefix}email`] = `El correo no puede superar ${PERSON_FIELD_LIMITS.email} caracteres`;
      }

      // Validación estricta de fecha solo en patrimoniales; el resto conserva la regla original.
      // RCV PJ: fecha de constitución opcional (OCR la precarga con la inscripción del RIF);
      // si viene, se valida como fecha real.
      const fnacErr = isJuridicaRcv
        ? (req(person.fechaNac) ? undefined : validateFecha(person.fechaNac, true))
        : isPatrimoniales()
          ? validateFecha(person.fechaNac, isJuridica)
          : (req(person.fechaNac) ? 'La fecha de nacimiento es obligatoria' : undefined);
      if (fnacErr) e[`${prefix}fechaNac`] = fnacErr;

      // SearchSelect usa cestado/cciudad; el texto estado/ciudad puede venir vacío del autofill
      const hasEstado =
        !req(person.estado) ||
        (person.cestado != null && String(person.cestado).trim() !== '' && Number.isFinite(Number(person.cestado)));
      const hasCiudad =
        !req(person.ciudad) ||
        (person.cciudad != null && String(person.cciudad).trim() !== '' && Number.isFinite(Number(person.cciudad)));

      if (!hasEstado) e[`${prefix}estado`] = 'El estado es obligatorio';
      if (!hasCiudad) {
        e[`${prefix}ciudad`] = 'La ciudad es obligatoria';
      } else if (len(person.ciudad) > PERSON_FIELD_LIMITS.ciudad) {
        e[`${prefix}ciudad`] = `La ciudad no puede superar ${PERSON_FIELD_LIMITS.ciudad} caracteres`;
      }

      if (req(person.direccion)) {
        e[`${prefix}direccion`] = 'La dirección es obligatoria';
      } else if (len(person.direccion) < 5) {
        e[`${prefix}direccion`] = 'La dirección debe tener al menos 5 caracteres';
      } else if (len(person.direccion) > PERSON_FIELD_LIMITS.direccion) {
        e[`${prefix}direccion`] = `La dirección no puede superar ${PERSON_FIELD_LIMITS.direccion} caracteres`;
      }

      if (opts?.funeralInsured) {
        const he = estaturaError(person.estatura);
        if (he) e[`${prefix}estatura`] = he;
        const pe = pesoError(person.peso);
        if (pe) e[`${prefix}peso`] = pe;
      }
    };

    validatePerson(tomador, 'tom_', {
      secondaryIdent: checkFuneralFlow || (isRcvEmision && sameInsured !== false),
    });
    if (pideProfesion && !esPJ) {
      Object.assign(e, validateProfesionOcupacion(tomador, 'tom_', profesionVisible));
    }
    // Personas: el titular que no es el tomador trae su propia profesión y ocupación.
    if (personasProfesionFlow && sameInsured === false) {
      Object.assign(e, validateProfesionOcupacion(asegurado, 'aseg_', profesionVisible));
    }
    if (!sameInsured || checkFuneralFlow) {
      validatePerson(asegurado, 'aseg_', {
        secondaryIdent: true,
        funeralInsured: checkFuneralFlow,
      });
    }
    if (checkFuneralFlow && sinBeneficiarios) {
      // Viajero: el producto no indemniza a beneficiarios; no se piden ni se validan.
    } else if (checkFuneralFlow) {
      const bens = funeral.beneficiarios ?? [];
      let pctSum = 0;
      let filled = 0;
      bens.forEach((b, i) => {
        if (!funeralBeneficiarioTieneDatos(b)) return;
        filled += 1;
        // Beneficiario jurídico (J/G/C): razón social y RIF de 9 dígitos; sin apellido, fecha ni sexo.
        const benJur = benefJuridicoOk && isPersonaJuridica(b.tipoDoc);
        const idErr =
          validateSecondaryPersonIdentificacion(b.identificacion, b.tipoDoc, {
            soloPersonaNatural: personasProfesionFlow && !benJur,
          }) ?? (benJur ? validateRifBeneficiarioJuridico(b.tipoDoc, b.identificacion) : undefined);
        if (idErr) e[`fben_${i}_id`] = idErr;
        if (!(b.nombre ?? '').trim()) {
          e[`fben_${i}_nombre`] = benJur ? 'La razón social es obligatoria' : 'El nombre es obligatorio';
        }
        if (!benJur) {
          if (!(b.apellido ?? '').trim()) e[`fben_${i}_apellido`] = 'El apellido es obligatorio';
          const fnacErr = isPatrimoniales()
            ? validateFecha(b.fechaNac)
            : (!(b.fechaNac ?? '').trim() ? 'La fecha de nacimiento es obligatoria' : undefined);
          if (fnacErr) e[`fben_${i}_fnac`] = fnacErr;
          if (!(b.sexo ?? '').trim()) e[`fben_${i}_sexo`] = 'Selecciona el sexo';
        }
        if (!(b.parentesco ?? '').trim()) e[`fben_${i}_parentesco`] = 'El parentesco es obligatorio';
        const pct = Number(b.pporcen);
        if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
          e[`fben_${i}_pct`] = 'El % de beneficio debe estar entre 1 y 100';
        } else {
          pctSum += pct;
        }
      });
      if (filled > 0 && pctSum !== 100) {
        e.funeral_benef_pct = 'El porcentaje de beneficio debe sumar 100%';
      }
    } else if (hasBeneficiary && !tarjetaFlow && !checkPatrimonialesFlow) {
      validatePerson(beneficiario, 'benef_', { secondaryIdent: true });
    }

    // Beneficiario final: obligatorio para tomador J y titular J (distinto del tomador).
    const bfErrs = (
      bf: typeof beneficiario_final,
      prefix: 'bf' | 'bft',
      docs: Array<string | undefined>,
    ) => {
      // Toda la cadena (nivel 1 = bf_*, nivel n = bfN_*): repetidos, profundidad y datos.
      for (const { nivel, errores } of validateCadenaBeneficiarioFinal(bf, docs, bfConsultas)) {
        const ek = nivel === 1 ? prefix : `${prefix}${nivel}`;
        for (const [k, msg] of Object.entries(errores)) if (msg) e[`${ek}_${k}`] = msg;
      }
    };
    if (bfPreguntaTomador) e.bf_decision = 'Indica si el beneficiario final sigue siendo el mismo';
    if (bfPreguntaTitular) e.bft_decision = 'Indica si el beneficiario final sigue siendo el mismo';
    if (bfTomador) bfErrs(beneficiario_final, 'bf', [tomador.identificacion]);
    if (bfTitular) bfErrs(beneficiario_final_titular, 'bft', [asegurado.identificacion]);

    // Declaración de fe + Términos y Condiciones (mismas de las emisiones La Mundial).
    // Funerario/personas tiene su propia aceptación en el cuestionario.
    if (!checkFuneralFlow) {
      if (!tomador.declaraVeracidad) {
        e.tom_declaraVeracidad = 'Debe declarar que los datos proporcionados son ciertos para continuar';
      }
      if (!tomador.aceptaTerminos) {
        e.tom_aceptaTerminos = 'Debe aceptar los Términos y Condiciones para continuar';
      }
    }

    setErrors(e);
    if (Object.keys(e).length > 0) {
      focusClientError(e);
      return false;
    }
    // Deja en el estado la forma exacta del contrato (sin claves vacías).
    if (bfTomador && beneficiario_final) {
      setBeneficiarioFinal(normalizarCadenaBeneficiarioFinal(
        bfCambioTomador ? { ...beneficiario_final, reemplazar: true } : { ...beneficiario_final, reemplazar: false },
        bfConsultas));
    }
    if (bfTitular && beneficiario_final_titular) {
      setBeneficiarioFinalTitular(normalizarCadenaBeneficiarioFinal(
        bfCambioTitular ? { ...beneficiario_final_titular, reemplazar: true } : { ...beneficiario_final_titular, reemplazar: false },
        bfConsultas));
    }

    if (checkFuneralFlow) {
      const filledBens = (funeral.beneficiarios ?? []).filter(funeralBeneficiarioTieneDatos);
      if (filledBens.length !== (funeral.beneficiarios ?? []).length) {
        setFuneral({ beneficiarios: filledBens });
      }
      const first = filledBens[0];
      if (first) {
        setHasBeneficiary(true);
        setBeneficiario({
          tipoDoc: first.tipoDoc,
          identificacion: first.identificacion,
          nombre: first.nombre,
          apellido: first.apellido,
          fechaNac: first.fechaNac,
          sexo: first.sexo,
          parentesco: first.parentesco,
          pporcen: first.pporcen,
          telefono: first.telefono,
          email: first.email,
        });
      } else {
        setHasBeneficiary(false);
      }
    }

    if (checkPolizaVigente) {
      // Solo el titular/asegurado: el tomador-pagador no se bloquea por póliza vigente.
      // Mismo titular que el tomador: se valida su cédula, con el aviso en el titular.
      // Viajero: checkPolizaVigente=false.
      const titularId = sameInsured !== false ? tomador.identificacion : asegurado.identificacion;
      const asegOk = await checkFuneralCedula('aseg_', titularId);
      if (!asegOk) return false;
    }
    if (checkFuneralFlow) syncTitularFromTomador();
    return true;
  };

  (window as any).__validateStep2 = validate;

  const renderPersonForm = (
    person: any,
    setPerson: any,
    prefix: string,
    ciuState: any,
    opts?: { secondaryIdent?: boolean; funeralInsured?: boolean },
  ) => {
    const { isJuridica, isJuridicaRcv } = juridicaDe(person.tipoDoc, prefix);
    const soloPersonaNatural = personasNaturalesFlow && prefix !== 'tom_';
    // Emitir desde cotización: documento y nombre del tomador son los de la cotización.
    const identidadFija = tomadorFijo && prefix === 'tom_';

    return (
    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in">
      <Field
        anchor={`cli-${prefix}identificacion`}
        label={opts?.funeralInsured ? 'Tipo Doc. Identidad *' : 'Cédula o documento *'}
        error={errors[`${prefix}identificacion`]}
        hint={
          identidadFija
            ? 'Dato fijo de la cotización'
            : isRcvEmision
            ? (() => {
                const ocrId = resolveRcvOcrIdentDigits(
                  prefix,
                  useWizardStore.getState().documents,
                );
                const cur = String(person.identificacion ?? '').replace(/\D/g, '');
                if (ocrId && cur === ocrId && !manualIdentEdit.current[prefix]) {
                  return 'Datos del OCR. Edite la cédula para buscar en Sis2000';
                }
                return 'Al salir del campo se buscan los datos en Sis2000';
              })()
            : checkFuneralFlow
              ? lookupLoading[prefix]
                ? 'Consultando Sis2000…'
                : prefix === 'tom_'
                  ? sameInsured === false
                    ? 'Tomador (solo paga): no se valida póliza vigente; puede pagar varias pólizas'
                    : 'La póliza vigente se valida en los datos del titular'
                  : 'Al completar la cédula se consulta si se puede asegurar'
              : undefined
        }
      >
        <IdentityInput
          tipoDoc={person.tipoDoc ?? 'V'}
          identificacion={person.identificacion ?? ''}
          maxLength={
            opts?.secondaryIdent
              ? secondaryIdentificacionMax(person.tipoDoc)
              : PERSON_FIELD_LIMITS.identificacion
          }
          loading={Boolean(lookupLoading[prefix])}
          disabled={identidadFija}
          allowJuridico={!soloPersonaNatural}
          onTipoDocChange={(v) => {
            lastLookupCid.current[prefix] = '';
            setPerson({ tipoDoc: v });
          }}
          onIdentificacionChange={(v) => {
            lastLookupCid.current[prefix] = '';
            lastFuneralCedula.current[prefix] = '';
            manualIdentEdit.current[prefix] = true;
            setPerson({
              identificacion: isPasaporteTipoDoc(person.tipoDoc)
                ? v.slice(0, PASAPORTE_MAX_LENGTH)
                : clipPersonField('identificacion', v),
            });
          }}
          onIdentificacionBlur={
            isRcvEmision
              ? (id) => {
                  const docs = useWizardStore.getState().documents;
                  const ocrIdent = resolveRcvOcrIdentDigits(prefix, docs);
                  if (
                    !shouldRunRcvSis2000Lookup(
                      id,
                      ocrIdent,
                      Boolean(manualIdentEdit.current[prefix]),
                    )
                  ) {
                    return;
                  }
                  void lookupByCedula(prefix, person.tipoDoc ?? 'V', id, person, setPerson);
                }
              : checkFuneralFlow && prefix !== 'tom_'
                ? (id) => {
                    void runFuneralCedulaAuto(prefix, person.tipoDoc ?? 'V', id, person, setPerson);
                  }
                : undefined
          }
        />
      </Field>
      <div className="hidden sm:block"></div>
      <Field anchor={`cli-${prefix}nombre`} label={isJuridicaRcv ? 'Razón social *' : 'Nombre *'} error={errors[`${prefix}nombre`]}>
        <Input
          value={person.nombre ?? ''}
          onChange={(e) =>
            setPerson({
              nombre: isJuridicaRcv
                ? e.target.value.replace(/[^\p{L}\p{N} .,&'()-]/gu, '').slice(0, PERSON_FIELD_LIMITS.nombre)
                : clipLetters(e.target.value, PERSON_FIELD_LIMITS.nombre),
            })
          }
          placeholder={isJuridicaRcv ? 'Razón social' : 'Nombre'}
          maxLength={PERSON_FIELD_LIMITS.nombre}
          disabled={identidadFija}
        />
      </Field>
      {!isJuridicaRcv && (
      <Field anchor={`cli-${prefix}apellido`} label="Apellido *" error={errors[`${prefix}apellido`]}>
        <Input
          value={person.apellido ?? ''}
          onChange={(e) => setPerson({ apellido: clipLetters(e.target.value, PERSON_FIELD_LIMITS.apellido) })}
          placeholder="Apellido"
          maxLength={PERSON_FIELD_LIMITS.apellido}
          disabled={identidadFija}
        />
      </Field>
      )}
      <Field anchor={`cli-${prefix}telefono`} label="Teléfono *" error={errors[`${prefix}telefono`]} hint="11 dígitos · Digitel 0412/0422 · Movistar 0414/0424 · Movilnet 0416/0426 · fijos 02XX">
        <Input
          value={formatTelefono(person.telefono ?? '')}
          onChange={(e) => setPerson({ telefono: formatTelefono(e.target.value) })}
          placeholder="(0412) 123-4567"
          type="tel"
          inputMode="numeric"
          maxLength={PERSON_FIELD_LIMITS.telefonoDisplay}
        />
      </Field>
      <Field anchor={`cli-${prefix}email`} label="Correo electrónico *" error={errors[`${prefix}email`]}>
        <Input
          value={person.email ?? ''}
          onChange={(e) => setPerson({ email: clipPersonField('email', e.target.value) })}
          placeholder="correo@ejemplo.com"
          type="email"
          inputMode="email"
          maxLength={PERSON_FIELD_LIMITS.email}
        />
      </Field>
      <PersonLocationFields
        person={person}
        setPerson={setPerson}
        prefix={prefix}
        errors={errors}
        estados={paisDireccion(person) === 57 ? estadosColombia.estados : catalogs.estados}
        ciuState={ciuState}
        catalogsLoading={paisDireccion(person) === 57 ? estadosColombia.loading : catalogs.loading}
        exelixiFlow={exelixiFlow}
        showPais={showPaisDireccion && (prefix === 'tom_' || prefix === 'aseg_')}
      />
      <Field
        anchor={`cli-${prefix}fechaNac`}
        label={isJuridicaRcv ? 'Fecha de Constitución' : isJuridica ? 'Fecha de Constitución *' : 'Fecha de Nac. *'}
        error={errors[`${prefix}fechaNac`]}
        hint={
          isJuridica
            ? undefined
            : (() => {
                const edad = edadCumplida(person.fechaNac);
                if (edad == null) return undefined;
                return edad > 80
                  ? `${edad} años cumplidos · el plan funerario admite hasta 80`
                  : `${edad} años cumplidos`;
              })()
        }
      >
        <Input
          value={person.fechaNac ?? ''}
          onChange={(e) => setPerson({ fechaNac: e.target.value })}
          type="date"
          max={new Date().toISOString().split('T')[0]}
        />
      </Field>
      {!isJuridica && (
        <Field anchor={`cli-${prefix}sexo`} label="Sexo *" error={errors[`${prefix}sexo`]}>
          <SearchSelect
            value={person.sexo}
            options={
              catalogs.sexos.length > 0
                ? catalogs.sexos.map((s) => ({ value: String(s.label), label: s.label }))
                : [
                    { value: 'Femenino',  label: 'Femenino'  },
                    { value: 'Masculino', label: 'Masculino' },
                  ]
            }
            onChange={(value) => setPerson({ sexo: value })}
            placeholder="— Seleccionar —"
            loading={catalogs.loading}
          />
        </Field>
      )}
      {opts?.funeralInsured && (
        <>
          <Field
            anchor={`cli-${prefix}estatura`}
            label="Estatura *"
            error={errors[`${prefix}estatura`]}
            hint="Altura (mts.)"
          >
            <Input
              value={person.estatura ?? ''}
              onChange={(e) => setPerson({ estatura: e.target.value.replace(/[^0-9.,]/g, '') })}
              placeholder="1.70"
              inputMode="decimal"
            />
          </Field>
          <Field
            anchor={`cli-${prefix}peso`}
            label="Peso *"
            error={errors[`${prefix}peso`]}
            hint="Peso (kg.)"
          >
            <Input
              value={person.peso ?? ''}
              onChange={(e) => setPerson({ peso: e.target.value.replace(/[^0-9.,]/g, '') })}
              placeholder="70"
              inputMode="decimal"
            />
          </Field>
        </>
      )}
      {!isJuridica && (
        <Field anchor={`cli-${prefix}estadoCivil`} label="Estado Civil *" error={errors[`${prefix}estadoCivil`]}>
          <SearchSelect
            value={person.estadoCivil}
            options={
              catalogs.estadosCivil.length > 0
                ? catalogs.estadosCivil.map((s) => ({ value: String(s.label), label: s.label }))
                : [
                    { value: 'Soltero(a)',     label: 'Soltero(a)'     },
                    { value: 'Casado(a)',      label: 'Casado(a)'      },
                    { value: 'Divorciado(a)',  label: 'Divorciado(a)'  },
                    { value: 'Viudo(a)',       label: 'Viudo(a)'       },
                  ]
            }
            onChange={(value) => setPerson({ estadoCivil: value })}
            placeholder="— Seleccionar —"
            loading={catalogs.loading}
          />
        </Field>
      )}
      <div className="hidden sm:block"></div>
      <Field anchor={`cli-${prefix}direccion`} label="Dirección *" error={errors[`${prefix}direccion`]} full>
        <Textarea
          value={person.direccion ?? ''}
          onChange={(e) => setPerson({ direccion: clipPersonField('direccion', e.target.value) })}
          placeholder="Dirección completa"
          rows={3}
          maxLength={PERSON_FIELD_LIMITS.direccion}
        />
      </Field>
      {(prefix === 'tom_' || (prefix === 'aseg_' && personasProfesionFlow && sameInsured === false))
        && pideProfesion && (
        <ProfesionOcupacionFields
          person={person}
          setPerson={setPerson}
          prefix={prefix}
          catalogs={catalogs}
          errors={errors}
          visible={profesionVisible}
        />
      )}
    </div>
  );
  };

  return (
    <div className="animate-fade-in">
      <div className="space-y-5">
        {titularDistintoPorCarnet && (
          <TitularDistintoOcrAlert
            carnetIdentificacion={ocrRoles.asegurado?.identificacion}
            carnetTipoDoc={ocrRoles.asegurado?.tipoDoc}
            porCompraVenta={ocrRoles.titularFromCompraVenta}
          />
        )}

        {/* Tomador (Base) */}
        <SectionCard
          Icon={User}
          title="Datos de la persona que pagará la Póliza (Tomador)"
          statusLabel={isRcvEmision && diligencia ? diligenciaLabel(diligencia.itipoDiligencia).split(' ')[0] : undefined}
          statusTone={isRcvEmision && diligencia?.itipoDiligencia === 'C' ? 'warning' : 'success'}
        >
          {isRcvEmision && esPJ && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              Persona jurídica: aplica <strong>diligencia completa (DDC)</strong> según circular SAA-02-1079-2026.
            </div>
          )}
          {renderPersonForm(tomador, setTomador, 'tom_', ciudadesState, {
            secondaryIdent: checkFuneralFlow,
          })}
        </SectionCard>

        {(bfTomador || bfPreguntaTomador || (bfEsJTomador && bfEstadoTomador === 'mismo')) && (
          <SectionCard
            Icon={Users}
            title="Beneficiario final"
            description="Obligatorio para empresas (RIF J)."
            statusLabel={bfCompletoTomador ? 'Completo' : bfEstadoTomador === 'sin_consulta' ? 'Revisar' : 'Obligatorio'}
            statusTone={bfCompletoTomador ? 'success' : 'warning'}
          >
            {bfConsTomador.consultando && (
              <p className="mt-2 text-xs text-slate-500" role="status">
                Consultando si la empresa ya tiene un beneficiario final registrado…
              </p>
            )}
            {bfEsJTomador && bfEstadoTomador === 'sin_consulta' && (
              <BeneficiarioFinalAvisoConsulta prefix="bf" consultando={bfConsTomador.consultando} onReintentar={bfConsTomador.reintentar} />
            )}
            {(bfPreguntaTomador || bfEstadoTomador === 'mismo' || bfCambioTomador) && bfEsJTomador && (
              <BeneficiarioFinalPregunta
                prefix="bf"
                actual={bfActual.tom_ ?? null}
                value={bfDecTom}
                onChange={(v) => decidirBf('tom_', soloDigitos(tomador.identificacion), v)}
                error={errors.bf_decision}
              />
            )}
            {bfTomador && <BeneficiarioFinalBlock
              prefix="bf"
              dePersona="de la empresa tomadora"
              value={beneficiario_final}
              onChange={(v) => setBeneficiarioFinal(bfCambioTomador ? { ...v, reemplazar: true } : v)}
              errors={errors}
              consultas={bfConsultas}
              onConsultar={consultarBf}
              titulo={tomador.nombre}
            />}
          </SectionCard>
        )}

        {/* Declaración Legal */}
        <SectionCard
          Icon={ShieldAlert}
          title="Declaración legal"
          description="Requerida por la Superintendencia de la Actividad Aseguradora (SUDEASEG)"
        >
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-800 leading-relaxed mb-4">
            <strong>¿Qué es una Persona Políticamente Expuesta (PPE)?</strong> Es aquella que desempeña o ha desempeñado
            funciones públicas prominentes en Venezuela o en el extranjero, en los últimos 5 años.
          </div>
          <ToggleSwitch
            checked={tomador.personaPoliticamenteExpuesta}
            onChange={(v) => setTomador({ personaPoliticamenteExpuesta: v })}
            label="Soy una Persona Políticamente Expuesta (PPE)"
          />
          {!checkFuneralFlow && (
            <div className="mt-4 space-y-3">
              <div id="cli-tom_declaraVeracidad">
                <label className="flex gap-3 items-start cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(tomador.declaraVeracidad)}
                    onChange={(ev) => setTomador({ declaraVeracidad: ev.target.checked })}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                  />
                  <span className="text-sm text-slate-700 leading-relaxed">
                    Declaro que todos los datos proporcionados son ciertos, completos, libres de falsificación,
                    reticencia y omisión, y autorizo a cualquier institución u organismo público o privado para que
                    antes o después de un evento cubierto por la póliza suministre cualquier dato de interés para el
                    asegurador.
                  </span>
                </label>
                {errors.tom_declaraVeracidad && (
                  <p className="mt-1 ml-7 text-xs font-semibold text-rose-600">{errors.tom_declaraVeracidad}</p>
                )}
              </div>
              <div id="cli-tom_aceptaTerminos">
                <label className="flex gap-3 items-start cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(tomador.aceptaTerminos)}
                    onChange={(ev) => setTomador({ aceptaTerminos: ev.target.checked })}
                    className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600"
                  />
                  <span className="text-sm text-slate-700 leading-relaxed">
                    He leído y aceptado los{' '}
                    <a
                      href={`${import.meta.env.BASE_URL}legal/terminos-y-condiciones-lms.pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-bold text-indigo-600 underline"
                    >
                      Términos y Condiciones
                    </a>
                  </span>
                </label>
                {errors.tom_aceptaTerminos && (
                  <p className="mt-1 ml-7 text-xs font-semibold text-rose-600">{errors.tom_aceptaTerminos}</p>
                )}
              </div>
            </div>
          )}
        </SectionCard>

        {/* Asegurado (Titular) */}
        <div id={TITULAR_SECTION_ANCHOR} className="scroll-mt-4">
          <SectionCard
            Icon={FileText}
            title="Datos de la persona que será asegurada (Titular)"
          >
            <ToggleSwitch
              checked={!sameInsured}
              onChange={(v) => {
                // Tomador jurídico en personas: el titular siempre es otra persona (natural).
                if (tomadorPjPersonas && !v) return;
                setSameInsured(!v);
              }}
              label="¿La persona que pagará la Póliza es diferente a la que será asegurada?"
            />
            {tomadorPjPersonas && (
              <p className="mt-1 text-xs text-slate-500">
                El tomador es persona jurídica: el titular asegurado debe ser una persona natural.
              </p>
            )}
            {(checkFuneralFlow || !sameInsured) &&
              renderPersonForm(asegurado, setAsegurado, 'aseg_', aseguradoCiudades, {
                secondaryIdent: true,
                funeralInsured: checkFuneralFlow,
              })}
          </SectionCard>
        </div>

        {(bfTitular || bfPreguntaTitular || (bfEsJTitular && bfEstadoTitular === 'mismo')) && (
          <SectionCard
            Icon={Users}
            title="Beneficiario final del titular"
            description="El titular es una empresa (RIF J)."
            statusLabel={bfCompletoTitular ? 'Completo' : bfEstadoTitular === 'sin_consulta' ? 'Revisar' : 'Obligatorio'}
            statusTone={bfCompletoTitular ? 'success' : 'warning'}
          >
            {bfConsTitular.consultando && (
              <p className="mt-2 text-xs text-slate-500" role="status">
                Consultando si la empresa ya tiene un beneficiario final registrado…
              </p>
            )}
            {bfEsJTitular && bfEstadoTitular === 'sin_consulta' && (
              <BeneficiarioFinalAvisoConsulta prefix="bft" consultando={bfConsTitular.consultando} onReintentar={bfConsTitular.reintentar} />
            )}
            {bfEsJTitular && bfEstadoTitular !== 'nuevo' && bfEstadoTitular !== 'sin_consulta' && (
              <BeneficiarioFinalPregunta
                prefix="bft"
                actual={bfActual.aseg_ ?? null}
                value={bfDecTit}
                onChange={(v) => decidirBf('aseg_', soloDigitos(asegurado.identificacion), v)}
                error={errors.bft_decision}
              />
            )}
            {bfTitular && <BeneficiarioFinalBlock
              prefix="bft"
              dePersona="de la empresa titular"
              value={beneficiario_final_titular}
              onChange={(v) => setBeneficiarioFinalTitular(bfCambioTitular ? { ...v, reemplazar: true } : v)}
              errors={errors}
              consultas={bfConsultas}
              onConsultar={consultarBf}
              titulo={asegurado.nombre}
            />}
          </SectionCard>
        )}

        {checkFuneralFlow && sinBeneficiarios ? null : checkFuneralFlow ? (
          <SectionCard
            Icon={Heart}
            title="Beneficiarios"
            description="Opcional. Si no cargó la cédula del beneficiario, puede continuar. Si agrega uno, el porcentaje debe sumar 100%."
            statusLabel={errors.funeral_benef_pct || errors.funeral_benef}
            statusTone={errors.funeral_benef_pct || errors.funeral_benef ? 'warning' : 'neutral'}
          >
            <div className="space-y-4">
              {(funeral.beneficiarios ?? []).map((ben, idx) => {
                const benJur = benefJuridicoOk && isPersonaJuridica(ben.tipoDoc);
                return (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[0.7rem] font-black uppercase tracking-wider text-fuchsia-600">
                      Beneficiario {idx + 1}
                    </span>
                    <button
                      type="button"
                      className="text-[0.7rem] font-bold text-rose-500"
                      onClick={() =>
                        setFuneral({
                          beneficiarios: (funeral.beneficiarios ?? []).filter((_, i) => i !== idx),
                        })
                      }
                    >
                      Quitar
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field
                      anchor={`cli-fben_${idx}_parentesco`}
                      label="Parentesco *"
                      error={errors[`fben_${idx}_parentesco`]}
                      hint={benJur ? 'Empresa o banco: parentesco «Socio (a)»' : undefined}
                    >
                      <SearchSelect
                        value={ben.parentesco}
                        options={parentescoOptions}
                        onChange={(value) => patchFuneralBeneficiario(idx, { parentesco: value })}
                        placeholder="— Seleccionar —"
                        loading={catalogs.loading}
                      />
                    </Field>
                    <Field
                      anchor={`cli-fben_${idx}_pct`}
                      label="Porcentaje de Beneficio *"
                      error={errors[`fben_${idx}_pct`]}
                      hint="El porcentaje total de beneficio debe ser el 100%"
                    >
                      <Input
                        type="number"
                        min={1}
                        max={100}
                        value={ben.pporcen ?? ''}
                        onChange={(ev) =>
                          patchFuneralBeneficiario(idx, { pporcen: Number(ev.target.value) })
                        }
                      />
                    </Field>
                    <Field
                      anchor={`cli-fben_${idx}_id`}
                      label="Tipo Doc. Identidad *"
                      error={errors[`fben_${idx}_id`]}
                    >
                      <IdentityInput
                        tipoDoc={ben.tipoDoc || 'V'}
                        identificacion={ben.identificacion}
                        maxLength={secondaryIdentificacionMax(ben.tipoDoc)}
                        allowJuridico={!personasProfesionFlow || benefJuridicoOk}
                        allowJuridicoGC={benefJuridicoOk}
                        onTipoDocChange={(v) =>
                          patchFuneralBeneficiario(idx, {
                            tipoDoc: v,
                            // Jurídico: sin apellido, sexo ni fecha; parentesco «Socio (a)» si aún no eligió.
                            ...(benefJuridicoOk && isPersonaJuridica(v)
                              ? {
                                apellido: '',
                                sexo: '',
                                fechaNac: '',
                                ...(!ben.parentesco && parentescoSocio ? { parentesco: String(parentescoSocio.code) } : {}),
                              }
                              : {}),
                          })
                        }
                        onIdentificacionChange={(v) =>
                          patchFuneralBeneficiario(idx, {
                            identificacion: v.slice(0, secondaryIdentificacionMax(ben.tipoDoc)),
                          })
                        }
                      />
                    </Field>
                    <Field
                      anchor={`cli-fben_${idx}_nombre`}
                      label={benJur ? 'Razón social *' : 'Nombre *'}
                      error={errors[`fben_${idx}_nombre`]}
                    >
                      <Input
                        value={ben.nombre}
                        placeholder={benJur ? 'Razón social' : undefined}
                        onChange={(ev) =>
                          patchFuneralBeneficiario(idx, {
                            nombre: benJur
                              ? ev.target.value.replace(/[^\p{L}\p{N} .,&'()-]/gu, '').slice(0, PERSON_FIELD_LIMITS.nombre)
                              : clipLetters(ev.target.value, PERSON_FIELD_LIMITS.nombre),
                          })
                        }
                      />
                    </Field>
                    {!benJur && (
                    <>
                    <Field anchor={`cli-fben_${idx}_apellido`} label="Apellido *" error={errors[`fben_${idx}_apellido`]}>
                      <Input
                        value={ben.apellido}
                        onChange={(ev) =>
                          patchFuneralBeneficiario(idx, {
                            apellido: clipLetters(ev.target.value, PERSON_FIELD_LIMITS.apellido),
                          })
                        }
                      />
                    </Field>
                    <Field anchor={`cli-fben_${idx}_sexo`} label="Sexo *" error={errors[`fben_${idx}_sexo`]}>
                      <SearchSelect
                        value={ben.sexo}
                        options={
                          catalogs.sexos.length
                            ? catalogs.sexos.map((s) => ({ value: String(s.label), label: s.label }))
                            : [
                                { value: 'Masculino', label: 'Masculino' },
                                { value: 'Femenino', label: 'Femenino' },
                              ]
                        }
                        onChange={(value) => patchFuneralBeneficiario(idx, { sexo: value })}
                        placeholder="— Seleccionar —"
                        loading={catalogs.loading}
                      />
                    </Field>
                    <Field anchor={`cli-fben_${idx}_fnac`} label="Fecha de Nacimiento *" error={errors[`fben_${idx}_fnac`]}>
                      <Input
                        type="date"
                        value={ben.fechaNac ?? ''}
                        onChange={(ev) => patchFuneralBeneficiario(idx, { fechaNac: ev.target.value })}
                      />
                    </Field>
                    </>
                    )}
                  </div>
                </div>
                );
              })}
              <button
                type="button"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-fuchsia-200 text-fuchsia-600 text-sm font-bold"
                onClick={() =>
                  setFuneral({
                    beneficiarios: [
                      ...(funeral.beneficiarios ?? []),
                      emptyFuneralBeneficiario(0),
                    ],
                  })
                }
              >
                Agregar beneficiario
              </button>
            </div>
          </SectionCard>
        ) : !tarjetaFlow && !checkPatrimonialesFlow ? (
          <SectionCard
            Icon={Heart}
            title="Datos del Beneficiario Preferencial"
          >
            <ToggleSwitch
              checked={hasBeneficiary}
              onChange={setHasBeneficiary}
              label="¿Desea agregar un beneficiario preferencial a la póliza?"
            />
            {hasBeneficiary && renderPersonForm(beneficiario, setBeneficiario, 'benef_', beneficiarioCiudades, { secondaryIdent: true })}
          </SectionCard>
        ) : null}
      </div>
    </div>
  );
}
