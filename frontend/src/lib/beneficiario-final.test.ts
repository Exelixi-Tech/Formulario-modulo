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
  cadenaBfTieneErrores,
  normalizarCadenaBeneficiarioFinal,
  parseConsultaBf,
  bfNecesitaAnidado,
  claveBf,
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
  assert.ok(!sinErrores({ ...J2, beneficiario_final: { ...J3, rif: '500100200', beneficiario_final: V1 } }));
  const c = { [claveBf('J', '500100300')]: consultaJ(false, '400849020') };
  const niv = validateCadenaBeneficiarioFinal({ ...J2, beneficiario_final: { ...J3, beneficiario_final: V1 } }, ['400849020'], c, HOY);
  assert.ok(niv[1].errores.rif);
});

test('profundidad: J-J-J-V ok; un cuarto J falla', () => {
  assert.equal(sinErrores({ ...J2, beneficiario_final: { ...J3, beneficiario_final: V1 } }), true);
  const niv = validateCadenaBeneficiarioFinal(
    { ...J2, beneficiario_final: { ...J3, beneficiario_final: { ...J4, beneficiario_final: V1 } } }, [], {}, HOY);
  assert.equal(niv.length, 3);
  assert.match(niv[2].errores.cadena ?? '', /Máximo 3 niveles/);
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
    { ...J2, reemplazar: true, beneficiario_final: { ...J3, reemplazar: true, beneficiario_final: { ...V1, sexo: 'M', fnac: '' } } }, {});
  assert.equal(n.reemplazar, true);
  assert.equal(n.beneficiario_final?.reemplazar, undefined);
  assert.deepEqual(n.beneficiario_final?.beneficiario_final,
    { tipo_cedula: 'V', rif: '12345678', nombre: 'Juan', apellido: 'Pérez', sexo: 'M' });
});

test('retrocompatible: V de un nivel sin consultas es igual que antes', () => {
  assert.deepEqual(normalizarCadenaBeneficiarioFinal(V1), normalizarBeneficiarioFinal(V1));
  assert.equal(sinErrores(V1), true);
});
