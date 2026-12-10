/**
 * Publishing a branch, which is the step between committing and proposing.
 *
 * It was missing, and its absence was the one place this surface made you
 * leave it: `work record` committed, `review_offer propose` needed the branch
 * on the remote, and nothing in between was a tool. Every other seam here is
 * something you can call.
 *
 * Two rules are built in rather than offered. A first push sets upstream,
 * because a branch that pushes without one has to be told its own name every
 * time afterwards and eventually gets told the wrong one; a branch that
 * tracks the branch it was cut from counts as having none. And a force is
 * always a lease: `--force` overwrites whatever arrived while you were
 * rebasing, which on a shared branch is somebody else's work, and the honest
 * version of "I know what is there" is to say what you think is there and be
 * refused when you are wrong.
 *
 * A checkout whose owner names a push check (`push-checks.ts`) has it
 * run in the tree before the push, and one that fails stops it, since a
 * check found failing only at the gate costs a push and a gate's wait.
 * A push the remote already holds runs none, so a no-op stays free.
 *
 * A checkout whose owner names a push road (`push-road.ts`) has its
 * push carried by it, after the check and in place of git's own push;
 * only where the road itself fails does git push, and the answer says
 * that it did.
 */

import { quote } from "../../shell/parse.ts";
import {
	EXIT_TIMED_OUT,
	type Exec,
	type ExecResult,
	spawnExec,
} from "../exec/index.ts";
import type { PushCheck } from "./push-checks.ts";
import type { RoadOutcome, RoadPush } from "./push-road.ts";
import { boundedTail, lastLines, TAIL_LINES } from "./said-tail.ts";
import { ask } from "./tree-git.ts";

/** Where a branch went, or why it did not. */
export type PushOutcome =
	| {
			kind: "published";
			branch: string;
			remote: string;
			/** True when this push is what gave the branch its upstream. */
			tracked: boolean;
			/** True when the push replaced commits the remote already had. */
			replaced: boolean;
			/** The push check that passed before it, as its run text. */
			checked?: string;
			/**
			 * How many tracked files differed from the commit as the check
			 * read them, so it may not hold for what was pushed, or `unread`
			 * when git couldn't say.
			 */
			checkedOverChanges?: TrackedChanges;
			/** Why the checkout's push check was due but not run. */
			unchecked?: string;
			/** The checkout's push road that carried it, as its run text. */
			byRoad?: string;
			/** Why its push road didn't carry it, so git's own push did. */
			roadFailed?: string;
			/** Why the branch was pushed but could not be given its upstream. */
			untracked?: string;
	  }
	| {
			kind: "already-there";
			branch: string;
			remote: string;
			/** Why its upstream couldn't be set, when a checked push tried. */
			untracked?: string;
			/** Why its push road failed before git found the remote holding it. */
			roadFailed?: string;
	  }
	| {
			kind: "refused";
			branch?: string;
			reason: string;
	  };

/** How to publish. */
export interface PushOptions {
	/**
	 * Replace what the remote has, refusing if it moved since you last
	 * fetched. Needed after a rebase, and never a bare force.
	 */
	replace?: boolean;
	/** Which remote. Defaults to the branch's upstream, then to origin. */
	remote?: string;
}

/** Publishing the work in a tree. */
export interface WorkPublisher {
	push(treePath: string, options?: PushOptions): Promise<PushOutcome>;
}

/** The remote a tree pushes to when nothing says otherwise. */
const DEFAULT_REMOTE = "origin";

/** Whether one fetch refspec brings a remote's ref in. */
export function refspecCovers(refspec: string, ref: string): boolean {
	const spec = refspec.trim().replace(/^\+/, "");
	// A negative refspec leaves refs out rather than bringing them in.
	if (spec.startsWith("^")) return false;
	const source = spec.split(":")[0] ?? "";
	const star = source.indexOf("*");
	if (star === -1) return source === ref;
	const before = source.slice(0, star);
	const after = source.slice(star + 1);
	return (
		ref.length >= before.length + after.length &&
		ref.startsWith(before) &&
		ref.endsWith(after)
	);
}

/**
 * Have the remote's fetch bring the branch in, when it does not yet.
 *
 * Git keeps a branch's tracking ref, resolves its upstream and works out
 * a lease only through the remote's fetch refspec. A checkout whose fetch
 * is narrowed to a few branches, as monorepo checkouts often are, left a
 * published branch with none of the three, so every later lease was
 * refused as stale, saying the remote had moved when nothing had. This
 * is what `git remote set-branches --add` is for, and it adds one branch,
 * the one being published, so the checkout stays narrow.
 */
async function fetchesBranch(
	exec: Exec,
	treePath: string,
	remote: string,
	branch: string,
): Promise<void> {
	const listed = await exec("git", [
		"-C",
		treePath,
		"config",
		"--get-all",
		`remote.${remote}.fetch`,
	]);
	const refspecs = listed.code === 0 ? listed.stdout.split("\n") : [];
	const ref = `refs/heads/${branch}`;
	if (refspecs.some((refspec) => refspecCovers(refspec, ref))) return;
	await exec("git", [
		"-C",
		treePath,
		"remote",
		"set-branches",
		"--add",
		remote,
		branch,
	]);
}

/**
 * Record what the remote now holds of a branch, as its tracking ref.
 *
 * A push writes it where the fetch covers the branch, but a push that
 * found the remote already there writes nothing, and a branch whose
 * fetch was only just added then had no tracking ref until the next
 * fetch. After a push that succeeded the remote holds exactly what was
 * pushed, so this writes no guess.
 */
async function recordRemote(
	exec: Exec,
	treePath: string,
	remote: string,
	branch: string,
	pushed: string | undefined,
): Promise<void> {
	if (pushed === undefined) return;
	const ref = `refs/remotes/${remote}/${branch}`;
	const recorded = await ask(exec, treePath, [
		"rev-parse",
		"--verify",
		"-q",
		ref,
	]);
	if (recorded === pushed) return;
	await exec("git", ["-C", treePath, "update-ref", ref, pushed]);
}

/** What publishing runs: git, and a checkout's push check where it has one. */
export interface PublisherDeps {
	exec: Exec;
	/** The push check of the checkout whose common git folder is given. */
	checks?: (gitDir: string) => Promise<PushCheck | undefined>;
	/** Runs a check in a tree; bash on the check's own clock by default. */
	runCheck?: (tree: string, check: PushCheck) => Promise<ExecResult>;
	/**
	 * Why no check may run here, when one can't: a check runs what the
	 * tree holds, which a fenced session's commands can write, so it
	 * never runs outside that fence (#2557's round, A).
	 */
	unrunnable?: string;
	/** Carries a push by its checkout's road, where it names one (`push-road.ts`). */
	road?: (push: RoadPush) => Promise<RoadOutcome | undefined>;
}

/** What git's own push is taken to have said where a road carried it. */
const CARRIED: ExecResult = { code: 0, stdout: "", stderr: "" };

/** A check's shell text, run by bash in the tree, stopped past its seconds. */
function runInTree(tree: string, check: PushCheck): Promise<ExecResult> {
	return spawnExec({ cwd: tree, timeoutMs: check.seconds * 1000 })("bash", [
		"-c",
		check.run,
	]);
}

/**
 * The check to run before pushing `pushing` to `remote`'s `branch`;
 * `held` when a check is asked for but the remote already holds what is
 * pushed; or nothing, when no check is asked for or the checkout names
 * none.
 *
 * Where the check would run, the remote itself is asked, never the ref
 * this tree keeps for it, which a command run in the tree can write: a
 * tracking ref set to the head would otherwise skip the check and push
 * what it never saw (#2557's follow-ups). A remote that can't be read
 * runs the check. Where no check may run, the tree's own ref decides
 * only whether the push says so, so no round trip is spent there.
 */
async function checkDue(
	exec: Exec,
	checks: PublisherDeps["checks"],
	treePath: string,
	target: {
		remote: string;
		branch: string;
		pushing: string | undefined;
		runnable: boolean;
	},
): Promise<PushCheck | "held" | undefined> {
	if (checks === undefined) return undefined;
	const gitDir = await ask(exec, treePath, [
		"rev-parse",
		"--path-format=absolute",
		"--git-common-dir",
	]);
	if (gitDir === undefined) return undefined;
	const check = await checks(gitDir);
	if (check === undefined) return undefined;
	if (target.pushing === undefined) return check;
	const held = target.runnable
		? await pushHolds(
				exec,
				treePath,
				target.remote,
				target.branch,
				target.pushing,
			)
		: (await ask(exec, treePath, [
				"rev-parse",
				"--verify",
				"-q",
				`refs/remotes/${target.remote}/${target.branch}`,
			])) === target.pushing;
	return held ? "held" : check;
}

/**
 * Whether pushing `commit` to `remote`'s `branch` would change nothing
 * anywhere it goes. The push itself is asked, dry, so every push URL,
 * each rewrite of one and the refspec named are git's own, as at the
 * real push: a first push URL naming a decoy holding the commit, or a
 * fetch-side rewrite, would otherwise skip the check while the commit
 * reached another remote unchecked (#2567's light round 2, A and B).
 * Only a read naming at least one ref, each one up to date, holds; a
 * remote that can't be read doesn't.
 */
async function pushHolds(
	exec: Exec,
	treePath: string,
	remote: string,
	branch: string,
	commit: string,
): Promise<boolean> {
	const read = await exec("git", [
		"-C",
		treePath,
		"push",
		"--dry-run",
		"--porcelain",
		"--no-verify",
		"--",
		remote,
		`${commit}:refs/heads/${branch}`,
	]);
	if (read.code !== 0) return false;
	const refs = read.stdout.split("\n").filter((line) => line.includes("\t"));
	return refs.length > 0 && refs.every((line) => line.startsWith("=\t"));
}

/** How many tracked files differ from the commit, or `unread`. */
export type TrackedChanges = number | "unread";

/**
 * The tracked files differing from the commit, by path, or `unread`
 * when git couldn't say, which a clean tree must never stand in for
 * (#2567's light round, A). It takes no optional lock, so a concurrent
 * git isn't refused the index, and runs no fsmonitor a tree could name.
 */
async function trackedChanged(
	exec: Exec,
	treePath: string,
): Promise<ReadonlySet<string> | "unread"> {
	const read = await exec("git", [
		"--no-optional-locks",
		"-c",
		"core.fsmonitor=false",
		"-C",
		treePath,
		"status",
		"--porcelain",
		"--untracked-files=no",
	]);
	if (read.code !== 0) return "unread";
	// Each line is two status letters, a space, then the path.
	return new Set(
		read.stdout
			.split("\n")
			.filter((line) => line !== "")
			.map((line) => line.slice("XY ".length)),
	);
}

/** How many files were changed before or after, or `unread`. */
function changedEither(
	before: ReadonlySet<string> | "unread",
	after: ReadonlySet<string> | "unread",
): TrackedChanges {
	if (before === "unread" || after === "unread") return "unread";
	return new Set([...before, ...after]).size;
}

/** What a check over changed or unreadable files is said to have read. */
function overChangesSaid(over: TrackedChanges): string {
	return over === "unread"
		? "It ran over a working tree git status couldn't read, so what it read may not be the commit."
		: `It read ${over} tracked ${over === 1 ? "file" : "files"} changed since the commit.`;
}

/**
 * Gives `branch` its upstream on `remote`, as `push --set-upstream`
 * would, saying why when git refuses. Written as the two settings, not
 * through a short name, which a local branch or tag named like the
 * remote's can make ambiguous (#2557's light round 2, A). Git writes
 * each under its own lock, so when one fails those written before it
 * are put back as they were: a remote left rewritten would be where the
 * next push went (#2557's light round 3, A). They are read from the
 * tree's own config, since a value from the global one copied back
 * would land in the tree's (#2557's light round 4).
 */
async function setUpstream(
	exec: Exec,
	treePath: string,
	remote: string,
	branch: string,
): Promise<string | undefined> {
	const settings: readonly (readonly [string, string])[] = [
		[`branch.${branch}.remote`, remote],
		[`branch.${branch}.merge`, `refs/heads/${branch}`],
	];
	const before: Setting[] = [];
	for (const [key] of settings) {
		const read = await localSetting(exec, treePath, key);
		if (typeof read === "string") return read;
		before.push(read);
	}
	for (const [index, [key, value]] of settings.entries()) {
		const set = await exec("git", ["-C", treePath, "config", key, value]);
		if (set.code === 0) continue;
		const why = set.stderr.trim() || `git config ${key} exited ${set.code}`;
		// A write git refused left its key as it was; only those before it changed.
		const written = before.slice(0, index);
		const stuck = await putBack(exec, treePath, written);
		return stuck.length === 0
			? why
			: `${why}; its old upstream settings could not be put back: ${stuck.join(", ")}`;
	}
	return undefined;
}

/** A key in a tree's own config and the value it held, `undefined` when it held none. */
interface Setting {
	key: string;
	value: string | undefined;
}

/** What `git config --get` exits with for a key that isn't set. */
const GET_NOTHING = 1;

/** What `git config --unset` exits with when there was nothing to unset, which is as it was. */
const UNSET_NOTHING = 5;

/**
 * The key as the tree's own config holds it, an empty value kept as
 * empty; or why it couldn't be read, which leaves the upstream unwritten.
 */
async function localSetting(
	exec: Exec,
	treePath: string,
	key: string,
): Promise<Setting | string> {
	const read = await exec("git", [
		"-C",
		treePath,
		"config",
		"--local",
		"--get",
		key,
	]);
	if (read.code === 0) return { key, value: read.stdout.replace(/\n$/, "") };
	if (read.code === GET_NOTHING) return { key, value: undefined };
	return `could not read ${key}: ${read.stderr.trim() || `git config exited ${read.code}`}`;
}

/** Settings put back as they were, unset where they had none; those that couldn't be, as `key=value` or `key unset`, to restore by hand. */
async function putBack(
	exec: Exec,
	treePath: string,
	written: readonly Setting[],
): Promise<string[]> {
	const stuck: string[] = [];
	for (const { key, value } of written) {
		const back =
			value === undefined
				? await exec("git", [
						"-C",
						treePath,
						"config",
						"--local",
						"--unset",
						key,
					])
				: await exec("git", ["-C", treePath, "config", "--local", key, value]);
		if (
			back.code !== 0 &&
			!(value === undefined && back.code === UNSET_NOTHING)
		) {
			stuck.push(value === undefined ? `${key} unset` : `${key}=${value}`);
		}
	}
	return stuck;
}

/** Words the shell takes as one, quoted only when they need it. */
function asShellWord(text: string): string {
	return /^[\w@%+=:,./-]+$/.test(text) ? text : quote(text);
}

/**
 * Why a push its check failed was refused: which check, how it ended,
 * how to run it again, and the last of what it said.
 */
function checkFailed(
	treePath: string,
	branch: string,
	check: PushCheck,
	ran: ExecResult,
	over: TrackedChanges,
): string {
	const ended =
		ran.code === EXIT_TIMED_OUT
			? `It ran past its ${check.seconds} seconds, so it was stopped.`
			: `It exited ${ran.code}.`;
	// Read from each stream's end, never split whole, since a check may
	// print far more than is shown (#2557's light round, D).
	const err = lastLines(ran.stderr.trimEnd(), TAIL_LINES);
	const out = lastLines(ran.stdout.trimEnd(), TAIL_LINES - err.lines.length);
	const lines = [...out.lines, ...err.lines];
	const tail = boundedTail(lines);
	const cut = out.more || err.more || tail.length < lines.length;
	const said =
		tail.length === 0
			? "It said nothing."
			: `${cut ? `Its last ${tail.length} lines` : "What it said"}, stdout then stderr:\n\n${tail.join("\n")}`;
	return [
		`${branch} was not pushed: its push check failed. ${ended}`,
		`The check: ${check.run}`,
		...(over === 0 ? [] : [overChangesSaid(over)]),
		`Fix what it found, then push again. To run it again yourself: cd ${asShellWord(treePath)} && ${check.run}`,
		said,
	].join("\n\n");
}

/** Publish with plain git. */
export function createGitPublisher(deps: PublisherDeps): WorkPublisher {
	const { exec, checks, runCheck = runInTree, unrunnable, road } = deps;

	return {
		async push(treePath, options = {}) {
			const branch = await ask(exec, treePath, [
				"rev-parse",
				"--abbrev-ref",
				"HEAD",
			]);
			if (branch === undefined || branch === "HEAD") {
				return {
					kind: "refused",
					reason:
						"This tree is not on a branch, so there is nothing to publish. Check one out, or make one with a branch action.",
				};
			}

			// An existing upstream is the honest default: pushing a tracked
			// branch somewhere else is how a fork ends up with a copy of a
			// branch nobody is watching.
			//
			// Read from the branch's own settings rather than its upstream's
			// short name. Beside a local branch called origin/main, git spells
			// origin's main `remotes/origin/main` to keep the two apart, and the
			// first word of that was taken for the remote: "no remote called
			// remotes". A remote of `.` is this repo, which is no remote at all.
			const configured = await ask(exec, treePath, [
				"config",
				"--get",
				`branch.${branch}.remote`,
			]);
			const upstreamRemote =
				configured !== undefined && configured !== "" && configured !== "."
					? configured
					: undefined;
			const merge =
				upstreamRemote === undefined
					? undefined
					: await ask(exec, treePath, [
							"config",
							"--get",
							`branch.${branch}.merge`,
						]);
			// Tracked means tracking a branch of its own name. A branch cut from
			// `origin/main` starts out tracking main, and kept doing so after it
			// was published, so its status, its ahead and behind, and anything
			// reading its upstream all answered about main.
			const tracked = merge === `refs/heads/${branch}`;
			const remote = options.remote ?? upstreamRemote ?? DEFAULT_REMOTE;

			const known = await ask(exec, treePath, ["remote"]);
			if (known === undefined || !known.split("\n").includes(remote)) {
				return {
					kind: "refused",
					branch,
					reason: `This tree has no remote called ${remote}${known === undefined ? " and no remotes at all" : `, only ${known.split("\n").join(", ")}`}, so ${branch} has nowhere to go.`,
				};
			}

			// What is pushed, read now, so what the remote holds afterwards is
			// known rather than asked for again.
			const pushing = await ask(exec, treePath, [
				"rev-parse",
				"--verify",
				`refs/heads/${branch}`,
			]);

			// What a replace expects the remote to hold, read before a check
			// that can take minutes, since a fetch meanwhile would move a lease
			// read at the push onto someone else's work (#2557's light round
			// 2, B).
			const leased = options.replace
				? await ask(exec, treePath, [
						"rev-parse",
						"--verify",
						"-q",
						`refs/remotes/${remote}/${branch}`,
					])
				: undefined;

			// Before anything the push changes, so a refused push leaves the
			// checkout's settings as they were.
			const due = await checkDue(exec, checks, treePath, {
				remote,
				branch,
				pushing,
				runnable: unrunnable === undefined,
			});
			const check = due === "held" ? undefined : due;
			const running = unrunnable === undefined ? check : undefined;
			// What the check reads is the working tree, so tracked files
			// changed and not committed are said: it passed over them, not
			// over the commit pushed (#2557's follow-ups). Said, not refused,
			// since a stray edit beside the work is common and harmless.
			// Read again after a passing check too, since one that fixes
			// files in place judged what the commit lacks (#2567's light
			// round, B).
			let overChanges: TrackedChanges | undefined;
			if (running !== undefined) {
				const before = await trackedChanged(exec, treePath);
				const ran = await runCheck(treePath, running);
				if (ran.code !== 0) {
					return {
						kind: "refused",
						branch,
						reason: checkFailed(
							treePath,
							branch,
							running,
							ran,
							changedEither(before, new Set()),
						),
					};
				}
				const over = changedEither(
					before,
					await trackedChanged(exec, treePath),
				);
				overChanges = over === 0 ? undefined : over;
				// A check that commits, as a formatter can, leaves a head it
				// never judged (#2557's round, C).
				const after = await ask(exec, treePath, [
					"rev-parse",
					"--verify",
					`refs/heads/${branch}`,
				]);
				if (after !== pushing) {
					return {
						kind: "refused",
						branch,
						reason: `${branch} was not pushed: it moved while its push check ran, so its new head was never checked. Push again to check it.`,
					};
				}
			}

			await fetchesBranch(exec, treePath, remote, branch);

			// The checkout's road, where it names one, in place of git's own
			// push (`push-road.ts`). A road that itself failed leaves the push
			// to git, said either way it ends, since a carrier's fault
			// refuses nobody's work.
			const carried = await road?.({
				treePath,
				remote,
				branch,
				pushing,
				replace: options.replace === true,
				lease: leased,
			});
			if (carried?.kind === "refused") {
				return { kind: "refused", branch, reason: carried.reason };
			}
			const byRoad = carried?.kind === "sent" || carried?.kind === "held";
			const roadFailed = carried?.kind === "failed" ? carried.why : undefined;
			const refused = (reason: string): PushOutcome => ({
				kind: "refused",
				branch,
				reason:
					roadFailed === undefined
						? reason
						: `${branch} was not pushed. First ${roadFailed}\n\nThen git's own push was tried:\n\n${reason}`,
			});

			const args = ["-C", treePath, "push"];
			// Lease, never bare force. The lease is what turns "overwrite it"
			// into "overwrite it if it is still what I last saw".
			// What a check passed is pushed by its commit, so a head moved
			// since, while the push waits its turn, never goes up as checked
			// (#2557's light round, A). What a check was skipped for, as
			// already held, is pushed by its commit to the branch named too, so
			// neither a moved head nor a push refspec in the config sends up what
			// the remote was never asked about (#2567's light round 2, C). Git
			// sets no upstream from a commit, so it is set after.
			const checked =
				running !== undefined || (due === "held" && unrunnable === undefined)
					? pushing
					: undefined;
			// A bare lease is read when git runs. After a road that failed,
			// which may have run for minutes and fetched, that would lease
			// what arrived meanwhile, so the lease read before it is named.
			// With none read before it, git tries no replace: a road that
			// fetched in the tree has made the record a bare lease reads,
			// and git would replace what this tree never saw.
			if (
				options.replace &&
				roadFailed !== undefined &&
				leased === undefined &&
				checked === undefined
			) {
				return {
					kind: "refused",
					branch,
					reason: `${branch} was not pushed. First ${roadFailed}\n\nThen git's own push was not tried: this tree held no record of what ${remote} has of ${branch} before the road ran, so a replace has no lease to name, and one read now could take in what the road fetched. Fetch, then push again with replace.`,
				};
			}
			const bare = checked === undefined && roadFailed === undefined;
			if (options.replace) {
				args.push(
					bare
						? "--force-with-lease"
						: `--force-with-lease=refs/heads/${branch}:${leased ?? ""}`,
				);
			}
			if (!tracked && checked === undefined) args.push("--set-upstream");
			args.push(
				remote,
				checked === undefined ? branch : `${checked}:refs/heads/${branch}`,
			);

			const result = byRoad ? CARRIED : await exec("git", args);
			if (result.code !== 0) {
				const said = [result.stderr.trim(), result.stdout.trim()]
					.filter((stream) => stream !== "")
					.join("\n");
				const stale = said.includes("stale info");
				if (stale) {
					return refused(
						`${remote}/${branch} moved since this tree last fetched it, so the lease was refused rather than overwriting work that arrived in the meantime. Fetch, look at what landed, then push again.\n\n${said}`,
					);
				}

				// A branch that has diverged from its remote, which git reports with a
				// hint to run `git pull`. That hint is the reason this case is handled
				// rather than passed along: the commonest way to arrive here is having
				// rebased, and pulling then merges the old history back into the
				// rewritten one, producing exactly the tangle the rebase was for. The
				// right move is the lease, and this layer knows that because it is the
				// layer that does the rebasing.
				//
				// Which of the two happened is not knowable from here: a rewritten
				// history and somebody else's push look the same at the ref. So both
				// are named, with the counts, and the reader picks. Saying only the
				// likelier one would be the same mistake git's hint makes.
				if (!options.replace && said.includes("[rejected]")) {
					const counts = await ask(exec, treePath, [
						"rev-list",
						"--left-right",
						"--count",
						`refs/heads/${branch}...refs/remotes/${remote}/${branch}`,
					]);
					const [mine, theirs] = (counts ?? "").split(/\s+/);
					const apart =
						mine && theirs
							? `${remote}/${branch} has ${theirs} ${theirs === "1" ? "commit" : "commits"} this branch does not, and ${branch} has ${mine} ${mine === "1" ? "commit" : "commits"} it does not. `
							: `${branch} and ${remote}/${branch} have diverged. `;
					return refused(
						`${apart}Git refused rather than dropping either side.\n\nIf you rebased this branch, that is your own history rewritten: push again with replace, which is a lease and still refuses if the remote moved since this tree last fetched. If somebody else pushed, fetch and read what landed first. Git's own hint below suggests pulling, which would merge their work into your rebase.\n\n${said}`,
					);
				}

				return refused(said || `git push exited ${result.code}`);
			}

			// Git says this on stdout or stderr depending on version, and it
			// is the difference between a push that did something and one that
			// politely did nothing.
			const said = `${result.stdout}\n${result.stderr}`;
			await recordRemote(exec, treePath, remote, branch, pushing);
			// A road sets no upstream, as a push by its commit sets none.
			const untracked =
				!tracked && (checked !== undefined || byRoad)
					? await setUpstream(exec, treePath, remote, branch)
					: undefined;
			if (carried?.kind === "held" || said.includes("Everything up-to-date")) {
				// A checked push that changed nothing still wrote its upstream,
				// so a failure there is said here too (#2557's light round 4, A).
				return {
					kind: "already-there",
					branch,
					remote,
					...(untracked !== undefined ? { untracked } : {}),
					...(roadFailed !== undefined ? { roadFailed } : {}),
				};
			}

			return {
				kind: "published",
				branch,
				remote,
				tracked: !tracked && untracked === undefined,
				...(untracked !== undefined ? { untracked } : {}),
				replaced: options.replace === true,
				...(running !== undefined ? { checked: running.run } : {}),
				...(overChanges !== undefined
					? { checkedOverChanges: overChanges }
					: {}),
				...(check !== undefined && unrunnable !== undefined
					? { unchecked: unrunnable }
					: {}),
				...(carried?.kind === "sent" ? { byRoad: carried.road } : {}),
				...(roadFailed !== undefined ? { roadFailed } : {}),
			};
		},
	};
}
