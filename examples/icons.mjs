// oxlint-disable-next-line import/no-default-export -- Resolver modules must export their function as default.
export default function icons(name) {
	return name === 'fa:fa-circle'
		? '<circle cx="12" cy="12" r="10" fill="currentColor"/>'
		: null
}
