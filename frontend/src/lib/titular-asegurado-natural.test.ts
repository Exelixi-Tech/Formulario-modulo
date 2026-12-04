/**
 * Se corre con: node --test frontend/src/lib/titular-asegurado-natural.test.ts
 * Personas (vida, AP, salud, funerario, viajero): solo el tomador puede ser J/G/C.
 * Caso QA 9-1-1000002318: asegurados J-15678901 y J-18041041.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  TITULAR_ASEGURADO_NATURAL_MSG,
  esTipoDocPersonaNatural,
  validateTitularAseguradoNatural,
} from './persona-natural.ts';

test('J, G y C se rechazan para titular y asegurados', () => {
  for (const t of ['J', 'G', 'C', 'j']) {
    assert.equal(validateTitularAseguradoNatural(t, '15678901'), TITULAR_ASEGURADO_NATURAL_MSG);
  }
});

test('caso QA: J-15678901 y J-18041041 se rechazan, incluso con tipo V y la letra en el número', () => {
  assert.equal(validateTitularAseguradoNatural('J', '15678901'), TITULAR_ASEGURADO_NATURAL_MSG);
  assert.equal(validateTitularAseguradoNatural('V', 'J-18041041'), TITULAR_ASEGURADO_NATURAL_MSG);
});

test('V, E y pasaporte (aunque empiece con J/G/C) se aceptan', () => {
  assert.equal(validateTitularAseguradoNatural('V', '12345678'), undefined);
  assert.equal(validateTitularAseguradoNatural('E', '81234567'), undefined);
  assert.equal(validateTitularAseguradoNatural('P', 'J1234567'), undefined);
  assert.equal(esTipoDocPersonaNatural('V'), true);
  assert.equal(esTipoDocPersonaNatural('P'), true);
  assert.equal(esTipoDocPersonaNatural('J'), false);
  assert.equal(esTipoDocPersonaNatural(undefined), true);
});
