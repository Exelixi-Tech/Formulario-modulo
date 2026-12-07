import { useWizardStore } from '../store/wizardStore';
import type { FuneralPerson, PersonData, TomadorData } from '../types';
import { pickProfesionOcupacion } from './profesion-ocupacion';
import { esTipoDocPersonaNatural } from './persona-natural';

type PersonSource = TomadorData | PersonData | FuneralPerson;

function metricStr(v: unknown): string | undefined {
  if (v == null) return undefined;
  const s = String(v).trim();
  return s || undefined;
}

/**
 * Copia al titular (primer asegurado) los datos ya capturados en el paso 2:
 * tomador si es la misma persona, o el asegurado si el pagador es otro.
 * Estatura/peso se toman del formulario del titular (asegurado) aunque el
 * pagador sea el mismo.
 */
export function syncTitularFromTomador(): void {
  const { sameInsured, tomador, asegurado, funeral, setFuneral } = useWizardStore.getState();
  const src: PersonSource = sameInsured !== false ? tomador : asegurado;
  const titular = funeral.asegurados[0];
  if (!titular || !src) return;
  // Tomador jurídico (J/G/C): no puede ser el titular; se copian los datos de contacto pero no la identidad.
  const srcJuridico = !esTipoDocPersonaNatural(src.tipoDoc);

  const peso = metricStr(asegurado.peso) || metricStr(src.peso) || metricStr(titular.peso);
  const estatura =
    metricStr(asegurado.estatura) || metricStr(src.estatura) || metricStr(titular.estatura);

  setFuneral({
    asegurados: [
      {
        ...titular,
        tipoDoc: srcJuridico ? 'V' : src.tipoDoc || 'V',
        identificacion: srcJuridico ? '' : src.identificacion,
        nombre: srcJuridico ? '' : src.nombre,
        apellido: srcJuridico ? '' : src.apellido,
        fechaNac: srcJuridico ? '' : src.fechaNac ?? '',
        sexo: srcJuridico ? '' : src.sexo ?? '',
        parentesco: '1',
        telefono: src.telefono,
        email: src.email,
        estadoCivil: src.estadoCivil,
        estado: src.estado,
        cestado: src.cestado,
        ciudad: src.ciudad,
        cciudad: src.cciudad,
        direccion: src.direccion,
        peso,
        estatura,
        ...pickProfesionOcupacion(src),
      },
      ...funeral.asegurados.slice(1),
    ],
  });
}
