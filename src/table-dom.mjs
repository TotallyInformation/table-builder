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
