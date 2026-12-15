/** Se corre con: node --test server/src/services/bfConsultaRespaldo.test.js */
const test = require('node:test');
const assert = require('node:assert/strict');
const { consultaBfPorPropietario, cidEmpresa } = require('./bfConsultaRespaldo');

const sis = (filas) => {
  const pedidos = [];
  return { pedidos, buscar: async (cid) => { pedidos.push(cid); return filas[cid] ?? null; } };
};
const BF = { cid: 'V-19•••423', tipo: 'N', nombre: 'ANA' };

test('empresa con BF: lo informa con el documento enmascarado', async () => {
  const s = sis({ 495628103: { ipersona: 'J', cci_rif: 495628103, cid: 'J-495628103 ', cliente: 'EMPRESA', cbenefenj: 1, beneficiario_final_actual: BF } });
  const r = await consultaBfPorPropietario({ tipo_cedula: 'J', rif: '495628103' }, s.buscar);
  assert.equal(r.tiene_bf, true);
  assert.deepEqual(r.beneficiario_final, BF);
  assert.equal(r.cid, 'J-495628103');
});

test('empresa sin BF y ceros a la izquierda', async () => {
  const s = sis({ 846448: { ipersona: 'J', cci_rif: 846448, cbenefenj: 0 } });
  const r = await consultaBfPorPropietario({ tipo_cedula: 'J', rif: '000846448' }, s.buscar);
  assert.equal(r.tiene_bf, false);
  assert.deepEqual(s.pedidos, ['846448']);
});

test('empresa encontrada por RIF con guion: pregunta el BF por su cci_rif', async () => {
  const s = sis({ 'J-30148547-5': { ipersona: 'J', cci_rif: 30148547 }, 30148547: { ipersona: 'J', cci_rif: 30148547, cbenefenj: 1, beneficiario_final_actual: BF } });
  assert.equal((await consultaBfPorPropietario({ tipo_cedula: 'J', rif: '301485475' }, s.buscar)).tiene_bf, true);
  assert.deepEqual(s.pedidos, ['301485475', 'J-30148547-5', '30148547']);
});

test('sin el dato del BF responde null (no sé), nunca «no tiene»', async () => {
  const s = sis({ 'J-00084644-8': { ipersona: 'J', cci_rif: 0 } });
  assert.equal(await consultaBfPorPropietario({ tipo_cedula: 'J', rif: '000846448' }, s.buscar), null);
  assert.equal(await consultaBfPorPropietario({ tipo_cedula: 'J', rif: '' }, s.buscar), null);
});

test('persona: existe por cédula exacta; un cid parecido de otro cliente no vale', async () => {
  const s = sis({ 19587423: { ipersona: 'N', cci_rif: 19587423, xnombre: 'ANA', xapellido: 'PEREZ', cbenefenj: 0 }, 123456: { ipersona: 'J', cci_rif: 999, cbenefenj: 0 } });
  const r = await consultaBfPorPropietario({ tipo_cedula: 'V', rif: '19587423' }, s.buscar);
  assert.equal(r.existe, true);
  assert.equal(r.nombre, 'ANA PEREZ');
  assert.equal(r.tiene_bf, null);
  assert.equal(await consultaBfPorPropietario({ tipo_cedula: 'V', rif: '123456' }, s.buscar), null);
  assert.equal((await consultaBfPorPropietario({ tipo_cedula: 'V', rif: '5' }, s.buscar)).existe, false);
});

test('RIF con guion como Sis2000', () => {
  assert.equal(cidEmpresa('846448'), 'J-00084644-8');
  assert.equal(cidEmpresa('501483925'), 'J-50148392-5');
});
