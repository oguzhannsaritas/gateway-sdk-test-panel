/**
 * Vite + React test panel for Connexease's two browser SDKs: the Gateway Panel SDK and the
 * Embedded Signup SDK, one tab each.
 *
 * Besides the React app, this dev server stands in for the customer's backend: it answers
 * POST /api/gateway-panel/session (Panel SDK) by opening a Gateway session and returning
 * Gateway's answer as it is, and POST /api/embedded-signup/session (Embedded Signup SDK) by
 * opening an Embedded Signup session and returning its inner `data`. It also serves
 * /custom.css, /templates.json and /embedded-signup.css, the files the SDKs' customCssUrl and
 * customTemplateLibraryUrl can point at, with what each visitor saved in the panel.
 *
 * Test-only: the keys are typed into the page, so the secret key comes from the page in the
 * X-Gateway-Secret-Key header, to this local server only. It is never logged and never
 * stored. In a real integration the secret key lives in the backend's environment and the
 * browser never sees it.
 */

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const PRODUCTION_ORIGIN = 'https://public-api.gateway.connexease.com';
const PRODUCTION_API = `${PRODUCTION_ORIGIN}/api/v1/sdk`;
const DEFAULT_SDK_URL = 'https://d38joj22zi0xe8.cloudfront.net/gateway-panel-sdk/v0.1.0/sdk.js';
const DEFAULT_ES_SDK_URL = 'https://d38joj22zi0xe8.cloudfront.net/embedded-signup/v1.0.7/sdk.js';
const SESSION_PATH = '/api/gateway-panel/session';
const ES_SESSION_PATH = '/api/embedded-signup/session';
const ES_SESSIONS_PATH = '/api/v1/wa/embedded-signup/sessions';
const SECRET_HEADER = 'x-gateway-secret-key';
const WRITE_CODES = ['yt', 'xe', 'qd']; // template create, template update, media upload

/** Files the SDK can load from this site; the panel's editors save over the defaults. */
const SITE_FILES = {
    '/custom.css': { initial: new URL('./src/defaults/custom.css', import.meta.url), type: 'text/css; charset=utf-8' },
    '/templates.json': { initial: new URL('./src/defaults/templates.json', import.meta.url), type: 'application/json; charset=utf-8' },
    '/embedded-signup.css': { initial: new URL('./src/defaults/embedded-signup.css', import.meta.url), type: 'text/css; charset=utf-8' },
};
const VISITOR_COOKIE = 'gw_test_visitor';
const MAX_VISITORS = 200;
const SITE_FILE_LIMIT = 1024 * 1024; // the SDK's own limit for a library file

export default defineConfig(({ mode }) => {
    // Every variable in .env, not only VITE_ ones; the shell's values win over the file.
    const env = loadEnv(mode, process.cwd(), '');
    const read = (name, fallback = '') => (env[name] ?? fallback).trim();

    const sdkUrl = read('SDK_URL') || DEFAULT_SDK_URL;
    // One address for both sides, the SDK's `apiBaseUrl`: the page's requests go to it and the
    // session opens on it (`{API_BASE_URL}/sessions`), so the token and the data come from the
    // same Gateway. GATEWAY_URL (an origin) is still read when API_BASE_URL is empty.
    const legacyOrigin = read('GATEWAY_URL').replace(/\/+$/, '');
    const apiBaseUrl = (read('API_BASE_URL') || (legacyOrigin && `${legacyOrigin}/api/v1/sdk`) || PRODUCTION_API).replace(/\/+$/, '');
    // The Embedded Signup SDK's apiBaseUrl is an origin: it adds /api/v1/wa/embedded-signup/….
    // Empty: the same Gateway as API_BASE_URL.
    const esSdkUrl = read('ES_SDK_URL') || DEFAULT_ES_SDK_URL;
    const esApiBaseUrl = (read('ES_API_BASE_URL') || apiBaseUrl.replace(/\/api\/v1\/sdk$/, '')).replace(/\/+$/, '');
    const port = Number(read('PORT', '4000'));
    // A tunnel (ngrok) reaches this server under its own host name, which Vite refuses unless it
    // is listed. ngrok's domains are allowed; ALLOWED_HOSTS adds others, comma separated.
    const allowedHosts = [
        '.ngrok-free.dev',
        '.ngrok-free.app',
        '.ngrok.dev',
        '.ngrok.app',
        '.ngrok.io',
        ...read('ALLOWED_HOSTS').split(',').map((host) => host.trim()).filter(Boolean),
    ];

    // The SDK's own rule: https, or http only for localhost. It ignores any other address with a
    // console warning and goes to production, so stop here instead.
    const secure = (url) => /^https:\/\/[^\s/]+/i.test(url) || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(url);
    if (!secure(apiBaseUrl)) {
        throw new Error(
            `API_BASE_URL must be https (http only for localhost): ${apiBaseUrl}. ` +
                'The SDK would ignore it and send its requests to production.',
        );
    }
    if (!secure(esApiBaseUrl)) {
        throw new Error(`ES_API_BASE_URL must be https (http only for localhost): ${esApiBaseUrl}. The Embedded Signup SDK refuses it.`);
    }
    if (!apiBaseUrl.endsWith('/api/v1/sdk')) {
        console.warn(`\n  API_BASE_URL does not end with /api/v1/sdk: ${apiBaseUrl}. Gateway's SDK endpoints live there.\n`);
    }

    /** What the page gets from here. The keys come from the page's own inputs. */
    const pageConfig = {
        sdkUrl,
        sessionUrl: SESSION_PATH,
        apiBaseUrl,
        isProduction: apiBaseUrl === PRODUCTION_API,
        debug: read('DEBUG') === 'true',
        signup: {
            sdkUrl: esSdkUrl,
            sessionUrl: ES_SESSION_PATH,
            apiBaseUrl: esApiBaseUrl,
            isProduction: esApiBaseUrl === PRODUCTION_ORIGIN,
        },
    };

    return {
        plugins: [react(), gatewayTestSite({ sdkUrl, apiBaseUrl, esSdkUrl, esApiBaseUrl })],
        define: { __GATEWAY_CONFIG__: JSON.stringify(pageConfig) },
        // Gateway's Allowed Origins must list the page's origin: http://localhost:<port>, or the
        // tunnel's https address when the page is opened through one.
        server: { host: 'localhost', port, strictPort: true, allowedHosts },
        preview: { host: 'localhost', port, strictPort: true, allowedHosts },
    };
});

function gatewayTestSite({ sdkUrl, apiBaseUrl, esSdkUrl, esApiBaseUrl }) {
    // Visitor id (a cookie) → { '/custom.css': text, … }. Memory only: the page sends its saved
    // files again when it loads, so a restart loses nothing.
    const savedFiles = new Map();

    const middleware = (req, res, next) => {
        const path = req.url?.split('?')[0];
        const sessions = { [SESSION_PATH]: openSession, [ES_SESSION_PATH]: openSignupSession };
        const handle = Object.hasOwn(SITE_FILES, path) ? siteFile : req.method === 'POST' ? sessions[path] : null;
        if (!handle) return next();
        handle(req, res, path).catch((error) => {
            console.error(error);
            if (!res.headersSent) sendJson(res, 500, gatewayError('SERVER_ERROR', 'SERVER', 'Server error'));
        });
    };

    /** GET: this visitor's saved file, or the default. PUT saves it, DELETE goes back to the default. */
    async function siteFile(req, res, path) {
        const file = SITE_FILES[path];
        let visitor = readCookie(req, VISITOR_COOKIE);
        if (req.method === 'GET' || req.method === 'HEAD') {
            const text = savedFiles.get(visitor)?.[path] ?? readFileSync(file.initial, 'utf8');
            res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
            return res.end(req.method === 'HEAD' ? undefined : text);
        }
        if (req.method === 'PUT') {
            const text = await readBody(req, SITE_FILE_LIMIT);
            const headers = {};
            if (!visitor) {
                visitor = randomUUID();
                headers['Set-Cookie'] = `${VISITOR_COOKIE}=${visitor}; Path=/; HttpOnly; SameSite=Lax`;
            }
            const files = savedFiles.get(visitor) ?? {};
            savedFiles.delete(visitor); // re-inserted last: the oldest visitor goes first
            if (savedFiles.size >= MAX_VISITORS) savedFiles.delete(savedFiles.keys().next().value);
            savedFiles.set(visitor, { ...files, [path]: text });
            return res.writeHead(204, headers).end();
        }
        if (req.method === 'DELETE') {
            if (visitor) delete savedFiles.get(visitor)?.[path];
            return res.writeHead(204).end();
        }
        res.writeHead(405, { Allow: 'GET, PUT, DELETE' }).end();
    }

    async function openSession(req, res) {
        const secretKey = String(req.headers[SECRET_HEADER] ?? '').trim();
        if (!/^sk_\S+$/.test(secretKey)) {
            return sendJson(res, 400, gatewayError('SECRET_KEY_REQUIRED', 'VALIDATION', 'Enter the secret key (sk_…) at the top of the test panel.'));
        }
        const request = readRequest(await readBody(req));
        if (!request) {
            return sendJson(res, 400, gatewayError('SESSION_REQUEST_INVALID', 'VALIDATION', 'appIds, endpointKeys and publishableKey are required.'));
        }

        // Gateway's four fields; `subject` (the signed-in user's opaque id) only with a write code.
        const writes = request.endpointKeys.some((code) => WRITE_CODES.includes(code));
        const body = { ...request, ...(writes ? { subject: 'test_user_1' } : {}) };

        let upstream;
        try {
            upstream = await fetch(`${apiBaseUrl}/sessions`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(body),
                signal: AbortSignal.timeout(10_000),
            });
        } catch (error) {
            console.log(`[session] ${request.endpointKeys.join(',')} → Gateway unreachable (${error.message})`);
            return sendJson(res, 502, gatewayError('GATEWAY_UNREACHABLE', 'SERVICE_UNAVAILABLE', 'Gateway could not be reached.'));
        }

        const text = await upstream.text();
        // The status and Gateway's error code, never a key or the token.
        console.log(`[session] ${request.appIds.join(',')} ${request.endpointKeys.join(',')} → ${upstream.status}${upstream.ok ? '' : ` ${errorCode(text)}`}`);
        res.writeHead(upstream.status, {
            'Content-Type': upstream.headers.get('content-type') ?? 'application/json',
            'Cache-Control': 'no-store',
        }).end(text);
    }

    /**
     * The Embedded Signup SDK's session: no body, the secret key opens it. Gateway answers
     * { isSuccess, data: { gh, wv, pt, li, bn } } and fetchSessionToken must get the inner data.
     */
    async function openSignupSession(req, res) {
        const secretKey = String(req.headers[SECRET_HEADER] ?? '').trim();
        if (!/^sk_\S+$/.test(secretKey)) {
            return sendJson(res, 400, gatewayError('SECRET_KEY_REQUIRED', 'VALIDATION', 'Enter the secret key (sk_…) at the top of the Embedded Signup tab.'));
        }
        await readBody(req); // nothing is needed from it

        let upstream;
        try {
            upstream = await fetch(`${esApiBaseUrl}${ES_SESSIONS_PATH}`, {
                method: 'POST',
                headers: { Authorization: `Bearer ${secretKey}`, 'Content-Type': 'application/json', Accept: 'application/json' },
                signal: AbortSignal.timeout(10_000),
            });
        } catch (error) {
            console.log(`[embedded-signup session] → Gateway unreachable (${error.message})`);
            return sendJson(res, 502, gatewayError('GATEWAY_UNREACHABLE', 'SERVICE_UNAVAILABLE', 'Gateway could not be reached.'));
        }

        const text = await upstream.text();
        console.log(`[embedded-signup session] → ${upstream.status}${upstream.ok ? '' : ` ${errorCode(text)}`}`);
        let payload = null;
        try {
            payload = JSON.parse(text);
        } catch {
            // not JSON: passed on as it is below
        }
        if (!upstream.ok || !payload || typeof payload !== 'object') {
            res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store' });
            return res.end(text);
        }
        sendJson(res, upstream.status, payload.data ?? payload);
    }

    return {
        name: 'gateway-test-site',
        configureServer(server) {
            server.middlewares.use(middleware);
            server.httpServer?.once('listening', () => {
                console.log(
                    `\n  Panel SDK:            ${sdkUrl}\n  API:                  ${apiBaseUrl}\n  Session:              ${apiBaseUrl}/sessions` +
                        `\n  Embedded Signup SDK:  ${esSdkUrl}\n  Session:              ${esApiBaseUrl}${ES_SESSIONS_PATH}\n`,
                );
            });
        },
        configurePreviewServer(server) {
            server.middlewares.use(middleware);
        },
        // The SDKs' script tags in index.html, as customers write them (SDK_URL, ES_SDK_URL in .env).
        transformIndexHtml: {
            order: 'pre',
            handler: (html) => html.replace('%SDK_URL%', escapeAttribute(sdkUrl)).replace('%ES_SDK_URL%', escapeAttribute(esSdkUrl)),
        },
    };
}

function readBody(req, limit = 16 * 1024) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', (chunk) => {
            size += chunk.length;
            if (size > limit) {
                reject(new Error('Request body too large'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

/** A cookie's value when it looks like an id this server gave; null otherwise. */
function readCookie(req, name) {
    for (const pair of String(req.headers.cookie ?? '').split(';')) {
        const [key, value] = pair.trim().split('=');
        if (key === name && /^[\w-]{16,64}$/.test(value ?? '')) return value;
    }
    return null;
}

/** The SDK's { appIds, endpointKeys, publishableKey }, checked; null when malformed. */
function readRequest(text) {
    let raw;
    try {
        raw = JSON.parse(text);
    } catch {
        return null;
    }
    const strings = (value) => Array.isArray(value) && value.every((item) => typeof item === 'string');
    const { appIds, endpointKeys, publishableKey } = raw ?? {};
    if (!strings(appIds) || appIds.length === 0 || !strings(endpointKeys)) return null;
    if (typeof publishableKey !== 'string' || !publishableKey.startsWith('pb_')) return null;
    return { appIds, endpointKeys: [...new Set(endpointKeys)], publishableKey };
}

/** Gateway's error shape, which the SDK shows in the component. */
function gatewayError(code, group, description) {
    return { errors: { code, group, description }, isSuccess: false };
}

function errorCode(text) {
    try {
        return JSON.parse(text)?.errors?.code ?? '';
    } catch {
        return '';
    }
}

function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body));
}

function escapeAttribute(value) {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
