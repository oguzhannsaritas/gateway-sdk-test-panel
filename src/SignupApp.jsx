import { useEffect, useRef, useState } from 'react';
import {
    signupConfig as config,
    esdk,
    esdkForCode,
    takeLoadedSdk,
    log,
    onLog,
    history,
    onResult,
    addSecretKeyToSignupSessions,
    forgetSignupTokens,
} from './signup.js';
import { CodeBlock } from './CodeBlock.jsx';
import { Guide } from './Guide.jsx';
import { FILES, importsFor, runModule } from './playground.jsx';
import { readStored, store, without, readSession, storeSession } from './storage.js';
import { signupSnippet, signupBackendSnippet } from './snippets.js';
import { SDK_SCRIPTS, loadedFrom, scriptSrc, swapSdk } from './sdkScripts.js';
import defaultCss from './defaults/embedded-signup.css?raw';

// Kept in this browser: the publishable key and the editors' saved text. The secret key is kept
// nowhere: only in memory while the page is open.
const SAVED = 'gateway-panel-sdk-test:signup-keys';
const PANEL_SAVED = 'gateway-panel-sdk-test:keys'; // the Panel SDK tab's: the same organization's key
const EDITS = SDK_SCRIPTS.signup.storeKey;
const TAB = 'gateway-panel-sdk-test:signup-tab'; // sessionStorage: a reload keeps the open tab
const PLACEHOLDER = 'pb_xxxx';

/** The stylesheet customCssUrl can point at, served by this site (section 3). */
const CSS_FILE = { path: '/embedded-signup.css', title: 'embedded-signup.css' };

const saved = readStored(SAVED);
const initialKey = saved.publishableKey ?? readStored(PANEL_SAVED).publishableKey ?? '';

/** The editors' starting code for this key. */
function startingCode(publishableKey) {
    return { html: SDK_SCRIPTS.signup.starting, signup: signupSnippet({ ...config, publishableKey }), css: defaultCss };
}

/** Edited code keeps working after a new key: the old key in it becomes the new one. */
function withKey(edits, from, to) {
    if (typeof edits.signup !== 'string') return edits;
    let code = edits.signup;
    for (const old of new Set([from, PLACEHOLDER])) if (old && old !== to) code = code.split(old).join(to);
    return { ...edits, signup: code };
}

export function SignupApp() {
    const [tab, setTab] = useState(() => {
        const kept = readSession(TAB);
        return kept === 'guide' || kept === 'test' ? kept : saved.publishableKey ? 'test' : 'guide';
    });
    const [events, setEvents] = useState(() => [...history]);
    const [form, setForm] = useState({ publishableKey: initialKey, secretKey: '' });
    const [connection, setConnection] = useState(null); // { publishableKey }
    const [edits, setEdits] = useState(() => readStored(EDITS));
    const [drafts, setDrafts] = useState({});
    const [program, setProgram] = useState({}); // { widget, connectWhatsApp } or { error }
    const [fileError, setFileError] = useState(null);
    const [scriptError, setScriptError] = useState(null);
    const [running, setRunning] = useState(false);
    const [result, setResult] = useState(null);
    const secretKey = useRef('');
    const lastKey = useRef(saved.publishableKey);
    const programRef = useRef(program);

    useEffect(() => onLog((entry) => setEvents((list) => [entry, ...list].slice(0, 100))), []);
    useEffect(() => onResult(setResult), []);
    useEffect(() => addSecretKeyToSignupSessions(() => secretKey.current), []);
    useEffect(() => store(EDITS, edits), [edits]);
    useEffect(() => storeSession(TAB, tab), [tab]);

    // The server keeps saved files in memory only: send this browser's again.
    useEffect(() => {
        if (typeof edits.css === 'string') fetch(CSS_FILE.path, { method: 'PUT', body: edits.css }).catch(() => undefined);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const publishableKey = connection?.publishableKey ?? form.publishableKey;
    const starting = startingCode(publishableKey);
    const savedCode = (name) => edits[name] ?? starting[name];
    const shownCode = (name) => drafts[name] ?? savedCode(name);

    const commit = (next) => {
        programRef.current = next;
        setProgram(next);
    };

    /** Runs embedded-signup.js: the old widget goes first (the SDK allows five at a time). */
    const run = ({ source = edits, using = publishableKey } = {}) => {
        programRef.current.widget?.destroy?.();
        let next;
        try {
            const exports = runModule(source.signup ?? startingCode(using).signup, FILES.signup, importsFor('signup'), {
                GatewayEmbeddedSignup: esdkForCode,
            });
            if (typeof exports.widget?.launch !== 'function') {
                throw new Error(`${FILES.signup}: export const widget = GatewayEmbeddedSignup.init({ … }) bekleniyor.`);
            }
            if (typeof exports.connectWhatsApp !== 'function') {
                exports.widget.destroy?.();
                throw new Error(`${FILES.signup}: butonun çağıracağı "export function connectWhatsApp()" bekleniyor.`);
            }
            next = { widget: exports.widget, connectWhatsApp: exports.connectWhatsApp };
            log('ok', `Çalıştı: ${FILES.signup}`);
        } catch (error) {
            const message = error.code ? `${FILES.signup}: ${error.code} · ${error.message}` : error.message;
            next = { error: message };
            log('error', message);
        }
        commit(next);
        return next;
    };

    const field = (name) => ({
        value: form[name],
        onChange: (event) => setForm((current) => ({ ...current, [name]: event.target.value.trim() })),
    });

    const problems = [
        !form.publishableKey.startsWith('pb_') && 'Publishable key pb_ ile başlar.',
        !form.secretKey.startsWith('sk_') && 'Secret key sk_ ile başlar.',
    ].filter(Boolean);

    const connect = (event) => {
        event.preventDefault();
        if (problems.length > 0) return log('error', problems.join(' '));
        disconnect(false);
        const next = form.publishableKey;
        const source = withKey(edits, lastKey.current, next);
        setDrafts(withKey(drafts, lastKey.current, next));
        lastKey.current = next;
        secretKey.current = form.secretKey;
        store(SAVED, { publishableKey: next });
        setEdits(source);
        setConnection({ publishableKey: next });
        if (run({ source, using: next }).widget) log('ok', 'Bağlandı: init çağrıldı, preflight gönderildi.');
    };

    const disconnect = (announce = true) => {
        programRef.current.widget?.destroy?.();
        forgetSignupTokens(); // start without a token another key or Gateway left in this tab
        commit({});
        setConnection(null);
        setResult(null);
        if (announce) log('ok', 'Bağlantı kesildi; widget kapandı, token silindi.');
    };

    const editor = (name) => ({
        code: shownCode(name),
        onChange: (text) => setDrafts((current) => ({ ...current, [name]: text })),
        edited: typeof edits[name] === 'string',
        dirty: shownCode(name) !== savedCode(name),
    });

    const keep = (name, text) => {
        const next = { ...edits };
        if (text === starting[name]) delete next[name];
        else next[name] = text;
        setEdits(next);
        setDrafts(without(name));
        return next;
    };

    const saveCode = () => {
        const source = keep('signup', shownCode('signup'));
        if (connection) run({ source });
        else log('ok', `${FILES.signup} kaydedildi; bağlanınca çalışır.`);
    };

    const resetCode = () => {
        const source = without('signup')(edits);
        setEdits(source);
        setDrafts(without('signup'));
        if (connection) run({ source });
    };

    const saveCss = async () => {
        const text = shownCode('css');
        const response = await fetch(CSS_FILE.path, { method: 'PUT', body: text }).catch(() => null);
        if (!response?.ok) return setFileError(`${CSS_FILE.title} kaydedilemedi (${response?.status ?? 'ağ hatası'}).`);
        keep('css', text);
        setFileError(null);
        log('ok', `${CSS_FILE.title} kaydedildi.`);
        if (programRef.current.widget) run(); // the next modal loads it
    };

    const resetCss = async () => {
        setEdits(without('css'));
        setDrafts(without('css'));
        setFileError(null);
        await fetch(CSS_FILE.path, { method: 'DELETE' }).catch(() => undefined);
        log('ok', `${CSS_FILE.title} varsayılana döndü.`);
        if (programRef.current.widget) run();
    };

    /**
     * Loads the SDK from another address in place (no page reload) and, when connected, runs
     * embedded-signup.js again with it. Returns false and shows the message under index.html if
     * the address did not load: the SDK already on the page keeps working.
     */
    const loadSdkFrom = async (url, edited) => {
        if (url === loadedFrom.signup.url) return true;
        log('', `SDK yükleniyor: ${url}`);
        try {
            await swapSdk('signup', url, edited);
        } catch (error) {
            setScriptError(error.message);
            log('error', error.message);
            return false;
        }
        takeLoadedSdk();
        if (connection) run();
        return true;
    };

    /** Kaydet on index.html: a new address swaps the SDK, then the text is kept. */
    const saveScript = async () => {
        const text = shownCode('html');
        let url;
        try {
            url = scriptSrc(text);
        } catch (error) {
            return setScriptError(error.message);
        }
        const sameUrl = url === loadedFrom.signup.url;
        if (!(await loadSdkFrom(url, text !== starting.html))) return;
        keep('html', text);
        setScriptError(null);
        if (sameUrl) log('ok', 'index.html kaydedildi; SDK adresi aynı.');
    };

    const resetScript = async () => {
        if (!(await loadSdkFrom(SDK_SCRIPTS.signup.defaultUrl, false))) return;
        setEdits(without('html'));
        setDrafts(without('html'));
        setScriptError(null);
    };

    /** The button: runs connectWhatsApp(), which resolves when the flow ends. */
    const launch = () => {
        const fn = program.connectWhatsApp;
        if (typeof fn !== 'function') return;
        setRunning(true);
        setResult(null);
        Promise.resolve()
            .then(() => fn())
            .catch((error) => log('error', `${FILES.signup} connectWhatsApp: ${error.code ?? error.name} · ${error.message}`))
            .finally(() => setRunning(false));
    };

    const values = { ...config, publishableKey };
    const toGuide = (event) => {
        event.preventDefault();
        setTab('guide');
    };

    return (
        <main>
            <header>
                <div>
                    <h1>Embedded Signup SDK</h1>
                    {!esdk && <div className="meta">SDK yüklenemedi; ayrıntı Olaylar'da.</div>}
                </div>
            </header>

            <nav className="tabs">
                <button type="button" className={tab === 'guide' ? 'active' : ''} onClick={() => setTab('guide')}>Kurulum rehberi</button>
                <button type="button" className={tab === 'test' ? 'active' : ''} onClick={() => setTab('test')}>Test</button>
            </nav>

            {tab === 'guide' && <Guide sdk="signup" onDone={() => setTab('test')} />}

            <div hidden={tab !== 'test'}>
                <form className="keys two" onSubmit={connect} autoComplete="off">
                    <label>
                        <span>Publishable key</span>
                        <input {...field('publishableKey')} placeholder="pb_…" spellCheck={false} />
                    </label>
                    <label>
                        <span>Secret key</span>
                        <input {...field('secretKey')} type="password" placeholder="sk_…" spellCheck={false} />
                    </label>
                    <div className="row">
                        <button className="primary" type="submit" disabled={!esdk}>{connection ? 'Yeniden bağlan' : 'Bağlan'}</button>
                        {connection && <button type="button" onClick={() => disconnect()}>Bağlantıyı kes</button>}
                    </div>
                    <p className="hint">
                        Panel SDK ile aynı organizasyon anahtarları; App ID gerekmez. Değerleri nereden alacağınız{' '}
                        <a href="#" onClick={toGuide}>Kurulum rehberi</a>'nde. Secret key yalnız bu sitenin test sunucusuna
                        gider ve hiçbir yerde saklanmaz. Gateway'in Allowed Origins listesinde <code>{config.origin}</code>{' '}
                        olmalı; Meta'nın penceresi de bu adresi ister (yeni eklenen adresin onayı 48 saati bulabilir).
                    </p>
                </form>

                <p className="explain lead">
                    Aşağıdaki kod düzenlenebilir ve bu sayfada çalışan kodun kendisidir. Bir şey değişince <b>Kaydet</b>{' '}
                    aktifleşir; basınca (⌘/Ctrl+S) kod bu tarayıcıda saklanır ve hemen çalışır. <b>Sıfırla</b> baştaki koda
                    döner.
                </p>

                <h2>1. SDK'yı yükleyin ve başlatın</h2>
                <p className="explain">
                    Script etiketi <code>window.GatewayEmbeddedSignup</code>'ı kurar. Yeni bir sürümü denemek için adresi
                    değiştirip kaydedin: SDK sayfa yenilenmeden o sürümle değişir, bağlıysanız kod yeni sürümle yeniden çalışır. <code>init</code> bir kez çağrılır ve
                    arka planda preflight gönderir; <code>launch</code> butondan akışı açar, <code>fetchSessionToken</code>{' '}
                    o anda backend'inizden token ister. init'e eklenebilecekler: <code>theme</code> (<code>'blue'</code>,{' '}
                    <code>'orange'</code>, <code>'purple'</code> ya da token nesnesi), <code>colorScheme</code>,{' '}
                    <code>logoUrl</code>, <code>assets</code>, <code>customCssUrl</code>, <code>debug</code>. launch'a:{' '}
                    <code>isCoexistence</code>, <code>isCloudApi</code>, <code>connectionType</code>, <code>locale</code>.
                </p>
                <CodeBlock title="index.html" {...editor('html')} onSave={saveScript} onReset={resetScript} error={scriptError} />
                <CodeBlock title={FILES.signup} {...editor('signup')} onSave={saveCode} onReset={resetCode} error={program.error} />

                <h2>2. Akışı başlatın</h2>
                <div className="row">
                    <button className="primary" disabled={!program.connectWhatsApp || running} onClick={launch}>
                        {running ? 'Akış sürüyor…' : "WhatsApp'ı bağla"}
                    </button>
                </div>
                <p className="hint popup-hint">
                    Butona basınca <code>connectWhatsApp()</code> çalışır: önce bağlantı türü seçimi, sonra Meta'nın penceresi
                    açılır. Akışı Meta'nın penceresinde sonuna kadar tamamlarsanız numara organizasyonunuza gerçekten bağlanır.
                    Tarayıcı açılır pencereyi engellerse <code>onCancel</code> <code>popup_blocked</code> ile gelir.
                </p>
                {result && (
                    <div className={`result ${result.kind}`}>
                        <div className="result-head">
                            Son sonuç: {result.kind === 'success' ? 'onSuccess' : result.kind === 'error' ? 'onError' : 'onCancel'}
                        </div>
                        <pre>{JSON.stringify(result.value, null, 2)}</pre>
                    </div>
                )}

                <h2>3. Özel CSS</h2>
                <p className="explain">
                    Bu dosya bu siteden servis edilir; kaydettiğiniz içerik yalnız bu tarayıcıya gider. Kullanmak için{' '}
                    <b>{FILES.signup}</b>'de init'e <code>customCssUrl: '{CSS_FILE.path}'</code> ekleyip Kaydet'e basın. Dosya her
                    modalın shadow root'una SDK'nın kendi CSS'inden sonra yüklenir: <code>--gw-*</code> değişkenleri ve{' '}
                    <code>.modal</code>, <code>.card</code>, <code>.btn</code> gibi sınıflar değiştirilebilir.
                </p>
                <CodeBlock title={CSS_FILE.path} {...editor('css')} onSave={saveCss} onReset={resetCss} error={fileError} />

                <h2>4. Backend: session ucu</h2>
                <p className="explain">
                    <code>fetchSessionToken</code>'ın çağırdığı uç. Secret key yalnız burada durur; Gateway'in yanıtındaki{' '}
                    <code>data</code> SDK'ya döner. Bu test panelinde aynı işi Vite'ın kendi sunucusu yapıyor.
                </p>
                <CodeBlock title="server.js" code={signupBackendSnippet(values)} />

                <h2>Olaylar</h2>
                <div className="log" role="log">
                    {events.map((entry) => (
                        <div key={entry.id} className={entry.kind}>
                            {entry.time} {entry.text}
                        </div>
                    ))}
                </div>
            </div>
        </main>
    );
}
