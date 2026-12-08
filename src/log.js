// A tiny event log each SDK tab shows under its sections.

export function createLog() {
    const listeners = new Set();
    /** Everything logged so far, newest first: what happened before React subscribed too. */
    const history = [];

    const log = (kind, text) => {
        const entry = { id: Math.random().toString(36).slice(2), time: new Date().toLocaleTimeString('tr-TR'), kind, text };
        history.unshift(entry);
        if (history.length > 100) history.length = 100;
        listeners.forEach((listener) => listener(entry));
    };

    const onLog = (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
    };

    return { log, onLog, history };
}

/**
 * Test-only. A customer's fetchSessionToken calls its session endpoint as it is; in this panel
 * that endpoint also needs the secret key typed at the top, so it is added here as a header, on
 * the way to this site's own server. A real integration sends no key: its backend has it.
 *
 * One fetch wrapper for the page, installed once; each tab registers its own session path.
 * Returns the function that takes the path off again.
 */
const sessionRoutes = new Map(); // path → { getSecretKey, log, describe }
let pageFetch = null;

export function routeSecretKey(path, route) {
    if (!pageFetch) {
        pageFetch = window.fetch.bind(window);
        window.fetch = (input, init = {}) => {
            const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
            const found = url.origin === window.location.origin ? sessionRoutes.get(url.pathname) : undefined;
            if (!found) return pageFetch(input, init);

            found.log('', `fetchSessionToken${found.describe ? `: ${found.describe(init.body)}` : ''}`);
            const headers = new Headers(input instanceof Request ? input.headers : init.headers);
            headers.set('X-Gateway-Secret-Key', found.getSecretKey());
            return pageFetch(input, { ...init, headers }).then((response) => {
                response
                    .clone()
                    .json()
                    .catch(() => null)
                    .then((body) => found.log(response.ok ? 'ok' : 'error', `session yanıtı: ${response.status}${response.ok ? '' : ` ${body?.errors?.code ?? ''}`}`));
                return response;
            });
        };
    }
    sessionRoutes.set(path, route);
    return () => {
        if (sessionRoutes.get(path) === route) sessionRoutes.delete(path);
    };
}
