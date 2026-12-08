// The code under each section of the test panel: what a customer writes for the same result,
// with the values typed at the top (never the secret key). gateway.js, WhatsAppInsight.jsx,
// popups.js and embedded-signup.js are the editors' starting code and run as typed. index.html
// is an editor too: the page loads the SDK from its src (src/sdkScripts.js). server.js is shown only.

const show = (value, placeholder) => value || placeholder;

export function scriptSnippet({ sdkUrl }) {
    return `<!-- index.html: the SDK, before your app's own script -->
<script src="${sdkUrl}"></script>`;
}

export function initSnippet({ publishableKey, apiBaseUrl, isProduction, sessionUrl }) {
    const api = isProduction ? '' : `  apiBaseUrl: '${apiBaseUrl}',\n`;
    return `// One panel for the whole app
export const panel = GatewayPanel.init({
  publishableKey: '${show(publishableKey, 'pb_xxxx')}',
${api}  locale: GatewayPanel.GatewayPanelSdkLocale.TR,
  onError: (error) => console.error(error.component, error.code, error.message),
});

// The SDK calls this before a component's first request. Your backend adds the
// secret key and opens the session on Gateway: the browser never sees sk_.
export async function fetchSessionToken(request) {
  const response = await fetch('${sessionUrl}', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  return response.json(); // Gateway's answer as it is
}`;
}

export function insightSnippet({ appId }) {
    return `// The SDK owns what is inside the div
import { useEffect, useRef } from 'react';
import { panel, fetchSessionToken } from './gateway';

export function WhatsAppInsight({ appId, period = '7d' }) {
  const ref = useRef(null);
  const widget = useRef(null);

  useEffect(() => {
    widget.current = panel.insight.launch(ref.current, { appId, fetchSessionToken, period });
    return () => widget.current.destroy(); // safe to call twice (Strict Mode)
  }, []);

  useEffect(() => {
    widget.current?.update({ appId, period }); // follow the props
  }, [appId, period]);

  return <div ref={ref} />;
}

// What this section draws
export default function Page() {
  return <WhatsAppInsight appId="${show(appId, 'app_xxxx')}" period="7d" />;
}`;
}

export function popupSnippet({ appId }) {
    return `// The buttons above call these
import { panel, fetchSessionToken } from './gateway';

const appId = '${show(appId, 'app_xxxx')}';

// Insight in a popup
export function openInsight() {
  return panel.insight.open({ appId, fetchSessionToken, period: '30d' });
}

// Create a template: resolves when the popup closes
export function createTemplate() {
  return panel.templates.launch({ appId, fetchSessionToken });
}

// Edit a template by its Meta ID
export function editTemplate(templateId) {
  return panel.templates.launch({ appId, fetchSessionToken, templateId });
}

// Sign-out: forgets this tab's session tokens
export function signOut() {
  panel.logout();
}`;
}

export function backendSnippet({ apiBaseUrl, sessionUrl }) {
    return `// server.js (Node.js + Express): the only server code the SDK needs
import express from 'express';

const app = express();
app.use(express.json());

app.post('${sessionUrl}', async (req, res) => {
  // 1. Check your own signed-in user here (session cookie, JWT…).
  const { appIds, endpointKeys, publishableKey } = req.body;

  // 2. Write codes (yt, xe, qd) need your user's opaque id as \`subject\`.
  const writes = endpointKeys.some((code) => ['yt', 'xe', 'qd'].includes(code));

  // 3. Open the session with your secret key; return Gateway's answer as it is.
  const upstream = await fetch('${apiBaseUrl}/sessions', {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${process.env.GATEWAY_SECRET_KEY}\`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ appIds, endpointKeys, publishableKey, ...(writes ? { subject: 'user_123' } : {}) }),
  });
  res.status(upstream.status).type('application/json').send(await upstream.text());
});

app.listen(3001);`;
}

// ─── Embedded Signup SDK ─────────────────────────────────────────────────────

export function signupScriptSnippet({ sdkUrl }) {
    return `<!-- index.html: the Embedded Signup SDK, before your app's own script -->
<script src="${sdkUrl}" defer></script>`;
}

export function signupSnippet({ publishableKey, apiBaseUrl, isProduction, sessionUrl }) {
    const api = isProduction ? '' : `  apiBaseUrl: '${apiBaseUrl}',\n`;
    return `// One widget for the page
export const widget = GatewayEmbeddedSignup.init({
  publishableKey: '${show(publishableKey, 'pb_xxxx')}',
${api}  theme: 'blue',
  debug: false,
});

// The SDK calls this when a flow starts. Your backend adds the secret key and
// opens the session on Gateway: the browser never sees sk_.
export async function fetchSessionToken() {
  const response = await fetch('${sessionUrl}', {
    method: 'POST',
    credentials: 'include',
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.errors?.description ?? 'Failed to fetch session');
  return body; // the inner session object: gh, wv, pt, li, bn
}

// The "Connect WhatsApp" button calls this: resolves when the flow ends
export function connectWhatsApp() {
  return widget.launch({
    fetchSessionToken,
    isCoexistence: true,  // also offer the Coexistence card
    locale: 'tr_TR',      // the SDK's modals: 'en_US' (default), 'tr_TR' or 'auto'
    onSuccess: (result) => {
      // Connected: keep result.appId, result.waba and result.phoneNumber
    },
    onError: (error) => {
      if (error.code === 'connect_pending') return; // not a failure: check from your backend
    },
    onCancel: (info) => {
      // info.reason: user_canceled, window_closed, session_expired or popup_blocked
    },
  });
}`;
}

export function signupBackendSnippet({ apiBaseUrl, sessionUrl }) {
    return `// server.js (Node.js + Express): the only server code the SDK needs
import express from 'express';

const app = express();

app.post('${sessionUrl}', async (req, res) => {
  // 1. Check your own signed-in user here (session cookie, JWT…).

  // 2. Open the session with your secret key.
  const upstream = await fetch('${apiBaseUrl}/api/v1/wa/embedded-signup/sessions', {
    method: 'POST',
    headers: {
      Authorization: \`Bearer \${process.env.GATEWAY_SECRET_KEY}\`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });
  const payload = await upstream.json();

  // 3. Errors as they are; on success only the inner object: { isSuccess, data } → data.
  if (!upstream.ok) return res.status(upstream.status).json(payload);
  res.set('Cache-Control', 'no-store').json(payload.data ?? payload);
});

app.listen(3001);`;
}
