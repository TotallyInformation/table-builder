/**
 * Helpers for getting the browser-side script (sorting and column reordering) to a page whose HTML is
 * generated on a server. Both functions are for node.js only and throw a clear error if called anywhere
 * else, so importing this module is safe anywhere. Node-only modules are obtained at call time with
 * `process.getBuiltinModule`, so nothing node-specific is imported statically.
 *
 * `jsText` is supplied by the build: in the node.js bundles it is the minified client script built from
 * `src/table-client.mjs` (see `bin/build.mjs`), in the browser bundles it is empty (it has no use there).
 */
import jsText from '../dist/browser/table-builder-client.min.js'

/** Name of the built client script */
const CLIENT_FILE = 'table-builder-client.min.js'

/** Get the browser-side script, which enables sorting and column reordering, as text (node.js only).
 * The script is self-contained, needs no set-up calls and creates no global variables. Put it in a
 * `<script>` element, noting that a strict Content Security Policy needs a nonce or hash for inline
 * scripts. Alternatively serve the file at `getJsPath()`.
 * @return {string} Minified JavaScript (ES2019) as text
 * @throws {Error} If not running in node.js
 */
export function getJs() {
    if (typeof process === 'undefined' || typeof process.getBuiltinModule !== 'function') {
        throw new Error('getJs is only available in node.js')
    }
    return jsText
}

/** Get the absolute file system location of the browser-side script (node.js only).
 * For example to serve it as a static file, or copy it into your own build.
 * @return {string} Absolute path of `dist/browser/table-builder-client.min.js`
 * @throws {Error} If not running in node.js, or the file cannot be found
 */
export function getJsPath() {
    if (typeof process === 'undefined' || typeof process.getBuiltinModule !== 'function') {
        throw new Error('getJsPath is only available in node.js')
    }

    const { existsSync } = process.getBuiltinModule('node:fs')
    const { dirname, join } = process.getBuiltinModule('node:path')
    const { fileURLToPath } = process.getBuiltinModule('node:url')

    // The bundles live in `dist/node`, the source in `src`
    const dir = dirname(fileURLToPath(import.meta.url))
    const candidates = [
        join(dir, '..', 'browser', CLIENT_FILE),
        join(dir, '..', 'dist', 'browser', CLIENT_FILE),
    ]
    const found = candidates.find((file) => existsSync(file))
    if (!found) {
        throw new Error(`${CLIENT_FILE} not found. Looked in: ${candidates.join(', ')}`)
    }
    return found
}
