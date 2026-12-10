/**
 * Carrying a tree's work home from a machine that is leaving.
 *
 * A machine lent for a while, such as a cloud sandbox, is destroyed with
 * everything on it, and it may not be allowed to push where the work
 * belongs. Mycelium's share carries a quest's folders to its other
 * machines, but a clone crosses only as its origin and branch, so commits
 * that were never pushed would stay behind. So the commits a tree holds
 * that no remote has go into a git bundle, one file, in a folder the share
 * carries. At home the tree fetches the branch from the bundle.
 *
 * A carry leaves two kinds of note beside what it carries, in the folder
 * it is given:
 *
 * - `<name>.json` beside `<name>.bundle`, for a tree: a {@link CarriedTree},
 *   which taking the bundle up at home reads.
 * - `sessions/<id>.json` beside the session's file, for a session: a
 *   {@link CarriedSession}, which Restore reads.
 *
 * Files not committed are left behind and named, never a reason to carry
 * nothing: on a machine with minutes left, one stray log refusing the
 * whole carry would lose every commit with it.
 *
 * A machine whose trees are made from a store of its own, with origin
 * asked nothing, sends them to machines that do the same, and such a
 * store holds only the branches it was made with. So a bundle made
 * there for one, told the store, also brings what a remote holds and
 * the store lacks ({@link leftOutOf}): a branch pushed since lost its
 * session where it arrived, on 10 December, for a commit only origin
 * held.
 *
 * A tree there may also view no remote's branch, borrowing the store
 * with nothing fetched into it, so that leaving out what the remotes
 * hold leaves out nothing: its bundle, told the store, leaves out what
 * the branch the store is on holds instead ({@link storeTrunk}).
 */

import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import type { Exec } from "../exec/index.ts";
import { ask } from "./tree-git.ts";

/** A commit a bundle needs before it can be fetched from. */
export interface Needed {
	/** The commit. */
	commit: string;
	/**
	 * A branch of origin's that held it, such as `origin/main`: one the
	 * leaving tree viewed or, told a store there, one that store held,
	 * which the tree may not have viewed at all.
	 */
	on?: string;
}

/** What a tree's carry left, read by whoever takes it up at home. */
export interface CarriedTree {
	/** The branch the commits belong on. */
	branch: string;
	/** The commit the branch stood at. */
	head: string;
	/** How many of its commits the bundle holds. */
	commits: number;
	/**
	 * What the bundle leaves out because a remote held it, which home must
	 * hold first: fetching the remote branch each was on brings it.
	 */
	needs: Needed[];
	/** Where the tree's origin is, so home knows which tree takes it. */
	origin?: string;
	/** The bundle's file name, beside this note. */
	bundle: string;
	/** The files not committed, which stayed on the leaving machine. */
	left: string[];
}

/** What carrying a tree did, or why it did nothing. */
export type CarryOutcome =
	| { kind: "carried"; carried: CarriedTree; note: string }
	| { kind: "nothing"; branch: string; left: string[] }
	| { kind: "refused"; reason: string };

/** What bundling a tree did, before any note is written of it. */
export type BundleOutcome =
	| { kind: "bundled"; carried: CarriedTree }
	| {
			kind: "nothing";
			branch: string;
			head: string;
			left: string[];
			/** The head, which a remote holds, as something to fetch. */
			needs: Needed[];
	  }
	| { kind: "refused"; reason: string };

/**
 * The paths `git status --porcelain -z` names, as written on disk: each
 * entry is two status letters, a space and the path, and a rename or a
 * copy is followed by the path it came from, which is passed over.
 */
function leftOut(status: string): string[] {
	const entries = status.split("\0");
	const paths: string[] = [];
	for (let at = 0; at < entries.length; at++) {
		const entry = entries[at] ?? "";
		if (entry === "") continue;
		paths.push(entry.slice(3));
		if (/^[RC]/.test(entry)) at++;
	}
	return paths;
}

/** What every remote holds, as the words a bundle leaves it out by. */
const REMOTES: readonly string[] = ["--remotes"];

/** What git said, one a line, each once. */
const linesOf = (said: string | undefined): string[] => [
	...new Set((said ?? "").split("\n").filter((line) => line !== "")),
];

/** The commits a walk stopped at, among what `rev-list --boundary` said. */
const edgeOf = (lines: readonly string[]): string[] =>
	lines.filter((line) => line.startsWith("-")).map((line) => line.slice(1));

/** A store whose branches can say which of them holds a commit. */
interface Asked {
	/** The store's folder. */
	readonly store: string;
	/**
	 * Its own branch of each name the tree views, its view of any
	 * remote's, and so for the branch it is on.
	 */
	readonly refs: readonly string[];
	/** The branch the store itself is on, where it is on one. */
	readonly trunk?: string;
}

/**
 * What a bundle leaves out, as the words after `--not`, with the store
 * that names what that leaves it needing, where one was asked.
 */
interface LeftOut {
	readonly out: readonly string[];
	readonly asked?: Asked;
	/** Only the store said what to leave out: each need is on a branch it names. */
	readonly named?: true;
}

/**
 * A reading git didn't finish: what it was of, and what git said.
 * It is no reading of nothing: taken for one, a tree that views no
 * remote's branch goes as the whole of what its store holds.
 */
interface Unread {
	readonly unread: string;
	readonly why: string;
}

/** As for any machine that fetches: no store asked, or none of use. */
const AS_FETCHED: LeftOut = { out: REMOTES };

/** The branch a store's ref `ref` is of: its own, or its view of a remote's. */
const branchOf = (ref: string): string | undefined =>
	/^refs\/(?:heads|remotes\/[^/]+)\/(.+)$/.exec(ref)?.[1];

/** The one remote a tree arriving is given, so the one a need is fetched from. */
const ORIGIN = "origin";

/** The remote a tree's ref `ref` is a view of, or none where it is no view. */
const remoteOf = (ref = ""): string | undefined =>
	/^refs\/remotes\/([^/]+)\//.exec(ref)?.[1];

/** What a git that didn't answer said, or how it ended where it said nothing. */
const whyNot = (
	said: { readonly code: number; readonly stderr: string },
	unsaid = "",
): string =>
	said.stderr.trim() || (said.code === 0 ? unsaid : `git exited ${said.code}`);

/** A reading of `unread` that the git which said `said` didn't finish. */
const unreadOf = (
	unread: string,
	said: { readonly code: number; readonly stderr: string },
): Unread => ({ unread, why: whyNot(said) });

/**
 * What leaving `left` out leaves a bundle needing, with where each
 * was; or, as `why`, what git said where it couldn't say what the
 * bundle stands on. That is no bundle standing on nothing: read as
 * one, the machine it arrives on is told of nothing to fetch first,
 * and refuses the tree for what it lacks after it has left.
 */
async function needed(
	exec: Exec,
	treePath: string,
	left: LeftOut,
): Promise<Needed[] | { readonly why: string }> {
	const boundary = await exec("git", [
		"-C",
		treePath,
		"rev-list",
		"--boundary",
		"HEAD",
		"--not",
		...left.out,
	]);
	if (boundary.code !== 0) return { why: whyNot(boundary) };
	return Promise.all(
		edgeOf(linesOf(boundary.stdout)).map((commit) =>
			neededFrom(exec, treePath, commit, left.asked),
		),
	);
}

/**
 * Those of `commits` the repository git reaches by `at` holds; or why
 * git couldn't say.
 */
async function heldIn(
	exec: Exec,
	at: readonly string[],
	commits: readonly string[],
): Promise<Set<string> | { readonly why: string }> {
	if (commits.length === 0) return new Set();
	const said = await exec("git", [
		...at,
		"rev-list",
		"--no-walk",
		"--ignore-missing",
		...commits,
	]);
	return said.code === 0
		? new Set(linesOf(said.stdout))
		: { why: whyNot(said) };
}

/**
 * What a bundle of the tree at `treePath`, standing at `head`, leaves
 * out, as the words after `--not`: what any remote holds, since home
 * fetches that. Told a `store`, it asks the store whether it holds
 * each commit that would leave the bundle needing, as the machine the
 * tree arrives on asks its own. Where it lacks one, the bundle leaves
 * out only commits the store holds and the tree can read: where each
 * of the tree's remote branches stands, and where the store's own
 * branch of that name and its view of any remote's stand, with the
 * branch the store itself is on, since a tree an arrival made may view
 * no branch but the one it pushed. That costs a larger bundle, and the
 * tree arrives not knowing a remote holds what came in it.
 *
 * Either way the store is answered too, for {@link neededFrom}: it,
 * not the tree, says which branch holds what the bundle needs. That
 * costs each tree of such a carry a reading of its remote branches
 * and of the branch the store is on.
 *
 * It is as with no store wherever that can't be done: the store can't
 * be read, or it holds none of those commits, as for a tree of another
 * repository. And it takes this machine's store for the other's: one
 * behind this one still lacks what the bundle needs. Whoever calls
 * names the store only for a carry to a machine that makes its trees
 * so: any other fetches what a bundle left out, and would be sent the
 * pushed commits for nothing.
 *
 * A tree that views no remote's branch, told a store, comes before
 * all of that ({@link storeTrunk}). Told none it goes as any tree
 * does, whatever it borrows: the folder it borrows from is named in
 * a file of its own, which what works in the tree may write, so that
 * folder is never asked.
 */
async function leftOutOf(
	exec: Exec,
	treePath: string,
	head: string,
	store: string | undefined,
): Promise<LeftOut | Unread> {
	if (store === undefined) return AS_FETCHED;
	const anyView = await exec("git", [
		"-C",
		treePath,
		"for-each-ref",
		"--count=1",
		"--format=%(refname)",
		"refs/remotes",
	]);
	if (anyView.code !== 0) {
		return unreadOf("whether its tree views a remote's branch", anyView);
	}
	if (anyView.stdout.trim() === "") {
		const asked = await storeTrunk(exec, store, treePath);
		if ("unread" in asked) return asked;
		const both = await heldByBoth(exec, asked, [], treePath);
		if (!Array.isArray(both)) return both;
		return both.length === 0 ? AS_FETCHED : { out: both, asked, named: true };
	}
	const walked = await exec("git", [
		"-C",
		treePath,
		"rev-list",
		"--boundary",
		"HEAD",
		"--not",
		...REMOTES,
	]);
	if (walked.code !== 0) return AS_FETCHED;
	const lines = linesOf(walked.stdout);
	// With no commit of its own, the head itself is what a remote holds.
	const needs = lines.length === 0 ? [head] : edgeOf(lines);
	const inStore = [`--git-dir=${store}`];
	const held = await heldIn(exec, inStore, needs);
	if ("why" in held) return AS_FETCHED;
	const views = linesOf(
		await ask(exec, treePath, [
			"for-each-ref",
			"--format=%(objectname) %(refname)",
			"refs/remotes",
		]),
	).map((line) => line.split(" "));
	// A remote's HEAD names no branch, and stands where one of them does.
	const viewed = views.flatMap(([, ref = ""]) => {
		const branch = branchOf(ref);
		return branch === undefined || branch === "HEAD" ? [] : [branch];
	});
	const asked = await askedOf(exec, store, viewed);
	// The store holds all a bundle would need: it goes as for any
	// machine, and only the names are the store's.
	if (needs.every((need) => held.has(need))) return { out: REMOTES, asked };
	const both = await heldByBoth(
		exec,
		asked,
		views.map(([tip = ""]) => tip),
		treePath,
	);
	// A tree that views a remote goes by its views where git couldn't say.
	return !Array.isArray(both) || both.length === 0
		? AS_FETCHED
		: { out: both, asked };
}

/**
 * The commits a bundle may leave out for a store: where each branch
 * `asked` of it stands, and each of `viewed`, the commits the tree's
 * own views stand at, that the store holds and the tree at `treePath`
 * can read; or the reading git didn't finish.
 */
async function heldByBoth(
	exec: Exec,
	{ store, refs }: Asked,
	viewed: readonly string[],
	treePath: string,
): Promise<string[] | Unread> {
	const inStore = [`--git-dir=${store}`];
	const stands =
		refs.length === 0
			? { code: 0, stdout: "", stderr: "" }
			: await exec("git", [
					...inStore,
					"for-each-ref",
					"--format=%(objectname) %(refname)",
					...refs,
				]);
	const unread = `where the branch of the store at ${store} stands`;
	if (stands.code !== 0) return unreadOf(unread, stands);
	const stood = linesOf(stands.stdout).map((line) => line.split(" ")[0] ?? "");
	const tips = [...new Set([...viewed, ...stood])];
	const there = await heldIn(exec, inStore, tips);
	const both =
		"why" in there ? there : await heldIn(exec, ["-C", treePath], [...there]);
	if (!("why" in both)) return [...both];
	const which = `which commits the store at ${store} and its tree both hold`;
	return { unread: which, why: both.why };
}

/**
 * The store at `store` as one to ask which of its branches holds a
 * commit: its own branch of each name in `viewed`, its view of any
 * remote's, and so for the branch it is on.
 */
async function askedOf(
	exec: Exec,
	store: string,
	viewed: readonly string[],
): Promise<Asked> {
	// A store on no branch says none, so none is added. Its whole name
	// is asked: git shortens one only as far as it stays one thing's, and
	// a tag of the branch's name would leave `heads/` before it.
	const on = await exec("git", [
		`--git-dir=${store}`,
		"symbolic-ref",
		"-q",
		"HEAD",
	]);
	const trunk = /^refs\/heads\/(.+)$/.exec(on.stdout.trim())?.[1];
	const branches = trunk === undefined ? viewed : [...viewed, trunk];
	const refs = [
		...new Set(
			branches.flatMap((branch) => [
				`refs/heads/${branch}`,
				`refs/remotes/*/${branch}`,
			]),
		),
	];
	return { store, refs, ...(trunk === undefined ? {} : { trunk }) };
}

/**
 * The store at `store` as one to ask what a tree that views no
 * remote's branch may leave out: the branch the store is on, and its
 * view of that branch on each remote it names at the very address the
 * tree at `treePath` names as its origin.
 *
 * Such a tree is made borrowing the store's objects, with nothing
 * fetched into it, so `--remotes` names nothing in it and a bundle
 * leaving that out is the whole of its history: every commit the
 * store holds, for a tree with one commit of its own or none. So its
 * bundle leaves out what the store's branch holds, and the store is
 * asked which of these holds what that leaves it needing. What only
 * another branch of the store's holds, or its view of a remote at
 * another address, is bundled with the tree's own: left out, it would
 * be needed under no branch of origin's, and a machine lacking it
 * could not fetch it and would refuse the tree where it arrives,
 * after it has left.
 *
 * That takes the store's own branch for origin's, as it is taken for
 * any tree. An address written another way than the tree writes it is
 * passed over, as is a remote whose name holds a slash, whose view
 * reads as another branch's: each costs a larger bundle and never a
 * need the arriving side won't count. A store that says it is on no
 * branch, or on none the tree can read, leaves the tree bundled whole
 * as before; one git didn't finish reading is answered as unread.
 */
async function storeTrunk(
	exec: Exec,
	store: string,
	treePath: string,
): Promise<Asked | Unread> {
	const on = await exec("git", [
		`--git-dir=${store}`,
		"symbolic-ref",
		"-q",
		"HEAD",
	]);
	// On no branch, git ends 1 and says nothing; any other end is no answer.
	const said = `${on.stdout}${on.stderr}`.trim();
	if (on.code !== 0 && (on.code !== 1 || said !== "")) {
		return unreadOf(`which branch the store at ${store} is on`, on);
	}
	const trunk = /^refs\/heads\/(.+)$/.exec(on.stdout.trim())?.[1];
	if (trunk === undefined) return { store, refs: [] };
	const origin = await ask(exec, treePath, [
		"config",
		"--get",
		`remote.${ORIGIN}.url`,
	]);
	// The file alone is read, as the arriving side reads it, so nothing
	// it includes is; and the store is named, so git looks for no
	// repository where this process sits.
	const listed = await exec("git", [
		`--git-dir=${store}`,
		"config",
		"--file",
		join(store, "config"),
		"--list",
		"-z",
	]);
	const remotes =
		origin === undefined || listed.code !== 0
			? []
			: listed.stdout.split("\0").flatMap((said) => {
					const cut = said.indexOf("\n");
					const name = /^remote\.(.+)\.url$/.exec(said.slice(0, cut))?.[1];
					const at = said.slice(cut + 1);
					return name !== undefined && !name.includes("/") && at === origin
						? [name]
						: [];
				});
	const refs = [
		`refs/heads/${trunk}`,
		...remotes.map((remote) => `refs/remotes/${remote}/${trunk}`),
	];
	return { store, refs, trunk };
}

/**
 * The branch of the store `asked` that a need of `commit` is named by;
 * nothing where none of the branches asked holds it, or the store
 * can't say. Every branch cut past a commit holds it and git lists
 * them by name, so the branch the store is on comes first: a tree is
 * cut from it, and it is the view a tree arrives needing. Then one
 * standing at the commit, then the first by name. Where another
 * stands at the commit and the store's own has moved past it, the
 * store's own is named only if it once stood there ({@link stoodAt}):
 * it holds every commit merged into it, and a tree cut from the
 * branch merged would arrive viewing the store's own at a commit it
 * was never at. git answers a name asked for with every name under
 * it too, so one not asked for is passed over. The tree is not read.
 */
async function namedByStore(
	exec: Exec,
	{ store, refs, trunk }: Asked,
	commit: string,
): Promise<string | undefined> {
	if (refs.length === 0) return undefined;
	const said = await exec("git", [
		`--git-dir=${store}`,
		"for-each-ref",
		`--contains=${commit}`,
		"--format=%(objectname) %(refname)",
		...refs,
	]);
	if (said.code !== 0) return undefined;
	const names = new Set(refs);
	const holding = linesOf(said.stdout).flatMap((line) => {
		const [tip = "", ref = ""] = line.split(" ");
		const branch = branchOf(ref);
		return branch === undefined || !names.has(`refs/heads/${branch}`)
			? []
			: [{ tip, branch }];
	});
	const own = holding.find(({ branch }) => branch === trunk);
	const standing = holding.find(({ tip }) => tip === commit);
	if (own === undefined || standing === undefined || own.tip === commit) {
		return (own ?? standing ?? holding[0])?.branch;
	}
	const stood = await stoodAt(exec, store, own.tip, commit);
	return (stood ? own : standing).branch;
}

/**
 * Whether the branch of `store` at `tip` once stood at `commit`, which
 * it holds: whether the commit is on the branch's own line, its first
 * parents, and not only merged into it. The line is counted down to
 * the commit's parents and down to the commit: it is one longer to
 * the parents only where the commit is on it. So two counts answer,
 * however far the branch has moved. Where git can't count, or answers
 * no number, it stood: the branch is named as before.
 */
async function stoodAt(
	exec: Exec,
	store: string,
	tip: string,
	commit: string,
): Promise<boolean> {
	const lineDownTo = (stop: string) =>
		exec("git", [
			`--git-dir=${store}`,
			"rev-list",
			"--first-parent",
			"--count",
			tip,
			"--not",
			stop,
		]);
	const [toCommit, toParents] = await Promise.all([
		lineDownTo(commit),
		lineDownTo(`${commit}^@`),
	]);
	const [down, past] = [toCommit, toParents].map(({ code, stdout }) =>
		code === 0 && /^\d+$/.test(stdout.trim()) ? Number(stdout) : undefined,
	);
	return down === undefined || past === undefined || past > down;
}

/**
 * The commit `commit` as something to fetch: with a branch of origin's
 * that holds it, when one is known to. Told a store, a branch of the
 * store's comes first, as origin's ({@link namedByStore}): the pushed
 * branch holds the commit it was cut from as surely as the branch it
 * was cut from does, and a room arriving looks for the commit under
 * the branch named, in its own store. Else a branch of origin's in the
 * tree at `treePath`: one standing at the commit, or the first by
 * name, asked for by name since a person's git may list them another
 * way. Another remote's is named, by the same rule within the first
 * such remote, only where origin holds none of it: a tree arriving is
 * given `origin` alone, and could not fetch it.
 */
async function neededFrom(
	exec: Exec,
	treePath: string,
	commit: string,
	asked?: Asked,
): Promise<Needed> {
	const named =
		asked === undefined ? undefined : await namedByStore(exec, asked, commit);
	if (named !== undefined) return { commit, on: `${ORIGIN}/${named}` };
	// A remote's HEAD names no branch to fetch, so it is passed over.
	const holding = linesOf(
		await ask(exec, treePath, [
			"branch",
			"--remotes",
			"--sort=refname",
			"--contains",
			commit,
			"--format=%(objectname) %(refname)",
		]),
	)
		.map((line) => line.split(" "))
		.filter(([, ref = ""]) => !ref.endsWith("/HEAD"));
	const [first] = [
		...holding.filter(([, ref]) => remoteOf(ref) === ORIGIN),
		...holding,
	];
	const remote = remoteOf(first?.[1]);
	const standing = holding.find(
		([tip, ref]) => tip === commit && remoteOf(ref) === remote,
	);
	const [, ref] = standing ?? first ?? [];
	const on = ref?.replace(/^refs\/remotes\//, "");
	return on === undefined ? { commit } : { commit, on };
}

/**
 * Bundles the commits in the tree at `treePath` that no remote has into
 * `into`, as `<name>.bundle` beside a note `<name>.json`.
 *
 * The bundle leaves out what any remote holds, so it stays small, and
 * the note says which commits that leaves it needing.
 */
export async function carryTree(
	exec: Exec,
	treePath: string,
	into: string,
	name: string,
): Promise<CarryOutcome> {
	const bundled = await bundleTree(exec, treePath, into, name);
	if (bundled.kind === "refused") return bundled;
	if (bundled.kind === "nothing") {
		return { kind: "nothing", branch: bundled.branch, left: bundled.left };
	}
	const note = join(into, `${name}.json`);
	writeFileSync(note, `${JSON.stringify(bundled.carried, null, 2)}\n`);
	return { kind: "carried", carried: bundled.carried, note };
}

/**
 * Bundles the commits in the tree at `treePath` that no remote has into
 * `into` as `<name>.bundle`, saying what it bundled and needs, and writes
 * nothing else: whoever carries it says so in a note of its own. Told
 * the `store` this machine's trees are made from, it also bundles what
 * a remote has and the store lacks ({@link leftOutOf}).
 */
export async function bundleTree(
	exec: Exec,
	treePath: string,
	into: string,
	name: string,
	store?: string,
): Promise<BundleOutcome> {
	const branch = await ask(exec, treePath, [
		"rev-parse",
		"--abbrev-ref",
		"HEAD",
	]);
	if (branch === undefined || branch === "HEAD") {
		return {
			kind: "refused",
			reason:
				"This tree is not on a branch, so its commits would have nowhere to go at home. Make one with a branch action first.",
		};
	}
	const status = await exec("git", [
		"-C",
		treePath,
		"status",
		"--porcelain",
		"-z",
		"--untracked-files=all",
	]);
	if (status.code !== 0) {
		return {
			kind: "refused",
			reason: `git couldn't say what this tree holds: ${status.stderr.trim()}`,
		};
	}
	const left = leftOut(status.stdout);
	const head = await ask(exec, treePath, ["rev-parse", "HEAD"]);
	if (head === undefined) {
		return { kind: "refused", reason: "git couldn't say what HEAD is." };
	}
	const outside = await leftOutOf(exec, treePath, head, store);
	if ("unread" in outside) {
		return {
			kind: "refused",
			reason: `git couldn't say ${outside.unread}, so what a bundle of ${branch} may leave out isn't known: ${outside.why}`,
		};
	}
	// Told before anything is written, where the store named none.
	const unnamed = (needs: readonly Needed[]): BundleOutcome | undefined => {
		const lost = outside.named && needs.find((need) => need.on === undefined);
		return lost === undefined
			? undefined
			: {
					kind: "refused",
					reason: `the store at ${store} named no branch holding ${lost.commit}, which a bundle of ${branch} leaves out, so where it arrives couldn't be told what to fetch first`,
				};
	};
	const { out } = outside;
	const counted = await exec("git", [
		"-C",
		treePath,
		"rev-list",
		"--count",
		"HEAD",
		"--not",
		...out,
	]);
	// One that failed, as one stopped partway does, is no count of none:
	// read as one, the tree would go as carried with no bundle.
	if (counted.code !== 0 || !/^\d+$/.test(counted.stdout.trim())) {
		return {
			kind: "refused",
			reason: `git couldn't count the commits a bundle of ${branch} would hold, so what to bundle of it isn't known: ${whyNot(counted, "git answered no number")}`,
		};
	}
	const commits = Number(counted.stdout);
	if (commits === 0) {
		// With nothing to bundle, the head itself is what a remote holds.
		const needs = [await neededFrom(exec, treePath, head, outside.asked)];
		return unnamed(needs) ?? { kind: "nothing", branch, head, left, needs };
	}
	// Read before anything is written, so a tree refused leaves no bundle.
	const needs = await needed(exec, treePath, outside);
	if (!Array.isArray(needs)) {
		return {
			kind: "refused",
			reason: `git couldn't say what a bundle of ${branch} stands on, so where it arrives couldn't be told what to fetch first: ${needs.why}`,
		};
	}
	const nameless = unnamed(needs);
	if (nameless !== undefined) return nameless;
	mkdirSync(into, { recursive: true });
	const bundle = `${name}.bundle`;
	const bundled = await exec("git", [
		"-C",
		treePath,
		"bundle",
		"create",
		join(into, bundle),
		`refs/heads/${branch}`,
		"--not",
		...out,
	]);
	if (bundled.code !== 0) {
		return {
			kind: "refused",
			reason: `git couldn't bundle ${branch}: ${bundled.stderr.trim()}`,
		};
	}
	const origin = await ask(exec, treePath, [
		"config",
		"--get",
		"remote.origin.url",
	]);
	const carried: CarriedTree = {
		branch,
		head,
		commits,
		needs,
		...(origin === undefined ? {} : { origin }),
		bundle,
		left,
	};
	return { kind: "bundled", carried };
}

/** What Restore needs of a session carried home. */
export interface CarriedSession {
	/** The session's id. */
	id: string;
	/** The folder it ran in, on the machine it left. */
	cwd: string;
	/** The quest it had loaded, if any. */
	quest?: string;
	/** Its window's title, if it had one. */
	title?: string;
	/** The session file's name, beside this note. */
	file: string;
}

/**
 * Copies the session file at `file` into `into`, beside a note of what
 * Restore needs to reopen it, returning the note's path.
 */
export function carrySession(
	file: string,
	into: string,
	session: Omit<CarriedSession, "file">,
): string {
	mkdirSync(into, { recursive: true });
	const name = basename(file);
	copyFileSync(file, join(into, name));
	const note = join(into, `${session.id}.json`);
	const carried: CarriedSession = { ...session, file: name };
	writeFileSync(note, `${JSON.stringify(carried, null, 2)}\n`);
	return note;
}
