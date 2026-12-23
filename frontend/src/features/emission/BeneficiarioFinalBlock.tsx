import { useEffect } from 'react';
import { Field, Input, Select } from '../../components/ui/FormField';
import { IdentityInput } from '../../components/ui/IdentityInput';
import { PERSON_FIELD_LIMITS } from '../../lib/field-limits';
import {
  BENEFICIARIO_FINAL_VACIO,
  BF_MAX_NIVELES,
  bfNecesitaAnidado,
  bfTerminaCadena,
  bfExisteAplica,
  bfTipoMensaje,
  claveBf,
  type BeneficiarioFinal,
  type BeneficiarioFinalErrors,
  type BfConsultas,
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
  /** Nivel de la cadena (1 = BF del tomador/titular; hasta ${BF_MAX_NIVELES}). */
  nivel?: number;
  /** Resultados de consulta a Sis2000 por documento (clave = claveBf). */
  consultas?: BfConsultas;
  /** Pide la consulta de un documento completo (V/E/J); la pantalla la guarda en `consultas`. */
  onConsultar?: (tipo: string, rif: string) => void;
  /** Razón social/nombre del dueño del bloque (para el título de los niveles anidados). */
  titulo?: string;
}

const docCompleto = (tipo: string, rif: string) =>
  tipo === 'J' ? rif.length === 9 : rif.length >= 6 && rif.length <= 9;

/**
 * Bloque «Beneficiario final» (obligatorio para tomador o titular J, como en SysIP).
 * Lo valida EmissionStep con validateBeneficiarioFinal; aquí solo se captura.
 */
export function BeneficiarioFinalBlock({
  prefix, dePersona, value, onChange, errors, nivel = 1, consultas = {}, onConsultar, titulo,
}: Props) {
  const bf = value ?? BENEFICIARIO_FINAL_VACIO();
  // Último nivel de la cadena (J-J-V / J-J-E): solo persona natural, no se ofrece J.
  const soloNatural = nivel >= BF_MAX_NIVELES;
  const esJ = bf.tipo_cedula === 'J' && !soloNatural;
  const patch = (p: Partial<BeneficiarioFinal>) => onChange({ ...bf, ...p });
  // Nivel 1 conserva las claves de siempre (bf_rif); los anidados usan bf2_rif, bf3_rif...
  const ek = nivel === 1 ? prefix : `${prefix}${nivel}`;
  const err = (k: keyof BeneficiarioFinalErrors) => errors[`${ek}_${k}`];

  const doc = String(bf.rif ?? '');
  const tipo = soloNatural && bf.tipo_cedula === 'J' ? 'V' : bf.tipo_cedula || 'V';
  const consulta = consultas[claveBf(tipo, doc)];
  // Si el documento existe con otro tipo de persona (ej. V-123 que es J) no se acepta ni se oculta nada.
  const tipoMsg = bfTipoMensaje(tipo, consulta);
  const existe = bfExisteAplica(tipo, consulta);
  const pideAnidado = bfNecesitaAnidado(bf, consulta) && docCompleto('J', doc) && esJ;

  const consultar = () => {
    if (onConsultar && docCompleto(tipo, doc)) onConsultar(tipo, doc);
  };
  useEffect(() => {
    if (onConsultar && docCompleto(tipo, doc)) onConsultar(tipo, doc);
  }, [tipo, doc, onConsultar]);

  const razon = consulta?.nombre || bf.nombre || `J-${doc}`;

  return (
    <>
    <div className={`${nivel === 1 ? 'mt-4' : 'mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4'} grid grid-cols-1 sm:grid-cols-2 gap-4 animate-fade-in`}>
      {nivel === 1 ? (
        <p className="sm:col-span-2 text-xs text-slate-500 leading-relaxed">
          Por ser persona jurídica, indica la persona natural (o la empresa) que es dueña final {dePersona}.
          Si es una empresa, su beneficiario final debe ser una persona natural (V o E).
          Es obligatorio para continuar.
        </p>
      ) : (
        <p className="sm:col-span-2 text-sm font-medium text-slate-700">
          Beneficiario final de {titulo || 'la empresa'}
          <span className="ml-2 text-xs font-normal text-slate-400">Nivel {nivel} de {BF_MAX_NIVELES}</span>
        </p>
      )}
      <Field
        anchor={`cli-${ek}_rif`}
        label="Documento del beneficiario final *"
        error={err('rif') ?? (tipoMsg || undefined) ?? err('tipo_cedula')}
      >
        <div onBlur={consultar}>
        <IdentityInput
          tipoDoc={bf.tipo_cedula || 'V'}
          identificacion={bf.rif}
          maxLength={9}
          sinPasaporte
          allowJuridico={!soloNatural}
          onTipoDocChange={(v) =>
            patch(
              v === 'J'
                ? { tipo_cedula: 'J', apellido: '', segundo_nombre: '', segundo_apellido: '', fnac: '', sexo: '' }
                : { tipo_cedula: v as 'V' | 'E', beneficiario_final: undefined },
            )
          }
          onIdentificacionChange={(v) => patch({ rif: v.replace(/\D/g, '').slice(0, 9) })}
        />
        </div>
      </Field>
      {existe && (
        <p className="sm:col-span-2 text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3.5 py-2.5">
          {esJ && bfTerminaCadena(consulta)
            ? `J-${doc} ya tiene beneficiario final: ${consulta?.bf_nombre || consulta?.nombre}`
            : esJ
              ? `${consulta?.nombre} ya está registrada, pero no tiene beneficiario final. Indica el suyo.`
              : `Ya registrado: ${consulta?.nombre}`}
        </p>
      )}
      {err('cadena') && <p className="sm:col-span-2 text-xs text-red-600">{err('cadena')}</p>}
      {!existe && (<>
      <Field
        anchor={`cli-${ek}_nombre`}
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
          <Field anchor={`cli-${ek}_segundo_nombre`} label="Segundo nombre">
            <Input
              value={bf.segundo_nombre ?? ''}
              onChange={(e) => patch({ segundo_nombre: soloLetras(e.target.value, PERSON_FIELD_LIMITS.nombre) })}
              placeholder="Segundo nombre"
              maxLength={PERSON_FIELD_LIMITS.nombre}
            />
          </Field>
          <Field anchor={`cli-${ek}_apellido`} label="Primer apellido *" error={err('apellido')}>
            <Input
              value={bf.apellido ?? ''}
              onChange={(e) => patch({ apellido: soloLetras(e.target.value, PERSON_FIELD_LIMITS.apellido) })}
              placeholder="Primer apellido"
              maxLength={PERSON_FIELD_LIMITS.apellido}
            />
          </Field>
          <Field anchor={`cli-${ek}_segundo_apellido`} label="Segundo apellido">
            <Input
              value={bf.segundo_apellido ?? ''}
              onChange={(e) =>
                patch({ segundo_apellido: soloLetras(e.target.value, PERSON_FIELD_LIMITS.apellido) })
              }
              placeholder="Segundo apellido"
              maxLength={PERSON_FIELD_LIMITS.apellido}
            />
          </Field>
          <Field anchor={`cli-${ek}_fnac`} label="Fecha de nacimiento" error={err('fnac')}>
            <Input
              type="date"
              value={bf.fnac ?? ''}
              onChange={(e) => patch({ fnac: e.target.value })}
              max={new Date().toISOString().split('T')[0]}
            />
          </Field>
          <Field anchor={`cli-${ek}_sexo`} label="Sexo" error={err('sexo')}>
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
      </>)}
    </div>
    {pideAnidado && nivel < BF_MAX_NIVELES && (
      <BeneficiarioFinalBlock
        prefix={prefix}
        dePersona={dePersona}
        nivel={nivel + 1}
        titulo={razon}
        value={bf.beneficiario_final ?? null}
        onChange={(v) => patch({ beneficiario_final: v })}
        errors={errors}
        consultas={consultas}
        onConsultar={onConsultar}
      />
    )}
    </>
  );
}
