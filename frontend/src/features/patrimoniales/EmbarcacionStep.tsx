import { useEffect, useState } from 'react';
import { Field, Input, Select } from '../../components/ui/FormField';
import { useWizardStore } from '../../store/wizardStore';
import type { CampoEmbarcacion } from '../../types';
import { isValidEmbarcacionAdquisicion, todayYmd } from '../../lib/embarcacion-ocr';
import { toast } from '../../store/toastStore';

interface Campo {
  key: CampoEmbarcacion;
  label: string;
  required?: boolean;
  type?: 'number' | 'date';
  options?: string[];
}

// Cada grupo se imprime en una de las cuatro descripciones del certificado.
const grupos: Campo[][] = [
  [
    { key: 'nombre', label: 'Nombre de embarcación', required: true },
    { key: 'tipo', label: 'Tipo', required: true, options: ['Velero', 'Motor', 'Vela y Motor', 'Lancha', 'Yate', 'Otro'] },
    { key: 'nacionalidad', label: 'Nacionalidad de la embarcación' },
  ],
  [
    { key: 'marca', label: 'Fabricante (marca)' },
    { key: 'modelo', label: 'Modelo' },
    { key: 'ano', label: 'Año', required: true, type: 'number' },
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
    { key: 'navegacion', label: 'Área de navegación' },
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
    datosBien: embarcacion?.nombre?.trim() || '',
    tipo: embarcacion?.tipo || '',
    descripcion: lineas[3],
    xdescrip1: lineas[0],
    xdescrip2: lineas[1],
    xdescrip3: lineas[2],
    xdescrip4: lineas[3],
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
    if (campo.key === 'ano' && (!/^\d{4}$/.test(value) || Number(value) < 1900 || Number(value) > referenceDate.getFullYear())) {
      errors.ano = `El año debe tener 4 dígitos y estar entre 1900 y ${referenceDate.getFullYear()}.`;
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
    const validar = () => {
      const nextErrors = validateEmbarcacion(embarcacion);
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
        buildEmbarcacionDescripciones(embarcacion);
      guardar({ datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
      return true;
    };
    const wizard = window as Window & { __validateStep3?: () => boolean };
    wizard.__validateStep3 = validar;
    return () => { delete wizard.__validateStep3; };
  }, [embarcacion, guardar]);

  function actualizar(key: CampoEmbarcacion, valor: string) {
    const siguiente = { ...embarcacion, [key]: valor };
    const { datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
      buildEmbarcacionDescripciones(siguiente);
    guardar({ embarcacion: siguiente, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
    setErrors(validateEmbarcacion(siguiente));
  }

  return (
    <form noValidate onSubmit={event => event.preventDefault()} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {grupos.flat().map(campo => {
        const props = {
          'aria-label': campo.label, required: campo.required, value: embarcacion?.[campo.key] ?? '',
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
            actualizar(campo.key, event.target.value),
          onBlur: () => {
            setTouched(previous => ({ ...previous, [campo.key]: true }));
            setErrors(validateEmbarcacion(embarcacion));
          },
        };
        return (
          <Field key={campo.key} label={campo.label + (campo.required ? ' *' : '')}
            error={touched[campo.key] ? errors[campo.key] : undefined}>
            {campo.options ? (
              <Select {...props}>
                <option value="">Seleccionar</option>
                {campo.options.map(opcion => <option key={opcion}>{opcion}</option>)}
              </Select>
            ) : (
              <Input {...props} type={campo.type ?? 'text'} maxLength={250}
                pattern={campo.required && !campo.type ? '.*\\S.*' : undefined}
                min={campo.key === 'ano' ? 1900 : campo.type === 'number' ? 0 : undefined}
                max={campo.key === 'ano' ? currentYear : campo.key === 'adquisicion' ? today : undefined}
                step={campo.key === 'ano' ? 1 : campo.type === 'number' ? 'any' : undefined} />
            )}
          </Field>
        );
      })}
    </form>
  );
}
