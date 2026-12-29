import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true }, appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());
const {
  DEFAULT_AREA_NAVEGACION, EMBARCACION_MAX_ANTIGUEDAD, MATERIALES_CASCO_COMERCIAL, MATERIALES_CASCO_RECREO,
  isEmbarcacionesMetadata, resolveIsEmbarcaciones, hasConfirmedNonEmbarcacionMetadata, isUsoRecreo, getAllowedMaterialesCasco, normalizeMaterialCasco,
  extractEmbarcacionFromOcrDocs, mergeEmbarcacionFromOcr,
  getNauticalOcrSignature, syncEmbarcacionFromOcr,
  hasResidualNauticalPatrimoniales, sanitizePatrimonialesForProduct, todayYmd,
} =
  await vite.ssrLoadModule('/src/lib/embarcacion-ocr.ts');
const { buildEmbarcacionDescripciones, validateEmbarcacion } =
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

const referenceDate = new Date(2026, 11, 11, 12);
const validEmbarcacion = {
  nombre: 'MAR AZUL', tipo: 'Motor', materialCasco: 'Fibra de Vidrio', ano: '2026',
  matricula: 'ARSK-CA-0145', uso: 'Transporte de Carga',
};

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
    puerto: 'CIUDAD GUAYANA', arqueoBruto: '2.50', arqueoNeto: '0.62', navegacion: DEFAULT_AREA_NAVEGACION,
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
    serial: '9165190', adquisicion: '2025-10-02', navegacion: DEFAULT_AREA_NAVEGACION,
  });
  assert.equal(extractEmbarcacionFromOcrDocs({ renave }).uso, 'Transporte de Carga');
  const summary = buildEmbarcacionDescripciones(data);
  assert.equal(summary.datosBien, data.nombre);
  assert.equal(summary.tipo, data.tipo);
  assert.equal(summary.descripcion, summary.xdescrip4);
  assert.match(summary.xdescrip1, /ANGEL FALLS/);
  assert.match(summary.xdescrip2, /1997/);
  assert.match(summary.xdescrip3, /ARSK-CA-0145/);
  assert.match(summary.xdescrip4, /Aguas Venezolanas/);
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

test('las descripciones conservan texto plano y el límite cuenta caracteres reales', () => {
  const summary = buildEmbarcacionDescripciones({ nombre: 'M&M', navegacion: '<Caribe & Atlántico>' });
  assert.equal(summary.datosBien, 'M&M');
  assert.equal(summary.xdescrip1, 'Nombre de embarcación: M&M');
  assert.equal(summary.descripcion, 'Área de navegación: <Caribe & Atlántico>');
  assert.doesNotMatch(summary.lineas.join(''), /&(?:amp|lt|gt);/);

  const nombre = '&'.repeat(
    250 - 'Nombre de embarcación: '.length - ' - Tipo: Motor - Material de casco: Fibra de Vidrio'.length,
  );
  const boundary = { ...validEmbarcacion, nombre };
  assert.equal(buildEmbarcacionDescripciones(boundary).xdescrip1.length, 250);
  assert.equal(buildEmbarcacionDescripciones(boundary).datosBien.length, 120);
  assert.deepEqual(validateEmbarcacion(boundary, referenceDate), {});
  assert.match(validateEmbarcacion({ ...boundary, nombre: nombre + '>' }, referenceDate).nombre, /250/);
});

test('buildEmbarcacionDescripciones acota datosBien a 120 y descripcion a 240 manteniendo xdescrip4 hasta 250', () => {
  const longNombre = 'N'.repeat(150);
  const prefixGrupo4 = 'Puerto base: ';
  const suffixGrupo4 = ' - Uso: Transporte de Carga - Área de navegación: Aguas Venezolanas';
  const puerto = 'P'.repeat(248 - prefixGrupo4.length - suffixGrupo4.length);
  const summary = buildEmbarcacionDescripciones({
    ...validEmbarcacion,
    nombre: longNombre,
    puerto,
    navegacion: DEFAULT_AREA_NAVEGACION,
  });
  assert.equal(summary.datosBien.length, 120);
  assert.equal(summary.datosBien, longNombre.slice(0, 120));
  assert.ok(summary.xdescrip1.includes(longNombre));
  assert.equal(summary.xdescrip4.length, 248);
  assert.equal(summary.descripcion.length, 240);
  assert.equal(summary.descripcion, summary.xdescrip4.slice(0, 240));

  const overflow = {
    ...validEmbarcacion,
    nombre: 'A'.repeat(260),
    marca: 'B'.repeat(260),
    motores: 'C'.repeat(260),
    puerto: 'D'.repeat(260),
    navegacion: DEFAULT_AREA_NAVEGACION,
  };
  const truncated = buildEmbarcacionDescripciones(overflow);
  assert.ok(truncated.lineas[0].length > 250);
  assert.ok(truncated.lineas[1].length > 250);
  assert.ok(truncated.lineas[2].length > 250);
  assert.ok(truncated.lineas[3].length > 250);
  assert.equal(truncated.xdescrip1.length, 250);
  assert.equal(truncated.xdescrip2.length, 250);
  assert.equal(truncated.xdescrip3.length, 250);
  assert.equal(truncated.xdescrip4.length, 250);
  assert.equal(truncated.xdescrip1, truncated.lineas[0].slice(0, 250));
  assert.equal(truncated.xdescrip2, truncated.lineas[1].slice(0, 250));
  assert.equal(truncated.xdescrip3, truncated.lineas[2].slice(0, 250));
  assert.equal(truncated.xdescrip4, truncated.lineas[3].slice(0, 250));
  const overflowErrors = validateEmbarcacion(overflow, referenceDate);
  assert.match(overflowErrors.nombre, /250/);
  assert.match(overflowErrors.marca, /250/);
  assert.match(overflowErrors.serial, /250/);
  assert.match(overflowErrors.puerto, /250/);
});

test('el snapshot patrimonial general limpia rastro náutico (incluyendo datosBien/tipo/descripcion) y preserva bienes de Hogar/Condominio', () => {
  const common = { datosBien: 'Apartamento', tipo: 'Residencial', descripcion: 'Bien asegurado' };
  assert.equal(hasResidualNauticalPatrimoniales(common), false);
  assert.deepEqual(sanitizePatrimonialesForProduct(common, false), common);

  const cleanWithUndefinedKeys = {
    ...common,
    embarcacion: undefined,
    xdescrip1: undefined,
    xdescrip2: undefined,
    xdescrip3: undefined,
    xdescrip4: undefined,
    embarcacionOcrSig: undefined,
  };
  assert.equal(hasResidualNauticalPatrimoniales(cleanWithUndefinedKeys), false);
  assert.deepEqual(sanitizePatrimonialesForProduct(cleanWithUndefinedKeys, false), common);

  const input = Object.freeze({
    datosBien: 'BARCO ANTERIOR', tipo: 'Motor', descripcion: 'Área de navegación: Aguas Venezolanas',
    embarcacion: { nombre: 'BARCO ANTERIOR' },
    xdescrip1: 'uno', xdescrip2: 'dos', xdescrip3: 'tres', xdescrip4: 'cuatro', embarcacionOcrSig: 'previa',
  });
  assert.equal(hasResidualNauticalPatrimoniales(input), true);
  assert.deepEqual(sanitizePatrimonialesForProduct(input, false), {
    datosBien: '', tipo: '', descripcion: '',
  });
  assert.equal(sanitizePatrimonialesForProduct(input, true), input);
  assert.equal(input.xdescrip1, 'uno');
  assert.equal(input.embarcacion.nombre, 'BARCO ANTERIOR');
});

test('la firma OCR es determinística, exige done y detecta archivos o lecturas nuevos', () => {
  assert.equal(getNauticalOcrSignature({}), '');
  assert.equal(getNauticalOcrSignature({ embarcacion: { status: 'processing', ocr: patente.ocr } }), '');
  assert.equal(getNauticalOcrSignature({ embarcacion: { status: 'done', ocr: {}, hash: 'sin-datos' } }), '');
  assert.equal(getNauticalOcrSignature({ embarcacion: { status: 'done', ocr: { matricula: 'N/A', modelo: '--' } } }), '');
  const doc = { ...patente, status: 'done', file: { id: 'uno', url: '/barco-uno.pdf' }, hash: 'hash-uno' };
  const docs = { embarcacion: doc, renave: { ...renave, status: 'done' } };
  const signature = getNauticalOcrSignature(docs);
  assert.ok(signature);
  assert.equal(getNauticalOcrSignature({ renave: docs.renave, embarcacion: doc }), signature);
  for (const change of [
    { file: { ...doc.file, id: 'dos' } }, { file: { ...doc.file, url: '/barco-dos.pdf' } },
    { hash: 'hash-dos' }, { ocr: { ...doc.ocr, matricula: 'NUEVA-MATRICULA' } },
  ]) {
    assert.notEqual(getNauticalOcrSignature({ ...docs, embarcacion: { ...doc, ...change } }), signature);
  }
});

test('reemplazar documento OCR actualiza campos no editados y conserva ediciones y borrados manuales', () => {
  const prevDocs = { embarcacion: { ...patente, status: 'done', hash: 'barco-viejo' } };
  const prevSignature = getNauticalOcrSignature(prevDocs);
  const docs = { embarcacion: { ...licencia, status: 'done', hash: 'nuevo-barco' } };

  // Sin ediciones manuales: reemplaza completamente por el nuevo documento
  const untouched = Object.freeze(extractEmbarcacionFromOcrDocs(prevDocs, referenceDate));
  const fullReplace = syncEmbarcacionFromOcr(untouched, docs, prevSignature, referenceDate);
  assert.equal(fullReplace.changed, true);
  assert.equal(fullReplace.ocrSignature, getNauticalOcrSignature(docs));
  assert.deepEqual(fullReplace.embarcacion, extractEmbarcacionFromOcrDocs(docs, referenceDate));
  assert.equal(fullReplace.embarcacion.nombre, 'LA CONSOLATA');
  assert.equal(fullReplace.embarcacion.marca, undefined);
  assert.equal(fullReplace.embarcacion.ano, undefined);

  // Con ediciones y borrados manuales: conserva lo editado/borrado y actualiza lo no editado
  const edited = Object.freeze({
    ...extractEmbarcacionFromOcrDocs(prevDocs, referenceDate),
    nombre: 'NOMBRE EDITADO MANUAL',
    matricula: '',
    motores: '2x250HP',
  });
  const mergedReplace = syncEmbarcacionFromOcr(edited, docs, prevSignature, referenceDate);
  assert.equal(mergedReplace.changed, true);
  assert.equal(mergedReplace.ocrSignature, getNauticalOcrSignature(docs));
  assert.equal(mergedReplace.embarcacion.nombre, 'NOMBRE EDITADO MANUAL');
  assert.equal(mergedReplace.embarcacion.matricula, '');
  assert.equal(mergedReplace.embarcacion.motores, '2x250HP');
  assert.equal(mergedReplace.embarcacion.tipo, 'Motor');
  assert.equal(mergedReplace.embarcacion.uso, 'Transporte de Pasajeros');
  assert.equal(mergedReplace.embarcacion.puerto, 'CIUDAD GUAYANA');
  assert.equal(mergedReplace.embarcacion.arqueoBruto, '2.50');
  assert.equal(mergedReplace.embarcacion.arqueoNeto, '0.62');
  assert.equal(mergedReplace.embarcacion.marca, undefined);
  assert.equal(mergedReplace.embarcacion.ano, undefined);
  assert.equal(mergedReplace.embarcacion.navegacion, DEFAULT_AREA_NAVEGACION);
  assert.equal(edited.nombre, 'NOMBRE EDITADO MANUAL');
});

test('la misma firma rellena campos vírgenes y conserva ediciones y borrados manuales', () => {
  const docs = { embarcacion: { ...patente, status: 'done' }, renave: { ...renave, status: 'done' } };
  const signature = getNauticalOcrSignature(docs);
  const current = { nombre: 'CORREGIDO MANUALMENTE', matricula: '', tipo: 'Yate' };
  const result = syncEmbarcacionFromOcr(current, docs, signature, referenceDate);
  assert.equal(result.changed, true);
  assert.equal(result.embarcacion.nombre, current.nombre);
  assert.equal(result.embarcacion.matricula, '');
  assert.equal(result.embarcacion.tipo, 'Yate');
  assert.equal(result.embarcacion.serial, '9165190');
  const repeated = syncEmbarcacionFromOcr(result.embarcacion, docs, signature, referenceDate);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.embarcacion, result.embarcacion);
});

test('syncEmbarcacionFromOcr sin OCR elimina campos OCR, conserva ediciones manuales y respeta carga manual sin firma previa', () => {
  const docs = { embarcacion: { ...patente, status: 'done' } };
  const signature = getNauticalOcrSignature(docs);
  const fromOcr = extractEmbarcacionFromOcrDocs(docs, referenceDate);

  // Sin ediciones manuales vuelve a { navegacion: 'Aguas Venezolanas' }
  const clearedAll = syncEmbarcacionFromOcr(fromOcr, {}, signature, referenceDate);
  assert.equal(clearedAll.changed, true);
  assert.equal(clearedAll.ocrSignature, '');
  assert.deepEqual(clearedAll.embarcacion, { navegacion: DEFAULT_AREA_NAVEGACION });

  // Con ediciones y borrados manuales solo elimina campos intactos del OCR anterior
  const withManualEdits = {
    ...fromOcr,
    nombre: 'BARCO EDITADO',
    matricula: '',
    motores: '2x300HP',
  };
  const clearedPartial = syncEmbarcacionFromOcr(withManualEdits, {}, signature, referenceDate);
  assert.equal(clearedPartial.changed, true);
  assert.equal(clearedPartial.ocrSignature, '');
  assert.deepEqual(clearedPartial.embarcacion, {
    nombre: 'BARCO EDITADO',
    matricula: '',
    motores: '2x300HP',
    navegacion: DEFAULT_AREA_NAVEGACION,
  });

  const alreadyEmpty = syncEmbarcacionFromOcr({ navegacion: DEFAULT_AREA_NAVEGACION }, {}, signature, referenceDate);
  assert.equal(alreadyEmpty.changed, false);
  assert.equal(alreadyEmpty.ocrSignature, '');

  const manualOnly = syncEmbarcacionFromOcr(withManualEdits, {}, '', referenceDate);
  assert.equal(manualOnly.changed, false);
  assert.equal(manualOnly.embarcacion, withManualEdits);
  assert.equal(manualOnly.ocrSignature, '');
});

test('syncEmbarcacionFromOcr al retomar sesión (firma previa vacía) hace merge y preserva campos manuales', () => {
  const docs = { embarcacion: { ...patente, status: 'done' }, renave: { ...renave, status: 'done' } };
  const current = {
    motores: '2x Yamaha 250HP',
    puerto: 'HIGUEROTE',
    matricula: 'MANUAL-001',
  };
  const result = syncEmbarcacionFromOcr(current, docs, '', referenceDate);
  assert.equal(result.changed, true);
  assert.equal(result.ocrSignature, getNauticalOcrSignature(docs));
  assert.equal(result.embarcacion.motores, '2x Yamaha 250HP');
  assert.equal(result.embarcacion.puerto, 'HIGUEROTE');
  assert.equal(result.embarcacion.matricula, 'MANUAL-001');
  assert.equal(result.embarcacion.nombre, 'ANGEL FALLS');
  assert.equal(result.embarcacion.serial, '9165190');
  assert.equal(result.embarcacion.navegacion, DEFAULT_AREA_NAVEGACION);
});

test('syncEmbarcacionFromOcr al agregar documento complementario hace merge y preserva ediciones manuales', () => {
  const firstDocs = { embarcacion: { ...patente, status: 'done', hash: 'h-patente' } };
  const firstSig = getNauticalOcrSignature(firstDocs);
  const editedAfterFirst = {
    ...extractEmbarcacionFromOcrDocs(firstDocs, referenceDate),
    nombre: 'ANGEL FALLS EDITADO',
    motores: 'Caterpillar 500HP',
    puerto: 'PUERTO LA CRUZ',
  };
  const secondDocs = {
    ...firstDocs,
    renave: { ...renave, status: 'done', hash: 'h-renave' },
  };
  const result = syncEmbarcacionFromOcr(editedAfterFirst, secondDocs, firstSig, referenceDate);
  assert.equal(result.changed, true);
  assert.equal(result.ocrSignature, getNauticalOcrSignature(secondDocs));
  assert.equal(result.embarcacion.nombre, 'ANGEL FALLS EDITADO');
  assert.equal(result.embarcacion.motores, 'Caterpillar 500HP');
  assert.equal(result.embarcacion.puerto, 'PUERTO LA CRUZ');
  assert.equal(result.embarcacion.serial, '9165190');
  assert.equal(result.embarcacion.arqueoNeto, '23950');
  assert.equal(result.embarcacion.adquisicion, '2025-10-02');
});

test('resolveIsEmbarcaciones detecta Embarcaciones síncronamente desde token o URL antes de metadataCanal', t => {
  const makeJwt = (metadata) => {
    const payload = Buffer.from(JSON.stringify({ metadata })).toString('base64url');
    return `eyJhbGciOiJIUzI1NiJ9.${payload}.sig`;
  };
  const storage = new Map();
  const session = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  const embToken = makeJwt({ cproducto: 'EMB' });
  const hogarToken = makeJwt({ cproducto: '89' });
  const location = new URL(`http://localhost:5182/?product=patrimoniales&nexus_token=${embToken}`);
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });
  t.after(() => {
    delete globalThis.window;
    if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
    else delete globalThis.sessionStorage;
  });

  // Sin metadataCanal todavía en el store, el token de la URL resuelve EMB en el primer render
  assert.equal(resolveIsEmbarcaciones(null), true);
  // Si metadataCanal ya trae explícitamente otro producto, prevalece sobre storage
  assert.equal(resolveIsEmbarcaciones({ cproducto: '89' }), false);
  // Si la URL trae token de Hogar, reemplaza el storage y resuelve false
  location.searchParams.set('nexus_token', hogarToken);
  assert.equal(resolveIsEmbarcaciones(null), false);
});

test('hasConfirmedNonEmbarcacionMetadata evita borrar datos náuticos si falta metadata y confirma otros productos', t => {
  const storage = new Map();
  const session = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
  };
  const location = new URL('http://localhost:5182/?product=patrimoniales');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { location } });
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: session });
  t.after(() => {
    delete globalThis.window;
    if (previousStorage) Object.defineProperty(globalThis, 'sessionStorage', previousStorage);
    else delete globalThis.sessionStorage;
  });

  // Falta metadata explícita de producto -> false
  for (const meta of [null, undefined, {}, { canal: 'web' }, { cproducto: '  ', xform: '', cramo: 0 }, { cramo: 'abc' }]) {
    assert.equal(hasConfirmedNonEmbarcacionMetadata(meta), false);
  }
  // Producto EMB / embarcacion -> false
  for (const meta of [{ cproducto: 'EMB' }, { cproducto: ' emb ' }, { xform: 'FormEmbarcaciones' }]) {
    assert.equal(hasConfirmedNonEmbarcacionMetadata(meta), false);
  }
  // Metadata explícita de otro producto -> true
  for (const meta of [{ cproducto: '89' }, { xform: 'hogar' }, { cramo: 28 }, { cramo: '28' }]) {
    assert.equal(hasConfirmedNonEmbarcacionMetadata(meta), true);
  }
  // cramo en URL confirma otro producto si no hay metadataCanal
  location.searchParams.set('cramo', '28');
  assert.equal(hasConfirmedNonEmbarcacionMetadata(null), true);
  // Si metadataCanal sí es EMB, prevalece y retorna false
  assert.equal(hasConfirmedNonEmbarcacionMetadata({ cproducto: 'EMB' }), false);
});

test('valida todos los obligatorios con trim y permite opcionales vacíos', () => {
  const required = ['nombre', 'tipo', 'materialCasco', 'ano', 'matricula', 'uso'];
  assert.deepEqual(Object.keys(validateEmbarcacion({}, referenceDate)), required);
  for (const key of required) {
    const errors = validateEmbarcacion({ ...validEmbarcacion, [key]: '   ' }, referenceDate);
    assert.ok(errors[key]);
    assert.equal(Object.keys(errors).length, 1);
  }
  assert.deepEqual(validateEmbarcacion({ ...validEmbarcacion, adquisicion: '', arqueoBruto: ' ', arqueoNeto: '' }, referenceDate), {});
});

test('antigüedad máxima de 20 años en validación y conservación de año OCR para alertar', () => {
  assert.equal(EMBARCACION_MAX_ANTIGUEDAD, 20);
  for (const ano of ['2006', '2020', '2026']) {
    assert.equal(extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { ano } } }, referenceDate).ano, ano);
    assert.deepEqual(validateEmbarcacion({ ...validEmbarcacion, ano }, referenceDate), {});
  }
  for (const ano of ['1900', '1997', '2005']) {
    assert.equal(extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { ano } } }, referenceDate).ano, ano);
    assert.match(validateEmbarcacion({ ...validEmbarcacion, ano }, referenceDate).ano, /20 años.*2006/);
  }
  for (const ano of ['1899', '2027', '2100', '2026.5', 'abc', '026']) {
    assert.equal(extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { ano } } }, referenceDate).ano, undefined);
    assert.ok(validateEmbarcacion({ ...validEmbarcacion, ano }, referenceDate).ano);
  }
});

test('materialCasco restringe Recreo a Fibra de Vidrio, permite 4 en Comercial y normaliza desde OCR', () => {
  assert.deepEqual(MATERIALES_CASCO_RECREO, ['Fibra de Vidrio']);
  assert.deepEqual(MATERIALES_CASCO_COMERCIAL, ['Fibra de Vidrio', 'Aluminio', 'Acero', 'Madera']);
  assert.equal(isUsoRecreo('Recreo y Deportivas'), true);
  assert.equal(isUsoRecreo('Transporte de Carga'), false);
  assert.deepEqual(getAllowedMaterialesCasco('Recreo y Deportivas'), ['Fibra de Vidrio']);
  assert.deepEqual(getAllowedMaterialesCasco('Transporte de Carga'), ['Fibra de Vidrio', 'Aluminio', 'Acero', 'Madera']);
  assert.deepEqual(getAllowedMaterialesCasco(''), ['Fibra de Vidrio', 'Aluminio', 'Acero', 'Madera']);

  assert.equal(normalizeMaterialCasco('fibra de vidrio'), 'Fibra de Vidrio');
  assert.equal(normalizeMaterialCasco('FIBRA'), 'Fibra de Vidrio');
  assert.equal(normalizeMaterialCasco('aluminio'), 'Aluminio');
  assert.equal(normalizeMaterialCasco('Acero Naval'), 'Acero');
  assert.equal(normalizeMaterialCasco('MADERA'), 'Madera');
  assert.equal(normalizeMaterialCasco('N/T'), '');
  assert.equal(normalizeMaterialCasco('compuesto'), '');

  assert.deepEqual(
    validateEmbarcacion({ ...validEmbarcacion, uso: 'Recreo y Deportivas', materialCasco: 'Fibra de Vidrio' }, referenceDate),
    {},
  );
  for (const materialCasco of ['Madera', 'Acero', 'Aluminio']) {
    assert.equal(
      validateEmbarcacion({ ...validEmbarcacion, uso: 'Recreo y Deportivas', materialCasco }, referenceDate).materialCasco,
      'Para uso Recreo y Deportivas el material de casco permitido es Fibra de Vidrio.',
    );
  }
  for (const uso of ['Transporte de Carga', 'Transporte de Pasajeros']) {
    for (const materialCasco of MATERIALES_CASCO_COMERCIAL) {
      assert.deepEqual(validateEmbarcacion({ ...validEmbarcacion, uso, materialCasco }, referenceDate), {});
    }
  }
  assert.ok(validateEmbarcacion({ ...validEmbarcacion, materialCasco: 'Otro' }, referenceDate).materialCasco);

  assert.equal(
    extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { uso: 'CARGA', materialCasco: 'acero' } } }, referenceDate).materialCasco,
    'Acero',
  );
  assert.equal(
    extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { uso: 'RECREO', materialCasco: 'fibra' } } }, referenceDate).materialCasco,
    'Fibra de Vidrio',
  );
  assert.equal(
    extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { uso: 'RECREO', materialCasco: 'Madera' } } }, referenceDate).materialCasco,
    '',
  );
});

test('navegacion siempre queda fija en Aguas Venezolanas frente a OCR o estado previo y xdescrip1 incluye Material de casco', () => {
  assert.equal(DEFAULT_AREA_NAVEGACION, 'Aguas Venezolanas');
  assert.equal(
    extractEmbarcacionFromOcrDocs({ embarcacion: { ocr: { nombreEmbarcacion: 'ORINOCO' } } }, referenceDate).navegacion,
    'Aguas Venezolanas',
  );
  assert.equal(
    extractEmbarcacionFromOcrDocs({
      embarcacion: { ocr: { nombreEmbarcacion: 'ORINOCO' } },
      navegabilidad: { ocr: { areaNavegacion: 'Caribe' } },
    }, referenceDate).navegacion,
    'Aguas Venezolanas',
  );
  assert.equal(
    extractEmbarcacionFromOcrDocs({
      navegabilidad: { ocr: { areaNavegacion: 'Internacional' } },
    }, referenceDate).navegacion,
    'Aguas Venezolanas',
  );
  assert.equal(
    mergeEmbarcacionFromOcr({ navegacion: '' }, { embarcacion: licencia }, referenceDate).navegacion,
    'Aguas Venezolanas',
  );
  assert.equal(
    mergeEmbarcacionFromOcr({ navegacion: 'Caribe' }, { embarcacion: licencia }, referenceDate).navegacion,
    'Aguas Venezolanas',
  );
  assert.equal(
    mergeEmbarcacionFromOcr(
      { navegacion: 'Internacional' },
      { embarcacion: licencia, navegabilidad: { ocr: { areaNavegacion: 'Caribe' } } },
      referenceDate,
    ).navegacion,
    'Aguas Venezolanas',
  );
  const alreadyFixed = { nombre: 'ORINOCO', navegacion: DEFAULT_AREA_NAVEGACION };
  assert.equal(mergeEmbarcacionFromOcr(alreadyFixed, {}, referenceDate), alreadyFixed);

  const summary = buildEmbarcacionDescripciones({
    ...validEmbarcacion,
    materialCasco: 'Aluminio',
    nacionalidad: 'Venezolana',
  });
  assert.match(summary.xdescrip1, /Material de casco: Aluminio/);
  assert.ok(summary.xdescrip1.length <= 250);
});

test('adquisición OCR y manual rechazan futuras, formato incorrecto y fechas imposibles', () => {
  assert.equal(todayYmd(referenceDate), '2026-12-11');
  for (const adquisicion of ['2026-12-11', '2025-10-02', '2024-02-29']) {
    const docs = { renave: { ocr: { fechaAdquisicion: adquisicion } } };
    assert.equal(extractEmbarcacionFromOcrDocs(docs, referenceDate).adquisicion, adquisicion);
    assert.deepEqual(validateEmbarcacion({ ...validEmbarcacion, adquisicion }, referenceDate), {});
  }
  for (const adquisicion of ['2026-12-12', '2027-01-01', '2025-02-29', '2026-02-31', '2026-2-01']) {
    const docs = { renave: { ocr: { fechaAdquisicion: adquisicion } } };
    assert.equal(extractEmbarcacionFromOcrDocs(docs, referenceDate).adquisicion, undefined);
    assert.ok(validateEmbarcacion({ ...validEmbarcacion, adquisicion }, referenceDate).adquisicion);
  }
});

test('rechaza arqueos negativos o no numéricos y acepta cero y decimales', () => {
  for (const key of ['arqueoBruto', 'arqueoNeto']) {
    for (const value of ['0', '2.50', '37709', '.5']) {
      assert.deepEqual(validateEmbarcacion({ ...validEmbarcacion, [key]: value }, referenceDate), {});
    }
    for (const value of ['-1', '-0.5', 'abc', 'Infinity', 'NaN', '1,2,3', '0x10']) {
      assert.ok(validateEmbarcacion({ ...validEmbarcacion, [key]: value }, referenceDate)[key]);
    }
  }
});

test('aplica el máximo de 250 caracteres en los cuatro grupos', () => {
  for (const key of ['nombre', 'marca', 'motores', 'navegacion']) {
    const errors = validateEmbarcacion({ ...validEmbarcacion, [key]: 'X'.repeat(251) }, referenceDate);
    assert.ok(Object.values(errors).some(message => message.includes('250')));
  }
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
  const ocrData = {
    embarcacion: patente.ocr,
    renave: renave.ocr,
    navegabilidad: { areaNavegacion: 'Caribe' },
    acta_constitutiva: { razonSocial: 'NAVIERA DEL SUR C.A.' },
    cedula_rep_legal: { nombre: 'ANA', apellido: 'PEREZ', identificacion: '12345678', tipoDoc: 'V' },
  };
  const documentHashes = {
    embarcacion: 'hash-patente',
    renave: 'hash-renave',
    navegabilidad: 'hash-certificado',
    acta_constitutiva: 'hash-acta',
    cedula_rep_legal: 'hash-rep-legal',
  };
  storage.set('exelixi_ocr_handoff', JSON.stringify({
    productId: 'patrimoniales', metadataCanal: { xform: 'embarcaciones' }, ocrData, documentHashes,
  }));
  assert.ok(applyExelixiOcrHandoff(initial));
  const local = useWizardStore.getState();
  assert.ok(isEmbarcacionesMetadata(local.metadataCanal));
  for (const [slot, ocr] of Object.entries(ocrData)) {
    assert.equal(local.documents[slot].status, 'done');
    assert.deepEqual(local.documents[slot].ocr, ocr);
    assert.equal(local.documents[slot].hash, documentHashes[slot]);
  }
  location.searchParams.set('sid', 'sesion-de-prueba');
  local.setDocState('embarcacion', { status: 'done', ocr: licencia.ocr, hash: 'hash-licencia' });
  assert.ok(applyExelixiOcrHandoff(local));
  assert.equal(useWizardStore.getState().documents.embarcacion.hash, 'hash-licencia');
  assert.equal(extractEmbarcacionFromOcrDocs(useWizardStore.getState().documents).nombre, 'LA CONSOLATA');
});
