/** Persistencia del wizard entre módulos Exélixi sin bridge (?sid=). */

export const EXELIXI_WIZARD_HANDOFF_KEY = 'exelixi_wizard_handoff';

export interface ExelixiWizardHandoff {
  tomador?: unknown;
  sameInsured?: boolean;
  asegurado?: unknown;
  hasBeneficiary?: boolean;
  beneficiario?: unknown;
  /** Beneficiario final de J (contrato nest-api). */
  beneficiario_final?: unknown;
  beneficiario_final_titular?: unknown;
  vehicle?: unknown;
  funeral?: unknown;
  patrimoniales?: unknown;
  category?: string;
  selectedPlan?: unknown;
  quote?: unknown;
  quoteVehicleSignature?: string;
  quoteState?: string;
  ocrDone?: boolean;
  diligencia?: unknown;
  savedAt: number;
}

export function readExelixiWizardHandoff(): ExelixiWizardHandoff | null {
  try {
    const raw = sessionStorage.getItem(EXELIXI_WIZARD_HANDOFF_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ExelixiWizardHandoff;
  } catch {
    return null;
  }
}

export function mergeExelixiWizardHandoff(patch: Partial<ExelixiWizardHandoff>): void {
  try {
    const prev = readExelixiWizardHandoff() ?? { savedAt: 0 };
    sessionStorage.setItem(
      EXELIXI_WIZARD_HANDOFF_KEY,
      JSON.stringify({ ...prev, ...patch, savedAt: Date.now() }),
    );
  } catch {
    /* ignore */
  }
}
