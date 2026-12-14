/**
 * Table Builder - creates accessible HTML tables from an array of objects.
 *
 * `buildTable` is pure string generation: no DOM or node-only APIs are used so
 * it works unchanged in both node.js and the browser. `enableSorting` and
 * `enableReordering` are the only parts that need a DOM. When the module is loaded
 * where there is a `document` (a browser) they are switched on for the whole
 * document automatically, so sorting and reordering just work for any table
 * built with `buildTable`, now or later. In node.js nothing touches the DOM.
 */
import { createCollator, compareSortKeys } from './sort.mjs'
import { enableSorting } from './table-sort.mjs'
import { enableReordering } from './table-reorder.mjs'
import { getCssPath, getCss, addCss } from './table-css.mjs'

export { enableSorting, enableReordering, getCssPath, getCss, addCss }

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    enableSorting(document)
    enableReordering(document)
}

/** Default column type when none is given */
const DEFAULT_TYPE = 'any'

/** Column types treated as numeric (keep in sync with the right-aligned types in table-builder.css) */
const NUMERIC_TYPES = new Set(['number', 'integer', 'decimal', 'currency'])

/** Largest number of decimal places accepted for `dp` (the limit of older Intl implementations) */
const MAX_DP = 20

/** Prefix used for all generated CSS classes */
const CSS_PREFIX = 'tb'

/** Escape a value so it is safe to place in HTML text or a double/single quoted attribute.
 * @param {*} value Value to escape (coerced to string)
 * @return {string} Escaped string
 */
function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;')
}

/** Convert any data value into display text (unescaped).
 * @param {*} value Cell value
 * @return {string} Text to display
 */
function formatValue(value) {
    if (value === null || value === undefined) return ''
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? '' : value.toISOString()
    }
    if (typeof value === 'object') {
        try {
            return JSON.stringify(value)
        } catch (e) {
            return String(value)
        }
    }
    return String(value)
}

/** Convert a cell value to something Intl.NumberFormat can format.
 * @param {*} value Cell value
 * @return {number|bigint|undefined} The numeric value, or undefined if the value is not numeric
 */
function toNumeric(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined
    if (typeof value === 'bigint') return value
    if (typeof value === 'string' && value.trim() !== '') {
        const num = Number(value)
        return Number.isFinite(num) ? num : undefined
    }
    return undefined
}

/** Named character references understood by `htmlToText` */
const NAMED_ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00a0' }

/** Reduce an HTML fragment to its plain text, for sorting. Tags and comments are removed and
 * the common character references are decoded. This is deliberately simple: the browser
 * re-sorts using the real `textContent` of each cell.
 * @param {string} html HTML fragment
 * @return {string} Plain text
 */
function htmlToText(html) {
    return html
        .replace(/<!--[\s\S]*?-->|<[^>]*>/g, '')
        .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (match, dec, hex, name) => {
            if (name) return NAMED_ENTITIES[name.toLowerCase()] ?? match
            const code = dec ? Number(dec) : parseInt(hex, 16)
            return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match
        })
}

/** Create the function that turns a column's cell value into the cell's content.
 * - Numeric columns (number, integer, decimal, currency) honour `dp` (decimal places) and
 *   `separator` (locale thousands separator). Non-numeric values in such columns are shown as-is.
 * - `before` / `after` text is added around every non-empty cell, for all column types.
 * - Text is HTML-escaped, unless the column has `html: true`. Then string values, `before` and
 *   `after` are used as HTML exactly as given. Numbers, dates and objects are still escaped.
 * @param {object} col Normalised column
 * @param {string|string[]} [locale] Locale(s) for number formatting. Defaults to the runtime's locale.
 * @return {function(*): {html: string, text: string}} Formatter. `html` is the cell content (safe to
 *   place in the table, subject to `html`), `text` is the plain text it displays (used for sort keys).
 */
function makeFormatter(col, locale) {
    const raw = col.html === true
    const before = col.before === undefined || col.before === null ? '' : String(col.before)
    const after = col.after === undefined || col.after === null ? '' : String(col.after)

    let numberFormat
    if (NUMERIC_TYPES.has(String(col.type).toLowerCase())) {
        const dp = Number.isInteger(col.dp) && col.dp >= 0 ? Math.min(col.dp, MAX_DP) : undefined
        const separator = col.separator === true

        if (dp !== undefined || separator) {
            const nfOptions = {
                useGrouping: separator,
                minimumFractionDigits: dp ?? 0,
                maximumFractionDigits: dp ?? MAX_DP,
            }
            try {
                numberFormat = new Intl.NumberFormat(locale, nfOptions)
            } catch (e) {
                // Invalid locale: fall back to the runtime default
                numberFormat = new Intl.NumberFormat(undefined, nfOptions)
            }
        }
    }

    return (value) => {
        const numeric = numberFormat ? toNumeric(value) : undefined
        const text = numeric !== undefined ? numberFormat.format(numeric) : formatValue(value)
        if (text === '') return { html: '', text: '' }

        if (!raw) {
            const plain = `${before}${text}${after}`
            return { html: escapeHtml(plain), text: plain }
        }

        // html column: only string values that were not number-formatted are used as HTML
        const body = numeric === undefined && typeof value === 'string' ? text : escapeHtml(text)
        const html = `${before}${body}${after}`
        return { html, text: htmlToText(html) }
    }
}

/** Work out the sort key of a cell (see sort.mjs).
 * Real numbers, and values in numeric columns that can be read as numbers, sort numerically.
 * Everything else sorts by its displayed text. Empty cells have a null key.
 * @param {object} col Normalised column
 * @param {*} value Raw cell value
 * @param {string} text Displayed (formatted, unescaped) cell text
 * @return {number|string|null} Sort key
 */
function sortKey(col, value, text) {
    if (typeof value === 'number' && Number.isFinite(value)) return value

    if (NUMERIC_TYPES.has(String(col.type).toLowerCase())) {
        const numeric = toNumeric(value)
        if (numeric !== undefined) return Number(numeric)
    }

    const trimmed = text.trim()
    return trimmed === '' ? null : trimmed
}

/** Normalise a column's `sort` property.
 * @param {*} value Raw property value
 * @return {'nosort'|'asc'|'desc'|''} Normalised value. '' means sortable with no default sort.
 */
function normaliseSort(value) {
    const sort = typeof value === 'string' ? value.trim().toLowerCase() : ''
    return sort === 'nosort' || sort === 'asc' || sort === 'desc' ? sort : ''
}

/** Normalise a single column definition into a full column object.
 * Any extra properties on an object definition are preserved so that
 * future features can be added without changing this function.
 * @param {string} key Property name the column is matched against in the data
 * @param {string|object} def String heading or object definition
 * @return {object} Normalised column: {key, title, description, type, sort, ...extras}
 */
function normaliseColumn(key, def) {
    if (def !== null && typeof def === 'object' && !Array.isArray(def)) {
        return {
            ...def,
            key,
            title: def.title ?? key,
            description: def.description ?? '',
            type: def.type ?? DEFAULT_TYPE,
            sort: normaliseSort(def.sort),
        }
    }

    return {
        key,
        title: typeof def === 'string' && def !== '' ? def : key,
        description: '',
        type: DEFAULT_TYPE,
        sort: '',
    }
}

/** Work out the ordered list of columns to render.
 * - If a column definition object is supplied, its property order is used.
 * - Otherwise the keys of the first data row define the columns.
 * - An optional numeric `order` property on a column overrides its position.
 * @param {object[]} data Input rows
 * @param {object} [columns] Optional column definitions keyed by data property name
 * @return {object[]} Ordered, normalised columns
 */
function resolveColumns(data, columns) {
    let defs

    if (columns !== null && typeof columns === 'object' && !Array.isArray(columns) && Object.keys(columns).length > 0) {
        defs = Object.entries(columns).map(([key, def]) => normaliseColumn(key, def))
    } else {
        const first = data.find((row) => row !== null && typeof row === 'object') ?? {}
        defs = Object.keys(first).map((key) => normaliseColumn(key, key))
    }

    return defs
        .map((col, index) => ({ col, index, pos: Number.isFinite(col.order) ? col.order : index }))
        .sort((a, b) => (a.pos - b.pos) || (a.index - b.index))
        .map((entry) => entry.col)
}

/** Get a cell's raw value, using the column's `default` when the row has no value.
 * A row has no value when the property is missing, undefined or null. Empty strings,
 * 0 and false are real values and are kept.
 * @param {object} item Row object
 * @param {object} col Normalised column
 * @return {*} The row's value, or the column default
 */
function cellValue(item, col) {
    const value = item[col.key]
    return (value === undefined || value === null) && col.default !== undefined && col.default !== null
        ? col.default
        : value
}

/** Does the column get a sort button?
 * @param {object} col Normalised column
 * @return {boolean} False only if the column's `sort` is "nosort"
 */
function isSortable(col) {
    return col.sort !== 'nosort'
}

/** Find the default sort: the first column (in display order) whose `sort` is "asc" or "desc".
 * @param {object[]} cols Ordered columns
 * @return {{column: number, direction: 'asc'|'desc'}|undefined} Default sort, if any
 */
function resolveDefaultSort(cols) {
    const column = cols.findIndex((col) => col.sort === 'asc' || col.sort === 'desc')
    return column < 0 ? undefined : { column, direction: cols[column].sort }
}

/** Build the class attribute fragment for a column's cells.
 * @param {object} col Normalised column
 * @return {string} Class names (space separated, may be empty)
 */
function columnClass(col) {
    const type = String(col.type).toLowerCase().replace(/[^a-z0-9-]/g, '')
    return type && type !== DEFAULT_TYPE ? `${CSS_PREFIX}-type-${type}` : ''
}

/** Build an opening tag with an optional class attribute and optional extra attributes.
 * @param {string} tag Tag name and any fixed attributes
 * @param {string} cls Class names (may be empty)
 * @param {string} [extra] Extra, already escaped, attributes starting with a space
 * @return {string} Opening tag HTML
 */
function openTag(tag, cls, extra = '') {
    return `<${tag}${cls ? ` class="${escapeHtml(cls)}"` : ''}${extra}>`
}

/** Build the `<thead>` HTML.
 * Sortable columns get a button (the standard accessible sortable-table pattern) and the
 * default-sorted column gets `aria-sort`. The sort icon is drawn by the stylesheet.
 * With `reorder`, each heading is draggable and gets a move button (a grip icon drawn by the
 * stylesheet) that moves the column with the left/right arrow keys, see table-reorder.mjs.
 * With `plain` the headings are plain text only (no sort or move buttons): used when the headings
 * are visually hidden, as controls the user cannot see must not be focusable.
 * With `noSort` no column gets a sort button (a default sort still sets `aria-sort`).
 * @param {object[]} cols Ordered columns
 * @param {{column: number, direction: string}} [defaultSort] Default sort
 * @param {boolean} [reorder] True if columns can be reordered
 * @param {boolean} [plain] True for plain text headings
 * @param {boolean} [noSort] True if there are no sort buttons
 * @return {string} HTML for the table head
 */
function buildHead(cols, defaultSort, reorder = false, plain = false, noSort = false) {
    const cells = cols.map((col, index) => {
        const attrs = ['scope="col"']
        const cls = columnClass(col)
        if (cls) attrs.push(`class="${escapeHtml(cls)}"`)
        if (col.description) attrs.push(`title="${escapeHtml(col.description)}"`)
        if (defaultSort && defaultSort.column === index) {
            attrs.push(`aria-sort="${defaultSort.direction === 'asc' ? 'ascending' : 'descending'}"`)
        }

        const label = escapeHtml(col.title)
        const sortButton = `<button type="button" class="${CSS_PREFIX}-sort"><span class="${CSS_PREFIX}-sort-label">${label}</span>`
            + `<span class="${CSS_PREFIX}-sort-icon" aria-hidden="true"></span></button>`

        let content
        if (plain) {
            content = label
        } else if (reorder) {
            attrs.push('draggable="true"')
            const moveLabel = escapeHtml(`Move column ${col.title}. The left and right arrow keys move it.`)
            const moveButton = `<button type="button" class="${CSS_PREFIX}-move" aria-label="${moveLabel}" aria-keyshortcuts="ArrowLeft ArrowRight"></button>`
            const heading = !noSort && isSortable(col) ? sortButton : `<span class="${CSS_PREFIX}-label">${label}</span>`
            content = `<div class="${CSS_PREFIX}-head">${moveButton}${heading}</div>`
        } else {
            content = !noSort && isSortable(col) ? sortButton : label
        }

        return `<th ${attrs.join(' ')}>${content}</th>`
    })

    return `<thead><tr>${cells.join('')}</tr></thead>`
}

/** Build the `<tbody>` HTML.
 * If any column is sortable each row gets its original position in `data-tb-index` (so the
 * browser can restore the input order) and cells with numeric sort keys get `data-tb-sort`.
 * @param {object[]} data Input rows
 * @param {object[]} cols Ordered columns
 * @param {string} [rowHeaderKey] Column key whose cells are rendered as row headers
 * @param {string|string[]} [locale] Locale(s) for number formatting and text sorting
 * @param {{column: number, direction: 'asc'|'desc'}} [defaultSort] Default sort
 * @param {boolean} [interactive] False if the user cannot re-sort the table (no sorting markup is added)
 * @return {string} HTML for the table body
 */
function buildBody(data, cols, rowHeaderKey, locale, defaultSort, interactive = true) {
    const formatters = cols.map((col) => makeFormatter(col, locale))
    const anySortable = interactive && cols.some(isSortable)

    const entries = data.map((row, index) => {
        const item = row !== null && typeof row === 'object' ? row : {}
        const cells = cols.map((col, colIndex) => {
            const value = cellValue(item, col)
            const { html, text } = formatters[colIndex](value)
            return { html, key: sortKey(col, value, text) }
        })
        return { index, cells }
    })

    if (defaultSort) {
        const collator = createCollator(locale)
        const { column, direction } = defaultSort
        entries.sort((a, b) => {
            return compareSortKeys(a.cells[column].key, b.cells[column].key, direction, collator)
                || a.index - b.index
        })
    }

    const rows = entries.map(({ index, cells }) => {
        const html = cells.map(({ html: content, key }, colIndex) => {
            const col = cols[colIndex]
            const cls = columnClass(col)
            const extra = anySortable && typeof key === 'number' && isSortable(col) ? ` data-tb-sort="${key}"` : ''
            if (rowHeaderKey !== undefined && col.key === rowHeaderKey) {
                return `${openTag('th scope="row"', cls, extra)}${content}</th>`
            }
            return `${openTag('td', cls, extra)}${content}</td>`
        })
        return `<tr${anySortable ? ` data-tb-index="${index}"` : ''}>${html.join('')}</tr>`
    })

    return `<tbody>${rows.join('')}</tbody>`
}

/** Build an HTML table from an array of objects.
 *
 * The returned markup is a scrollable, keyboard-focusable region wrapper
 * (`div.tb-wrapper`) containing the table, so that it meets WCAG 2.2 AA
 * requirements for scrollable content. Use with `table-builder.css`.
 *
 * Every column gets a sort button unless its `sort` is "nosort" or `options.noSort` is set. In a browser, importing or loading
 * the library makes the buttons work automatically (see `enableSorting`). With `options.reorderColumns`
 * the column headings can be dragged (or moved with the keyboard), also automatically
 * (see `enableReordering`).
 * @param {object[]} data Array of row objects. Each item becomes a `<tbody>` row.
 * @param {Object<string, (string|object)>} [columns] Optional column definitions keyed by data property.
   *   A string value is the column heading. An object may contain `title`, `description`
   *   (added as the heading's `title` attribute), `type` (default "any") and `order` (numeric
   *   position override). Unknown properties are ignored for now but preserved for future use.
   *   For every column type, `before` and `after` (text) are added around each non-empty cell.
   *   For numeric types (number, integer, decimal, currency), `dp` (integer, decimal places) and
   *   `separator` (boolean, locale-specific thousands separator) control number formatting.
   *   `sort` is "nosort" (no sort button), "asc" or "desc" (sort button, and the rows start sorted
   *   by this column; the first such column wins) or anything else (sort button, input order).
   *   With `options.noSort`, `asc` and `desc` still set the fixed order, but there are no sort buttons.
   *   `default` is used instead when a row has no value (missing, undefined or null) for the column.
   *   It is formatted and sorted exactly as if it were in the data.
   *   `html` (boolean): if true, string values, `default`, `before` and `after` are inserted as HTML
   *   without escaping. SECURITY: only use with trusted or already sanitised HTML.
 * @param {object} [options] Optional settings
 * @param {string} [options.caption] Table caption (also used as the label of the scroll region)
 * @param {string} [options.id] id attribute for the `<table>`
 * @param {string} [options.classes] Extra class name(s) for the `<table>`. Space separated string
 * @param {string} [options.style] Extra CSS Style for the `<table>`
 * @param {string} [options.rowHeaderColumn] Column key whose cells become `<th scope="row">`
 * @param {string|string[]} [options.locale] Locale(s) used for number formatting and text sorting. Defaults to the
   *   runtime's (browser's) locale.
 * @param {boolean} [options.reorderColumns] If true, column headings can be reordered by drag and drop or
   *   with the arrow keys. Default false.
 * @param {boolean} [options.noHeadings] If true, the column headings are not shown. They are still in the
   *   HTML (visually hidden, so screen readers can use them) as plain text. As the user cannot see the
   *   headings there are no sort or reorder controls, but a column's default `sort` still orders the rows.
   *   Default false.
 * @param {boolean} [options.noSort] If true, there are no sort buttons (so the user cannot sort the table) and
   *   no sorting markup. A column's `sort` of "asc" or "desc" still sets a fixed row order. Default false.
 * @param {object} [options.wrapper] Optional wrapper element settings
 * @param {string} [options.wrapper.classes] Classes to add to the wrapper (rather than the table). Space separated string
 * @param {string} [options.wrapper.id] HTML ID to be added to the wrapper (rather than the table)
 * @param {string} [options.wrapper.style] CSS Style to be added to the wrapper (rather than the table)
 * @param {string} [options.wrapper.attributes] Space separated list of additional HTML attributes to apply to the wrapper
 * @return {string} HTML string
 */
export function buildTable(data, columns, options = {}) {
    const rows = Array.isArray(data) ? data : []
    const opts = options ?? {}
    const cols = resolveColumns(rows, columns)
    const defaultSort = resolveDefaultSort(cols)

    const rowHeaderKey = cols.some((col) => col.key === opts.rowHeaderColumn)
        ? opts.rowHeaderColumn
        : undefined

    const noHeadings = opts.noHeadings === true
    const noSort = opts.noSort === true

    const tableAttrs = []
    if (opts.id) tableAttrs.push(`id="${escapeHtml(opts.id)}"`)
    if (Array.isArray(opts.classes)) opts.classes = join(opts.classes, ' ')
    const tableClasses = `${CSS_PREFIX}-table ${noHeadings ? `${CSS_PREFIX}-no-headings` : ''} ${opts.classes}`
    tableAttrs.push(`class="${escapeHtml(tableClasses)}"`)

    const caption = opts.caption ? `<caption>${escapeHtml(opts.caption)}</caption>` : ''
    const label = opts.caption ? String(opts.caption) : 'Data table'

    // Hidden headings cannot have controls, so there is nothing to sort or reorder
    const reorder = !noHeadings && opts.reorderColumns === true

    // Live region used by enableSorting and enableReordering to announce changes
    const status = reorder || (!noHeadings && !noSort && cols.some(isSortable))
        ? `<div class="${CSS_PREFIX}-status" role="status"></div>`
        : ''

    let wId = ''
    let wClasses = ''
    let wStyle = ''
    let wAttr = ''
    if (options?.wrapper?.id) wId = ` id=" ${options.wrapper.id}"`
    if (options?.wrapper?.classes) wClasses = ` ${options.wrapper.classes}`
    if (options?.wrapper?.style) wStyle = ` style="${options.wrapper.style}"`
    if (options?.wrapper?.attributes) wAttr = ` ${options.wrapper.attributes}`
    return `<div${wId} class="${CSS_PREFIX}-wrapper${wClasses}"${wStyle}${wAttr} role="region" aria-label="${escapeHtml(label)}" tabindex="0">`
        + `<table ${tableAttrs.join(' ')}>`
        + caption
        + buildHead(cols, defaultSort, reorder, noHeadings, noSort)
        + buildBody(rows, cols, rowHeaderKey, opts.locale, defaultSort, !noHeadings && !noSort)
        + '</table>'
        + status
        + '</div>'
}
