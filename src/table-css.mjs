/**
 * Helpers for getting the stylesheet (`table-builder.css`) into a page.
 *
 * `getCssPath` is for node.js only (for example to serve or copy the file) and `addCss` is for the
 * browser only. Neither does anything at import time and each throws a clear error if called in the
 * wrong environment, so importing this module is safe anywhere. Node-only modules are obtained at
 * call time with `process.getBuiltinModule`, so nothing node-specific is imported statically.
 *
 * `cssText` is supplied by the build: in the browser bundles it is the minified stylesheet
 * (see `bin/build.mjs`), in the node.js bundles it is empty (node.js has no use for it).
 */
import cssText from '../dist/table-builder.min.css'

/** Id given to the style element created by `addCss` */
const STYLE_ID = 'tb-styles'

/** Get the absolute file system location of the stylesheet, `table-builder.css` (node.js only).
 * @return {string} Absolute path of the (unminified) `dist/table-builder.css` file
 * @throws {Error} If not running in node.js, or the file cannot be found
 */
export function getCssPath() {
    if (typeof process === 'undefined' || typeof process.getBuiltinModule !== 'function') {
        throw new Error('getCssPath is only available in node.js')
    }

    const { existsSync } = process.getBuiltinModule('node:fs')
    const { dirname, join } = process.getBuiltinModule('node:path')
    const { fileURLToPath } = process.getBuiltinModule('node:url')

    // The bundles live in `dist/node`, the source in `src`
    const dir = dirname(fileURLToPath(import.meta.url))
    const candidates = [
        join(dir, '..', 'table-builder.css'),
        join(dir, '..', 'dist', 'table-builder.css'),
    ]
    const found = candidates.find((file) => existsSync(file))
    if (!found) {
        throw new Error(`table-builder.css not found. Looked in: ${candidates.join(', ')}`)
    }
    return found
}

/** Get the actual CSS and return as a string
 * @return {string} CSS styles as text
 */
export function getCss() {
    if (typeof process === 'undefined') {
        throw new Error('getCss is only available in node.js')
    }
    return cssText
}

/** Add the stylesheet to the page as a `<style>` element in the `<head>` (browser only).
 * Calling it again does not add a second element: the existing one is moved to the requested position.
 * @param {'first'|'last'} [position] Where to put the style element. "first" puts it before the page's other
 *   stylesheets (`<style>` elements and `<link rel="stylesheet">`) so that the page's own CSS can override it.
 *   "last" (the default) puts it at the end of the `<head>` so that it overrides them.
 * @return {HTMLStyleElement} The style element
 * @throws {TypeError} If `position` is not "first" or "last"
 * @throws {Error} If there is no `document` (not running in a browser)
 */
export function addCss(position = 'last') {
    if (position !== 'first' && position !== 'last') {
        throw new TypeError('addCss position must be "first" or "last"')
    }
    if (typeof document === 'undefined' || !document.head) {
        throw new Error('addCss is only available in a browser')
    }

    const head = document.head
    let style = document.getElementById(STYLE_ID)
    if (!style) {
        style = document.createElement('style')
        style.id = STYLE_ID
        style.textContent = cssText
    }

    if (position === 'last') {
        head.appendChild(style)
    } else {
        const others = Array.from(head.querySelectorAll('style, link[rel~="stylesheet"]')).filter((el) => el !== style)
        head.insertBefore(style, others.length > 0 ? others[0] : head.firstChild)
    }

    return style
}
