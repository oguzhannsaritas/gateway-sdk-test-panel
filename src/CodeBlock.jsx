import { useState } from 'react';

/**
 * A code block. With `onChange` it is an editor: Kaydet (`onSave`, also ⌘/Ctrl+S) is active only
 * while there is something to save (`dirty`), `onReset` goes back to the starting code, `error`
 * shows under it.
 */
export function CodeBlock({ title, code, onChange, onSave, dirty = false, edited = false, onReset, error }) {
    const [copied, setCopied] = useState(false);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(code);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch {
            // Clipboard blocked: the code can still be selected by hand.
        }
    };

    const onKeyDown = (event) => {
        const editor = event.currentTarget;
        if (event.key === 'Tab' && !event.shiftKey) {
            event.preventDefault();
            editor.setRangeText('  ', editor.selectionStart, editor.selectionEnd, 'end');
            onChange(editor.value);
        } else if ((event.metaKey || event.ctrlKey) && (event.key === 's' || event.key === 'Enter')) {
            event.preventDefault(); // not the browser's own Save page
            if (onSave && dirty) onSave();
        }
    };

    return (
        <div className={`code${onChange ? ' editable' : ''}`}>
            <div className="code-head">
                <span>
                    {title}
                    {edited && <em className="edited"> · düzenlendi</em>}
                </span>
                <div className="row">
                    {(edited || dirty) && onReset && (
                        <button type="button" onClick={onReset}>Sıfırla</button>
                    )}
                    <button type="button" onClick={copy}>{copied ? 'Kopyalandı' : 'Kopyala'}</button>
                    {onSave && (
                        <button type="button" className="save" disabled={!dirty} onClick={onSave} title={dirty ? 'Kaydet (⌘/Ctrl+S)' : 'Kaydedilecek değişiklik yok'}>
                            Kaydet
                        </button>
                    )}
                </div>
            </div>
            {onChange ? (
                <textarea
                    value={code}
                    onChange={(event) => onChange(event.target.value)}
                    onKeyDown={onKeyDown}
                    rows={code.split('\n').length + 1}
                    wrap="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    autoComplete="off"
                    aria-label={title}
                />
            ) : (
                <pre><code>{code}</code></pre>
            )}
            {error && <pre className="code-error">{error}</pre>}
        </div>
    );
}
