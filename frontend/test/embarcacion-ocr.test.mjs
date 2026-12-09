import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true }, appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const { isEmbarcacionesMetadata, extractEmbarcacionFromOcrDocs, mergeEmbarcacionFromOcr } =
  await vite.ssrLoadModule('/src/lib/embarcacion-ocr.ts');
const { buildEmbarcacionDescripciones } =
  await vite.ssrLoadModule('/src/features/patrimoniales/EmbarcacionStep.tsx');

const licencia = { ocr: {
  nombreEmbarcacion: 'LA CONSOLATA', matricula: 'ARSK-PJ-0208', tipoEmbarcacion: 'Propulsión Mecánica',
  puertoBase: 'CIUDAD GUAYANA', uso: 'BUQUE DE PASAJE', arqueoBruto: '2.50', arqueoNeto: '0.62',
} };
const patente = { ocr: {
  nombreEmbarcacion: 'ANGEL FALLS', matricula: 'ARSK-CA-0145', tipoEmbarcacion: 'CARGA',
  marca: 'HITACHI ZOSEN CORPORATION', ano: '1997', uso: 'GRANELERO', arqueoBruto: '37709',
} };
const renave = { ocr: {
  nombreEmbarcacion: 'ANGEL FALLS', matricula: 'ARSK-CA-0145', uso: 'BUQUE DE CARGA',
  serial: '9165190', arqueoNeto: '23950', fechaAdquisicion: '2025-10-02',
} };

test('reconoce la emisión por código o formulario', () => {
  for (const meta of [{ cproducto: 'EMB' }, { cproducto: ' emb ' }, { xform: 'FormEmbarcaciones' }]) {
    assert.equal(isEmbarcacionesMetadata(meta), true);
  }
  for (const meta of [null, { cproducto: '89', cramo: 20 }, { xform: 'residencial' }]) {
    assert.equal(isEmbarcacionesMetadata(meta), false);
  }
});

test('licencia de navegación de LA CONSOLATA', () => {
  assert.deepEqual(extractEmbarcacionFromOcrDocs({ embarcacion: licencia }), {
    nombre: 'LA CONSOLATA', matricula: 'ARSK-PJ-0208', tipo: 'Motor', uso: 'Transporte de Pasajeros',
    puerto: 'CIUDAD GUAYANA', arqueoBruto: '2.50', arqueoNeto: '0.62',
  });
});

test('patente, RENAVE y navegabilidad completan las cuatro descripciones en orden', () => {
  const docs = {
    embarcacion: patente,
    renave: { ocr: { ...renave.ocr, marca: 'otra marca' } },
    navegabilidad: { ocr: { areaNavegacion: 'Caribe', serial: 'otro serial' } },
  };
  const data = extractEmbarcacionFromOcrDocs(docs);
  assert.deepEqual(data, {
    nombre: 'ANGEL FALLS', matricula: 'ARSK-CA-0145', tipo: 'Otro', uso: 'Transporte de Carga',
    marca: 'HITACHI ZOSEN CORPORATION', ano: '1997', arqueoBruto: '37709', arqueoNeto: '23950',
    serial: '9165190', adquisicion: '2025-10-02', navegacion: 'Caribe',
  });
  assert.equal(extractEmbarcacionFromOcrDocs({ renave }).uso, 'Transporte de Carga');
  const summary = buildEmbarcacionDescripciones(data);
  assert.equal(summary.datosBien, data.nombre);
  assert.equal(summary.tipo, data.tipo);
  assert.equal(summary.descripcion, summary.xdescrip4);
  assert.match(summary.xdescrip1, /ANGEL FALLS/);
  assert.match(summary.xdescrip2, /1997/);
  assert.match(summary.xdescrip3, /ARSK-CA-0145/);
  assert.match(summary.xdescrip4, /Caribe/);
});

test('omite lecturas inválidas y permite completar desde documentos secundarios', () => {
  const data = extractEmbarcacionFromOcrDocs({
    embarcacion: { ocr: { tipoEmbarcacion: 'Propulsión Eólica', uso: 'N/T', ano: '1800',
      fechaAdquisicion: '2025-02-30', modelo: '--' } },
    renave,
    navegabilidad: { ocr: { ano: '2024' } },
  });
  assert.equal(data.tipo, 'Velero');
  assert.equal(data.ano, '2024');
  assert.equal(data.adquisicion, '2025-10-02');
  assert.equal(data.modelo, undefined);
  assert.equal(data.uso, 'Transporte de Carga');
});

test('conserva correcciones y borrados manuales al hidratar de nuevo', () => {
  const docs = { embarcacion: patente, renave };
  const current = { nombre: 'Nombre corregido', matricula: '' };
  const data = mergeEmbarcacionFromOcr(current, docs);
  assert.equal(data.nombre, current.nombre);
  assert.equal(data.matricula, '');
  assert.equal(data.serial, '9165190');
  assert.deepEqual(mergeEmbarcacionFromOcr(data, docs), data);
  assert.deepEqual(current, { nombre: 'Nombre corregido', matricula: '' });
});

test('restaura OCR y hashes desde el handoff local y respeta el expediente vigente del bridge', async t => {
  const location = new URL('http://localhost:5182/?product=patrimoniales');
  const storage = new Map();
  const session = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });
  t.after(() => {
    delete globalThis.window;
    if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
    else delete globalThis.sessionStorage;
  });
  const { applyExelixiOcrHandoff } = await vite.ssrLoadModule('/src/lib/exelixi-catalog.ts');
  const { useWizardStore } = await vite.ssrLoadModule('/src/store/wizardStore.ts');
  const initial = useWizardStore.getState();
  t.after(() => useWizardStore.setState(initial, true));
  const ocrData = { embarcacion: patente.ocr, renave: renave.ocr, navegabilidad: { areaNavegacion: 'Caribe' } };
  const documentHashes = { embarcacion: 'hash-patente', renave: 'hash-renave', navegabilidad: 'hash-certificado' };
  storage.set('exelixi_ocr_handoff', JSON.stringify({
    productId: 'patrimoniales', metadataCanal: { xform: 'embarcaciones' }, ocrData, documentHashes,
  }));
  assert.ok(applyExelixiOcrHandoff(initial));
  const local = useWizardStore.getState();
  assert.ok(isEmbarcacionesMetadata(local.metadataCanal));
  for (const [slot, ocr] of Object.entries(ocrData)) {
    assert.deepEqual(local.documents[slot].ocr, ocr);
    assert.equal(local.documents[slot].hash, documentHashes[slot]);
  }
  location.searchParams.set('sid', 'sesion-de-prueba');
  local.setDocState('embarcacion', { status: 'done', ocr: licencia.ocr, hash: 'hash-licencia' });
  assert.ok(applyExelixiOcrHandoff(local));
  assert.equal(useWizardStore.getState().documents.embarcacion.hash, 'hash-licencia');
  assert.equal(extractEmbarcacionFromOcrDocs(useWizardStore.getState().documents).nombre, 'LA CONSOLATA');
});
