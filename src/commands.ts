import {PeleError, render} from 'pele'

import {embeddedCss, renderOptions, reportFormat} from './args.ts'
import type {Flags} from './args.ts'
import {KEYWORDS} from './diagram-types.ts'
import {ExitCode} from './exit-code.ts'
import {assertDistinctOutputs, markdownOut, writeOutputs} from './outputs.ts'
import type {MarkdownOut, Rendered} from './outputs.ts'
import {report, toProblem} from './report.ts'
import type {Outcome, Problem} from './report.ts'
import {
	markdownDiagrams,
	readDiagrams,
	readsStdin,
	readStdin,
} from './sources.ts'
import type {Diagram} from './sources.ts'
import {embedStyle} from './theme.ts'
import {UsageError} from './usage-error.ts'

type Renderer = (
	source: string,
	ordinal: number | undefined,
) => Omit<Rendered, 'diagram'>

async function readInputs(
	files: readonly string[],
	fromStdin: boolean,
): Promise<Diagram[]> {
	if (fromStdin) {
		return await readStdin()
	}
	const perFile = await Promise.all(
		files.map(async (file) => await readDiagrams(file)),
	)
	return perFile.flat()
}

/**
 * Renders each diagram, collecting the ones Pele rejects.
 * @param diagrams - Diagrams to render.
 * @param renderSvg - Turns diagram source into SVG markup.
 * @param onRendered - Omit for check so SVGs can be discarded immediately.
 * @returns The problems.
 */
function renderEach(
	diagrams: readonly Diagram[],
	renderSvg: Renderer,
	onRendered?: (result: Rendered) => void,
): Problem[] {
	const problems: Problem[] = []
	for (const [index, diagram] of diagrams.entries()) {
		try {
			const ordinal = diagrams.length === 1 ? undefined : index + 1
			const result = renderSvg(diagram.source, ordinal)
			onRendered?.({diagram, ...result})
		} catch (error) {
			if (!(error instanceof PeleError)) {
				throw error
			}
			problems.push(toProblem(diagram, error))
		}
	}
	return problems
}

async function createRenderer(flags: Flags, css: string): Promise<Renderer> {
	const options = await renderOptions(flags)
	return (source, ordinal) => {
		const {idPrefix} = options
		const scoped =
			idPrefix === undefined || ordinal === undefined
				? options
				: {...options, idPrefix: `${idPrefix}-${ordinal}`}
		const {svg, type} = render(source, scoped)
		return {svg: css === '' ? svg : embedStyle(svg, css), type}
	}
}

function exitCode(problems: readonly Problem[]): number {
	return problems.length === 0 ? ExitCode.ok : ExitCode.invalid
}

function renderToStdout(
	diagrams: readonly Diagram[],
	renderSvg: Renderer,
): Outcome {
	const problems = renderEach(diagrams, renderSvg, ({svg}) => {
		process.stdout.write(`${svg}\n`)
	})
	return {diagrams: diagrams.length, problems}
}

async function renderToFiles(
	diagrams: readonly Diagram[],
	renderSvg: Renderer,
	outDir: string | undefined,
	markdown: MarkdownOut | undefined,
): Promise<Outcome> {
	const rendered: Rendered[] = []
	const problems = renderEach(diagrams, renderSvg, (result) => {
		rendered.push(result)
	})
	const written = await writeOutputs(rendered, outDir, markdown)
	return {diagrams: diagrams.length, problems, written}
}

async function check(files: readonly string[], flags: Flags): Promise<number> {
	const format = reportFormat(flags)
	const fromStdin = readsStdin(files)
	const renderSvg = await createRenderer(flags, '')
	const diagrams = await readInputs(files, fromStdin)
	// Check renders rather than only parsing: layout and output limits fail at render time.
	const problems = renderEach(diagrams, renderSvg)
	report(format, {diagrams: diagrams.length, problems}, true)
	return exitCode(problems)
}

async function renderCommand(
	files: readonly string[],
	flags: Flags,
): Promise<number> {
	const fromStdin = readsStdin(files)
	const outDir = flags['out-dir']
	if (fromStdin && outDir !== undefined) {
		throw new UsageError('--out-dir cannot be used with stdin')
	}
	const format = reportFormat(flags)
	if (fromStdin && format === 'json') {
		throw new UsageError(
			'--format json cannot be used with stdin: the SVG goes to stdout',
		)
	}
	const markdown = await markdownOut(files, flags['markdown-out'])
	const renderSvg = await createRenderer(flags, await embeddedCss(flags))
	const diagrams =
		markdown === undefined
			? await readInputs(files, fromStdin)
			: markdownDiagrams(markdown.input, markdown.document)
	if (!fromStdin) {
		const inputs = [...files, flags.config, flags.css].filter(
			(file) => file !== undefined,
		)
		await assertDistinctOutputs(diagrams, outDir, markdown, inputs)
	}
	const outcome = fromStdin
		? renderToStdout(diagrams, renderSvg)
		: await renderToFiles(diagrams, renderSvg, outDir, markdown)
	report(format, outcome, false)
	return exitCode(outcome.problems)
}

function listTypes(): number {
	const rows = Object.entries(KEYWORDS)
	const width = Math.max(...rows.map(([type]) => type.length))
	for (const [type, keywords] of rows) {
		process.stdout.write(`${type.padEnd(width)}  ${keywords.join(', ')}\n`)
	}
	return ExitCode.ok
}

export {check, listTypes, renderCommand}
