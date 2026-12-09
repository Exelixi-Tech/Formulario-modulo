import { isEmbarcacionesMetadata } from '../lib/embarcacion-ocr';
import { Fragment, useState } from 'react';
import {
  ChevronLeft, ChevronRight, FileText, UserCog, ShieldCheck, CreditCard, Car, Users, Building2,
} from 'lucide-react';
import {
  canNavigateToStep,
  getDefaultRequiredDocs,
  getNavigationBlockReason,
  getPreviousAllowedStep,
} from '../lib/wizard-navigation';
import { useWizardStore } from '../store/wizardStore';
import { getProductConfig } from '../lib/product';
import { isCotizadorFlow } from '../lib/cotizador-flow';
import { toast } from '../store/toastStore';
import {
  isTarjetaLocalStep,
  isTarjetaRcvFlow,
  navigateTarjetaToStep,
  tarjetaYaPagada,
} from '../lib/rcv-tarjeta-flow';
import { StepGlyph, StepKicker, StepperFxStyles, StepperProgress, STEPPER_TONE_NAVY } from './StepperFx';

type StepItem = { n: number; label: string; Icon: typeof Car; displayStep?: number };

/**
 * Stepper horizontal en barra blanca (estilo píldora).
 * Flechas ◀ ▶ navegan entre pasos del flujo guardando estado vía bridge.
 */
export function TopStepper() {
  const step = useWizardStore((s) => s.step);
  const ocrDone = useWizardStore((s) => s.ocrDone);
  const documents = useWizardStore((s) => s.documents);
  const selectedPlan = useWizardStore((s) => s.selectedPlan);
  const metadataCanal = useWizardStore((s) => s.metadataCanal);
  // Tarjeta ya pagada en caja (Farmatodo): el paso Pago no existe en este flujo.
  const sinPasoPago = tarjetaYaPagada(metadataCanal);
  const esEmbarcacion = isEmbarcacionesMetadata(metadataCanal);
  const product = getProductConfig();
  const cotizadorRcv = isCotizadorFlow() && product.id === 'rcv';
  const [navigating, setNavigating] = useState(false);
  const [navTarget, setNavTarget] = useState<number | null>(null);

  const navSnapshot = {
    step,
    ocrDone,
    documents,
    selectedPlan,
    requiredDocTypes: getDefaultRequiredDocs(product.id),
  };

  // Misma visual que RCV: stepper completo también en Exélixi (paridad de flujo).
  const STEPS: StepItem[] = cotizadorRcv
    ? [
        { n: 3, displayStep: 1, label: 'Vehículo', Icon: Car },
        { n: 4, displayStep: 2, label: 'Plan', Icon: ShieldCheck },
      ]
    : product.exelixiCatalog
    ? [
        { n: 1, label: 'Documentos', Icon: FileText },
        { n: 2, label: 'Cliente', Icon: UserCog },
        ...(product.hasVehicle
          ? [{ n: 3, label: 'Vehículo', Icon: Car }]
          : product.useFuneralStep
            ? [{ n: 3, label: 'Personas', Icon: Users }]
            : []),
        { n: 4, label: 'Plan', Icon: ShieldCheck },
        ...(sinPasoPago ? [] : [{ n: 5, label: 'Pago', Icon: CreditCard }]),
      ]
    : [
        { n: 1, label: 'Documentos', Icon: FileText },
        { n: 2, label: product.hasVehicle ? 'Emisión' : 'Tomador', Icon: UserCog },
        ...(product.hasVehicle
          ? [{ n: 3, label: 'Vehículo', Icon: Car }]
          : [{ n: 3, label: product.id === 'patrimoniales' ? (esEmbarcacion ? 'Embarcación' : 'Bien') : 'Personas', Icon: product.id === 'patrimoniales' ? Building2 : Users }]),
        { n: 4, label: 'Plan', Icon: ShieldCheck },
        ...(sinPasoPago ? [] : [{ n: 5, label: 'Pago', Icon: CreditCard }]),
      ];

  /** Pasos que este módulo renderiza localmente. */
  const LOCAL_STEPS = cotizadorRcv
    ? [3]
    : product.exelixiCatalog
      ? [2, 3]
      : [2, 3];
  const EXELIXI_LOCAL_STEPS = LOCAL_STEPS;

  function bridgeNavAvailable(): boolean {
    return Boolean(window.__bridgeNavigateStep ?? window.__bridge?.navigateToStep);
  }

  function allowedExelixiTarget(target: number): boolean {
    if (!STEPS.some((s) => s.n === target)) return false;
    if (!EXELIXI_LOCAL_STEPS.includes(target) && !bridgeNavAvailable()) return false;
    return true;
  }

  function canGoTo(target: number): boolean {
    if (cotizadorRcv) {
      if (!allowedExelixiTarget(target)) return false;
      return canNavigateToStep(step, target, navSnapshot);
    }
    if (product.exelixiCatalog && !allowedExelixiTarget(target)) return false;
    return canNavigateToStep(step, target, navSnapshot);
  }

  async function goToStep(target: number) {
    if (navigating || target === step) return;
    if ((cotizadorRcv || product.exelixiCatalog) && !allowedExelixiTarget(target)) return;
    if (!cotizadorRcv && !product.exelixiCatalog && (target < 1 || target > 5)) return;

    if (!canGoTo(target)) {
      const reason = getNavigationBlockReason(step, target, navSnapshot);
      toast.warning('Navegación bloqueada', reason ?? 'No puedes ir a ese paso todavía.');
      return;
    }

    setNavigating(true);
    setNavTarget(target);
    try {
      await window.__bridge?.ready;
      const fn = window.__bridgeNavigateStep ?? window.__bridge?.navigateToStep;
      if (fn) {
        await fn(target);
      } else if (isTarjetaRcvFlow() && !isTarjetaLocalStep(target)) {
        // Tarjeta (sin bridge): el paso vive en otro módulo; ir allá con el estado guardado.
        navigateTarjetaToStep(target);
        return;
      } else {
        useWizardStore.getState().goTo(target);
      }
    } finally {
      setNavigating(false);
      setNavTarget(null);
    }
  }

  const activeIdx = STEPS.findIndex((st) => st.n >= step);
  const progressRatio = STEPS.length > 1 ? (activeIdx < 0 ? 1 : activeIdx / (STEPS.length - 1)) : 0;

  const prevStep = getPreviousAllowedStep(step);
  const maxStep = cotizadorRcv || product.exelixiCatalog
    ? (STEPS[STEPS.length - 1]?.n ?? 2)
    : (sinPasoPago ? 4 : 5);
  const canPrev = prevStep != null && !navigating && canGoTo(prevStep);
  const nextTarget = step + 1;
  const canNext = step < maxStep && !navigating && canGoTo(nextTarget);

  return (
    <div className="sfx-root hidden lg:block w-full mb-8 animate-fade-in">
      <StepperFxStyles tone={STEPPER_TONE_NAVY} />
      <div className={cotizadorRcv ? 'flex justify-center' : 'flex items-center gap-2.5'}>
        <div className={cotizadorRcv ? 'inline-flex items-center gap-2.5' : 'flex items-center gap-2.5 flex-1 min-w-0'}>
        <button
          type="button"
          onClick={() => prevStep != null && goToStep(prevStep)}
          disabled={!canPrev}
          className="sfx-arrow flex-shrink-0 w-9 h-9 rounded-full bg-slate-700 text-white grid place-items-center shadow-md hover:bg-slate-800 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-slate-700"
          aria-label="Paso anterior"
        >
          <ChevronLeft size={18} strokeWidth={2.5} />
        </button>

        <nav
          className={
            cotizadorRcv
              ? 'bg-white rounded-full shadow-[0_8px_32px_rgba(15,23,42,0.09)] border border-slate-200/70 px-6 py-3.5'
              : 'relative flex-1 min-w-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden bg-white rounded-full shadow-[0_8px_32px_rgba(15,23,42,0.09)] border border-slate-200/70 px-5 py-3.5'
          }
          aria-label="Progreso de suscripción"
        >
          <ol className={`flex items-center ${cotizadorRcv ? 'gap-1' : 'gap-5 xl:gap-8 min-w-max'}`}>
            {STEPS.map(({ n, label, Icon, displayStep }, idx) => {
              const isComplete = n < step;
              const isActive = n === step;
              const isClickable = n !== step && !navigating && canGoTo(n);
              const reachable = n !== step && canGoTo(n);
              const canReturn = reachable && n < step;
              const lockedDone = isComplete && !reachable;
              const stepLabel = displayStep ?? n;

              return (
                <Fragment key={n}>
                  {cotizadorRcv && idx > 0 && (
                    <li aria-hidden className="flex items-center px-1">
                      <span
                        className={`block h-0.5 w-10 sm:w-12 rounded-full transition-colors ${
                          step > STEPS[idx - 1].n ? 'bg-[#0F1A5A]' : 'bg-slate-200'
                        }`}
                      />
                    </li>
                  )}
                <li className="flex items-center gap-2.5 flex-shrink-0">
                  <button
                    type="button"
                    disabled={!isClickable}
                    onClick={() => isClickable && goToStep(n)}
                    title={canReturn ? `Volver a ${label}` : lockedDone ? (n === 1 ? 'Los documentos ya fueron cargados' : 'Este paso ya no se puede modificar') : undefined}
                    style={{ animationDelay: `${idx * 70}ms` }}
                    className={`sfx-step flex items-center gap-2.5 text-left rounded-lg ${
                      isClickable ? 'cursor-pointer' : 'cursor-default'
                    } ${canReturn ? 'sfx-can-return' : reachable ? 'sfx-can-advance' : ''} ${
                      isActive ? 'sfx-active' : ''
                    } ${lockedDone ? 'sfx-locked' : ''}`}
                  >
                    <div
                      className={`
                        sfx-circle w-10 h-10 rounded-full grid place-items-center flex-shrink-0 transition-colors duration-200
                        ${isComplete
                          ? 'bg-[#0F1A5A] shadow-[0_4px_12px_rgba(15,26,90,0.35)]'
                          : isActive
                          ? 'bg-[#ECEFF8] ring-2 ring-[#0F1A5A]/40'
                          : 'bg-slate-100'
                        }
                      `}
                    >
                      <StepGlyph
                        Icon={Icon}
                        isComplete={isComplete}
                        isActive={isActive}
                        canReturn={canReturn}
                        locked={lockedDone}
                        loading={navTarget === n}
                      />
                    </div>

                    <div className="min-w-0">
                      <p
                        className={`text-[0.62rem] font-bold tracking-[0.12em] uppercase leading-none ${
                          isComplete ? 'text-[#0F1A5A]' : isActive ? 'text-[#E84F51]' : 'text-slate-400'
                        }`}
                      >
                        <StepKicker
                          label={`PASO 0${stepLabel}`}
                          canReturn={canReturn}
                          canAdvance={reachable && n > step}
                          locked={lockedDone}
                          lockedText={n === 1 ? 'Ya cargados' : 'Bloqueado'}
                        />
                      </p>
                      <p
                        className={`mt-1 text-[0.88rem] font-bold leading-tight truncate max-w-[9.5rem] ${
                          isComplete || isActive ? 'text-[#0f1a5a]' : 'text-slate-400'
                        }`}
                      >
                        {label}
                      </p>
                    </div>
                  </button>
                </li>
                </Fragment>
              );
            })}
          </ol>
          {!cotizadorRcv && <StepperProgress ratio={progressRatio} />}
        </nav>

        <button
          type="button"
          onClick={() => goToStep(nextTarget)}
          disabled={!canNext}
          className="sfx-arrow flex-shrink-0 w-9 h-9 rounded-full bg-slate-700 text-white grid place-items-center shadow-md hover:bg-slate-800 transition-colors disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-slate-700"
          aria-label="Paso siguiente"
        >
          <ChevronRight size={18} strokeWidth={2.5} />
        </button>
        </div>
      </div>
    </div>
  );
}
