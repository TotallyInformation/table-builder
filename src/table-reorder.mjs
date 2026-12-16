/**
 * Browser-side column reordering for tables made by `buildTable` with the
 * `reorderColumns` option.
 *
 * Columns can be moved by dragging a heading onto another heading, or from the
 * keyboard (left/right arrow keys while the heading's move button has focus), so
 * the feature does not depend on a pointer (WCAG 2.2 SC 2.5.7).
 *
 * `buildTable` does not put the move buttons in the HTML: reorderable headings are only marked
 * `data-tb-reorderable`. The move button, and `draggable="true"`, are added here, so a table shown
 * without this code has no controls that do nothing.
 *
 * This needs a DOM. It does nothing at import time (the entry point enables it on the
 * document when there is one), so importing the module in node.js is safe.
 */
import { announce, claim, listenerTarget, watchAdded } from './table-dom.mjs'

/** Function that removes the reorder listeners, for each element or document that has them */
const active = new WeakMap()

/** Events that have already been handled (see `claim`) */
const handled = new WeakSet()

/** Selector for the keyboard/handle button inside a draggable heading */
const MOVE_BUTTON = 'button.tb-move'

/** Selector for the headings that `buildTable` marked as reorderable */
const REORDERABLE_HEADING = 'thead th[data-tb-reorderable]'

/** Classes that mark the drop position while dragging */
const DROP_CLASSES = ['tb-drop-before', 'tb-drop-after']

/**
 * Make a reorderable heading draggable and give it its move button: the heading's content is
 * wrapped as `<div class="tb-head"><button type="button" class="tb-move" …></button>content</div>`.
 * Does nothing if the heading already has its move button.
 * @param {Element} th A `th[data-tb-reorderable]`
 */
function addMoveButton(th) {
    if (th.querySelector(MOVE_BUTTON)) return

    const doc = th.ownerDocument
    const title = titleOf(th)

    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'tb-move'
    button.setAttribute('aria-label', `Move column ${title}. The left and right arrow keys move it.`)
    button.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight')

    const head = doc.createElement('div')
    head.className = 'tb-head'
    head.append(button, ...th.childNodes)

    th.setAttribute('draggable', 'true')
    th.append(head)
}

/**
 * Add the move buttons to the reorderable headings in a node that has been added to the page.
 * @param {Node} node Added node
 */
function addMoveButtonsIn(node) {
    if (node.nodeType !== 1) return
    if (node.matches(REORDERABLE_HEADING)) addMoveButton(node)
    node.querySelectorAll(REORDERABLE_HEADING).forEach(addMoveButton)
}

/**
 * Find the draggable column heading that an event target is in.
 * @param {*} node Event target
 * @return {Element|null} The `<th>`, or null
 */
function headingOf(node) {
    return node && typeof node.closest === 'function' ? node.closest('thead th[draggable="true"]') : null
}

/**
 * Get a column heading's text.
 * @param {Element} th Column heading
 * @return {string} Heading text
 */
function titleOf(th) {
    return (th.textContent ?? '').trim()
}

/**
 * Is the element displayed right-to-left?
 * @param {Element} el Element
 * @return {boolean} True if right-to-left
 */
function isRtl(el) {
    try {
        return el.ownerDocument.defaultView.getComputedStyle(el).direction === 'rtl'
    } catch (e) {
        return false
    }
}

/**
 * Move one column of a table: its heading and its cell in every body row.
 * @param {HTMLTableElement} table The table
 * @param {number} from Current column index
 * @param {number} to Column index it should have afterwards
 */
function moveColumn(table, from, to) {
    for (const row of Array.from(table.rows)) {
        const cells = row.cells
        if (from >= cells.length) continue

        const cell = cells[from]
        const reference = to > from ? cells[to + 1] : cells[to]
        row.insertBefore(cell, reference ?? null)
    }
}

/**
 * Remove the drop markers from a table.
 * @param {Element|undefined} table The table
 */
function clearMarks(table) {
    if (!table) return
    table.querySelectorAll(`.${DROP_CLASSES.join(', .')}`).forEach((el) => el.classList.remove(...DROP_CLASSES))
}

/**
 * Work out where a dragged column would end up if it were dropped on a heading.
 * Dropping on the half of a heading nearest the start of the row places the column before it,
 * the other half places it after it.
 * @param {Element} th Heading under the pointer
 * @param {number} clientX Pointer position
 * @param {number} from Index of the dragged column
 * @return {{before: boolean, to: number}} Which side of `th` the pointer is on and the dragged column's new index
 */
function dropTarget(th, clientX, from) {
    const rect = th.getBoundingClientRect()
    const inFirstHalf = clientX < rect.left + rect.width / 2
    const before = isRtl(th) ? !inFirstHalf : inFirstHalf
    const gap = before ? th.cellIndex : th.cellIndex + 1
    return { before, to: gap > from ? gap - 1 : gap }
}

/**
 * Make the column headings of every table built with `reorderColumns` inside `root` draggable,
 * add their move buttons, and make the buttons respond to the left/right arrow keys.
 * Uses delegated listeners and a mutation observer, so tables added to `root` later also work
 * (the buttons for those appear in the next microtask, before the browser paints).
 * Importing the library in a browser already does this for the whole document, so calling this is
 * not normally needed. Calling it again for the same `root` replaces the earlier listeners.
 * Browser only: needs a DOM.
 * @param {Element|Document} [root] Element (or document) containing the tables. Defaults to `document`.
 * @return {function(): void} Function that removes the listeners
 */
export function enableReordering(root) {
    const target = listenerTarget(root, 'enableReordering')

    active.get(target)?.()

    /** @type {{table: Element, from: number}|undefined} The column being dragged */
    let drag

    /**
     * Finish a drag, whether or not it was dropped.
     */
    const finish = () => {
        clearMarks(drag?.table)
        drag = undefined
    }

    /**
     * Move a column and tell assistive technology.
     * @param {Element} table The table
     * @param {Element} th Heading of the column that moved (before the move)
     * @param {number} to New column index
     */
    const move = (table, th, to) => {
        const title = titleOf(th)
        moveColumn(table, th.cellIndex, to)
        announce(table, `Moved ${title} to position ${to + 1} of ${th.parentElement.cells.length}`)
    }

    const onDragStart = (event) => {
        const th = headingOf(event.target)
        if (!th || !claim(handled, event)) return

        drag = { table: th.closest('table'), from: th.cellIndex }
        if (event.dataTransfer) {
            event.dataTransfer.effectAllowed = 'move'
            // Firefox only starts a drag if some data is set
            try {
                event.dataTransfer.setData('text/plain', titleOf(th))
            } catch (e) {
                // Ignore: not supported
            }
        }
    }

    const onDragOver = (event) => {
        const th = headingOf(event.target)
        if (!drag || !th || th.closest('table') !== drag.table || !claim(handled, event)) return

        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'

        clearMarks(drag.table)
        const { before, to } = dropTarget(th, event.clientX, drag.from)
        if (to !== drag.from) th.classList.add(before ? 'tb-drop-before' : 'tb-drop-after')
    }

    const onDrop = (event) => {
        const th = headingOf(event.target)
        if (!drag || !th || th.closest('table') !== drag.table || !claim(handled, event)) return

        event.preventDefault()
        const { table, from } = drag
        const { to } = dropTarget(th, event.clientX, from)
        finish()

        if (to !== from) move(table, table.tHead.rows[0].cells[from], to)
    }

    const onKeyDown = (event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

        const source = event.target
        const button = source && typeof source.closest === 'function' ? source.closest(MOVE_BUTTON) : null
        const th = button ? button.closest('th') : null
        const table = th ? th.closest('table') : null
        if (!th || !table || !claim(handled, event)) return

        event.preventDefault()

        const step = (event.key === 'ArrowRight') === isRtl(table) ? -1 : 1
        const to = th.cellIndex + step
        const count = th.parentElement.cells.length

        if (to < 0 || to >= count) {
            announce(table, `${titleOf(th)} is already the ${to < 0 ? 'first' : 'last'} column`)
            return
        }

        move(table, th, to)
        // Moving an element in the DOM can drop its focus
        button.focus()
    }

    const listeners = {
        dragstart: onDragStart,
        dragover: onDragOver,
        drop: onDrop,
        dragend: finish,
        keydown: onKeyDown,
    }

    for (const [name, listener] of Object.entries(listeners)) target.addEventListener(name, listener)

    target.querySelectorAll(REORDERABLE_HEADING).forEach(addMoveButton)
    const unwatch = watchAdded(target, addMoveButtonsIn)

    const stop = () => {
        for (const [name, listener] of Object.entries(listeners)) target.removeEventListener(name, listener)
        unwatch()
        finish()
        if (active.get(target) === stop) active.delete(target)
    }
    active.set(target, stop)
    return stop
}
