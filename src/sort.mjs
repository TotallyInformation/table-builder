/**
 * Sorting helpers shared by the HTML generator (default sort) and the
 * browser-side click handler, so that both order rows identically.
 * No DOM or node-only APIs are used.
 *
 * A "sort key" is a finite number, a trimmed non-empty string, or null (empty cell).
 */

/**
 * Create a collator for comparing text keys. Numbers inside text are compared
 * numerically ("Item 2" sorts before "Item 10") and case/accents are ignored.
 * @param {string|string[]} [locale] Locale(s). Defaults to the runtime's locale. An invalid locale falls back to the default.
 * @return {Intl.Collator} Collator
 */
export function createCollator(locale) {
    const opts = { numeric: true, sensitivity: 'base' }
    try {
        return new Intl.Collator(locale, opts)
    } catch (e) {
        return new Intl.Collator(undefined, opts)
    }
}

/**
 * Compare two sort keys.
 * Empty keys (null) always sort last and numbers always sort before text,
 * whichever direction is used. Otherwise the direction reverses the order.
 * @param {number|string|null} a First key
 * @param {number|string|null} b Second key
 * @param {'asc'|'desc'} direction Sort direction
 * @param {Intl.Collator} collator Collator used for text keys
 * @return {number} Negative if a sorts first, positive if b sorts first, otherwise 0
 */
export function compareSortKeys(a, b, direction, collator) {
    const aEmpty = a === null || a === undefined
    const bEmpty = b === null || b === undefined
    if (aEmpty || bEmpty) {
        return aEmpty === bEmpty ? 0 : (aEmpty ? 1 : -1)
    }

    const aNum = typeof a === 'number'
    const bNum = typeof b === 'number'
    if (aNum !== bNum) return aNum ? -1 : 1

    const result = aNum ? a - b : collator.compare(a, b)
    return direction === 'desc' ? -result : result
}
