/**
 * Empresa (aseguradora) que usa el módulo: nombre y logo salen del nexus_token (verify de Nexus).
 * Funciones puras, sin React: las pruebas y el provider comparten esta resolución.
 *
 * Empresa principal = La Mundial (id 7): se ve exactamente como siempre, con sus logos locales.
 * Cualquier otra empresa muestra su nombre y su logo de Nexus; nunca el de La Mundial.
 */

export const EMPRESA_PRINCIPAL_ID = 7;
export const NOMBRE_PRINCIPAL = 'La Mundial';
export const NOMBRE_PRINCIPAL_LARGO = 'La Mundial de Seguros';
/** Respaldo si Nexus devolviera una empresa sin nombre: nunca se muestra «La Mundial» a otra empresa. */
export const NOMBRE_GENERICO = 'La aseguradora';
const COLOR_NAVY = '#0F1A5A';

export interface EmpresaNexus { id: number; nombre?: string | null }
export interface MarcaNexus { colorPrincipal?: string | null; logoUrl?: string | null; version?: number }

export interface Empresa {
  id: number;
  /** Nombre corto para los textos: «La Mundial» para la empresa 7; el de Nexus para las demás. */
  nombre: string;
  /** Nombre completo para título de pestaña y textos alternativos. */
  nombreLargo: string;
  esPrincipal: boolean;
  /** Logo de Nexus (URL absoluta) o null: sin logo se muestra el nombre como texto. La principal usa sus assets locales. */
  logo: string | null;
  colorPrincipal: string | null;
}

export const EMPRESA_POR_DEFECTO: Empresa = {
  id: EMPRESA_PRINCIPAL_ID,
  nombre: NOMBRE_PRINCIPAL,
  nombreLargo: NOMBRE_PRINCIPAL_LARGO,
  esPrincipal: true,
  logo: null,
  colorPrincipal: null,
};

const COLOR = /^#[0-9a-f]{6}$/i;

/** URL absoluta del logo de Nexus: la ruta de verify es relativa a nexus-api (`/api/access/marca/:id/logo?v=`). */
export function urlLogoNexus(nexusApiUrl: string, logoUrl: string | null | undefined): string | null {
  if (!logoUrl) return null;
  if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
  return `${nexusApiUrl.replace(/\/+$/, '')}/${logoUrl.replace(/^\/+/, '')}`;
}

/** Sin empresa, empresa 7 o empresas falsas de los modos dev/bypass (id 0): La Mundial de siempre. */
export function resolverEmpresa(
  empresa: EmpresaNexus | null | undefined,
  marca: MarcaNexus | null | undefined,
  nexusApiUrl = '',
): Empresa {
  if (!empresa || !empresa.id || empresa.id === EMPRESA_PRINCIPAL_ID) return EMPRESA_POR_DEFECTO;
  const nombre = empresa.nombre?.trim() || NOMBRE_GENERICO;
  return {
    id: empresa.id,
    nombre,
    nombreLargo: nombre,
    esPrincipal: false,
    logo: urlLogoNexus(nexusApiUrl, marca?.logoUrl),
    colorPrincipal: marca?.colorPrincipal && COLOR.test(marca.colorPrincipal) ? marca.colorPrincipal : null,
  };
}

export const tituloPagina = (e: Empresa) => `${e.nombreLargo} · Formulario de Suscripción`;
export const descripcionPagina = (e: Empresa) => `Formulario de suscripción digital — ${e.nombreLargo}.`;
export const nombreAppPagina = (e: Empresa) => e.nombre;

/** Favicon de respaldo para una empresa sin logo: su inicial sobre el color de marca (o el navy actual). */
export function inicialEmpresa(nombre: string): string {
  return (nombre.trim().match(/[\p{L}\p{N}]/u)?.[0] || '•').toUpperCase();
}

export const colorFavicon = (e: Empresa) => e.colorPrincipal ?? COLOR_NAVY;
