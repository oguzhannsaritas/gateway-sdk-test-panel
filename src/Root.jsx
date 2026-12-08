import { useEffect, useState } from 'react';
import { App } from './App.jsx';
import { SignupApp } from './SignupApp.jsx';

/** One tab per SDK. The address keeps the open one (#embedded-signup-sdk), so a link opens it. */
const SDKS = [
    { id: 'panel', hash: '#panel-sdk', label: 'Panel SDK' },
    { id: 'signup', hash: '#embedded-signup-sdk', label: 'Embedded Signup SDK' },
];

const fromHash = () => SDKS.find((item) => item.hash === window.location.hash)?.id ?? 'panel';

export function Root() {
    const [sdk, setSdk] = useState(fromHash);

    useEffect(() => {
        const follow = () => setSdk(fromHash());
        window.addEventListener('hashchange', follow);
        return () => window.removeEventListener('hashchange', follow);
    }, []);

    const choose = (item) => {
        setSdk(item.id);
        window.history.replaceState(null, '', item.hash);
    };

    return (
        <>
            <nav className="sdk-tabs" aria-label="SDK">
                <span className="brand">
                    <img src="/favicon.svg" alt="" width="28" height="28" />
                    Connexease SDK · Test paneli
                </span>
                <div className="sdk-switch" role="tablist">
                    {SDKS.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            role="tab"
                            aria-selected={sdk === item.id}
                            className={sdk === item.id ? 'active' : ''}
                            onClick={() => choose(item)}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
            </nav>
            {/* Both stay mounted, so a tab keeps its connection, components and code while the other is open. */}
            <div hidden={sdk !== 'panel'}>
                <App />
            </div>
            <div hidden={sdk !== 'signup'}>
                <SignupApp />
            </div>
        </>
    );
}
