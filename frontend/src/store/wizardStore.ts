import { create } from 'zustand';
import type {
  WizardState,
  DocType,
  DocumentState,
  TomadorData,
  PersonData,
  VehicleData,
  FuneralData,
  PatrimonialesData,
  FuneralPerson,
  Plan,
  PaymentMethod,
  IssuedPolicy,
  PolicyQuote,
  QuoteState,
} from '../types';
import { buildDiligenciaState, preClasificarDiligencia, type DiligenciaState } from '../lib/diligencia';
import { getProductId } from '../lib/product';
import type { BeneficiarioFinal, BfMetaMap } from '../lib/beneficiario-final';

const defaultDoc = (): DocumentState => ({ status: 'idle', progress: 0 });

const defaultTomador = (): TomadorData => ({
  tipoDoc: 'V',
  identificacion: '',
  nombre: '',
  apellido: '',
  telefono: '',
  email: '',
  email2: '',
  fechaNac: '',
  sexo: '',
  estadoCivil: '',
  estado: '',
  ciudad: '',
  direccion: '',
  personaPoliticamenteExpuesta: false,
});

const defaultPerson = (): PersonData => ({
  nombre: '',
  apellido: '',
  identificacion: '',
  tipoDoc: 'V',
  fechaNac: '',
  parentesco: '',
  licencia: '',
  relacion: '',
  telefono: '',
  email: '',
});

const defaultVehicle = (): VehicleData => ({
  placa: '',
  tipoPlaca: 'nacional',
  marca: '',
  modelo: '',
  año: '',
  color: '',
  serial: '',
  serialMotor: '',
  ntoneladas: undefined,
  precargorcv: 0,
  uso: 'Particular',
});

const defaultFuneralPerson = (parentesco = ''): FuneralPerson => ({
  tipoDoc: 'V',
  identificacion: '',
  nombre: '',
  apellido: '',
  fechaNac: '',
  sexo: '',
  parentesco,
});

const defaultPatrimoniales = (): PatrimonialesData => ({
  datosBien: '',
  tipo: '',
  descripcion: '',
});

const defaultFuneral = (): FuneralData => ({
  // El primer asegurado es el titular (parentesco=1).
  asegurados: [defaultFuneralPerson('1')],
  beneficiarios: [],
  frecuencia: 'M',
  diagnosticoEnfermedad: false,
  descripcionEnfermedad: '',
  aceptaTerminos: false,
  healthAnswers: {},
  healthQuestionnaireDone: false,
});

interface WizardActions {
  goTo: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  setDocState: (doc: DocType, state: Partial<DocumentState>) => void;
  setOcrDone: (done: boolean) => void;
  setTomador: (data: Partial<TomadorData>) => void;
  setSameInsured: (v: boolean) => void;
  setAsegurado: (data: Partial<PersonData>) => void;
  setDifferentPayer: (v: boolean) => void;
  setPagador: (data: Partial<PersonData>) => void;
  setHasBeneficiary: (v: boolean) => void;
  setBeneficiario: (data: Partial<PersonData>) => void;
  setBeneficiarioFinal: (data: BeneficiarioFinal | null) => void;
  /** Meta del BF del J (¿ya tiene BF? ¿sigue siendo el mismo?) que sobrevive al desmontar la emisión. */
  setBfMeta: (fn: (prev: BfMetaMap) => BfMetaMap) => void;
  setBeneficiarioFinalTitular: (data: BeneficiarioFinal | null) => void;
  setHasDriver: (v: boolean) => void;
  setConductor: (data: Partial<PersonData>) => void;
  setVehicle: (data: Partial<VehicleData>) => void;
  setFuneral: (data: Partial<FuneralData>) => void;
  setPatrimoniales: (data: Partial<PatrimonialesData>) => void;
  setCategory: (c: string) => void;
  setSelectedPlan: (plan: Plan | null) => void;
  setPaymentMethod: (m: PaymentMethod) => void;
  setPolicy: (p: IssuedPolicy) => void;
  setQuote: (q: PolicyQuote, vehicleSignature: string) => void;
  setQuoteState: (s: QuoteState, error?: string | null) => void;
  clearQuote: () => void;
  setDiligencia: (data: Partial<DiligenciaState> | null) => void;
  setMetadataCanal: (data: Record<string, unknown> | null) => void;
  reset: () => void;
}

const initialState: WizardState = {
  step: 1,
  product: getProductId(),
  documents: {
    cedula: defaultDoc(),
    cedula_titular: defaultDoc(),
    cedula_beneficiario: defaultDoc(),
    licencia: defaultDoc(),
    certificado: defaultDoc(),
    rif: defaultDoc(),
    pasaporte: defaultDoc(),
    embarcacion: defaultDoc(),
    renave: defaultDoc(),
    navegabilidad: defaultDoc(),
    compra_venta: defaultDoc(),
    acta_constitutiva: defaultDoc(),
    cedula_rep_legal: defaultDoc(),
    recibo_servicio: defaultDoc(),
    referencia_bancaria: defaultDoc(),
    declaracion_islr: defaultDoc(),
  },
  ocrDone: false,
  tomador: defaultTomador(),
  funeral: defaultFuneral(),
  patrimoniales: defaultPatrimoniales(),
  sameInsured: true,
  asegurado: defaultPerson(),
  differentPayer: false,
  pagador: defaultPerson(),
  hasBeneficiary: false,
  beneficiario: defaultPerson(),
  beneficiario_final: null,
  beneficiario_final_titular: null,
  bfMeta: {},
  hasDriver: false,
  conductor: defaultPerson(),
  vehicle: defaultVehicle(),
  category: '',
  selectedPlan: null,
  // 'mobile' (Pago MÃ³vil vÃ­a Banco Activo) es el mÃ©todo activo por defecto.
  // 'transfer' estÃ¡ oculto en la UI por ahora; se mantendrÃ¡ el tipo para compat.
  paymentMethod: 'mobile',
  policy: null,
  quote: null,
  quoteState: 'idle',
  quoteError: null,
  quoteVehicleSignature: null,
  diligencia: buildDiligenciaState({ itipoDiligencia: 'S', clasificadoEn: 'formulario' }),
  metadataCanal: null,
};

export const useWizardStore = create<WizardState & WizardActions>()((set) => ({
  ...initialState,

  goTo: (step) => set({ step }),
  nextStep: () => set((s) => ({ step: Math.min(s.step + 1, 6) })),
  prevStep: () => set((s) => ({ step: Math.max(s.step - 1, 1) })),

  setDocState: (doc, state) =>
    set((s) => ({
      documents: {
        ...s.documents,
        [doc]: { ...s.documents[doc], ...state },
      },
    })),

  setOcrDone: (ocrDone) => set({ ocrDone }),

  setTomador: (data) =>
    set((s) => ({ tomador: { ...s.tomador, ...data } })),

  setSameInsured: (sameInsured) => set({ sameInsured, differentPayer: !sameInsured }),

  setAsegurado: (data) =>
    set((s) => ({ asegurado: { ...s.asegurado, ...data } })),

  setDifferentPayer: (differentPayer) => set({ differentPayer }),

  setPagador: (data) =>
    set((s) => ({ pagador: { ...s.pagador, ...data } })),

  setHasBeneficiary: (hasBeneficiary) => set({ hasBeneficiary }),

  setBeneficiario: (data) =>
    set((s) => ({ beneficiario: { ...s.beneficiario, ...data } })),

  setBeneficiarioFinal: (beneficiario_final) => set({ beneficiario_final }),

  setBfMeta: (fn) => set((s) => ({ bfMeta: fn(s.bfMeta) })),

  setBeneficiarioFinalTitular: (beneficiario_final_titular) => set({ beneficiario_final_titular }),

  setHasDriver: (hasDriver) => set({ hasDriver }),

  setConductor: (data) =>
    set((s) => ({ conductor: { ...s.conductor, ...data } })),

  setVehicle: (data) =>
    set((s) => {
      const next = { ...s.vehicle, ...data };
      // Invalidamos quote si cambian datos relevantes para la cotizacion.
      // Incluimos cmarca/cmodelo/cversion para que el cambio de selector INMA tambiÃ©n invalide.
      const sigKeys: (keyof VehicleData)[] = [
        'placa', 'marca', 'modelo', 'año', 'uso', 'cmarca', 'cmodelo', 'cversion',
        'ccategoria_uso', 'ntoneladas', 'precargorcv', 'tipoPlaca',
      ];
      const changed = sigKeys.some((k) => s.vehicle[k] !== next[k]);
      if (changed && s.quote) {
        return {
          vehicle: next,
          quote: null,
          quoteState: 'idle',
          quoteError: null,
          quoteVehicleSignature: null,
        };
      }
      return { vehicle: next };
    }),

  setFuneral: (data) =>
    set((s) => ({ funeral: { ...s.funeral, ...data } })),

  setPatrimoniales: (data) =>
    set((s) => ({ patrimoniales: { ...s.patrimoniales, ...data } })),

  setCategory: (category) => set({ category, selectedPlan: null }),

  setSelectedPlan: (selectedPlan) => set({ selectedPlan }),

  setPaymentMethod: (paymentMethod) => set({ paymentMethod }),

  setPolicy: (policy) => set({ policy }),

  setQuote: (quote, vehicleSignature) =>
    set({
      quote,
      quoteState: 'ready',
      quoteError: null,
      quoteVehicleSignature: vehicleSignature,
    }),

  setQuoteState: (quoteState, quoteError = null) =>
    set({ quoteState, quoteError }),

  clearQuote: () =>
    set({ quote: null, quoteState: 'idle', quoteError: null, quoteVehicleSignature: null }),

  setDiligencia: (data) =>
    set((s) => {
      if (data === null) {
        return {
          diligencia: buildDiligenciaState({
            itipoDiligencia: preClasificarDiligencia(s.tomador.tipoDoc),
            clasificadoEn: 'formulario',
          }),
        };
      }
      const base = s.diligencia ?? buildDiligenciaState({
        itipoDiligencia: preClasificarDiligencia(s.tomador.tipoDoc),
        clasificadoEn: 'formulario',
      });
      return { diligencia: { ...base, ...data } };
    }),

  setMetadataCanal: (data) => set({ metadataCanal: data }),

  reset: () => set(initialState),
}));

// ExposiciÃ³n controlada al objeto global para tests E2E (Playwright).
// Solo se activa cuando el frontend corre en modo desarrollo (vite dev) o
// cuando explÃ­citamente se setea VITE_E2E_EXPOSE_STORE=1 en el build.
// En producciÃ³n NO se expone para evitar manipulaciÃ³n externa del estado.
if (
  typeof window !== 'undefined' &&
  (import.meta.env?.DEV || import.meta.env?.VITE_E2E_EXPOSE_STORE === '1')
) {
  (window as unknown as Record<string, unknown>).__wizardStore = useWizardStore;
}
