// Runs the code typed into the panel's editors. Each editor is one file of a customer's app
// (gateway.js, WhatsAppInsight.jsx, popups.js; embedded-signup.js on the other tab): Sucrase turns its import/export and JSX into
// plain JavaScript, and it runs with only the modules it may import.

import { Component } from 'react';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import { transform } from 'sucrase';

export const FILES = {
    gateway: 'gateway.js',
    insight: 'WhatsAppInsight.jsx',
    popups: 'popups.js',
    signup: 'embedded-signup.js',
};

/** What each file may import, by the names a customer's code uses. */
export function importsFor(name, gateway) {
    const react = { react: React, 'react/jsx-runtime': jsxRuntime };
    if (name === 'gateway' || name === 'signup') return {};
    if (name === 'insight') return { ...react, './gateway': gateway };
    return { './gateway': gateway };
}

/**
 * Runs one file and returns its exports. `globals` are names the code sees as globals
 * (GatewayPanel). Throws the syntax or runtime error, with the file's name.
 */
export function runModule(code, filePath, imports, globals = {}) {
    let js;
    try {
        js = transform(code, { transforms: ['jsx', 'imports'], jsxRuntime: 'automatic', production: true, filePath }).code;
    } catch (error) {
        throw new Error(`${filePath}: ${error.message.replace(/^Error transforming [^:]*: /, '')}`);
    }
    const module = { exports: {} };
    const require = (specifier) => {
        const found = imports[specifier] ?? imports[specifier.replace(/\.jsx?$/, '')];
        if (found) return found;
        const allowed = Object.keys(imports).map((key) => `'${key}'`).join(', ') || 'nothing';
        throw new Error(`${filePath}: '${specifier}' cannot be imported here (only ${allowed}).`);
    };
    const names = Object.keys(globals);
    try {
        new Function('require', 'module', 'exports', ...names, js)(require, module, module.exports, ...names.map((key) => globals[key]));
    } catch (error) {
        throw new Error(error.message.startsWith(filePath) ? error.message : `${filePath}: ${error.message}`);
    }
    return module.exports;
}

/** Keeps a render error in the typed component inside its section. */
export class CodeErrorBoundary extends Component {
    state = { error: null };

    static getDerivedStateFromError(error) {
        return { error };
    }

    componentDidCatch(error) {
        this.props.onError?.(error);
    }

    render() {
        if (this.state.error) return <div className="placeholder error">{`${this.props.file}: ${this.state.error.message}`}</div>;
        return this.props.children;
    }
}
