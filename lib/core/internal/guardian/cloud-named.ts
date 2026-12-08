/**
 * Which production projects a text names: by id or by number, each
 * standing as a word of its own. Apart from
 * `production-cloud-gate.ts`, which reads what a command's calls
 * do: this reads only what a text says.
 *
 * A text is read as written and as a server reads it: each `%XX` of
 * an address or a form as its character, each escape of a JSON
 * string as what it stands for, and each once more or one after
 * the other, since one may hold itself or the other (a batch's
 * address inside a JSON body, a JSON string inside another). The
 * two are read apart as well as together: a JSON
 * server leaves `%ac` alone, and read as a byte it would eat the
 * head of `%acme-prod`. Until 8 December 2026 only
 * the text as written was read, so a delete at
 * `.../projects/acme%2Dprod/...` named no project and ran unasked.
 * Reading more ways only adds names: a text that names a project in
 * no reading a server makes is asked about for nothing, which costs
 * an ask.
 */

/** A project as a text may name it. */
type Named = { readonly id: string; readonly number?: string };

/** The production projects `text` names, by id, each once. */
export function namedProjects(
	text: string,
	projects: readonly Named[],
): string[] {
	const [json, form] = [unescaped(text), unpercented(text)];
	const read = [
		text,
		json,
		unescaped(json),
		unpercented(json),
		unescaped(form),
		unpercented(form),
	];
	return projects
		.filter((project) => read.some((one) => names(one, project)))
		.map((project) => project.id);
}

/**
 * The production projects `text` names as it is written and no
 * other way, for a caller that makes a server's readings itself and
 * refuses on what it finds, as a room's ask does: there a reading no
 * server makes would turn away work that names no project.
 */
export function namedAsWritten(
	text: string,
	projects: readonly Named[],
): string[] {
	return projects
		.filter((project) => names(text, project))
		.map((project) => project.id);
}

/** Whether `text` as it stands names `project`, by id or by number. */
function names(text: string, { id, number }: Named): boolean {
	return (
		namesWord(text, id) ||
		namesRunOn(text, id) ||
		(number !== undefined && namesWord(text, number, "\\d"))
	);
}

/** `text` with each `%XX` as its character. */
function unpercented(text: string): string {
	return text.replace(/%([0-9a-f]{2})/gi, (_, byte: string) =>
		String.fromCharCode(Number.parseInt(byte, 16)),
	);
}

/**
 * `text` with each escape a JSON string writes as what it stands
 * for: `\uXXXX` as its character, `\n` and its like as a space, so
 * the letter is no part of the name after it, and an escaped quote,
 * slash or backslash as itself, so `\\u002d` is a backslash and no
 * dash until it is read once more.
 */
function unescaped(text: string): string {
	return text.replace(
		/\\(?:u([0-9a-f]{4})|([nrtbf])|(["/\\]))/gi,
		(_, unit?: string, space?: string, mark = "") =>
			unit
				? String.fromCharCode(Number.parseInt(unit, 16))
				: space
					? " "
					: mark,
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
