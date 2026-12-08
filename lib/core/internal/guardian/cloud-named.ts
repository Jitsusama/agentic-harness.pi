/**
 * Which production projects a text names: by id or by number, each
 * standing as a word of its own. Apart from
 * `production-cloud-gate.ts`, which reads what a command's calls
 * do: this reads only what a text says.
 *
 * A text is read as written and as a server reads it: each `%XX` of
 * an address or a form, and each `\uXXXX` of a JSON string, as its
 * character, once and once more, since one may hold the other (a
 * batch's address inside a JSON body). Until 8 December 2026 only
 * the text as written was read, so a delete at
 * `.../projects/acme%2Dprod/...` named no project and ran unasked.
 * Reading more ways only adds names: a text that names a project in
 * no reading a server makes is asked about for nothing, which costs
 * an ask.
 */

/** The production projects `text` names, by id, each once. */
export function namedProjects(
	text: string,
	projects: readonly { readonly id: string; readonly number?: string }[],
): string[] {
	const once = decoded(text);
	const read = [text, once, decoded(once)];
	const named: string[] = [];
	for (const project of projects) {
		const number = project.number;
		const names = (one: string) =>
			namesWord(one, project.id) ||
			namesRunOn(one, project.id) ||
			(number !== undefined && namesWord(one, number, "\\d"));
		if (read.some(names)) named.push(project.id);
	}
	return named;
}

/** A `%XX`, or a `\uXXXX` as JSON writes one. */
const CODED = /%([0-9a-f]{2})|\\u([0-9a-f]{4})/gi;

/** `text` with each `%XX` and each `\uXXXX` as its character. */
function decoded(text: string): string {
	return text.replace(CODED, (_, byte: string | undefined, unit = "") =>
		String.fromCharCode(Number.parseInt(byte ?? unit, 16)),
	);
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
