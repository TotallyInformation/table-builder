/**
 * Entry point of the browser-only "client" script.
 *
 * This is bundled on its own (see `bin/build.mjs`) into `dist/browser/table-builder-client.min.js`: a
 * self-contained script that switches on column sorting and column reordering for every table built with
 * `buildTable`. It is for pages where the HTML is generated on a server. The server delivers the script
 * as text (`getJs`) or as a file (`getJsPath`), see `src/table-js.mjs`.
 *
 * It has no exports and creates no global variable. Both features use delegated listeners on `document`
 * and the document is marked once they are on, so it can be loaded anywhere in the page, including before
 * the tables exist, and it does no harm if it or the full `TableBuilder` bundle is loaded more than once.
 */
import { enableSorting } from './table-sort.mjs'
import { enableReordering } from './table-reorder.mjs'
import { enableAutomatically } from './table-dom.mjs'

enableAutomatically(enableSorting, enableReordering)
