/**
 * A reload, from the agent asking to the new code saying it landed.
 *
 * pi gives `reload()` only to a command's context, never to a tool's,
 * and reloading under a run that is still streaming would pull the
 * tools out from under it. So the tool only asks. When the run ends the
 * request goes to `/harness reload` through pi's own prompt path, which
 * dispatches a command with a full command context; the command waits
 * for the session to be idle, points the settings at the tree when there
 * is one, reloads, and puts the settings back whatever happened.
 */

import { join, resolve } from "node:path";
import {
	type ExtensionCommandContext,
	getAgentDir,
} from "@earendil-works/pi-coding-agent";
import { hosted } from "../../lib/core/session/index.ts";
import { carryHoldsReload } from "../../lib/internal/carry/under-way.ts";
import {
	heldStoreCopy,
	inside,
	installedPackages,
	settingsHarness,
} from "../../lib/internal/fence/installed-only.ts";
import { linksMovedSince } from "../../lib/internal/reload/extension-links.ts";
import {
	checkLoad,
	describeLoad,
} from "../../lib/internal/reload/load-check.ts";
import {
	homely,
	isSwapped,
	type Loaded,
} from "../../lib/internal/reload/loaded.ts";
import {
	entryFor,
	type PackageSettings,
	packageName,
	pointEntryAt,
	type Restore,
} from "../../lib/internal/reload/settings.ts";
import {
	type ReloadRequest,
	reloadSlot,
} from "../../lib/internal/reload/slot.ts";
import { moveWaiting } from "../../lib/internal/session/move-waiting.ts";
import {
	RESTART_ASK,
	type RestartAsk,
} from "../../lib/internal/session/park.ts";
import type { StillMoment } from "../../lib/internal/session/still.ts";
import { getParentPiInstall } from "../../lib/subagent/install.ts";
import { hostReloads, reloadThroughHost } from "./hosted.ts";
import { canonical, PACKAGE_NAME } from "./lifecycle.ts";

/** What `onto` says to mean the install pi's settings name. */
export const INSTALLED = "installed";

/** How long the session must stay idle, with nothing queued, to reload. */
export const STILL_MS = 1_000;

/**
 * Wait until the session is idle and stays so with nothing queued.
 *
 * `waitForIdle` resolves the moment a run ends, and a run often does
 * not stay ended: a compaction that cut it short finishes and sends
 * the message that resumes it tens of milliseconds later. Reloading in
 * that gap pulled the tools out from under the resumed run's first
 * call. So the session has to be still for a moment, and is looked at
 * again after every wait.
 *
 * pi's word is not the only one asked. `underWay` says whether a run has
 * started since the last one settled, from the run's own events, and a
 * reload waits while it does. On 22 October six tool calls in four
 * sessions failed on a stale context after the session reloaded itself.
 * In the three read closely, the new code started 2.5 to 3.6 seconds
 * into the first reply of a run a compaction had resumed, so this wait
 * had passed while that run was streaming. Answers how many times pi
 * said still while a run was under way, which is evidence for whoever
 * looks next.
 */
export async function untilStill(
	ctx: Pick<
		ExtensionCommandContext,
		"waitForIdle" | "isIdle" | "hasPendingMessages"
	>,
	stillMs: number = STILL_MS,
	underWay: () => boolean = () => false,
): Promise<number> {
	let overruled = 0;
	for (;;) {
		await ctx.waitForIdle();
		await new Promise((done) => setTimeout(done, stillMs));
		if (!ctx.isIdle() || ctx.hasPendingMessages()) continue;
		if (!underWay()) return overruled;
		overruled += 1;
	}
}

/** What a reload writes into the still moment it takes. */
export const TAKEN_BY_RELOAD = "a reload";

/**
 * Take a compaction's still moment for a reload whose command waits
 * for the session to be still, and answer whether it did.
 *
 * That wait ends once pi has rested a second ({@link untilStill}). A
 * session nobody is at never rests one: the compaction that cuts its
 * run resumes it as it lands (lib/internal/session/still.ts). Taken,
 * the run is not resumed, so the wait ends, and the runtime the
 * reload starts reads the log and resumes it. A reload that then
 * loads nothing gives the moment back ({@link performReload}).
 */
export function takeStill(moment: StillMoment): boolean {
	const slot = reloadSlot();
	if (moment.taken !== undefined) return false;
	// Its command is at its wait, not yet loading: a moment said as the
	// reload loads, or after, is the new runtime's to hear.
	if (moment.session !== slot.waitingIn) return false;
	slot.tookStill = moment.session;
	moment.taken = TAKEN_BY_RELOAD;
	return true;
}

/** The command the request is handed to, and its argument for a reload. */
export const COMMAND = "harness";
export const RELOAD_ARG = "reload";
/** Its argument for starting the session again, in place, now. */
export const RESTART_ARG = "restart";

/** What a restart its person asked for says back. */
export const RESTARTING_NOW =
	"Starting again on this session, in place; back in a few seconds with the install as it stands.";

/**
 * Start this session again in place, now, because its person asked: the
 * one way an orchestrator its person always watches takes a new install
 * while the extension links have moved, since a reload would load their
 * extensions half from where they pointed first. The park watch still
 * refuses mid-turn, with no holder, or with a job out that can't go
 * with it (a bash call within its watch goes, carried to the pi the
 * start opens); only its person's being at the window, `PI_PARK=off`
 * and the park switch's `stay` are waived, since they chose the moment.
 * Answers whether it is starting again, and the line that says so or
 * why not.
 */
export function restartByHand(
	events: { emit(channel: string, data: unknown): void },
	session: string,
	sessionFile: string | undefined,
): { readonly restarting: boolean; readonly said: string } {
	const refused = (said: string) => ({ restarting: false, said });
	if (hosted()) return refused(HOSTED_RESTART);
	if (sessionFile === undefined) {
		return refused("Can't start again: it has no log.");
	}
	const ask: RestartAsk = { session, sessionFile, asked: true };
	events.emit(RESTART_ASK, ask);
	if (ask.restarting === true) {
		return { restarting: true, said: RESTARTING_NOW };
	}
	return refused(
		`Can't start again: ${ask.why ?? "nothing here starts it again (no park watch)"}.`,
	);
}

/** What a hosted conversation's restart says: its host owns its process. */
export const HOSTED_RESTART =
	"Can't start again here: a hosted conversation's process is its host's; reload it instead.";

/** A `~/` path made absolute; anything else resolved against `cwd`. */
function expand(path: string, cwd: string, home: string): string {
	if (path === "~") return home;
	if (path.startsWith("~/")) return resolve(home, path.slice(2));
	return resolve(cwd, path);
}

/** Whether `root` lies in a Nix store copy this account can't change. */
function inHeldStore(root: string): boolean {
	return heldStoreCopy(root) !== undefined;
}

/**
 * The tree a reload with nothing named loads again, or undefined to
 * have pi load again what it loads by itself: whatever runs now, so a
 * tree being edited is loaded again rather than dropped for the
 * install.
 *
 * Where pi's settings name no install and what runs is a store copy
 * nothing here can change, as on a room, whose pi is started with `-e`
 * on a store path, there is no install to drop it for, nothing to swap
 * and nothing to check: pi loads again what it was started with, which
 * asks for no tree. On 5 December eight room seats asked to reload so
 * were each refused for settings that name no package. A tree that can
 * be changed is still asked for by name, with no install named too:
 * settings that can't be read just now name none either, and a reload
 * that dropped the tree then would run other code than the session
 * asked for, unchecked.
 */
export function runningTree(
	running: Loaded,
	stored: (root: string) => boolean = inHeldStore,
): string | undefined {
	if (!isSwapped(running)) return undefined;
	return running.install === undefined && stored(running.root)
		? undefined
		: running.root;
}

/**
 * Whether `onto` names no tree: left out, null, empty, or the word a
 * model writes for null.
 */
export function namesNoTree(onto: string | null | undefined): boolean {
	const given = onto?.trim();
	return given === undefined || given === "" || given === "null";
}

/**
 * The tree a reload is to load, or undefined for the install.
 *
 * Left out, it is whatever runs now (`runningTree`). A null is left
 * out too,
 * as is the `"null"` pi's schema coercion makes of one: seen live, a
 * model passing `onto: null` was refused for a checkout named null.
 */
export function treeToLoad(
	onto: string | null | undefined,
	running: Loaded,
	cwd: string,
	home: string,
	stored: (root: string) => boolean = inHeldStore,
): string | undefined {
	if (namesNoTree(onto)) return runningTree(running, stored);
	const given = onto?.trim() ?? "";
	if (given === INSTALLED) return undefined;
	const tree = canonical(expand(given, cwd, home));
	if (tree === running.install) return undefined;
	if (packageName(tree) !== PACKAGE_NAME) {
		throw new Error(
			`${homely(tree)} is not a checkout of ${PACKAGE_NAME}: its package.json names ${packageName(tree) ?? "nothing"}. Pass a worktree of this package, or "${INSTALLED}".`,
		);
	}
	return tree;
}

/**
 * Why the model of a session whose commands run in `sandbox` may not
 * reload onto `tree`, or nothing. A reload runs the code it loads in
 * this pi, outside the fence, and a tree is a folder the fenced commands
 * may have written, so the model may only take the session back onto
 * the install. The person still loads a tree by starting a pi on it. A
 * reload onto the install loads what pi's settings name, which a reload
 * onto a tree that couldn't put them back leaves naming the tree, so
 * that one is refused too until they name the install again.
 */
export function fencedReloadRefusal(
	tree: string | undefined,
	sandbox: string | undefined,
	named: () => string | undefined = settingsHarness,
	root: () => string | null = installedPackages,
): string | undefined {
	if (sandbox === undefined) return undefined;
	if (tree === undefined) {
		const harness = named();
		if (harness !== undefined && inside(harness, root())) return undefined;
		return `This session's commands run in the ${sandbox} sandbox, and pi's settings load the harness from ${harness === undefined ? "nowhere" : homely(harness)}, not pi's installed packages, so a reload onto "${INSTALLED}" would run that code outside it. Point the settings' entry back at the install first.`;
	}
	return `This session's commands run in the ${sandbox} sandbox, and a reload would run ${homely(tree)}'s code outside it, where a fenced command may have written it. Reload onto "${INSTALLED}", or try the tree as a fenced command (pi -p -e <tree>).`;
}

/**
 * Ask for a reload onto `tree` (or the install), once the run ends.
 * A tree is loaded in a pi of its own first, and a tree that does not
 * load is refused here, before anything touches the settings.
 */
export async function requestReload(
	reason: string,
	tree: string | undefined,
	settings: PackageSettings,
	onProgress: (text: string) => void,
): Promise<string> {
	if (hosted()) throw new Error(HOSTED_RELOAD);
	const slot = reloadSlot();
	let checked = "";
	if (tree !== undefined) {
		if (entryFor(settings, settings.read(), PACKAGE_NAME) < 0) {
			throw new Error(
				`pi's settings name no package entry for ${PACKAGE_NAME}, so a reload cannot swap a tree in. Start pi with \`-e ${tree}\` instead.`,
			);
		}
		onProgress(`Checking that ${homely(tree)} loads`);
		const report = await checkLoad(getParentPiInstall(), tree);
		if (!report.ok) {
			throw new Error(
				`${describeLoad(report, homely(tree))}\nNothing was reloaded. Fix what failed and ask again, or reload onto "${INSTALLED}".`,
			);
		}
		checked = ` It loads in a pi of its own: ${report.commands} commands, no extension failed.`;
	}
	slot.request = { reason, by: "agent", ...(tree ? { tree } : {}) };
	slot.dispatched = false;
	const onto = tree ? ` onto ${homely(tree)}` : " onto the install";
	return [
		`Reload queued${onto}.${checked}`,
		"It runs as soon as this run ends, so end your turn now, without another call.",
		"When it lands, a message says which code runs and you carry on from there.",
		"Background commands, fleets and review rounds keep running through the reload, and their results arrive in the reloaded session.",
	].join(" ");
}

/** The request waiting for the run to end, taken for the command, or nothing. */
export function takeForDispatch(): ReloadRequest | undefined {
	const slot = reloadSlot();
	if (slot.request === undefined || slot.dispatched) return undefined;
	slot.dispatched = true;
	return slot.request;
}

/**
 * Drop a waiting request, because the person stopped the run it was
 * waiting on. One whose command already runs is left: the person typed
 * it, its command waits for the very stillness the stop brings, and
 * reads the request once the wait ends.
 */
export function callOff(): ReloadRequest | undefined {
	const slot = reloadSlot();
	const request = slot.request;
	if (request === undefined || slot.dispatched || slot.performing)
		return undefined;
	slot.request = undefined;
	return request;
}

/**
 * Why a hosted conversation whose host can't reload it is not reloaded.
 * The request slot is one per process and a tree is swapped in through
 * pi's shared settings, so a reload of its own would change what every
 * conversation in the host runs (hosted.ts asks a host that can).
 */
export const HOSTED_RELOAD =
	"Nothing was reloaded: in a host, reloading is the host's to do, and this host can't reload a conversation; this process's settings and reload state are shared by every conversation it runs.";

/**
 * Reload, from a command's context. Runs the agent's request when one
 * is waiting, and otherwise the person's: onto whatever runs now.
 */
export async function performReload(
	ctx: ExtensionCommandContext,
	running: Loaded,
	settings: PackageSettings,
	run: ReloadRun = { underWay: () => false, overruled: () => {} },
): Promise<void> {
	if (hosted()) {
		if (hostReloads()) {
			void reloadThroughHost(ctx, {
				reason: "you asked with /harness reload",
				by: "person",
			});
			return;
		}
		try {
			ctx.ui.notify(HOSTED_RELOAD, "info");
		} catch {
			// A context with no screen to say it on.
		}
		return;
	}
	const slot = reloadSlot();
	// One at a time. On 24 October the follower's command and the agent's
	// both ran: two reloads overlapped, and the runtime the first started
	// was replaced without going stale, its job host still first on the
	// bus, holding carried jobs and saying the landing every 30 seconds.
	if (slot.performing) {
		// One typed while the follower's waits for the run to be still takes
		// its place, so a move that takes the follower's back leaves this
		// one to go (5BACCAC3's F103 on #2029). The follower asks once, so
		// a second ask while its own waits is never the follower's.
		const joins = slot.request?.by === "self" && slot.reloading !== true;
		if (joins && slot.request !== undefined) {
			slot.request = {
				...slot.request,
				reason: "you asked with /harness reload",
				by: "person",
			};
		}
		try {
			ctx.ui.notify(
				joins
					? "A reload is already waiting for the session to be still; yours goes with it."
					: "A reload is already under way, so this one did nothing.",
				"info",
			);
		} catch {
			// A context with no screen to say it on.
		}
		return;
	}
	// A reload begun while a rollover switches finishes on the session
	// left behind (lib/internal/reload/slot.ts, `rolling`).
	if (slot.rolling) {
		slot.request = undefined;
		slot.dispatched = false;
		slot.dispatchedAt = undefined;
		try {
			ctx.ui.notify(
				"The session is rolling over into a fresh log, so this reload did nothing. The fresh session reloads by itself if the install moved; ask again for a tree.",
				"info",
			);
		} catch {
			// A context with no screen to say it on.
		}
		return;
	}
	slot.performing = true;
	slot.waitingIn = sessionOf(ctx);
	let reloaded = false;
	try {
		reloaded = await reloadOnce(ctx, running, settings, run);
	} finally {
		slot.performing = false;
		slot.waitingIn = undefined;
		// A moment taken and not used goes back, so the run the compaction
		// cut is resumed in the runtime that is still here.
		const took = slot.tookStill;
		slot.tookStill = undefined;
		if (took !== undefined && !reloaded) run.returned?.(took);
	}
}

/**
 * The custom message the agent is told in that a reload it asked for was
 * called off, never shown and never starting a turn.
 */
export const RELOAD_CALLED_OFF = "harness-reload-called-off";

/**
 * Why the follower's own reload was taken back after its wait: a link
 * moved onto other code meanwhile, so its next look asks for a restart.
 */
export const LINKS_MOVED_AS_IT_WAITED =
	"links moved onto other code as the reload waited";

/** What {@link performReload} reads of the session's runs, and tells. */
export interface ReloadRun {
	/** Whether a run has started since the last one settled. */
	readonly underWay: () => boolean;
	/** Told when pi said still while a run was under way. */
	readonly overruled: (times: number) => void;
	/**
	 * Tell the agent a reload it asked for was called off, since it waits
	 * for word of a landing that won't come.
	 */
	readonly toAgent?: (text: string) => void;
	/**
	 * Told why the follower's own reload was taken back after its wait,
	 * for the session's log, since the follower's entry before it said a
	 * reload was coming.
	 */
	readonly tookBack?: (reason: string, data: Record<string, unknown>) => void;
	/**
	 * Told the session whose still moment a reload took and then loaded
	 * nothing, so the run that moment kept waiting is resumed.
	 */
	readonly returned?: (session: string) => void;
}

/** The session's id, or nothing from a context gone stale, which throws. */
function sessionOf(ctx: ExtensionCommandContext): string | undefined {
	try {
		return ctx.sessionManager?.getSessionId?.();
	} catch {
		// Stale, it has no session to hold a carry for.
		return undefined;
	}
}

/** The reload {@link performReload} runs, once nothing else is. */
async function reloadOnce(
	ctx: ExtensionCommandContext,
	running: Loaded,
	settings: PackageSettings,
	run: ReloadRun,
): Promise<boolean> {
	const slot = reloadSlot();
	const tree = runningTree(running);
	// Set before the wait, so the new runtime knows this one will say
	// how it went and does not say it twice.
	slot.request ??= {
		reason: "you asked with /harness reload",
		by: "person",
		...(tree ? { tree } : {}),
	};
	const overruled = await untilStill(ctx, STILL_MS, run.underWay);
	if (overruled > 0) run.overruled(overruled);
	// Asked after the wait, since a carry may start during it. Only the
	// follower's own reload is asked again once the carry lets go
	// (follow.ts); the agent's is told it was called off, and the
	// person's is said on screen.
	const session = sessionOf(ctx);
	const carried = session === undefined ? undefined : carryHoldsReload(session);
	if (carried !== undefined) {
		const calledOff = slot.request;
		slot.request = undefined;
		slot.dispatched = false;
		const said = `Did not reload: ${carried}.`;
		try {
			ctx.ui.notify(said, "warning");
		} catch {
			// A context with no screen to say it on.
		}
		if (calledOff.by === "agent") {
			run.toAgent?.(
				`${said} Nothing was reloaded; ask again if this session is still here once the carry has ended.`,
			);
		}
		return false;
	}
	// The follower's own reload waits out a move taken during the wait,
	// as it waits out one it saw (follow.ts): going now would stop the
	// move unwritten. Taken back quietly, the follower asks again once the
	// move lets go; a person's or the agent's goes, and the move carries
	// over it.
	if (
		session !== undefined &&
		slot.request.by === "self" &&
		moveWaiting(session) !== undefined
	) {
		slot.request = undefined;
		slot.dispatched = false;
		slot.dispatchedAt = undefined;
		return false;
	}
	// Links that moved onto other code since this pi started, read after
	// the wait, which can be long: a switch or a collection meanwhile can
	// move a link the follower found made again onto the same code.
	const moved = linksMovedSince(
		join(getAgentDir(), "extensions"),
		performance.timeOrigin,
	);
	// The follower asks its own reload only where none moved so; one that
	// did meanwhile is taken back quietly, and its next look asks the
	// session's holder to start it again (follow.ts).
	if (slot.request.by === "self" && moved.length > 0) {
		slot.request = undefined;
		slot.dispatched = false;
		slot.dispatchedAt = undefined;
		run.tookBack?.(LINKS_MOVED_AS_IT_WAITED, { moved });
		return false;
	}
	// Read after the wait: the session's own request says what came in,
	// and more can come in while it waits.
	const request: ReloadRequest = slot.request;
	// Asked for by a person or the agent, it reloads anyway, but says
	// what it can't load afresh. A link made again onto the same code
	// isn't said: what lies within it loads the same either way.
	if (moved.length > 0) {
		ctx.ui.notify(
			`Extension links moved since this pi started (${moved.join(", ")}), and a reload still loads them through their first targets. Start the session again to load them afresh.`,
			"warning",
		);
	}
	let restore: Restore | undefined;
	if (request.tree !== undefined) {
		try {
			restore = await pointEntryAt(settings, PACKAGE_NAME, request.tree);
		} catch (error) {
			slot.request = undefined;
			slot.dispatched = false;
			ctx.ui.notify(
				`Did not reload: ${error instanceof Error ? error.message : String(error)}`,
				"error",
			);
			return false;
		}
	}
	slot.landed = undefined;
	slot.waitingIn = undefined;
	slot.reloading = true;
	let restored: boolean | undefined;
	try {
		await ctx.reload();
	} finally {
		slot.reloading = false;
		if (restore) {
			try {
				restored = await restore();
			} catch {
				// Unwritten is as bad as changed: the settings may still name the tree.
				restored = false;
			}
		}
		// Left by the new runtime if it came up; this context is stale now,
		// so it is the only voice the reload has.
		const landed = reloadSlot().landed;
		slot.request = undefined;
		slot.dispatched = false;
		landed?.({ ...request, ...(restored === undefined ? {} : { restored }) });
	}
	return true;
}
