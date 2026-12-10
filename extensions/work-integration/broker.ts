/**
 * The session's tree broker, and the built-in provider under it.
 *
 * Caching belongs here rather than in the library, the way it
 * does for the review engine: the library builds a broker from
 * whatever it is handed, and the extension owns how long one
 * lives.
 *
 * The roster is passed as a function rather than an array, which
 * matters more than it looks. Providers register over the bus and
 * load order between extensions is nobody's choice, so a broker
 * that snapshotted its roster would never consult a provider that
 * registered later. That bug shipped once already, in the broker's
 * own first version.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
	type Exec,
	type SpawnExecOptions,
	spawnExec,
} from "../../lib/core/exec/index.ts";
import { sessionCell, sessionSlot } from "../../lib/core/session/index.ts";
import {
	type AskTally,
	createAskCount,
	emptyAskTally,
} from "../../lib/core/work/asks.ts";
import {
	createTreeBroker,
	type TreeBroker,
} from "../../lib/core/work/broker.ts";
import { configuredFetchRule } from "../../lib/core/work/fetch-rule-config.ts";
import {
	type FetchRules,
	fetchingBy,
} from "../../lib/core/work/fetch-rules.ts";
import { createTreeMemory } from "../../lib/core/work/memory.ts";
import {
	type Objection,
	type PublishIntent,
	WORK_PUBLISH_CHECK,
} from "../../lib/core/work/objection.ts";
import { createGitTreeProvider } from "../../lib/core/work/providers/git.ts";
import {
	listTreeProviders,
	registerTreeProvider,
} from "../../lib/core/work/register.ts";
import { roomConfinement, stateDir } from "../../lib/internal/paths.ts";
import {
	inWorldTree,
	QUEUED_LIMIT_MS,
	queuedExec,
	WORLD_PUSH_TURN,
} from "../../lib/internal/priority/queued-exec.ts";
import { gitRules } from "../../lib/internal/sandbox/sandbox.ts";
import type { Staging } from "../../lib/internal/sandbox/staged-back.ts";
import {
	aheadOfGit,
	heldGit,
	stagedBack,
} from "../../lib/internal/sandbox/tree-git.ts";
import { UNATTENDED_LIMIT_MS } from "../../lib/internal/sandbox/unattended-exec.ts";
import { cutTreeDir, treeRecordDir } from "../../lib/internal/work-records.ts";
import { createFleetLedger } from "../../lib/subagent/fleet.ts";
import { logSweep } from "./sweep.ts";

/** Where trees this package cuts are put. */
export function treeDir(): string {
	return cutTreeDir();
}

/**
 * Register the tree providers this package ships. Idempotent,
 * since the registry survives module reimport but not a reload.
 *
 * Their git runs unattended rather than through the host's exec, which
 * shares pi's terminal: a passphrase or credential prompt there is drawn
 * over pi's interface and waits for keys that never reach it. A call
 * that can be stopped gets git carrying its signal, so Escape ends git
 * itself rather than only the promise waiting on it. Heavy work, as a
 * push or fetch of World, waits its turn in the machine's queue as the
 * bash tool's does, on a clock that counts the wait.
 */
export function registerBuiltinTreeProviders(_pi: ExtensionAPI): void {
	const stateDir = treeDir();
	registerTreeProvider(
		createGitTreeProvider({
			exec: treeExec(),
			execFor: treeExec,
			stateDir,
			confined: roomConfinement(stateDir),
		}),
	);
}

/**
 * The tree provider's git, and the push's: unattended, queued when it is
 * heavy (`treeExecOver`). One the queue doesn't take runs on the
 * unattended clock, which stands still while World's push gate holds a
 * push of a World tree behind another; only a line that starts with the
 * gate's name and says the push waits its turn holds it. It ends git only once a whole clock passes in which git
 * read and wrote nothing: on 1 December two pushes of four commits,
 * starved of disk, read the repository for over ten minutes and were
 * ended as hung, where the same push by hand took 81 seconds.
 */
export function treeExec(signal?: AbortSignal): Exec {
	return fetchExec(signal, UNATTENDED_LIMIT_MS, QUEUED_LIMIT_MS, {
		whileWorking: true,
	});
}

/**
 * The tree provider's git on a clock of `timeoutMs` for what the queue
 * doesn't take and `queuedMs` for what it does, its wait included. A
 * fetch that can fall back on the start it has runs on a short clock
 * either way (`fresh-start.ts`): a branch or a replay whose fetch
 * waited five hours for a walk's turn held the call that long, where
 * the start it had would do. A fetch behind World's turn waits on the
 * clock too, since the turn says no line that holds it, so past it the
 * start stands as it was and the answer says the fetch ran out of time.
 */
export function fetchExec(
	signal: AbortSignal | undefined,
	timeoutMs: number,
	queuedMs = QUEUED_LIMIT_MS,
	{ whileWorking = false }: { whileWorking?: boolean } = {},
): Exec {
	const stoppedBy = signal ? { signal } : {};
	const inWorld = gitInEnglish({
		...stoppedBy,
		timeoutMs,
		turn: WORLD_PUSH_TURN,
		whileWorking,
	});
	const elsewhere = gitInEnglish({ ...stoppedBy, timeoutMs, whileWorking });
	return treeExecOver(
		(command, args) =>
			(command === "git" && inWorldTree(args) ? inWorld : elsewhere)(
				command,
				args,
			),
		gitInEnglish({ ...stoppedBy, timeoutMs: queuedMs }),
	);
}

/**
 * A spawned git told {@link GIT_IN_ENGLISH}, the one way both the direct
 * and the queued git are made, so neither can lose it alone.
 */
function gitInEnglish(options: SpawnExecOptions): Exec {
	return spawnExec({ ...options, env: GIT_IN_ENGLISH });
}

/**
 * What the tree provider's git is told so it writes and says its own
 * English words whatever the person's language. A cut's lock holds the
 * word git writes while it fills a tree, and the broker tells a killed
 * cut's lock from one a person placed by that word, so a git writing it
 * in French left a killed cut's tree refused for good. A language git
 * has no translation for keeps git's own words and changes nothing
 * else, as the person's locale and its charset stand.
 */
const GIT_IN_ENGLISH: Readonly<Record<string, string>> = {
	LANGUAGE: "en",
};

/**
 * Git run through `direct`, or through `queued` as the queue's shell
 * when the queue takes it, held to the folders it may run in
 * (`tree-git.ts`) before either. The guard comes first because the
 * queue hands `queued` a `bash -c` line, which the guard lets by as no
 * git of its own: guarded after, a queued push would run a tree's
 * `.git` as a sandboxed command left it, outside the sandbox. The queue
 * still reads git as it was asked, so its job says `push`.
 *
 * A fetch follows the `work` section's rules for its checkout
 * (`fetch-rules.ts`): answered from a prefetch where one is kept, and
 * otherwise run behind the turn the section names, inside the guard
 * and the queue alike.
 */
export function treeExecOver(
	direct: Exec,
	queued: Exec,
	rules: FetchRules = configuredFetchRule,
): Exec {
	const held = heldGit(gitRules);
	// The guard's look lists a repository's index, which takes seconds
	// for a large one, so it is read ahead, off pi's loop.
	const ahead = aheadOfGit(gitRules);
	// A git that staged a repository a sandboxed command made has it
	// taken out of the index again (`stagedBack`), by what the guard's
	// look read before it ran: one the guard refused has none.
	const guarded =
		(through?: string): Exec =>
		async (command, args) => {
			await ahead(command, args);
			let staged: Staging | undefined;
			const noting: typeof held = (...asked) => {
				const hold = held(...asked);
				staged = "refused" in hold ? undefined : hold.staged;
				return hold;
			};
			const ran = await queuedExec(
				direct,
				queued,
				noting,
				through,
			)(command, args);
			return command === "git" ? stagedBack(args, ran, staged) : ran;
		};
	return fetchingBy(guarded(), rules, (rule, args) =>
		guarded(rule.through)("git", [...args]),
	);
}

/**
 * One conversation's broker and the pi sessions each tree it takes up
 * names: its own, and in a subagent the session that ran its fleet.
 *
 * Kept in a session slot rather than module state, since a host runs
 * several conversations in one process and a tree taken up by A must
 * not name B because B started last. On plain pi the slot is the one
 * process symbol it always was.
 */
interface BrokerState {
	sessions: readonly string[];
	broker?: TreeBroker;
	/**
	 * What the session's asks made of its trees, kept through each
	 * broker made anew, so a call of an older one that runs on gives
	 * back no tree the newer was asked for.
	 */
	asks?: AskTally;
}

const BROKER_STATE = "agentic-harness.work.broker.v1";

/** This conversation's state, by explicit id or the ambient session. */
function state(id?: string): BrokerState {
	return sessionSlot<BrokerState>(BROKER_STATE, id, () => ({ sessions: [] }));
}

/**
 * Say which pi session this process now runs, for the trees it takes up.
 *
 * A subagent's own session ends with its job, while the session that ran
 * it goes on and may send another job back into the same tree, as a
 * lane does; so its trees name that session too, read from the fleet's
 * record by the run id the supervisor hands every job.
 */
export async function treesHeldBySession(
	id: string | undefined,
	runId: string | undefined = process.env.SUBAGENT_RUN_ID,
): Promise<void> {
	const ours = state(id);
	ours.sessions = id === undefined ? [] : [id];
	if (runId === undefined) return;
	try {
		const { runs } = await createFleetLedger(
			join(stateDir("subagent-workflow"), "fleets"),
		).everyFleet();
		const ran = runs.find((one) => one.id === runId)?.session;
		if (ran !== undefined && ran !== id)
			ours.sessions = [...ours.sessions, ran];
	} catch {
		// A ledger that won't read leaves the trees naming this session
		// alone, as they did before subagents' trees named their fleet's.
	}
}

/** The session's broker, built on first use. */
export function treeBroker(): TreeBroker {
	const ours = state();
	if (!ours.broker) {
		ours.asks ??= emptyAskTally();
		// A host frees this state when its conversation stops or parks,
		// while a call the conversation handed to a job may run on with
		// this broker. Started again, the conversation counts apart, so
		// this broker gives nothing back once the state is not ours.
		const kept = sessionCell<BrokerState>(BROKER_STATE);
		ours.broker = createTreeBroker({
			providers: () => listTreeProviders(),
			count: createAskCount(ours.asks, () => kept.get() === ours),
			// Given a memory here and nowhere else, because this is the one
			// broker that outlives nothing and needs to: a session ends with its
			// trees still on disk, and without this the next one cannot see
			// them, cannot push what is committed in them, and cannot release
			// them either.
			memory: createTreeMemory(treeRecordDir(), {
				sessions: () => ours.sessions,
			}),
			// Said where the sweep says what it took, so whoever reads why a
			// snapshot moved finds both halves in one place. Worded for what
			// is known: a sweep's take, a release or a hand all leave this.
			recut: (was) =>
				logSweep({
					recut: was.path,
					key: was.identity.key,
					sessions: ours.sessions,
					why: "its record or folder was gone when asked for again, so it is cut afresh",
				}),
			stands: (path) => existsSync(path),
		});
	}
	return ours.broker;
}

/** Drop this conversation's cached broker, so its next call rebuilds it. */
export function forgetTreeBroker(id?: string): void {
	state(id).broker = undefined;
}

/**
 * Name the process this conversation runs in now on every tree its
 * records say it holds, answering how many records changed.
 *
 * A conversation resumed after a restart runs in a new process while
 * its records still name the old one, and the disk guard, which judges
 * a tree by its owners, would read the tree as abandoned and take what
 * it can from it. Nothing to do without a conversation to name.
 */
export async function reownSessionTrees(id?: string): Promise<number> {
	if (id === undefined) return 0;
	return createTreeMemory(treeRecordDir()).reownSession(id);
}

/**
 * How long to wait for anybody to object to a publish.
 *
 * A listener has to reach a backend to answer, so this cannot be instant. It is
 * short because the failure mode of waiting is worse than the failure mode of
 * not: a push that hangs looks broken, while a push that goes ahead is what
 * would have happened anyway without the check.
 */
const OBJECTION_GRACE_MS = 4000;

/**
 * Ask whether anybody objects to publishing, and collect what comes back.
 *
 * Advisory on purpose. A listener that throws, hangs or is not there does not
 * stop a push, because a working layer that stops working when an unrelated
 * extension has a bad day is worse than one that occasionally publishes
 * something it might have been warned about.
 *
 * The wait is bounded for the same reason. Nothing is required to answer, so
 * there is no completion to wait for, only a grace period.
 */
export async function objectionsTo(
	pi: ExtensionAPI,
	intent: PublishIntent,
): Promise<readonly Objection[]> {
	const objections: Objection[] = [];
	const pending: Promise<unknown>[] = [];
	try {
		pi.events.emit(WORK_PUBLISH_CHECK, {
			intent,
			object(objection: Objection) {
				objections.push(objection);
			},
			// A listener that needs to reach a backend hands back its promise,
			// so the wait is as long as the answer takes rather than a guess.
			waitFor(work: Promise<unknown>) {
				pending.push(work);
			},
		});
	} catch {
		// A throwing listener is that listener's problem. It does not get to
		// decide whether this push happens.
		return objections;
	}
	if (pending.length > 0) {
		await Promise.race([
			Promise.allSettled(pending),
			new Promise((done) => setTimeout(done, OBJECTION_GRACE_MS)),
		]);
	}
	return objections;
}
