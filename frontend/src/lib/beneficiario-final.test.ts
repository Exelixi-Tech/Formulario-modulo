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
