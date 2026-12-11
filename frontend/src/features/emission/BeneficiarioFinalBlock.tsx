import { Field, Input, Select } from '../../components/ui/FormField';
import { IdentityInput } from '../../components/ui/IdentityInput';
import { PERSON_FIELD_LIMITS } from '../../lib/field-limits';
import {
  BENEFICIARIO_FINAL_VACIO,
  type BeneficiarioFinal,
  type BeneficiarioFinalErrors,
} from '../../lib/beneficiario-final';

const soloLetras = (v: string, max: number) =>
  v.replace(/[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ\s]/g, '').slice(0, max);

interface Props {
  /** 'bf' (tomador) o 'bft' (titular): prefijo de las claves de error y anclas. */
  prefix: 'bf' | 'bft';
  /** Texto de a quién pertenece: «del tomador» / «del titular». */
  dePersona: string;
  value: BeneficiarioFinal | null;
  onChange: (next: BeneficiarioFinal) => void;
  errors: Record<string, string>;
}

/**
 * Bloque «Beneficiario final» (obligatorio para tomador o titular J, como en SysIP).
 * Lo valida EmissionStep con validateBeneficiarioFinal; aquí solo se captura.
 */
export function BeneficiarioFinalBlock({ prefix, dePersona, value, onChange, errors }: Props) {
  const bf = value ?? BENEFICIARIO_FINAL_VACIO();
  const esJ = bf.tipo_cedula === 'J';
  const patch = (p: Partial<BeneficiarioFinal>) => onChange({ ...bf, ...p });
  const err = (k: keyof BeneficiarioFinalErrors) => errors[`${prefix}_${k}`];

  return (
    <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in">
      <p className="sm:col-span-2 text-xs text-slate-500 leading-relaxed">
        Por ser persona jurídica, indica la persona natural (o la empresa) que es dueña final {dePersona}.
        Es obligatorio para continuar.
      </p>
      <Field
        anchor={`cli-${prefix}_rif`}
        label="Documento del beneficiario final *"
        error={err('rif') ?? err('tipo_cedula')}
      >
        <IdentityInput
          tipoDoc={bf.tipo_cedula || 'V'}
          identificacion={bf.rif}
          maxLength={9}
          sinPasaporte
          onTipoDocChange={(v) =>
            patch(
              v === 'J'
                ? { tipo_cedula: 'J', apellido: '', segundo_nombre: '', segundo_apellido: '', fnac: '', sexo: '' }
                : { tipo_cedula: v as 'V' | 'E' },
            )
          }
          onIdentificacionChange={(v) => patch({ rif: v.replace(/\D/g, '').slice(0, 9) })}
        />
      </Field>
      <Field
        anchor={`cli-${prefix}_nombre`}
        label={esJ ? 'Razón social *' : 'Primer nombre *'}
        error={err('nombre')}
      >
        <Input
          value={bf.nombre}
          onChange={(e) =>
            patch({
              nombre: esJ
                ? e.target.value.replace(/[^\p{L}\p{N} .,&'()-]/gu, '').slice(0, PERSON_FIELD_LIMITS.nombre)
                : soloLetras(e.target.value, PERSON_FIELD_LIMITS.nombre),
            })
          }
          placeholder={esJ ? 'Razón social' : 'Primer nombre'}
          maxLength={PERSON_FIELD_LIMITS.nombre}
        />
      </Field>
      {!esJ && (
        <>
          <Field anchor={`cli-${prefix}_segundo_nombre`} label="Segundo nombre">
            <Input
              value={bf.segundo_nombre ?? ''}
              onChange={(e) => patch({ segundo_nombre: soloLetras(e.target.value, PERSON_FIELD_LIMITS.nombre) })}
              placeholder="Segundo nombre"
              maxLength={PERSON_FIELD_LIMITS.nombre}
            />
          </Field>
          <Field anchor={`cli-${prefix}_apellido`} label="Primer apellido *" error={err('apellido')}>
            <Input
              value={bf.apellido ?? ''}
              onChange={(e) => patch({ apellido: soloLetras(e.target.value, PERSON_FIELD_LIMITS.apellido) })}
              placeholder="Primer apellido"
              maxLength={PERSON_FIELD_LIMITS.apellido}
            />
          </Field>
          <Field anchor={`cli-${prefix}_segundo_apellido`} label="Segundo apellido">
            <Input
              value={bf.segundo_apellido ?? ''}
              onChange={(e) =>
                patch({ segundo_apellido: soloLetras(e.target.value, PERSON_FIELD_LIMITS.apellido) })
              }
              placeholder="Segundo apellido"
              maxLength={PERSON_FIELD_LIMITS.apellido}
            />
          </Field>
          <Field anchor={`cli-${prefix}_fnac`} label="Fecha de nacimiento" error={err('fnac')}>
            <Input
              type="date"
              value={bf.fnac ?? ''}
              onChange={(e) => patch({ fnac: e.target.value })}
              max={new Date().toISOString().split('T')[0]}
            />
          </Field>
          <Field anchor={`cli-${prefix}_sexo`} label="Sexo" error={err('sexo')}>
            <Select
              value={bf.sexo ?? ''}
              onChange={(e) => patch({ sexo: e.target.value as 'M' | 'F' | '' })}
            >
              <option value="">— Seleccionar —</option>
              <option value="F">Femenino</option>
              <option value="M">Masculino</option>
            </Select>
          </Field>
        </>
      )}
    </div>
  );
}
