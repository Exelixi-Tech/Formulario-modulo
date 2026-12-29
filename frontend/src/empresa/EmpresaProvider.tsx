import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import {
  EMPRESA_POR_DEFECTO, colorFavicon, descripcionPagina, inicialEmpresa, nombreAppPagina,
  resolverEmpresa, tituloPagina, type Empresa, type EmpresaNexus, type MarcaNexus,
} from './empresa';
import { publicAsset } from '../lib/app-base';

const EmpresaCtx = createContext<Empresa>(EMPRESA_POR_DEFECTO);

/** Empresa actual (nombre, logo). Sin provider (p. ej. /config o sin Nexus en desarrollo): La Mundial. */
export const useEmpresa = () => useContext(EmpresaCtx);

function fijarIcono(href: string) {
  document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"], link[rel="manifest"]').forEach((l) => l.remove());
  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = href;
  document.head.appendChild(link);
}

function faviconInicial(e: Empresa): string | null {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = colorFavicon(e);
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 38px Poppins, "Segoe UI", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(inicialEmpresa(e.nombre), 32, 35);
  try { return canvas.toDataURL('image/png'); } catch { return null; }
}

function fijarMeta(nombre: string, contenido: string) {
  document.querySelector(`meta[name="${nombre}"]`)?.setAttribute('content', contenido);
}

/** Reescribe la cabecera del HTML (que trae La Mundial) para otra empresa. La principal queda como está. */
function aplicarCabecera(e: Empresa) {
  if (e.esPrincipal) return;
  document.title = tituloPagina(e);
  fijarMeta('description', descripcionPagina(e));
  fijarMeta('apple-mobile-web-app-title', nombreAppPagina(e));
  fijarMeta('application-name', e.nombreLargo);
  if (e.colorPrincipal) fijarMeta('theme-color', e.colorPrincipal);
  const icono = e.logo ?? faviconInicial(e);
  if (icono) fijarIcono(icono);
}

export function EmpresaProvider({ empresa, marca, nexusApiUrl = '', children }: {
  empresa?: EmpresaNexus | null; marca?: MarcaNexus | null; nexusApiUrl?: string; children: ReactNode;
}) {
  const id = empresa?.id;
  const nombre = empresa?.nombre;
  const logoUrl = marca?.logoUrl;
  const color = marca?.colorPrincipal;
  const valor = useMemo(
    () => resolverEmpresa(id == null ? null : { id, nombre }, { logoUrl, colorPrincipal: color }, nexusApiUrl),
    [id, nombre, logoUrl, color, nexusApiUrl],
  );
  useEffect(() => { aplicarCabecera(valor); }, [valor]);
  return <EmpresaCtx.Provider value={valor}>{children}</EmpresaCtx.Provider>;
}

/**
 * Logo de la empresa. `variante`: 'sidebar' (logo horizontal) o 'isotipo' (símbolo).
 * La principal usa sus assets locales de siempre; las demás su logo de Nexus o, sin logo, su nombre en texto.
 */
export function LogoEmpresa({ variante, className, style, textClassName }: {
  variante: 'sidebar' | 'isotipo'; className?: string; style?: React.CSSProperties; textClassName?: string;
}) {
  const empresa = useEmpresa();
  if (empresa.esPrincipal) {
    const src = variante === 'sidebar' ? 'logo-lamundial-sidebar.png' : 'logo-isotipo-transparente.png';
    return <img src={publicAsset(src)} alt={empresa.nombreLargo} className={className} style={style} draggable={false} />;
  }
  if (empresa.logo) {
    return <img src={empresa.logo} alt={empresa.nombreLargo} className={className} style={style} draggable={false} />;
  }
  return <span role="img" aria-label={empresa.nombreLargo} className={textClassName ?? 'font-wordmark text-xl text-white text-center leading-tight'}>{empresa.nombre}</span>;
}
