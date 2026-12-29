import { isEmbarcacionesMetadata, syncEmbarcacionFromOcr } from './lib/embarcacion-ocr'
import { buildEmbarcacionDescripciones } from './features/patrimoniales/EmbarcacionStep'
import { StrictMode, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { FormularioConfigPanel } from './config/FormularioConfigPanel.tsx'
import bridgeReady from './lib/bridge'
import { cargarCotizacionFormulario } from './lib/cotizacion-formulario'
import { NexusGuard, useNexus } from './nexus/NexusGuard'
import { resolveNexusApiUrl } from './nexus/nexus-core'
import { EmpresaProvider } from './empresa/EmpresaProvider'
import { applyExelixiOcrHandoff } from './lib/exelixi-catalog'
import { applyOcrPersonRolesFromDocuments } from './lib/ocr-person-roles'
import { applyFuneralOcrCedulas } from './lib/funeral-ocr-apply'
import { isCotizadorFlow } from './lib/cotizador-flow'
import { applyExelixiBranding } from './lib/exelixi-branding'
import { useWizardStore } from './store/wizardStore'
import { isFunerario, isPatrimoniales, isRcv, usesFuneralStep } from './lib/product'
import { applyMetadataFromNexusToken, getNexusTokenFromUrl } from './lib/nexus-token-client'
import { mergeMarketplaceActorMetadata, rememberMarketplaceActorFromToken } from './lib/sso-metadata'
import {
  hydrateTarjetaHandoff,
  hydrateTarjetaMetadataCanal,
  isTarjetaRcvFlow,
  isTarjetaVolver,
  markTarjetaPublicSession,
} from './lib/rcv-tarjeta-flow'
import { applyWizardStepFromUrl } from './lib/wizard-step'

// Identidad Exélixi (colores + favicon) solo si el flujo activo es el catálogo.
applyExelixiBranding('Formulario');

// Regreso desde Emisión/Pagos por el paso a paso: se restaura lo que el cliente ya llenó.
const tarjetaVolver = isTarjetaVolver() && hydrateTarjetaHandoff();

if (isTarjetaRcvFlow()) {
  markTarjetaPublicSession();
  hydrateTarjetaMetadataCanal();
  if (tarjetaVolver) {
    useWizardStore.getState().setOcrDone(true);
    applyWizardStepFromUrl(useWizardStore.getState().goTo);
  } else {
    useWizardStore.getState().setVehicle({ tipoPlaca: 'nacional', tipoCarnet: 'nacional' });
  }
}

rememberMarketplaceActorFromToken(getNexusTokenFromUrl());

applyMetadataFromNexusToken('nexus_access_token_formulario', (metadata) => {
  const store = useWizardStore.getState();
  store.setMetadataCanal(
    mergeMarketplaceActorMetadata({ ...(store.metadataCanal || {}), ...metadata }),
  );
});

function ExelixiHandoffBootstrap({ children }: { children: ReactNode }) {
  const [bootstrapped, setBootstrapped] = useState(false);
  const nauticalOcrSignature = useRef<string | null>(null);
  useEffect(() => {
    let cancelled = false;

    const runBootstrap = () => {
      const {
        setDocState,
        setTomador,
        setVehicle,
        setOcrDone,
        setDiligencia,
        goTo,
        setSameInsured,
        setAsegurado,
        setHasDriver,
        setConductor,
      } = useWizardStore.getState();

      if (isCotizadorFlow() && isRcv()) {
        setOcrDone(true);
        if (!useWizardStore.getState().vehicle.tipoPlaca) {
          useWizardStore.getState().setVehicle({ tipoPlaca: 'nacional' });
        }
        goTo(3);
        return;
      }

      // Al volver por el paso a paso ya se restauró el estado completo: no reaplicar el OCR.
      if (tarjetaVolver) return;

      const handoffApplied = applyExelixiOcrHandoff({
        setDocState,
        setTomador,
        setVehicle,
        setOcrDone,
        setDiligencia,
        goTo,
        setSameInsured,
        setAsegurado,
        setHasDriver,
        setConductor,
      });

      if (!handoffApplied && isRcv()) {
        const store = useWizardStore.getState();
        const titularFromCarnet = (store as { titularFromCarnet?: boolean }).titularFromCarnet;
        const aseguradoId = String(store.asegurado?.identificacion ?? '').replace(/\D/g, '');
        // Bridge/OCR ya resolvió tomador≠titular — no recalcular (pisaba tipoDoc con lógica vieja).
        const rolesAlreadyHydrated =
          titularFromCarnet === true
          || (store.sameInsured === false && aseguradoId.length >= 6)
          || (store.hasDriver && Boolean(store.conductor?.identificacion));

        const latest = store.documents;
        const hasOcr =
          latest.cedula?.ocr
          || latest.licencia?.ocr
          || latest.certificado?.ocr;
        if (hasOcr && !rolesAlreadyHydrated) {
          applyOcrPersonRolesFromDocuments(latest, {
            setSameInsured,
            setAsegurado,
            setHasDriver,
            setConductor,
            getAsegurado: () => useWizardStore.getState().asegurado,
          });
        }
      }

      if (isFunerario() || usesFuneralStep()) {
        applyFuneralOcrCedulas();
      }
    };

    void (async () => {
      const sid = new URLSearchParams(window.location.search).get('sid');
      if (sid) {
        await bridgeReady;
        if (window.__bridge?.ready) await window.__bridge.ready;
      }
      if (cancelled) return;
      runBootstrap();
      void cargarCotizacionFormulario();
      setBootstrapped(true);
    })();

    return () => { cancelled = true; };
  }, []);
  const documents = useWizardStore(s => s.documents);
  const esEmbarcacion = useWizardStore(s => isEmbarcacionesMetadata(s.metadataCanal));
  useEffect(() => {
    if (!bootstrapped || !esEmbarcacion || !isPatrimoniales()) return;
    const store = useWizardStore.getState();
    const current = store.patrimoniales.embarcacion ?? {};
    let previousSignature = nauticalOcrSignature.current;
    if (previousSignature === null) {
      try {
        previousSignature = sessionStorage.getItem('exelixi_embarcacion_ocr_sig') || '';
      } catch { previousSignature = ''; }
    }
    const synced = syncEmbarcacionFromOcr(current, store.documents, previousSignature);
    nauticalOcrSignature.current = synced.ocrSignature;
    if (synced.ocrSignature) {
      try {
        sessionStorage.setItem('exelixi_embarcacion_ocr_sig', synced.ocrSignature);
      } catch { /* ignore */ }
    }
    if (!synced.changed) return;
    const merged = synced.embarcacion;
    const { datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 } =
      buildEmbarcacionDescripciones(merged);
    store.setPatrimoniales({ embarcacion: merged, datosBien, tipo, descripcion, xdescrip1, xdescrip2, xdescrip3, xdescrip4 });
  }, [bootstrapped, documents, esEmbarcacion]);
  return children;
}

const nexusApiUrl = resolveNexusApiUrl(import.meta.env.VITE_NEXUS_API_URL);

/** Pasa la empresa y la marca del verify de Nexus a toda la app (nombre y logo). */
function ConEmpresa({ children }: { children: ReactNode }) {
  const { empresa, marca } = useNexus();
  return <EmpresaProvider empresa={empresa} marca={marca} nexusApiUrl={nexusApiUrl}>{children}</EmpresaProvider>;
}

// /config (dev) o /formulario/config (prod con prefijo Apache)
const isConfigRoute = /\/config\/?$/.test(window.location.pathname);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isConfigRoute
      ? <FormularioConfigPanel />
      : (
        <NexusGuard recheckInterval={30}>
          <ConEmpresa>
            <ExelixiHandoffBootstrap>
              <App />
            </ExelixiHandoffBootstrap>
          </ConEmpresa>
        </NexusGuard>
      )
    }
  </StrictMode>,
)
