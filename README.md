# Connexease SDK · Test panel

This is a small Vite + React site for trying Connexease's two released browser SDKs the way a
customer uses them. The top of the page switches between them:

- **Panel SDK**: the Gateway Panel SDK (Insight and the template popup). Described first below.
- **Embedded Signup SDK**: Meta WhatsApp onboarding. See [Embedded Signup SDK](#embedded-signup-sdk).

The address keeps the open tab (`#panel-sdk`, `#embedded-signup-sdk`), so a link opens it.

## Panel SDK

- The SDK loads from the CDN through the script tag in section 1's `index.html` (`SDK_URL` by default).
- The **Setup guide** tab comes first. It uses screenshots of the Gateway panel to show where
  each value lives, and where to add the page's address under Allowed Origins. The page opens
  on it until a publishable key is saved, then on **Test**.
- The **Test** tab has three fields at the top: publishable key, App ID and secret key.
  **Connect** starts the SDK with those values.
- Each section shows the embedded Insight, the popups, and the code that produces the same
  result in a customer's app. That code is what the page runs: edit it and press **Kaydet**
  (Save; see below).
- Vite's own dev server acts as the customer's backend and answers
  `POST /api/gateway-panel/session`.

## Running it

```bash
git clone https://github.com/oguzhannsaritas/gateway-sdk-test-panel.git
```

```bash
cd gateway-sdk-test-panel
```

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:4000 and follow the **Setup guide** tab.

## Editing the code

`gateway.js`, `WhatsAppInsight.jsx` and `popups.js` are editors. **Kaydet** (Save, ⌘/Ctrl+S) is
greyed out until the text changes. Pressing it saves the file and, when connected, runs it at
once; `gateway.js` creates the panel again, so Insight and the popups run with it. Then the button
greys out again. Before **Connect**, saved code runs when you connect.

- `index.html` is an editor too, on both tabs: change the script tag's address to try another SDK
  version (a new release, a beta) and press **Kaydet**. The page swaps the SDK in place, without a
  reload: it removes the old `window.GatewayPanel` (or `GatewayEmbeddedSignup`), loads the new
  script and, when connected, runs the code again with it; the secret key stays. If the address
  does not load, the old SDK keeps working and the error shows under the editor. The address is
  saved in that browser only; **Sıfırla** goes back to `.env`'s (`SDK_URL`, `ES_SDK_URL`). A new
  release can stay in `.env` for everyone instead. The old copy's code stays in memory until the
  page reloads, so reload the page for a clean run of a version.
- Add any `init` option (`theme`, `assets`, `customCssUrl`, `customTemplateLibraryUrl`, `debug`) or
  launch option (`cards`, `chartMetric`, `texts`, `styles`, `features`…) and run.
- `WhatsAppInsight.jsx`'s `export default` is the component the section draws. The buttons in the
  Popups section call `popups.js`'s exports: `openInsight`, `createTemplate`, `editTemplate`,
  `signOut`.
- A file may import `react` and `./gateway`. `GatewayPanel` is the SDK from the script tag.
- Saved code stays in this browser's `localStorage`; unsaved changes are lost on reload.
  **Sıfırla** (Reset) goes back to the starting code and runs it. After **Connect** with another
  publishable key or App ID, the old values in edited code become the new ones.
- A mistake shows under its editor and in **Events**; the rest of the page keeps working.

The code runs in the browser only. [Sucrase](https://github.com/alangpierce/sucrase) turns its
`import`/`export` and JSX into plain JavaScript; nothing typed is run on the server.

### custom.css and templates.json

The SDK loads `customCssUrl` and `customTemplateLibraryUrl` from a path on the page's own site, so
this server serves both files:

- `GET /custom.css` and `GET /templates.json` return what this browser saved, or the defaults in
  `src/defaults/`.
- **Kaydet** (Save) saves the editor's text (`PUT`) and runs `gateway.js` again, so the components load it.
  **Sıfırla** goes back to the default (`DELETE`).
- Each browser gets its own copy through a cookie, so visitors through a tunnel do not see each
  other's files. The server keeps them in memory only; the page sends its saved files again when
  it loads.

To use them, add `customCssUrl: '/custom.css'` and/or `customTemplateLibraryUrl: '/templates.json'`
to `init` in `gateway.js` and save it. The library opens from the create popup's first step.

## Embedded Signup SDK

The second tab tries the Embedded Signup SDK (`window.GatewayEmbeddedSignup`), loaded from the CDN
(`ES_SDK_URL`, v1.0.7 by default) through the script tag in its own section 1 `index.html`.

- Like the Panel SDK tab, it starts with its **Setup guide** (the first four steps), then **Test**.
- The **Test** tab has two fields: publishable key and secret key. They are the same organization
  keys as the Panel SDK's; no App ID is needed. **Connect** runs `embedded-signup.js`, which calls
  `init` (and with it the preflight).
- **WhatsApp'ı bağla** (Connect WhatsApp) calls `embedded-signup.js`'s `connectWhatsApp()`, which
  calls `launch`: the connection type picker, then Meta's popup. Finishing the flow in Meta's
  popup really connects the number to your organization.
- The **Events** box shows the SDK's telemetry events (`onEvent`), each `fetchSessionToken` call
  and the session response's status. **Son sonuç** (Last result) shows what the last flow's
  `onSuccess`, `onError` or `onCancel` received. The code's own callbacks still run.
- `embedded-signup.js` is an editor like the Panel SDK's. It must export `widget` (the
  `init` result) and `connectWhatsApp`; saving it destroys the old widget and runs it again.
  `GatewayEmbeddedSignup` is the SDK from the script tag; the file imports nothing. Enum values are
  written as strings (`theme: 'blue'`, `locale: 'tr_TR'`), as with the script tag.
- `/embedded-signup.css` is served like `custom.css`. Add `customCssUrl: '/embedded-signup.css'` to
  `init` and save; the next modal loads it into its shadow root.
- The session endpoint is `POST /api/embedded-signup/session`. Vite's server opens the session
  with `POST {ES_API_BASE_URL}/api/v1/wa/embedded-signup/sessions` (no body, `Bearer sk_…`) and
  returns the inner `data` of Gateway's `{ isSuccess, data }`; errors go back with Gateway's status
  and body. The terminal prints `[embedded-signup session] → status`.
- **Bağlantıyı kes** (Disconnect) destroys the widget and removes the SDK's cached session token
  (`__gw_es_…` in `sessionStorage`).
- Meta's popup needs the page's origin on Allowed Origins, like the preflight. The dashboard
  notes that a new origin can take up to 48 hours to be approved by Meta.

## The secret key in this panel

Only for testing: the secret key typed into the panel goes with each session request, in the
`X-Gateway-Secret-Key` header, to this site's Vite server only. The server sends it to Gateway
as `Authorization: Bearer sk_…` to open the session. `fetchSessionToken` in `gateway.js` and
`embedded-signup.js` stays exactly as a customer writes it: `src/log.js` adds the header to
requests for each tab's session path.

- The key is never logged and never stored. The page keeps it in memory, so you enter it again
  after a reload.
- The publishable key and App ID are kept in the browser's `localStorage` for the next visit.
  The Embedded Signup tab starts with the Panel SDK tab's publishable key until it saves its own.
- In a real integration the browser never sees the secret key. It lives in the backend's
  environment variable, as the **Backend: session endpoint** section's code shows.

## Opening it through ngrok

```bash
ngrok http 4000
```

Open the `https://….ngrok-free.dev` address ngrok prints.

- `vite.config.js` allows ngrok's domains. Add other tunnels' hosts to `ALLOWED_HOSTS` in `.env`.
- Gateway's Allowed Origins must list the tunnel's https address. The setup guide shows the
  address the page is open at. If you also use `http://localhost:4000`, list both.
- Anyone with the address can open the page. The session endpoint holds no key: it opens a session
  only with a secret key typed into the page.
- ngrok terminates https, so the secret key you type passes through ngrok's servers. Use a test
  secret key, and delete it in Gateway when you are done.
- Vite refuses to serve `.env`, but delete any key lines left in it anyway (see below).

## Files

| File | |
|---|---|
| `index.html`, `public/favicon.svg` | The page, and its tab icon (also `favicon-32.png`, `apple-touch-icon.png`) |
| `vite.config.js` | Both session endpoints, the served files and `.env` settings |
| `src/main.jsx`, `src/sdkScripts.js` | Loads both SDKs from their `index.html` editors' script tags (`.env`'s addresses unless edited), then the app; swaps an SDK in place on Kaydet / Sıfırla |
| `src/Root.jsx` | The Panel SDK / Embedded Signup SDK tabs |
| `src/App.jsx` | Panel SDK: the key fields, the sections, running the editors, the event log |
| `src/SignupApp.jsx` | Embedded Signup SDK: the key fields, the connect button, the last result, the editors |
| `src/gateway.js`, `src/signup.js` | Each SDK as the code sees it, with its errors and events going to the tab's event log |
| `src/log.js` | The event log, and the session requests' secret key header |
| `src/storage.js` | What the page keeps in `localStorage` |
| `src/playground.jsx` | Runs an editor's file with Sucrase; keeps a render error inside its section |
| `src/CodeBlock.jsx` | A code block, or an editor with Kaydet (Save), Sıfırla (Reset) and Kopyala (Copy) |
| `src/snippets.js` | The starting code under each section, filled in with the values you typed (never the secret key) |
| `src/defaults/` | The default `custom.css`, `templates.json` and `embedded-signup.css` |
| `src/Guide.jsx`, `public/guide/` | The setup guide and its screenshots (the Embedded Signup tab shows its first four steps). Account details in the screenshots are masked |

The **Events** box shows the SDK version, each `fetchSessionToken` call, the status of the session
response and every `onError` error. The terminal prints each session request as
`[session] app codes → status`. It never prints a key or the token.

## .env (optional)

| Variable | |
|---|---|
| `SDK_URL` | The SDK's CDN address, `index.html`'s starting code. Default: `…/gateway-panel-sdk/v1.0.1-beta/sdk.js` |
| `API_BASE_URL` | The SDK's `apiBaseUrl`, for the page and the session endpoint alike. Empty means production (`https://public-api.gateway.connexease.com/api/v1/sdk`). Must be `https`, or `http` for localhost only |
| `ES_SDK_URL` | The Embedded Signup SDK's CDN address, its `index.html`'s starting code. Default: `…/embedded-signup/v1.0.7/sdk.js` |
| `ES_API_BASE_URL` | The Embedded Signup SDK's `apiBaseUrl`, an origin (the SDK adds `/api/v1/wa/embedded-signup/…`). Empty means `API_BASE_URL` without `/api/v1/sdk`, so production by default. Must be `https`, or `http` for localhost only |
| `DEBUG` | `true` prints the SDK's logs in the browser console |
| `PORT` | `4000` by default. Allowed Origins must list `http://localhost:<PORT>`, or the tunnel's address |
| `ALLOWED_HOSTS` | Extra host names the server answers, comma separated (ngrok's domains are already allowed). Example: `.trycloudflare.com` |

The keys are no longer read from `.env`. You can delete any `GATEWAY_SECRET_KEY`,
`GATEWAY_PUBLISHABLE_KEY` and `GATEWAY_APP_ID` lines left over from older versions.
