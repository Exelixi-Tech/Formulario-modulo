/**
 * Cliente HTTP hacia nest-api — catálogos INMA y valrep (sin La Mundial externa).
 */
const axios = require('axios');
const { buildAuthHeaders } = require('./nestTokenService');
const { getNestMonitorAppIdHeader } = require('./monitorReporter');

/** @returns {string} Base URL de nest-api (:3002 en srv001). */
function getBaseUrl() {
  return (
    process.env.NEST_API_URL ||
    process.env.SYSIP_API_URL ||
    'http://127.0.0.1:3002'
  ).replace(/\/$/, '');
}

function getTimeout() {
  return parseInt(process.env.LAMUNDIAL_TIMEOUT_MS, 10) || 15_000;
}

async function axiosOpts(extra = {}) {
  return {
    headers: {
      ...(await buildAuthHeaders()),
      ...getNestMonitorAppIdHeader(),
    },
    timeout: getTimeout(),
    ...extra,
  };
}

function mapValidatePlateError(message) {
  const lower = String(message || '').toLowerCase();
  if (
    lower.includes('exist') ||
    lower.includes('vigente') ||
    lower.includes('póliza rel') ||
    lower.includes('poliza rel') ||
    lower.includes('serial carrocer') ||
    lower.includes('placa')
  ) {
    return 'PLATE_ALREADY_INSURED';
  }
  return 'VALIDATE_EMISSION_ERROR';
}

function extractValidateAutoResponse(body, httpStatus = 200) {
  const result = body?.result ?? {};
  const failed = httpStatus >= 400 || body?.status === false || result?.status === false;
  const rawMessage = result?.message ?? body?.message;
  const message = Array.isArray(rawMessage)
    ? rawMessage.join('; ')
    : typeof rawMessage === 'string'
      ? rawMessage
      : undefined;
  const rawError = result?.error ?? body?.error;
  const error = Array.isArray(rawError)
    ? rawError.join('; ')
    : typeof rawError === 'string' && rawError !== 'Bad Request'
      ? rawError
      : message;
  return {
    failed,
    message,
    error,
    code: result?.code ?? body?.code,
  };
}

function mapValidateFormatError(message) {
  const lower = String(message || '').toLowerCase();
  if (lower.includes('placa')) return 'INVALID_PLACA_FORMAT';
  if (lower.includes('serial')) return 'INVALID_SERIAL_FORMAT';
  return null;
}

function toClientValidateCode(code, fallbackMessage) {
  const resolved =
    code ||
    mapValidateFormatError(fallbackMessage) ||
    mapValidatePlateError(fallbackMessage);
  if (
    resolved === 'PLATE_ALREADY_INSURED' ||
    resolved === 'SERIAL_ALREADY_INSURED' ||
    resolved === 'VEHICLE_ALREADY_INSURED'
  ) {
    return 'PLATE_ALREADY_INSURED';
  }
  if (resolved === 'INVALID_PLACA_FORMAT' || resolved === 'INVALID_SERIAL_FORMAT') {
    return resolved;
  }
  return resolved;
}

/** Valida placa/serial contra nest-api (speeValidateAutomovilGeneral). */
async function validateEmissionAutoViaNestApi(params) {
  const url = `${getBaseUrl()}/api/v1/external/validateEmissionAuto`;
  const plan = params.plan || process.env.LAMUNDIAL_PLAN_DEFAULT || 'RCVBAS';
  const payload = {
    plan,
    placa: String(params.placa || '').trim(),
    serial_carroceria: String(params.serial_carroceria || '').trim(),
  };

  const response = await axios.post(url, payload, await axiosOpts({ validateStatus: () => true }));

  const body = response.data ?? {};
  const parsed = extractValidateAutoResponse(body, response.status);

  if (!parsed.failed) {
    return {
      success: true,
      message: parsed.message || 'El vehículo puede asegurarse. No hay póliza vigente con esta placa ni serial.',
    };
  }

  const errorMessage = Array.isArray(parsed.error)
    ? parsed.error[0]
    : String(parsed.error || parsed.message || `HTTP ${response.status}`);
  const err = new Error(errorMessage);
  err.code = toClientValidateCode(
    parsed.code || mapValidateFormatError(errorMessage),
    errorMessage,
  );
  throw err;
}

/** @returns {Promise<{ min: number, max: number }>} */
async function getInmaAnios(binacional = false) {
  const qs = binacional ? '?binacional=1' : '';
  const { data } = await axios.get(`${getBaseUrl()}/api/v1/inma/anios${qs}`, await axiosOpts());
  return data?.data ?? { min: 2000, max: new Date().getFullYear() + 1 };
}

/** @returns {Promise<Array<{ cmarca: string, xmarca: string }>>} */
async function getInmaMarcas(fano, binacional = false) {
  const { data } = await axios.post(
    `${getBaseUrl()}/api/v1/inma/marcas`,
    { fano, binacional: Boolean(binacional) || undefined },
    await axiosOpts(),
  );
  return data?.data?.marcas ?? [];
}

/** @returns {Promise<Array<{ cmodelo: string, cmarca: string, xmodelo: string }>>} */
async function getInmaModelos(fano, cmarca, binacional = false) {
  const { data } = await axios.post(
    `${getBaseUrl()}/api/v1/inma/modelo`,
    { fano, cmarca: String(cmarca).trim(), binacional: Boolean(binacional) || undefined },
    await axiosOpts(),
  );
  return data?.data?.info ?? [];
}

/** @returns {Promise<Array<{ cversion: string, xversion?: string }>>} */
async function getInmaVersiones(fano, cmarca, cmodelo, binacional = false) {
  const { data } = await axios.post(
    `${getBaseUrl()}/api/v1/inma/version`,
    {
      fano,
      cmarca: String(cmarca).trim(),
      cmodelo: String(cmodelo).trim(),
      binacional: Boolean(binacional) || undefined,
    },
    await axiosOpts(),
  );
  return data?.data?.info ?? [];
}

/** @returns {Promise<Array<{ ccategoria_uso: number, xcategoria_uso: string }>>} */
async function getCategoriasUso(fano, cmarca, cmodelo, cversion, binacional = false) {
  const { data } = await axios.post(
    `${getBaseUrl()}/api/v1/inma/categorias-uso`,
    {
      fano,
      cmarca: String(cmarca).trim(),
      cmodelo: String(cmodelo).trim(),
      cversion: String(cversion).trim(),
      binacional: Boolean(binacional) || undefined,
    },
    await axiosOpts(),
  );
  return data?.data?.categorias_uso ?? [];
}

/** Actividades asociadas / recargo RCV (masustac ramo 18). */
async function getRecargosRcv(cramo = 18) {
  const { data } = await axios.get(
    `${getBaseUrl()}/api/v1/valrep/recargosRCV`,
    await axiosOpts({ validateStatus: () => true }),
  );
  if (data?.status === false) {
    throw new Error(data?.message || 'No se pudo cargar recargos RCV');
  }
  return data?.recargos ?? data?.data?.recargos ?? [];
}

/** @returns {Promise<Array<{ cestado: number, xdescripcion_l: string }>>} */
async function getValrepStates(cpais) {
  const pais = cpais != null && cpais !== '' ? parseInt(String(cpais), 10) : null;
  const qs = pais && pais !== 58 ? `?cpais=${pais}` : '';
  const { data } = await axios.get(`${getBaseUrl()}/api/v1/valrep/states${qs}`, await axiosOpts());
  return data?.data?.states ?? [];
}

/** @returns {Promise<Array<{ cciudad: number, xdescripcion_l: string }>>} */
async function getValrepCities(cestado, cpais) {
  const base = `${getBaseUrl()}/api/v1/valrep/cities`;
  const params = new URLSearchParams();
  if (cestado != null && cestado !== '') params.set('cestado', String(parseInt(String(cestado), 10)));
  const pais = cpais != null && cpais !== '' ? parseInt(String(cpais), 10) : null;
  if (pais && pais !== 58) params.set('cpais', String(pais));
  const url = params.toString() ? `${base}?${params.toString()}` : base;
  const { data } = await axios.get(url, await axiosOpts());
  return data?.data?.cities ?? [];
}

/** @returns {Promise<Array<{ code: string, label: string }>>} */
async function getValrepList(domain) {
  const response = await axios.post(
    `${getBaseUrl()}/api/v1/valrep/getLists`,
    { cdominio: domain, xtipo_orden: 'ASC' },
    await axiosOpts({ validateStatus: () => true }),
  );
  if (response.status >= 400 || response.data?.status === false) {
    throw new Error(response.data?.message || `HTTP ${response.status} getLists/${domain}`);
  }
  const raw = response.data?.data?.listas ?? [];
  return raw
    .map((i) => ({ code: String(i.cvalor ?? ''), label: String(i.xdescripcion ?? '') }))
    .filter((it) => it.code !== '' && it.label !== '');
}

function mapValrepGetList(raw) {
  return (raw ?? [])
    .map((i) => ({ code: String(i.cvalor ?? ''), label: String(i.xdescripcion ?? '') }))
    .filter((it) => it.code !== '' && it.label !== '');
}

/** Ocupaciones — sp_get_ocupaciones_nexus (maocupac) @returns {Promise<Array<{ code: string, label: string }>>} */
async function getValrepOcupaciones() {
  const { data } = await axios.get(`${getBaseUrl()}/api/v1/valrep/ocupaciones`, await axiosOpts());
  return mapValrepGetList(data?.data?.listas);
}

/** Profesiones — sp_get_profesiones_nexus (maprofes) @returns {Promise<Array<{ code: string, label: string }>>} */
async function getValrepProfesiones() {
  const { data } = await axios.get(`${getBaseUrl()}/api/v1/valrep/profesiones`, await axiosOpts());
  return mapValrepGetList(data?.data?.listas);
}

/** Actividades económicas — sp_get_actividades_nexus @returns {Promise<Array<{ code: string, label: string }>>} */
async function getValrepActividades() {
  const { data } = await axios.get(`${getBaseUrl()}/api/v1/valrep/actividades`, await axiosOpts());
  return mapValrepGetList(data?.data?.listas);
}

/** @returns {Promise<Record<string, unknown>|null>} */
async function searchProprietaryViaNestApi({ cid, xrif_cliente } = {}) {
  const url = `${getBaseUrl()}/api/v1/emissions/automobile_new/propietary`;
  const payload = {
    cid: cid != null && String(cid).trim() !== '' ? String(cid).trim() : undefined,
    xrif_cliente:
      xrif_cliente != null && String(xrif_cliente).trim() !== ''
        ? String(xrif_cliente).trim()
        : undefined,
  };

  const response = await axios.post(url, payload, await axiosOpts({ validateStatus: () => true }));
  const body = response.data ?? {};

  if (response.status === 404 || body?.status === false) {
    return null;
  }
  if (response.status >= 400) {
    const err = new Error(body?.message || `HTTP ${response.status} proprietary lookup`);
    err.status = response.status;
    err.code = body?.code || 'PROPRIETARY_LOOKUP_ERROR';
    throw err;
  }

  return body?.data ?? body?.info ?? null;
}

/**
 * Consulta de cliente para la cadena de beneficiario final (nest-api, scope client:read).
 * Devuelve el bloque data (activo/existe/tipo/nombre/tiene_bf/...) o null si no hay respuesta útil.
 */
async function consultaBeneficiarioFinalViaNestApi({ tipo_cedula, rif } = {}) {
  const url = `${getBaseUrl()}/api/v1/beneficiario-final/consulta`;
  const payload = {
    tipo_cedula: String(tipo_cedula || '').toUpperCase(),
    rif: String(rif || '').replace(/\D/g, ''),
  };
  const response = await axios.post(url, payload, await axiosOpts({ validateStatus: () => true }));
  const body = response.data ?? {};
  if (response.status >= 400 || body?.status === false) {
    // Sin este aviso un 403 (key sin permiso) pasa por «sin datos». Nunca se registra el documento.
    console.warn(`[bf-consulta] nest-api HTTP ${response.status}: ${body?.message ?? 'sin mensaje'}`);
    return null;
  }
  return body?.data ?? null;
}

/**
 * Valida placa vía nest-api `POST /api/v1/emissions/automobile/vehicle`
 * (`dbo.fn_validar_placa`).
 *
 * Nota SysIP: `status: true` significa placa ACTIVA (bloqueante);
 * `status: false` significa placa disponible.
 *
 * @returns {{ is_active: boolean, message?: string, status: boolean }}
 */
async function validatePlacaViaNestApi({ xplaca, placa, fdesde, type } = {}) {
  const url = `${getBaseUrl()}/api/v1/emissions/automobile/vehicle`;
  const payload = {
    xplaca: String(xplaca || placa || '').trim(),
    fdesde: String(fdesde || new Date().toISOString().slice(0, 10)),
    type: type != null ? String(type) : undefined,
  };

  const response = await axios.post(url, payload, await axiosOpts({ validateStatus: () => true }));
  const body = response.data ?? {};

  if (response.status >= 400) {
    const err = new Error(body?.message || `HTTP ${response.status} validate placa`);
    err.status = response.status;
    err.code = body?.code || 'VALIDATE_PLACA_ERROR';
    throw err;
  }

  const isActive = Boolean(body?.is_active ?? body?.status === true);
  return {
    status: Boolean(body?.status),
    is_active: isActive,
    message: body?.message,
  };
}

/**
 * Valida serial de carrocería vía nest-api `POST /api/v1/emissions/automobile/serial`
 * (`dbo.fn_validar_serialCar`).
 *
 * Nota SysIP: `status: true` significa serial ACTIVO (bloqueante);
 * `status: false` significa serial disponible.
 *
 * @returns {{ is_active: boolean, message?: string, status: boolean }}
 */
async function validateSerialViaNestApi({ xsercar, xserialcarroceria, fdesde, type } = {}) {
  const url = `${getBaseUrl()}/api/v1/emissions/automobile/serial`;
  const payload = {
    xsercar: String(xsercar || xserialcarroceria || '').trim(),
    fdesde: String(fdesde || new Date().toISOString().slice(0, 10)),
    type: type != null ? String(type) : undefined,
  };

  const response = await axios.post(url, payload, await axiosOpts({ validateStatus: () => true }));
  const body = response.data ?? {};

  if (response.status >= 400) {
    const err = new Error(body?.message || `HTTP ${response.status} validate serial`);
    err.status = response.status;
    err.code = body?.code || 'VALIDATE_SERIAL_ERROR';
    throw err;
  }

  const isActive = Boolean(body?.is_active ?? body?.status === true);
  return {
    status: Boolean(body?.status),
    is_active: isActive,
    message: body?.message,
  };
}

/**
 * ¿Póliza funeraria vigente para esta cédula? nest-api POST /personas/poliza-vigente
 * @param {{ rif: string|number, cramo?: number }} input
 * @returns {Promise<{ hasVigente: boolean, cnpoliza?: string, cplan?: string, fhasta?: string }>}
 */
async function checkPolizaVigentePersonas({ rif, cramo } = {}) {
  const url = `${getBaseUrl()}/api/v1/personas/poliza-vigente`;
  const response = await axios.post(
    url,
    { rif, cramo: cramo != null ? Number(cramo) : 9 },
    await axiosOpts({ validateStatus: () => true }),
  );
  const body = response.data ?? {};
  if (response.status >= 400 || body.status === false) {
    const err = new Error(body?.message || `HTTP ${response.status} poliza-vigente`);
    err.status = response.status;
    err.code = body?.code || 'PERSONAS_POLIZA_CHECK_ERROR';
    throw err;
  }
  const data = body.data ?? {};
  return {
    hasVigente: Boolean(data.hasVigente),
    cnpoliza: data.cnpoliza ? String(data.cnpoliza) : undefined,
    cplan: data.cplan ? String(data.cplan) : undefined,
    fhasta: data.fhasta ? String(data.fhasta) : undefined,
  };
}

/**
 * Planes funerarios del canal SSO (nest-api POST /personas/planes).
 * @param {number} [cramo]
 * @param {Record<string, unknown>} [canal]
 * @returns {Promise<Array>}
 */
async function getPlanesPersonas(cramo = 9, canal = {}) {
  const url = `${getBaseUrl()}/api/v1/personas/planes`;
  const cproducto = canal.cproducto
    ? String(canal.cproducto).trim()
    : '57';
  const ramo = cproducto === '57' ? 45 : (Number(cramo) || 9);
  const body = { cramo: ramo, cproducto };
  if (canal.citem) body.citem = String(canal.citem).trim();
  if (canal.centidad) body.centidad = String(canal.centidad).trim();
  const productor = canal.cproductor != null ? String(canal.cproductor).trim() : '';
  if (productor && productor !== '80080') body.cproductor = productor;
  if (canal.cusuario) body.cusuario = String(canal.cusuario).trim();
  if (canal.cgestor_in) body.cgestor_in = String(canal.cgestor_in).trim();
  if (canal.cgestor) body.cgestor = String(canal.cgestor).trim();
  const response = await axios.post(
    url,
    body,
    await axiosOpts({ validateStatus: () => true }),
  );
  const resBody = response.data ?? {};
  if (response.status >= 400 || resBody.status === false) {
    const err = new Error(resBody?.message || `HTTP ${response.status} personas/planes`);
    err.status = response.status;
    err.code = resBody?.code || 'PERSONAS_PLANES_ERROR';
    throw err;
  }
  return resBody.data?.planes ?? resBody.planes ?? [];
}

/**
 * GET /api/v1/cotizaciones-auto/:cproces — cotización de automóvil de SysIP (misma lectura que Emisión).
 * Errores con `code`: COTIZACION_NO_EXISTE (404) o COTIZACION_NO_DISPONIBLE (502).
 */
async function getCotizacionAuto(cproces) {
  const coded = (code, message, httpStatus) => Object.assign(new Error(message), { code, httpStatus });
  let response;
  try {
    response = await axios.get(
      `${getBaseUrl()}/api/v1/cotizaciones-auto/${encodeURIComponent(String(cproces))}`,
      await axiosOpts({ validateStatus: () => true }),
    );
  } catch (err) {
    throw coded('COTIZACION_NO_DISPONIBLE', `No se pudo consultar la cotización: ${err.message}`, 502);
  }
  const body = response.data ?? {};
  if (response.status === 404 || body.code === 'COTIZACION_NO_EXISTE') {
    throw coded('COTIZACION_NO_EXISTE', body.message || `No existe la cotización ${cproces}.`, 404);
  }
  if (response.status >= 200 && response.status < 300 && body.data && typeof body.data === 'object') {
    return body.data;
  }
  throw coded('COTIZACION_NO_DISPONIBLE', body.message || `HTTP ${response.status} consultando la cotización ${cproces}.`, 502);
}

module.exports = {
  getBaseUrl,
  getCotizacionAuto,
  getTimeout,
  validateEmissionAutoViaNestApi,
  searchProprietaryViaNestApi,
  consultaBeneficiarioFinalViaNestApi,
  validatePlacaViaNestApi,
  validateSerialViaNestApi,
  checkPolizaVigentePersonas,
  getPlanesPersonas,
  getInmaAnios,
  getInmaMarcas,
  getInmaModelos,
  getInmaVersiones,
  getCategoriasUso,
  getRecargosRcv,
  getValrepStates,
  getValrepCities,
  getValrepList,
  getValrepOcupaciones,
  getValrepProfesiones,
  getValrepActividades,
};
