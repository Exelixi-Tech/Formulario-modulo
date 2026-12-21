import {
  etiquetaBeneficiarioFinalActual,
  type BeneficiarioFinalActual,
  type BfDecision,
} from '../../lib/beneficiario-final';

interface Props {
  /** 'bf' (tomador) o 'bft' (titular): prefijo de la clave de error y ancla. */
  prefix: 'bf' | 'bft';
  actual: BeneficiarioFinalActual | null;
  value: BfDecision;
  onChange: (next: BfDecision) => void;
  error?: string;
}

/** Tarjeta para el J que ya tiene beneficiario final: ¿sigue siendo el mismo o cambió? */
export function BeneficiarioFinalPregunta({ prefix, actual, value, onChange, error }: Props) {
  const etiqueta = etiquetaBeneficiarioFinalActual(actual);
  const opcion = (v: Exclude<BfDecision, ''>, texto: string) => (
    <button
      type="button"
      onClick={() => onChange(v)}
      aria-pressed={value === v}
      className={`flex-1 rounded-xl border px-4 py-2.5 text-sm font-medium transition-colors ${
        value === v
          ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
      }`}
    >
      {texto}
    </button>
  );
  return (
    <div className="mt-4 space-y-3 animate-fade-in" id={`cli-${prefix}_decision`}>
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-sm text-slate-700">
        <span className="font-medium">Beneficiario final registrado:</span>{' '}
        {etiqueta || 'ya tiene uno asociado'}
      </div>
      <p className="text-sm font-medium text-slate-700">¿Sigue siendo el mismo? *</p>
      <div className="flex flex-col sm:flex-row gap-3">
        {opcion('mismo', 'Sí, es el mismo')}
        {opcion('cambio', 'No, cambió')}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
