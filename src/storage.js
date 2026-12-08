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
