/**
 * The host program as a unit starts it: the host's own pi loaded from
 * PI_PACKAGE_DIR and refused unless it carries every host patch, pi's
 * InteractiveMode as each conversation's screen, H1's engine over the
 * host's ownership, and the renewing gateway key, all run by runHost.
 * The engine pins the host's pi for every hosted subagent.
 * A pi runs only with PI_HOST_PROOF naming the proof that `pnpm
 * test:host` passed on its runtime, as scripts/host-prove.ts writes it.
 * What a restart can't fix (the command line, the realm, the proof, the
 * pi install)
 * is judged before anything is held or listens, and refused as such, so
 * systemd stops restarting a host that would only be refused again.
 */

import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import type { RolledCode } from "../../lib/core/session/host.ts";
import { packageConfigPath, stateDir } from "../../lib/internal/paths.ts";
import { keepViewerClosed } from "../../lib/internal/quest/reopening/closed-viewers.ts";
import { sayLoaded } from "../../lib/internal/reload/said.ts";
import {
	collectedPss,
	createEngine,
	HOST_READS,
	type HostEngine,
	type HostPiModules,
	keyVariablesOf,
	lackingSeams,
	loadHostPi,
	warmSessions,
} from "../engine/index.ts";
import { startProfiler } from "../screen/start-profile.ts";
import { CHILD_FLAG, hostKey, hostRealm } from "./address.ts";
import {
	type ChildHost,
	childHost,
	childSlotPlaces,
	type Ending,
	scrubSystemd,
} from "./child.ts";
import { childPolicyFile, watchedChildPolicy } from "./child-policy.ts";
import { systemdUnits } from "./child-units.ts";
import { gatewayKey } from "./gateway-key.ts";
import { hostProof } from "./proof.ts";
import { followWhatStarts } from "./restart.ts";
import { hostRoot } from "./rollout.ts";
import { type HostRun, hostKind, reportToJournal, runHost } from "./run.ts";
import { hostSettings, variablesSaid } from "./settings.ts";
import { isSpareSlot, type SpareEnd, spareUntilTaken } from "./spare.ts";
import { rollChildWhenStale } from "./stale-child.ts";
import { noticingInput } from "./viewer.ts";
import {
	installMovesFrom,
	installStepsBackFrom,
	rolledCodeFrom,
} from "./what-starts.ts";

/**
 * The exit status of a host refused for its configuration, EX_CONFIG from
 * sysexits.h. A unit names it in RestartPreventExitStatus, so a host whose
 * pi lacks a patch waits for a fix rather than restarting every few seconds.
 */
export const EXIT_MISCONFIGURED = 78;

/** The folder, in a host's own state folder, keeping its screens' start profiles. */
const STARTS = "starts";

/**
 * The exit status of a host launchd runs that stopped to be started on
 * what it would start now, EX_TEMPFAIL from sysexits.h: launchd starts a
 * job again only once it fails, and this failure is the host's own ask.
 */
export const EXIT_TO_RESTART = 75;

/**
 * Variables the host process needs and no conversation should see:
 * systemd's notify, watchdog and socket hand-over, which a tool's child
 * would otherwise answer for the host, and the host's own pi install,
 * which would point an ordinary pi a tool starts at the patched one, and
 * the unit's stop limit and launchd's Label for its job, which a pi-host a
 * tool starts would take as its own.
 * The allocator's tuning, GLIBC_TUNABLES, is the host's too: a unit sets
 * a fixed trim threshold so a long-lived conversation hands freed memory
 * back, and a fixed threshold turns off glibc's dynamic mmap threshold,
 * which the builds and tests a command starts are better off keeping.
 * The runtime's own tools and the viewers' terminal (HOST_READS) are
 * kept from them too: code in the host still reads them, but a newer pi
 * a command starts runs its own tools, as its PATH finds them, and
 * judges its own terminal.
 */
const HOST_ONLY = [
	"NOTIFY_SOCKET",
	"WATCHDOG_PID",
	"WATCHDOG_USEC",
	"LISTEN_FDS",
	"LISTEN_PID",
	"LISTEN_FDNAMES",
	"PI_PACKAGE_DIR",
	"PI_HOST_PROOF",
	"PI_HOST_STOP_USEC",
	"GLIBC_TUNABLES",
	"XPC_SERVICE_NAME",
] as const;

/**
 * What pi's terminal library should take every hosted screen's terminal
 * to be. A viewer is admitted only as kitty, but pi-tui judges the
 * terminal from process.env, where a host has no KITTY_WINDOW_ID, and
 * keeps its first answer for the whole process: the theme asks first, as
 * it starts. A unit that sets one of these keeps its own value.
 */
const VIEWER_TERMINAL = {
	PI_IMAGE_PROTOCOL: "kitty",
	PI_TRUE_COLOR: "1",
	PI_HYPERLINKS: "1",
} as const;

/** A host refused for what it was given, which no restart changes. */
export class HostMisconfigured extends Error {
	constructor(cause: unknown) {
		super(cause instanceof Error ? cause.message : String(cause), { cause });
		this.name = "HostMisconfigured";
	}
}

/** What the host program is started with. */
export interface HostProgramOptions {
	/** The command line after the program: the host's kind. */
	readonly argv: readonly string[];
	/**
	 * The environment the unit gave the process, process.env itself when
	 * run: the viewers' terminal is named in it before the theme starts.
	 */
	readonly env: NodeJS.ProcessEnv;
	/** Where errors go; the journal by default. */
	readonly report?: (error: unknown) => void;
}

/** The host's pi install, as an absolute PI_PACKAGE_DIR names it. */
export function hostPackageDir(env: NodeJS.ProcessEnv): string {
	const dir = env.PI_PACKAGE_DIR;
	if (!(dir && isAbsolute(dir))) {
		throw new Error(
			"PI_PACKAGE_DIR must name the host's pi install as an absolute path",
		);
	}
	return dir;
}

/**
 * Name the viewers' kitty terminal in the host's environment where the
 * unit names none, so the theme and every conversation after it draw
 * for the terminal a viewer is.
 */
export function nameViewerTerminal(env: NodeJS.ProcessEnv): void {
	for (const [name, value] of Object.entries(VIEWER_TERMINAL))
		env[name] ??= value;
}

/** The environment every conversation starts from: the host's, less what only the host may see. */
export function conversationBase(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	const base = { ...env };
	for (const name of [...HOST_ONLY, ...HOST_READS]) delete base[name];
	return base;
}

/**
 * A conversation's own variables, laid over the realm's: how the session
 * it continues ran its commands (the fence, the spawner), which the
 * asker hands on, since the host's own environment sets neither. The
 * protocol lets through only those variables, each a plain word.
 */
export function conversationLaunch(request: {
	readonly env?: Readonly<Record<string, string>> | undefined;
}): Readonly<Record<string, string>> {
	return request.env ?? {};
}

/**
 * Say in the install's `loaded` folder that this process runs the
 * harness at `root`, as each pi says at its load, so pi-packages keeps
 * the version the host's own code runs from, and every version retired
 * since the host started, before any conversation has loaded one. An
 * attended host with none open said nothing on 11 November (K7's audit,
 * gap 21), so two install moves could remove the code it ran. Answers
 * the file, or nothing for a root outside an install, such as a tree.
 * Nothing takes it back: pi-packages removes it once the process ends.
 */
export function sayHostRuns(
	root: string = hostRoot(),
	pid: number = process.pid,
): string | undefined {
	return sayLoaded(root, undefined, pid);
}

/**
 * Start the host: judge its configuration, then serve until a stop
 * signal. A configuration refused rejects with HostMisconfigured before
 * anything is held, named or listening.
 */
export async function startHostProgram(
	options: HostProgramOptions,
): Promise<ProgramRun> {
	const { argv, env } = options;
	const report = options.report ?? reportToJournal;
	const configured = await configuration(options);
	const configPath = packageConfigPath(env);
	const settings = await hostSettings(report, configPath);
	// Once, in the journal: the names the host goes by, so a host on no
	// setting says what its conversations go without before one asks.
	report(
		variablesSaid(settings, keyVariablesOf(settings.keyVariables), configPath),
	);
	// A runtime built before a wanted seam still hosts; the host says what it goes without.
	if (configured.lacking) report(configured.lacking);
	sayHostRuns();
	nameViewerTerminal(env);
	configured.startTheme();
	// The screens import pi's terminal library, which binds to the host's
	// pi, so they load only once that pi is judged whole: a refused one is
	// said as a refusal, not as a module that can't be found.
	const { hostScreens, hostedModeOf } = await import("../screen/screens.ts");
	const { hostedAskerOf } = await import("../screen/startup-ask.ts");
	const { child } = configured;
	const screens = hostScreens({
		...(child
			? {
					viewers: (id: string, count: number) => child.life.viewers(id, count),
				}
			: {}),
		// So the next boot's restore offers no window the person closed. Told
		// within the conversation, so the mark goes in its realm's folder.
		closed: (id: string, closed: boolean) => {
			keepViewerClosed(id, closed).catch((error: unknown) =>
				report(
					new Error(
						`pi-host: couldn't keep whether ${id}'s window was closed`,
						{
							cause: error,
						},
					),
				),
			);
		},
		create: hostedModeOf(configured.interactiveMode),
		ask: hostedAskerOf(
			configured.startupQuestions.selector,
			configured.startupQuestions.mainScreen,
		),
		report,
		said: report,
		// Shared by the realm's hosts of a kind, children too, so a child's
		// one start is profiled only when none of theirs was lately.
		profile: startProfiler({
			folder: join(
				stateDir("host-service"),
				child
					? hostKey(child.slot.realm, child.slot.kind)
					: hostKey(hostRealm(env), hostKind(argv)),
				STARTS,
			),
		}),
	});
	let engine: HostEngine | undefined;
	let rollable: { roll(code?: RolledCode): void } | undefined;
	const run = await runHost({
		argv,
		env,
		report,
		keyVariables: settings.keyVariables,
		...(child ? { child: { slot: child.slot, life: child.life } } : {}),
		engine: async (host) => {
			const engineDir = join(stateDir("host-engine"), host.key);
			child?.hosts(host);
			rollable = host;
			engine = await createEngine({
				packageDir: configured.packageDir,
				stateDir: engineDir,
				...(child
					? {
							oneConversation: {
								keptIn: () => join(engineDir, child.conversation()),
							},
						}
					: {}),
				host,
				env: conversationBase(env),
				conversationEnv: (_conversation, request) =>
					conversationLaunch(request),
				key: gatewayKey({ env, keyVariables: settings.keyVariables }),
				screens: screens.screens,
				collectWhenQuiet: settings.collectWhenQuiet,
				...(settings.launchSettingsVariable
					? { launchSettingsVariable: settings.launchSettingsVariable }
					: {}),
				report,
			});
			return engine;
		},
		// A viewer's key or resize holds the quiet collection off for a while.
		viewer: () => noticingInput(screens.viewer, () => engine?.viewed()),
		// A conversation a window views parks as an attended one would.
		viewed: (id) => screens.viewed(id),
		// One a window views rolls only once its screen rests, as a restart waits.
		rests: (id) => screens.rests(id),
		// Each moves to a process of its own only as its key's policy file says.
		children: {
			units: systemdUnits,
			policy: (key) => watchedChildPolicy(childPolicyFile(key), report),
		},
		// One conversation's throw ends only it, never the host's other conversations.
		faults: process,
		contain: (sessionId, error) => screens.faulted(sessionId, error),
		// Loaded only as it runs, since it reads the quests the start never needs.
		keepsStanding: async (say) => {
			const { keepStandingHere } = await import("./keep-standing.ts");
			await keepStandingHere({ env, say });
		},
	});
	// A child is started fresh for each conversation, on whatever its
	// supervisor runs then: it never restarts itself, but once its
	// install's host code moves on, its conversation parks at its next
	// quiet moment, so its next wake starts a fresh child on current code.
	if (child) {
		rollChildWhenStale({
			version: hostRoot(),
			// A step back to an older version, as off a bad release, rolls at once.
			back: installStepsBackFrom(hostRoot()),
			// Named in the conversation's log as it parks, so its next pi tells it.
			code: rolledCodeFrom(hostRoot()),
			host: () => rollable,
			stopped: run.stopped,
			report,
		});
		return { ...run, ending: child.life.ending, restarts: () => false };
	}
	// The host's own code and pi move only as it restarts, so it restarts
	// itself once either would differ and nobody would notice.
	const { exitToRestart, restarts } = restartingByExit(run, report);
	const unfollow = await followWhatStarts({
		serving: run.serving,
		exitToRestart,
		// runHost answers only once its engine is made.
		background: () => engine?.background() ?? 0,
		holding: () => engine?.holding() ?? [],
		// Background work can put a gap off for hours, and a drain held every
		// wake meanwhile: on 17 November 13 parked sessions sat on theirs.
		waitsForGap: (waiting) => {
			const woken = engine?.letWakesThrough(waiting);
			if (woken !== undefined)
				report(
					`Restart past its ceiling: the drain lets wakes through from now, staying for a gap; ${woken} held until now woken`,
				);
		},
		// A pressed heap's wait for a moment with no turn found none on 20
		// November, as wakes kept starting turns, so it drains the host.
		drain: (on) => {
			if (!engine?.drain) throw new Error("This host can't drain");
			const heavy = engine.drain(on);
			// Unlike a drain by hand, the heap's restart waits on no heavy run.
			if (on && heavy.length > 0)
				report(
					`The heap's drain leaves heavy runs going, which its restart won't wait for: ${heavy.join("; ")}`,
				);
		},
		draining: () => engine?.drains?.(),
		resting: () => screens.resting(),
		report,
	}).catch((error: unknown) => {
		report(error);
		return () => undefined;
	});
	run.stopped.then(unfollow, unfollow);
	return { ...run, restarts };
}

/**
 * How a launchd job's host restarts itself: it stops as a stop signal
 * would, answering once parked, and exits for launchd to start it again.
 * A stop signal, even one come while it parks to restart, keeps it down,
 * and the journal says so, since its viewers were told it restarts. The
 * program's caller reports a failed stop.
 */
export function restartingByExit(
	run: Pick<HostRun, "stop" | "signalled">,
	report: (said: string) => void,
): {
	readonly exitToRestart: () => Promise<void>;
	readonly restarts: () => boolean;
} {
	let asked = false;
	return {
		exitToRestart: async () => {
			asked = true;
			await run.stop();
			if (run.signalled())
				report(
					"A stop signal came while the host stopped to restart, so it stays down",
				);
		},
		restarts: () => asked && !run.signalled(),
	};
}

/**
 * How a host process exits once it stopped: 1 when its conversation
 * failed, EXIT_TO_RESTART when it stopped to be started again, and 0
 * otherwise, which launchd and systemd leave down.
 */
export function exitStatusOf(run: {
	readonly failed: boolean;
	readonly restarts: boolean;
}): number {
	if (run.failed) return 1;
	return run.restarts ? EXIT_TO_RESTART : 0;
}

/** A host process as it runs, and for a child, why it ends. */
export interface ProgramRun extends HostRun {
	/** A child's ending, as its watch's last line says it; none for a host. */
	readonly ending?: Promise<Ending>;
	/**
	 * Whether the host stopped to be started again, which it asks of
	 * launchd by exiting EXIT_TO_RESTART; never for a child. Required, so
	 * a program that forgets it fails to compile rather than leaving a
	 * Mac's host down after every restart.
	 */
	readonly restarts: () => boolean;
}

/** Everything a restart can't change, judged before the host starts. */
async function configuration(options: HostProgramOptions): Promise<{
	/**
	 * The child, its slot read and systemd's variables taken out before
	 * anything else reads the environment; none for a realm-kind host.
	 */
	child: ChildHost | undefined;
	packageDir: string;
	interactiveMode: unknown;
	startupQuestions: StartupQuestions;
	startTheme: () => void;
	/** What the host's pi goes without, said at start; none when it lacks no wanted seam. */
	lacking: string | undefined;
}> {
	try {
		const child = childArgv(options.argv)
			? childHost(options.env, hostRoot(), options.report ?? reportToJournal)
			: undefined;
		if (!child) {
			hostKind(options.argv);
			hostRealm(options.env);
		}
		const packageDir = hostPackageDir(options.env);
		hostProof(options.env, packageDir);
		const pi = await loadHostPi(packageDir);
		return {
			child,
			packageDir,
			interactiveMode: pi.modules.codingAgent.InteractiveMode,
			startupQuestions: startupQuestions(pi.modules),
			startTheme: themeStarter(pi.modules.codingAgent, homedir()),
			lacking:
				pi.lacking.length > 0
					? lackingSeams(packageDir, pi.lacking)
					: undefined,
		};
	} catch (error) {
		throw new HostMisconfigured(error);
	}
}

/**
 * For a child started as a warm spare, its warm and its wait until a
 * take names what it starts as, or until it leaves; none for any other
 * start, which goes straight on. A slot or environment refused here is
 * refused as the host's configuration is, before anything is loaded.
 */
export async function spareFirst(options: {
	readonly argv: readonly string[];
	readonly env: NodeJS.ProcessEnv;
	readonly say: (line: string) => void;
}): Promise<SpareEnd | undefined> {
	let places: ReturnType<typeof childSlotPlaces>;
	let packageDir: string;
	try {
		if (!childArgv(options.argv)) return undefined;
		scrubSystemd(options.env);
		places = childSlotPlaces(options.env);
		if (!isSpareSlot(places.slotFile)) return undefined;
		packageDir = hostPackageDir(options.env);
		hostProof(options.env, packageDir);
	} catch (error) {
		throw new HostMisconfigured(error);
	}
	const { slotFile, folder } = places;
	return await spareUntilTaken({
		slotFile,
		// A folder of its own with nothing in it, so no project's settings or trust are read.
		warm: async () => {
			const cwd = join(folder, "warm");
			await mkdir(cwd, { recursive: true });
			const pi = await loadHostPi(packageDir);
			await warmSessions(pi.modules, cwd);
		},
		moved: installMovesFrom(hostRoot()),
		version: hostRoot(),
		size: collectedPss,
		report: options.say,
	});
}

/** Whether the command line starts a child, refusing anything after its flag. */
function childArgv(argv: readonly string[]): boolean {
	if (argv[0] !== CHILD_FLAG) return false;
	if (argv.length > 1) throw new Error(`Usage: pi-host ${CHILD_FLAG}`);
	return true;
}

/** What pi's CLI draws its startup questions with, as the host's pi exports them. */
export interface StartupQuestions {
	/** pi's ExtensionSelectorComponent. */
	readonly selector: unknown;
	/** pi-tui's TuiMainScreen, which the selector is drawn in. */
	readonly mainScreen: unknown;
}

/**
 * The selector pi's CLI asks its startup questions with (whether to trust
 * a project folder) and the main-screen TUI it draws in, which a hosted
 * screen shows the same way. A pi lacking either is refused.
 */
export function startupQuestions(
	modules: Pick<HostPiModules, "codingAgent" | "tui">,
): StartupQuestions {
	const selector = modules.codingAgent.ExtensionSelectorComponent;
	if (typeof selector !== "function")
		throw new Error("The host's pi lacks ExtensionSelectorComponent");
	const mainScreen = modules.tui.TuiMainScreen;
	if (typeof mainScreen !== "function")
		throw new Error("The host's pi-tui lacks TuiMainScreen");
	return { selector, mainScreen };
}

/**
 * What starts pi's theme as pi's own main does before any screen: the
 * one the person's settings name, read from pi's agent folder, without
 * the watcher. Every hosted screen draws with it, and InteractiveMode
 * fails without one. A pi lacking what this needs is refused.
 */
export function themeStarter(
	codingAgent: Readonly<Record<string, unknown>>,
	cwd: string,
): () => void {
	const { initTheme, SettingsManager, getAgentDir } = codingAgent;
	const create =
		typeof SettingsManager === "function"
			? Reflect.get(SettingsManager, "create")
			: undefined;
	if (
		!(
			typeof initTheme === "function" &&
			typeof create === "function" &&
			typeof getAgentDir === "function"
		)
	) {
		throw new Error(
			"The host's pi lacks initTheme, SettingsManager or getAgentDir",
		);
	}
	return () => {
		const settings: unknown = Reflect.apply(create, SettingsManager, [
			cwd,
			Reflect.apply(getAgentDir, undefined, []),
		]);
		const getTheme =
			typeof settings === "object" && settings !== null
				? Reflect.get(settings, "getTheme")
				: undefined;
		const theme: unknown =
			typeof getTheme === "function"
				? Reflect.apply(getTheme, settings, [])
				: undefined;
		Reflect.apply(initTheme, undefined, [
			typeof theme === "string" ? theme : undefined,
			false,
		]);
	};
}
