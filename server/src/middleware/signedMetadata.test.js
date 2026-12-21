const test = require('node:test');
const assert = require('node:assert');
const jwt = require('jsonwebtoken');
const { signedMetadata } = require('./signedMetadata');

const SECRET = 'secreto-de-prueba';
const METADATA = { cotizacionID: '202600000001' };

test('devuelve la metadata de un token firmado con el secreto', () => {
  const token = jwt.sign({ metadata: METADATA }, SECRET);
  assert.deepStrictEqual(signedMetadata(token, SECRET), METADATA);
});

test('acepta un token vencido (igual que el middleware)', () => {
  const token = jwt.sign({ metadata: METADATA, exp: 1 }, SECRET);
  assert.deepStrictEqual(signedMetadata(token, SECRET), METADATA);
});

test('ignora la metadata de un token firmado con otro secreto', () => {
  const token = jwt.sign({ metadata: METADATA }, 'otro-secreto');
  assert.deepStrictEqual(signedMetadata(token, SECRET), {});
});

test('ignora la metadata de un token sin firma', () => {
  const token = jwt.sign({ metadata: METADATA }, null, { algorithm: 'none' });
  assert.deepStrictEqual(signedMetadata(token, SECRET), {});
});

test('devuelve {} sin token o sin secreto', () => {
  const token = jwt.sign({ metadata: METADATA }, SECRET);
  assert.deepStrictEqual(signedMetadata('', SECRET), {});
  assert.deepStrictEqual(signedMetadata(token, ''), {});
});
