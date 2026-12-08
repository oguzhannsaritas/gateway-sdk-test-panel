// The SDKs' script tags. Each tab's index.html editor holds one; main.jsx loads each SDK from
// its tag's src before the app starts. Unedited, that is .env's address (SDK_URL, ES_SDK_URL);
// an edited tag, saved in this browser, tries another version without touching .env. Kaydet and
// Sıfırla swap the SDK in place (swapSdk), without reloading the page.

import { readStored } from './storage.js';
import { scriptSnippet, signupScriptSnippet } from './snippets.js';

const config = __GATEWAY_CONFIG__;

/** Per tab: where its editors' saved text lives, and its index.html's starting code. */
export const SDK_SCRIPTS = {
    panel: { storeKey: 'gateway-panel-sdk-test:edits', starting: scriptSnippet({ sdkUrl: config.sdkUrl }), defaultUrl: config.sdkUrl },
    signup: {
        storeKey: 'gateway-panel-sdk-test:signup-edits',
        starting: signupScriptSnippet({ sdkUrl: config.signup.sdkUrl }),
        defaultUrl: config.signup.sdkUrl,
    },
};

// The SDKs' own rule for addresses, as in vite.config.js: https, or http only for localhost.
const secure = (url) => /^https:\/\/[^\s/]+/i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(url);

/** The src of the one script tag in an index.html editor's text. Throws the editor's message. */
export function scriptSrc(html) {
    const scripts = new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script');
    if (scripts.length !== 1) throw new Error(`index.html: tek bir <script src="…"></script> etiketi bekleniyor (${scripts.length} bulundu).`);
    const src = scripts[0].getAttribute('src')?.trim();
    if (!src) throw new Error('index.html: <script> etiketinin src adresi yok.');
    if (!secure(src)) throw new Error(`index.html: SDK adresi https olmalı (http yalnız localhost için): ${src}`);
    return src;
}

function sourceOf(name) {
    const { storeKey, defaultUrl } = SDK_SCRIPTS[name];
    const html = readStored(storeKey).html;
    if (typeof html === 'string') {
        try {
            return { url: scriptSrc(html), edited: true };
        } catch {
            // Saved text is checked on Kaydet; anything else falls back to .env's address.
        }
    }
    return { url: defaultUrl, edited: false };
}

/** Where each SDK on the page was loaded from: { url, edited }. swapSdk keeps it current. */
export const loadedFrom = { panel: sourceOf('panel'), signup: sourceOf('signup') };

/** What to do when the SDK did not load, in the panel's own terms: the page's user sees no .env. */
export function loadFailedHint(source) {
    return source.edited
        ? "Adres bulunamadı ya da erişilemiyor. Test sekmesinde, 1. bölümdeki index.html'de adresi düzeltip kaydedin ya da Sıfırla ile varsayılan adrese dönün."
        : "Adres bulunamadı ya da erişilemiyor. Test sekmesinde, 1. bölümdeki index.html'de çalışan bir SDK adresi yazıp kaydedin.";
}

/** The global each SDK sets, which both keep when a second copy loads. */
const GLOBALS = { panel: 'GatewayPanel', signup: 'GatewayEmbeddedSignup' };

/** Adds a tab's SDK script tag; resolves to the element once it ran, or null if it did not load. */
export function loadScript(url, name) {
    return new Promise((resolve) => {
        const script = document.createElement('script');
        script.src = url;
        script.dataset.sdk = name;
        script.onload = () => resolve(script);
        script.onerror = () => {
            script.remove();
            resolve(null);
        };
        document.head.append(script);
    });
}

/**
 * Index.html's Kaydet / Sıfırla: loads the tab's SDK from another address, no page reload. Each
 * SDK keeps the copy already on the page when a second one loads, so the old global goes first.
 * If the address does not load, or sets no global, the old SDK stays and this throws the
 * editor's message. The caller runs the code again with the new SDK.
 */
export async function swapSdk(name, url, edited) {
    const key = GLOBALS[name];
    const previous = window[key];
    const oldTags = [...document.querySelectorAll(`script[data-sdk="${name}"]`)];
    delete window[key];
    const tag = await loadScript(url, name);
    if (!tag || !window[key]) {
        tag?.remove();
        if (previous) window[key] = previous;
        throw new Error(
            tag
                ? `index.html: ${url} yüklendi ama window.${key} kurulmadı; adres bu SDK'nın dosyası değil gibi. Önceki SDK çalışmaya devam ediyor.`
                : `index.html: SDK bu adresten yüklenemedi (bulunamadı ya da erişilemiyor): ${url}. Önceki SDK çalışmaya devam ediyor.`,
        );
    }
    oldTags.forEach((old) => old.remove());
    loadedFrom[name] = { url, edited };
    return window[key];
}
