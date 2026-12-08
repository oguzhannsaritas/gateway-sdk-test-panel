import { useEffect, useRef, useState } from 'react';
import { config, sdk, sdkForCode, Locale, takeLoadedSdk, addSecretKeyToSessionCalls, log, history, onLog } from './gateway.js';
import { CodeBlock } from './CodeBlock.jsx';
import { Guide } from './Guide.jsx';
import { readStored, store, without, readSession, storeSession } from './storage.js';
import { FILES, importsFor, runModule, CodeErrorBoundary } from './playground.jsx';
import { initSnippet, insightSnippet, popupSnippet, backendSnippet } from './snippets.js';
import { SDK_SCRIPTS, loadedFrom, scriptSrc, swapSdk } from './sdkScripts.js';
import defaultCss from './defaults/custom.css?raw';
import defaultLibrary from './defaults/templates.json?raw';

// Kept in this browser for the next visit: the publishable key and App ID, and every editor's
// saved text. The secret key is kept nowhere: only in memory while the page is open.
const SAVED = 'gateway-panel-sdk-test:keys';
const EDITS = SDK_SCRIPTS.panel.storeKey;
const TAB = 'gateway-panel-sdk-test:tab'; // sessionStorage: a reload keeps the open tab
const PLACEHOLDERS = { publishableKey: 'pb_xxxx', appId: 'app_xxxx' };

const saved = readStored(SAVED);

/** The two files the SDK can load from this site (section 4). */
const SITE_FILES = {
    css: { path: '/custom.css', title: 'custom.css', initial: defaultCss },
    library: { path: '/templates.json', title: 'templates.json', initial: defaultLibrary },
};

/** The editors' starting code for these keys. */
function startingCode(keys) {
    return {
        html: SDK_SCRIPTS.panel.starting,
        gateway: initSnippet({ ...config, ...keys }),
        insight: insightSnippet(keys),
        popups: popupSnippet(keys),
        css: defaultCss,
        library: defaultLibrary,
    };
}

/** Edited code keeps working after new keys: the old values in it become the new ones. */
function withKeys(edits, from, to) {
    const next = { ...edits };
    for (const name of ['gateway', 'insight', 'popups']) {
        if (typeof next[name] !== 'string') continue;
        for (const field of ['publishableKey', 'appId']) {
            for (const old of new Set([from[field], PLACEHOLDERS[field]])) {
                if (old && old !== to[field]) next[name] = next[name].split(old).join(to[field]);
            }
        }
    }
    return next;
}

export function App() {
    const [tab, setTab] = useState(() => {
        const kept = readSession(TAB);
        return kept === 'guide' || kept === 'test' ? kept : saved.publishableKey ? 'test' : 'guide';
    });
    const [events, setEvents] = useState(() => [...history]);
    const [form, setForm] = useState({ publishableKey: saved.publishableKey ?? '', appId: saved.appId ?? '', secretKey: '' });
    const [connection, setConnection] = useState(null); // { publishableKey, appId }
    const [edits, setEdits] = useState(() => readStored(EDITS)); // saved, differs from the starting code
    const [drafts, setDrafts] = useState({}); // typed and not saved yet
    const [program, setProgram] = useState({ errors: {}, insightRun: 0 }); // the editors' exports
    const [fileErrors, setFileErrors] = useState({});
    const [templateId, setTemplateId] = useState('');
    const secretKey = useRef('');
    const lastKeys = useRef({ publishableKey: saved.publishableKey, appId: saved.appId });
    const programRef = useRef(program);

    useEffect(() => onLog((entry) => setEvents((list) => [entry, ...list].slice(0, 100))), []);
    useEffect(() => addSecretKeyToSessionCalls(() => secretKey.current), []);
    useEffect(() => store(EDITS, edits), [edits]);
    useEffect(() => storeSession(TAB, tab), [tab]);

    // The server keeps saved files in memory only: send this browser's again.
    useEffect(() => {
        for (const [name, file] of Object.entries(SITE_FILES)) {
            if (typeof edits[name] === 'string') fetch(file.path, { method: 'PUT', body: edits[name] }).catch(() => undefined);
        }
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const keys = connection ?? { publishableKey: form.publishableKey, appId: form.appId };
    const starting = startingCode(keys);
    const savedCode = (name) => edits[name] ?? starting[name];
    const shownCode = (name) => drafts[name] ?? savedCode(name);

    const commit = (next) => {
        programRef.current = next;
        setProgram(next);
    };

    /**
     * Runs an editor's file and the files that import it: gateway.js re-creates the panel, so
     * Insight and the popups run again with it.
     */
    const run = (from, { source = edits, using = keys } = {}) => {
        const previous = programRef.current;
        const files = from === 'gateway' ? ['gateway', 'insight', 'popups'] : [from];
        const next = { ...previous, errors: { ...previous.errors } };
        const initial = startingCode(using);
        if (from === 'gateway') previous.gateway?.panel?.closeAll?.();

        for (const name of files) {
            if (name !== 'gateway' && !next.gateway) {
                next[name] = null;
                continue;
            }
            try {
                const exports = runModule(source[name] ?? initial[name], FILES[name], importsFor(name, next.gateway), { GatewayPanel: sdkForCode });
                if (name === 'gateway' && !exports.panel?.insight) throw new Error(`${FILES.gateway}: export const panel = GatewayPanel.init({ … }) bekleniyor.`);
                if (name === 'insight' && typeof exports.default !== 'function') throw new Error(`${FILES.insight}: bu bölümde çizilecek bileşen "export default" ile verilmeli.`);
                next[name] = exports;
                delete next.errors[name];
            } catch (error) {
                next[name] = null;
                next.errors[name] = error.message;
                log('error', error.message);
            }
            if (name === 'insight') next.insightRun = previous.insightRun + 1;
        }
        commit(next);
        const ran = files.filter((name) => next[name]).map((name) => FILES[name]);
        if (ran.length > 0) log('ok', `Çalıştı: ${ran.join(', ')}`);
        return next;
    };

    const field = (name) => ({
        value: form[name],
        onChange: (event) => setForm((current) => ({ ...current, [name]: event.target.value.trim() })),
    });

    const problems = [
        !form.publishableKey.startsWith('pb_') && 'Publishable key pb_ ile başlar.',
        !form.appId && 'App ID gerekli.',
        !form.secretKey.startsWith('sk_') && 'Secret key sk_ ile başlar.',
    ].filter(Boolean);

    const connect = (event) => {
        event.preventDefault();
        if (problems.length > 0) return log('error', problems.join(' '));
        disconnect(false);
        const next = { publishableKey: form.publishableKey, appId: form.appId };
        const source = withKeys(edits, lastKeys.current, next);
        setDrafts(withKeys(drafts, lastKeys.current, next));
        lastKeys.current = next;
        secretKey.current = form.secretKey;
        store(SAVED, next);
        setEdits(source);
        setConnection(next);
        const result = run('gateway', { source, using: next });
        result.gateway?.panel?.logout(); // start without tokens another key or Gateway left in this tab
        if (result.gateway) log('ok', `Bağlandı: ${next.appId}`);
    };

    const disconnect = (announce = true) => {
        const panel = programRef.current.gateway?.panel;
        panel?.closeAll?.();
        panel?.logout?.();
        commit({ errors: {}, insightRun: programRef.current.insightRun + 1 });
        setConnection(null);
        if (announce) log('ok', 'Bağlantı kesildi; token\'lar silindi.');
    };

    /** An editor's props. Kaydet is active only while the text differs from what is saved. */
    const editor = (name) => ({
        code: shownCode(name),
        onChange: (text) => setDrafts((current) => ({ ...current, [name]: text })),
        edited: typeof edits[name] === 'string',
        dirty: shownCode(name) !== savedCode(name),
    });

    /** Saves an editor's text with what it differs from: the starting code needs no saving. */
    const keep = (name, text) => {
        const next = { ...edits };
        if (text === starting[name]) delete next[name];
        else next[name] = text;
        setEdits(next);
        setDrafts(without(name));
        return next;
    };

    /** Kaydet on a code editor: saves it and, when connected, runs it at once. */
    const saveCode = (name) => {
        const source = keep(name, shownCode(name));
        if (connection) run(name, { source });
        else log('ok', `${FILES[name]} kaydedildi; bağlanınca çalışır.`);
    };

    const resetCode = (name) => {
        const source = { ...edits };
        delete source[name];
        setEdits(source);
        setDrafts(without(name));
        if (connection) run(name, { source });
    };

    /**
     * Loads the SDK from another address in place (no page reload) and, when connected, runs
     * gateway.js again with it. Returns false and shows the message under index.html if the
     * address did not load: the SDK already on the page keeps working.
     */
    const loadSdkFrom = async (url, edited) => {
        if (url === loadedFrom.panel.url) return true;
        log('', `SDK yükleniyor: ${url}`);
        try {
            await swapSdk('panel', url, edited);
        } catch (error) {
            setFileErrors((current) => ({ ...current, html: error.message }));
            log('error', error.message);
            return false;
        }
        takeLoadedSdk();
        if (connection) run('gateway');
        return true;
    };

    /** Kaydet on index.html: a new address swaps the SDK, then the text is kept. */
    const saveScript = async () => {
        const text = shownCode('html');
        let url;
        try {
            url = scriptSrc(text);
        } catch (error) {
            setFileErrors((current) => ({ ...current, html: error.message }));
            return;
        }
        const sameUrl = url === loadedFrom.panel.url;
        if (!(await loadSdkFrom(url, text !== starting.html))) return;
        keep('html', text);
        setFileErrors(without('html'));
        if (sameUrl) log('ok', 'index.html kaydedildi; SDK adresi aynı.');
    };

    const resetScript = async () => {
        if (!(await loadSdkFrom(SDK_SCRIPTS.panel.defaultUrl, false))) return;
        setEdits(without('html'));
        setDrafts(without('html'));
        setFileErrors(without('html'));
    };

    /** Calls one of popups.js's exports from a button. */
    const call = (name, args = [], then) => {
        const fn = program.popups?.[name];
        if (typeof fn !== 'function') return log('error', `${FILES.popups}: "${name}" export edilmemiş.`);
        Promise.resolve()
            .then(() => fn(...args))
            .then(then)
            .catch((error) => log('error', `${FILES.popups} ${name}: ${error.code ?? error.name} · ${error.message}`));
    };

    const showResult = (result) => {
        if (result?.status === 'submitted') log('ok', `Meta onayına gönderildi: ${result.templateId}`);
        else log('', 'Popup gönderilmeden kapandı.');
    };

    const editTemplate = () => {
        const id = templateId.trim();
        if (!id) return log('error', 'Önce template\'in Meta ID\'sini yaz.');
        call('editTemplate', [id], showResult);
    };

    const saveFile = async (name) => {
        const file = SITE_FILES[name];
        const text = shownCode(name);
        if (name === 'library') {
            try {
                JSON.parse(text);
            } catch (error) {
                setFileErrors((current) => ({ ...current, [name]: `${file.title}: geçerli JSON değil (${error.message})` }));
                return;
            }
        }
        const response = await fetch(file.path, { method: 'PUT', body: text }).catch(() => null);
        if (!response?.ok) {
            setFileErrors((current) => ({ ...current, [name]: `${file.title} kaydedilemedi (${response?.status ?? 'ağ hatası'}).` }));
            return;
        }
        keep(name, text);
        setFileErrors(without(name));
        log('ok', `${file.title} kaydedildi.`);
        if (programRef.current.gateway) run('gateway'); // components load the file again
    };

    const resetFile = async (name) => {
        setEdits(without(name));
        setDrafts(without(name));
        setFileErrors(without(name));
        await fetch(SITE_FILES[name].path, { method: 'DELETE' }).catch(() => undefined);
        log('ok', `${SITE_FILES[name].title} varsayılana döndü.`);
        if (programRef.current.gateway) run('gateway');
    };

    const values = { ...config, ...keys };
    const panel = program.gateway?.panel;
    const Page = program.insight?.default;
    const toGuide = (event) => {
        event.preventDefault();
        setTab('guide');
    };

    return (
        <main>
            <header>
                <div>
                    <h1>Gateway Panel SDK</h1>
                    {!sdk && <div className="meta">SDK yüklenemedi; ayrıntı Olaylar'da.</div>}
                </div>
                {panel && (
                    <label className="row">
                        <span>Dil</span>
                        <select onChange={(event) => panel.setLocale(event.target.value === 'en' ? Locale.EN : Locale.TR)}>
                            <option value="tr">Türkçe</option>
                            <option value="en">English</option>
                        </select>
                    </label>
                )}
            </header>

            <nav className="tabs">
                <button type="button" className={tab === 'guide' ? 'active' : ''} onClick={() => setTab('guide')}>Kurulum rehberi</button>
                <button type="button" className={tab === 'test' ? 'active' : ''} onClick={() => setTab('test')}>Test</button>
            </nav>

            {tab === 'guide' && <Guide onDone={() => setTab('test')} />}

            {/* Kept mounted while the guide is open, so the components and popups keep their state. */}
            <div hidden={tab !== 'test'}>
                <form className="keys" onSubmit={connect} autoComplete="off">
                    <label>
                        <span>Publishable key</span>
                        <input {...field('publishableKey')} placeholder="pb_…" spellCheck={false} />
                    </label>
                    <label>
                        <span>App ID</span>
                        <input {...field('appId')} placeholder="app_…" spellCheck={false} />
                    </label>
                    <label>
                        <span>Secret key</span>
                        <input {...field('secretKey')} type="password" placeholder="sk_…" spellCheck={false} />
                    </label>
                    <div className="row">
                        <button className="primary" type="submit" disabled={!sdk}>{connection ? 'Yeniden bağlan' : 'Bağlan'}</button>
                        {connection && <button type="button" onClick={() => disconnect()}>Bağlantıyı kes</button>}
                    </div>
                    <p className="hint">
                        Değerleri nereden alacağınız <a href="#" onClick={toGuide}>Kurulum rehberi</a>'nde.
                        Secret key yalnız bu sitenin test sunucusuna gider ve hiçbir yerde saklanmaz. Kendi
                        sitenizde secret key tarayıcıya hiç inmez; backend'inizin ortam değişkeninde durur. Gateway'in
                        Allowed Origins listesinde <code>{config.origin}</code> olmalı.
                    </p>
                </form>

                <p className="explain lead">
                    Aşağıdaki kodlar düzenlenebilir ve bu sayfada çalışan kodun kendisidir. Bir şey değişince{' '}
                    <b>Kaydet</b> aktifleşir; basınca (⌘/Ctrl+S) kod bu tarayıcıda saklanır ve hemen çalışır.{' '}
                    <b>Sıfırla</b> baştaki koda döner.
                </p>

                <h2>1. SDK'yı yükleyin ve başlatın</h2>
                <p className="explain">
                    Script etiketi <code>window.GatewayPanel</code>'i kurar. Yeni bir sürümü denemek için adresi değiştirip
                    kaydedin: SDK sayfa yenilenmeden o sürümle değişir, bağlıysanız kod yeni sürümle yeniden çalışır. <code>init</code> sayfa başına bir kez çağrılır;
                    <code>fetchSessionToken</code> her bileşenin ilk isteğinden önce backend'inizden token ister.
                    init'e eklenebilecekler: <code>theme</code>, <code>assets</code>, <code>customCssUrl</code>,{' '}
                    <code>customTemplateLibraryUrl</code>, <code>debug</code>.
                </p>
                <CodeBlock title="index.html" {...editor('html')} onSave={saveScript} onReset={resetScript} error={fileErrors.html} />
                <CodeBlock
                    title={FILES.gateway}
                    {...editor('gateway')}
                    onSave={() => saveCode('gateway')}
                    onReset={() => resetCode('gateway')}
                    error={program.errors.gateway}
                />

                <h2>2. Insight (sayfaya gömülü)</h2>
                {Page ? (
                    <CodeErrorBoundary key={program.insightRun} file={FILES.insight} onError={(error) => log('error', `${FILES.insight}: ${error.message}`)}>
                        <Page />
                    </CodeErrorBoundary>
                ) : (
                    <div className="placeholder">{connection ? 'Kodu düzeltip Kaydet\'e basın.' : 'Bağlanınca Insight burada çizilir.'}</div>
                )}
                <p className="explain code-note">
                    <code>launch</code>'a eklenebilecekler: <code>period</code>, <code>periods</code>, <code>parts</code>,{' '}
                    <code>cards</code>, <code>chartMetric</code>, <code>chartType</code>, <code>views</code>,{' '}
                    <code>features</code>, <code>texts</code>, <code>styles</code>.
                </p>
                <CodeBlock
                    title={FILES.insight}
                    {...editor('insight')}
                    onSave={() => saveCode('insight')}
                    onReset={() => resetCode('insight')}
                    error={program.errors.insight}
                />

                <h2>3. Popup'lar</h2>
                <div className="row">
                    <button className="primary" disabled={!program.popups} onClick={() => call('openInsight')}>
                        Insight popup
                    </button>
                    <button className="primary" disabled={!program.popups} onClick={() => call('createTemplate', [], showResult)}>
                        Template oluştur
                    </button>
                    <input value={templateId} onChange={(event) => setTemplateId(event.target.value)} placeholder="Template'in Meta ID'si" autoComplete="off" />
                    <button disabled={!program.popups} onClick={editTemplate}>Template düzenle</button>
                    <button
                        disabled={!program.popups}
                        onClick={() => call('signOut', [], () => log('ok', 'Token silindi; sıradaki launch session ucunu yeniden çağırır.'))}
                    >
                        Token'ı sil (logout)
                    </button>
                </div>
                <p className="hint popup-hint">
                    Template ID: Gateway panelinde uygulamanın <b>Templates</b> sekmesi → şablon → <b>Template ID</b>{' '}
                    (<a href="#" onClick={toGuide}>Kurulum rehberi</a>, 6. adım). Template popup'ına eklenebilecekler:{' '}
                    <code>categories</code>, <code>types</code>, <code>features</code>, <code>texts</code>, <code>styles</code>,{' '}
                    <code>onSubmitted</code>, <code>onClose</code>.
                </p>
                <CodeBlock
                    title={FILES.popups}
                    {...editor('popups')}
                    onSave={() => saveCode('popups')}
                    onReset={() => resetCode('popups')}
                    error={program.errors.popups}
                />

                <h2>4. Özel CSS ve template kütüphanesi</h2>
                <p className="explain">
                    Bu iki dosya bu siteden servis edilir; kaydettiğiniz içerik yalnız bu tarayıcıya gider. Kullanmak için{' '}
                    <b>{FILES.gateway}</b>'de init'e <code>customCssUrl: '/custom.css'</code> ve/veya{' '}
                    <code>customTemplateLibraryUrl: '/templates.json'</code> ekleyip Kaydet'e basın. Kütüphane, Template
                    oluştur popup'ının ilk adımındaki <b>Şablon Kütüphanesine Git</b> butonuyla açılır.
                </p>
                {Object.entries(SITE_FILES).map(([name, file]) => (
                    <CodeBlock
                        key={name}
                        title={file.path}
                        {...editor(name)}
                        onReset={() => resetFile(name)}
                        onSave={() => saveFile(name)}
                        error={fileErrors[name]}
                    />
                ))}

                <h2>5. Backend: session ucu</h2>
                <p className="explain">
                    <code>fetchSessionToken</code>'ın çağırdığı uç. Secret key yalnız burada durur; Gateway'in yanıtı SDK'ya
                    olduğu gibi döner. Bu test panelinde aynı işi Vite'ın kendi sunucusu yapıyor.
                </p>
                <CodeBlock title="server.js" code={backendSnippet(values)} />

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
