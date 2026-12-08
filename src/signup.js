// The Embedded Signup SDK and its session call. window.GatewayEmbeddedSignup comes from the
// script tag in index.html.

import { createLog, routeSecretKey } from './log.js';
import { loadedFrom, loadFailedHint } from './sdkScripts.js';

/** From vite.config.js: the Embedded Signup SDK's address, API base and session URL. */
export const signupConfig = { ...__GATEWAY_CONFIG__.signup, origin: window.location.origin };

// ─── The Embedded Signup tab's event log ─────────────────────────────────────
export const { log, onLog, history } = createLog();

const consoleWarn = console.warn.bind(console);
console.warn = (...args) => {
    if (typeof args[0] === 'string' && args[0].startsWith('[Gateway')) {
        if (!args[0].startsWith('[GatewayPanel]')) log('error', args.map(String).join(' '));
    }
    consoleWarn(...args);
};

// ─── The SDK ─────────────────────────────────────────────────────────────────
const results = new Set();
/** The last flow's outcome for the page: { kind: 'success' | 'error' | 'cancel', value }. */
export function onResult(listener) {
    results.add(listener);
    return () => results.delete(listener);
}
const emit = (kind, value) => results.forEach((listener) => listener({ kind, value }));

// `let`: index.html's Kaydet / Sıfırla loads another copy in place (takeLoadedSdk).
export let esdk = null;
/**
 * The GatewayEmbeddedSignup the typed code sees: the SDK itself, with the widget's telemetry
 * events and each flow's outcome also going to the Events box. The code's own callbacks still
 * run, and init's callbacks stay the fallback when launch has none, as in the SDK.
 */
export let esdkForCode = null;

function forCode(current) {
    return Object.create(current, {
        init: {
            value: (options = {}) => {
                const widget = current.init({
                    ...options,
                    onEvent: (event) => {
                        log('', `olay: ${event.type}${event.reason ? ` · ${event.reason}` : ''}`);
                        options.onEvent?.(event);
                    },
                });
                const pick = (params, name) => params[name] ?? options[name];
                return {
                    get version() {
                        return widget.version;
                    },
                    destroy: () => widget.destroy(),
                    launch: (params = {}) =>
                        widget.launch({
                            ...params,
                            onSuccess: (result) => {
                                log('ok', `onSuccess: ${result?.phoneNumber?.displayNumber ?? '—'} · ${result?.waba?.name ?? ''} · app ${result?.appId ?? '—'}`);
                                emit('success', result);
                                pick(params, 'onSuccess')?.(result);
                            },
                            onError: (error) => {
                                log('error', `onError: ${error?.code} · ${error?.message}`);
                                emit('error', error);
                                pick(params, 'onError')?.(error);
                            },
                            onCancel: (info) => {
                                log('', `onCancel: ${info?.reason}${info?.step ? ` (${info.step})` : ''}`);
                                emit('cancel', info);
                                pick(params, 'onCancel')?.(info);
                            },
                        }),
                };
            },
        },
    });
}

/** Points the page at the GatewayEmbeddedSignup on window now, and says where it came from. */
export function takeLoadedSdk() {
    const current = window.GatewayEmbeddedSignup ?? null;
    esdk = current;
    esdkForCode = current && forCode(current);
    const source = loadedFrom.signup;
    if (current) log('ok', `SDK yüklendi: v${current.version}${source.edited ? ` · index.html'deki adresten: ${source.url}` : ''}`);
    else log('error', `SDK script'i yüklenemedi: ${source.url}. ${loadFailedHint(source)}`);
}

takeLoadedSdk();

/** Test-only: the secret key typed at the top goes to this site's session endpoint as a header. */
export function addSecretKeyToSignupSessions(getSecretKey) {
    return routeSecretKey(signupConfig.sessionUrl, { getSecretKey, log });
}

/** The SDK keeps its session token in sessionStorage; forget it with the keys. */
export function forgetSignupTokens() {
    try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith('__gw_es_')) sessionStorage.removeItem(key);
    } catch {
        // Storage blocked: nothing was kept.
    }
}
