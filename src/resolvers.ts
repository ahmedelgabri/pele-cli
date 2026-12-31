import {pathToFileURL} from 'node:url'
import {isAsyncFunction, isPromise} from 'node:util/types'

import type {MathMarkup} from 'pele'

import {describeError, UsageError} from './usage-error.ts'

function isDimension(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function isMath(value: unknown): value is MathMarkup {
	return (
		typeof value === 'object' &&
		value !== null &&
		'width' in value &&
		isDimension(value.width) &&
		'height' in value &&
		isDimension(value.height) &&
		('svg' in value
			? typeof value.svg === 'string'
			: 'html' in value && typeof value.html === 'string')
	)
}

function isIcon(value: unknown): value is string {
	return typeof value === 'string'
}

type Resolver<Result> = (
	...args: readonly [string, number?]
) => Result | null | undefined

function hasResolver(module: unknown): module is {default: Resolver<unknown>} {
	return (
		typeof module === 'object' &&
		module !== null &&
		'default' in module &&
		typeof module.default === 'function' &&
		!isAsyncFunction(module.default)
	)
}

async function loadResolver<Result>(
	flag: 'icon-resolver' | 'math-resolver',
	file: string | undefined,
	accepts: (value: unknown) => value is Result,
): Promise<Resolver<Result> | undefined> {
	if (file === undefined) {
		return undefined
	}
	const label = `--${flag} ${file}`
	if (!/\.[cm]?js$/u.test(file)) {
		throw new UsageError(`${label}: expected a local .js, .mjs or .cjs file`)
	}
	let module: unknown
	try {
		// File URLs prevent import() from resolving package names or URL schemes.
		module = await import(pathToFileURL(file).href)
	} catch (error) {
		throw new UsageError(`${label}: ${describeError(error)}`)
	}
	if (!hasResolver(module)) {
		throw new UsageError(
			`${label}: expected a synchronous function as the default export`,
		)
	}
	const {default: resolve} = module
	return (...args) => {
		let result: unknown
		try {
			result = resolve(...args)
		} catch (error) {
			throw new UsageError(`${label}: ${describeError(error)}`)
		}
		if (isPromise(result)) {
			// A later rejection must not replace the CLI's synchronous usage error.
			result.catch(() => null)
			throw new UsageError(`${label}: resolver must be synchronous`)
		}
		if (result === null || result === undefined || accepts(result)) {
			return result
		}
		throw new UsageError(`${label}: invalid resolver result`)
	}
}

export {isIcon, isMath, loadResolver}
