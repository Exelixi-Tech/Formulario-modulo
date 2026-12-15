/**
 * Se corre con: node --test frontend/src/lib/compra-venta.test.ts
 * iTop R-095526: el comprador del documento de compra-venta es el titular propuesto. Datos ficticios.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import { compradorDesdeCompraVenta } from './compra-venta.ts';

test('comprador con la forma de una persona del flujo', () => {
  assert.deepEqual(
    compradorDesdeCompraVenta({
      nombreComprador: ' Pedro Luis ',
      apellidoComprador: 'Ficticio',
      identificacionComprador: 'V-20.111.222',
      tipoDocComprador: 'e',
    }),
    { identificacion: '20111222', tipoDoc: 'E', nombre: 'Pedro Luis', apellido: 'Ficticio', fechaNac: '' },
  );
});

test('sin identificación del comprador no hay comprador; tipo desconocido → V', () => {
  assert.equal(compradorDesdeCompraVenta({ nombreComprador: 'Pedro' }), null);
  assert.equal(compradorDesdeCompraVenta(null), null);
  assert.equal(compradorDesdeCompraVenta({ identificacionComprador: '20111222', tipoDocComprador: 'X' })?.tipoDoc, 'V');
});
