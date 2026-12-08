import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadedFrom, loadScript } from './sdkScripts.js';
import './styles.css';

// The SDKs load first, as a customer's script tags come before the app: gateway.js and
// signup.js read window.GatewayPanel and window.GatewayEmbeddedSignup when they are imported.
Promise.all([loadScript(loadedFrom.panel.url, 'panel'), loadScript(loadedFrom.signup.url, 'signup')])
    .then(() => import('./Root.jsx'))
    .then(({ Root }) =>
        createRoot(document.getElementById('root')).render(
            <StrictMode>
                <Root />
            </StrictMode>,
        ),
    );
