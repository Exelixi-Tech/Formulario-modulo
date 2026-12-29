import { useEffect, useState } from 'react';
import { Field, Input, Select } from '../../components/ui/FormField';
import { useWizardStore } from '../../store/wizardStore';
import type { CampoEmbarcacion } from '../../types';
import {
  DEFAULT_AREA_NAVEGACION,
  EMBARCACION_MAX_ANTIGUEDAD,
  getAllowedMaterialesCasco,
  isUsoRecreo,
  isValidEmbarcacionAdquisicion,
  todayYmd,
} from '../../lib/embarcacion-ocr';
import { toast } from '../../store/toastStore';

interface Campo {
  key: CampoEmbarcacion;
  label: string;
  required?: boolean;
  type?: 'number' | 'date';
  options?: readonly string[];
  hint?: string;
}

// Cada grupo se imprime en una de las cuatro descripciones del certificado.
const grupos: Campo[][] = [
  [
    { key: 'nombre', label: 'Nombre de embarcación', required: true },
    { key: 'tipo', label: 'Tipo', required: true, options: ['Velero', 'Motor', 'Vela y Motor', 'Lancha', 'Yate', 'Otro'] },
    { key: 'materialCasco', label: 'Material de casco', required: true },
    { key: 'nacionalidad', label: 'Nacionalidad de la embarcación' },
  ],
  [
    { key: 'marca', label: 'Fabricante (marca)' },
    { key: 'modelo', label: 'Modelo' },
    { key: 'ano', label: 'Año', required: true, type: 'number', hint: 'Antigüedad máxima: 20 años' },
    { key: 'adquisicion', label: 'Fecha de adquisición', type: 'date' },
  ],
  [
    { key: 'serial', label: 'Serial' },
    { key: 'matricula', label: 'Matrícula', required: true },
    { key: 'motores', label: 'Motores' },
    { key: 'arqueoBruto', label: 'Arqueo bruto', type: 'number' },
    { key: 'arqueoNeto', label: 'Arqueo neto', type: 'number' },
  ],
  [
    { key: 'puerto', label: 'Puerto base' },
    { key: 'uso', label: 'Uso', required: true, options: ['Recreo y Deportivas', 'Transporte de Carga', 'Transporte de Pasajeros'] },
    { key: 'navegacion', label: 'Área de navegación', hint: 'Límite de navegación cubierto: Aguas Venezolanas' },
  ],
];

export function buildEmbarcacionDescripciones(
  embarcacion?: Partial<Record<CampoEmbarcacion, string>>,
) {
  const lineas = grupos.map(grupo => grupo.flatMap(campo => {
    const valor = embarcacion?.[campo.key]?.trim();
    if (!valor) return [];
    return [campo.label + ': ' + valor];
  }).join(' - '));
  return {
    lineas,
    datosBien: (embarcacion?.nombre?.trim() || '').slice(0, 120),
    tipo: embarcacion?.tipo || '',
    descripcion: lineas[3].slice(0, 240),
    xdescrip1: lineas[0].slice(0, 250),
    xdescrip2: lineas[1].slice(0, 250),
    xdescrip3: lineas[2].slice(0, 250),
    xdescrip4: lineas[3].slice(0, 250),
  };
}

export function validateEmbarcacion(
  embarcacion: Partial<Record<CampoEmbarcacion, string>> = {},
  referenceDate = new Date(),
): Partial<Record<CampoEmbarcacion, string>> {
  const errors: Partial<Record<CampoEmbarcacion, string>> = {};
  for (const campo of grupos.flat()) {
    const value = embarcacion[campo.key]?.trim() || '';
    if (!value) {
      if (campo.required) errors[campo.key] = `El campo ${campo.label} es obligatorio.`;
      continue;
    }
    if (campo.key === 'ano') {
      const maxYear = referenceDate.getFullYear();
      const minYear = maxYear - EMBARCACION_MAX_ANTIGUEDAD;
      const year = Number(value);
      if (!/^\d{4}$/.test(value) || year > maxYear) {
        errors.ano = `El año debe tener 4 dígitos y estar entre ${minYear} y ${maxYear}.`;
      } else if (year < minYear) {
        errors.ano = `La embarcación no puede superar los ${EMBARCACION_MAX_ANTIGUEDAD} años de antigüedad (año mínimo ${minYear}).`;
      }
    }
    if (campo.key === 'materialCasco') {
      const allowed = getAllowedMaterialesCasco(embarcacion.uso);
      if (!allowed.includes(value)) {
        errors.materialCasco = isUsoRecreo(embarcacion.uso)
          ? 'Para uso Recreo y Deportivas el material de casco permitido es Fibra de Vidrio.'
          : 'Selecciona un material de casco válido.';
      }
    }
    if (campo.key === 'adquisicion' && !isValidEmbarcacionAdquisicion(value, referenceDate)) {
      errors.adquisicion = 'La fecha de adquisición debe ser válida y no puede ser mayor a hoy.';
    }
    if (campo.key === 'arqueoBruto' || campo.key === 'arqueoNeto') {
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) || !Number.isFinite(Number(value)) || Number(value) < 0) {
        errors[campo.key] = `${campo.label} debe ser un número mayor o igual a 0.`;
      }
    }
  }
  buildEmbarcacionDescripciones(embarcacion).lineas.forEach((linea, index) => {
    if (linea.length > 250) {
      const grupo = grupos[index];
      errors[grupo[0].key] ||= 'Acorta los datos de ' + grupo.map(campo => campo.label).join(', ') +
        '. Juntos superan los 250 caracteres del certificado.';
    }
  });
  return errors;
}

export function EmbarcacionStep() {
  const embarcacion = useWizardStore(s => s.patrimoniales.embarcacion);
  const guardar = useWizardStore(s => s.setPatrimoniales);
  const [errors, setErrors] = useState<Partial<Record<CampoEmbarcacion, string>>>({});
  const [touched, setTouched] = useState<Partial<Record<CampoEmbarcacion, boolean>>>({});
  const currentYear = new Date().getFullYear();
  const today = todayYmd();

  useEffect(() => {
    const current = useWizardStore.getState().patrimoniales.embarcacion;
    if (current?.navegacion === DEFAULT_AREA_NAVEGACION) return;
    const siguiente: Partial<Record<CampoEmbarcacion, string>> = {
      ...current,
      navegacion: DEFAULT_AREA_NAVEGACION,
    };
    const { datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
      buildEmbarcacionDescripciones(siguiente);
    guardar({ embarcacion: siguiente, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
  }, [embarcacion?.navegacion, guardar]);

  useEffect(() => {
    const validar = () => {
      const normalizada: Partial<Record<CampoEmbarcacion, string>> = {
        ...embarcacion,
        navegacion: DEFAULT_AREA_NAVEGACION,
      };
      const nextErrors = validateEmbarcacion(normalizada);
      const nextTouched: Partial<Record<CampoEmbarcacion, boolean>> = {};
      for (const campo of grupos.flat()) nextTouched[campo.key] = true;
      setTouched(nextTouched);
      setErrors(nextErrors);
      const firstError = Object.values(nextErrors).find(Boolean);
      if (firstError) {
        toast.warning('Campos incompletos', firstError);
        return false;
      }
      const { datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
        buildEmbarcacionDescripciones(normalizada);
      guardar({ embarcacion: normalizada, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
      return true;
    };
    const wizard = window as Window & { __validateStep3?: () => boolean };
    wizard.__validateStep3 = validar;
    return () => { delete wizard.__validateStep3; };
  }, [embarcacion, guardar]);

  function actualizar(key: CampoEmbarcacion, valor: string) {
    if (key === 'navegacion') return;
    const siguiente: Partial<Record<CampoEmbarcacion, string>> = {
      ...embarcacion,
      [key]: valor,
      navegacion: DEFAULT_AREA_NAVEGACION,
    };
    if (key === 'uso' && isUsoRecreo(valor) && siguiente.materialCasco !== 'Fibra de Vidrio') {
      siguiente.materialCasco = 'Fibra de Vidrio';
    }
    const { datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
      buildEmbarcacionDescripciones(siguiente);
    guardar({ embarcacion: siguiente, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
    setErrors(validateEmbarcacion(siguiente));
  }

  return (
    <form noValidate onSubmit={event => event.preventDefault()} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {grupos.flat().map(campo => {
        const isNavegacion = campo.key === 'navegacion';
        const options = campo.key === 'materialCasco'
          ? getAllowedMaterialesCasco(embarcacion?.uso)
          : campo.options;
        const props = {
          'aria-label': campo.label,
          required: campo.required,
          value: isNavegacion ? DEFAULT_AREA_NAVEGACION : (embarcacion?.[campo.key] ?? ''),
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
            actualizar(campo.key, event.target.value),
          onBlur: () => {
            setTouched(previous => ({ ...previous, [campo.key]: true }));
            setErrors(validateEmbarcacion(embarcacion));
          },
        };
        return (
          <Field key={campo.key} label={campo.label + (campo.required ? ' *' : '')}
            hint={campo.hint}
            error={touched[campo.key] ? errors[campo.key] : undefined}>
            {options ? (
              <Select {...props}>
                <option value="">Seleccionar</option>
                {options.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
              </Select>
            ) : (
              <Input {...props} type={campo.type ?? 'text'} maxLength={250}
                readOnly={isNavegacion}
                disabled={isNavegacion}
                className={isNavegacion
                  ? 'bg-slate-100 text-slate-600 cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed disabled:hover:border-slate-200'
                  : undefined}
                pattern={campo.required && !campo.type ? '.*\\S.*' : undefined}
                min={campo.key === 'ano' ? currentYear - EMBARCACION_MAX_ANTIGUEDAD : campo.type === 'number' ? 0 : undefined}
                max={campo.key === 'ano' ? currentYear : campo.key === 'adquisicion' ? today : undefined}
                step={campo.key === 'ano' ? 1 : campo.type === 'number' ? 'any' : undefined} />
            )}
          </Field>
        );
      })}
    </form>
  );
}
