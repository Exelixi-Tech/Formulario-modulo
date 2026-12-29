import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true, include: [] },
});
after(() => vite.close());

const E = await vite.ssrLoadModule('/src/empresa/empresa.ts');
const P = await vite.ssrLoadModule('/src/empresa/EmpresaProvider.tsx');

const API = 'https://nexusqa.exelixitech.com/nexus-api';
const LOGO = '/api/access/marca/14/logo?v=3';

test('empresa 7 se ve como siempre (La Mundial, assets locales)', () => {
  const e = E.resolverEmpresa({ id: 7, nombre: 'Otro nombre' }, { logoUrl: LOGO, colorPrincipal: '#112233' }, API);
  assert.equal(e.esPrincipal, true);
  assert.equal(e.nombre, 'La Mundial');
  assert.equal(e.nombreLargo, 'La Mundial de Seguros');
  assert.equal(e.logo, null);
  assert.equal(e.colorPrincipal, null);
});

test('sin verify o modos dev/bypass (id 0) usan la empresa principal', () => {
  assert.equal(E.resolverEmpresa(null, null).esPrincipal, true);
  assert.equal(E.resolverEmpresa(undefined, undefined).esPrincipal, true);
  const dev = E.resolverEmpresa({ id: 0, nombre: 'La Mundial de Seguros' }, null, API);
  assert.equal(dev.esPrincipal, true);
  assert.equal(dev.nombreLargo, 'La Mundial de Seguros');
});

test('empresa 14 Demo con logo: nombre y logo de Nexus', () => {
  const e = E.resolverEmpresa({ id: 14, nombre: ' Demo ' }, { logoUrl: LOGO, colorPrincipal: '#0A7C66' }, API);
  assert.equal(e.esPrincipal, false);
  assert.equal(e.nombre, 'Demo');
  assert.equal(e.logo, `${API}/api/access/marca/14/logo?v=3`);
  assert.equal(e.colorPrincipal, '#0A7C66');
  assert.equal(E.tituloPagina(e), 'Demo · Formulario de Suscripción');
});

test('empresa 14 sin logo: logo null y color inválido se descarta', () => {
  const e = E.resolverEmpresa({ id: 14, nombre: 'Demo' }, { logoUrl: null, colorPrincipal: 'rojo' }, API);
  assert.equal(e.logo, null);
  assert.equal(e.colorPrincipal, null);
  assert.equal(E.inicialEmpresa(e.nombre), 'D');
});

test('empresa sin nombre: «La aseguradora», nunca La Mundial', () => {
  const e = E.resolverEmpresa({ id: 14, nombre: '  ' }, null, API);
  assert.equal(e.nombre, 'La aseguradora');
  assert.ok(!/mundial/i.test(JSON.stringify(e)));
});

test('urlLogoNexus respeta URLs absolutas y barras', () => {
  assert.equal(E.urlLogoNexus(`${API}/`, '/x/y'), `${API}/x/y`);
  assert.equal(E.urlLogoNexus(API, 'https://cdn/x.png'), 'https://cdn/x.png');
  assert.equal(E.urlLogoNexus(API, null), null);
});

const render = (provider) => renderToStaticMarkup(provider);
const Nombre = () => h('b', null, P.useEmpresa().nombre);

test('provider: empresa 14 con logo muestra imagen de Nexus y no La Mundial', () => {
  const html = render(h(P.EmpresaProvider, { empresa: { id: 14, nombre: 'Demo' }, marca: { logoUrl: LOGO }, nexusApiUrl: API },
    h(P.LogoEmpresa, { variante: 'sidebar' }), h(Nombre)));
  assert.match(html, /src="https:\/\/nexusqa\.exelixitech\.com\/nexus-api\/api\/access\/marca\/14\/logo\?v=3"/);
  assert.match(html, /alt="Demo"/);
  assert.ok(!/mundial/i.test(html));
});

test('provider: empresa 14 sin logo muestra el nombre como texto', () => {
  const html = render(h(P.EmpresaProvider, { empresa: { id: 14, nombre: 'Demo' }, marca: null, nexusApiUrl: API },
    h(P.LogoEmpresa, { variante: 'isotipo' })));
  assert.match(html, /<span[^>]*aria-label="Demo"[^>]*>Demo<\/span>/);
  assert.ok(!/<img/.test(html));
});

test('provider: empresa 7 y sin provider usan los logos locales de La Mundial', () => {
  for (const html of [
    render(h(P.EmpresaProvider, { empresa: { id: 7, nombre: 'La Mundial de Seguros' }, marca: { logoUrl: LOGO }, nexusApiUrl: API }, h(P.LogoEmpresa, { variante: 'sidebar' }))),
    render(h(P.LogoEmpresa, { variante: 'sidebar' })),
  ]) {
    assert.match(html, /logo-lamundial-sidebar\.png/);
    assert.match(html, /alt="La Mundial de Seguros"/);
  }
  assert.match(render(h(P.LogoEmpresa, { variante: 'isotipo' })), /logo-isotipo-transparente\.png/);
});
