/**
 * Which production projects a text names: by id or by number, each
 * standing as a word of its own. Apart from
 * `production-cloud-gate.ts`, which reads what a command's calls
 * do: this reads only what a text says.
 */

/** The production projects `text` names, by id, each once. */
export function namedProjects(
	text: string,
	projects: readonly { readonly id: string; readonly number?: string }[],
): string[] {
	const named: string[] = [];
	for (const project of projects) {
		const byNumber =
			project.number !== undefined && namesWord(text, project.number, "\\d");
		const byName = namesWord(text, project.id) || namesRunOn(text, project.id);
		if (byName || byNumber) named.push(project.id);
	}
	return named;
}

/**
 * Whether `word` stands on its own in `text`: no letter, digit or dash
 * beside it, so `acme-prod` is not found in `acme-prod-staging`. A dot,
 * slash, quote, `=` or underscore may touch it, as in a resource path
 * or a GKE context. A number is told `beside` is a digit alone: its
 * commonest place is `<number>-compute@developer...`.
 */
function namesWord(text: string, word: string, beside = "[A-Za-z0-9-]") {
	if (word === "") return false;
	const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(?<!${beside})${escaped}(?!${beside})`).test(text);
}

/**
 * Whether `text` names `id` run on with gsutil's `-p`, the flag and
 * its value in one word. A bucket `gs://<id>-backups` isn't taken for
 * the project's: a second project's id begins the same way.
 */
function namesRunOn(text: string, id: string): boolean {
	if (id === "") return false;
	const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(^|[\\s'"])-p${escaped}(?![A-Za-z0-9-])`).test(text);
}
