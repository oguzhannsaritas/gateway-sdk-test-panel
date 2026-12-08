// The Panel SDK and its session call. window.GatewayPanel comes from the script tag in index.html.

import { createLog, routeSecretKey } from './log.js';
import { loadedFrom, loadFailedHint } from './sdkScripts.js';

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
// `let`: index.html's Kaydet / Sıfırla loads another copy in place (takeLoadedSdk).
export let sdk = null;
export let Locale;
/**
 * The GatewayPanel the typed code sees: the SDK itself, with every panel's errors also going to
 * the Events box (the code's own onError still runs).
 */
export let sdkForCode = null;

/** Points the page at the GatewayPanel on window now, and says where it came from. */
export function takeLoadedSdk() {
    const current = window.GatewayPanel ?? null;
    sdk = current;
    Locale = current?.GatewayPanelSdkLocale;
    sdkForCode =
        current &&
        Object.create(current, {
            init: {
                value: (options = {}) =>
                    current.init({
                        ...options,
                        onError: (error) => {
                            log('error', `${error.component} · ${error.code} · ${error.message}`);
                            options.onError?.(error);
                        },
                    }),
            },
        });
    const source = loadedFrom.panel;
    if (current) log('ok', `SDK yüklendi: v${current.version} · API ${config.apiBaseUrl}${source.edited ? ` · index.html'deki adresten: ${source.url}` : ''}`);
    else log('error', `SDK script'i yüklenemedi: ${source.url}. ${loadFailedHint(source)}`);
}

takeLoadedSdk();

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
