/**
 * DOM tests (using jsdom) for the browser-side features: builds tables with the
 * built node bundle, enables sorting and column reordering, then presses the sort
 * buttons, uses the arrow keys and simulates drag and drop.
 * Run with: npm test
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { buildTable, enableSorting, enableReordering, getJs } from '../dist/node/table-builder.min.mjs'

const sortingCase = JSON.parse(readFileSync(new URL('./data/sorting.json', import.meta.url), 'utf8'))
const reorderCase = JSON.parse(readFileSync(new URL('./data/reorder.json', import.meta.url), 'utf8'))

/**
 * Build the sorting test table in a fresh jsdom document with sorting enabled.
 * @return {{document: Document, stop: function(): void}} The document and the function that disables sorting
 */
function setup() {
    const html = buildTable(sortingCase.data, sortingCase.columns, { ...sortingCase.options, locale: 'en-GB' })
    const dom = new JSDOM(`<!doctype html><html><body><main>${html}</main></body></html>`)
    const { document } = dom.window
    const stop = enableSorting(document.querySelector('main'), { locale: 'en-GB' })
    return { document, stop }
}

/**
 * Get the text of a column from the body rows, in displayed order.
 * @param {Document} document The document
 * @param {number} column Column index
 * @return {string[]} Cell texts
 */
function columnTexts(document, column) {
    return Array.from(document.querySelectorAll('tbody tr')).map((row) => row.cells[column].textContent)
}

/**
 * Press the sort button of the column with the given heading.
 * @param {Document} document The document
 * @param {string} title Heading text
 * @return {Element} The column's `<th>`
 */
function press(document, title) {
    const th = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === title)
    th.querySelector('button.tb-sort').click()
    return th
}

/**
 * Get the `aria-sort` value of every heading.
 * @param {Document} document The document
 * @return {Object<string, (string|null)>} Heading text to aria-sort value
 */
function ariaSort(document) {
    return Object.fromEntries(
        Array.from(document.querySelectorAll('thead th')).map((th) => [th.textContent.trim(), th.getAttribute('aria-sort')]),
    )
}

const NAMES_INPUT_ORDER = ['Item 10', 'Item 2', 'item 1', 'Item 3', 'Item 20', 'Item 5', 'Item 7']

let passed = 0

/**
 * Run a named check.
 * @param {string} name Description
 * @param {Function} fn Assertions
 */
function check(name, fn) {
    fn()
    passed++
    console.log(`ok - ${name}`)
}

/**
 * Run a named check that waits for something, so must be awaited.
 * @param {string} name Description
 * @param {function(): Promise<void>} fn Assertions
 * @return {Promise<void>} Resolves when the check has passed
 */
async function checkAsync(name, fn) {
    await fn()
    passed++
    console.log(`ok - ${name}`)
}

/**
 * Wait for the mutation observers, which add the sort buttons to tables added to the page, to run.
 * @return {Promise<void>} Resolves after the observers have run
 */
function settle() {
    return new Promise((resolve) => setTimeout(resolve, 0))
}

check('starts sorted by the default column', () => {
    const { document } = setup()
    assert.deepEqual(ariaSort(document), { Name: null, Score: 'descending', Joined: null, Level: null, Notes: null })
    assert.deepEqual(columnTexts(document, 0), ['Item 2', 'Item 3', 'Item 5', 'Item 10', 'Item 20', 'Item 7', 'item 1'])
})

check('a text column cycles ascending, descending, none (input order)', () => {
    const { document } = setup()

    let th = press(document, 'Name')
    assert.equal(th.getAttribute('aria-sort'), 'ascending')
    assert.deepEqual(columnTexts(document, 0), ['item 1', 'Item 2', 'Item 3', 'Item 5', 'Item 7', 'Item 10', 'Item 20'])
    assert.equal(document.querySelector('th[aria-sort="descending"]'), null, 'previous column is cleared')

    th = press(document, 'Name')
    assert.equal(th.getAttribute('aria-sort'), 'descending')
    assert.deepEqual(columnTexts(document, 0), ['Item 20', 'Item 10', 'Item 7', 'Item 5', 'Item 3', 'Item 2', 'item 1'])

    th = press(document, 'Name')
    assert.equal(th.getAttribute('aria-sort'), null)
    assert.deepEqual(columnTexts(document, 0), NAMES_INPUT_ORDER)
})

check('numeric columns sort on the real value, with text and empty cells last', () => {
    const { document } = setup()

    // Score starts descending, so the first press removes sorting
    press(document, 'Score')
    assert.deepEqual(columnTexts(document, 0), NAMES_INPUT_ORDER)

    press(document, 'Score')
    assert.deepEqual(columnTexts(document, 1), ['-4.3', '7.5', '12.5', '92.0', '92.0', 'n/a', ''])
    assert.deepEqual(columnTexts(document, 0), ['Item 20', 'Item 10', 'Item 5', 'Item 2', 'Item 3', 'Item 7', 'item 1'])

    press(document, 'Score')
    assert.deepEqual(columnTexts(document, 1), ['92.0', '92.0', '12.5', '7.5', '-4.3', 'n/a', ''])
})

check('sorting another column clears the first and ties keep input order', () => {
    const { document } = setup()
    press(document, 'Level')
    assert.deepEqual(ariaSort(document), { Name: null, Score: null, Joined: null, Level: 'ascending', Notes: null })
    // 1, 2, 2, 3, 5, 10 then the empty cell. The two 2s keep input order (item 1 before Item 20).
    assert.deepEqual(columnTexts(document, 3), ['1', '2', '2', '3', '5', '10', ''])
    assert.deepEqual(columnTexts(document, 0), ['Item 2', 'item 1', 'Item 20', 'Item 10', 'Item 7', 'Item 3', 'Item 5'])
})

check('date text sorts correctly and nosort columns have no button', () => {
    const { document } = setup()
    press(document, 'Joined')
    assert.deepEqual(columnTexts(document, 2), [
        '2020-01-01', '2021-07-30', '2022-05-09', '2023-11-20', '2024-01-15', '2024-03-01', '2025-02-02',
    ])
    const notes = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === 'Notes')
    assert.equal(notes.querySelector('button'), null)
})

check('rows are moved, not rebuilt, and the focused button stays put', () => {
    const { document } = setup()
    const rowBefore = document.querySelector('tbody tr')
    const button = document.querySelector('thead th button')
    button.focus()
    button.click()
    assert.ok(Array.from(document.querySelectorAll('tbody tr')).includes(rowBefore))
    assert.equal(document.activeElement, button)
    assert.equal(document.querySelectorAll('tbody tr').length, 7)
})

check('a sort change is announced in the status region', () => {
    const { document } = setup()
    const status = document.querySelector('.tb-status')
    assert.equal(status.textContent, '')
    press(document, 'Name')
    assert.equal(status.textContent, 'Sorted by Name, ascending')
    press(document, 'Name')
    assert.equal(status.textContent, 'Sorted by Name, descending')
    press(document, 'Name')
    assert.equal(status.textContent, 'Sorting by Name removed')
})

check('clicks outside sort buttons are ignored and the listener can be removed', () => {
    const { document, stop } = setup()
    const before = columnTexts(document, 0)
    document.querySelector('thead th').click()
    document.querySelector('tbody td').click()
    assert.deepEqual(columnTexts(document, 0), before)

    stop()
    press(document, 'Name')
    assert.deepEqual(columnTexts(document, 0), before, 'no sorting after removing the listener')
})

await checkAsync('tables added later are sorted too (delegated listener and mutation observer)', async () => {
    const { document } = setup()
    const extra = document.createElement('div')
    extra.innerHTML = buildTable([{ n: 'b' }, { n: 'a' }], { n: 'N' })
    assert.equal(extra.querySelector('button'), null, 'no button until the table is in the page')
    document.querySelector('main').append(extra)
    await settle()
    extra.querySelector('button').click()
    assert.deepEqual(Array.from(extra.querySelectorAll('tbody td')).map((td) => td.textContent), ['a', 'b'])
})

check('sort buttons are not in the HTML: they are added when the sorting code runs', () => {
    const html = buildTable(sortingCase.data, sortingCase.columns, { ...sortingCase.options, locale: 'en-GB' })
    const dom = new JSDOM(`<!doctype html><html><body><main>${html}</main></body></html>`)
    const { document } = dom.window
    assert.equal(document.querySelectorAll('button').length, 0, 'plain headings before the code runs')
    assert.equal(document.querySelectorAll('th[data-tb-sortable]').length, 4)

    const stop = enableSorting(document.querySelector('main'), { locale: 'en-GB' })
    assert.equal(document.querySelectorAll('button.tb-sort').length, 4)
    assert.equal(document.querySelectorAll('th[data-tb-sortable] .tb-label').length, 0, 'every plain label is replaced')
    const name = document.querySelector('thead th')
    assert.equal(
        name.innerHTML,
        '<button type="button" class="tb-sort"><span class="tb-sort-label">Name</span><span class="tb-sort-icon" aria-hidden="true"></span></button>',
    )
    const notes = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === 'Notes')
    assert.equal(notes.querySelector('button'), null, 'nosort heading stays plain')

    // Running it again does not add second buttons
    enableSorting(document.querySelector('main'), { locale: 'en-GB' })
    assert.equal(document.querySelectorAll('button.tb-sort').length, 4)
    assert.equal(document.querySelectorAll('button.tb-sort button').length, 0)
    stop()
})

await checkAsync('sort and move buttons are both added to reorderable headings, and not after the code is removed', async () => {
    const dom = new JSDOM('<!doctype html><html><body><main></main></body></html>')
    const { document } = dom.window
    const stop = enableSorting(document.querySelector('main'))
    const stopMoving = enableReordering(document.querySelector('main'))
    const first = document.createElement('div')
    first.innerHTML = buildTable([{ a: 1, b: 2 }], { a: 'A', b: 'B' }, { reorderColumns: true })
    document.querySelector('main').append(first)
    await settle()
    assert.equal(first.querySelectorAll('.tb-head button.tb-sort').length, 2)
    assert.equal(first.querySelectorAll('.tb-head button.tb-move').length, 2)

    stop()
    stopMoving()
    const second = document.createElement('div')
    second.innerHTML = buildTable([{ a: 1 }], { a: 'A' }, { reorderColumns: true })
    document.querySelector('main').append(second)
    await settle()
    assert.equal(second.querySelectorAll('button').length, 0, 'the observers were disconnected')
    assert.equal(second.querySelectorAll('[draggable]').length, 0)
})

check('a status region is created when the markup does not have one', () => {
    const { document } = setup()
    document.querySelector('.tb-status').remove()
    press(document, 'Name')
    assert.equal(document.querySelector('.tb-status').textContent, 'Sorted by Name, ascending')
})

check('html columns sort by the text shown, not the markup', () => {
    const data = [{ n: '<b>b</b>' }, { n: '<i>a</i>' }, { n: 'Fish &amp; chips' }, { n: '<span>c</span>' }]
    const html = buildTable(data, { n: { title: 'N', html: true } }, { locale: 'en-GB' })
    const dom = new JSDOM(`<!doctype html><main>${html}</main>`)
    const { document } = dom.window
    enableSorting(document.querySelector('main'), { locale: 'en-GB' })
    document.querySelector('thead button').click()
    assert.deepEqual(columnTexts(document, 0), ['a', 'b', 'c', 'Fish & chips'].sort((a, b) => a.localeCompare(b, 'en-GB')))
    assert.ok(document.querySelector('tbody td b'), 'markup is real elements')
})

/**
 * Build the reorder test table in a fresh jsdom document with sorting and reordering enabled.
 * @return {{document: Document, window: Window, stop: function(): void}} Document, its window and the function that disables reordering
 */
function setupReorder() {
    const html = buildTable(reorderCase.data, reorderCase.columns, { ...reorderCase.options, locale: 'en-GB' })
    const dom = new JSDOM(`<!doctype html><html><body><main>${html}</main></body></html>`)
    const { document } = dom.window
    const main = document.querySelector('main')
    enableSorting(main, { locale: 'en-GB' })
    const stop = enableReordering(main)
    return { document, window: dom.window, stop }
}

/**
 * Get the heading texts in displayed order.
 * @param {Document} document The document
 * @return {string[]} Heading texts
 */
function headingTexts(document) {
    return Array.from(document.querySelectorAll('thead th')).map((th) => th.textContent.trim())
}

/**
 * Press an arrow key on the move button of the heading with the given title.
 * @param {Document} document The document
 * @param {Window} window The window
 * @param {string} title Heading text
 * @param {string} key Key name
 * @param {object} [init] Extra KeyboardEvent properties (modifier keys)
 * @return {{button: Element, event: KeyboardEvent}} The button and the dispatched event
 */
function pressKey(document, window, title, key, init = {}) {
    const th = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === title)
    const button = th.querySelector('button.tb-move')
    button.focus()
    const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
    button.dispatchEvent(event)
    return { button, event }
}

/**
 * Simulate dragging one heading onto another.
 * jsdom does not do layout, so the target heading's box is faked: it is 100px wide starting at x = 0.
 * @param {Document} document The document
 * @param {Window} window The window
 * @param {string} from Title of the dragged heading
 * @param {string} onto Title of the heading dropped on
 * @param {'start'|'end'} half Which half of the target heading the pointer is over
 * @param {boolean} [drop] False to stop after the dragover (no drop)
 * @return {{over: Event, drop: Event|undefined, data: Object<string, string>}} Dispatched events and the data set on the drag
 */
function dragTo(document, window, from, onto, half, drop = true) {
    const find = (title) => Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === title)
    const source = find(from)
    const target = find(onto)
    target.getBoundingClientRect = () => ({ left: 0, width: 100, right: 100, top: 0, bottom: 20, height: 20 })

    const data = {}
    const dataTransfer = { setData: (type, value) => { data[type] = value }, effectAllowed: '', dropEffect: '' }
    const make = (type, props = {}) => {
        const event = new window.Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
        Object.entries(props).forEach(([name, value]) => Object.defineProperty(event, name, { value }))
        return event
    }

    source.dispatchEvent(make('dragstart'))
    const clientX = half === 'start' ? 10 : 90
    const over = make('dragover', { clientX })
    target.dispatchEvent(over)
    let dropEvent
    if (drop) {
        dropEvent = make('drop', { clientX })
        target.dispatchEvent(dropEvent)
    }
    source.dispatchEvent(make('dragend'))
    return { over, drop: dropEvent, data }
}

check('move buttons are not in the HTML: they are added when the reordering code runs', () => {
    const html = buildTable(reorderCase.data, reorderCase.columns, { ...reorderCase.options, locale: 'en-GB' })
    const dom = new JSDOM(`<!doctype html><html><body><main>${html}</main></body></html>`)
    const { document } = dom.window
    assert.equal(document.querySelectorAll('button').length, 0, 'plain headings before the code runs')
    assert.equal(document.querySelectorAll('[draggable]').length, 0)
    assert.equal(document.querySelectorAll('th[data-tb-reorderable]').length, 5)

    const stop = enableReordering(document.querySelector('main'))
    assert.equal(document.querySelectorAll('thead th[draggable="true"]').length, 5)
    assert.equal(document.querySelectorAll('thead .tb-head > button.tb-move').length, 5)
    const team = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === 'Team')
    assert.equal(
        team.innerHTML,
        '<div class="tb-head"><button type="button" class="tb-move" aria-label="Move column Team. The left and right arrow keys move it." aria-keyshortcuts="ArrowLeft ArrowRight"></button><span class="tb-label">Team</span></div>',
    )

    // Running it again does not add second buttons
    enableReordering(document.querySelector('main'))
    assert.equal(document.querySelectorAll('button.tb-move').length, 5)
    assert.equal(document.querySelectorAll('.tb-head .tb-head').length, 0)
    stop()
})

check('reorder: arrow keys move a column, with every row, and keep focus', () => {
    const { document, window } = setupReorder()
    assert.deepEqual(headingTexts(document), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])
    const firstRow = Array.from(document.querySelectorAll('tbody tr')[0].cells).map((c) => c.textContent)
    assert.deepEqual(firstRow, ['Katherine', 'Orbits', '101', 'Hampton', 'n4'])

    const { button, event } = pressKey(document, window, 'Team', 'ArrowRight')
    assert.ok(event.defaultPrevented)
    assert.deepEqual(headingTexts(document), ['Name', 'Age', 'Team', 'City', 'Notes <& more>'])
    assert.deepEqual(
        Array.from(document.querySelectorAll('tbody tr')[0].cells).map((c) => c.textContent),
        ['Katherine', '101', 'Orbits', 'Hampton', 'n4'],
    )
    assert.equal(document.activeElement, button, 'focus stays on the moved column')
    assert.equal(document.querySelector('.tb-status').textContent, 'Moved Team to position 3 of 5')

    pressKey(document, window, 'Team', 'ArrowLeft')
    pressKey(document, window, 'Team', 'ArrowLeft')
    assert.deepEqual(headingTexts(document), ['Team', 'Name', 'Age', 'City', 'Notes <& more>'])
    assert.equal(document.querySelector('.tb-status').textContent, 'Moved Team to position 1 of 5')
})

check('reorder: moving past either end is announced and does nothing', () => {
    const { document, window } = setupReorder()
    pressKey(document, window, 'Name', 'ArrowLeft')
    assert.deepEqual(headingTexts(document), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])
    assert.equal(document.querySelector('.tb-status').textContent, 'Name is already the first column')
    pressKey(document, window, 'Notes <& more>', 'ArrowRight')
    assert.equal(document.querySelector('.tb-status').textContent, 'Notes <& more> is already the last column')
})

check('reorder: other keys and modified arrow keys are ignored', () => {
    const { document, window } = setupReorder()
    for (const [key, init] of [['Enter', {}], ['ArrowDown', {}], ['ArrowRight', { altKey: true }], ['ArrowRight', { ctrlKey: true }], ['ArrowRight', { shiftKey: true }], ['ArrowRight', { metaKey: true }]]) {
        const { event } = pressKey(document, window, 'Team', key, init)
        assert.equal(event.defaultPrevented, false, `${key} ${JSON.stringify(init)}`)
    }
    assert.deepEqual(headingTexts(document), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])
})

check('reorder: dragging a heading onto the first or second half of another places it before or after', () => {
    const { document, window } = setupReorder()

    const first = dragTo(document, window, 'Name', 'City', 'end')
    assert.ok(first.over.defaultPrevented, 'dragover allows the drop')
    assert.ok(first.drop.defaultPrevented)
    assert.equal(first.data['text/plain'], 'Name', 'Firefox needs drag data')
    assert.deepEqual(headingTexts(document), ['Team', 'Age', 'City', 'Name', 'Notes <& more>'])
    assert.equal(document.querySelector('.tb-status').textContent, 'Moved Name to position 4 of 5')
    assert.deepEqual(
        Array.from(document.querySelectorAll('tbody tr')[0].cells).map((c) => c.textContent),
        ['Orbits', '101', 'Hampton', 'Katherine', 'n4'],
    )

    dragTo(document, window, 'Name', 'Team', 'start')
    assert.deepEqual(headingTexts(document), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])

    dragTo(document, window, 'Notes <& more>', 'Team', 'start')
    assert.deepEqual(headingTexts(document), ['Name', 'Notes <& more>', 'Team', 'Age', 'City'])

    dragTo(document, window, 'Name', 'City', 'start')
    assert.deepEqual(headingTexts(document), ['Notes <& more>', 'Team', 'Age', 'Name', 'City'])
})

check('reorder: dropping a column where it already is changes nothing', () => {
    const { document, window } = setupReorder()
    dragTo(document, window, 'Team', 'Team', 'start')
    dragTo(document, window, 'Team', 'Team', 'end')
    dragTo(document, window, 'Team', 'Age', 'start')
    dragTo(document, window, 'Team', 'Name', 'end')
    assert.deepEqual(headingTexts(document), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])
    assert.equal(document.querySelector('.tb-status').textContent, '', 'nothing announced')
})

check('reorder: the drop position is marked while dragging and cleared afterwards', () => {
    const { document, window } = setupReorder()

    dragTo(document, window, 'Name', 'City', 'start', false)
    assert.equal(document.querySelectorAll('.tb-drop-before, .tb-drop-after').length, 0, 'cleared by dragend')

    // Look at the markers between the dragover and the end of the drag
    const find = (title) => Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === title)
    const source = find('Name')
    const target = find('City')
    target.getBoundingClientRect = () => ({ left: 0, width: 100 })
    const dataTransfer = { setData() {} }
    const make = (type, clientX) => {
        const event = new window.Event(type, { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
        Object.defineProperty(event, 'clientX', { value: clientX })
        return event
    }
    source.dispatchEvent(make('dragstart', 0))
    target.dispatchEvent(make('dragover', 10))
    assert.ok(target.classList.contains('tb-drop-before'))
    target.dispatchEvent(make('dragover', 90))
    assert.ok(target.classList.contains('tb-drop-after'))
    assert.ok(!target.classList.contains('tb-drop-before'), 'only one marker at a time')
    source.dispatchEvent(make('dragend', 0))
    assert.equal(document.querySelectorAll('.tb-drop-before, .tb-drop-after').length, 0)
})

check('reorder: sorting keeps working after columns are moved', () => {
    const { document, window } = setupReorder()
    pressKey(document, window, 'Age', 'ArrowLeft')
    pressKey(document, window, 'Age', 'ArrowLeft')
    assert.deepEqual(headingTexts(document), ['Age', 'Name', 'Team', 'City', 'Notes <& more>'])
    assert.equal(document.querySelector('th[aria-sort]').textContent.trim(), 'Age', 'aria-sort moves with its column')
    assert.deepEqual(columnTexts(document, 0), ['101', '85', '41', '36'], 'still sorted by age descending')

    press(document, 'Name')
    assert.deepEqual(columnTexts(document, 1), ['Ada', 'Alan', 'Grace', 'Katherine'])
    press(document, 'Name')
    assert.deepEqual(columnTexts(document, 1), ['Katherine', 'Grace', 'Alan', 'Ada'])
})

await checkAsync('reorder: only matching tables react, and the listeners can be removed', async () => {
    const { document, window, stop } = setupReorder()

    // Headings of a table built without reorderColumns are not draggable
    const plain = document.createElement('div')
    plain.innerHTML = buildTable([{ a: 1 }, { a: 2 }], { a: 'A', b: 'B' })
    document.querySelector('main').append(plain)
    assert.equal(plain.querySelectorAll('[draggable]').length, 0)
    plain.querySelector('th').dispatchEvent(new window.Event('dragstart', { bubbles: true }))

    // A drag that starts in one table cannot be dropped on another
    const other = document.createElement('div')
    other.innerHTML = buildTable([{ a: 1 }], { a: 'A', b: 'B' }, { reorderColumns: true })
    document.querySelector('main').append(other)
    await settle()
    const otherTh = other.querySelector('thead th')
    otherTh.getBoundingClientRect = () => ({ left: 0, width: 100 })
    const source = Array.from(document.querySelectorAll('thead th')).find((el) => el.textContent.trim() === 'Name')
    source.dispatchEvent(new window.Event('dragstart', { bubbles: true }))
    const drop = new window.Event('drop', { bubbles: true, cancelable: true })
    otherTh.dispatchEvent(drop)
    assert.equal(drop.defaultPrevented, false, 'drop on another table is ignored')
    source.dispatchEvent(new window.Event('dragend', { bubbles: true }))

    stop()
    const { event } = pressKey(document, window, 'Team', 'ArrowRight')
    assert.equal(event.defaultPrevented, false)
    assert.deepEqual(headingTexts(document).slice(0, 5), ['Name', 'Team', 'Age', 'City', 'Notes <& more>'])
})

check('reorder: enableReordering needs a DOM', () => {
    assert.throws(() => enableReordering(), TypeError)
})

// Loading the library where a global `document` exists switches everything on without any calls.
// A query string gives a fresh module instance, and the global is only set while it loads.
const autoDom = new JSDOM('<!doctype html><html><body><main></main></body></html>')
globalThis.document = autoDom.window.document
const auto = await import('../dist/node/table-builder.min.mjs?auto')
delete globalThis.document

await checkAsync('auto: sorting works with no enableSorting call', async () => {
    const { document } = autoDom.window
    document.querySelector('main').innerHTML = auto.buildTable(sortingCase.data, sortingCase.columns, { ...sortingCase.options, locale: 'en-GB' })
    await settle()
    press(document, 'Name')
    assert.deepEqual(columnTexts(document, 0), ['item 1', 'Item 2', 'Item 3', 'Item 5', 'Item 7', 'Item 10', 'Item 20'])
})

await checkAsync('auto: reordering works with no enableReordering call, for tables added later', async () => {
    const { document } = autoDom.window
    const host = document.createElement('div')
    host.innerHTML = auto.buildTable([{ a: 1, b: 2 }], { a: 'A', b: 'B' }, { reorderColumns: true })
    document.body.append(host)
    await settle()
    const button = host.querySelector('thead th button.tb-move')
    button.dispatchEvent(new autoDom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    assert.deepEqual(Array.from(host.querySelectorAll('thead th')).map((th) => th.textContent.trim()), ['B', 'A'])
})

check('auto: calling enableSorting again replaces the listener rather than sorting twice', () => {
    const { document } = autoDom.window
    const main = document.querySelector('main')
    auto.enableSorting(document, { locale: 'en-GB' })
    auto.enableSorting(main, { locale: 'en-GB' })
    press(document, 'Name') // was ascending from the earlier check, so this goes to descending
    assert.equal(document.querySelector('thead th').getAttribute('aria-sort'), 'descending')
})

// addCss uses the global `document` when it is called. The browser bundle embeds the stylesheet.
const cssDom = new JSDOM('<!doctype html><html><head><link rel="stylesheet" href="a.css"><style id="mine">p{}</style></head><body></body></html>')
const browserLib = await import('../dist/browser/table-builder.min.mjs?css')

/**
 * Call a function with the global `document` set to the CSS test document.
 * @param {function(): *} fn Function to call
 * @return {*} The function's result
 */
function withCssDom(fn) {
    globalThis.document = cssDom.window.document
    try {
        return fn()
    } finally {
        delete globalThis.document
    }
}

/**
 * Get the ids of the head's stylesheet elements, in order (links are shown as "link").
 * @return {string[]} Ids
 */
function headSheets() {
    return Array.from(cssDom.window.document.head.querySelectorAll('style, link')).map((el) => el.id || el.localName)
}

check('addCss: "first" adds the style element before the other stylesheets', () => {
    const style = withCssDom(() => browserLib.addCss('first'))
    assert.equal(style.localName, 'style')
    assert.ok(style.textContent.includes('.tb-wrapper'), 'has the embedded CSS')
    assert.ok(!style.textContent.includes('sourceMappingURL'))
    assert.deepEqual(headSheets(), ['tb-styles', 'link', 'mine'])
})

check('addCss: "last" moves the existing style element to the end rather than adding another', () => {
    const style = withCssDom(() => browserLib.addCss('last'))
    assert.deepEqual(headSheets(), ['link', 'mine', 'tb-styles'])
    assert.equal(cssDom.window.document.querySelectorAll('#tb-styles').length, 1)
    assert.equal(withCssDom(() => browserLib.addCss()), style, 'defaults to "last"')
})

check('addCss: rejects an invalid position', () => {
    assert.throws(() => withCssDom(() => browserLib.addCss('middle')), TypeError)
})

// The text from getJs is what a server puts in a page: run it in a window and check it is self-contained.
const jsDom = new JSDOM('<!doctype html><html><body><main></main></body></html>', { runScripts: 'outside-only' })
jsDom.window.eval(getJs())

await checkAsync('getJs: the script text enables sorting for tables added after it ran', async () => {
    const { document } = jsDom.window
    document.querySelector('main').innerHTML = buildTable(sortingCase.data, sortingCase.columns, { ...sortingCase.options, locale: 'en-GB' })
    await settle()
    press(document, 'Name')
    assert.deepEqual(columnTexts(document, 0), ['item 1', 'Item 2', 'Item 3', 'Item 5', 'Item 7', 'Item 10', 'Item 20'])
})

await checkAsync('getJs: the script text enables column reordering', async () => {
    const { document, KeyboardEvent } = jsDom.window
    const host = document.createElement('div')
    host.innerHTML = buildTable([{ a: 1, b: 2 }], { a: 'A', b: 'B' }, { reorderColumns: true })
    document.body.append(host)
    await settle()
    const button = host.querySelector('thead th button.tb-move')
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    assert.deepEqual(Array.from(host.querySelectorAll('thead th')).map((th) => th.textContent.trim()), ['B', 'A'])
})

check('getJs: running the script a second time does not sort twice', () => {
    const { document } = jsDom.window
    jsDom.window.eval(getJs())
    press(document, 'Name') // was ascending, so now descending
    assert.equal(document.querySelector('thead th').getAttribute('aria-sort'), 'descending')
})

console.log(`\n${passed} DOM checks passed`)
