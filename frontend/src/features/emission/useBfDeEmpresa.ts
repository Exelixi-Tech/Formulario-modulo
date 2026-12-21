import { useCallback, useEffect, useState } from 'react';
import { consultarBeneficiarioFinalResultado } from '../../lib/api';
import {
  BF_ESPERA_FALLO_MS,
  BF_MAX_INTENTOS,
  bfEsperaConsulta,
  bfMetaVigente,
  buscarBfDeEmpresa,
  registrarBfMeta,
} from '../../lib/beneficiario-final';
import { useWizardStore } from '../../store/wizardStore';

export interface BfDeEmpresa {
  /** true mientras consulta (incluye los reintentos automáticos). */
  consultando: boolean;
  /** true si tras los reintentos no se pudo saber si la empresa tiene BF (nunca se asume «nuevo»). */
  error: boolean;
  /** Vuelve a consultar con el mismo documento (botón «Reintentar»). */
  reintentar: () => void;
}

/**
 * Averigua si la empresa (RIF J) ya tiene beneficiario final apenas hay documento, venga del OCR, precargado
 * o escrito, y lo guarda en `bfMeta`. No rellena ningún otro dato. Si la consulta falla tras BF_MAX_INTENTOS,
 * expone `error` para que la pantalla avise y ofrezca reintentar.
 */
export function useBfDeEmpresa(prefix: 'tom_' | 'aseg_', activo: boolean, identificacion?: string): BfDeEmpresa {
  const doc = String(identificacion ?? '').replace(/\D/g, '');
  const setBfMeta = useWizardStore((s) => s.setBfMeta);
  const yaConsultado = useWizardStore((s) => bfMetaVigente(s.bfMeta, prefix, doc) !== null);
  const [consultando, setConsultando] = useState(false);
  const [error, setError] = useState(false);
  const [reintento, setReintento] = useState(0);

  useEffect(() => {
    if (!activo || yaConsultado || !Number(doc)) {
      setError(false);
      return undefined;
    }
    let vigente = true; // si cambia el documento, la respuesta vieja se descarta
    let intentos = 0;
    let espera: ReturnType<typeof setTimeout>;
    setError(false);
    const consultar = async () => {
      setConsultando(true);
      const actual = await buscarBfDeEmpresa(doc, consultarBeneficiarioFinalResultado);
      if (!vigente) return;
      setConsultando(false);
      if (actual !== undefined) {
        setError(false);
        setBfMeta((m) => registrarBfMeta(m, prefix, doc, actual));
        return;
      }
      intentos += 1;
      if (intentos < BF_MAX_INTENTOS) espera = setTimeout(() => void consultar(), BF_ESPERA_FALLO_MS);
      else setError(true);
    };
    // «Reintentar» consulta de inmediato; la primera vez espera a que termine de escribirse el RIF.
    espera = setTimeout(() => void consultar(), reintento > 0 ? 0 : bfEsperaConsulta(doc));
    return () => {
      vigente = false;
      clearTimeout(espera);
      setConsultando(false);
    };
  }, [activo, yaConsultado, doc, prefix, setBfMeta, reintento]);

  const reintentar = useCallback(() => {
    setError(false);
    setReintento((n) => n + 1);
  }, []);

  return { consultando, error, reintentar };
}
