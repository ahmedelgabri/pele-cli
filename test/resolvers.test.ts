import assert from 'node:assert/strict'
import {test} from 'node:test'

import {peleFromSource as pele, workspace} from './helpers.ts'

test('check reports resolver loading and execution errors as usage errors', () => {
	const cwd = workspace({
		'bad.mjs': 'export default 42',
		'promise.mjs':
			'export default () => Promise.reject(new Error("async failure"))',
		'wrong.mjs': 'export default () => ({svg:"<g/>", width:-1, height:12})',
		'async.mjs': 'export default async function math() {}',
		'broken.mjs':
			'export default function math() { throw new Error("cannot typeset") }',
	})
	for (const [flag, file, reason] of [
		['--math-resolver', '@example/math', 'local'],
		['--math-resolver', 'missing.mjs', 'Cannot find module'],
		['--math-resolver', 'promise.mjs', 'synchronous'],
		['--math-resolver', 'wrong.mjs', 'invalid resolver result'],
		['--icon-resolver', 'bad.mjs', 'default export'],
		['--math-resolver', 'async.mjs', 'synchronous'],
		['--math-resolver', 'broken.mjs', 'cannot typeset'],
	] as const) {
		const {code, stdout, stderr} = pele(['check', flag, file], {
			cwd,
			input: 'flowchart LR\n A["$$x$$"]',
		})
		assert.equal(code, 2, file)
		assert.equal(stdout, '')
		assert.ok(stderr.startsWith(`pele: ${flag} ${file}:`), stderr)
		assert.ok(stderr.includes(reason), stderr)
		assert.doesNotMatch(stderr, /\n\s+at /u)
	}
})
