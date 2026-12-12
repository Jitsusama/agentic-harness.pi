/**
 * The `spawn-*` verbs that open a quest a new session, in a terminal
 * tab, pane or window here, on a host, or held on another machine.
 * Which sessions a quest counts as its own is session-membership.ts's.
 *
 * Long because one spawn chooses among every road in order (a host's
 * hold, a held start, a restart settled here, a host, a window), and
 * each road's choice reads what the ones before it decided; the roads
 * themselves live in spawn-held.ts and spawn-host.ts.
 */

import { homedir, hostname } from "node:os";
import { resolve } from "node:path";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { FolderBudget } from "../../../lib/budget/host.ts";
import { sessionEnv } from "../../../lib/core/session/index.ts";
import {
	type DeclaredFence,
	declarationSaid,
	declarationSettled,
	type FenceDeclaration,
	isDeclaredFence,
} from "../../../lib/internal/fence/fence-declaration.ts";
import { declaredSandbox } from "../../../lib/internal/fence/fence-lifted.ts";
import { STAGE_VARIABLE } from "../../../lib/internal/fence/fence-stage.ts";
import { discoverQuests } from "../../../lib/internal/quest/discovery/discovery.ts";
import { appendJourneyByPath } from "../../../lib/internal/quest/documents/append-journey.ts";
import {
	ancestorTreesOf,
	type CwdSource,
	describeCwdSource,
	pickResumeSession,
	reopenedCwd,
	resolveSpawnCwd,
} from "../../../lib/internal/quest/reopening/reopen.ts";
import {
	SESSION_MARK,
	type Settled,
	settleHere,
} from "../../../lib/internal/quest/reopening/reopen-in-place.ts";
import {
	openInSessionsKitty,
	sessionsKittyRuns,
} from "../../../lib/internal/quest/reopening/sessions-kitty.ts";
import {
	FIRST_WORDS_VARIABLE,
	leaveFirstWords,
	spawnedWords,
} from "../../../lib/internal/quest/sessions/first-words.ts";
import { deriveLiveness } from "../../../lib/internal/quest/sessions/session-liveness.ts";
import {
	strictReadsNothingIn,
	unfencedFolder,
} from "../../../lib/internal/sandbox/unfenced-folder.ts";
import { hostHold } from "../../../lib/internal/session/host-holds.ts";
import { uuidv7 } from "../../../lib/internal/session/uuidv7.ts";
import { runsAsAsked } from "../../../lib/mesh/node.ts";
import { startFromARoom, withRoomsRoad } from "../../../lib/mesh/rooms-road.ts";
import {
	limitSaid,
	unaskedLimit,
} from "../../../lib/orchestration/unasked-limits.ts";
import {
	describePlan,
	type OpenedTerminal,
	openTerminal,
} from "../../../lib/terminal/index.ts";
import { offerReopen } from "../first-turn-watch.ts";
import { buildSessionSnapshot } from "../liveness.ts";
import { getQuestEntry } from "../lookup.ts";
import { startedOn } from "../sessions/started-on.ts";
import type { QuestState } from "../state.ts";
import { terminalOptions } from "../terminal.ts";
import { trustPromptNote, trustPromptWaits } from "../trust-prompt.ts";
import {
	handedPlaceFor,
	presencesHere,
	windowPlaceFor,
} from "../window-place.ts";
import { defaultWorkspaceRoot, strictFolderOf } from "../workspace.ts";
import { nameBudgetFromFolder, namedBy } from "./budget.ts";
import { needsOf } from "./needs.ts";
import {
	currentSessionId,
	ok,
	type QuestResult,
	type QuestToolParams,
	refuse,
} from "./shared.ts";
import {
	carryingModel,
	namingSession,
	resolveSpawnCommand,
	resumeMessage,
} from "./spawn-command.ts";
import {
	agentCommand,
	askAgents,
	askingCellOf,
	type HeldSpawnOutcome,
	isThisMachine,
	type LeftIdle,
	machineByDefault,
	machineFor,
	spawnHeld,
	startsPi,
	swappedAgents,
	swapsAgent,
	whatReopens,
} from "./spawn-held.ts";
import { hostTargetOf, reachedInHost, spawnByHost } from "./spawn-host.ts";
import {
	launcherOpens,
	launcherSession,
	resumedBy,
	sessionResumedBy,
	spawnedByLauncher,
} from "./spawn-launcher.ts";
import { modelWords, spawnModelOf } from "./spawn-model.ts";
import {
	claimRunning,
	insideSandbox,
	placementFence,
	refusedAway,
	refusedInside,
	runsPi,
	spawnFence,
	spawnFenced,
	stagedById,
	stagedSpawn,
} from "./spawn-stage.ts";

/** What a spawn settled on its way, for its answer to say. */
interface SpawnSaid {
	budget?: FolderBudget;
	fence?: FenceDeclaration;
	handed?: DeclaredFence;
	/** An idle session left unreopened, since the spawn starts fresh. */
	leftIdle?: LeftIdle;
	/** Whether it only planned, so what it left is said as what it would. */
	planned?: boolean;
	/** The model the spawn named, as its answer says it. */
	model?: string;
	/** The sentence of its note limiting a verdict the person never set. */
	limit?: string;
	/** Where no cloud machine took it: why, as it shows, and the machine it fell to. */
	noCloud?: { readonly why: string; readonly machine: string };
	/** The cloud machine the node chose for a spawn that named nothing. */
	cloud?: string;
}

/**
 * Give a quest a session of its own, first naming the budget its folder
 * draws on when nothing above it names one, so the session starts on
 * it; the answer opens by saying so, and says the fence it declared.
 */
export async function spawn(
	state: QuestState,
	ctx: ExtensionContext,
	params: QuestToolParams,
	signing?: Signing,
): Promise<QuestResult> {
	const said: SpawnSaid = {};
	const result = withLimit(
		withPlaced(
			withModel(
				withLeftIdle(
					withFence(
						await spawnNaming(state, ctx, params, said, signing),
						said.fence,
						said.handed,
					),
					said.leftIdle,
					said.planned === true,
				),
				said.model,
			),
			said,
			said.planned === true || params.dryRun === true,
		),
		said.limit,
		said.planned === true || params.dryRun === true,
	);
	if (!said.budget) return result;
	// Refused once it was named, the quest keeps it, and is told so.
	if (!result.ok) {
		return {
			...result,
			guidance: `${result.guidance} The quest was still named for budget ${said.budget.name}, which ${namedBy(said.budget)} says its folder's work draws on; \`quest budget\` names another.`,
		};
	}
	return {
		...result,
		message: `Budget ${said.budget.name} named, which ${namedBy(said.budget)} says its folder's work draws on. ${result.message}`,
		details: { ...result.details, budget: said.budget.name },
	};
}

/**
 * A pi host's refusal of a spawn whose held start failed first, saying
 * that failure after the host's own words.
 */
function thenTheHost(result: QuestResult, failed: string): QuestResult {
	return result.ok
		? result
		: {
				...result,
				guidance: `${result.guidance} ${failed}, and its pi host couldn't take it either.`,
			};
}

/** How an answer says a session was reached where it already runs. */
const REACHED: ReadonlySet<string> = new Set(["hosted", "running", "woken"]);

/**
 * A spawn's answer saying the fence it runs in, which it told the node
 * where it asked one, and the sandbox it was `handed` where that claims
 * more. A host too old for the stage's token or a declared fence's
 * mark took it without, so the claim settles to what that runs.
 */
export function withFence(
	result: QuestResult,
	asked: FenceDeclaration | undefined,
	handed: DeclaredFence | undefined,
): QuestResult {
	if (!result.ok || !asked) return result;
	// A session only reached, where a host or a holder already runs it,
	// was started by nothing, so the spawner's sandbox went nowhere.
	const how = String(result.details?.how);
	if (handed && REACHED.has(how)) {
		const said =
			how === "woken"
				? `Its holder starts it again as it was started, so this session's ${handed} sandbox was handed to nothing.`
				: `Nothing was started, so this session's ${handed} sandbox was handed to nothing: the session runs as it was started.`;
		return { ...result, message: `${result.message} ${said}` };
	}
	// An adopt may carry a stricter sandbox than the one handed: its
	// record's strict wins, and the answer names what it carried.
	const adopted = result.details?.sandbox;
	const carried = handed && isDeclaredFence(adopted) ? adopted : handed;
	const unstaged = result.details?.unstaged === true;
	const unmarked = result.details?.unmarked === true;
	const fence =
		unstaged || unmarked
			? declarationSettled(asked, {
					staged: !unstaged,
					carried: true,
					reopens: false,
					pi: true,
					kept: !unmarked,
				})
			: asked;
	return {
		...result,
		message: `${result.message} ${declarationSaid(fence, carried)}`,
		details: { ...result.details, fence },
	};
}

/** A spawn's answer saying the model it named, when it named one. */
function withModel(
	result: QuestResult,
	model: string | undefined,
): QuestResult {
	if (!result.ok || model === undefined) return result;
	return { ...result, message: `${result.message} ${model}` };
}

/**
 * A spawn's answer saying where the node placed one that named neither
 * a machine nor a need, and why: the cloud machine it chose, since the
 * caller asked for none and reads where its session went; or that none
 * took it, with why as it shows and the machine it fell to. A `planned`
 * one says what would happen, since nothing started.
 */
function withPlaced(
	result: QuestResult,
	said: Pick<SpawnSaid, "cloud" | "noCloud">,
	planned: boolean,
): QuestResult {
	if (!result.ok) return result;
	const { cloud, noCloud } = said;
	const fell = planned
		? `No cloud machine would take it (${noCloud?.why}), so it would start as plain work on ${noCloud?.machine}.`
		: `No cloud machine took it (${noCloud?.why}), so it starts as plain work on ${noCloud?.machine}.`;
	const placed =
		noCloud !== undefined
			? fell
			: cloud !== undefined
				? `The node chose ${cloud} for cloud, which a spawn naming neither a machine nor a need asks for.`
				: undefined;
	return placed === undefined
		? result
		: { ...result, message: `${result.message} ${placed}` };
}

/**
 * A spawn's answer saying the limit its note put on a verdict that the
 * person never set, for the spawner to mend: the session starts all the
 * same, since a start refused over one sentence costs the person a turn.
 * It says where the note went: with the session started, nowhere on a
 * dry run or where a session was only reached, and, where the start
 * failed, with it if it still lands.
 */
function withLimit(
	result: QuestResult,
	limit: string | undefined,
	planned: boolean,
): QuestResult {
	if (limit === undefined) return result;
	if (!result.ok) {
		return {
			...result,
			guidance: `${result.guidance} Its note ${limitSaid(limit, "failed")}`,
		};
	}
	const nowhere = planned || REACHED.has(String(result.details?.how));
	const said = limitSaid(limit, nowhere ? "nowhere" : "started");
	return { ...result, message: `${result.message} Its note ${said}` };
}

/**
 * A spawn's answer saying the idle session it left as it was, so the
 * history it holds is not lost from sight when the start went fresh.
 */
function withLeftIdle(
	result: QuestResult,
	leftIdle: LeftIdle | undefined,
	planned: boolean,
): QuestResult {
	if (!result.ok || leftIdle === undefined) return result;
	const here = hostname().split(".")[0];
	// Pi finds a session by id only among the logs of the folder it starts
	// in, so the way back names the folder when the record has it.
	const back = leftIdle.cwd
		? `\`cd ${leftIdle.cwd} && pi --session ${leftIdle.id}\``
		: `\`pi --session ${leftIdle.id}\`, from the folder it ran in,`;
	const left = planned
		? `It would start fresh there, leaving the quest's idle session ${leftIdle.id} unreopened on ${here}`
		: `It started fresh there, leaving the quest's idle session ${leftIdle.id} unreopened on ${here}`;
	return {
		...result,
		message: `${result.message} ${left}; ${back} on ${here} reopens it.`,
		details: { ...result.details, leftIdle: leftIdle.id },
	};
}

/** The address a session signs with on the mesh, where one is known. */
type Signing = (session: string) => string | undefined;

async function spawnNaming(
	state: QuestState,
	ctx: ExtensionContext,
	params: QuestToolParams,
	said: SpawnSaid,
	signing?: Signing,
): Promise<QuestResult> {
	// A suffixed verb names its layout; a bare spawn leaves it to the
	// terminal settings unless the call gives one.
	const suffix = params.action.startsWith("spawn-")
		? params.action.slice("spawn-".length)
		: undefined;
	const asked = params.layout ?? suffix;
	// A host target is explicit and goes alone, so a clash is refused
	// before anything else is read.
	const target = hostTargetOf(params);
	if (!target.ok) return refuse(target.refusal);
	// A model the new pi can't start on is refused now, since one started
	// on it exits at once and the spawn would answer for a dead session.
	const runsOn = spawnModelOf(params, ctx.modelRegistry, {
		...(ctx.model
			? { model: { provider: ctx.model.provider, id: ctx.model.id } }
			: {}),
		...(ctx.thinkingLevel ? { thinkingLevel: ctx.thinkingLevel } : {}),
	});
	if (!runsOn.ok) return refuse(runsOn.refusal);
	if (runsOn.said) said.model = runsOn.said;
	// A note is the spawner's order to the new session, so it says whose
	// limit it puts on a verdict, as a pivot does (unasked-limits.ts).
	const unasked = params.note ? unaskedLimit(params.note) : undefined;
	if (unasked !== undefined) said.limit = unasked;
	// An explicit `id:` lets the agent open a tab for
	// another quest without touching its own loaded state.
	// We resolve through discovery so a typo fails fast.
	const targetId = params.id ?? state.questId ?? undefined;
	if (!targetId) {
		return refuse("Load a quest first, or pass an explicit `id`.");
	}
	const entry = getQuestEntry(state, targetId);
	if (!entry) {
		return refuse(`No quest with id "${targetId}".`);
	}
	const questIdForSpawn = entry.doc.frontMatter.id;
	const fm = entry.doc.frontMatter;

	// The folder: a quest's tree, a recent session's cwd, a tree's repo,
	// its ancestors' repo (never their trees), this session's repo, then
	// home, never the quest store; a path that's gone falls to the next.
	const now = new Date();
	const snapshot = await buildSessionSnapshot(fm.sessions, { now });
	const sessions = fm.sessions.map((s) => deriveLiveness(s, snapshot));
	const { index } = discoverQuests(state.questsRoot);
	const resolved = resolveSpawnCwd({
		questDir: entry.dir,
		store: state.questsRoot,
		trees: fm.trees ?? [],
		sessions,
		ancestors: ancestorTreesOf(
			fm.parent ?? undefined,
			(id) => index.quests.get(id)?.doc.frontMatter,
		),
		...(ctx.cwd ? { spawner: ctx.cwd } : {}),
	});
	const given = params.cwd?.trim();
	let cwd = given || resolved.cwd;
	// What chose it, as the answer says it: the call's own cwd wins.
	let cwdSource: CwdSource | "given" = given ? "given" : resolved.source;
	let chosenBy = given
		? "the folder the call named"
		: describeCwdSource(resolved.source);
	// The session to resume, not the spawning one: a live one, else the
	// newest idle; several live start a fresh pi and say the choice.
	const currentId = currentSessionId(ctx, undefined);
	// The cell that asks is the one this session signs as, which only
	// the mesh knows; where none answers, what it would sign with alone.
	const askingCell =
		(currentId ? signing?.(currentId) : undefined) ??
		askingCellOf(state.questId, currentId);
	// History stays on its machine, so a session elsewhere starts fresh.
	// A machine or needs the call names replace the quest's needs.
	const named = params.machine?.trim() || undefined;
	// The fence it tells the node it runs in: the call's, else the quest's,
	// else what it runs.
	const parent = sessionEnv(ctx).snapshot();
	// A session in a sandbox starts nothing outside one: pi alone, which
	// is handed the sandbox below.
	const inside = insideSandbox(parent);
	const outside = refusedInside(inside, params.command);
	if (outside !== undefined) return refuse(outside);
	const declared = spawnFence({
		fence: params.fence,
		quest: fm._extra?.fence,
		parent,
	});
	if (!declared.ok) return refuse(declared.refusal);
	let fence = declared.declaration;
	// A named model starts a fresh pi: a session reopened, adopted, woken or
	// reached keeps the model it was started on, and the answer would name
	// one it doesn't run.
	const reopenable = pickResumeSession(
		sessions.filter((s) => s.id !== currentId),
	);
	const resumable = said.model === undefined ? reopenable : undefined;
	const passedOver = said.model === undefined ? undefined : reopenable;
	if (passedOver && "id" in passedOver)
		said.model = `${said.model} It starts afresh rather than reopening ${passedOver.id}, which keeps the model it was started on.`;
	// The realm's agents, asked once before it is placed, since one that
	// runs no pi may be where it lands: the claim told the node, and the
	// command it starts, both follow the one answer.
	const realmAgents = params.command?.trim() ? undefined : await askAgents();
	// A model the spawn named is pi's to run; an agent started in pi's
	// place would drop it. Refused before it is placed, so nothing is
	// counted, staged or named for a spawn that never opens: on the machine
	// it names, else on any the realm could place it on.
	const swappedHere =
		said.model === undefined ? "" : swappedAgents(realmAgents, named);
	if (swappedHere)
		return refuse(
			named === undefined
				? `This realm starts ${swappedHere} for its sessions in pi's place, so it can't run the model named; name a machine that runs pi. Nothing was opened.`
				: `${named} starts ${swappedHere} for its sessions in pi's place, so it can't run the model named. Nothing was opened.`,
		);
	const agentsHere = async () => realmAgents;
	const reopen = whatReopens(resumable, sessions, (resumes) =>
		placementFence(fence, {
			command: params.command,
			resumes,
			swapped: swapsAgent(realmAgents),
		}),
	);
	const placementClaim = reopen.claim;
	const chosen = await machineFor(
		named,
		named !== undefined || params.needs !== undefined
			? (params.needs ?? [])
			: needsOf(fm),
		undefined,
		placementClaim,
	);
	// A room's node is never reached to place it, so where the placing is
	// refused there the refusal ends with the call that starts a cell
	// from a room; never for a session taken up again.
	if (!chosen.ok) {
		return refuse(
			withRoomsRoad(chosen.refusal, parent, {
				takesUp: reopen.holds,
				...(named !== undefined && !isThisMachine(named)
					? { machine: named }
					: {}),
			}),
		);
	}
	const { needs } = chosen;
	// Naming neither, it goes where the node places work, held as its cell
	// even here, unless it resumes a live session or reopens an idle one
	// here, which is settled first.
	const placedByNode =
		chosen.machine === undefined &&
		needs.length === 0 &&
		!reopen.holds &&
		!target.kind?.trim() &&
		!params.command?.trim();
	const machine = await machineByDefault(chosen.machine, needs, {
		resumes: reopen.holds,
		reopens: reopen.leaves(false) !== undefined,
		...(target.kind ? { host: target.kind } : {}),
		...(params.command ? { command: params.command } : {}),
		...(params.dryRun ? { dryRun: true } : {}),
		fence: placementClaim,
		noCloud: (why, machine) => {
			said.noCloud = { why, machine };
		},
		// From inside a sandbox only the quest this pi was started on is
		// given away (refusedAway, below), so a cloud machine it can't
		// give this one to is no machine for it.
		cloudRefuses: (chosen) =>
			isThisMachine(chosen) ||
			refusedAway(inside, {
				questId: questIdForSpawn,
				started: startedOn(ctx),
				away: chosen,
			}) === undefined
				? undefined
				: `the node chose ${chosen}, and from inside this session's sandbox a spawn gives another machine only the quest it was started on`,
	});
	if (
		placedByNode &&
		machine !== undefined &&
		said.noCloud === undefined &&
		reopen.leaves(false) === undefined
	)
		said.cloud = machine;
	const landsHere = machine === undefined || isThisMachine(machine);
	// A named model was found among this machine's providers, not the
	// one it lands on, so the answer says so rather than vouching for it
	// there; a dry run hands nothing on.
	if (said.model !== undefined && params.model?.trim() && !landsHere) {
		const handed = params.dryRun ? "would be handed on" : "was handed on";
		said.model = `${said.model} It was checked against this machine's providers only, and ${handed} to ${machine} unchecked, so a pi there without it exits at once.`;
	}
	const resume = reopen.reopens(landsHere);
	const leftIdle = reopen.leaves(landsHere);
	// A command of the caller's own reopens nothing, so it leaves nothing.
	if (leftIdle !== undefined && !params.command?.trim()) {
		said.leftIdle = leftIdle;
		if (params.dryRun) said.planned = true;
	}
	// A session a host holds is reached through that host, never opened
	// again here or adopted by another, which would give its log a second
	// writer. A command of the caller's own resumes nothing.
	const resuming =
		resume && "id" in resume && !params.command?.trim() ? resume.id : undefined;
	const hold = resuming ? await hostHold(resuming) : undefined;
	if (resuming && hold)
		return reachedInHost(resuming, hold, {
			...(params.dryRun ? { dryRun: true } : {}),
		});
	// The machine it starts held on, the one named or placed. A restart
	// landing here is settled first rather than started beside itself
	// (restartsHere, below), and its claim is none as any reopen's is.
	const heldOn = machine;
	// From inside a sandbox only the quest this pi was started on is
	// given away: the one it has loaded is its own to move.
	const away = refusedAway(inside, {
		questId: questIdForSpawn,
		started: startedOn(ctx),
		away: landsHere ? undefined : machine,
	});
	if (away !== undefined) return refuse(away);
	// Named before the session starts, so it starts drawing on it, once
	// where it runs is settled: a reopen runs where its session ran, below.
	// Only for this machine: its providers know its folders, not another's.
	if (!params.dryRun && (machine === undefined || isThisMachine(machine))) {
		const reopening = reopenedCwd({
			command: resolveSpawnCommand(params.command, resume).command,
			sessions,
			questDir: entry.dir,
			store: state.questsRoot,
		});
		const taken = await nameBudgetFromFolder(
			state,
			questIdForSpawn,
			entry.dir,
			reopening ?? cwd,
		);
		if (taken) said.budget = taken;
	}
	const here = machine ?? hostname().split(".")[0] ?? "";
	const picked =
		resume && "id" in resume
			? sessions.find((s) => s.id === resume.id)
			: undefined;
	const { command: asks, dryRun } = params; // a reopen isn't staged
	const stage = { questId: questIdForSpawn, resuming, command: asks, dryRun };
	const staged = stagedSpawn(stage);
	const started = spawnFenced(
		fence,
		{
			...stage,
			listed: staged !== undefined,
			held: heldOn !== undefined,
			here: machine === undefined || isThisMachine(machine),
		},
		process.platform,
		inside,
	);
	fence = started.claim;
	said.fence = fence;
	const { sandbox } = started;
	if (sandbox) said.handed = sandbox;
	// Strict neither runs a command nor lets pi read in home, nor in a
	// folder lying in or holding what the fence hides, so a strict pi here
	// whose folder nobody named opens in its quest's workspace instead of
	// one where it could do nothing. A checkout strict only won't run in is
	// kept, since there it still reads the code and its AGENTS.md.
	const home = homedir();
	const strictFolder =
		sandbox === "strict" &&
		!given &&
		landsHere &&
		runsPi(params.command) &&
		strictReadsNothingIn(cwd, home)
			? strictFolderOf(defaultWorkspaceRoot(), questIdForSpawn, !params.dryRun)
			: undefined;
	if (strictFolder && unfencedFolder(strictFolder, home) === undefined) {
		chosenBy = `${describeCwdSource("strict")}, not ${cwd}, where strict reads nothing`;
		cwd = strictFolder;
		cwdSource = "strict";
	}
	const carried = {
		...(staged ? { [STAGE_VARIABLE]: staged } : {}),
		...declaredSandbox(sandbox),
	};
	// The host the call names, or for a plain spawn the one spawnHost says;
	// asked again, not held here, when a held start falls back (council
	// 000053, B), so the fallback goes where a spawn with no node would.
	const askHost = (heldHere: boolean) =>
		spawnByHost({
			...(target.kind ? { asked: target.kind } : {}),
			params,
			...(machine !== undefined && !isThisMachine(machine)
				? { elsewhere: machine }
				: {}),
			...(heldHere ? { heldHere: true } : {}),
			agent: () => agentCommand("pi", here, agentsHere),
			spawn: {
				questId: questIdForSpawn,
				cwd,
				chosenBy,
				...(params.note !== undefined ? { note: params.note } : {}),
				...(picked ? { resume: picked } : {}),
				...(runsOn.model ? { model: runsOn.model } : {}),
				...(runsOn.thinkingLevel
					? { thinkingLevel: runsOn.thinkingLevel }
					: {}),
				env: sessionEnv(ctx).snapshot(),
				...(Object.keys(carried).length > 0 ? { carried } : {}),
				...(inside ? { inside } : {}),
				...(params.dryRun ? { dryRun: true } : {}),
			},
		});
	const spawned = resolveSpawnCommand(params.command, resume);
	// A restart landing here is settled rather than started held, so it
	// never sets spawnHost aside as a held start does, however its machine
	// was chosen: a quest's own needs can place a plain spawn's resume
	// here (council 000083, A, over 000065's C).
	const restartAsked =
		spawned.resumedSessionId ??
		resumedBy(spawned.command)?.id ??
		sessionResumedBy(spawned.command);
	// A restart replaces the session's window rather than adding one: one
	// a holder runs is left, one held parked is woken in its own window,
	// and a dead one's windows are closed first. It is settled before any
	// host is asked, since a host that adopted a log a holder still runs
	// would give it a second writer (council 000096, A). A command of the
	// caller's own that resumes in another form is a restart too (council
	// 000024, C). One held on another machine is that machine's to settle.
	if (
		restartAsked &&
		!params.dryRun &&
		(machine === undefined || isThisMachine(machine))
	) {
		const settled = await settleHere([restartAsked]);
		const held = settledAnswer(settled, restartAsked, cwd, spawned.command);
		if (held) return held;
	}
	const byHost = await askHost(
		heldOn !== undefined && isThisMachine(heldOn) && restartAsked === undefined,
	);
	if ("result" in byHost) return byHost.result;
	const settingNote = byHost.terminalNote;
	const { resumedSessionId } = spawned;
	// A reopen starts where its session ran, since pi finds a session by
	// id only among the logs of the folder it starts in, even over a
	// folder the call named: on 14 November two of WJATIN's four reopens
	// were opened in a folder their logs weren't under, so neither pi
	// found its session and their first words were never taken.
	const reopenedIn = reopenedCwd({
		command: spawned.command,
		sessions,
		questDir: entry.dir,
		store: state.questsRoot,
	});
	if (reopenedIn) {
		const overruled = given && resolve(given) !== resolve(reopenedIn);
		cwd = reopenedIn;
		cwdSource = "reopened";
		chosenBy = overruled
			? `${describeCwdSource("reopened")}, not ${given}, where pi would find no session to reopen`
			: describeCwdSource("reopened");
	}
	// A realm whose node declares another command for its agent sessions,
	// as Joel's personal one declares pi-claude, starts that instead.
	const spawnsPi = !params.command?.trim();
	const agents = spawnsPi
		? await agentCommand(spawned.command, here, agentsHere)
		: spawned.command;
	fence = claimRunning(fence, spawned.command, agents);
	said.fence = fence;
	// The pi it starts runs on the model the spawn named, else the asking
	// session's, pi named by its path included. Another agent a realm
	// declares keeps its own, since its models aren't this one's.
	const command =
		spawnsPi && runsAsAsked(spawned.command, agents)
			? carryingModel(agents, modelWords(runsOn))
			: agents;
	// A pi that will stop at the folder-trust prompt is said so at once;
	// one held on another machine is that machine's to judge.
	const trustWaits =
		startsPi(command) &&
		(machine === undefined || isThisMachine(machine)) &&
		trustPromptWaits(cwd, command);
	// Every answer ends with what holds it up and, under spawnHost, why it
	// opened in a terminal rather than the host.
	const trustPrompt = trustWaits ? trustPromptNote(cwd) : "";
	let trustNote = `${trustPrompt}${settingNote}`;
	const trusting = trustWaits ? { trustWaits: cwd } : {};

	// The new pi loads this quest at session_start, which names it; a
	// resumed one restores its own, so the variable only covers a fresh pi.
	const env: Record<string, string> = {
		QUEST_WORKFLOW_AUTOLOAD_ID: questIdForSpawn,
	};
	// What the new session is told first, so it sets to work on its quest
	// by itself rather than waiting to be poked (P9R1KI [76e6439f]). A pi
	// the caller starts its own way is told too, since `pi --model ...`
	// left CF3ZG0 untold for 44 minutes on 11-03; any other command is
	// left as it is.
	// A reopened session's log already has its start, so its words say
	// they resumed it rather than started it.
	const reopens =
		(resumedSessionId ?? resumedBy(spawned.command)?.id) !== undefined;
	const firstWords =
		(spawnsPi || startsPi(spawned.command)) && !params.dryRun
			? spawnedWords(questIdForSpawn, params.note, reopens)
			: undefined;
	const leftUnder = (key: string): string | undefined => {
		if (!firstWords) return undefined;
		try {
			leaveFirstWords(key, firstWords);
			return key;
		} catch {
			// The session still starts, only without being told to carry on.
			return undefined;
		}
	};
	const read = await terminalOptions(
		{
			...(params.terminal ? { terminal: params.terminal } : {}),
			...(params.nesting ? { nesting: params.nesting } : {}),
			...(asked ? { layout: asked } : {}),
			...(params.dryRun ? { dryRun: true } : {}),
		},
		{ questId: questIdForSpawn, cwd },
	);
	if (!read.ok) return refuse(read.refusal);
	const heldAnswer = (
		held: Extract<HeldSpawnOutcome, { ok: true }>,
		token: string | undefined,
	) => {
		const heldCommand = held.named?.command ?? command;
		const sessionId = held.named?.sessionId;
		const resumed = held.planned
			? undefined
			: params.command?.trim()
				? undefined
				: resumeMessage(resume, sessions, now);
		const said = resumed ? `${held.message} ${resumed}` : held.message;
		return ok(`${said}${trustNote}`, {
			...held.details,
			...(token && !held.planned ? { firstWordsKey: token } : {}),
			...trusting,
			cwd,
			command: heldCommand,
			...(sessionId && !held.planned ? { sessionId } : {}),
			resumedSessionId,
			autoloadQuestId: questIdForSpawn,
		});
	};
	// A restart, settled above before any host was asked; landing here,
	// however placed, it is never started held beside itself.
	const restarting =
		resumedSessionId ?? resumedBy(command)?.id ?? sessionResumedBy(command);
	const restartsHere =
		restarting !== undefined && machine !== undefined && isThisMachine(machine);
	// The held start's failure, once a window replaces it, so a window that
	// fails to open says both (council 000065, B).
	let heldFailed: string | undefined;
	/** A window's failure, after the held start's it replaced. */
	// A room has no terminal for a window, so a plain spawn's failure
	// there ends with the call that starts a cell from a room.
	const windowFailed = (err: unknown) =>
		refuse(
			withRoomsRoad(
				`Spawn failed: ${(err as Error).message}${heldFailed ? `. ${heldFailed}, and no window could open in its place.` : ""}`,
				parent,
				{ takesUp: restarting !== undefined },
			),
		);
	if (heldOn !== undefined && !restartsHere) {
		// Words left on this machine reach only a session held here; one
		// elsewhere carries them in its start, and opens no window.
		const local = isThisMachine(heldOn);
		const token = local ? leftUnder(uuidv7()) : undefined;
		// A fresh pi of the spawn's own starts under its start's own name, so
		// its holder names the session, a later restart settles it rather
		// than starting a second pi on its log (council 000126, A), and a
		// re-ask stays like the start it repeats (council 000052, A). A
		// command of the caller's own, or another agent, keeps its own.
		const names =
			spawnsPi &&
			runsAsAsked(spawned.command, agents) &&
			restarting === undefined;
		const held = await spawnHeld({
			machine: heldOn,
			needs,
			fence,
			...(sandbox ? { sandbox } : {}),
			...(staged && local ? { stage: staged } : {}),
			command,
			...(names
				? { namesSession: (id: string) => namingSession(command, id) }
				: {}),
			...(restarting !== undefined ? { resumes: restarting } : {}),
			cwd,
			cwdSource,
			home: homedir(),
			questId: questIdForSpawn,
			...(token ? { firstWords: token } : {}),
			...(!local && firstWords ? { firstText: firstWords } : {}),
			...(askingCell !== undefined ? { madeBy: askingCell } : {}),
			journal: (line) => appendJourneyByPath(entry.dir, line),
			...(read.layout ? { layout: read.layout } : {}),
			options: read.options,
		});
		if (held.ok) return heldAnswer(held, token);
		// Only a start placed here that no node was reached to ask, under a
		// name no earlier start may land as, opens a window in its place:
		// one that may still land would be a second pi, and a node's own
		// refusal, such as no seat being free, is its ruling to keep.
		if (!(held.noNodeAsked && local && placedByNode)) {
			// Council 000024, D: a start the node placed rests on its node,
			// so the refusal names the spawns that go as they say instead,
			// but never while the start may still land, when another way of
			// starting it would be a second pi (council 000053, A).
			// A room runs no pi host to name instead, so where no node was
			// reached there the refusal ends with the call that starts a cell
			// from a room (Joel, 11 December).
			// It names the machine asked for where that is another, and is
			// left unsaid for a session started again, which is no new cell.
			const road =
				held.noNodeAsked && restarting === undefined
					? startFromARoom(parent, local ? undefined : heldOn)
					: undefined;
			if (road !== undefined) return refuse(`${held.refusal} ${road}`);
			return refuse(
				placedByNode && !held.mayStillStart
					? `${held.refusal} To start it without the node, name host attended or background, which this machine's pi host holds, or a command of its own, which opens as it says.`
					: held.refusal,
			);
		}
		// Said either way, so a fallback never reads as the start it
		// replaced (council 000144, B).
		const failed = `The node placed it here, but its held start failed (${held.refusal.replace(/\.$/, "")})`;
		const instead = await askHost(false);
		if ("result" in instead) {
			const { result } = instead;
			return result.ok
				? {
						...result,
						message: `${result.message} ${failed}, so its pi host took it instead.`,
					}
				: // A host that refused too says so after the held start's own
					// failure, which is never lost (council 000017, C).
					thenTheHost(result, failed);
		}
		trustNote = ` ${failed}, so it opened in a window instead.${trustPrompt}${instead.terminalNote}`;
		heldFailed = failed;
	}
	// A kitty window of plain pi is the launcher's to open, so one placer
	// orders every pi window on the screen; it opens here when it doesn't
	// answer.
	const asking = currentSessionId(ctx, undefined);
	const forLauncher = launcherSession({
		command,
		cwd,
		questId: questIdForSpawn,
		named: Boolean(params.terminal?.trim() || asked || params.nesting?.trim()),
		sandboxed: sandbox !== undefined,
		...(asking ? { fromSessionId: asking } : {}),
		place: handedPlaceFor(questIdForSpawn, index),
	});
	// The launcher carries only the session's id through, so its words are
	// left under that; a window opened here names the same key in its
	// environment, which also covers the launcher not answering.
	const token = leftUnder(forLauncher?.id ?? uuidv7());
	if (token) env[FIRST_WORDS_VARIABLE] = token;
	if (staged) env[STAGE_VARIABLE] = staged;
	Object.assign(env, declaredSandbox(sandbox));
	if (staged && forLauncher?.fresh) stagedById(forLauncher.id, stage);
	// The command is typed into a login shell the terminal opens, so the
	// person's startup files put the right pi on PATH; handed to the
	// terminal directly it would run without them.
	const request = {
		...(read.layout ? { layout: read.layout } : {}),
		command,
		cwd,
		env,
		// Its window closes with its pi, sits with its orchestrator's, and
		// says whose it was.
		endsWithCommand: spawnsPi || startsPi(spawned.command),
		window: windowPlaceFor(
			questIdForSpawn,
			cwd,
			index,
			presencesHere(),
			restarting,
		),
		...(restarting ? { marks: { [SESSION_MARK]: restarting } } : {}),
	};
	const resumeNote = params.command?.trim()
		? undefined
		: resumeMessage(resume, sessions, now);
	const handed =
		forLauncher && !params.dryRun
			? await spawnedByLauncher(forLauncher, request, read.options)
			: "unasked";
	// Where the launcher would have opened it: in the desktop's sessions
	// kitty, where every pi window on this machine belongs, else as the
	// settings say.
	const openHere = async (): Promise<string> => {
		if (handed !== "unasked" && sessionsKittyRuns()) {
			return openInSessionsKitty({ command, cwd, env });
		}
		const opened = await openTerminal(request, read.options);
		return `a ${opened.plan.layout} in ${cwd} through ${describePlan(opened.plan)}`;
	};
	if (forLauncher && (handed === "taken" || handed === "unanswered")) {
		const what = forLauncher.fresh
			? `a new session, ${forLauncher.id}, which loads ${questIdForSpawn} as it starts`
			: `session ${forLauncher.id}, which brings back its own quest`;
		// The launcher's window can die where one opened from here lives:
		// from 11-10 04:27 its holder ran pi without the PATH the work's
		// wrapper fetches its key by, and every session it started exited.
		if (token) offerReopen(token, openHere);
		const late =
			handed === "unanswered"
				? " Its shell was too busy to answer, but it still holds the call, so the window opens once it gets to it, and none was opened here."
				: "";
		return ok(
			`Handed ${what}, to the desktop's launcher, which opens it in a kitty window in ${cwd} (${chosenBy}), back where it sat or else beside where you are.${late} Should its pi start and then end without taking its first words, this session opens it again itself.${resolved.healed ? " A recorded path was missing; healed to this one." : ""}${resumeNote ? ` ${resumeNote}` : ""}${trustNote}`,
			{
				how: "launcher",
				...(handed === "unanswered" ? { unanswered: true } : {}),
				sessionId: forLauncher.id,
				...(token ? { firstWordsKey: token } : {}),
				...trusting,
				fresh: forLauncher.fresh === true,
				layout: "window",
				cwd,
				cwdSource,
				healed: resolved.healed ?? false,
				command,
				resumedSessionId,
				autoloadQuestId: questIdForSpawn,
			},
		);
	}
	if (handed === "untaken" && sessionsKittyRuns()) {
		let where: string;
		try {
			where = await openInSessionsKitty({ command, cwd, env });
		} catch (err) {
			return windowFailed(err);
		}
		return ok(
			`Spawned ${where} (${chosenBy}), since the desktop's launcher didn't take it.${resolved.healed ? " A recorded path was missing; healed to this one." : ""}${resumeNote ? ` ${resumeNote}` : ""}${startsPi(command) ? ` The new session will load ${questIdForSpawn}.` : ""}${trustNote}`,
			{
				...trusting,
				how: "sessions-kitty",
				layout: "window",
				cwd,
				cwdSource,
				healed: resolved.healed ?? false,
				command,
				resumedSessionId,
				autoloadQuestId: questIdForSpawn,
				...(token ? { firstWordsKey: token } : {}),
			},
		);
	}
	let opened: OpenedTerminal;
	try {
		opened = await openTerminal(request, read.options);
	} catch (err) {
		return windowFailed(err);
	}
	const { plan } = opened;
	const layout = plan.layout;
	const used = describePlan(plan);
	const noted = opened.notes.map((note) => ` Note: ${note}.`).join("");
	if (opened.how === "planned") {
		const first =
			forLauncher && launcherOpens(plan)
				? " Run for real, it goes first to the desktop's launcher, which opens that window itself, and opens as planned only when the launcher doesn't answer."
				: "";
		return ok(
			`Would spawn a ${layout} in ${cwd} (${chosenBy}) through ${used}, running: ${command}.${noted}${first}${trustNote}`,
			{
				plan,
				cwd,
				cwdSource,
				command,
				autoloadQuestId: questIdForSpawn,
				...trusting,
			},
		);
	}

	let message = `Spawned a ${layout} in ${cwd} (${chosenBy}) through ${used}.${noted}`;
	if (resolved.healed) {
		message += " A recorded path was missing; healed to this one.";
	}
	// Only narrate resume when the spawn used pi's default command;
	// an explicit command overrides the resume decision, so the
	// idle/live/ambiguous note would not describe what actually ran.
	if (resumeNote) message += ` ${resumeNote}`;
	// The quest it will load: a pi's autoload wins over its own history in
	// resolveStartup, and the quest exists; a non-pi command loads none.
	if (startsPi(command)) {
		message += ` The new session will load ${questIdForSpawn}; the spawn autoload wins over its own history.`;
	}
	message += trustNote;
	return ok(message, {
		...trusting,
		driver: plan.terminal,
		tier: plan.tier,
		how: opened.how,
		...(opened.handle ? { handle: opened.handle } : {}),
		layout,
		cwd,
		cwdSource,
		healed: resolved.healed ?? false,
		command,
		resumedSessionId,
		autoloadQuestId: questIdForSpawn,
		...(token ? { firstWordsKey: token } : {}),
	});
}

/**
 * The answer for a restart its settling found running or held already,
 * by a host or a holder, so nothing more is opened on its log; none for
 * one to reopen, whose dead windows the settling closed.
 */
function settledAnswer(
	settled: Settled,
	session: string,
	cwd: string,
	command: string,
): QuestResult | undefined {
	const hosting = settled.hosted.find((one) => one.session === session);
	if (hosting) return reachedInHost(session, hosting.hold);
	if (settled.running.includes(session))
		return ok(
			`Session ${session} is already running under its holder, so nothing was opened.`,
			{ how: "running", sessionId: session, cwd, command },
		);
	if (settled.woken.includes(session))
		return ok(
			`Woke session ${session} in its own window, where its holder kept it parked.`,
			{ how: "woken", sessionId: session, cwd, command },
		);
	if (settled.parked.includes(session))
		return refuse(
			`Session ${session} is held parked, and its holder can't be woken from here; a key in its window wakes it. Nothing was opened, since a second pi on one log would split it.`,
		);
	return undefined;
}
