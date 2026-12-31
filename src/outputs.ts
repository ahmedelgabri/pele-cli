import {mkdir, stat, writeFile} from 'node:fs/promises'
import path from 'node:path'

import type {DiagramType} from 'pele'

import {imageLine, replaceBlocks} from './markdown-out.ts'
import type {Replacement} from './markdown-out.ts'
import {isMarkdown, readInputFile} from './sources.ts'
import type {Diagram} from './sources.ts'
import {describeError, UsageError} from './usage-error.ts'

interface Rendered {
	readonly diagram: Diagram
	readonly svg: string
	readonly type: DiagramType
}

/** `--markdown-out`: a copy of `input` with diagrams replaced by images. */
interface MarkdownOut {
	readonly document: string
	readonly input: string
	readonly output: string
}

interface OutputFile {
	readonly content: string
	readonly target: string
}

function outputPath(
	diagram: Diagram,
	outDir: string | undefined,
	extension = '.svg',
): string {
	const name = path.basename(diagram.file, path.extname(diagram.file))
	const suffix = diagram.index === undefined ? '' : `-${diagram.index}`
	const file = `${name}${suffix}${extension}`
	return path.join(outDir ?? path.dirname(diagram.file), file)
}

function withNewline(text: string): string {
	return text.endsWith('\n') ? text : `${text}\n`
}

// Hard links share a device and inode. For new paths, compare the nearest
// existing ancestor and the names of the missing components.
async function destination(file: string): Promise<string> {
	try {
		const {dev, ino} = await stat(file, {bigint: true})
		return `${dev}:${ino}`
	} catch (error) {
		if (
			path.dirname(file) === file ||
			!(error instanceof Error && 'code' in error && error.code === 'ENOENT')
		) {
			throw new UsageError(describeError(error))
		}
		return path.join(await destination(path.dirname(file)), path.basename(file))
	}
}

async function assertDistinctOutputs(
	diagrams: readonly Diagram[],
	outDir: string | undefined,
	markdown: MarkdownOut | undefined,
	inputs: readonly string[],
): Promise<void> {
	const files = diagrams.map((diagram) => ({
		target: outputPath(diagram, outDir),
		writer: diagram.file,
	}))
	if (markdown !== undefined) {
		for (const diagram of diagrams) {
			files.push({
				target: outputPath(diagram, outDir, '.mmd'),
				writer: diagram.file,
			})
		}
		files.push({target: markdown.output, writer: '--markdown-out'})
	}
	const inputKeys = new Set(
		await Promise.all(inputs.map(async (file) => await destination(file))),
	)
	const targets = await Promise.all(
		files.map(async ({target, writer}) => ({
			target,
			writer,
			key: await destination(target),
		})),
	)
	const writers = new Map<string, string>()
	for (const {key, target, writer} of targets) {
		if (inputKeys.has(key)) {
			throw new UsageError(`${target} would overwrite an input file`)
		}
		const other = writers.get(key)
		if (other !== undefined) {
			throw new UsageError(`${other} and ${writer} would both write ${target}`)
		}
		writers.set(key, writer)
	}
}

async function markdownOut(
	files: readonly string[],
	output: string | undefined,
): Promise<MarkdownOut | undefined> {
	if (output === undefined) {
		return undefined
	}
	// Stdin arrives as [] or ['-'], which this rejects as well.
	const [input] = files
	if (files.length !== 1 || input === undefined || !isMarkdown(input)) {
		throw new UsageError('--markdown-out needs exactly one Markdown input file')
	}
	if (path.resolve(output) === path.resolve(input)) {
		throw new UsageError(
			'--markdown-out must be a new file: replacing the input would lose the diagram source',
		)
	}
	return {input, output, document: await readInputFile(input)}
}

/**
 * The Markdown copy, and each rendered diagram's source next to its SVG.
 * Blocks Pele rejected stay as code, so the copy keeps everything.
 * @param markdown - Input and output Markdown files.
 * @param rendered - Diagrams from that input that rendered.
 * @param outDir - Where the SVGs go, as given by --out-dir.
 * @returns The files to write.
 */
function markdownFiles(
	markdown: MarkdownOut,
	rendered: readonly Rendered[],
	outDir: string | undefined,
): OutputFile[] {
	const replacements: Replacement[] = []
	for (const {diagram, type} of rendered) {
		if (diagram.block !== undefined) {
			const svg = outputPath(diagram, outDir)
			replacements.push({
				end: diagram.block.end,
				start: diagram.block.start,
				text: imageLine(
					markdown.output,
					svg,
					`${type} diagram`,
					diagram.block.indent,
				),
			})
		}
	}
	const copy = replaceBlocks(markdown.document, replacements)
	return [
		...rendered.map(({diagram}) => ({
			content: withNewline(diagram.source),
			target: outputPath(diagram, outDir, '.mmd'),
		})),
		{content: copy, target: markdown.output},
	]
}

/**
 * Writes each rendered SVG, and the Markdown copy when asked for.
 * @param rendered - Diagrams that rendered.
 * @param outDir - --out-dir, or next to each input.
 * @param markdown - --markdown-out.
 * @returns The written files, in order.
 */
async function writeOutputs(
	rendered: readonly Rendered[],
	outDir: string | undefined,
	markdown: MarkdownOut | undefined,
): Promise<string[]> {
	const svgs = rendered.map(({diagram, svg}) => ({
		content: withNewline(svg),
		target: outputPath(diagram, outDir),
	}))
	const files =
		markdown === undefined
			? svgs
			: [...svgs, ...markdownFiles(markdown, rendered, outDir)]
	const directories = new Set(files.map(({target}) => path.dirname(target)))
	try {
		await Promise.all(
			[...directories].map(async (directory) => {
				await mkdir(directory, {recursive: true})
			}),
		)
		await Promise.all(
			files.map(async ({content, target}) => {
				await writeFile(target, content)
			}),
		)
	} catch (error) {
		throw new UsageError(describeError(error))
	}
	return files.map(({target}) => target)
}

export type {MarkdownOut, Rendered}
export {assertDistinctOutputs, markdownOut, writeOutputs}
