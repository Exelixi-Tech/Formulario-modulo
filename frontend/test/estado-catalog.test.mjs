import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());

const { matchEstadoCatalog } = await vite.ssrLoadModule('/src/lib/matchCatalog.ts');

const ESTADOS = [
  { code: 1, label: 'Distrito Capital' },
  { code: 3, label: 'Anzoátegui' },
  { code: 7, label: 'Bolívar' },
  { code: 17, label: 'Nueva Esparta' },
  { code: 23, label: 'La Guaira' },
];

test('resuelve variantes y abreviaturas de Distrito Capital', () => {
  for (const raw of [
    'Dtto Capital',
    'DTTO. CAPITAL',
    'Dto Capital',
    'Distrito Federal',
    'D.C.',
    'Caracas',
  ]) {
    const found = matchEstadoCatalog(raw, ESTADOS);
    assert.deepEqual(found, { code: 1, label: 'Distrito Capital' }, `falló para: ${raw}`);
  }
});

test('resuelve alias Vargas <-> La Guaira', () => {
  assert.deepEqual(matchEstadoCatalog('Vargas', ESTADOS), { code: 23, label: 'La Guaira' });
  const conVargas = [{ code: 23, label: 'Vargas' }];
  assert.deepEqual(matchEstadoCatalog('La Guaira', conVargas), { code: 23, label: 'Vargas' });
});

test('resuelve prefijos Estado/Edo., abreviaturas y tildes', () => {
  assert.deepEqual(matchEstadoCatalog('Estado Bolívar', ESTADOS), { code: 7, label: 'Bolívar' });
  assert.deepEqual(matchEstadoCatalog('Edo. Nueva Esparta', ESTADOS), { code: 17, label: 'Nueva Esparta' });
  assert.deepEqual(matchEstadoCatalog('Nva. Esparta', ESTADOS), { code: 17, label: 'Nueva Esparta' });
  assert.deepEqual(matchEstadoCatalog('Anzoátegui', ESTADOS), { code: 3, label: 'Anzoátegui' });
});

test('devuelve null para valores vacíos, nulos o desconocidos', () => {
  for (const raw of ['', '   ', null, undefined, 'Desconocido', 'XX']) {
    assert.equal(matchEstadoCatalog(raw, ESTADOS), null, `debió ser null para: ${String(raw)}`);
  }
  assert.equal(matchEstadoCatalog('Bolívar', []), null);
});
