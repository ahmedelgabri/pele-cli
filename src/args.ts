import {parseArgs} from 'node:util'

import type {MonospacePart, RenderOptions} from 'pele'

import {FORMATS} from './report.ts'
import type {Format} from './report.ts'
import {isIcon, isMath, loadResolver} from './resolvers.ts'
import {readInputFile} from './sources.ts'
import {assertEmbeddable, THEMES, themeCss} from './theme.ts'
import {describeError, UsageError} from './usage-error.ts'

// Pele's RenderOptions, used by check and render.
const RENDER_OPTIONS = {
	'auto-direction': {type: 'boolean'},
	config: {type: 'string'},
	'direction-breakpoint': {type: 'string'},
	'font-family': {type: 'string'},
	'font-family-mono': {type: 'string'},
	'font-size': {type: 'string'},
	'icon-resolver': {type: 'string'},
	'id-prefix': {type: 'string'},
	'image-schemes': {type: 'string'},
	images: {type: 'boolean'},
	limit: {type: 'string'},
	'link-rel': {type: 'string'},
	'link-schemes': {type: 'string'},
	links: {type: 'boolean'},
	'math-resolver': {type: 'string'},
	'max-edges': {type: 'string'},
	'max-width': {type: 'string'},
	monospace: {type: 'string'},
	now: {type: 'string'},
	'output-limit': {type: 'string'},
	padding: {type: 'string'},
	responsive: {type: 'boolean'},
} as const

// What render writes, and how.
const OUTPUT_OPTIONS = {
	css: {type: 'string'},
	'markdown-out': {type: 'string'},
	'out-dir': {short: 'o', type: 'string'},
	theme: {type: 'string'},
} as const

// How check and render report results.
const REPORT_OPTIONS = {
	format: {type: 'string'},
} as const

const OPTIONS = {
	...RENDER_OPTIONS,
	...OUTPUT_OPTIONS,
	...REPORT_OPTIONS,
	help: {short: 'h', type: 'boolean'},
	version: {short: 'v', type: 'boolean'},
} as const

const RENDER_FLAGS: readonly string[] = Object.keys(RENDER_OPTIONS)
const OUTPUT_FLAGS: readonly string[] = Object.keys(OUTPUT_OPTIONS)
const REPORT_FLAGS: readonly string[] = Object.keys(REPORT_OPTIONS)

const PARSE_CONFIG = {
	allowNegative: true,
	allowPositionals: true,
	options: OPTIONS,
} as const

type CommandLine = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>
type Flags = Readonly<CommandLine['values']>
type Unset<Options> = {
	[Key in keyof Options]-?: Options[Key] | undefined
}

function parseCommandLine(args: readonly string[]): CommandLine {
	try {
		return parseArgs({...PARSE_CONFIG, args: [...args]})
	} catch (error) {
		throw new UsageError(describeError(error))
	}
}

function number(
	flag: string,
	value: string | undefined,
	min: number,
): number | undefined {
	if (value === undefined) {
		return undefined
	}
	const parsed = Number(value)
	if (value.trim() === '' || !Number.isFinite(parsed) || parsed < min) {
		throw new UsageError(`--${flag} must be a number >= ${min}, got "${value}"`)
	}
	return parsed
}

function oneOf<Choice extends string>(
	flag: string,
	value: string,
	choices: readonly Choice[],
): Choice {
	const choice = choices.find((name) => name === value)
	if (choice === undefined) {
		const names = choices.join(', ')
		throw new UsageError(`--${flag} must be one of ${names}, got "${value}"`)
	}
	return choice
}

function list(value: string | undefined): string[] | undefined {
	return value
		?.split(',')
		.map((item) => item.trim())
		.filter((item) => item !== '')
}

function date(value: string | undefined): Date | undefined {
	if (value === undefined) {
		return undefined
	}
	const parsed = new Date(value)
	if (Number.isNaN(parsed.getTime())) {
		throw new UsageError(`--now must be a date, got "${value}"`)
	}
	return parsed
}

const MONOSPACE_PARTS = ['members', 'attributes', 'files', 'messages'] as const

function monospace(value: string | undefined): MonospacePart[] | undefined {
	return value
		?.split(',')
		.map((part) => oneOf('monospace', part.trim(), MONOSPACE_PARTS))
}

function idPrefix(value: string | undefined): string | undefined {
	// Pele only emits Sankey gradients for prefixes using these characters.
	if (value !== undefined && !/^[\w-]+$/u.test(value)) {
		throw new UsageError(
			'--id-prefix must use ASCII letters, digits, underscores or hyphens',
		)
	}
	return value
}

type Config = NonNullable<RenderOptions['config']>

function isConfig(value: unknown): value is Config {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readConfig(
	file: string | undefined,
): Promise<Config | undefined> {
	if (file === undefined) {
		return undefined
	}
	const source = await readInputFile(file)
	let config: unknown
	try {
		config = JSON.parse(source)
	} catch (error) {
		throw new UsageError(`--config ${file}: ${describeError(error)}`)
	}
	if (!isConfig(config)) {
		throw new UsageError(`--config ${file}: expected a JSON object`)
	}
	return config
}

async function renderOptions(flags: Flags): Promise<RenderOptions> {
	const options: Omit<Unset<RenderOptions>, 'measurer'> = {
		autoDirection: flags['auto-direction'],
		config: await readConfig(flags.config),
		directionBreakpoint: number(
			'direction-breakpoint',
			flags['direction-breakpoint'],
			0,
		),
		fontFamily: flags['font-family'],
		fontFamilyMono: flags['font-family-mono'],
		fontSize: number('font-size', flags['font-size'], 1),
		idPrefix: idPrefix(flags['id-prefix']),
		imageSchemes: list(flags['image-schemes']),
		images: flags.images,
		limit: number('limit', flags.limit, 1),
		linkRel: flags['link-rel'],
		linkSchemes: list(flags['link-schemes']),
		links: flags.links,
		maxEdges: number('max-edges', flags['max-edges'], 1),
		maxWidth: number('max-width', flags['max-width'], 1),
		monospace: monospace(flags.monospace),
		now: date(flags.now),
		outputLimit: number('output-limit', flags['output-limit'], 1),
		padding: number('padding', flags.padding, 0),
		responsive: flags.responsive,
		icons: await loadResolver('icon-resolver', flags['icon-resolver'], isIcon),
		math: await loadResolver('math-resolver', flags['math-resolver'], isMath),
	}
	// Pass only the flags the user set so Pele's own defaults apply to everything else.
	return Object.fromEntries(
		Object.entries(options).filter(([, value]) => value !== undefined),
	)
}

async function customCss(file: string): Promise<string> {
	const css = await readInputFile(file)
	assertEmbeddable(css, file)
	return css
}

async function embeddedCss(flags: Flags): Promise<string> {
	const theme =
		flags.theme === undefined
			? ''
			: themeCss(oneOf('theme', flags.theme, THEMES))
	const custom = flags.css === undefined ? '' : await customCss(flags.css)
	return theme + custom
}

function reportFormat(flags: Flags): Format {
	// GitHub Actions sets GITHUB_ACTIONS=true; annotations then show on the PR.
	const fallback = process.env['GITHUB_ACTIONS'] === 'true' ? 'github' : 'text'
	return oneOf('format', flags.format ?? fallback, FORMATS)
}

export type {Flags}

export {
	embeddedCss,
	OUTPUT_FLAGS,
	parseCommandLine,
	RENDER_FLAGS,
	renderOptions,
	REPORT_FLAGS,
	reportFormat,
}
