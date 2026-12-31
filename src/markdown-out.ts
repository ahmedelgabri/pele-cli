import path from 'node:path'

import {splitLines} from './sources.ts'

/** Lines `start` to `end` (inclusive) become `text`. */
interface Replacement {
	readonly start: number
	readonly end: number
	readonly text: string
}

function imageLine(
	markdownFile: string,
	svgFile: string,
	alt: string,
	indent: string,
): string {
	const relative = path
		.relative(path.dirname(markdownFile), svgFile)
		.split(path.sep)
		.join('/')
		.replaceAll(/[?#%<>\\&:\r\n]/gu, encodeURIComponent)
	// CommonMark link destinations with spaces or parentheses need <...>.
	const destination = /[\s()]/u.test(relative) ? `<${relative}>` : relative
	return `${indent}![${alt}](${destination})`
}

function replaceBlocks(
	markdown: string,
	replacements: readonly Replacement[],
): string {
	const eol = markdown.includes('\r\n') ? '\r\n' : '\n'
	const lines = splitLines(markdown)
	const byStart = new Map(
		replacements.map((replacement) => [replacement.start, replacement]),
	)
	const output: string[] = []
	let index = 0
	while (index < lines.length) {
		const replacement = byStart.get(index)
		output.push(replacement?.text ?? lines[index] ?? '')
		index = replacement === undefined ? index + 1 : replacement.end + 1
	}
	// An unclosed block runs to the end and takes the final newline with it.
	if (lines.at(-1) === '' && output.at(-1) !== '') {
		output.push('')
	}
	return output.join(eol)
}

export type {Replacement}
export {imageLine, replaceBlocks}
