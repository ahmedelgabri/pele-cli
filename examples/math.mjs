/** @type {import('pele').MathResolver} */
function math(tex, size) {
	if (tex !== '\\pi') {
		return null
	}
	return {
		svg: `<text x="0" y="${size * 0.8}" font-size="${size}" font-style="italic">π</text>`,
		width: size,
		height: size,
	}
}

// oxlint-disable-next-line import/no-default-export -- Resolver modules must export their function as default.
export default math
