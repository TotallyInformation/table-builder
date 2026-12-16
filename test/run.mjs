/**
 * Node smoke tests: builds every test data set with the built ESM and CommonJS
 * node bundles and checks the generated HTML. Run with: npm test
 */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
    buildTable as buildEsm,
    getCssPath as getCssPathEsm,
    addCss as addCssEsm,
    getCss as getCssEsm,
    getJs as getJsEsm,
    getJsPath as getJsPathEsm,
} from '../dist/node/table-builder.min.mjs'

const require = createRequire(import.meta.url)
const { buildTable: buildCjs } = require('../dist/node/table-builder.min.cjs')

/**
 * Read and parse a JSON file relative to this directory.
 * @param {string} rel Relative path
 * @return {*} Parsed JSON
 */
function readJson(rel) {
    return JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'))
}

/**
 * Count occurrences of a substring.
 * @param {string} str Haystack
 * @param {string} sub Needle
 * @return {number} Number of non-overlapping matches
 */
function count(str, sub) {
    return str.split(sub).length - 1
}

/**
 * Get the column heading texts (tags removed) from generated HTML.
 * @param {string} html Table HTML
 * @return {string[]} Heading texts
 */
function headings(html) {
    return [...html.matchAll(/<th scope="col"[^>]*>(.*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]*>/g, ''))
}

/**
 * Get the body rows' cell texts (tags removed) from generated HTML.
 * @param {string} html Table HTML
 * @return {string[][]} One array of cell texts per body row
 */
function bodyRows(html) {
    const body = html.split('<tbody>')[1].split('</tbody>')[0]
    return [...body.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((row) => {
        return [...row[1].matchAll(/<t[dh][^>]*>(.*?)<\/t[dh]>/g)].map((cell) => cell[1])
    })
}

const cases = {}
for (const file of readJson('./data/index.json')) {
    const test = readJson(`./data/${file}`)
    // Fixed locale so number and text handling is the same on every machine
    const options = { ...test.options, locale: 'en-GB' }
    const esm = buildEsm(test.data, test.columns, options)
    const cjs = buildCjs(test.data, test.columns, options)
    assert.equal(esm, cjs, `${file}: ESM and CJS output differ`)
    cases[file] = { test, html: esm }
}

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

check('all outputs are wrapped in a labelled, focusable scroll region', () => {
    for (const [file, { html }] of Object.entries(cases)) {
        assert.match(html, /^<div class="tb-wrapper" role="region" aria-label="[^"]+" tabindex="0"><table /, file)
        assert.match(html, /<\/table>(<div class="tb-status" role="status"><\/div>)?<\/div>$/, file)
        assert.equal(count(html, '<thead>'), 1, file)
        assert.equal(count(html, '<tbody>'), 1, file)
    }
})

check('basic: headings come from first row keys', () => {
    const { html } = cases['basic.json']
    assert.deepEqual(headings(html), ['name', 'diameterKm', 'moons', 'hasRings'])
    assert.equal(count(html, '<tr'), 1 + 8)
    assert.ok(html.includes('<caption>Planets of the solar system</caption>'))
    assert.ok(html.includes('id="basic-table"'))
})

check('string columns: order, omitted columns, missing values, row header, class', () => {
    const { html } = cases['string-columns.json']
    assert.deepEqual(headings(html), ['Employee name', 'Department', 'Start date', 'Rating'])
    assert.ok(!html.includes('hidden column'))
    assert.equal(count(html, '<th scope="row">'), 4)
    assert.ok(html.includes('<td></td>'), 'missing rating renders empty cell')
    // assert.ok(html.includes('class="tb-table my-extra-class"'))
})

check('object columns: title, description, type and order override', () => {
    const { html } = cases['object-columns.json']
    assert.deepEqual(headings(html), ['SKU', 'Product', 'Unit price', 'In stock', 'Active'])
    assert.ok(html.includes('title="Price per unit including VAT"'))
    assert.ok(html.includes('class="tb-type-currency"'))
    assert.ok(html.includes('class="tb-type-number"'))
    assert.ok(html.includes('<th scope="row" class="tb-type-string">Widget</th>'))
})

check('object columns: dp, separator, before and after', () => {
    const { html } = cases['object-columns.json']
    assert.ok(html.includes('<td>#A-100</td>'), 'before on an untyped column')
    assert.ok(html.includes('<td class="tb-type-currency" data-tb-sort="2.5">£2.50</td>'), 'dp pads decimals')
    assert.ok(html.includes('<td class="tb-type-currency" data-tb-sort="105">£105.00</td>'))
    assert.ok(html.includes('<td class="tb-type-currency" data-tb-sort="33.333">£33.33</td>'), 'dp rounds')
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="15000">15,000</td>'), 'separator')
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="0">0</td>'))
})

check('number-format: numeric columns', () => {
    const { html } = cases['number-format.json']
    const cell = (cls, text) => `<td class="tb-type-${cls}">${text}</td>`
    assert.ok(html.includes(cell('number', '1234.5678')), 'no options leaves value alone')
    assert.ok(html.includes(cell('number', '1234.57')), 'dp only: no separator')
    assert.ok(html.includes(cell('number', '1,234,567.891')), 'separator only keeps all decimals')
    assert.ok(html.includes(cell('decimal', '1,234,567.9')), 'dp + separator')
    assert.ok(html.includes(cell('currency', '£1,234,567.89')), 'before text')
    assert.ok(html.includes(cell('integer', '43%')), 'after text, dp 0 rounds')
    assert.ok(html.includes(cell('currency', '£-9,876,543.21')), 'negative')
    assert.ok(html.includes(cell('number', '1234.50')), 'numeric strings are formatted')
})

check('number-format: non-numeric values and non-numeric columns', () => {
    const { html } = cases['number-format.json']
    assert.ok(html.includes('<td class="tb-type-number">n/a</td>'), 'non-numbers shown as-is')
    assert.ok(html.includes('<td class="tb-type-number">true</td>'), 'booleans are not numbers')
    assert.ok(html.includes('<td class="tb-type-decimal">[1,2]</td>'))
    assert.ok(html.includes('<td>1234.5678</td>'), 'dp/separator ignored on type "any"')
    assert.ok(html.includes('<td>[one]</td>'), 'before/after on type "any"')
    assert.ok(html.includes('<td class="tb-type-integer">high%</td>'))
})

check('number-format: before/after skipped for empty cells', () => {
    const { html } = cases['number-format.json']
    assert.ok(!html.includes('<td>[]</td>'))
    assert.ok(!html.includes('£</td>'))
    assert.ok(html.includes('<td class="tb-type-currency"></td>'))
})

check('number-format: invalid locale falls back and dp is clamped', () => {
    const cols = { n: { type: 'number', dp: 500, separator: true, sort: 'nosort' } }
    assert.doesNotThrow(() => buildEsm([{ n: 1 }], cols, { locale: 'not a locale!' }))
    assert.ok(buildEsm([{ n: 1 }], cols, { locale: 'en-GB' }).includes('1.00000000000000000000'))
    assert.ok(buildEsm([{ n: 1 }], { n: { type: 'number', dp: -1, separator: true, sort: 'nosort' } }, { locale: 'en-GB' }).includes('>1<'), 'invalid dp ignored')
})

check('locale option changes separators', () => {
    const cols = { n: { type: 'number', dp: 2, separator: true } }
    assert.ok(buildEsm([{ n: 1234567.891 }], cols, { locale: 'de-DE' }).includes('1.234.567,89'))
})

check('defaults: used for missing and null values only, formatted and sorted like data', () => {
    const { html } = cases['defaults.json']
    assert.deepEqual(bodyRows(html), [
        ['A', 'Done', '1,200', '£20.00', 'Zed'],
        ['B', 'Pending', '5', '£9.50', 'Unassigned'],
        ['C', 'Pending', '5', '£9.50', ''],
        ['D', '', '0', '£0.00', 'Amy'],
    ])
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="5">5</td>'), 'default is a numeric sort value')
    assert.equal(count(html, 'data-tb-sort="5"'), 2)
})

check('defaults: falsy defaults, null/undefined defaults, non-object rows, escaping and default sort', () => {
    const cell = (cols, row) => bodyRows(buildEsm([row], cols))[0][0]
    assert.equal(cell({ n: { default: 0 } }, {}), '0', 'default 0')
    assert.equal(cell({ n: { default: false } }, {}), 'false', 'default false')
    assert.equal(cell({ n: { default: '' } }, {}), '', 'default empty string')
    assert.equal(cell({ n: { default: null } }, {}), '', 'null default is no default')
    assert.equal(cell({ n: { default: 'x' } }, { n: 0 }), '0', 'row value 0 is kept')
    assert.equal(cell({ n: { default: 'x' } }, { n: false }), 'false', 'row value false is kept')
    assert.equal(cell({ n: { default: 'x' } }, { n: '' }), '', 'row empty string is kept')
    assert.equal(cell({ n: { default: 'x' } }, { n: undefined }), 'x', 'row undefined')
    assert.equal(cell({ n: { default: '<b>' } }, {}), '&lt;b&gt;', 'default is escaped')
    assert.equal(cell({ n: 'N' }, {}), '', 'string column definitions have no default')

    const rows = bodyRows(buildEsm([{ n: 'a' }, null, 'not an object'], { n: { default: 'd' } }))
    assert.deepEqual(rows, [['a'], ['d'], ['d']], 'non-object rows get defaults')

    const sorted = bodyRows(buildEsm([{ n: 3 }, {}, { n: 1 }], { n: { default: 2, sort: 'asc' } })).map((r) => r[0])
    assert.deepEqual(sorted, ['1', '2', '3'], 'default takes part in the default sort')
})

check('reorder: markup is only added when reorderColumns is true', () => {
    const { html } = cases['reorder.json']
    assert.equal(count(html, 'data-tb-reorderable'), 5, 'every heading is marked')
    assert.ok(!html.includes('draggable'), 'draggable is added by the browser code')
    assert.ok(!html.includes('tb-move'), 'move buttons are added by the browser code')
    assert.ok(!html.includes('tb-head'), 'the move button wrapper is added by the browser code')
    assert.ok(!html.includes('aria-keyshortcuts'))
    assert.ok(!html.includes('<button'), 'no buttons without the browser code')
    assert.equal(count(html, 'data-tb-sortable'), 4, 'sortable columns are marked')
    assert.ok(!html.includes('tb-sort"'), 'sort buttons are added by the browser code, not the HTML')
    assert.ok(html.includes('<span class="tb-label">Notes &lt;&amp; more&gt;</span>'), 'nosort heading keeps a label')
    assert.ok(html.includes('<th scope="col" data-tb-reorderable><span class="tb-label">Notes &lt;&amp; more&gt;</span></th>'), 'nosort heading is reorderable but not sortable, title is escaped')
    assert.deepEqual(headings(html), ['Name', 'Team', 'Age', 'City', 'Notes &lt;&amp; more&gt;'])

    for (const [file, other] of Object.entries(cases)) {
        if (file === 'reorder.json' || file === 'no-sort.json') continue
        assert.ok(!other.html.includes('data-tb-reorderable'), `${file}: no reorderable headings`)
    }
    const off = buildEsm([{ a: 1 }], { a: 'A' }, { reorderColumns: false })
    assert.ok(!off.includes('data-tb-reorderable'))
    const loose = buildEsm([{ a: 1 }], { a: 'A' }, { reorderColumns: 'true' })
    assert.ok(!loose.includes('data-tb-reorderable'), 'only the boolean true turns it on')
})

check('reorder: status region exists even when no column is sortable', () => {
    const html = buildEsm([{ a: 1 }], { a: { title: 'A', sort: 'nosort' } }, { reorderColumns: true })
    assert.ok(html.endsWith('<div class="tb-status" role="status"></div></div>'))
    assert.ok(html.includes('<span class="tb-label">A</span>'))
    assert.ok(!html.includes('data-tb-sortable'))
})

check('reorder: output order and sorting are not changed by the option', () => {
    const { html } = cases['reorder.json']
    const names = bodyRows(html).map((cells) => cells[0])
    assert.deepEqual(names, ['Katherine', 'Grace', 'Alan', 'Ada'], 'default sort by age desc still applies')
})

check('noHeadings: headings stay in the HTML as plain text, hidden by a class, with no controls', () => {
    const { html } = cases['no-headings.json']
    // assert.ok(html.includes('class="tb-table tb-no-headings"'))
    assert.deepEqual(headings(html), ['Name', 'Score', 'Team'])
    assert.ok(html.includes('<thead><tr><th scope="col">Name</th>'))
    assert.ok(!html.includes('<button'), 'no sort buttons')
    assert.ok(!html.includes('tb-status'), 'no live region')
    assert.ok(!html.includes('data-tb-'), 'no sort data')
    assert.match(html, /<th scope="col" class="tb-type-number" aria-sort="descending">Score<\/th>/, 'default sort is kept')
    assert.deepEqual(bodyRows(html).map((cells) => cells[0]), ['Grace', 'Alan', 'Ada'], 'default sort still orders the rows')
})

check('noHeadings: reorderColumns is ignored, and only the boolean true turns it on', () => {
    const data = [{ a: 1 }]
    const both = buildEsm(data, { a: 'A' }, { noHeadings: true, reorderColumns: true })
    assert.ok(!both.includes('data-tb-reorderable'))
    assert.ok(!both.includes('tb-status'))
    assert.ok(both.includes('tb-no-headings'))
    for (const value of [false, 'true', 1, undefined]) {
        const html = buildEsm(data, { a: 'A' }, { noHeadings: value })
        assert.ok(!html.includes('tb-no-headings'), String(value))
        assert.ok(html.includes('data-tb-sortable'), String(value))
    }
})

check('noSort: headings are plain, no sort markup, but the fixed sort still orders the rows', () => {
    const { html } = cases['no-sort.json']
    assert.ok(!html.includes('tb-sort'), 'no sort buttons or icons')
    assert.ok(!html.includes('data-tb-sort'), 'no sort data')
    assert.ok(!html.includes('data-tb-index'), 'no row index')
    assert.ok(html.includes('data-tb-reorderable'), 'reordering still works')
    assert.ok(html.includes('<span class="tb-label">Name</span>'), 'plain label in the reorder heading')
    assert.ok(html.includes('tb-status'), 'status region kept for reordering')
    assert.match(html, /aria-sort="descending"/, 'fixed sort is still shown')
    assert.deepEqual(bodyRows(html).map((cells) => cells[0]), ['Grace', 'Alan', 'Ada'])
})

check('noSort: without reorder there is no status region, and only the boolean true turns it on', () => {
    const data = [{ a: 2 }, { a: 1 }]
    const columns = { a: { title: 'A', sort: 'asc' } }
    const html = buildEsm(data, columns, { noSort: true })
    assert.ok(html.includes('<th scope="col" aria-sort="ascending">A</th>'))
    assert.ok(!html.includes('<button'))
    assert.ok(!html.includes('tb-status'))
    assert.deepEqual(bodyRows(html), [['1'], ['2']])
    for (const value of [false, 'true', 1, undefined]) {
        assert.ok(buildEsm(data, columns, { noSort: value }).includes('data-tb-sortable'), String(value))
    }
})

check('html: HTML is rendered in html columns only, and sorted by its text', () => {
    const { html } = cases['html.json']
    assert.deepEqual(bodyRows(html), [
        ['E', '<em>{&quot;a&quot;:&quot;&lt;b&gt;&quot;}</em>', '1', '<strong>£</strong>n/a'],
        ['A', '<em><a href="https://example.com">Example</a></em>', '&lt;b&gt;bold&lt;/b&gt;', '<strong>£</strong>5.00'],
        ['C', '<em>Fish &amp; chips</em>', 'x', '<strong>£</strong>12.50'],
        ['B', '<em><i>none</i></em>', '&lt;b&gt;bold&lt;/b&gt;', ''],
        ['D', '', '', ''],
    ])
})

check('html: only a true boolean turns it on; before/after are escaped otherwise; empty cells stay empty', () => {
    const cell = (col, value) => bodyRows(buildEsm([{ n: value }], { n: col }))[0][0]
    assert.equal(cell({ html: true }, '<b>x</b>'), '<b>x</b>')
    assert.equal(cell({ html: false }, '<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;')
    assert.equal(cell({ html: 'true' }, '<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;', 'strings are not accepted')
    assert.equal(cell({ html: 1 }, '<b>x</b>'), '&lt;b&gt;x&lt;/b&gt;', 'numbers are not accepted')
    assert.equal(cell({ before: '<b>', after: '</b>' }, 'x'), '&lt;b&gt;x&lt;/b&gt;', 'before/after escaped without html')
    assert.equal(cell({ html: true, before: '<b>', after: '</b>' }, 'x'), '<b>x</b>')
    assert.equal(cell({ html: true, before: '<b>', after: '</b>' }, ''), '', 'before/after not added to empty cells')
    assert.equal(cell({ html: true, default: '<i>d</i>' }, undefined), '<i>d</i>', 'default is HTML')
    assert.equal(cell({ html: true }, 5), '5', 'numbers are escaped text')
    assert.equal(cell({ html: true }, { a: '<i>' }), '{&quot;a&quot;:&quot;&lt;i&gt;&quot;}', 'objects are escaped')
    assert.equal(cell({ html: true }, new Date(Date.UTC(2020, 0, 2))), '2020-01-02T00:00:00.000Z')
})

check('html: headings, captions and other columns stay escaped', () => {
    const html = buildEsm([{ n: '<b>x</b>' }], { n: { title: '<u>T</u>', description: '<i>d</i>', html: true } }, { caption: '<s>c</s>' })
    assert.ok(html.includes('&lt;u&gt;T&lt;/u&gt;'))
    assert.ok(html.includes('title="&lt;i&gt;d&lt;/i&gt;"'))
    assert.ok(html.includes('<caption>&lt;s&gt;c&lt;/s&gt;</caption>'))
    assert.ok(html.includes('<td><b>x</b></td>'))
})

check('html: sort keys come from the text, with tags removed and entities decoded', () => {
    const data = [{ n: '<b>b</b>' }, { n: '<i>a</i>' }, { n: '&lt;c&gt; &amp; &#100; &#x65;' }, { n: '<!-- hidden -->z' }]
    const rows = bodyRows(buildEsm(data, { n: { html: true, sort: 'asc' } }, { locale: 'en-GB' })).map((r) => r[0])
    // The sort texts are "<c> & d e", "a", "b" and "z". The cells themselves keep their markup as given.
    assert.deepEqual(rows, ['&lt;c&gt; &amp; &#100; &#x65;', '<i>a</i>', '<b>b</b>', '<!-- hidden -->z'])
})

check('sorting: every column is marked sortable except nosort ones, and the HTML has no sort buttons', () => {
    const { html } = cases['sorting.json']
    assert.deepEqual(headings(html), ['Name', 'Score', 'Joined', 'Level', 'Notes'])
    assert.equal(count(html, 'data-tb-sortable'), 4)
    assert.equal(count(html, '<span class="tb-label">'), 4, 'each sortable heading has a plain label for the browser code to replace')
    assert.ok(!html.includes('<button'), 'no buttons without the browser code')
    assert.ok(!html.includes('tb-sort"') && !html.includes('tb-sort-'), 'no sort button markup')
    assert.ok(html.includes('>Notes</th>'), 'nosort heading is plain text')
    assert.ok(html.includes('<span class="tb-label">Name</span>'))
    assert.ok(html.endsWith('<div class="tb-status" role="status"></div></div>'), 'live region present')
})

check('sorting: default sort comes from the first asc/desc column', () => {
    const { html } = cases['sorting.json']
    assert.equal(count(html, 'aria-sort='), 1, 'only one column is marked as sorted')
    assert.match(html, /<th scope="col" class="tb-type-number" title="[^"]*" aria-sort="descending" data-tb-sortable>/)
    const names = bodyRows(html).map((cells) => cells[0])
    // Score desc: numbers (ties keep input order), then text, then empty
    assert.deepEqual(names, ['Item 2', 'Item 3', 'Item 5', 'Item 10', 'Item 20', 'Item 7', 'item 1'])
})

check('sorting: rows keep their input position and numeric cells carry a sort value', () => {
    const { html } = cases['sorting.json']
    const indexes = [...html.matchAll(/<tr data-tb-index="(\d+)">/g)].map((m) => Number(m[1]))
    assert.deepEqual(indexes, [1, 3, 5, 0, 4, 6, 2])
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="92">92.0</td>'))
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="12.5">12.5</td>'), 'numeric string')
    assert.ok(html.includes('<td class="tb-type-number" data-tb-sort="-4.25">-4.3</td>'), 'sorts on the real value, not the rounded text')
    assert.ok(html.includes('<td class="tb-type-number">n/a</td>'), 'text in a numeric column has no sort value')
    assert.ok(html.includes('<td class="tb-type-integer"></td>'), 'empty cell has no sort value')
    assert.ok(!html.includes('data-tb-sort="x"'), 'nosort column cells have no sort value')
})

check('sorting: asc default, case-insensitive property, natural text order, empties last', () => {
    const data = [{ n: 'b10' }, { n: 'B2' }, { n: null }, { n: 'a1' }, { n: '' }]
    const asc = bodyRows(buildEsm(data, { n: { sort: 'ASC' } }, { locale: 'en-GB' })).map((r) => r[0])
    assert.deepEqual(asc, ['a1', 'B2', 'b10', '', ''])
    const desc = bodyRows(buildEsm(data, { n: { sort: 'desc' } }, { locale: 'en-GB' })).map((r) => r[0])
    assert.deepEqual(desc, ['b10', 'B2', 'a1', '', ''])
})

check('sorting: numbers sort before text in both directions, real numbers sort numerically in any column', () => {
    const data = [{ n: 10 }, { n: 'text' }, { n: -3 }, { n: 2.5 }]
    const asc = bodyRows(buildEsm(data, { n: { sort: 'asc' } })).map((r) => r[0])
    assert.deepEqual(asc, ['-3', '2.5', '10', 'text'])
    const desc = bodyRows(buildEsm(data, { n: { sort: 'desc' } })).map((r) => r[0])
    assert.deepEqual(desc, ['10', '2.5', '-3', 'text'])
})

check('sorting: unknown sort values mean sortable with no default; nosort everywhere removes all sort markup', () => {
    const data = [{ n: 2 }, { n: 1 }]
    const plain = buildEsm(data, { n: { sort: 'sideways' } })
    assert.deepEqual(bodyRows(plain).map((r) => r[0]), ['2', '1'])
    assert.ok(plain.includes('data-tb-sortable'))
    assert.ok(!plain.includes('aria-sort'))

    const off = buildEsm(data, { n: { sort: 'nosort' } })
    assert.ok(!off.includes('tb-sort'))
    assert.ok(!off.includes('tb-status'))
    assert.ok(!off.includes('data-tb-'))
    assert.ok(off.endsWith('</table></div>'))
})

check('escaping: no raw HTML from data reaches the output', () => {
    const { html } = cases['escaping.json']
    assert.ok(!html.includes('<script'))
    assert.ok(!html.includes('<b>'))
    assert.ok(html.includes('&lt;script&gt;'))
    assert.ok(html.includes('id="escape&quot;id"'))
    // assert.ok(html.includes('class="tb-table x&quot; onclick=&quot;alert(1)"'))
    assert.ok(html.includes('<caption>Edge &lt;cases&gt; &amp; &quot;quotes&quot;</caption>'))
    assert.ok(html.includes('&quot;a&quot;:1'), 'objects are JSON stringified')
    assert.ok(html.includes('class="tb-type-number"'), 'odd type names are sanitised')
    assert.equal(count(html, '<tr'), 1 + 5, 'non-object rows still produce a row')
    assert.ok(html.includes('<span class="tb-label">&lt;b&gt;Text&lt;/b&gt; &amp; more</span>'), 'headings are escaped')
})

check('empty: headings still rendered with empty body', () => {
    const { html } = cases['empty.json']
    assert.deepEqual(headings(html), ['ID', 'Name'])
    assert.ok(html.includes('<tbody></tbody>'))
})

check('large: expected rows and columns', () => {
    const { test, html } = cases['large.json']
    assert.equal(count(html, '<th scope="col"'), 14)
    assert.equal(count(html, '<tr'), 1 + test.data.length)
})

check('invalid input does not throw', () => {
    assert.doesNotThrow(() => buildEsm(undefined))
    assert.doesNotThrow(() => buildEsm(null, null, null))
    assert.doesNotThrow(() => buildEsm([], [], {}))
})

check('getCssPath returns the absolute path of dist/table-builder.css (ESM and CommonJS)', () => {
    const expected = fileURLToPath(new URL('../dist/table-builder.css', import.meta.url))
    for (const getCssPath of [getCssPathEsm, require('../dist/node/table-builder.min.cjs').getCssPath]) {
        const file = getCssPath()
        assert.ok(isAbsolute(file))
        assert.equal(file, expected)
        assert.ok(readFileSync(file, 'utf8').includes('.tb-wrapper'))
    }
})

check('getCss returns the contents of the CSS file as a string', async () => {
    const cssFilePath = fileURLToPath(new URL('../dist/table-builder.min.css', import.meta.url))
    const expected = readFileSync(cssFilePath, 'utf8')
        .replace(/\/\*# sourceMappingURL=.*?\*\//g, '')
        .trim()
    const actual = await getCssEsm()
    // console.log('getCss: ', actual)
    assert.ok(expected.length > 0, 'CSS file on disk should not be empty')
    assert.equal(typeof actual, 'string')
    assert.ok(actual.length > 0, 'CSS should not be empty')
    assert.equal(actual, expected)
})

check('getJsPath returns the absolute path of the client script (ESM and CommonJS)', () => {
    const expected = fileURLToPath(new URL('../dist/browser/table-builder-client.min.js', import.meta.url))
    for (const getJsPath of [getJsPathEsm, require('../dist/node/table-builder.min.cjs').getJsPath]) {
        const file = getJsPath()
        assert.ok(isAbsolute(file))
        assert.equal(file, expected)
        assert.ok(readFileSync(file, 'utf8').length > 0)
    }
})

check('getJs returns the client script as text (ESM and CommonJS)', () => {
    const file = fileURLToPath(new URL('../dist/browser/table-builder-client.min.js', import.meta.url))
    const expected = readFileSync(file, 'utf8')
        .replace(/^\/\/# sourceMappingURL=.*$/gm, '')
        .trim()
    assert.ok(expected.length > 0, 'client script on disk should not be empty')
    for (const getJs of [getJsEsm, require('../dist/node/table-builder.min.cjs').getJs]) {
        const actual = getJs()
        assert.equal(typeof actual, 'string')
        assert.equal(actual, expected)
        assert.ok(!actual.includes('sourceMappingURL'))
        assert.ok(actual.includes('aria-sort'), 'contains the sorting code')
        assert.ok(!actual.includes('tb-styles'), 'does not contain the stylesheet code')
    }
})

check('addCss needs a browser', () => {
    assert.equal(typeof require('../dist/node/table-builder.min.cjs').addCss, 'function')
    assert.throws(() => addCssEsm(), /only available in a browser/)
    assert.throws(() => addCssEsm('middle'), TypeError)
})

check('enableSorting is exported and needs a DOM', () => {
    assert.equal(typeof require('../dist/node/table-builder.min.cjs').enableSorting, 'function')
    assert.throws(() => require('../dist/node/table-builder.min.cjs').enableSorting(), TypeError)
})

console.log(`\n${passed} checks passed`)
