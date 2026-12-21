/**
 * Respaldo de beneficiario-final/consulta: cuando nest-api no la responde (403 por permiso, caída), se arma la
 * misma respuesta con la búsqueda de propietario, que ya informa `cbenefenj` y el BF enmascarado.
 * null = no se pudo saber; nunca se contesta «no tiene» sin el dato.
 */
const soloDigitos = (v) => String(v ?? '').replace(/\D/g, '');

/** RIF jurídico como lo guarda Sis2000 en `cid`: J-00084644-8. Igual que nest-api (cidRifJuridico). */
function cidEmpresa(rif) {
  const d = soloDigitos(rif).padStart(9, '0');
  return `J-${d.slice(0, 8)}-${d.slice(8)}`;
}

const NO_EXISTE = {
  activo: true, existe: false, cci_rif: null, cid: null, tipo: null, nombre: null, tiene_bf: null, beneficiario_final: null,
};

/**
 * @param {{ tipo_cedula: string, rif: string }} doc
 * @param {(cid: string) => Promise<Record<string, unknown> | null>} buscar fila de propietario; null = no existe
 */
async function consultaBfPorPropietario({ tipo_cedula, rif } = {}, buscar) {
  const tipo = String(tipo_cedula ?? '').trim().toUpperCase();
  const numero = Number(soloDigitos(rif)); // cci_rif es numérico: «000846448» solo aparece como «846448»
  if (!numero) return null;

  let fila = await buscar(String(numero));
  if (!fila && tipo === 'J') {
    // Por RIF con guion la fila no trae el BF, pero sí el cci_rif con el que se puede preguntar.
    const porCid = await buscar(cidEmpresa(rif));
    if (porCid) {
      const cci = Number(porCid.cci_rif) || 0;
      fila = cci && cci !== numero ? await buscar(String(cci)) : porCid;
    }
  }
  if (!fila) return { ...NO_EXISTE };
  // V/E: el mismo número puede ser el cid de otro cliente; solo vale el cci_rif exacto (regla de la emisión).
  if (tipo !== 'J' && Number(fila.cci_rif) !== numero) return null;

  const ipersona = String(fila.ipersona ?? '').trim().toUpperCase();
  const esJ = ipersona === 'J';
  if (esJ && fila.cbenefenj === undefined) return null;
  const tieneBf = Number(fila.cbenefenj) > 0;
  const nombre = fila.cliente || [fila.xnombre, fila.xapellido].filter(Boolean).join(' ');
  return {
    activo: true,
    existe: true,
    cci_rif: Number(fila.cci_rif) || null,
    cid: fila.cid == null ? null : String(fila.cid).trim(),
    tipo: ipersona || null,
    nombre: String(nombre ?? '').trim(),
    tiene_bf: esJ ? tieneBf : null,
    beneficiario_final: esJ && tieneBf ? fila.beneficiario_final_actual ?? null : null,
  };
}

module.exports = { consultaBfPorPropietario, cidEmpresa };
