import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'

import {renderStdin} from './install.ts'

const LABELS = 'flowchart LR\n A["$$\\pi$$"] --> B["fa:fa-circle"]\n'

function example(file: string): string {
	return readFileSync(new URL(`../examples/${file}`, import.meta.url), 'utf8')
}

test('renders math and icons with local JavaScript modules', () => {
	const svg = renderStdin(
		LABELS,
		['--math-resolver', './my math#1.mjs', '--icon-resolver', './icons.mjs'],
		{
			'my math#1.mjs': example('math.mjs'),
			'icons.mjs': example('icons.mjs'),
		},
	)
	assert.match(svg, />π<\/text>/u)
	assert.match(svg, /<circle cx="12" cy="12" r="10"/u)
	assert.ok(!svg.includes('$$\\pi$$'))
})

test('config cannot load resolvers and math stays as source by default', () => {
	const svg = renderStdin(LABELS, ['--config', 'theme.json'], {
		'theme.json': '{"math":"./missing.mjs","icon-resolver":"./missing.mjs"}',
	})
	assert.ok(svg.includes('$$\\pi$$'))
	assert.doesNotMatch(svg, /<circle /u)
})
