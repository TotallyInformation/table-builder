# AGENTS.md

This file provides guidance to agents when working with code in this repository.

## Project

- Module that creates HTML tables from input data. Must work in both node.js and the browser (no node-only or DOM-only APIs in core code). The only DOM code is the browser-side `enableSorting` in `src/table-sort.mjs` and `enableReordering` in `src/table-reorder.mjs` (with helpers in `src/table-dom.mjs`). They do nothing at import time themselves; the entry point `src/table-builder.mjs` enables both on `document` automatically when a global `document` exists (browser only), so users need no set-up calls. The `enable*` functions stay exported and are idempotent per root, and importing the bundle in node.js stays safe. A browser `<script src>` build (`dist/browser/table-builder.min.js`, global `TableBuilder`) is also produced.
- For server-rendered pages there is a separate stand-alone browser script, `dist/browser/table-builder-client.min.js` (entry `src/table-client.mjs`: only sorting and reordering, no exports, no global). Its text is embedded in the node.js bundles and delivered by `getJs()` (node only), its path by `getJsPath()`, both in `src/table-js.mjs` (like `getCss`/`getCssPath`). It is built before the other JavaScript. The automatic enabling goes through `enableAutomatically` in `src/table-dom.mjs`, which marks the document so that several copies of the library never double-handle events.
- `buildTable` never puts sort or move buttons in the HTML (a button that does nothing without the script is misleading). Sortable headings are plain text marked `data-tb-sortable` with the label in `<span class="tb-label">`; `enableSorting` in `src/table-sort.mjs` swaps each label for the `button.tb-sort`. With `reorderColumns` headings are marked `data-tb-reorderable`; `enableReordering` in `src/table-reorder.mjs` sets `draggable="true"` and wraps the content with the `button.tb-move` in `div.tb-head`. Both handle existing tables and tables added later via a `MutationObserver` (`watchAdded` in `src/table-dom.mjs`), so tests that add tables must `await` a tick.
- Input: array of objects. Each array item is a `<tbody>` row; each object property is a column.
- The first row of the input defines the column headers, which go in `<thead>`.
- Optional 2nd input object defines columns: each property is a column, in the order defined, and main-data entries are matched against these keys. A property value is either:
  - a string: used as the column heading, or
  - an object: `title` (heading), `description` (added to the heading's HTML `title` attribute), `type` (expected data type, defaults to `"any"`). An optional property should allow for overriding column order. More properties are likely to be added later, so keep the handling extensible.
- Generated HTML should meet latest WCAG AA standards.
- A stand-alone CSS file should be included for table formatting.
  - The `<thead>` section should be sticky.
  - The width of the table should be up to 100% of the parent element. x-overflow should be automatic.

## Non-obvious rules

- [`README.md`](README.md) documents the module's usage, API (data, columns, options), CSS and build/test commands. It MUST be kept up to date: whenever a feature, option, column property, CSS custom property, build output or script is added, changed or removed, update the README in the same change. Also keep the JSDoc on `buildTable` and the test data/tests in step.
- All building is done by the single script [`bin/build.mjs`](bin/build.mjs) (esbuild JS API + LightningCSS CLI; `--watch`, `--js`, `--css` options). Change builds there, not in `package.json`.
- Scripts in [`package.json`](package.json): `npm run build` (JS + CSS), `npm run build:js`, `npm run build:css`, `npm run watch` (rebuild on change), `npm test` (build + node checks in `test/run.mjs` + jsdom checks of the sort buttons in `test/run-dom.mjs`), `npm run serve` (static server for [`index.html`](index.html)), `npm run test:data` (regenerates `test/data/large.json`). There is no lint script yet.
- All code goes in `src/`. Built output goes in `dist/`. Build both node.js and browser targets, each as ESM and CommonJS.
- Because `package.json` is `"type": "commonjs"`, ES modules MUST use the `.mjs` extension and CommonJS MUST use `.cjs`. A plain `.js` file is treated as CommonJS.
- Testing: use JSON test input files plus a simple HTML page for browser checks.
- Use ESBUILD for any JavaScript builds. Target ES2019 for browser builds and node.js 22.19+ for node.js builds.
- Use LightningCSS for any CSS builds. Target early 2019 for output CSS standards.
- Additional requirements will be added as development progresses. Likely enhancements may include sticky left and right columns, column formatting & rules-based highlighting of rows, columns and cells. An edit feature may also be added later.
- Anything that needs a pointer (for example drag and drop) must also have a keyboard alternative (WCAG 2.2 SC 2.5.7).

## Code style

- Follow [`.roo/rules-code/01-js-style.md`](.roo/rules-code/01-js-style.md): 4-space indent, single quotes, no trailing semicolons, trailing commas, JSDoc with the description on the first line and `@return` (not `@returns`), prefer ES modules.
- Javascript source can use current JavaScript standards.
- CSS Source can use current CSS standards.
