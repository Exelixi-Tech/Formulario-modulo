/**
 * Se corre con: node --test frontend/src/lib/beneficiario-final.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  BENEFICIARIO_FINAL_VACIO,
  exigeBeneficiarioFinal,
  beneficiarioFinalActivo,
  normalizarBeneficiarioFinal,
  estadoBeneficiarioFinal,
  leerBeneficiarioFinalActual,
  etiquetaBeneficiarioFinalActual,
  validateBeneficiarioFinal,
  validateCadenaBeneficiarioFinal,
  BF_MAX_NIVELES,
  BF_MSG_SOLO_NATURAL,
  cadenaBfTieneErrores,
  normalizarCadenaBeneficiarioFinal,
  parseConsultaBf,
  bfNecesitaAnidado,
  claveBf,
  bfTipoCoincide,
  bfTipoMensaje,
  bfDebeConsultar,
  BF_ESPERA_FALLO_MS,
  cidUsable,
  registrarBfMeta,
  decidirBfMeta,
  bfMetaVigente,
  bfSeccionCompleta,
  buscarBfDeEmpresa,
  bfEsperaConsulta,
  resultadoConsultaBf,
  type BfConsulta,
  type BfConsultaResultado,
  type BfConsultas,
} from './beneficiario-final.ts';

const HOY = '2026-12-10';

test('solo J exige beneficiario final (G, C y naturales no)', () => {
  assert.equal(exigeBeneficiarioFinal('J'), true);
  assert.equal(exigeBeneficiarioFinal('j'), true);
  for (const t of ['G', 'C', 'V', 'E', 'P', '', undefined]) assert.equal(exigeBeneficiarioFinal(t), false);
});

test('vacío: pide documento, nombre y apellido', () => {
  const e = validateBeneficiarioFinal(BENEFICIARIO_FINAL_VACIO(), ['400849020'], HOY);
  assert.ok(e.rif && e.nombre && e.apellido);
});

test('V válido sin errores', () => {
  const e = validateBeneficiarioFinal(
    { tipo_cedula: 'V', rif: '12345678', nombre: 'Ana', apellido: 'Pérez', fnac: '1980-05-01', sexo: 'F' },
    ['400849020'],
    HOY,
  );
  assert.deepEqual(e, {});
});

test('no puede ser el mismo documento del tomador', () => {
  const e = validateBeneficiarioFinal(
    { tipo_cedula: 'J', rif: '400849020', nombre: 'Empresa' },
    ['400849020'],
    HOY,
  );
  assert.match(e.rif ?? '', /misma persona/);
});

test('V/E exige apellido; J no', () => {
  assert.ok(validateBeneficiarioFinal({ tipo_cedula: 'E', rif: '1234567', nombre: 'Li' }, [], HOY).apellido);
  assert.deepEqual(validateBeneficiarioFinal({ tipo_cedula: 'J', rif: '300000001', nombre: 'Holding SA' }, [], HOY), {});
});

test('tipo G/C/P no permitido y fecha futura', () => {
  assert.ok(validateBeneficiarioFinal({ tipo_cedula: 'G' as never, rif: '12345678', nombre: 'x' }, [], HOY).tipo_cedula);
  const e = validateBeneficiarioFinal(
    { tipo_cedula: 'V', rif: '12345678', nombre: 'A', apellido: 'B', fnac: '2030-01-01' },
    [],
    HOY,
  );
  assert.ok(e.fnac);
});

test('normaliza a la forma del contrato sin claves vacías', () => {
  const n = normalizarBeneficiarioFinal({
    tipo_cedula: 'V', rif: ' 12.345.678 ', nombre: ' Ana ', segundo_nombre: '', apellido: 'Pérez',
    segundo_apellido: '', fnac: '', sexo: 'F',
  });
  assert.deepEqual(n, { tipo_cedula: 'V', rif: '12345678', nombre: 'Ana', apellido: 'Pérez', sexo: 'F' });
  assert.deepEqual(
    normalizarBeneficiarioFinal({ tipo_cedula: 'J', rif: '400849020', nombre: 'Acme', apellido: 'x', sexo: 'M' }),
    { tipo_cedula: 'J', rif: '400849020', nombre: 'Acme' },
  );
});

test('bandera VITE_BF_JURIDICO: off por defecto, required/1/true activan', () => {
  assert.equal(beneficiarioFinalActivo(''), false);
  for (const v of ['required', '1', 'true', 'TRUE']) assert.equal(beneficiarioFinalActivo(v), true);
  for (const v of ['off', '0', 'false', 'avisar']) assert.equal(beneficiarioFinalActivo(v), false);
});

test('estado: J sin BF pide el bloque; con BF pregunta; mismo no pide; cambió pide', () => {
  assert.equal(estadoBeneficiarioFinal(false, ''), 'nuevo');
  assert.equal(estadoBeneficiarioFinal(false, 'mismo'), 'nuevo');
  assert.equal(estadoBeneficiarioFinal(true, ''), 'preguntar');
  assert.equal(estadoBeneficiarioFinal(true, 'mismo'), 'mismo');
  assert.equal(estadoBeneficiarioFinal(true, 'cambio'), 'cambio');
});

test('leer BF actual: sin BF, con BF y detalle, con BF sin detalle', () => {
  assert.equal(leerBeneficiarioFinalActual({ cbenefenj: 0 }), null);
  assert.equal(leerBeneficiarioFinalActual(undefined), null);
  const a = leerBeneficiarioFinalActual({
    cbenefenj: 1,
    beneficiario_final_actual: { cci_rif: 12345678, cid: 'V-12345678', tipo: 'N', nombre: 'Ana Pérez' },
  });
  assert.deepEqual(a, { nombre: 'Ana Pérez', documento: 'V-12345678' });
  assert.equal(etiquetaBeneficiarioFinalActual(a), 'Ana Pérez · V-12345678');
  assert.deepEqual(leerBeneficiarioFinalActual({ cbenefenj: 1, beneficiario_final_actual: null }), { nombre: '', documento: '' });
  const b = leerBeneficiarioFinalActual({ clientAtr: [{ cbenefenj: 555, cbenefenj_nombre: 'Acme CA', cbenefenj_cid: 'J-400849020' }] });
  assert.equal(etiquetaBeneficiarioFinalActual(b), 'Acme CA · J-400849020');
});

test('normalizar conserva reemplazar:true y lo omite si no aplica', () => {
  const base = { tipo_cedula: 'V' as const, rif: '12.345.678', nombre: 'Ana', apellido: 'Pérez' };
  assert.equal(normalizarBeneficiarioFinal({ ...base, reemplazar: true }).reemplazar, true);
  assert.equal('reemplazar' in normalizarBeneficiarioFinal(base), false);
  assert.equal('reemplazar' in normalizarBeneficiarioFinal({ ...base, reemplazar: false }), false);
  assert.equal(normalizarBeneficiarioFinal({ tipo_cedula: 'J', rif: '400849020', nombre: 'X CA', reemplazar: true }).reemplazar, true);
});

// ---- Cadena J -> J -> V ----
const V1 = { tipo_cedula: 'V' as const, rif: '12345678', nombre: 'Juan', apellido: 'Pérez' };
const J2 = { tipo_cedula: 'J' as const, rif: '500100200', nombre: 'Holding CA' };
const J3 = { tipo_cedula: 'J' as const, rif: '500100300', nombre: 'Otra CA' };
const J4 = { tipo_cedula: 'J' as const, rif: '500100400', nombre: 'Cuarta CA' };
const consultaJ = (tiene: boolean, rif = '500100200') => ({
  existe: true, tipo: 'J', nombre: 'HOLDING, C.A.', tiene_bf: tiene, cid: `J-${rif}`, bf_nombre: tiene ? 'JUAN PEREZ' : '',
});
const sinErrores = (bf: unknown, c: BfConsultas = {}, prohib: string[] = ['400849020']) =>
  !cadenaBfTieneErrores(validateCadenaBeneficiarioFinal(bf as never, prohib, c, HOY));

test('parseConsultaBf: off, inexistente y J con BF', () => {
  assert.equal(parseConsultaBf({ activo: false }), null);
  assert.equal(parseConsultaBf(undefined), null);
  assert.equal(parseConsultaBf({ activo: true, existe: false, nombre: null })?.existe, false);
  const c = parseConsultaBf({ activo: true, existe: true, tipo: 'J', nombre: 'HOLDING', tiene_bf: true, cid: 'J-1',
    beneficiario_final: { nombre: 'JUAN PEREZ' } });
  assert.deepEqual([c?.tiene_bf, c?.bf_nombre], [true, 'JUAN PEREZ']);
  assert.equal(parseConsultaBf({ activo: true, existe: true, tipo: 'N', tiene_bf: null })?.tiene_bf, null);
});

test('J existente con BF: la cadena termina y no pide más', () => {
  const c = { [claveBf('J', '500100200')]: consultaJ(true) };
  assert.equal(sinErrores({ tipo_cedula: 'J', rif: '500100200', nombre: '' }, c), true);
  assert.equal(bfNecesitaAnidado(J2, c[claveBf('J', '500100200')]), false);
});

test('J nuevo o sin consulta: exige datos y su BF anidado', () => {
  const niv = validateCadenaBeneficiarioFinal(J2, ['400849020'], {}, HOY);
  assert.equal(niv.length, 2);
  assert.ok(niv[1].errores.rif && niv[1].errores.nombre && niv[1].errores.apellido);
  assert.equal(sinErrores({ ...J2, beneficiario_final: V1 }), true);
});

test('J existente sin BF: pide el anidado pero no sus datos', () => {
  const c = { [claveBf('J', '500100200')]: consultaJ(false) };
  const niv = validateCadenaBeneficiarioFinal({ tipo_cedula: 'J', rif: '500100200', nombre: '' }, [], c, HOY);
  assert.deepEqual(niv[0].errores, {});
  assert.equal(niv.length, 2);
  assert.ok(niv[1].errores.rif);
});

test('V existente: no se piden nombre ni apellido', () => {
  const c = { [claveBf('V', '12345678')]: { existe: true, tipo: 'N', nombre: 'JUAN PEREZ', tiene_bf: null, cid: 'V-12345678', bf_nombre: '' } };
  assert.equal(sinErrores({ tipo_cedula: 'V', rif: '12345678', nombre: '' }, c), true);
});

test('repetidos: tomador, por documento y por cid', () => {
  assert.ok(!sinErrores({ ...J2, beneficiario_final: { ...V1, rif: '400849020' } }));
  assert.ok(!sinErrores({ ...J2, beneficiario_final: { ...V1, rif: '500100200' } }));
  const c = { [claveBf('V', '12345678')]: { existe: true, tipo: 'N', nombre: 'JUAN PEREZ', tiene_bf: null, cid: 'V-400849020', bf_nombre: '' } };
  const niv = validateCadenaBeneficiarioFinal({ ...J2, beneficiario_final: V1 }, ['400849020'], c, HOY);
  assert.ok(niv[1].errores.rif);
});

test('cadena: J-V, J-E, J-J-V y J-J-E ok; J-J-J nunca (ni con V debajo, ni si ese J ya tiene BF)', () => {
  const E1 = { ...V1, tipo_cedula: 'E' as const, rif: '87654321' };
  assert.equal(BF_MAX_NIVELES, 2);
  assert.equal(sinErrores(V1), true);
  assert.equal(sinErrores(E1), true);
  assert.equal(sinErrores({ ...J2, beneficiario_final: V1 }), true);
  assert.equal(sinErrores({ ...J2, beneficiario_final: E1 }), true);
  // J-J-J (con o sin persona natural debajo): rechazado en el nivel 2 y no se pide un tercer nivel
  for (const jjj of [{ ...J2, beneficiario_final: J3 }, { ...J2, beneficiario_final: { ...J3, beneficiario_final: V1 } },
    { ...J2, beneficiario_final: { ...J3, beneficiario_final: { ...J4, beneficiario_final: V1 } } }]) {
    const niv = validateCadenaBeneficiarioFinal(jjj, ['400849020'], {}, HOY);
    assert.equal(niv.length, 2);
    assert.equal(niv[1].errores.tipo_cedula, BF_MSG_SOLO_NATURAL);
  }
  // el J del nivel 2 ya existe con BF en Sis2000: igual se rechaza
  const c = { [claveBf('J', '500100300')]: consultaJ(true, '500100300') };
  assert.equal(sinErrores({ ...J2, beneficiario_final: J3 }, c), false);
  // el payload nunca lleva un tercer nivel
  const n = normalizarCadenaBeneficiarioFinal({ ...J2, beneficiario_final: { ...J3, beneficiario_final: V1 } });
  assert.equal(n.beneficiario_final?.beneficiario_final, undefined);
});

test('normalizar cadena: existente con BF corta; existente V solo documento; reemplazar solo nivel 1', () => {
  const c: BfConsultas = {
    [claveBf('J', '500100200')]: consultaJ(true),
    [claveBf('V', '12345678')]: { existe: true, tipo: 'N', nombre: 'JUAN PEREZ', tiene_bf: null, cid: 'V-12345678', bf_nombre: '' },
  };
  assert.deepEqual(
    normalizarCadenaBeneficiarioFinal({ ...J2, reemplazar: true, beneficiario_final: V1 }, c),
    { tipo_cedula: 'J', rif: '500100200', nombre: 'HOLDING, C.A.', reemplazar: true });
  assert.deepEqual(
    normalizarCadenaBeneficiarioFinal({ ...V1, apellido: '' }, c),
    { tipo_cedula: 'V', rif: '12345678', nombre: 'JUAN PEREZ' });
  const n = normalizarCadenaBeneficiarioFinal(
    { ...J2, reemplazar: true, beneficiario_final: { ...V1, reemplazar: true, sexo: 'M', fnac: '' } }, {});
  assert.equal(n.reemplazar, true);
  assert.equal(n.beneficiario_final?.reemplazar, undefined);
  assert.deepEqual(n.beneficiario_final,
    { tipo_cedula: 'V', rif: '12345678', nombre: 'Juan', apellido: 'Pérez', sexo: 'M' });
});

test('retrocompatible: V de un nivel sin consultas es igual que antes', () => {
  assert.deepEqual(normalizarCadenaBeneficiarioFinal(V1), normalizarBeneficiarioFinal(V1));
  assert.equal(sinErrores(V1), true);
});

// ---- Decisión persistida, tipo no coincide, reintento ----

const cJ2 = (o: Partial<BfConsulta> = {}): BfConsulta =>
  ({ existe: true, tipo: 'J', nombre: 'ACME CA', tiene_bf: true, cid: 'J-400849020', bf_nombre: 'JUAN', ...o });
const actualBf = { nombre: 'JUAN PEREZ', documento: 'V-12\u2022\u2022\u2022678' };

test('decisión persistida: tras remontar se conserva «cambió» para el mismo documento', () => {
  let m = registrarBfMeta({}, 'tom_', '400849020', actualBf);
  m = decidirBfMeta(m, 'tom_', '400849020', 'cambio');
  // remontar = releer del store con el mismo documento
  assert.equal(bfMetaVigente(m, 'tom_', 'J-400849020')?.decision, 'cambio');
  // un nuevo lookup del mismo documento no borra la decisión
  m = registrarBfMeta(m, 'tom_', '400849020', actualBf);
  assert.equal(bfMetaVigente(m, 'tom_', '400849020')?.decision, 'cambio');
});

test('decisión persistida: si cambia el documento se invalida', () => {
  let m = registrarBfMeta({}, 'tom_', '400849020', actualBf);
  m = decidirBfMeta(m, 'tom_', '400849020', 'mismo');
  assert.equal(bfMetaVigente(m, 'tom_', '111111111'), null);
  m = registrarBfMeta(m, 'tom_', '111111111', actualBf);
  assert.equal(bfMetaVigente(m, 'tom_', '111111111')?.decision, '');
  // decidir sobre un documento que no es el consultado se ignora
  assert.equal(decidirBfMeta(m, 'tom_', '400849020', 'mismo'), m);
});

test('decisión persistida: J sin BF no guarda decisión previa', () => {
  let m = registrarBfMeta({}, 'tom_', '400849020', actualBf);
  m = decidirBfMeta(m, 'tom_', '400849020', 'mismo');
  m = registrarBfMeta(m, 'tom_', '400849020', null);
  assert.equal(bfMetaVigente(m, 'tom_', '400849020')?.tieneBf, false);
  assert.equal(bfMetaVigente(m, 'tom_', '400849020')?.decision, '');
});

test('«Sí, es el mismo» no exige BF nuevo y la sección queda completa; «preguntar» no', () => {
  assert.equal(bfSeccionCompleta(estadoBeneficiarioFinal(true, 'mismo'), null, ['400849020']), true);
  assert.equal(bfSeccionCompleta(estadoBeneficiarioFinal(true, ''), null, ['400849020']), false);
  assert.equal(bfSeccionCompleta('cambio', null, ['400849020']), false);
  const bf = { ...BENEFICIARIO_FINAL_VACIO(), rif: '12345678', nombre: 'ANA', apellido: 'RUIZ' };
  assert.equal(bfSeccionCompleta('cambio', bf, ['400849020']), true);
});

test('tipo no coincide: V que en Sis2000 es J no se acepta como existente', () => {
  const c = cJ2();
  assert.equal(bfTipoCoincide('V', c), false);
  assert.match(bfTipoMensaje('V', c), /persona jurídica/);
  assert.equal(bfTipoCoincide('J', c), true);
  assert.equal(bfTipoCoincide('J', cJ2({ tipo: 'N' })), false);
  assert.match(bfTipoMensaje('J', cJ2({ tipo: 'N' })), /persona natural/);
  assert.equal(bfTipoCoincide('E', cJ2({ tipo: 'N' })), true);
  assert.equal(bfTipoCoincide('V', cJ2({ existe: false })), true);
  // ipersona vacía = N en nest-api: J se rechaza, V/E se aceptan
  assert.equal(bfTipoCoincide('J', cJ2({ tipo: '' })), false);
  assert.equal(bfTipoCoincide('V', cJ2({ tipo: '' })), true);
  assert.equal(bfTipoCoincide('E', cJ2({ tipo: '' })), true);
});

test('tipo no coincide: la cadena marca error en el documento y no cierra como existente', () => {
  const bf = { ...BENEFICIARIO_FINAL_VACIO(), rif: '123456789' };
  const consultas: BfConsultas = { [claveBf('V', '123456789')]: cJ2({ cid: 'J-123456789' }) };
  const niveles = validateCadenaBeneficiarioFinal(bf, ['400849020'], consultas, HOY);
  assert.match(niveles[0].errores.rif ?? '', /persona jurídica/);
  assert.equal(cadenaBfTieneErrores(niveles), true);
  // y exige los datos personales (no los oculta)
  assert.ok(niveles[0].errores.nombre);
  // J elegido pero es natural: error y no pide anidado
  const bfJ = { ...BENEFICIARIO_FINAL_VACIO(), tipo_cedula: 'J' as const, rif: '123456789', nombre: 'X' };
  const n2 = validateCadenaBeneficiarioFinal(bfJ, [], { [claveBf('J', '123456789')]: cJ2({ tipo: 'N', tiene_bf: null }) }, HOY);
  assert.equal(n2.length, 1);
  assert.match(n2[0].errores.rif ?? '', /persona natural/);
});

test('reintento: los fallos no se cachean; con respuesta o en curso no se repite', () => {
  const k = claveBf('J', '400849020');
  assert.equal(bfDebeConsultar(k, {}, new Set()), true); // nunca consultado o falló (cache vacío)
  assert.equal(bfDebeConsultar(k, {}, new Set([k])), false); // en curso
  assert.equal(bfDebeConsultar(k, { [k]: cJ2() }, new Set()), false); // ya hay respuesta
  // tras un fallo se espera BF_ESPERA_FALLO_MS antes de reintentar
  assert.equal(bfDebeConsultar(k, {}, new Set(), { [k]: 1000 }, 1000 + BF_ESPERA_FALLO_MS - 1), false);
  assert.equal(bfDebeConsultar(k, {}, new Set(), { [k]: 1000 }, 1000 + BF_ESPERA_FALLO_MS), true);
  assert.equal(bfDebeConsultar('', {}, new Set()), false);
});

test('BF de un J existente enmascarado: solo se muestra, nunca entra a comparaciones', () => {
  assert.equal(cidUsable('V-12\u2022\u2022\u2022678'), '');
  assert.equal(cidUsable('J-400849020'), 'J-400849020');
  const p = parseConsultaBf({ existe: true, tipo: 'J', nombre: 'ACME', tiene_bf: true, cid: 'V-12\u2022\u2022\u2022678',
    beneficiario_final: { nombre: 'JUAN', cid: 'V-12\u2022\u2022\u2022678' } });
  assert.equal(p?.cid, '');
  assert.equal(p?.bf_nombre, 'JUAN');
  const a = leerBeneficiarioFinalActual({ clientAtr: { cbenefenj: 5 }, beneficiario_final_actual: { nombre: actualBf.nombre, cid: actualBf.documento } });
  assert.equal(etiquetaBeneficiarioFinalActual(a), 'JUAN PEREZ · V-12\u2022\u2022\u2022678');
});

// --- ¿La empresa ya tiene BF? (consulta automática) ---
const bfCons = (tiene: boolean | null, existe = true) => async (): Promise<BfConsultaResultado> =>
  resultadoConsultaBf({ activo: true, existe, tipo: 'J', tiene_bf: tiene, beneficiario_final: tiene ? { nombre: 'ANA', cid: 'V-12•••678' } : null });

test('empresa con BF: trae nombre y documento enmascarado; sin BF o inexistente es null', async () => {
  assert.deepEqual(await buscarBfDeEmpresa('301485475', bfCons(true)), { nombre: 'ANA', documento: 'V-12•••678' });
  assert.equal(await buscarBfDeEmpresa('301485475', bfCons(false)), null);
  assert.equal(await buscarBfDeEmpresa('301485475', bfCons(null, false)), null);
});

test('«no sé» nunca es «no tiene»: consulta fallida o sin documento devuelve undefined', async () => {
  assert.equal(await buscarBfDeEmpresa('301485475', async () => ({ estado: 'error' })), undefined);
  assert.equal(await buscarBfDeEmpresa('301485475', async () => { throw new Error('red'); }), undefined);
  assert.equal(await buscarBfDeEmpresa('', bfCons(true)), undefined);
});

test('resultadoConsultaBf distingue error, consulta apagada y respuesta', () => {
  assert.deepEqual(resultadoConsultaBf(null), { estado: 'error' });
  assert.deepEqual(resultadoConsultaBf(undefined), { estado: 'error' });
  assert.deepEqual(resultadoConsultaBf({ activo: false }), { estado: 'inactivo' });
  const ok = resultadoConsultaBf({ activo: true, existe: true, tipo: 'J', tiene_bf: false });
  assert.equal(ok.estado, 'ok');
});

test('consulta apagada en nest-api no es fallo: se trata como «no tiene» (pide el bloque como siempre)', async () => {
  assert.equal(await buscarBfDeEmpresa('301485475', async () => ({ estado: 'inactivo' })), null);
});

test('consulta fallida: estado sin_consulta, ni «nuevo» ni completo; con meta o sin fallo no cambia nada', () => {
  assert.equal(estadoBeneficiarioFinal(false, '', true), 'sin_consulta');
  assert.equal(estadoBeneficiarioFinal(false, '', false), 'nuevo');
  assert.equal(estadoBeneficiarioFinal(true, '', true), 'preguntar');
  assert.equal(estadoBeneficiarioFinal(true, 'mismo', true), 'mismo');
  const bf = { ...BENEFICIARIO_FINAL_VACIO(), rif: '12345678', nombre: 'ANA', apellido: 'RUIZ', fnacimiento: '1980-01-01' };
  assert.equal(bfSeccionCompleta('sin_consulta', null, ['400849020']), false);
  assert.equal(bfSeccionCompleta('sin_consulta', bf, ['400849020']), false);
});

test('espera más mientras se escribe y menos con el RIF completo', () => {
  assert.ok(bfEsperaConsulta('30148') > bfEsperaConsulta('301485475'));
});
