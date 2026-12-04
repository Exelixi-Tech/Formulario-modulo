import { useState, useEffect, useCallback, useRef } from 'react';
import { useWizardStore } from '../../store/wizardStore';
import { Field, Input } from '../../components/ui/FormField';
import { IdentityInput } from '../../components/ui/IdentityInput';
import { SearchSelect } from '../../components/ui/SearchSelect';
import { useCatalogs } from '../../hooks/useCatalogs';
import { useProductConfig } from '../../hooks/useProductConfig';
import { getProductConfig, getProductId } from '../../lib/product';
import { fetchFuneralPlanes } from '../../lib/api';
import {
  additionalParentescos,
  ageErrorForParentesco,
  unionAdditionalParentescos,
  type PlanParentesco,
} from '../../lib/funeralPlanParentescos';
import { syncTitularFromTomador } from '../../lib/funeral-sync';
import {
  cedulaTienePolizaVigente,
  polizaVigenteCramo,
  polizaVigenteLabel,
} from '../../lib/funeral-cedula-check';
import { isViajeroPersonasCanal } from '../../lib/viajero-canal';
import { formatTelefono, validateRequiredVePhone } from '../../lib/phone';
import { PERSON_FIELD_LIMITS, clipPersonField } from '../../lib/field-limits';
import {
  secondaryIdentificacionMax,
  validateSecondaryPersonIdentificacion,
} from '../../lib/person-identificacion';
import { validateTitularAseguradoNatural } from '../../lib/persona-natural';
import { toast } from '../../store/toastStore';
import { SectionCard } from '../emission/EmissionStep';
import type { FuneralPerson } from '../../types';
import { Users, Heart, Plus, Trash2 } from 'lucide-react';

const EMPRESA_ID = Number(import.meta.env.VITE_EMPRESA_ID ?? 1);

/** Solo letras, tildes, ñ y espacios. */
function onlyLetters(v: string): string {
  return v.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ\s]/g, '');
}

/** Aplica máscara visual al teléfono: (0414) 123-4567 */
function maskPhone(v: string | undefined): string {
  if (!v) return '';
  return formatTelefono(v);
}

const emailRe   = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
interface PersonErrors {
  nombre?: string;
  apellido?: string;
  identificacion?: string;
  fechaNac?: string;
  sexo?: string;
  parentesco?: string;
  telefono?: string;
  email?: string;
}

/**
 * Tarjeta de una persona (asegurado o beneficiario). El titular (isTitular)
 * tiene el parentesco fijo en "Titular" y no se puede eliminar.
 */
function PersonFields({
  person,
  errors,
  isTitular,
  parentescoOptions,
  sexoOptions,
  loading,
  identityLoading,
  onChange,
  onIdentificacionBlur,
}: {
  person: FuneralPerson;
  errors: PersonErrors;
  isTitular: boolean;
  parentescoOptions: { value: string; label: string }[];
  sexoOptions: { value: string; label: string }[];
  loading: boolean;
  identityLoading?: boolean;
  onChange: (patch: Partial<FuneralPerson>) => void;
  onIdentificacionBlur?: (identificacion: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <Field
        label="Identificación *"
        error={errors.identificacion}
        hint={
          identityLoading
            ? 'Consultando Sis2000…'
            : onIdentificacionBlur
              ? 'Al completar la cédula se verifica si se puede asegurar'
              : undefined
        }
      >
        <IdentityInput
          tipoDoc={person.tipoDoc || 'V'}
          identificacion={person.identificacion}
          maxLength={secondaryIdentificacionMax(person.tipoDoc)}
          allowJuridico={false}
          loading={identityLoading}
          onTipoDocChange={(v) => onChange({ tipoDoc: v })}
          onIdentificacionChange={(v) =>
            onChange({ identificacion: v.slice(0, secondaryIdentificacionMax(person.tipoDoc)) })
          }
          onIdentificacionBlur={onIdentificacionBlur}
        />
      </Field>

      <Field label="Parentesco *" error={errors.parentesco}>
        {isTitular ? (
          <Input value="Titular" disabled readOnly />
        ) : (
          <SearchSelect
            value={person.parentesco}
            options={parentescoOptions}
            onChange={(value) => onChange({ parentesco: value })}
            placeholder="— Seleccionar —"
            loading={loading}
          />
        )}
      </Field>

      <Field label="Nombre *" error={errors.nombre}>
        <Input
          value={person.nombre}
          onChange={(e) =>
            onChange({
              nombre: onlyLetters(e.target.value).slice(0, PERSON_FIELD_LIMITS.nombre),
            })
          }
          placeholder="Nombre"
          autoComplete="given-name"
          maxLength={PERSON_FIELD_LIMITS.nombre}
        />
      </Field>

      <Field label="Apellido *" error={errors.apellido}>
        <Input
          value={person.apellido}
          onChange={(e) =>
            onChange({
              apellido: onlyLetters(e.target.value).slice(0, PERSON_FIELD_LIMITS.apellido),
            })
          }
          placeholder="Apellido"
          autoComplete="family-name"
          maxLength={PERSON_FIELD_LIMITS.apellido}
        />
      </Field>

      <Field label="Fecha de nacimiento *" error={errors.fechaNac}>
        <Input
          value={person.fechaNac}
          onChange={(e) => onChange({ fechaNac: e.target.value })}
          type="date"
          max={new Date().toISOString().split('T')[0]}
        />
      </Field>

      <Field label="Sexo *" error={errors.sexo}>
        <SearchSelect
          value={person.sexo}
          options={
            sexoOptions.length > 0
              ? sexoOptions
              : [
                  { value: 'Femenino', label: 'Femenino' },
                  { value: 'Masculino', label: 'Masculino' },
                ]
          }
          onChange={(value) => onChange({ sexo: value })}
          placeholder="— Seleccionar —"
          loading={loading}
        />
      </Field>

      <Field
        label="Teléfono *"
        error={errors.telefono}
        hint="11 dígitos · Digitel 0412/0422 · Movistar 0414/0424 · Movilnet 0416/0426 · fijos 02XX"
      >
        <Input
          value={maskPhone(person.telefono)}
          onChange={(e) => onChange({ telefono: formatTelefono(e.target.value) })}
          placeholder="(0412) 123-4567"
          type="tel"
          inputMode="numeric"
          maxLength={PERSON_FIELD_LIMITS.telefonoDisplay}
        />
      </Field>

      <Field label="Correo (Opcional)" error={errors.email}>
        <Input
          value={person.email ?? ''}
          onChange={(e) => onChange({ email: clipPersonField('email', e.target.value) })}
          placeholder="correo@ejemplo.com"
          type="email"
          inputMode="email"
          maxLength={PERSON_FIELD_LIMITS.email}
        />
      </Field>
    </div>
  );
}

export function FuneralStep() {
  const { tomador, asegurado, funeral, setFuneral, sameInsured, selectedPlan, metadataCanal } =
    useWizardStore();
  const skipPolizaVigente = isViajeroPersonasCanal(metadataCanal);
  const polizaCramo = polizaVigenteCramo(metadataCanal);

  const producto = getProductId();
  const { config } = useProductConfig(EMPRESA_ID, producto, 'formulario');
  const isSeccionActiva = (seccion: string) => {
    if (!config?.secciones) return true;
    if (Array.isArray(config.secciones)) {
      const found = config.secciones.find((s: any) => s.key === seccion);
      return found ? found.activo : false;
    }
    return config.secciones[seccion]?.activo ?? true;
  };

  useEffect(() => {
    syncTitularFromTomador();
  }, [
    sameInsured,
    tomador.identificacion,
    tomador.nombre,
    tomador.apellido,
    tomador.fechaNac,
    tomador.sexo,
    tomador.telefono,
    tomador.email,
    asegurado.identificacion,
    asegurado.nombre,
    asegurado.apellido,
    asegurado.fechaNac,
    asegurado.sexo,
    asegurado.telefono,
    asegurado.email,
    asegurado.estadoCivil,
    asegurado.cestado,
    asegurado.cciudad,
    asegurado.direccion,
    asegurado.peso,
    asegurado.estatura,
    tomador.estadoCivil,
    tomador.cestado,
    tomador.cciudad,
    tomador.direccion,
  ]);
  const catalogs = useCatalogs();
  const [, setAsegErrors] = useState<PersonErrors[]>([]);
  const [benefErrors, setBenefErrors] = useState<PersonErrors[]>([]);
  const [, setCedulaChecking] = useState<Record<number, boolean>>({});
  const [planParentescos, setPlanParentescos] = useState<PlanParentesco[]>([]);
  const lastAsegCedula = useRef<Record<number, string>>({});
  const lastAsegOk = useRef<Record<number, boolean>>({});
  const productCfg = getProductConfig();

  useEffect(() => {
    let cancelled = false;
    fetchFuneralPlanes(productCfg.cramo || 9)
      .then((planes) => {
        if (cancelled) return;
        const fromSelected = selectedPlan?.cplan
          ? planes.find((p) => String(p.cplan) === String(selectedPlan.cplan))
          : undefined;
        const list = fromSelected?.parentescos?.length
          ? additionalParentescos(fromSelected.parentescos)
          : selectedPlan?.parentescos?.length
            ? additionalParentescos(selectedPlan.parentescos)
            : unionAdditionalParentescos(planes);
        setPlanParentescos(list);
      })
      .catch(() => {
        if (!cancelled) setPlanParentescos(selectedPlan?.parentescos ?? []);
      });
    return () => { cancelled = true; };
  }, [productCfg.cramo, selectedPlan?.cplan, selectedPlan?.parentescos]);

  const catalogFallback =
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

  const parentescoOptions = planParentescos.length
    ? planParentescos.map((p) => ({ value: String(p.cparen), label: p.xparentesco }))
    : catalogFallback;

  const sexoOptions = catalogs.sexos.map((s) => ({ value: String(s.label), label: s.label }));

  // ── Helpers de listas ─────────────────────────────────────────────────────
  const updateBeneficiario = (idx: number, patch: Partial<FuneralPerson>) => {
    const next = funeral.beneficiarios.map((b, i) => (i === idx ? { ...b, ...patch } : b));
    setFuneral({ beneficiarios: next });
  };
  const addBeneficiario = () =>
    setFuneral({
      beneficiarios: [
        ...funeral.beneficiarios,
        { tipoDoc: 'V', identificacion: '', nombre: '', apellido: '', fechaNac: '', sexo: '', parentesco: '' },
      ],
    });
  const removeBeneficiario = (idx: number) =>
    setFuneral({ beneficiarios: funeral.beneficiarios.filter((_, i) => i !== idx) });

  // ── Validación ──────────────────────────────────────────────────────────
  const validatePerson = (p: FuneralPerson, isTitular: boolean): PersonErrors => {
    const e: PersonErrors = {};
    if (isTitular) {
      // El titular (primer asegurado) nunca puede ser J/G/C: solo el tomador.
      const natErr = validateTitularAseguradoNatural(p.tipoDoc, p.identificacion);
      if (natErr) e.identificacion = natErr;
      return e;
    }

    const req = (v?: string) => !(v ?? '').trim();
    const len = (v?: string) => (v ?? '').trim().length;

    // Asegurados y beneficiarios de personas: siempre persona natural (sin RIF J/G/C).
    const idErr = validateSecondaryPersonIdentificacion(p.identificacion, p.tipoDoc, { soloPersonaNatural: true });
    if (idErr) e.identificacion = idErr;

    if (req(p.nombre)) {
      e.nombre = 'El nombre es obligatorio';
    } else if (len(p.nombre) < 2) {
      e.nombre = 'Debe tener al menos 2 caracteres';
    } else if (len(p.nombre) > PERSON_FIELD_LIMITS.nombre) {
      e.nombre = `No puede superar ${PERSON_FIELD_LIMITS.nombre} caracteres`;
    }

    if (req(p.apellido)) {
      e.apellido = 'El apellido es obligatorio';
    } else if (len(p.apellido) < 2) {
      e.apellido = 'Debe tener al menos 2 caracteres';
    } else if (len(p.apellido) > PERSON_FIELD_LIMITS.apellido) {
      e.apellido = `No puede superar ${PERSON_FIELD_LIMITS.apellido} caracteres`;
    }

    if (req(p.fechaNac)) {
      e.fechaNac = 'La fecha de nacimiento es obligatoria';
    } else if (new Date(p.fechaNac) > new Date()) {
      e.fechaNac = 'La fecha no puede ser mayor a hoy';
    }

    if (req(p.sexo)) e.sexo = 'Selecciona el sexo';
    if (!isTitular && req(p.parentesco)) e.parentesco = 'Selecciona el parentesco';
    const ageErr = ageErrorForParentesco(
      p.fechaNac,
      isTitular ? '1' : p.parentesco,
      selectedPlan?.parentescos ?? planParentescos,
    );
    if (ageErr) e.fechaNac = ageErr;

    const phoneErr = validateRequiredVePhone(p.telefono);
    if (phoneErr) e.telefono = phoneErr;

    if (p.email && !emailRe.test(p.email)) {
      e.email = 'Ingresa un correo válido (ej. usuario@dominio.com)';
    } else if (p.email && len(p.email) > PERSON_FIELD_LIMITS.email) {
      e.email = `El correo no puede superar ${PERSON_FIELD_LIMITS.email} caracteres`;
    }

    return e;
  };

  const checkAseguradoCedula = useCallback(async (idx: number, identificacion: string) => {
    if (idx === 0) return true;
    if (skipPolizaVigente) return true;
    const digits = String(identificacion || '').replace(/\D/g, '');
    if (digits.length < 6) return true;
    if (lastAsegCedula.current[idx] === digits) {
      return lastAsegOk.current[idx] !== false;
    }
    lastAsegCedula.current[idx] = digits;
    setCedulaChecking((s) => ({ ...s, [idx]: true }));
    try {
      const res = await cedulaTienePolizaVigente(digits, polizaCramo);
      lastAsegOk.current[idx] = true;
      if (res.blocked || res.aviso) {
        // La regla de no repetir plan es solo del titular (como el SP): al asegurado adicional se le informa.
        toast.info(
          'Asegurado con póliza vigente',
          `Este asegurado ya tiene una ${polizaVigenteLabel(polizaCramo)}${res.cnpoliza ? ` (${res.cnpoliza})` : ''}. La regla de no repetir plan aplica al titular; puede incluirse.`,
          8000,
        );
        return true;
      }
      toast.success(
        'Se puede asegurar',
        `No hay ${polizaVigenteLabel(polizaCramo)} para esta cédula.`,
        2800,
      );
      return true;
    } catch (err) {
      lastAsegCedula.current[idx] = digits;
      lastAsegOk.current[idx] = true;
      if (err instanceof Error) console.warn('[poliza-vigente]', err.message);
      toast.warning(
        'No se pudo confirmar la póliza vigente',
        `No se pudo confirmar si este asegurado ya tiene una ${polizaVigenteLabel(polizaCramo)}. Puedes continuar; revisa la cédula.`,
        6000,
      );
      return true;
    } finally {
      setCedulaChecking((s) => ({ ...s, [idx]: false }));
    }
  }, [skipPolizaVigente, polizaCramo]);

  useEffect(() => {
    if (skipPolizaVigente) return;
    const timers: number[] = [];
    funeral.asegurados.forEach((p, idx) => {
      if (idx === 0) return;
      const digits = String(p.identificacion || '').replace(/\D/g, '');
      if (digits.length < 6 || lastAsegCedula.current[idx] === digits) return;
      const t = window.setTimeout(() => {
        void checkAseguradoCedula(idx, p.identificacion);
      }, 450);
      timers.push(t);
    });
    return () => timers.forEach((id) => window.clearTimeout(id));
  }, [funeral.asegurados, checkAseguradoCedula, skipPolizaVigente]);

  const validate = async (): Promise<boolean> => {
    const titular = funeral.asegurados[0];
    if (!titular) {
      toast.warning('No se puede guardar', 'Falta el titular.', 5000);
      return false;
    }
    const aErr = [validatePerson(titular, true)];

    setAsegErrors(aErr);
    setBenefErrors([]);

    const firstErr = aErr.find((e) => Object.keys(e).length > 0);
    if (firstErr) {
      const msg = Object.values(firstErr)[0] || 'Revisa los datos del titular.';
      toast.warning('No se puede guardar', msg, 5000);
      return false;
    }

    return true;
  };

  (window as unknown as Record<string, unknown>).__validateStep3 = validate;

  return (
    <div className="animate-fade-in space-y-5">
      {/* Asegurados */}
      {isSeccionActiva('asegurados') && (
      <SectionCard
        Icon={Users}
        title="Personas aseguradas"
        description="El titular ya viene del paso 2. Los adicionales se agregan al elegir el plan."
      >
        <div className="space-y-5">
          {funeral.asegurados.slice(0, 1).map((aseg, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-indigo-600">
                  Titular
                </span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                <span className="font-semibold text-slate-800">
                  {aseg.nombre} {aseg.apellido}
                </span>
                {aseg.identificacion ? ` · ${aseg.tipoDoc || 'V'}-${aseg.identificacion}` : ''}
                <span className="block text-[0.78rem] text-slate-500 mt-1">
                  {sameInsured !== false
                    ? 'Es la misma persona del tomador. No hay que volver a cargar los datos.'
                    : 'Datos cargados en el paso 2. No hay que volver a llenarlos.'}
                </span>
              </p>
            </div>
          ))}
        </div>
      </SectionCard>
      )}

      {/* Beneficiarios: solo en paso 2 (EmissionStep). No duplicar aquí. */}
      {false && isSeccionActiva('beneficiario') && (
      <SectionCard
        Icon={Heart}
        title="Beneficiarios"
        description="Personas que reciben los beneficios de la póliza (opcional según el plan)."
      >
        <div className="space-y-5">
          {funeral.beneficiarios.length === 0 && (
            <p className="text-sm text-slate-500">No has agregado beneficiarios.</p>
          )}
          {funeral.beneficiarios.map((benef, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-4">
              <div className="flex items-center justify-between mb-3">
                <span className="text-[0.7rem] font-black uppercase tracking-wider text-fuchsia-600">
                  Beneficiario {idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeBeneficiario(idx)}
                  className="inline-flex items-center gap-1 text-[0.7rem] font-bold text-rose-500 hover:text-rose-600"
                >
                  <Trash2 size={12} /> Quitar
                </button>
              </div>
              <PersonFields
                person={benef}
                errors={benefErrors[idx] ?? {}}
                isTitular={false}
                parentescoOptions={parentescoOptions}
                sexoOptions={sexoOptions}
                loading={catalogs.loading}
                onChange={(patch) => updateBeneficiario(idx, patch)}
              />
            </div>
          ))}

          <button
            type="button"
            onClick={addBeneficiario}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border-2 border-dashed border-fuchsia-200 text-fuchsia-600 text-sm font-bold hover:border-fuchsia-400 hover:bg-fuchsia-50/50 transition-all"
          >
            <Plus size={15} /> Agregar beneficiario
          </button>
        </div>
      </SectionCard>
      )}

    </div>
  );
}
