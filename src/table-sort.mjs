/**
 * Browser-side column sorting for tables made by `buildTable`.
 *
 * This part of the module needs a DOM. It does nothing at import time (the
 * entry point enables it on the document when there is one), so importing the
 * module in node.js is safe.
 */
import { createCollator, compareSortKeys } from './sort.mjs'
import { announce, claim, listenerTarget } from './table-dom.mjs'

/** Function that removes the sort listener, for each element or document that has one */
const active = new WeakMap()

/** Click events that have already been handled (see `claim`) */
const handled = new WeakSet()

/** Next sort state when a sort button is pressed: none -> asc -> desc -> none */
const NEXT = { none: 'asc', asc: 'desc', desc: 'none' }

/** Sort state to `aria-sort` attribute value */
const ARIA_VALUE = { asc: 'ascending', desc: 'descending' }

/** `aria-sort` attribute value to sort state */
const FROM_ARIA = { ascending: 'asc', descending: 'desc' }

/**
 * Get the sort key of a table cell: the numeric `data-tb-sort` value if present,
 * otherwise the cell's trimmed text. Empty cells have a null key.
 * @param {Element|undefined} cell Table cell
 * @return {number|string|null} Sort key
 */
function cellKey(cell) {
    if (!cell) return null

    const attr = cell.getAttribute('data-tb-sort')
    if (attr !== null) {
        const num = Number(attr)
        if (Number.isFinite(num)) return num
    }

    const text = (cell.textContent ?? '').trim()
    return text === '' ? null : text
}

/**
 * Handle a press of a sort button: cycle that column none -> asc -> desc -> none,
 * clear the other columns' sort state and reorder the body rows.
 * "none" restores the original input order (from each row's `data-tb-index`).
 * @param {Element} button The pressed `button.tb-sort`
 * @param {Intl.Collator} collator Collator for text keys
 */
function sortByButton(button, collator) {
    const th = button.closest('th')
    const table = th ? th.closest('table') : null
    const tbody = table ? table.tBodies[0] : null
    if (!th || !table || !tbody) return

    const current = FROM_ARIA[th.getAttribute('aria-sort')] ?? 'none'
    const next = NEXT[current]

    table.querySelectorAll('thead th[aria-sort]').forEach((el) => el.removeAttribute('aria-sort'))
    if (next !== 'none') th.setAttribute('aria-sort', ARIA_VALUE[next])

    const column = th.cellIndex
    const rows = Array.from(tbody.rows).map((row, position) => {
        const attr = row.getAttribute('data-tb-index')
        const index = attr === null ? Number.NaN : Number(attr)
        return {
            row,
            order: Number.isFinite(index) ? index : position,
            key: next === 'none' ? null : cellKey(row.cells[column]),
        }
    })

    rows.sort((a, b) => {
        const byKey = next === 'none' ? 0 : compareSortKeys(a.key, b.key, next, collator)
        return byKey || a.order - b.order
    })
    tbody.append(...rows.map((entry) => entry.row))

    const label = (button.textContent ?? '').trim()
    announce(
        table,
        next === 'none'
            ? `Sorting by ${label} removed`
            : `Sorted by ${label}, ${ARIA_VALUE[next]}`,
    )
}

/**
 * Make the sort buttons of every table built by `buildTable` inside `root` work.
 * Uses a single delegated click listener, so tables added to `root` later also work.
 * Importing the library in a browser already does this for the whole document, so calling
 * this is only needed to set a different locale for part of the page (or for the document).
 * Calling it again for the same `root` replaces the earlier listener. Browser only: needs a DOM.
 * @param {Element|Document} [root] Element (or document) containing the tables. Defaults to `document`.
 * @param {object} [options] Optional settings
 * @param {string|string[]} [options.locale] Locale(s) used to compare text. Defaults to the browser's locale.
 * @return {function(): void} Function that removes the listener
 */
export function enableSorting(root, options = {}) {
    const target = listenerTarget(root, 'enableSorting')
    const collator = createCollator(options?.locale)

    active.get(target)?.()

    const onClick = (event) => {
        const source = event.target
        const button = source && typeof source.closest === 'function' ? source.closest('button.tb-sort') : null
        if (button && claim(handled, event)) sortByButton(button, collator)
    }

    target.addEventListener('click', onClick)

    const stop = () => {
        target.removeEventListener('click', onClick)
        if (active.get(target) === stop) active.delete(target)
    }
    active.set(target, stop)
    return stop
}
