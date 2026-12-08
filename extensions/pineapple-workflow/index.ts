/**
 * Pineapple Workflow: Joel's safe word, held at the one place a model
 * can't talk past, its own tool calls.
 *
 * When someone tags Joel with "pineapple override", core's pineapple
 * reader writes a stop saying what it reaches. While one stands, this
 * refuses the writes it reaches: pushes, pull-request writes (opening,
 * editing, commenting, reviewing, merging) and, for a quest, a realm
 * or everything, switches, deploys and starts of more agents. Reads,
 * builds, commits and edits go
 * on, so a stop on one pull request leaves the session its other work.
 * Only Joel resumes a stop, outside pi.
 *
 * A stop wider than one change also parks the sessions it reaches (see
 * parking.ts): the turn under way finishes and nothing new starts until
 * Joel resumes it, though what he types himself still runs. And every
 * stop sends a mesh hold to the groups its work is in, renewed while it
 * stands and ended once he resumes it (see holding.ts). No agent may
 * change the stops, or run the resume, since only Joel resumes.
 *
 * A stop the reader marks shadow refuses, parks and holds nothing: what
 * it would have done is written among its records, to would-refuse.jsonl,
 * would-park.jsonl and would-hold.jsonl, for Joel to read before any
 * stop is enforced. With no stop standing, a call costs one look at an
 * empty folder, and the clock one more each tick.
 *
 * The stops are read from the folder what started pi named, where it
 * named one, and a session says once, in its log and on its screen,
 * when that folder can't be read (see stops.ts).
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { spawnExec } from "../../lib/core/exec/index.ts";
import { refusalUnder } from "../../lib/guardian/apply.ts";
import { stoppingFromOutside } from "../../lib/internal/away/state.ts";
import { declareGuards, GUARDS } from "../../lib/internal/guardian/guards.ts";
import { sessionRealmName } from "../../lib/internal/machine/realm.ts";
import { questsDir, stateDir } from "../../lib/internal/paths.ts";
import type { HeadOf } from "../../lib/internal/pineapple/cover.ts";
import { askedHead, keptHeads } from "../../lib/internal/pineapple/heads.ts";
import { asksRepos, type Parked } from "../../lib/internal/pineapple/park.ts";
import {
	describeReach,
	guardedFolders,
	readAgainWords,
	recordsFolder,
	type Standing,
	type Stop,
	type StopsPlace,
	stopsPlace,
	stopsReader,
	unreadSaid,
	unreadWords,
} from "../../lib/internal/pineapple/stops.ts";
import {
	type GitFacts,
	pushedBranch,
	pushRemote,
	repoOfPushUrls,
	repoOfUrl,
} from "../../lib/internal/pineapple/writes.ts";
import { questWorkspacesRoot } from "../../lib/internal/quest/workspace/workspace-root.ts";
import { isPersonText } from "../../lib/internal/session/driven.ts";
import { onTurnEnd } from "../../lib/internal/session/turn-end.ts";
import { cutTreeDir, treeRecordDir } from "../../lib/internal/work-records.ts";
import { senderIdentity } from "../../lib/mesh/message.ts";
import { folderTransport } from "../../lib/mesh/transport.ts";
import { type Judging, judge, questChain, questsOf } from "./enforce.ts";
import { tendHolds } from "./holding.ts";
import { createParking } from "./parking.ts";
import { createWhereabouts, reposOf } from "./whereabouts.ts";

/**
 * How a lookup runs: never asking on a screen, and stopped with all it
 * started after ten seconds, when the guard goes on without it.
 */
const LOOKUPS = spawnExec({ timeoutMs: 10_000 });

/**
 * How often a session looks for a stop or a resume, and holds are
 * tended: often enough that Joel's stop all, which waits a minute for
 * every session to park, sees an idle one park well inside it.
 */
const CLOCK_MS = 10_000;

/** The session's own note that its stops' folder couldn't be read. */
const UNREAD_ENTRY = "pineapple-stops-unread";

export default function pineappleWorkflow(pi: ExtensionAPI) {
	declareGuards(GUARDS.pineapple);
	const heads = keptHeads(askedHead(quietly));
	let ctx: ExtensionContext | undefined;
	const place = stopsPlace();
	const records = recordsFolder();
	const standing = stopsReader(place);
	const stops = (): Stop[] => [...standing().stops];
	const noted = (data: Record<string, unknown>) => {
		try {
			pi.appendEntry(UNREAD_ENTRY, data);
		} catch {
			// A runtime with no log to write to: the screen still says it,
			// and the tick goes on to its parking and its holds.
		}
	};
	const unread = unreadSaid({
		unread: (folder) => {
			noted({ folder });
			if (ctx?.hasUI) ctx.ui.notify(unreadWords(folder), "warning");
		},
		readAgain: (folder) => {
			noted({ folder, readAgain: true });
			if (ctx?.hasUI) ctx.ui.notify(readAgainWords(folder), "info");
		},
	});
	const quests = questsDir();
	const whereabouts = createWhereabouts(treeRecordDir());
	const parking = createParking({
		stops,
		session: async (standing) => {
			const id = ctx?.sessionManager.getSessionId() ?? "";
			const asks = asksRepos(standing);
			// Before a session starts there is no cwd of its own, and nothing
			// running to park, so it is nowhere.
			const cwd = ctx?.cwd;
			const dirs =
				cwd === undefined
					? []
					: asks
						? await whereabouts.dirsOf(id, cwd)
						: [cwd];
			return {
				realm: sessionRealmName(),
				quests: questsOf(
					id,
					join(stateDir("quest-workflow"), "sessions"),
					quests,
					questWorkspacesRoot(),
				),
				repos: asks
					? await reposOf(dirs, (dir) => gitFacts.repoOf(dir, "origin"))
					: [],
				dirs,
			};
		},
		idle: () => ctx?.isIdle?.() ?? true,
		abort: () => {
			// Stopped from outside, not by the person: away mode stays on.
			if (!ctx) return;
			stoppingFromOutside(ctx);
			ctx.abort?.();
		},
		carryOn: (text) => pi.sendUserMessage(text),
		notify: (text) => {
			if (ctx?.hasUI) ctx.ui.notify(text, "warning");
		},
		wouldPark: (parked) =>
			logAmong(records, "would-park.jsonl", parkLine(parked, ctx)),
		parked: (parked) =>
			logAmong(records, "parked.jsonl", parkLine(parked, ctx)),
	});
	const mesh = stateDir("mesh-workflow");
	const transport = folderTransport(join(mesh, "messages"));
	function tick(): void {
		void (async () => {
			try {
				unread(standing());
				await parking.tick();
				await tendHolds({
					stops,
					notes: join(mesh, "pineapple"),
					send: (draft) => transport.send(draft),
					shadowLog: join(records, "would-hold.jsonl"),
					realm: sessionRealmName(),
					chainOf: (quest) => questChain(quest, quests, questWorkspacesRoot()),
					pid: senderIdentity().pid,
					now: Date.now,
				});
			} catch {
				// A clock tick that failed (a folder gone, a mesh being moved)
				// is tried again at the next; the write guard holds meanwhile.
			}
		})();
	}
	let clock: ReturnType<typeof setInterval> | undefined;
	pi.on("session_start", async (_event, started) => {
		ctx = started;
		if (clock === undefined) {
			clock = setInterval(tick, CLOCK_MS);
			clock.unref?.();
		}
		tick();
	});
	pi.on("session_shutdown", async () => {
		if (clock !== undefined) clearInterval(clock);
		clock = undefined;
	});
	pi.on("input", async (event) => {
		// What Joel types runs, stop or no stop, wherever he typed it; what
		// the harness says carries its header, whatever its source, and a
		// peer's message starts a run with no input at all.
		parking.heard(isPersonText(event.text));
		return { action: "continue" };
	});
	pi.on("agent_start", async (_event, started) => {
		ctx = started;
		await parking.started();
	});
	onTurnEnd(pi, async () => {
		await parking.turnEnded();
	});
	pi.on("tool_call", async (event, ctx) => {
		const session = ctx.sessionManager.getSessionId();
		const verdict = await judge(
			{ tool: event.toolName, input: event.input, cwd: ctx.cwd, session },
			judging(session, heads, standing, place, records),
		);
		return refusalUnder(
			GUARDS.pineapple.name,
			verdict ? { block: true, reason: verdict.refuse } : undefined,
			"Joel's safe word",
			JSON.stringify(event.input),
		);
	});
}

function judging(
	session: string,
	heads: HeadOf,
	standing: () => Standing,
	place: StopsPlace,
	records: string,
): Judging {
	return {
		standing,
		git: gitFacts,
		headOf: heads,
		here: () => ({
			realm: sessionRealmName(),
			quests: questsOf(
				session,
				join(stateDir("quest-workflow"), "sessions"),
				questsDir(),
				questWorkspacesRoot(),
			),
		}),
		trees: cutTreeDir(),
		shadowLog: join(records, "would-refuse.jsonl"),
		records: guardedFolders(place, records),
		now: () => new Date(),
	};
}

function parkLine(
	parked: Parked,
	ctx: ExtensionContext | undefined,
): Record<string, unknown> {
	return {
		at: new Date().toISOString(),
		stop: parked.stop.id,
		session: ctx?.sessionManager.getSessionId(),
		cwd: ctx?.cwd,
		reach: describeReach(parked.reach),
		because: parked.because,
	};
}

function logAmong(
	records: string,
	name: string,
	line: Record<string, unknown>,
): void {
	try {
		mkdirSync(records, { recursive: true });
		writeFileSync(join(records, name), `${JSON.stringify(line)}\n`, {
			flag: "a",
		});
	} catch {
		// A shadow log that can't be written loses one line; nothing is
		// enforced from it, and the stop itself is unchanged.
	}
}

const gitFacts: GitFacts = {
	async repoOf(dir, remote) {
		const url = await quietly("git", ["-C", dir, "remote", "get-url", remote]);
		return url === undefined ? undefined : repoOfUrl(url);
	},
	// Where a push goes, which a remote's pushurl can send elsewhere than
	// it fetches from.
	async pushRepoOf(dir, remote) {
		const urls = await quietly("git", [
			"-C",
			dir,
			"remote",
			"get-url",
			"--push",
			"--all",
			remote,
		]);
		return urls === undefined ? undefined : repoOfPushUrls(urls);
	},
	branchOf: (dir) =>
		quietly("git", ["-C", dir, "symbolic-ref", "--short", "HEAD"]),
	// A setting that couldn't be read names no remote or branch, so the
	// stop holds the push rather than judging it by git's defaults.
	async pushRemoteOf(dir) {
		const branch = await gitFacts.branchOf(dir);
		return pushRemote(branch, config(dir)).catch(() => undefined);
	},
	async pushedOf(dir, remote, source) {
		const branch =
			source === undefined || source === "HEAD"
				? await gitFacts.branchOf(dir)
				: source;
		const named = source !== undefined;
		const head = source === "HEAD";
		return pushedBranch(branch, remote, config(dir), named, head).catch(
			() => undefined,
		);
	},
};

/**
 * One key of the git config of the checkout at `dir`: none where git
 * says it isn't set, and a throw where it couldn't be read at all. A
 * remote's mirror is read as git reads it, a boolean, so any way of
 * saying true, a bare key included, answers `true`.
 */
function config(dir: string): (key: string) => Promise<string | undefined> {
	return async (key) => {
		const bool = /^remote\..+\.mirror$/i.test(key) ? ["--type=bool"] : [];
		const { code, stdout, stderr } = await LOOKUPS("git", [
			"-C",
			dir,
			"config",
			...bool,
			"--get",
			key,
		]);
		const value = stdout.trim();
		if (code === 0) return value === "" ? undefined : value;
		// git says a key isn't set with 1 and nothing more; a git that
		// couldn't start says 1 too, but with why.
		if (code === 1 && value === "" && stderr.trim() === "") return undefined;
		throw new Error(`git couldn't read ${key} at ${dir}`);
	};
}

/**
 * What `program` prints, or nothing where it failed or said nothing: an
 * unknown answer makes the stop hold the write.
 */
async function quietly(
	program: string,
	args: string[],
): Promise<string | undefined> {
	const { code, stdout } = await LOOKUPS(program, args);
	const out = stdout.trim();
	return code === 0 && out !== "" ? out : undefined;
}
