/**
 * The host an address names, and whether it is one of a list: what
 * every check of where a program reaches asks first, whichever
 * program it is and whatever the list holds.
 */

/** The host `authority` names: past any name before `@`, with no port, in small letters. */
export function hostOf(authority: string): string {
	return authority
		.slice(authority.lastIndexOf("@") + 1)
		.replace(/:\d*$/, "")
		.replace(/\.$/, "")
		.toLowerCase();
}

/** Whether the host `authority` names is among `names`, one written `*.` standing for every name under it. */
export function isAmong(authority: string, names: readonly string[]): boolean {
	const host = hostOf(authority);
	return names.some((name) =>
		name.startsWith("*.") ? host.endsWith(name.slice(1)) : host === name,
	);
}
