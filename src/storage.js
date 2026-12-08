// What the panel keeps in this browser for the next visit (never a secret key).

export function readStored(key) {
    try {
        return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
    } catch {
        return {};
    }
}

export function store(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Storage blocked: the panel still works, it only forgets on reload.
    }
}

/** `state` without `name`: for the setters of the editors' maps. */
export const without = (name) => ({ [name]: _removed, ...rest }) => rest;

/** This browser tab only (sessionStorage): what a reload keeps, such as the open tab. */
export function readSession(key) {
    try {
        return sessionStorage.getItem(key);
    } catch {
        return null;
    }
}

/** null removes it. */
export function storeSession(key, value) {
    try {
        if (value === null) sessionStorage.removeItem(key);
        else sessionStorage.setItem(key, value);
    } catch {
        // Storage blocked: a reload opens the default tab.
    }
}
