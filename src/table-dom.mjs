/**
 * Small DOM helpers shared by the browser-side features (sorting, column reordering).
 * Nothing here runs at import time, so importing the module in node.js is safe.
 */

/**
 * Show a message to assistive technology in the table's status region,
 * creating the region if the markup doesn't already have one.
 * @param {Element} table The table
 * @param {string} message Message text
 */
export function announce(table, message) {
    const host = table.closest('.tb-wrapper') ?? table.parentElement
    if (!host) return

    let status = Array.from(host.children).find((el) => el.classList.contains('tb-status'))
    if (!status) {
        status = host.ownerDocument.createElement('div')
        status.className = 'tb-status'
        status.setAttribute('role', 'status')
        host.append(status)
    }
    status.textContent = message
}

/**
 * Call a function for every node that is added to an element or document from now on (at any depth).
 * The calls are made in a microtask, so before the browser paints the added nodes.
 * Does nothing where there is no `MutationObserver`.
 * @param {Element|Document} target Element or document to watch
 * @param {function(Node): void} callback Called with each added node
 * @return {function(): void} Function that stops watching
 */
export function watchAdded(target, callback) {
    const win = (target.ownerDocument ?? target).defaultView
    if (!win || typeof win.MutationObserver !== 'function') return () => {}

    const observer = new win.MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach(callback)))
    observer.observe(target, { childList: true, subtree: true })
    return () => observer.disconnect()
}

/**
 * Claim an event for one listener, so that it is only handled once even when
 * several roots that contain the table have listeners (for example the automatic
 * listeners on the document plus a listener added with a different locale on a
 * container). The innermost listener runs first, so it wins.
 * @param {WeakSet<object>} handled Events already handled by the feature
 * @param {Event} event The event
 * @return {boolean} True if the caller should handle the event, false if it has already been handled
 */
export function claim(handled, event) {
    if (handled.has(event)) return false
    handled.add(event)
    return true
}

/** Marks a document that already has the automatic listeners. A registered symbol, so that separate copies of
 * the library (for example the full bundle and the stand-alone client script) all see the same mark.
 */
const AUTO_MARK = Symbol.for('table-builder.auto')

/**
 * Switch on sorting and column reordering for a whole document, but only if no copy of the library has
 * already done so (otherwise every click would be handled by two listeners).
 * Does nothing when there is no `document`, so it is safe to call at import time anywhere.
 * @param {function(Document): *} enableSorting The `enableSorting` function
 * @param {function(Document): *} enableReordering The `enableReordering` function
 */
export function enableAutomatically(enableSorting, enableReordering) {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
    if (document[AUTO_MARK]) return
    document[AUTO_MARK] = true
    enableSorting(document)
    enableReordering(document)
}

/**
 * Work out which element to attach delegated listeners to.
 * @param {Element|Document} [root] Element or document. Defaults to `document`.
 * @param {string} name Name of the calling function, for the error message
 * @return {Element|Document} The element or document
 */
export function listenerTarget(root, name) {
    const target = root ?? (typeof document === 'undefined' ? undefined : document)
    if (!target || typeof target.addEventListener !== 'function') {
        throw new TypeError(`${name} needs a DOM element or document`)
    }
    return target
}
