# table-builder

Builds accessible HTML tables from an array of objects. The core module only generates an HTML string, so it works unchanged in node.js and in the browser (no DOM or node-only APIs are used). Zero dependencies.

- Each item in the input array becomes a `<tbody>` row, each property becomes a column.
- Column headings go in a `<thead>`. By default they come from the properties of the first row, or you can define them (see [Columns](#columns)).
- The generated HTML is designed to meet WCAG 2.2 AA (header scopes, caption, keyboard-focusable scroll region, escaped content). Cell content is escaped unless you opt a column in to HTML with `html` (see [HTML in cells](#html-in-cells)).
- Every column has a sort button (an up/down icon showing ascending, descending or not sorted) unless you turn it off, and a column can be set to start sorted. See [Sorting](#sorting).
- Optionally, columns can be reordered by drag and drop or with the keyboard. See [Reordering columns](#reordering-columns).
- Optionally, the column headings can be hidden. See [Hiding the headings](#hiding-the-headings).
- In a browser, sorting and reordering work automatically as soon as the library is loaded, either with a `<script>` tag or an `import`. No set-up calls are needed.
- A stand-alone stylesheet is included: sticky header, table width up to 100% of its parent, automatic horizontal overflow, and light/dark themes that follow the browser preference.

## Installing

```bash
npm install @totallyinformation/table-builder
```

It works in the browser and in Node.js. In either case, you can use in both ESM and CommonJS environments.

## Usage

The `exports` map in [`package.json`](package.json) selects the right file for `import`/`require` in node.js and in bundlers that honour the `browser` condition.

| File                                 | Target                                |
| ------------------------------------ | ------------------------------------- |
| `dist/node/table-builder.min.mjs`    | node.js 22.19+, ES module, minified   |
| `dist/node/table-builder.min.cjs`    | node.js 22.19+, CommonJS, minified    |
| `dist/browser/table-builder.min.mjs` | Browser (ES2019), ES module, minified |
| `dist/browser/table-builder.min.cjs` | Browser (ES2019), CommonJS, minified  |
| `dist/browser/table-builder.min.js`  | Browser (ES2019), plain script for a `<script src>` tag (global `TableBuilder`), minified |
| `dist/table-builder.css`             | Table styles, unmodified copy of `src/table-builder.css` |
| `dist/table-builder.min.css`         | Table styles, minified (browsers from early 2019) |

Each JavaScript file has a matching source map (`*.min.mjs.map`, `*.min.cjs.map`) and the minified stylesheet has `dist/table-builder.min.css.map`.

### node.js (ES module)

```js
import { buildTable } from 'table-builder'

const html = buildTable([
    { name: 'Ada Lovelace', born: 1815 },
    { name: 'Grace Hopper', born: 1906 },
])
```

### node.js (CommonJS)

```js
const { buildTable } = require('table-builder')
```

### Browser

Load the stylesheet and the library, then place the returned HTML in the page. Sorting and column reordering work straight away: loading the library in a browser switches both on for the whole document, including tables that are added to the page later.

As a module:

```html
<link rel="stylesheet" href="dist/table-builder.css">

<div id="people"></div>

<script type="module">
    import { buildTable } from './dist/browser/table-builder.min.mjs'

    document.getElementById('people').innerHTML = buildTable(
        [
            { name: 'Ada Lovelace', born: 1815 },
            { name: 'Grace Hopper', born: 1906 },
        ],
        undefined,
        { caption: 'Computing pioneers' },
    )
</script>
```

Or with a plain script tag, which creates the global `TableBuilder`:

```html
<link rel="stylesheet" href="dist/table-builder.css">
<script src="dist/browser/table-builder.min.js"></script>

<div id="people"></div>

<script>
    document.getElementById('people').innerHTML = TableBuilder.buildTable([{ name: 'Ada Lovelace', born: 1815 }])
</script>
```

The table fills up to 100% of its parent element, so size the parent to size the table.

The `enableSorting` and `enableReordering` functions are still exported, but you only need them for something different from the automatic behaviour, for example to use another locale for sorting text (`enableSorting(document, { locale: 'de' })`) or to stop the behaviour with the function they return. Calling either again for the same element or document replaces the earlier listener, so nothing is ever handled twice.

## API

```js
buildTable(data, columns?, options?) // => string
```

### Input data

An array of objects. Each item is a row. Items that are not objects produce an empty row. Anything that is not an array is treated as no rows.

Each item consists of an object who's properties are the table columns. If the value of any property is an array or object, it will be "stringified".

### Columns

If the `columns` input property is not given, the columns (and their headings) are the property names of the first row.

Columns is an optional object where each property is a column. The property name is matched against the property names in each data row. Columns are shown in the order defined, and only columns that are defined are shown. A column that is missing from a row produces an empty cell.

Each value is either a string, which is used as the column heading, or an object:

| Property      | Applies to          | Description                                                                                                  |
| ------------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `title`       | All                 | Column heading. Defaults to the property name.                                                               |
| `description` | All                 | Added to the heading's `title` attribute (shown as a tooltip).                                               |
| `type`        | All                 | Expected data type. Defaults to `"any"`. Adds a `tb-type-<type>` class to the column's cells.                |
| `order`       | All                 | Number that overrides the column position. Columns without `order` use their position in the data.           |
| `sort`        | All                 | `"nosort"`: no sort button. `"asc"` or `"desc"`: sort button, and the rows start sorted by this column. Anything else (default): sort button, rows start in input order. See [Sorting](#sorting). |
| `default`     | All                 | Value used when a row has no value for the column (the property is missing, `undefined` or `null`). See [Default values](#default-values). |
| `html`        | All                 | If `true`, string values, `default`, `before` and `after` are rendered as HTML instead of text. **Only use with trusted HTML.** See [HTML in cells](#html-in-cells). |
| `before`      | All                 | Text added before each cell's content. Not added to empty cells.                                             |
| `after`       | All                 | Text added after each cell's content. Not added to empty cells.                                              |
| `dp`          | Numeric types       | Number of decimal places (integer, 0 to 20). Values are rounded and padded.                                  |
| `separator`   | Numeric types       | If `true`, add the locale-specific thousands separator.                                                      |

Numeric types are `number`, `integer`, `decimal` and `currency`. Their cells are right-aligned by the stylesheet. Numeric strings such as `"1234.5"` are formatted as numbers, other non-numeric values are shown unchanged. `dp` and `separator` are ignored for other types. Unknown properties are kept but ignored, so new column properties can be added later.

#### HTML in cells

By default everything is escaped, so `<b>x</b>` in the data shows as the literal text `<b>x</b>`. Set `html: true` on a column to insert its content as HTML instead:

```js
const columns = {
    name: 'Name',
    link: {
        title: 'Link',
        html: true,
        before: '<em>',
        after: '</em>',
        default: '<i>none</i>',
    },
}

buildTable([{ name: 'A', link: '<a href="https://example.com">Example</a>' }, { name: 'B' }], columns)
// Row A: <em><a href="https://example.com">Example</a></em>   Row B: <em><i>none</i></em>
```

- **What is HTML**: string values from the data, `default`, `before` and `after`. Only the boolean `true` turns it on, other values (including the string `"true"`) leave the column escaped.
- **What is still escaped**: numbers, dates and objects/arrays (shown as JSON) in an `html` column, numeric strings that are formatted by `dp`/`separator`, and everything outside the column's cells (headings, `description`, caption, `id`, `className`).
- **Empty cells** still get no `before`/`after`.
- **Sorting** uses the text a cell displays, not its markup: tags and comments are removed and common character references (`&amp;`, `&#39;`, `&nbsp;`) are decoded, so `<b>b</b>` sorts as `b`. In the browser the real text of the cell is used.
- **Security**: the HTML is inserted exactly as given, with no sanitising, and is able to run script (`<img onerror=…>`, `<script>`, …). Only use `html` for HTML you control or have already sanitised. Never use it for user-supplied data.
- Markup you insert must be valid inside a table cell (for example, close the tags you open), otherwise it can break the table structure.

#### Default values

If a row has no value for a column that has a `default`, the default is used instead. "No value" means the property is missing, `undefined` or `null` (a row that is not an object has no values at all). A real value of `""`, `0` or `false` is kept. A `default` of `null` or `undefined` is ignored.

The default is treated exactly as if it were in the data: it is formatted (`dp`, `separator`, `before`, `after`) and used for sorting, including the default sort. The column must be defined as an object to have a `default`; the shorthand string definition cannot have one.

```js
const columns = {
    name: 'Order',
    status: { title: 'Status', default: 'Pending' },
    qty: { title: 'In stock', type: 'number', separator: true, default: 5 },
}

buildTable([{ name: 'A', status: 'Done', qty: 1200 }, { name: 'B' }], columns)
// Row B shows "Pending" and "5"
```

```js
const columns = {
    sku: { title: 'SKU', before: '#', order: -1 }, // moved to the front
    product: 'Product', // string: heading only
    price: {
        title: 'Unit price',
        description: 'Price per unit including VAT',
        type: 'currency',
        dp: 2,
        separator: true,
        before: '£',
    },
    qty: { title: 'In stock', type: 'number', separator: true },
    weight: { title: 'Weight', type: 'decimal', dp: 1, after: ' kg' },
}

const html = buildTable(rows, columns, { caption: 'Stock list', rowHeaderColumn: 'product' })
```

Given a row `{ sku: 'A-100', product: 'Widget', price: 2.5, qty: 15000, weight: 0.25 }` (and the `en-GB` locale) this produces the cells `#A-100`, `Widget`, `£2.50`, `15,000` and `0.3 kg`.

### Sorting

Unless a column's `sort` property is `"nosort"`, its heading contains a button that cycles the column through **ascending**, **descending** and **none**. The state is shown by an icon made of an up and a down triangle (both dim: not sorted, up triangle bright: ascending, down triangle bright: descending), and is exposed to assistive technology with `aria-sort` on the heading. Changes are also announced in a visually hidden status region. Only one column is sorted at a time.

- **Default order**: set `sort` to `"asc"` or `"desc"` on a column and the generated rows start sorted by it (this works in node.js too, no browser needed). If several columns are set, the first one in column order is used. With no `sort` value, rows start in input order.
- **None** restores the original input order, even when a column started sorted.
- **Turning sorting off**: set the `noSort` option to `true` (the default is `false`) to remove all sort buttons for the whole table. The headings are plain text, the click-to-sort behaviour has nothing to attach to, and the sorting markup (`data-tb-index`, `data-tb-sort`) is left out. A column's `sort` of `"asc"` or `"desc"` still sets a fixed row order (and `aria-sort` on its heading), the user just can't change it. The `tb-status` region is only added if `reorderColumns` is on. Only the boolean `true` turns it on.

```js
const html = buildTable(rows, { name: 'Name', score: { title: 'Score', sort: 'desc' } }, { noSort: true })
```

- **How values compare**: real numbers, and values in numeric columns that can be read as numbers, sort numerically using their real value (not the rounded text). Everything else sorts by its displayed text, ignoring case, with numbers inside text compared as numbers (`Item 2` before `Item 10`). Numbers always sort before text, and empty cells always sort last, in both directions. Rows that compare equal keep their input order.
- **Making the buttons work**: nothing to do. Loading the library in a browser calls `enableSorting(document)` for you, which adds a single delegated click listener, so it works for every table on the page, including tables added later. Call `enableSorting(root?, options?)` yourself only to change the settings: `root` is an element or the document (default `document`) and `options.locale` sets the locale used to compare text (default: the browser's locale). A call for a `root` that already has sorting (including the automatic one on the document) replaces it. The function returns another function that removes the listener. `enableSorting` needs a DOM, it throws a `TypeError` if there isn't one. Importing the module in node.js is safe: nothing is enabled there.

```js
const stop = enableSorting(document.getElementById('people'), { locale: 'en-GB' })
// later: stop()
```

### Reordering columns

Set the `reorderColumns` option to `true` (the default is `false`) to let users rearrange the columns of the table:

```js
const html = buildTable(rows, columns, { reorderColumns: true })
```

- **Drag and drop**: every column heading becomes draggable. Drop it on the half of another heading where it should go: the left half (the half at the start of the row) puts it before that column, the other half puts it after. A bar on the heading shows the position while dragging.
- **Keyboard**: each heading gets a grip button (the dotted icon). With the button focused, the left and right arrow keys move the column one place (the keys are swapped for right-to-left text) and focus stays on the button. Modified keys such as Alt+Left are ignored so they don't clash with browser shortcuts. This is the alternative to dragging that WCAG 2.2 requires, and it is the only way to reorder on touch devices, where browsers don't support HTML drag and drop.
- **Announcements**: each move is announced in the status region (for example "Moved Team to position 3 of 5"), as is trying to move past either end.
- **What moves**: the heading and the column's cell in every row. The order is only changed in the page: it is not remembered, and the `data`, `columns` and `order` are not changed. Sorting keeps working on the moved columns and the sorted column keeps its `aria-sort`.
- **Setup**: nothing to do. Like sorting, loading the library in a browser calls `enableReordering(document)` for you. It uses delegated listeners, so it works for tables added later. Only tables built with `reorderColumns` react. You can call `enableReordering(root?)` yourself to limit it to part of the page or to get the function that removes the listeners (a call for a `root` that already has it replaces the earlier one). It throws a `TypeError` if there is no DOM, but importing the module in node.js is safe.

### Hiding the headings

Set the `noHeadings` option to `true` (the default is `false`) to not show the column headings:

```js
const html = buildTable(rows, columns, { noHeadings: true })
```

- **Still in the HTML**: the `<thead>` is still generated, with the headings as plain text, but the table gets the class `tb-no-headings` and the stylesheet hides the header visually (not with `display: none`), so screen readers can still use the headings to describe each column. Without `table-builder.css` the headings will show.
- **No controls**: as controls the user cannot see must not be focusable, there are no sort buttons and no move buttons, so `reorderColumns` is ignored. The sorting markup (`data-tb-index`, `data-tb-sort` and the `tb-status` region) is left out too.
- **Default sort**: a column's `sort` of `"asc"` or `"desc"` still orders the rows (and `aria-sort` stays on its heading), the user just can't change it.
- Only the boolean `true` turns it on.

### Options

| Option            | Description                                                                                                            |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `caption`         | Table `<caption>`. Also used as the accessible name of the scrollable region. Defaults to "Data table" for the region. |
| `id`              | `id` attribute for the `<table>`.                                                                                      |
| `classes`         | Extra class name(s) for the `<table>`. A space separated string.                                                       |
| `style`           | CSS Style for the `<table>`. A string.                                                       |
| `rowHeaderColumn` | Key of a column whose cells are rendered as row headers (`<th scope="row">`).                                          |
| `locale`          | Locale (string or array) for number formatting and for the default sort of text. Defaults to the runtime's locale, i.e. the browser's locale. |
| `reorderColumns`  | Boolean, default `false`. If `true`, column headings can be reordered by drag and drop or the arrow keys. See [Reordering columns](#reordering-columns). |
| `noHeadings`      | Boolean, default `false`. If `true`, the column headings are not shown (they stay in the HTML, visually hidden) and there are no sort or reorder controls. See [Hiding the headings](#hiding-the-headings). |
| `noSort`          | Boolean, default `false`. If `true`, there are no sort buttons, so the user cannot sort the table. A column's `sort` of `"asc"` or `"desc"` still sets a fixed order. See [Sorting](#sorting). |
| `wrapper`         | An object containing the following optional entries related to the table wrapper `<div>` element.                      |
| `wrapper.id`      | `id` attribute for the wrapper element.                                                                                |
| `wrapper.classes` | Extra class name(s) for the wrapper. A space separated string.                                                         |
| `wrapper.style`   | CSS Style for the wrapper. A string.                                                                                   |
| `wrapper.attributes` | A space separated list of HTML attributes to add to the wrapper.                                                    |

### Output

The result is a single string:

```html
<div class="tb-wrapper" role="region" aria-label="Stock list" tabindex="0">
    <table id="…" class="tb-table …">
        <caption>…</caption>
        <thead><tr>
            <th scope="col" aria-sort="ascending…">
                <button type="button" class="tb-sort">
                    <span class="tb-sort-label">Heading</span>
                    <span class="tb-sort-icon" aria-hidden="true"></span>
                </button>
            </th>…
        </tr></thead>
        <tbody><tr data-tb-index="0"><td data-tb-sort="12.5">…</td>…</tr>…</tbody>
    </table>
    <div class="tb-status" role="status"></div>
</div>
```

(Whitespace added here for readability, the real output has none.) The wrapper is the horizontal/vertical scroll container. It is focusable so keyboard users can scroll it, and labelled so that screen readers can announce it.

The sorting markup is only present if at least one column is sortable and the `noSort` option is not set: the sort button (inside the heading), `aria-sort` on the column the rows start sorted by, `data-tb-index` (the row's original position) on each row, `data-tb-sort` (the numeric value to sort by) on cells with numeric values, and the `tb-status` live region. A column set to `"nosort"` has a plain text heading and no `data-tb-sort` values.

With `reorderColumns`, each heading also gets `draggable="true"` and its content is wrapped as `<div class="tb-head"><button type="button" class="tb-move" aria-label="Move column …" aria-keyshortcuts="ArrowLeft ArrowRight"></button>` followed by the sort button (or, for a `"nosort"` column, `<span class="tb-label">`) and `</div>`. The `tb-status` region is added even if no column is sortable.

With `noSort`, headings are plain text (`<th scope="col">Heading</th>`, or a `<span class="tb-label">` inside the `tb-head` wrapper with `reorderColumns`) and only `aria-sort` for a fixed `sort` remains.

With `noHeadings`, the `<table>` has the extra class `tb-no-headings` and each heading is plain text only (`<th scope="col">Heading</th>`), with none of the sort or reorder markup described above.

All text from the data, column definitions and options is HTML-escaped, except for string values, `default`, `before` and `after` of columns that have `html: true`. Objects and arrays in cells are shown as JSON, dates as ISO strings, and `null`/`undefined` as empty cells.

> [!NOTE]
> For anyone using this library in a Markdown-IT plugin or similar, you will need to run the exported functions `enableReordering`, adn `enableSorting` manually, passing a suitable parent element DOM reference. This must be done _after_ the HTML has been added to the DOM.

## Styling

Include `dist/table-builder.min.css` (or the unminified `dist/table-builder.css`), or use one of the two helper functions below. It provides:

- A sticky header row (the `<th>` cells in `<thead>`), or a visually hidden one for tables built with `noHeadings`.
- Table width up to 100% of the parent, with automatic scrolling when the content is larger than the parent. Each column is no wider than its widest cell (heading, body or footing) and no wider than the table's available width, so a table with little content shrinks rather than stretching. Vertical scrolling starts at `--tb-max-height` (default `80vh`) so the sticky header is useful.
- Zebra stripes, row hover and a visible keyboard focus ring.
- Styling for the sort buttons: they look like the heading text, with the up/down icon drawn in CSS in the text colour.
- Styling for reorderable columns: the grip icon (also drawn in CSS) and the bar that shows where a dragged column will be dropped.
- Light and dark themes that follow the browser's `prefers-color-scheme` setting.

### Getting the stylesheet into a page

Two exported functions help, one for each environment. Each throws an error if called in the wrong one.

- `getCssPath()` (node.js only): returns the absolute file system path of the unminified `dist/table-builder.css`, for example to serve it as a static file or copy it into your own build.

    ```js
    import { getCssPath } from '@totallyinformation/table-builder'
    import { copyFile } from 'node:fs/promises'

    await copyFile(getCssPath(), './public/table-builder.css')
    ```

- `addCss(position?)` (browser only): adds the minified stylesheet (it is built into the browser bundles) to the page as a `<style id="tb-styles">` element in the `<head>` and returns the element. `position` is `"first"` or `"last"` (default `"last"`; anything else throws a `TypeError`):
  - `"first"`: before the page's other stylesheets (`<style>` elements and `<link rel="stylesheet">`), so the page's own CSS can override the table styles.
  - `"last"`: at the end of the `<head>`, so the table styles override the page's other CSS.

  Calling it again does not add a second element: the existing one is moved to the requested position.

    ```js
    import { addCss } from '@totallyinformation/table-builder'

    addCss('first')
    ```

    With the plain script build it is `TableBuilder.addCss('first')`.

### Forcing a theme

Set `data-theme="light"` or `data-theme="dark"` on the wrapper or on any ancestor (for example `<html>`):

```js
document.documentElement.dataset.theme = 'dark'
```

### Customising

The look is controlled by CSS custom properties set on `.tb-wrapper`. Override them with a more specific selector than `.tb-wrapper`:

```css
#people .tb-wrapper {
    --tb-max-height: 30rem;
    --tb-head-bg: #5a1f3a;
    --tb-padding: 0.25rem 0.5rem;
}
```

| Property              | Purpose                                   |
| --------------------- | ----------------------------------------- |
| `--tbl-base-hue`      | Sets the overall hue (0-360 on the color wheel). Uses `--base-hue` which is not set, use this in your own CSS to control the base colour. Defaults to 201. |
| `--tb-fg`, `--tb-bg`  | Text and background colours               |
| `--tb-head-fg`, `--tb-head-bg` | Header text and background       |
| `--tb-stripe-bg`      | Background of alternate rows              |
| `--tb-hover-bg`       | Background of the hovered row             |
| `--tb-border`         | Border colour                             |
| `--tb-focus`          | Keyboard focus outline colour             |
| `--tb-font`           | Table font family (default: inherited)    |
| `--tb-padding`        | Cell padding                              |
| `--tb-col-min-width`  | Minimum column width (default: `0`)       |
| `--tb-max-height`     | Maximum height before vertical scrolling  |

## Building

The package is built with [esbuild](https://esbuild.github.io/) (JavaScript) and [LightningCSS](https://lightningcss.dev/) (CSS). A single script, [`bin/build.mjs`](bin/build.mjs), does all of the building.

```shell
npm run build
```

| Command               | What it does                                                           |
| --------------------- | ---------------------------------------------------------------------- |
| `npm run build`       | Builds all JavaScript and CSS once (`node bin/build.mjs`)              |
| `npm run build:js`    | Builds only the JavaScript (`node bin/build.mjs --js`)                 |
| `npm run build:css`   | Builds only the CSS (`node bin/build.mjs --css`)                       |
| `npm run watch`       | Builds, then rebuilds automatically when files in `src/` change (`node bin/build.mjs --watch`). Press Ctrl+C to stop. |

The script also accepts `-w`/`--watch`, `--js`, `--css` and `-h`/`--help`. A failed build exits with a non-zero code, but in watch mode errors are reported and watching carries on.

The all output is in `dist/`

The browser JavaScript bundles embed the minified stylesheet (for `addCss`), so the CSS is always built before the JavaScript and the JavaScript is rebuilt whenever the CSS changes.

## Testing

```shell
npm test
```

This rebuilds and then runs:

- [`test/run.mjs`](test/run.mjs), which builds every JSON file in [`test/data`](test/data) using both the ES module and CommonJS bundles and checks the output.
- [`test/run-dom.mjs`](test/run-dom.mjs), which uses [jsdom](https://github.com/jsdom/jsdom) (a dev dependency) to press the sort buttons, use the arrow keys, simulate drag and drop, and check the row and column order, `aria-sort` and announcements. It also checks that loading the library where a `document` exists enables sorting and reordering automatically.

To check the result visually in a browser:

```shell
npm run build
npm run serve
```

Then open <http://localhost:8080/index.html>. The page renders each test data set, shows the generated HTML and the input data for it, and has controls for the parent width and a light/dark switch.

`npm run test:data` regenerates the large data set, [`test/data/large.json`](test/data/large.json).

## Project layout

| Path          | Contents                                                |
| ------------- | ------------------------------------------------------- |
| `bin/`        | `build.mjs`, the build script (JavaScript, CSS and watch mode) |
| `src/`        | Source: `table-builder.mjs` (HTML generation), `table-sort.mjs` (browser sorting), `table-reorder.mjs` (browser column reordering), `table-css.mjs` (`getCssPath` and `addCss`), `sort.mjs` (shared comparison), `table-dom.mjs` (shared DOM helpers) and `table-builder.css` |
| `dist/`       | Built output (generated)                                |
| `test/`       | Node tests, JSON test data, and the browser test page   |
| `index.html`  | The test HTML page                                      |

## Licence

Apache-2.0. See [`LICENSE`](LICENSE).
