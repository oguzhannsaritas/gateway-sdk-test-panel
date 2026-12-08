// The Panel SDK and its session call. window.GatewayPanel comes from the script tag in index.html.

import { createLog, routeSecretKey } from './log.js';

/**
 * From vite.config.js: SDK address, API address, session URL. The keys come from the page.
 * `origin` is the address the page is open at (localhost or a tunnel such as ngrok): the one
 * Gateway's Allowed Origins must list.
 */
export const config = { ...__GATEWAY_CONFIG__, origin: window.location.origin };

// ─── The Panel SDK tab's event log ───────────────────────────────────────────
export const { log, onLog, history } = createLog();

// The SDK's warnings (an ignored option, for example) only go to the console: show them here too.
const consoleWarn = console.warn.bind(console);
console.warn = (...args) => {
    if (typeof args[0] === 'string' && args[0].startsWith('[GatewayPanel]')) log('error', args[0]);
    consoleWarn(...args);
};

// ─── The SDK ─────────────────────────────────────────────────────────────────
export const sdk = window.GatewayPanel ?? null;
export const Locale = sdk?.GatewayPanelSdkLocale;

if (sdk) log('ok', `SDK yüklendi: v${sdk.version} · API ${config.apiBaseUrl}`);
else log('error', `SDK script'i yüklenemedi: ${config.sdkUrl} (adres 403/404 mü? SDK_URL .env'de)`);

/**
 * The GatewayPanel the typed code sees: the SDK itself, with every panel's errors also going to
 * the Events box (the code's own onError still runs).
 */
export const sdkForCode = sdk && Object.create(sdk, {
    init: {
        value: (options = {}) =>
            sdk.init({
                ...options,
                onError: (error) => {
                    log('error', `${error.component} · ${error.code} · ${error.message}`);
                    options.onError?.(error);
                },
            }),
    },
});

/** Test-only: the secret key typed at the top goes to this site's session endpoint as a header. */
export function addSecretKeyToSessionCalls(getSecretKey) {
    return routeSecretKey(config.sessionUrl, { getSecretKey, log, describe: endpointKeysOf });
}

function endpointKeysOf(body) {
    try {
        return JSON.parse(body).endpointKeys.join(', ');
    } catch {
        return '?';
    }
}
