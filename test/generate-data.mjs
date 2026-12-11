/**
 * Generates test/data/large.json: many rows and columns to exercise
 * the sticky header and horizontal/vertical scrolling.
 * Run with: npm run test:data
 */
import { writeFileSync } from 'node:fs'

const ROWS = 100
const COLS = 14
const outFile = new URL('./data/large.json', import.meta.url)

const columns = {
    id: { title: 'ID', type: 'number', description: 'Row identifier' },
    name: { title: 'Name', description: 'Generated name' },
}
for (let c = 1; c <= COLS - 2; c++) {
    columns[`col${c}`] = {
        title: `Column number ${c}`,
        type: c % 2 ? 'number' : 'any',
        description: `Generated column ${c}`,
    }
}

const data = []
for (let r = 1; r <= ROWS; r++) {
    const row = { id: r, name: `Row ${r}` }
    for (let c = 1; c <= COLS - 2; c++) {
        row[`col${c}`] = c % 2 ? r * c : `Text ${r}-${c}`
    }
    data.push(row)
}

const doc = {
    title: 'Large: sticky header and scrolling',
    description: `${ROWS} rows x ${COLS} columns. Scroll the table: the header stays visible, and horizontal overflow scrolls automatically.`,
    options: {
        caption: 'Large generated table',
        rowHeaderColumn: 'name',
    },
    columns,
    data,
}

writeFileSync(outFile, JSON.stringify(doc, null, 4) + '\n')
console.log(`Wrote ${outFile.pathname}`)
