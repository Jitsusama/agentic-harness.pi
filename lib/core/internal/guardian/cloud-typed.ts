/**
 * Whether a line the person typed is their yes to a delete in a
 * production cloud project, so the guard doesn't ask them again for
 * what they already said (Joel, 8 December: work he asked for is
 * never held for a second word).
 *
 * A wrong yes is the cost here, a missed one only today's panel, so
 * the reading is narrow on purpose. The command is one plain call
 * and nothing else; the call is a delete whose every option this
 * file knows; and for each thing it deletes, the newest sentence the
 * person typed that names it is a plain order to delete, naming the
 * kind of thing too where the tool has one, and naming it as what
 * is deleted, not as where another thing is ("the disk of instance
 * cp-1" orders no delete of cp-1). A sentence that asks,
 * doubts or turns ("if", "not", "but", a question) is no order, and
 * a line that opens by stopping shuts every line before it.
 */

/** A line the person typed, and when. */
export interface TypedLine {
	readonly text: string;
	readonly at: number;
}

/** The line a delete goes ahead on, or what no line of theirs said. */
export type TypedYes = { readonly line: string } | { readonly lacking: string };

/** How long a typed line stands, as a typed act's does. */
export const TYPED_STANDS_MS = 12 * 60 * 60 * 1000;

/** The programs whose delete a typed line is read for. */
const PROGRAMS = new Set(["gcloud", "kubectl", "helm", "gsutil"]);

/** A word a shell hands on as written: no quote, glob or expansion. */
const PLAIN = /^[\w@%+=:,./-]+$/;

/** Options that say where, whose value the person needn't have typed. */
const WHERE = new Set([
	"--project",
	"--zone",
	"--region",
	"--location",
	"--namespace",
	"-n",
	"--context",
	"--kube-context",
	"--format",
]);

/** Options that name what holds the thing: their value is typed too. */
const PARENT = new Set([
	"--cluster",
	"--instance",
	"--service",
	"--database",
	"--dataset",
	"--network",
	"--router",
]);

/** Options that take no value and widen no delete. */
const BARE = new Set([
	"--quiet",
	"-q",
	"--async",
	"--wait",
	"--now",
	"--ignore-not-found",
	"--recursive",
	"-r",
	"-R",
	"-m",
]);

/** kubectl's short names, each with the kind it stands for. */
const KINDS: Readonly<Record<string, string>> = {
	ns: "namespace",
	po: "pod",
	deploy: "deployment",
	svc: "service",
	sts: "statefulset",
	ds: "daemonset",
	cm: "configmap",
	pvc: "persistentvolumeclaim",
	pv: "persistentvolume",
	ing: "ingress",
	sa: "serviceaccount",
	cj: "cronjob",
	hpa: "horizontalpodautoscaler",
	rs: "replicaset",
	no: "node",
	crd: "customresourcedefinition",
};

/** Words that order a delete. */
const DELETES = new Set([
	"delete",
	"remove",
	"destroy",
	"drop",
	"uninstall",
	"rm",
	"purge",
	"prune",
	"wipe",
	"nuke",
]);

/** Words that may stand before the order in its clause. */
const OPENS = new Set([
	"please",
	"pls",
	"kindly",
	"go",
	"ahead",
	"and",
	"then",
	"now",
	"so",
	"ok",
	"okay",
	"yes",
	"sure",
	"right",
	"just",
	"also",
	"can",
	"could",
	"would",
	"will",
	"you",
	"i",
	"we",
	"want",
	"need",
	"to",
	"lets",
	"let's",
]);

/** Words that make a sentence no plain order. */
const TURNS = new Set([
	"not",
	"never",
	"no",
	"without",
	"unless",
	"until",
	"if",
	"whether",
	"should",
	"might",
	"maybe",
	"instead",
	"rather",
	"except",
	"but",
	"wait",
	"stop",
	"keep",
	"hold",
	"cancel",
	"abort",
	"dont",
	"cannot",
]);

/** Words a line opens with to stop what was said before it. */
const SHUTS = new Set([
	"stop",
	"wait",
	"hold",
	"no",
	"not",
	"never",
	"cancel",
	"abort",
	"dont",
	"don't",
]);

/** Words no thing is taken to be named by. */
const NO_NAME = new Set([
	"the",
	"a",
	"an",
	"old",
	"new",
	"all",
	"it",
	"this",
	"that",
	"these",
	"those",
	"my",
	"our",
	"of",
	"in",
	"from",
	"for",
	"on",
]);

/** Words a name follows where it says whose or where, not what. */
const UNDER = new Set([
	"of",
	"in",
	"on",
	"from",
	"for",
	"at",
	"to",
	"under",
	"inside",
	"within",
	"with",
	"behind",
	"by",
	"into",
	"off",
	"like",
	"than",
]);

/** Words that may stand between such a word and the name. */
const LEADS = new Set([
	"the",
	"a",
	"an",
	"old",
	"new",
	"this",
	"that",
	"these",
	"those",
	"my",
	"our",
	"and",
	"both",
]);

/** A question that still asks for the act. */
const ASKS_ANYWAY = /\b(?:can|could|will|would)\s+you\b|\bplease\b/i;

/** What a delete names, and the kinds of thing it says they are. */
interface Delete {
	readonly names: readonly string[];
	/** What holds them, named by an option: typed too, as where. */
	readonly parents: readonly string[];
	/** Each kind as the words that say it; one of each is typed. */
	readonly kinds: readonly (readonly string[])[];
}

/** The words of `call` past its options, or which option isn't read. */
function positionals(
	words: readonly string[],
): { plain: string[]; parents: string[] } | string {
	const plain: string[] = [];
	const parents: string[] = [];
	for (let at = 0; at < words.length; at += 1) {
		const word = words[at] ?? "";
		if (!word.startsWith("-")) {
			plain.push(word);
			continue;
		}
		const cut = word.indexOf("=");
		const flag = cut < 0 ? word : word.slice(0, cut);
		const joined = cut < 0 ? undefined : word.slice(cut + 1);
		if (BARE.has(flag)) {
			if (joined === undefined || /^(?:true|false)$/.test(joined)) continue;
			return `the option ${flag} is given a value this guard doesn't read`;
		}
		if (!WHERE.has(flag) && !PARENT.has(flag))
			return `the option ${flag} isn't one a typed line is read for`;
		const value = joined ?? words[at + 1];
		if (joined === undefined) at += 1;
		if (value === undefined || value === "" || value.startsWith("-"))
			return `the option ${flag} has no value`;
		if (PARENT.has(flag)) parents.push(value);
	}
	return { plain, parents };
}

/** The words that say `kind`: itself, singular, and kubectl's long name. */
function kindWords(kind: string): string[] {
	const base = kind.toLowerCase().split(".")[0] ?? "";
	const forms = new Set([
		base,
		base.replace(/s$/, ""),
		base.replace(/es$/, ""),
	]);
	if (base.endsWith("ies")) forms.add(`${base.slice(0, -3)}y`);
	for (const form of [...forms]) {
		const long = KINDS[form];
		if (long) forms.add(long);
		for (const [brief, full] of Object.entries(KINDS))
			if (full === form) forms.add(brief);
	}
	return [...forms].filter((form) => form.length >= 2);
}

const NOT_A_DELETE = "it isn't a delete a typed line is read for";

/** What `program`'s call deletes, or why no typed line is read for it. */
function deleteOf(program: string, words: readonly string[]): Delete | string {
	const read = positionals(words);
	if (typeof read === "string") return read;
	const { plain, parents } = read;
	const named = (names: string[], kinds: string[][]): Delete | string =>
		names.length === 0
			? "it names nothing to delete"
			: kinds.some((forms) => forms.length === 0)
				? NOT_A_DELETE
				: { names, parents, kinds };
	if (program === "gcloud") {
		const verb = plain.findIndex((word) => word === "delete" || word === "rm");
		if (verb < 1) return NOT_A_DELETE;
		const groups = plain.slice(0, verb);
		if (!groups.every((group) => /^[a-z][a-z0-9-]*$/.test(group)))
			return NOT_A_DELETE;
		const names = plain.slice(verb + 1);
		if (plain[verb] === "rm")
			return groups[0] === "storage" ? named(names, []) : NOT_A_DELETE;
		return named(names, [kindWords(groups.at(-1) ?? "")]);
	}
	if (program === "kubectl") {
		if (plain[0] !== "delete") return NOT_A_DELETE;
		const rest = plain.slice(1);
		if (rest.some((word) => word.includes(","))) return NOT_A_DELETE;
		if (rest.length > 0 && rest.every((word) => /^[^/]+\/[^/]+$/.test(word))) {
			const pairs = rest.map((word) => word.split("/"));
			return named(
				pairs.map((pair) => pair[1] ?? ""),
				pairs.map((pair) => kindWords(pair[0] ?? "")),
			);
		}
		if (rest.some((word) => word.includes("/"))) return NOT_A_DELETE;
		return named(rest.slice(1), [kindWords(rest[0] ?? "")]);
	}
	if (program === "helm") {
		if (!/^(?:uninstall|delete|del|un)$/.test(plain[0] ?? ""))
			return NOT_A_DELETE;
		return named(plain.slice(1), [["helm", "release", "chart"]]);
	}
	// gsutil, the one program left.
	if (!/^(?:rm|rb)$/.test(plain[0] ?? "")) return NOT_A_DELETE;
	return named(plain.slice(1), []);
}

/** A typed word without the marks around it, as a name is written. */
function bare(word: string): string {
	return word.replace(/^["'`([{<*]+/, "").replace(/["'`)\]}>*,.;:!?]+$/, "");
}

/** The sentences of `text` that are the person's own, in order. */
function sentences(text: string): string[] {
	return text
		.replace(/(`{3,}|~{3,})[\s\S]*?(?:\1|$)/g, "\n")
		.split("\n")
		.filter((line) => !line.trimStart().startsWith(">"))
		.flatMap((line) => line.split(/(?<=[.!?;])\s+/))
		.map((sentence) => sentence.trim())
		.filter((sentence) => sentence !== "");
}

/** The names a sentence's words may say: each word, and a `kind/name`'s halves. */
function said(sentence: string): Set<string> {
	const words = sentence.split(/\s+/).map(bare);
	const halves = words
		.filter((word) => !word.includes("://"))
		.flatMap((word) => word.split("/"));
	return new Set([...words, ...halves]);
}

/** Whether `sentence` plainly orders a delete: no doubt, no turn. */
function orders(sentence: string): boolean {
	const raw = sentence.split(/\s+/);
	const words = raw.map((word) => bare(word).toLowerCase());
	if (words.some((word) => TURNS.has(word) || /n['\u2019]t$/.test(word)))
		return false;
	if (sentence.includes("?") && !ASKS_ANYWAY.test(sentence)) return false;
	return words.some((word, at) => {
		if (!DELETES.has(word)) return false;
		for (let before = at - 1; before >= 0; before -= 1) {
			if (/[,:]$/.test(raw[before] ?? "")) return true;
			if (!OPENS.has(words[before] ?? "")) return false;
		}
		return true;
	});
}

/** Whether `sentence` says one of `forms`, a kind's words, singular or plural. */
function saysKind(sentence: string, forms: readonly string[]): boolean {
	const lower = sentence.toLowerCase();
	return forms.some((form) => {
		const words = form
			.replace(/[^a-z0-9-]/g, (mark) => `\\${mark}`)
			.replace(/-/g, "[- ]?");
		return new RegExp(`(?<![\\w-])${words}(?:e?s)?(?![\\w-])`).test(lower);
	});
}

/**
 * Whether `sentence` names `name` as what is deleted: no word of
 * whose or where stands before it, past the kind, the other names
 * and a word such as "the".
 */
function isDeleted(sentence: string, name: string, deletes: Delete): boolean {
	const words = sentence.split(/\s+/).map(bare);
	const passed = (word: string): boolean =>
		LEADS.has(word.toLowerCase()) ||
		deletes.names.includes(word) ||
		deletes.kinds.some((forms) => saysKind(word, forms));
	return words.every((word, at) => {
		if (word !== name && !word.split("/").includes(name)) return true;
		let before = at - 1;
		while (before >= 0 && passed(words[before] ?? "")) before -= 1;
		return !UNDER.has((words[before] ?? "").toLowerCase());
	});
}

/**
 * The line of `lines` that is the person's yes to `command`, whose one
 * grave call is `grave`, at `now`; or what is lacking for one, said
 * so the agent can tell the person's steward what wasn't typed.
 */
export function typedYes(
	command: string,
	grave: readonly string[],
	lines: readonly TypedLine[],
	now: number,
): TypedYes {
	const notPlain = { lacking: "it isn't one plain call and nothing else" };
	const words = command.trim().split(/ +/);
	// Plain words alone, the first a program's own name, are what the
	// shell runs as written: the words judged below are the words run.
	if (
		grave.length !== 1 ||
		!PROGRAMS.has(words[0] ?? "") ||
		!words.every((word) => PLAIN.test(word)) ||
		grave[0] !== words.join(" ")
	)
		return notPlain;
	const deletes = deleteOf(words[0] ?? "", words.slice(1));
	if (typeof deletes === "string") return { lacking: deletes };
	const all = [...deletes.names, ...deletes.parents];
	const unnamed = all.find(
		(name) => NO_NAME.has(name.toLowerCase()) || OPENS.has(name.toLowerCase()),
	);
	if (unnamed !== undefined)
		return { lacking: `"${unnamed}" is no name a typed line is read for` };
	const needed = new Set(all);
	const ordered: string[] = [];
	let line: string | undefined;
	const standing = lines
		.filter((typed) => typed.at > now - TYPED_STANDS_MS && typed.at <= now)
		.sort((one, other) => other.at - one.at);
	scan: for (const typed of standing) {
		const own = sentences(typed.text);
		const opening = bare(own[0]?.split(/\s+/)[0] ?? "").toLowerCase();
		for (const sentence of [...own].reverse()) {
			const names = said(sentence);
			const here = [...needed].filter((name) => names.has(name));
			if (here.length > 0) {
				const plainly = here.every(
					(name) =>
						!deletes.names.includes(name) || isDeleted(sentence, name, deletes),
				);
				if (!orders(sentence) || !plainly)
					return {
						lacking: `the newest line that names ${here[0]} doesn't plainly say to delete it`,
					};
				for (const name of here) needed.delete(name);
				ordered.push(sentence);
				line ??= typed.text;
				if (needed.size === 0) break scan;
			}
		}
		if (SHUTS.has(opening)) break;
	}
	const missing = [...needed][0];
	if (missing !== undefined || line === undefined)
		return {
			lacking: `no line the person typed here says to delete ${missing} by name`,
		};
	const kind = deletes.kinds.find(
		(forms) => !ordered.some((sentence) => saysKind(sentence, forms)),
	);
	if (kind !== undefined)
		return {
			lacking: `the line that names ${deletes.names[0]} doesn't say what kind of thing it is (${kind[0]})`,
		};
	return { line };
}
