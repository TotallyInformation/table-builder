#!/usr/bin/env node
/**
 * Build script for table-builder. Builds all JavaScript bundles (esbuild) and CSS (LightningCSS).
 *
 * Usage:
 *   node bin/build.mjs            Build everything once
 *   node bin/build.mjs --watch    Build, then rebuild automatically when anything in `src/` changes
 *   node bin/build.mjs --js       Only build JavaScript
 *   node bin/build.mjs --css      Only build CSS
 *   node bin/build.mjs --help     Show this help
 *
 * Output goes to `dist/`. See README.md for the list of output files.
 */

import { spawn } from 'node:child_process'
import { copyFile, mkdir, readFile } from 'node:fs/promises'
import { watch as fsWatch, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'src')
const distDir = join(root, 'dist')

const jsEntry = 'src/table-builder.mjs'
const clientEntry = 'src/table-client.mjs'
const cssEntry = 'src/table-builder.css'
const cssMinOut = 'dist/table-builder.min.css'
const cssCopyOut = 'dist/table-builder.css'

/** Browser CSS target: "since 2019-02" */
const cssTargets = 'since 2019-02'

/** Debounce for CSS file-change events (ms) */
const watchDelay = 100

/**
 * The browser-only "client" script (sorting and column reordering, nothing else). It is a standalone file and
 * its text is also embedded in the node.js bundles for `getJs` (see `src/table-js.mjs`), so it is built first.
 * @type {{name: string, entry: string, platform: 'browser', target: string, format: 'iife', outfile: string}}
 */
const clientBuild = {
    name: 'client:iife',
    entry: clientEntry,
    platform: 'browser',
    target: 'es2019',
    format: 'iife',
    outfile: 'dist/browser/table-builder-client.min.js',
}

/**
 * JavaScript bundles to build. Node.js 22.19+ and ES2019 browser targets, each as ESM and CommonJS.
 * @type {Array<{name: string, entry?: string, platform: 'node'|'browser', target: string, format: 'esm'|'cjs'|'iife', outfile: string, globalName?: string}>}
 */
const jsBuilds = [
    { name: 'node:esm', platform: 'node', target: 'node22.19', format: 'esm', outfile: 'dist/node/table-builder.min.mjs' },
    { name: 'node:cjs', platform: 'node', target: 'node22.19', format: 'cjs', outfile: 'dist/node/table-builder.min.cjs' },
    { name: 'browser:esm', platform: 'browser', target: 'es2019', format: 'esm', outfile: 'dist/browser/table-builder.min.mjs' },
    { name: 'browser:cjs', platform: 'browser', target: 'es2019', format: 'cjs', outfile: 'dist/browser/table-builder.min.cjs' },
    {
        name: 'browser:iife',
        platform: 'browser',
        target: 'es2019',
        format: 'iife',
        globalName: 'TableBuilder',
        outfile: 'dist/browser/table-builder.min.js',
    },
]

const args = new Set(process.argv.slice(2))
const watchMode = args.has('--watch') || args.has('-w')
const onlyJs = args.has('--js')
const onlyCss = args.has('--css')
const doJs = !onlyCss || onlyJs
const doCss = !onlyJs || onlyCss

/**
 * Log a message with a timestamp prefix.
 * @param {string} msg Message to log
 * @return {void}
 */
function log(msg) {
    console.log(`[build ${new Date().toTimeString().slice(0, 8)}] ${msg}`)
}

/**
 * Create an esbuild plugin that reports the result of each (re)build.
 * @param {string} name Name of the build, used in log output
 * @return {import('esbuild').Plugin} The plugin
 */
function reportPlugin(name) {
    return {
        name: 'report',
        setup(build) {
            build.onEnd((result) => {
                if (result.errors.length > 0) {
                    log(`JS ${name}: FAILED (${result.errors.length} error(s))`)
                } else {
                    log(`JS ${name}: ${build.initialOptions.outfile}`)
                }
            })
        },
    }
}

/**
 * Create an esbuild plugin that supplies the minified stylesheet to `src/table-css.mjs` as text.
 * Browser bundles embed it (without the source map comment). Node.js bundles get an empty string
 * as they have no use for it (they return the path of the CSS file instead).
 * @param {'node'|'browser'} platform Platform being built
 * @return {import('esbuild').Plugin} The plugin
 */
function cssTextPlugin(platform) {
    return {
        name: 'css-text',
        setup(build) {
            build.onLoad({ filter: /table-builder\.min\.css$/ }, async (loadArgs) => {
                // console.log('cssTextPlugin onLoad', loadArgs.path, platform)
                // if (platform === 'node') return { contents: '', loader: 'text' }
                const css = await readFile(loadArgs.path, 'utf8')
                return { contents: css.replace(/\/\*# sourceMappingURL=.*?\*\//g, '').trim(), loader: 'text' }
            })
        },
    }
}

/**
 * Create an esbuild plugin that supplies the minified client script to `src/table-js.mjs` as text.
 * Node.js bundles embed it (without the source map comment) for `getJs`. Browser bundles get an empty
 * string as `getJs` is node.js only, which keeps them small.
 * @param {'node'|'browser'} platform Platform being built
 * @return {import('esbuild').Plugin} The plugin
 */
function jsTextPlugin(platform) {
    return {
        name: 'js-text',
        setup(build) {
            build.onLoad({ filter: /table-builder-client\.min\.js$/ }, async (loadArgs) => {
                if (platform !== 'node') return { contents: '', loader: 'text' }
                const js = await readFile(loadArgs.path, 'utf8')
                return { contents: js.replace(/^\/\/# sourceMappingURL=.*$/gm, '').trim(), loader: 'text' }
            })
        },
    }
}

/**
 * Build the esbuild options for one JavaScript bundle.
 * `import.meta.url` is only meaningful in node.js (see `getCssPath`): CommonJS node.js bundles get an
 * equivalent made from `__filename`, other bundles get `undefined` (avoids esbuild's empty `import.meta` warning).
 * @param {typeof jsBuilds[number]} b Bundle definition
 * @return {import('esbuild').BuildOptions} esbuild options
 */
function jsOptions(b) {
    const nodeCjs = b.platform === 'node' && b.format === 'cjs'
    const nodeEsm = b.platform === 'node' && b.format === 'esm'
    return {
        entryPoints: [b.entry ?? jsEntry],
        bundle: true,
        platform: b.platform,
        target: b.target,
        format: b.format,
        globalName: b.globalName,
        minify: true,
        sourcemap: true,
        outfile: b.outfile,
        absWorkingDir: root,
        logLevel: 'warning',
        define: nodeEsm ? {} : { 'import.meta.url': nodeCjs ? '__tbImportMetaUrl' : 'undefined' },
        banner: nodeCjs ? { js: 'var __tbImportMetaUrl=require("node:url").pathToFileURL(__filename).href;' } : {},
        plugins: [cssTextPlugin(b.platform), jsTextPlugin(b.platform), reportPlugin(b.name)],
        loader: {
            '.css': 'text', // Allows CSS files to be imported
        },
    }
}

/**
 * Find the LightningCSS CLI executable installed by `lightningcss-cli`.
 * @return {string} Absolute path to the executable
 */
function lightningCssBin() {
    const require = createRequire(import.meta.url)
    const dir = dirname(require.resolve('lightningcss-cli/package.json'))
    const exe = join(dir, process.platform === 'win32' ? 'lightningcss.exe' : 'lightningcss')
    if (!existsSync(exe)) {
        throw new Error(`LightningCSS executable not found at ${exe}. Try running "npm install" again.`)
    }
    return exe
}

/**
 * Run a command and wait for it to finish.
 * @param {string} cmd Executable
 * @param {string[]} cmdArgs Arguments
 * @return {Promise<void>} Resolves on exit code 0, otherwise rejects
 */
function run(cmd, cmdArgs) {
    return new Promise((res, rej) => {
        const child = spawn(cmd, cmdArgs, { cwd: root, stdio: 'inherit' })
        child.on('error', rej)
        child.on('close', (code) => {
            if (code === 0) res()
            else rej(new Error(`${cmd} exited with code ${code}`))
        })
    })
}

/**
 * Build the CSS: a minified, bundled version (with source map) and an unmodified copy.
 * Errors are logged and returned as a boolean so that watch mode can carry on.
 * @return {Promise<boolean>} True if the build succeeded
 */
async function buildCss() {
    try {
        await mkdir(distDir, { recursive: true })
        await run(lightningCssBin(), ['--bundle', '--minify', '--sourcemap', '--targets', cssTargets, cssEntry, '-o', cssMinOut])
        await copyFile(join(root, cssEntry), join(root, cssCopyOut))
        log(`CSS: ${cssMinOut}, ${cssCopyOut}`)
        return true
    } catch (e) {
        log(`CSS: FAILED - ${e.message}`)
        return false
    }
}

/**
 * Build all JavaScript bundles once. The client script is built first as the node.js bundles embed it,
 * then the rest are built in parallel.
 * @return {Promise<boolean>} True if every bundle succeeded
 */
async function buildJs() {
    try {
        await esbuild.build(jsOptions(clientBuild))
    } catch (e) {
        // esbuild has already printed the details of any errors
        return false
    }
    const results = await Promise.allSettled(jsBuilds.map((b) => esbuild.build(jsOptions(b))))
    // esbuild has already printed the details of any errors
    return results.every((r) => r.status === 'fulfilled')
}

/**
 * Build once and exit with a non-zero code on failure.
 * @return {Promise<void>}
 */
async function buildOnce() {
    // The browser JavaScript embeds the minified CSS, so that must exist first
    const cssOk = doCss || (doJs && !existsSync(join(root, cssMinOut))) ? await buildCss() : true
    const jsOk = doJs && cssOk ? await buildJs() : cssOk
    if (!cssOk || !jsOk) {
        process.exitCode = 1
    }
}

/**
 * Build, then watch `src/` and rebuild automatically on change until interrupted.
 * @return {Promise<void>}
 */
async function buildAndWatch() {
    /** @type {import('esbuild').BuildContext[]} */
    const contexts = []
    /** @type {import('node:fs').FSWatcher | undefined} */
    let cssWatcher
    /** @type {NodeJS.Timeout | undefined} */
    let cssTimer
    let cssRunning = false
    let cssPending = false

    // The browser JavaScript embeds the minified CSS: build it first. esbuild watches the file, so
    // JavaScript is rebuilt whenever the CSS is.
    if (!doCss && doJs && !existsSync(join(root, cssMinOut))) {
        await buildCss()
    }

    if (doCss) {
        /** Run a CSS build, making sure only one runs at a time and that changes arriving during a build trigger another.
         * @return {Promise<void>}
         */
        const cssBuild = async () => {
            if (cssRunning) {
                cssPending = true
                return
            }
            cssRunning = true
            do {
                cssPending = false
                await buildCss()
            } while (cssPending)
            cssRunning = false
        }

        await cssBuild()
        cssWatcher = fsWatch(srcDir, { recursive: true }, (_event, filename) => {
            if (filename && !String(filename).endsWith('.css')) return
            clearTimeout(cssTimer)
            cssTimer = setTimeout(cssBuild, watchDelay)
        })
    }

    if (doJs) {
        // The node.js bundles embed the client script: make sure it exists before they are built, then
        // watch it so that they are rebuilt whenever it changes.
        try {
            await esbuild.build(jsOptions(clientBuild))
        } catch (e) {
            // Reported by esbuild, carry on so that the watcher can pick up a fix
        }
        for (const b of [clientBuild, ...jsBuilds]) {
            const ctx = await esbuild.context(jsOptions(b))
            contexts.push(ctx)
            // watch() runs the initial build; errors are reported by the plugin and must not stop the watcher
            await ctx.watch()
        }
    }

    log(`Watching ${srcDir} for changes. Press Ctrl+C to stop.`)

    await new Promise((res) => {
        const stop = () => res()
        process.once('SIGINT', stop)
        process.once('SIGTERM', stop)
    })

    log('Stopping watchers')
    clearTimeout(cssTimer)
    cssWatcher?.close()
    await Promise.all(contexts.map((c) => c.dispose()))
}

if (args.has('--help') || args.has('-h')) {
    console.log([
        'Usage: node bin/build.mjs [options]',
        '',
        'Options:',
        '  -w, --watch   Build, then rebuild automatically when files in src/ change',
        '      --js      Only build JavaScript',
        '      --css     Only build CSS',
        '  -h, --help    Show this help',
    ].join('\n'))
} else if (watchMode) {
    await buildAndWatch()
} else {
    await buildOnce()
}
