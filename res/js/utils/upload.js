export function filenameWithoutExtension(filename) {
    const dot = filename.lastIndexOf('.');
    return dot > 0 ? filename.slice(0, dot) : filename;
}

export function bindFileDrop(node, { canDrop, onHover, onFiles }) {
    node.addEventListener('dragover', event => {
        if (!Array.from(event.dataTransfer?.types || []).includes('Files')) return;
        event.preventDefault();
        onHover(canDrop());
    });
    node.addEventListener('dragleave', event => {
        if (!node.contains(event.relatedTarget)) onHover(false);
    });
    node.addEventListener('drop', event => {
        const files = event.dataTransfer?.files;
        if (!files?.length) return;
        event.preventDefault();
        onHover(false);
        if (canDrop()) onFiles(files);
    });
}

export function uploadForm(url, data, onProgress, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(signal.reason);
        const xhr = new XMLHttpRequest();
        const abort = () => xhr.abort();
        xhr.open('POST', url);
        xhr.upload.addEventListener('progress', event => {
            if (event.lengthComputable && event.total > 0) onProgress?.(event.loaded / event.total);
        });
        xhr.addEventListener('load', () => {
            try {
                const result = JSON.parse(xhr.responseText);
                if (xhr.status < 200 || xhr.status >= 300) {
                    if (result?.success !== false && !result?.flash) throw new Error();
                    return resolve({ ...result, success: false });
                }
                resolve(result);
            } catch {
                reject(new Error(tr('error')));
            }
        });
        xhr.addEventListener('error', () => reject(new Error(tr('error'))));
        xhr.addEventListener('abort', () => reject(signal?.reason || new DOMException('Aborted', 'AbortError')));
        xhr.addEventListener('loadend', () => signal?.removeEventListener('abort', abort));
        signal?.addEventListener('abort', abort, { once: true });
        xhr.send(data);
    });
}
