import {PeleError, render} from 'pele'

import {embeddedCss, renderOptions, reportFormat} from './args.ts'
import type {Flags} from './args.ts'
import {KEYWORDS} from './diagram-types.ts'
import {ExitCode} from './exit-code.ts'
import {assertDistinctOutputs, markdownOut, writeOutputs} from './outputs.ts'
import type {Rendered} from './outputs.ts'
import {report, toProblem} from './report.ts'
import type {Problem} from './report.ts'
import {
	markdownDiagrams,
	readDiagrams,
	readsStdin,
	readStdin,
} from './sources.ts'
import type {Diagram} from './sources.ts'
import {embedStyle} from './theme.ts'
import {UsageError} from './usage-error.ts'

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

type Renderer = (diagram: Diagram, ordinal?: number) => Rendered

async function createRenderer(flags: Flags, css = ''): Promise<Renderer> {
	const options = await renderOptions(flags)
	const {idPrefix} = options
	return (diagram, ordinal) => {
		const scoped =
			idPrefix === undefined || ordinal === undefined
				? options
				: {...options, idPrefix: `${idPrefix}-${ordinal}`}
		const {svg, type} = render(diagram.source, scoped)
		return {diagram, svg: css === '' ? svg : embedStyle(svg, css), type}
	}
}

// Check needs layout and output-limit errors, but not the generated SVGs.
function renderEach(
	diagrams: readonly Diagram[],
	renderSvg: Renderer,
	onRendered?: (result: Rendered) => void,
): Problem[] {
	const problems: Problem[] = []
	for (const [index, diagram] of diagrams.entries()) {
		try {
			const ordinal = diagrams.length > 1 ? index + 1 : undefined
			const result = renderSvg(diagram, ordinal)
			onRendered?.(result)
		} catch (error) {
			if (!(error instanceof PeleError)) {
				throw error
			}
			problems.push(toProblem(diagram, error))
		}
	}
	return problems
}

function exitCode(problems: readonly Problem[]): number {
	return problems.length === 0 ? ExitCode.ok : ExitCode.invalid
}

async function check(files: readonly string[], flags: Flags): Promise<number> {
	const format = reportFormat(flags)
	const fromStdin = readsStdin(files)
	const renderSvg = await createRenderer(flags)
	const diagrams = await readInputs(files, fromStdin)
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
		const inputs = [
			...files,
			flags.config,
			flags.css,
			flags['icon-resolver'],
			flags['math-resolver'],
		].filter((file) => file !== undefined)
		await assertDistinctOutputs(diagrams, outDir, markdown, inputs)
	}
	const rendered: Rendered[] = []
	const problems = renderEach(diagrams, renderSvg, (result) => {
		if (fromStdin) {
			process.stdout.write(`${result.svg}\n`)
		} else {
			rendered.push(result)
		}
	})
	const output = fromStdin
		? {}
		: {written: await writeOutputs(rendered, outDir, markdown)}
	report(format, {diagrams: diagrams.length, problems, ...output}, false)
	return exitCode(problems)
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
