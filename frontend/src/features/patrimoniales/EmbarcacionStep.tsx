import { useEffect, useRef, useState } from 'react';
import { Field, Input, Select } from '../../components/ui/FormField';
import { useWizardStore } from '../../store/wizardStore';
import type { CampoEmbarcacion } from '../../types';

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
    const texto = valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    return [campo.label + ': ' + texto];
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

export function EmbarcacionStep() {
  const embarcacion = useWizardStore(s => s.patrimoniales.embarcacion);
  const guardar = useWizardStore(s => s.setPatrimoniales);
  const form = useRef<HTMLFormElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const validar = () => {
      if (!form.current?.reportValidity()) return false;
      const { lineas, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
        buildEmbarcacionDescripciones(embarcacion);
      const indice = lineas.findIndex(linea => linea.length > 250);
      if (indice >= 0) {
        setError('Acorta los datos de ' + grupos[indice].map(campo => campo.label).join(', ') +
          '. Juntos superan los 250 caracteres del certificado.');
        return false;
      }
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
    setError('');
  }

  return (
    <form ref={form} onSubmit={event => event.preventDefault()} className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      {grupos.flat().map(campo => {
        const props = {
          'aria-label': campo.label, required: campo.required, value: embarcacion?.[campo.key] ?? '',
          onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
            actualizar(campo.key, event.target.value),
        };
        return (
          <Field key={campo.key} label={campo.label + (campo.required ? ' *' : '')}>
            {campo.options ? (
              <Select {...props}>
                <option value="">Seleccionar</option>
                {campo.options.map(opcion => <option key={opcion}>{opcion}</option>)}
              </Select>
            ) : (
              <Input {...props} type={campo.type ?? 'text'} maxLength={250}
                pattern={campo.required && !campo.type ? '.*\\S.*' : undefined}
                min={campo.key === 'ano' ? 1900 : campo.type === 'number' ? 0 : undefined}
                max={campo.key === 'ano' ? 2100 : undefined}
                step={campo.key === 'ano' ? 1 : campo.type === 'number' ? 'any' : undefined} />
            )}
          </Field>
        );
      })}
      {error && <p role="alert" className="text-rose-600 sm:col-span-2">{error}</p>}
    </form>
  );
}
