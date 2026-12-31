import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {text} from 'node:stream/consumers'

import {describeError, UsageError} from './usage-error.ts'

/** Where a diagram's code block sits in its Markdown file. */
interface Block {
	/** Index of the opening fence line in splitLines() of the file. */
	readonly start: number
	/** Last line to replace, or the line count for a block that runs to EOF. */
	readonly end: number
	/** Preserve the quote markers and spaces when replacing the fence. */
	readonly indent: string
	/** Prefix lengths can differ on every line of an indented or quoted block. */
	readonly columnOffsets?: readonly number[]
}

interface Diagram {
	/** Display path, or `<stdin>`. */
	readonly file: string
	/** Lines in `file` before the diagram source, used to map Pele error lines back to the file. */
	readonly lineOffset: number
	/** 1-based position of the block in a Markdown file. */
	readonly index?: number
	/** Set for diagrams from Markdown. */
	readonly block?: Block
	readonly source: string
}

interface Fence {
	readonly block: Block
	readonly lineOffset: number
	readonly source: string
}

interface CodeBlock {
	readonly end: number
	readonly fence?: Fence
}

interface OpeningFence {
	readonly closing: RegExp
	readonly indent: string
	readonly language: string
}

const STDIN = '<stdin>'
const DIAGRAM_EXTENSIONS = new Set(['.mermaid', '.mmd'])
const MARKDOWN_EXTENSIONS = new Set(['.markdown', '.md'])
const FENCE_LANGUAGE = 'mermaid'
const OPENING_FENCE = /^(?<indent> {0,3})(?<fence>`{3,}|~{3,})(?<info>.*)$/u

/**
 * Decides from the arguments alone whether the input is stdin, so usage
 * errors come before any reading.
 * @param files - File arguments; none or a single `-` means stdin.
 * @returns Whether to read stdin.
 */
function readsStdin(files: readonly string[]): boolean {
	if (files.length === 0) {
		if (process.stdin.isTTY) {
			throw new UsageError('no input files')
		}
		return true
	}
	if (files.length === 1 && files[0] === '-') {
		return true
	}
	if (files.includes('-')) {
		throw new UsageError('stdin (-) cannot be combined with files')
	}
	return false
}

async function readStdin(): Promise<Diagram[]> {
	return [{file: STDIN, lineOffset: 0, source: await text(process.stdin)}]
}

async function readInputFile(file: string): Promise<string> {
	try {
		return await readFile(file, 'utf8')
	} catch (error) {
		throw new UsageError(`${file}: ${describeError(error)}`)
	}
}

/**
 * Splits a document into lines. Block positions index into this, so the
 * Markdown rewriter must split the same way.
 * @param document - The document.
 * @returns Its lines, without line endings.
 */
function splitLines(document: string): string[] {
	return document.split(/\r?\n/u)
}

function parseOpeningFence(line: string): OpeningFence | undefined {
	const groups = OPENING_FENCE.exec(line)?.groups
	if (groups === undefined) {
		return undefined
	}
	const {fence = '', indent = '', info = ''} = groups
	// CommonMark: the info string of a backtick fence cannot contain backticks.
	if (fence.startsWith('`') && info.includes('`')) {
		return undefined
	}
	return {
		closing: new RegExp(
			`^ {0,3}${fence.charAt(0)}{${fence.length},}\\s*$`,
			'u',
		),
		indent,
		language: info.trim().split(/\s+/u).at(0)?.toLowerCase() ?? '',
	}
}

function unquote(
	line: string,
	limit = Infinity,
): {content: string; depth: number} {
	let content = line
	let depth = 0
	while (depth < limit) {
		const marker = /^ {0,3}>[ \t]?/u.exec(content)
		if (marker === null) {
			break
		}
		content = content.slice(marker[0].length)
		depth += 1
	}
	return {content, depth}
}

function readCodeBlock(
	lines: readonly string[],
	start: number,
): CodeBlock | undefined {
	const first = lines[start] ?? ''
	const {content, depth} = unquote(first)
	const opening = parseOpeningFence(content)
	if (opening === undefined) {
		return undefined
	}
	const indent = first.slice(0, first.length - content.length) + opening.indent
	const spaces = new RegExp(`^ {0,${opening.indent.length}}`, 'u')
	const source: string[] = []
	const columnOffsets: number[] = []
	let end = start + 1
	for (; end < lines.length; end += 1) {
		const line = lines[end] ?? ''
		const inner = unquote(line, depth)
		if (inner.depth < depth) {
			// A quoted fence cannot consume text outside its blockquote.
			end -= 1
			break
		}
		if (opening.closing.test(inner.content)) {
			break
		}
		if (opening.language === FENCE_LANGUAGE) {
			const code = inner.content.replace(spaces, '')
			source.push(code)
			if (indent !== '') {
				columnOffsets.push(line.length - code.length)
			}
		}
	}
	if (opening.language !== FENCE_LANGUAGE) {
		return {end}
	}
	const block =
		indent === '' ? {start, end, indent} : {start, end, indent, columnOffsets}
	return {end, fence: {block, lineOffset: start + 1, source: source.join('\n')}}
}

/**
 * Finds `mermaid` fenced code blocks, following the CommonMark fence rules.
 * Every fence is tracked, so diagrams quoted inside other code blocks are skipped.
 * @param markdown - The Markdown document.
 * @returns Each diagram with the line number of its opening fence.
 */
function extractFences(markdown: string): Fence[] {
	const lines = splitLines(markdown)
	const fences: Fence[] = []
	let index = 0
	while (index < lines.length) {
		const block = readCodeBlock(lines, index)
		if (block?.fence !== undefined) {
			fences.push(block.fence)
		}
		index = block === undefined ? index + 1 : block.end + 1
	}
	return fences
}

function isMarkdown(file: string): boolean {
	return MARKDOWN_EXTENSIONS.has(path.extname(file).toLowerCase())
}

function markdownDiagrams(file: string, document: string): Diagram[] {
	return extractFences(document).map((fence, position) => ({
		block: fence.block,
		file,
		index: position + 1,
		lineOffset: fence.lineOffset,
		source: fence.source,
	}))
}

async function readDiagrams(file: string): Promise<Diagram[]> {
	const extension = path.extname(file).toLowerCase()
	if (MARKDOWN_EXTENSIONS.has(extension)) {
		return markdownDiagrams(file, await readInputFile(file))
	}
	if (DIAGRAM_EXTENSIONS.has(extension)) {
		return [{file, lineOffset: 0, source: await readInputFile(file)}]
	}
	const supported = [...DIAGRAM_EXTENSIONS, ...MARKDOWN_EXTENSIONS].join(', ')
	throw new UsageError(`${file}: unsupported file type (expected ${supported})`)
}

export type {Diagram}
export {
	extractFences,
	isMarkdown,
	markdownDiagrams,
	readDiagrams,
	readInputFile,
	readsStdin,
	readStdin,
	splitLines,
	STDIN,
}
