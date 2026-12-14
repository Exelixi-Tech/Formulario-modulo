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
