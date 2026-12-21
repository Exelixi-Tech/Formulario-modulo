import { AlertTriangle, RefreshCw } from 'lucide-react';

interface Props {
  /** 'bf' (tomador) o 'bft' (titular): ancla del aviso. */
  prefix: 'bf' | 'bft';
  consultando: boolean;
  onReintentar: () => void;
}

/**
 * Aviso ámbar (revisar) cuando no se pudo saber si la empresa ya tiene beneficiario final. No bloquea:
 * el bloque sigue editable y nest-api puede detener la emisión si el beneficiario final no coincide. Sin consulta no hay tarjeta
 * «¿Sigue siendo el mismo?»: la salida es «Reintentar» (no se manda reemplazar:true a ciegas).
 */
export function BeneficiarioFinalAvisoConsulta({ prefix, consultando, onReintentar }: Props) {
  return (
    <div
      id={`cli-${prefix}_aviso_consulta`}
      role="alert"
      className="mt-3 flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="flex items-start gap-2 leading-relaxed">
        <AlertTriangle size={16} className="mt-0.5 flex-shrink-0" strokeWidth={2.2} aria-hidden="true" />
        <span>
          <strong>No pudimos consultar en Sis2000 si esta empresa ya tiene beneficiario final.</strong>{' '}
          Pulsa «Reintentar» para ver si ya tiene uno y poder confirmar si sigue siendo el mismo o cambió. Si no se logra consultar
          y la empresa ya tiene uno distinto, la emisión puede detenerse.
        </span>
      </p>
      <button
        type="button"
        onClick={onReintentar}
        disabled={consultando}
        className="inline-flex min-h-[44px] flex-shrink-0 items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-medium text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
      >
        <RefreshCw size={16} className={consultando ? 'animate-spin' : ''} aria-hidden="true" />
        {consultando ? 'Consultando…' : 'Reintentar'}
      </button>
    </div>
  );
}
