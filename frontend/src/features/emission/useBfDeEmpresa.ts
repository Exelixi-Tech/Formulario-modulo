import { useEffect, useState } from 'react';
import { consultarBeneficiarioFinal } from '../../lib/api';
import {
  BF_ESPERA_FALLO_MS,
  BF_MAX_INTENTOS,
  bfEsperaConsulta,
  bfMetaVigente,
  buscarBfDeEmpresa,
  registrarBfMeta,
} from '../../lib/beneficiario-final';
import { useWizardStore } from '../../store/wizardStore';

/**
 * Averigua si la empresa (RIF J) ya tiene beneficiario final apenas hay documento, venga del OCR, precargado
 * o escrito, y lo guarda en `bfMeta`. No rellena ningún otro dato. Devuelve true mientras consulta.
 */
export function useBfDeEmpresa(prefix: 'tom_' | 'aseg_', activo: boolean, identificacion?: string): boolean {
  const doc = String(identificacion ?? '').replace(/\D/g, '');
  const setBfMeta = useWizardStore((s) => s.setBfMeta);
  const yaConsultado = useWizardStore((s) => bfMetaVigente(s.bfMeta, prefix, doc) !== null);
  const [consultando, setConsultando] = useState(false);

  useEffect(() => {
    if (!activo || yaConsultado || !Number(doc)) return undefined;
    let vigente = true; // si cambia el documento, la respuesta vieja se descarta
    let intentos = 0;
    let espera: ReturnType<typeof setTimeout>;
    const consultar = async () => {
      setConsultando(true);
      const actual = await buscarBfDeEmpresa(doc, consultarBeneficiarioFinal);
      if (!vigente) return;
      setConsultando(false);
      if (actual !== undefined) {
        setBfMeta((m) => registrarBfMeta(m, prefix, doc, actual));
        return;
      }
      intentos += 1;
      if (intentos < BF_MAX_INTENTOS) espera = setTimeout(() => void consultar(), BF_ESPERA_FALLO_MS);
    };
    espera = setTimeout(() => void consultar(), bfEsperaConsulta(doc));
    return () => {
      vigente = false;
      clearTimeout(espera);
      setConsultando(false);
    };
  }, [activo, yaConsultado, doc, prefix, setBfMeta]);

  return consultando;
}
