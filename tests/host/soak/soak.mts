// The soak: a week's turns through one host, then the same turns through plain pi, and what each side's memory, latency and records say.
/**
 * Run on a lent builder, never on a laptop someone uses (README.md says
 * how). Each conversation's turns are typed through viewers that attach
 * for a visit of a few turns and leave, a second one joining every third
 * visit, and include reads, bash, background bash jobs and long answers,
 * and a person's own moves: a steer typed while the turn works, an
 * Escape that aborts one, and `/compact` with a focus. The provider
 * holds a steer's or an abort's answer until the steer is pending or the
 * abort has cut it, on either side, so both land mid-turn the same way.
 * Each conversation's first key waits a seeded draw within one median
 * turn at the pace, on either side, so they start as a person comes to
 * them rather than in the same instant.
 * At each checkpoint every conversation stops: the host is weighed awake,
 * the park switch names them all, the host is weighed once they have
 * parked, and each is woken again, by a window, by the mesh or by the
 * next key typed, in turn; with --burst every one is woken by a window
 * at the same moment instead, as a host's conversations wake together
 * after a switch, and the host is weighed again once all have. With
 * --restart, once the turns are done every conversation parks, the host
 * restarts on the same state, and the fresh host is timed to its socket
 * answering and to every conversation woken by a window at once. With
 * --restart-mid, every conversation's first turn after the middle
 * checkpoint is held mid-answer while the host restarts as systemd
 * restarts it, and the fresh host is timed to its socket and to each
 * cut-off turn answered, as durable carries them on; those turns are
 * named in the report and left out of its latency. With --reload-wave,
 * the hosted side links its extensions from an install of two copies of
 * this tree, and three quarters through the checkpoints the install moves
 * to the second, a host of its own warms jiti's cache for it as
 * pi-packages warms every pi's before it moves an install, and every
 * awake conversation is reloaded through its host in turn, as the follower reloads them, each reload timed to its
 * screen saying it reloaded and weighed for the most its host's loop ran
 * late meanwhile; the reloads' own notes to the model, which plain pi
 * never writes, are left out of the records compared. Then plain pi takes
 * the same turns, one RPC process a conversation, all at once as the
 * host's were.
 *
 * A live host keeps jiti's cache of the harness's transpiled files warm
 * in its TMPDIR from one start to the next, and a sealed home starts
 * with none, so each side's first start would pay a one-off transpile
 * that no live start does: K7's 10-way rerun found open 0 taking 13.6 to
 * 33.9 s, 86 to 88% of it in babel. So each side warms the cache first,
 * a host in a seal of its own opening one conversation and one plain pi
 * in plain's seal, and the report says those starts apart as the cold
 * open, outside the opening's figures and the bar. --cold leaves the
 * cache cold, as before.
 *
 *   node tests/host/soak/soak.mts --turns 120,40,40,... [--checkpoints 8]
 *     [--no-park] [--burst] [--restart] [--restart-mid] [--reload-wave]
 *     [--profile] [--cold]
 *     [--answer-ms P50[,P90]] [--tool-ms P50[,P90]] [--rounds P50[,P90]]
 *     [--out DIR]
 *
 * With --profile each side's node writes a CPU profile, and the report
 * says where each side's time went. Without a pace the model answers at
 * once and every side runs as fast as it can; --answer-ms has each answer
 * take a time drawn through those percentiles, streamed in pieces, and
 * --tool-ms has each bash command run that long, and --rounds has each
 * turn work through that many rounds of tool calls, as a real week's
 * sessions do. The report says the pace it ran at.
 *
 * It needs a pi with the host's patches, as test:host does
 * (PI_HOST_RUNTIME), and prints the report as one JSON line after
 * `soak report:`, writing it to DIR/report.json too. A lender can drop a
 * run of hours before its end, so what the report would hold is said as
 * it is known: each weighing and the hosted turns' latency so far at each
 * checkpoint, the hosted side's latency and time spent once it is done,
 * and each plain conversation's latency as it ends.
 *
 * Long because it is one run's script: its phases share the host they
 * swap at a restart, the viewers they type through and the holds they
 * arm on the provider, and what is pure (the turns, the pace, the
 * report) already lives beside it.
 */
import {
	appendFileSync,
	closeSync,
	cpSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	openSync,
	readdirSync,
	readFileSync,
	readSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { PARK_WOKE } from "../../../extensions/park-workflow/woke.ts";
import { PROSE_CLASSIFIER_ENV } from "../../../lib/classifier/jev.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import { LOADED_MESSAGE } from "../../../lib/internal/reload/loaded.ts";
import { askWake } from "../../../lib/internal/session/park.ts";
import { type Folders, folders } from "../end-to-end/support/folders.ts";
import {
	hostPackageDir,
	hostPiMissing,
} from "../end-to-end/support/host-pi.ts";
import { moveTo, version } from "../end-to-end/support/install.ts";
import {
	type ScreenHost,
	startScreenHost,
	type Weight,
} from "../end-to-end/support/screen-host.ts";
import { type Seal, seal } from "../end-to-end/support/seal.ts";
import { attach, type Viewer } from "../end-to-end/support/viewer.ts";
import { type RpcEvent, rpcClient } from "../parity/rpc-client.ts";
import { missingFault } from "./extensions.ts";
import { pairKeys, plainKeys } from "./keys.ts";
import {
	LONGEST_MS,
	MOST_ROUNDS,
	medianTurnMs,
	paceOf,
	staggerOf,
} from "./pace.ts";
import { parityOf } from "./parity.ts";
import {
	type PlainProcess,
	plainProcessesOf,
	type Rollup,
	rollupOf,
} from "./processes.ts";
import {
	longestLived,
	type Pinned,
	timeSpent,
	timeSpentWithin,
} from "./profile.ts";
import {
	type WaveFigures,
	type WaveReload,
	waveCheckpoint,
	waveOf,
} from "./reload-wave.ts";
import {
	barOf,
	entriesOf,
	growthOf,
	latencies,
	pairedCost,
	pairSteps,
	type ScreenSplit,
	type SlowKey,
	type Spread,
	screenSplit,
	showsTag,
	slowKeys,
	slowSteps,
	spreadOf,
	stepCostOf,
	stepsOf,
	type Typed,
	turnRecords,
	turnTimes,
} from "./report.ts";
import {
	JOB_SAYS,
	type PassOn,
	type SoakProvider,
	soakProvider,
	textOf,
} from "./soak-provider.ts";
import {
	passOn,
	proxyBaseOf,
	type Refusal,
	shapeOf,
	usageOf,
} from "./soak-real.ts";
import {
	acknowledged,
	checkpointsOf,
	focusOf,
	steerOf,
	type Turn,
	type TurnKind,
	turnsOf,
	visitsOf,
} from "./turns.ts";

/** How long one turn may take on a loaded builder, every extension loaded. */
const TURN_MS = 120_000;
/** A key slower than this to reach its log is named, the bar a held loop is held to. */
const SLOW_KEY_MS = 1000;
/** How many of the slowest keys the report names. */
const MOST_SLOW_KEYS = 20;
/** How many of the costliest rounds and tools the report names. */
const MOST_SLOW_STEPS = 10;
/** park-workflow's two minutes for a named session, its minute between looks, and room for load. */
const PARK_MS = 4 * 60_000;
/** How often a parked host is weighed again while it still holds a session. */
const REWEIGH_EVERY_MS = 5_000;
/** How long a viewer may take to draw its first frame. */
const DRAWN_MS = 30_000;
/** What pi's screen says once a reload has landed in it. */
const RELOADED = /Reloaded keybindings/;
/** How often a viewer's frames are looked through for a prompt just typed. */
const SHOWN_LOOK_MS = 5;
/** How long past a turn's going idle its answer may take to be drawn. */
const DRAWN_AFTER_IDLE_MS = 5_000;
/** How often a turn's end is looked for in its log. */
const LOOK_EVERY_MS = 100;
/** A run with more faults than this stops, as its turns no longer say anything. */
const MOST_FAULTS = 20;
/** How much of what the host wrote a fault quotes. */
const SAID_CHARACTERS = 2000;
/** A share as a checkpoint line says it. */
const PERCENT = 100;
/** How many of a log's last entries a fault names. */
const LAST_ENTRIES = 6;
/** How much of each named entry's words a fault quotes. */
const LAST_WORDS = 80;
const ROWS = 30;
const COLUMNS = 100;
const ENTER = "\r";
const ESCAPE = "\x1b";
/** The kinds a turn cut off by the mid-run restart can be: the model's alone. */
const CARRIED_KINDS: ReadonlySet<TurnKind> = new Set([
	"echo",
	"read",
	"bash",
	"job",
	"long",
]);
/** What ends each kind of turn in its log: an abort's cut answer, a compaction's entry, or the acknowledgement. */
const ABORTED = '"stopReason":"aborted"';
const COMPACTED = '"type":"compaction"';
/** The extensions the fixture loads in every conversation already. */
const FIXTURE_LOADS = new Set([
	"panel-lifecycle-workflow",
	"panel-zoom-widget",
	"park-workflow",
]);
const HARNESS = resolve(import.meta.dirname, "../../..");

/** A weighing at a checkpoint. */
interface Checkpoint {
	readonly turnsDone: number;
	readonly atMs: number;
	readonly awake: Weight;
	readonly parked?: Weight;
	/** The bytes every conversation's log holds. */
	readonly recordBytes: number;
	/** How long the last conversation took to park. */
	readonly parkMs?: number;
	/** Each window's wake, one at a time, before the others wake. */
	readonly windowWakes?: readonly WindowWake[];
	/** Under --burst, every conversation's wake by a window, all at once. */
	readonly burstWakes?: readonly WindowWake[];
	/** Under --burst, the host once all have woken: its loop, through the burst. */
	readonly afterBurst?: Weight;
}

/**
 * A window opened on a parked conversation: the host's answer to its
 * attach waits for the whole wake, so `answeredMs` is the wake, and
 * `drawnMs` the screen's first words after it.
 */
interface WindowWake {
	readonly conversation: number;
	/** The bytes its log held, which its wake reads. */
	readonly recordBytes: number;
	readonly answeredMs: number;
	readonly drawnMs: number;
}

/**
 * A host restarted with every conversation parked: how long the fresh
 * host took from its start to its socket answering, how many it held
 * parked then, each one's wake by a window, all at once, and its loop
 * through them, with `allAnsweredMs` from its start to the last idle.
 */
interface Restart {
	readonly toSocketMs: number;
	readonly parkedAtStart: number;
	readonly wakes: readonly WindowWake[];
	readonly allAnsweredMs: number;
	readonly after: Weight;
}

/**
 * A host restarted as systemd restarts it while a turn of every
 * conversation it could hold one in was held mid-answer: how long its
 * stop took, how long the fresh host took to its socket, what it held
 * then by state, and each cut-off turn's answer, timed from the stop.
 */
interface RestartMid {
	readonly stopMs: number;
	readonly toSocketMs: number;
	readonly states: Readonly<Record<string, number>>;
	readonly cut: readonly string[];
	readonly answered: readonly CarriedAnswer[];
}

/**
 * The reload wave: the checkpoint it ran at, the warming host's open of
 * the second copy, each conversation's reload in the order it ran, and
 * what they cost.
 */
interface ReloadWave {
	readonly checkpoint: number;
	readonly warmed: ColdOpen;
	readonly reloads: readonly WaveReload[];
	readonly figures: WaveFigures;
}

/** A turn the mid-run restart cut off, answered `ms` after the stop began, or never. */
interface CarriedAnswer {
	readonly tag: string;
	readonly ms?: number;
}

/** A conversation of the run, on one side. */
interface Conversation {
	readonly index: number;
	readonly cwd: string;
	sessionId: string;
	file: string;
	readonly turns: readonly Turn[];
}

const { values } = parseArgs({
	options: {
		turns: { type: "string" },
		checkpoints: { type: "string", default: "8" },
		"no-park": { type: "boolean", default: false },
		burst: { type: "boolean", default: false },
		restart: { type: "boolean", default: false },
		"restart-mid": { type: "boolean", default: false },
		"reload-wave": { type: "boolean", default: false },
		profile: { type: "boolean", default: false },
		cold: { type: "boolean", default: false },
		"answer-ms": { type: "string" },
		"tool-ms": { type: "string" },
		rounds: { type: "string" },
		real: { type: "string" },
		out: { type: "string" },
	},
});
const counts = (values.turns ?? "")
	.split(",")
	.filter((one) => one !== "")
	.map(Number);
const checkpoints = Number(values.checkpoints);
if (
	!Number.isInteger(checkpoints) ||
	counts.length === 0 ||
	counts.some((n) => !(n >= checkpoints))
)
	throw new Error(
		`usage: soak.mts --turns N,N,... each at least --checkpoints, a whole number, ${checkpoints}`,
	);
/** The checkpoint after which --restart-mid restarts the host mid-turn. */
const middle = Math.floor(checkpoints / 2);
if (values["restart-mid"] && middle < 1)
	throw new Error("usage: --restart-mid needs --checkpoints 2 or more");
/** The turns the mid-run restart cut off, kept out of the latency. */
const carriedTags = new Set<string>();
const packageDir = hostPackageDir();
if (!packageDir) throw new Error(hostPiMissing());
const out = values.out ?? join(process.cwd(), "soak-out");
mkdirSync(out, { recursive: true });
const say = (line: string) =>
	process.stdout.write(`soak ${new Date().toISOString()} ${line}\n`);
const faults: string[] = [];
/**
 * Keep a fault for the report, and say it as it happens: a run stopped
 * for running long writes no report, and what it said is all its case
 * has to show why.
 */
const fault = (what: string) => {
	faults.push(what);
	appendFileSync(join(out, "faults.log"), `${what}\n`);
	say(`fault: ${what.replace(/\s*\n\s*/g, " ")}`);
	if (faults.length > MOST_FAULTS)
		throw new Error(`more than ${MOST_FAULTS} faults: ${faults.join("; ")}`);
};
/**
 * A fault unless every extension `side` was given in `sealed` is there
 * `when`: pi skips one whose link leads nowhere without a word, so a run
 * on a vanished tree would otherwise read as a quick start.
 */
const extensionsThere = (side: string, sealed: Seal, when: string) => {
	const missing = missingFault(side, join(sealed.home, ".pi", "agent"), when);
	if (missing) fault(missing);
};
/** When each hosted turn's prompt was typed and its answer drawn, by tag. */
const typedAt = new Map<string, Typed>();
const profiles = {
	hosted: join(out, "profile-hosted"),
	plain: join(out, "profile-plain"),
};

const pace = {
	answer: paceOf(values["answer-ms"]),
	tool: paceOf(values["tool-ms"]),
	rounds: paceOf(values.rounds),
};
// A paced turn may take as long as its pace adds: an answer and a tool
// each round, and a turn's own two rounds when it has no more.
const turnMs =
	TURN_MS +
	(pace.rounds ? MOST_ROUNDS : 2) *
		((pace.answer ? LONGEST_MS : 0) + (pace.tool ? LONGEST_MS : 0));
// Each conversation's first key waits a draw within one median turn, on
// either side, so they start as a person comes to them, not at once.
const staggerMs = medianTurnMs(pace);
/** What the real model refused, under --real. */
const refusals: Refusal[] = [];
const provider = await soakProvider(pace, passOnOf(values.real));
const agent = agentOf(provider, values.real !== undefined);
const also = readdirSync(join(HARNESS, "extensions"), { withFileTypes: true })
	.filter((entry) => entry.isDirectory() && !FIXTURE_LOADS.has(entry.name))
	.map((entry) => entry.name)
	.sort();
say(
	`${counts.length} conversations, ${sum(counts)} turns, ${also.length + 3} extensions`,
);
/**
 * Under --reload-wave, the install the hosted side links its extensions
 * from: two copies of this tree, outside either seal so that neither's
 * paths name the other's, its `current` on the first until the wave.
 */
const install = values["reload-wave"] ? installOf() : undefined;

/**
 * A seal whose pi judges no prose. The reply check writes its records
 * once pi has settled, after its next prompt or before it as the race
 * goes, a plain pi's sent at once and a viewer's typed key by key, so
 * each conversation's records would differ by where they land. The
 * soak weighs the host, not the classifier, so both sides switch the
 * judging off, which writes nothing. Each transpiles for itself, since
 * the soak times a cold open and warms a seal's cache on its own.
 */
const unjudged = async (): Promise<Seal> => {
	const sealed = await seal({ transpiled: "own" });
	return { ...sealed, env: { ...sealed.env, [PROSE_CLASSIFIER_ENV]: "off" } };
};

const hostSeal = await unjudged();
const hosted = await runHosted(hostSeal);
extensionsThere("hosted", hostSeal, "once its turns were done");
const hostedLatency = latencyOf(hosted.logs);
const hostedProfiles = values.profile ? profilesIn(profiles.hosted) : [];
const hostedTime = values.profile ? timeSpent(hostedProfiles) : undefined;
const slow = spentIn(
	hostedLatency.slowKeys,
	(key) => ({ from: key.keyAt, to: key.promptAt }),
	hostedProfiles,
	hosted.pinned,
);
say(`hosted latency ${JSON.stringify(hostedLatency)}`);
if (hostedTime) say(`hosted time spent ${JSON.stringify(hostedTime)}`);
say(`slow keys ${JSON.stringify(slow)}`);
say("hosted side done; plain pi next");
const plainSeal = await unjudged();
const plain = await runPlain(plainSeal);
extensionsThere("plain", plainSeal, "once its turns were done");
say("plain side done");

const parkedWeights = hosted.checkpoints.flatMap((one) =>
	one.parked ? [one.parked] : [],
);
const plainLatencies = plain.logs.flatMap(latencies).filter(uncut);
const pairing = pairSteps(
	hosted.logs.flatMap(stepsOf).filter(uncut),
	plain.logs.flatMap(stepsOf).filter(uncut),
);
const steps = stepCostOf(pairing);
const turnsTimed = turnRecords(
	hosted.logs.flatMap(turnTimes).filter(uncut),
	plainLatencies,
	typedAt,
	pairing.steps,
	plainKeys(plain.logs.flatMap(turnTimes).filter(uncut), plain.sent),
);
const paired = pairedCost(turnsTimed);
const keys = pairKeys(turnsTimed);
say(`keys hosted and plain ${JSON.stringify(keys)}`);
const report = {
	conversations: counts.length,
	pace,
	turns: sum(counts),
	...(values.cold
		? {}
		: {
				coldOpen: {
					...(hosted.coldOpen ? { hosted: hosted.coldOpen } : {}),
					...(plain.coldOpenMs === undefined
						? {}
						: { plainMs: plain.coldOpenMs }),
				},
			}),
	opened: hosted.opened,
	checkpoints: hosted.checkpoints,
	staggerMs,
	...(hosted.restart ? { restart: hosted.restart } : {}),
	...(hosted.restartMid ? { restartMid: hosted.restartMid } : {}),
	...(hosted.reloadWave ? { reloadWave: hosted.reloadWave } : {}),
	kinds: kindsOf(counts),
	slowKeys: slow,
	slowSteps: spentIn(
		slowSteps(pairing, MOST_SLOW_STEPS),
		(step) => step,
		hostedProfiles,
		hosted.pinned,
	),
	heap: {
		parked: growthOf(parkedWeights.map((one) => one.heapKb)),
		awake: growthOf(hosted.checkpoints.map((one) => one.awake.heapKb)),
		rssParked: growthOf(parkedWeights.map((one) => one.rss)),
		rssAwake: growthOf(hosted.checkpoints.map((one) => one.awake.rss)),
		heapTotalParked: growthOf(parkedWeights.map((one) => one.heapTotalKb)),
		heapTotalAwake: growthOf(
			hosted.checkpoints.map((one) => one.awake.heapTotalKb),
		),
		heldWhileParked: parkedWeights.map((one) => one.sessions.length),
	},
	latency: {
		hosted: hostedLatency.hosted,
		plain: spreadOf(plainLatencies.map((one) => one.ms)),
		paired,
		keys,
		steps,
		screen: hostedLatency.screen,
		bar: barOf(steps, hostedLatency.screen, keys),
	},
	turnsTimed,
	...(hostedTime
		? {
				timeSpent: {
					hosted: hostedTime,
					plain: timeSpent(profilesIn(profiles.plain)),
				},
			}
		: {}),
	// A real model's words differ side to side, so its records compare
	// by their shape alone.
	parity: hosted.logs.map((log, at) =>
		parityOf(
			values.real ? log.map(shapeOf) : log,
			values.real
				? (plain.logs[at] ?? []).map(shapeOf)
				: (plain.logs[at] ?? []),
			// The link each side was reached by, then the folder pi names.
			{
				hosted: [hostSeal.root, hostSeal.real],
				plain: [plainSeal.root, plainSeal.real],
			},
			[...carriedTags].some((tag) => tag.startsWith(`c${at}-`)),
		),
	),
	...(values.real
		? {
				real: {
					model: values.real,
					refusals,
					usage: {
						hosted: usageOf(hosted.logs),
						plain: usageOf(plain.logs),
					},
				},
			}
		: {}),
	requests: provider.answered(),
	// A hosted viewer types its steer; plain pi's client sends its own.
	toldToAnswerFirst: provider.toldToAnswerFirst(),
	faults,
	hostErrors: errorsIn(hosted.errors),
	plainErrors: plain.errors.flatMap(errorsIn),
	plainProcesses: plainProcessesOf(plain.processes),
};
writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 2)}\n`);
process.stdout.write(`soak report: ${JSON.stringify(report)}\n`);
await provider.close();
await hostSeal.dispose();
await plainSeal.dispose();
if (install) rmSync(install, { recursive: true, force: true });

/** The hosted turns' latency in the engine, and what the screens add to it, from their logs. */
function latencyOf(logs: readonly Record<string, unknown>[][]): {
	readonly hosted: Spread;
	readonly screen: ScreenSplit;
	readonly slowKeys: readonly SlowKey[];
} {
	const turns = logs.flatMap(turnTimes).filter(uncut);
	return {
		hosted: spreadOf(
			logs
				.flatMap(latencies)
				.filter(uncut)
				.map((one) => one.ms),
		),
		screen: screenSplit(turns, typedAt),
		slowKeys: slowKeys(turns, typedAt, SLOW_KEY_MS, MOST_SLOW_KEYS),
	};
}

/** Whether a turn ran whole, rather than being cut off by the mid-run restart. */
function uncut({ tag }: { readonly tag: string }): boolean {
	return !carriedTags.has(tag);
}

/** How many turns of each kind the run's conversations take. */
function kindsOf(sizes: readonly number[]): Record<string, number> {
	const kinds: Record<string, number> = {};
	for (const [index, count] of sizes.entries())
		for (const { kind } of turnsOf(index, count))
			kinds[kind] = (kinds[kind] ?? 0) + 1;
	return kinds;
}

/**
 * Each of `items`, a slow key or a costly step, with where the host's
 * time went within its stretch, from the profile of the host's own
 * process, which lived longest; without --profile, the items alone.
 */
function spentIn<T extends object>(
	items: readonly T[],
	stretchOf: (item: T) => { readonly from: number; readonly to: number },
	hostProfiles: readonly unknown[],
	pinned: Pinned,
): readonly object[] {
	const host = longestLived(hostProfiles);
	if (host === undefined) return items;
	return items.map((item) => {
		const { from, to } = stretchOf(item);
		return { ...item, spent: timeSpentWithin(host, pinned, { from, to }) };
	});
}

/** The agent folder's additions both sides take: the soak's model as the default, with no compaction or retry, so every request is the script's. */
function agentOf(
	listening: SoakProvider,
	real: boolean,
): {
	readonly providers: object;
	readonly settings: object;
} {
	return {
		providers: {
			soak: {
				baseUrl: listening.endpoint,
				api: "anthropic-messages",
				apiKey: "local-soak-no-secret",
				models: [
					{
						id: "mock",
						name: "Soak Mock",
						// A real model thinks, so each side keeps and sends back its
						// signed thinking, which the real API refuses changed.
						reasoning: real,
						input: ["text"],
						cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
						contextWindow: 200_000,
						maxTokens: 8192,
					},
				],
			},
		},
		settings: {
			defaultProvider: "soak",
			defaultModel: "mock",
			...(real ? { defaultThinkingLevel: "low" } : {}),
			quietStartup: true,
			// No compaction but a turn's own, which keeps nothing verbatim,
			// so even a short conversation has something to compact.
			compaction: { enabled: false, reserveTokens: 1000, keepRecentTokens: 0 },
			retry: { enabled: false },
			// As on the desktop: the harness's codemode stands in for pi's own.
			extensions: ["-builtin:codemode"],
		},
	};
}

/**
 * Under --real MODEL, where the provider passes each request: on to MODEL
 * at the AI proxy, with the key from the soak's own environment, each
 * refusal a fault. Without it, nowhere: the script answers.
 */
function passOnOf(model: string | undefined): PassOn | undefined {
	if (model === undefined) return undefined;
	const key = process.env.SHOPIFY_PROXY_KEY;
	if (!key) throw new Error("usage: --real needs SHOPIFY_PROXY_KEY set");
	const upstream = {
		baseUrl: proxyBaseOf(process.env.SHOPIFY_PI_PROXY_ORIGIN),
		key,
		model,
	};
	return async (body, headers, response, tag) => {
		const refused = await passOn(body, headers, upstream, response, tag);
		if (refused === undefined) return;
		refusals.push(refused);
		fault(`${tag ?? "a request"} refused, ${refused.status}: ${refused.said}`);
	};
}

/** A host's first open on a cold jiti cache, and its loop's worst while it did. */
interface ColdOpen {
	readonly ms: number;
	readonly loopMaxMs: number;
}

/** Where jiti keeps its transpiled files under `sealed`, as it does in a live host's TMPDIR. */
function jitiCacheOf(sealed: Seal): string {
	return join(sealed.env.TMPDIR ?? "", "jiti");
}

/**
 * Warm `sealed`'s jiti cache as a live host's stays warm: a host in a
 * seal of its own opens one conversation, paying the transpile, and its
 * cache is copied in. jiti names a cached file by its source's whole
 * path and checks the source's hash, so the harness's files hit it here.
 * It says the open as `what`: the cold open, or the moved install's.
 */
async function warmHosted(sealed: Seal, what = "cold open"): Promise<ColdOpen> {
	const warming = await unjudged();
	try {
		const agentFile = join(warming.root, "soak-agent.json");
		writeFileSync(agentFile, JSON.stringify(agent));
		const host = await startScreenHost(
			{ ...warming, env: linkedFrom(warming.env) },
			packageDir ?? "",
			also,
			agentFile,
		);
		extensionsThere("the warming host", warming, "at its start");
		const opening = Date.now();
		await host.open(workingFolder(folders(warming))).catch((error: unknown) => {
			const said = host.errors().slice(-SAID_CHARACTERS);
			throw new Error(`warming the cache: ${String(error)}: ${said}`);
		});
		const cold = {
			ms: Date.now() - opening,
			loopMaxMs: (await host.weigh()).loopMaxMs,
		};
		await host.stop();
		const cache = jitiCacheOf(warming);
		if (!existsSync(cache)) fault(`warming left no jiti cache at ${cache}`);
		else cpSync(cache, jitiCacheOf(sealed), { recursive: true });
		say(`${what} ${cold.ms} ms, loop max ${Math.round(cold.loopMaxMs)} ms`);
		return cold;
	} finally {
		await warming.dispose();
	}
}

/** The hosted side: every conversation in one host, with its checkpoints. */
async function runHosted(sealed: Seal): Promise<{
	/** The warming host's one open on a cold cache, unless --cold. */
	readonly coldOpen?: ColdOpen;
	/** The loop while every conversation opened, kept apart from the first checkpoint's. */
	readonly opened: { readonly ms: number; readonly weight: Weight };
	readonly checkpoints: readonly Checkpoint[];
	readonly restart?: Restart;
	readonly restartMid?: RestartMid;
	readonly reloadWave?: ReloadWave;
	readonly logs: readonly Record<string, unknown>[][];
	readonly errors: string;
	/** When the host's process started and ended, to lay its profile on the wall clock. */
	readonly pinned: Pinned;
}> {
	const agentFile = join(sealed.root, "soak-agent.json");
	writeFileSync(agentFile, JSON.stringify(agent));
	const coldOpen = values.cold ? undefined : await warmHosted(sealed);
	const startedAt = Date.now();
	// Each start, the first and every restart's, links the extensions
	// afresh, so each is checked.
	const start = async () => {
		const started = await startScreenHost(
			{ ...sealed, env: linkedFrom(profiled(sealed.env, profiles.hosted)) },
			packageDir ?? "",
			also,
			agentFile,
		);
		extensionsThere("hosted", sealed, "at its start");
		return started;
	};
	// The host the turns go to: a fresh one after the mid-run restart.
	let host = await start();
	const every = [host];
	const work = folders(sealed);
	const conversations: Conversation[] = [];
	const opening = Date.now();
	for (const [index, count] of counts.entries()) {
		const cwd = workingFolder(work);
		const { sessionId, file } = await host.open(cwd).catch((error: unknown) => {
			const said = host.errors().slice(-SAID_CHARACTERS);
			throw new Error(`opening ${index}: ${String(error)}: ${said}`);
		});
		say(`opened ${index} at ${Date.now() - opening} ms`);
		const turns = turnsOf(index, count);
		conversations.push({ index, cwd, sessionId, file, turns });
	}
	// Weighed here, the loop's figures since the host started are the
	// opening's alone, and the first checkpoint's start after it.
	const opened = { ms: Date.now() - opening, weight: await host.weigh() };
	say(
		`opened all ${conversations.length} in ${opened.ms} ms, ${loopOf(opened.weight)}`,
	);
	const parkFolder = join(
		sealed.env.XDG_STATE_HOME ?? "",
		"pi",
		"agentic-harness.pi",
		"park-workflow",
	);
	const started = Date.now();
	const weighings: Checkpoint[] = [];
	/** Conversations left parked, for their next visit's first key to wake. */
	const byKey = new Set<string>();
	/** The reload wave, once it has run, and when it began, in ms since the epoch. */
	let wave: ReloadWave | undefined;
	let waveAt: number | undefined;
	const barrier = barrierOf(conversations.length, async (done) => {
		const awake = await host.weigh();
		const recordBytes = sum(conversations.map((one) => sizeOf(one.file)));
		const soFar = latencyOf(
			conversations.map((one) => entriesOf(readOr(one.file))),
		);
		say(`latency so far ${JSON.stringify(soFar)}`);
		const atMs = () => Date.now() - started;
		// Counted from one, as the wave's checkpoint is.
		const reached = weighings.length + 1;
		if (install && reached === waveCheckpoint(checkpoints)) {
			waveAt = Date.now();
			// pi-packages warms jiti's cache through every pi before it moves
			// an install, the host's too, so the wave's reloads find it warm.
			moveTo(install, "two");
			const warmed = await warmHosted(sealed, "the moved install's open");
			const reloads = await reloadWave(host, conversations);
			const figures = waveOf(reloads);
			wave = { checkpoint: reached, warmed, reloads, figures };
			say(`reload wave at checkpoint ${reached}: ${JSON.stringify(figures)}`);
		}
		if (values["no-park"]) {
			weighings.push({ turnsDone: done, atMs: atMs(), awake, recordBytes });
			say(
				`checkpoint ${weighings.length}: heap ${awake.heapKb} of ${awake.heapTotalKb} kB and RSS ${awake.rss} kB awake, ${loopOf(awake)}`,
			);
			return;
		}
		mkdirSync(parkFolder, { recursive: true });
		const switchFile = join(parkFolder, "switch");
		const ids = conversations.map((one) => one.sessionId);
		writeFileSync(switchFile, `${ids.join("\n")}\n`);
		const parking = Date.now();
		for (const id of ids)
			await tried(
				host.parked(id, PARK_MS),
				`${id} didn't park at ${done} turns`,
			);
		const parkMs = Date.now() - parking;
		const parked = await weighedOnceLetGo(host, ids, done);
		writeFileSync(switchFile, "");
		const checkpoint = weighings.length;
		const windowWakes: WindowWake[] = [];
		let burst: { wakes: WindowWake[]; after: Weight } | undefined;
		if (values.burst) {
			const wakes = await Promise.all(
				conversations.map((one) => windowWake(host, one)),
			);
			burst = { wakes, after: await host.weigh() };
		} else {
			for (const one of conversations)
				if (wakeOf(one, checkpoint) === "window")
					windowWakes.push(await windowWake(host, one));
			await Promise.all(
				conversations.map((one) =>
					wake(host, one, checkpoint, parkFolder, byKey),
				),
			);
		}
		weighings.push({
			turnsDone: done,
			atMs: atMs(),
			awake,
			parked,
			recordBytes,
			parkMs,
			windowWakes,
			...(burst ? { burstWakes: burst.wakes, afterBurst: burst.after } : {}),
		});
		say(
			`checkpoint ${weighings.length}: heap ${awake.heapKb} of ${awake.heapTotalKb} kB and RSS ${awake.rss} kB awake, heap ${parked.heapKb} of ${parked.heapTotalKb} kB and RSS ${parked.rss} kB parked, ${loopOf(awake)}${burst ? `; ${burstOf(burst.wakes, burst.after)}` : ""}`,
		);
		// Each weighing in full as it is taken, so a run cut short by its
		// lender's limit still leaves the memory curve it got to.
		say(`weighed ${JSON.stringify(weighings.at(-1))}`);
	});
	let restartMid: CutRestart | undefined;
	const answered: CarriedAnswer[] = [];
	// Every conversation meets here holding its cut-off turn, the last to
	// arrive restarting the host; each then waits for its turn's answer.
	const cutOff = barrierOf(conversations.length, async () => {
		const cut = await restartedBusy(host, start);
		host = cut.host;
		every.push(host);
		restartMid = cut.restart;
	});
	const carry = {
		through: cutOff,
		answered: (tag: string, at?: number) =>
			answered.push({
				tag,
				...(at === undefined || restartMid === undefined
					? {}
					: { ms: at - restartMid.began }),
			}),
	};
	await Promise.all(
		conversations.map((one) =>
			drive(
				() => host,
				one,
				barrier,
				byKey,
				values["restart-mid"] ? carry : undefined,
			),
		),
	);
	const timed = values.restart
		? await restarted(host, start, conversations, parkFolder)
		: undefined;
	if (timed) every.push(timed.host);
	const last = timed?.host ?? host;
	const logs = conversations.map((one) =>
		entriesOf(readOr(one.file)).filter((entry) => !waveNote(entry, waveAt)),
	);
	const errors = every.map((one) => one.errors()).join("");
	await last.stop();
	const pinned = { startedAt, endedAt: Date.now() };
	const mid = restartMid;
	if (mid)
		say(
			`restart mid-run answered ${JSON.stringify(spreadOf(answered.flatMap((one) => (one.ms === undefined ? [] : [one.ms]))))} of ${mid.cut.length} cut off`,
		);
	return {
		...(coldOpen ? { coldOpen } : {}),
		opened,
		checkpoints: weighings,
		...(timed ? { restart: timed.restart } : {}),
		...(wave ? { reloadWave: wave } : {}),
		...(mid
			? {
					restartMid: {
						stopMs: mid.stopMs,
						toSocketMs: mid.toSocketMs,
						states: mid.states,
						cut: mid.cut,
						answered,
					},
				}
			: {}),
		logs,
		errors,
		pinned,
	};
}

/**
 * Park every conversation, restart the host as systemd does, and time
 * the fresh host `start` gives on the same state: to its socket
 * answering, then to every conversation woken by a window at once and
 * answered, as a switch's restart wakes them. It answers with the fresh
 * host, still running.
 */
async function restarted(
	host: ScreenHost,
	start: () => Promise<ScreenHost>,
	conversations: readonly Conversation[],
	parkFolder: string,
): Promise<{ readonly host: ScreenHost; readonly restart: Restart }> {
	mkdirSync(parkFolder, { recursive: true });
	const switchFile = join(parkFolder, "switch");
	const ids = conversations.map((one) => one.sessionId);
	writeFileSync(switchFile, `${ids.join("\n")}\n`);
	for (const id of ids)
		await tried(host.parked(id, PARK_MS), `${id} didn't park to restart`);
	writeFileSync(switchFile, "");
	const code = await host.restart();
	if (code !== 0) fault(`the host stopped with ${code} to restart`);
	const starting = Date.now();
	const next = await start();
	const toSocketMs = Date.now() - starting;
	const held = await next.list();
	const parkedAtStart = ids.filter(
		(id) => held.find((one) => one.sessionId === id)?.state === "parked",
	).length;
	if (parkedAtStart < ids.length)
		fault(`the restarted host held ${parkedAtStart} of ${ids.length} parked`);
	const wakes = await Promise.all(
		conversations.map((one) => windowWake(next, one)),
	);
	const allAnsweredMs = Date.now() - starting;
	const after = await next.weigh();
	say(
		`restart: socket in ${toSocketMs} ms, ${parkedAtStart} of ${ids.length} parked, all answered in ${allAnsweredMs} ms; ${burstOf(wakes, after)}`,
	);
	return {
		host: next,
		restart: { toSocketMs, parkedAtStart, wakes, allAnsweredMs, after },
	};
}

/** The mid-run restart as its stop sees it, before any cut-off turn is answered. */
type CutRestart = Omit<RestartMid, "answered"> & {
	/** When the stop began, in ms since the epoch. */
	readonly began: number;
};

/**
 * Restart the host as systemd restarts it while every conversation's
 * cut-off turn is held mid-answer, and time its stop and the fresh host
 * `start` gives to its socket. A stop that waits on the held answers
 * rather than cutting them off is a fault, and they are let go so the
 * old host can end. It answers with the fresh host, still running.
 */
async function restartedBusy(
	host: ScreenHost,
	start: () => Promise<ScreenHost>,
): Promise<{ readonly host: ScreenHost; readonly restart: CutRestart }> {
	const began = Date.now();
	const stopping = host.restart();
	let timer: NodeJS.Timeout | undefined;
	const late = new Promise<"late">((done) => {
		timer = setTimeout(() => done("late"), PARK_MS);
	});
	const stopped = await Promise.race([stopping, late]);
	clearTimeout(timer);
	if (stopped === "late") {
		fault(`the host's restart waited ${PARK_MS} ms on its held turns`);
		for (const tag of carriedTags) provider.release(tag);
	}
	const code = stopped === "late" ? await stopping : stopped;
	if (code !== 0) fault(`the host stopped with ${code} to restart mid-run`);
	const stopMs = Date.now() - began;
	const starting = Date.now();
	const next = await start();
	const toSocketMs = Date.now() - starting;
	const states: Record<string, number> = {};
	for (const { state } of await next.list())
		states[state] = (states[state] ?? 0) + 1;
	const cut = [...carriedTags];
	say(
		`restart mid-run: stopped in ${stopMs} ms, socket in ${toSocketMs} ms, holding ${JSON.stringify(states)}, ${cut.length} turns cut off`,
	);
	return {
		host: next,
		restart: { began, stopMs, toSocketMs, states, cut },
	};
}

/** How late and how busy the host's loop ran up to `weight`, as a line says it. */
function loopOf(weight: Weight): string {
	return `loop p99 ${Math.round(weight.loopP99Ms)} ms, max ${Math.round(weight.loopMaxMs)} ms, busy ${Math.round(weight.loopBusy * PERCENT)}%`;
}

/** What a burst of window wakes came to, as a line says it. */
function burstOf(wakes: readonly WindowWake[], after: Weight): string {
	const slowest = Math.max(...wakes.map((one) => one.answeredMs));
	return `burst of ${wakes.length}: slowest answered ${slowest} ms, loop max ${Math.round(after.loopMaxMs)} ms`;
}

/** A fresh trusted folder holding the notes a read turn reads. */
function workingFolder(work: Folders): string {
	const cwd = work.trusted();
	writeFileSync(join(cwd, "notes.txt"), "soak notes\n");
	return cwd;
}

/** How a parked conversation wakes at a checkpoint, each way in turn. */
function wakeOf(
	one: Conversation,
	checkpoint: number,
): "window" | "mesh" | "key" {
	const ways = ["window", "mesh", "key"] as const;
	return ways[(one.index + checkpoint) % ways.length] ?? "key";
}

/** Open a window on a parked conversation, timing its wake and first drawing. */
async function windowWake(
	host: ScreenHost,
	one: Conversation,
): Promise<WindowWake> {
	const recordBytes = sizeOf(one.file);
	const started = Date.now();
	const window = await attach(host.path, one.sessionId, ROWS, COLUMNS);
	const answered = Date.now();
	await tried(
		window.sent(/\S/, DRAWN_MS),
		`a window woke ${one.sessionId} and drew nothing`,
	);
	const drawn = Date.now();
	await tried(
		host.idle(one.sessionId, TURN_MS),
		`${one.sessionId} didn't wake by a window`,
	);
	await window.leave();
	return {
		conversation: one.index,
		recordBytes,
		answeredMs: answered - started,
		drawnMs: drawn - answered,
	};
}

/**
 * Wake a parked conversation by the mesh, or leave it for its next key,
 * by which checkpoint this is; one a window wakes woke already. A mesh
 * wake goes untimed: the host lists a waking conversation idle before it
 * has loaded, so nothing outside it says when the wake ends. Its log
 * does, by what it says as it wakes, which the last checkpoint's wake
 * is waited on for: no key follows it, and the logs are read next, so
 * each holds every wake its run asked for. An earlier one isn't waited
 * on, since a key typed while it still loads is part of what is run.
 * One that couldn't be asked, or that never woke, has its one fault and
 * is waited on no longer.
 */
async function wake(
	host: ScreenHost,
	one: Conversation,
	checkpoint: number,
	parkFolder: string,
	byKey: Set<string>,
): Promise<void> {
	const how = wakeOf(one, checkpoint);
	if (how === "key") byKey.add(one.sessionId);
	if (how !== "mesh") return;
	const from = sizeOf(one.file);
	if (!askWake(one.sessionId, `soak-${checkpoint}`, parkFolder)) {
		fault(`${one.sessionId} had no marker to wake it by`);
		return;
	}
	try {
		await host.idle(one.sessionId, TURN_MS);
	} catch (error) {
		fault(`${one.sessionId} didn't wake by the mesh: ${String(error)}`);
		return;
	}
	if (checkpoint !== checkpoints - 1) return;
	if (!(await logged(one.file, from, PARK_WOKE, TURN_MS)))
		fault(
			`${one.sessionId} woke by the mesh and hadn't said so ${TURN_MS} ms on; its log ends ${lastOf(one.file)}`,
		);
}

/**
 * Take one conversation through its turns, visit by visit, stopping at
 * each checkpoint, on whichever host `hostOf` names now. Given `carry`,
 * its first turn after the middle checkpoint is the mid-run restart's.
 */
async function drive(
	hostOf: () => ScreenHost,
	one: Conversation,
	barrier: (done: number) => Promise<void>,
	byKey: Set<string>,
	carry?: Carry,
): Promise<void> {
	await waited(staggerOf(one.index, staggerMs));
	const marks = checkpointsOf(one.turns.length, checkpoints);
	let done = 0;
	let stopped = 0;
	// How it woke at the checkpoint just passed, until its next key.
	let woke: string | undefined;
	const stopsDue = async (viewer?: Viewer) => {
		if (marks[0] !== done) return viewer;
		await viewer?.leave();
		while (marks[0] === done) {
			marks.shift();
			await barrier(done);
			woke = wokeAt(one, stopped);
			stopped += 1;
		}
		return undefined;
	};
	let cut = false;
	for (const visit of visitsOf(one.turns)) {
		let viewer: Viewer | undefined;
		for (const [at, turn] of visit.turns.entries()) {
			viewer = await stopsDue(viewer);
			let carried = false;
			if (carry && !cut && stopped >= middle) {
				cut = true;
				({ viewer, carried } = await cutThrough(
					hostOf,
					one,
					viewer,
					turn,
					carry,
					byKey,
					done,
				));
			}
			viewer ??= await opened(hostOf(), one, byKey);
			if (!carried) await typed(hostOf(), one, viewer, turn, woke);
			woke = undefined;
			done += 1;
			if (at === 0 && visit.joined) {
				const second = await attach(
					hostOf().path,
					one.sessionId,
					ROWS,
					COLUMNS,
				);
				await tried(
					second.sent(/\S/, DRAWN_MS),
					`a second viewer of ${one.sessionId} drew nothing`,
				);
				await second.leave();
			}
		}
		await viewer?.leave();
	}
	await stopsDue();
}

/** The mid-run restart as one conversation takes part: where all meet, and where each says its cut-off turn's answer. */
interface Carry {
	readonly through: (done: number) => Promise<void>;
	readonly answered: (tag: string, at?: number) => void;
}

/**
 * The mid-run restart as `one` meets it at `turn`. A turn of the
 * model's alone is typed and held mid-answer, so the restart cuts it
 * off, and waited on through a fresh viewer until the fresh host has
 * carried it on to its answer; any other kind is left to be typed once
 * the host is back. It answers with the viewer to go on in, if any, and
 * whether the turn is done.
 */
async function cutThrough(
	hostOf: () => ScreenHost,
	one: Conversation,
	before: Viewer | undefined,
	turn: Turn,
	carry: Carry,
	byKey: Set<string>,
	done: number,
): Promise<{ viewer: Viewer | undefined; carried: boolean }> {
	if (!CARRIED_KINDS.has(turn.kind)) {
		await left(before);
		await carry.through(done);
		return { viewer: undefined, carried: false };
	}
	const viewer = before ?? (await opened(hostOf(), one, byKey));
	const ack = acknowledged(turn.tag);
	const from = sizeOf(one.file);
	carriedTags.add(turn.tag);
	provider.hold(turn.tag);
	viewer.type(`${turn.prompt}${ENTER}`);
	await tried(
		provider.held(turn.tag, turnMs),
		`${turn.tag} was never asked for before the restart`,
	);
	await carry.through(done);
	await left(viewer);
	const fresh = await attach(hostOf().path, one.sessionId, ROWS, COLUMNS);
	const answered = await logged(one.file, from, ack, turnMs);
	carry.answered(turn.tag, answered ? Date.now() : undefined);
	if (!answered) {
		const said = hostOf().errors().slice(-SAID_CHARACTERS);
		fault(
			`${turn.tag} wasn't carried on to its answer in ${turnMs} ms: ${said}`,
		);
		return { viewer: fresh, carried: true };
	}
	await tried(
		hostOf().idle(one.sessionId, TURN_MS),
		`${turn.tag} was carried on but never went idle, its log ending ${lastOf(one.file)}`,
	);
	return { viewer: fresh, carried: true };
}

/** Close `viewer`, if any, whose host may have gone already. */
async function left(viewer: Viewer | undefined): Promise<void> {
	// A viewer whose host restarted has no connection left to end.
	await viewer?.leave().catch(() => undefined);
}

/**
 * How `one` woke at its `checkpoint`th stop, when it parked there: its
 * next key can wait on that wake, a mesh's going on as it is typed.
 */
function wokeAt(one: Conversation, checkpoint: number): string | undefined {
	if (values["no-park"]) return undefined;
	return values.burst ? "burst" : wakeOf(one, checkpoint);
}

/** A viewer attached to `one`, drawn unless its first key is to wake it. */
async function opened(
	host: ScreenHost,
	one: Conversation,
	byKey: Set<string>,
): Promise<Viewer> {
	const viewer = await attach(host.path, one.sessionId, ROWS, COLUMNS);
	if (byKey.delete(one.sessionId)) return viewer;
	await tried(
		viewer.sent(/\S/, DRAWN_MS),
		`a viewer of ${one.sessionId} drew nothing`,
	);
	return viewer;
}

/**
 * Type one turn and wait until its end is in the log and the host lists
 * it idle, noting when its key went, when its prompt was first drawn
 * and when its answer was, and how its conversation woke, when this is
 * its first key since. A steer turn is steered once its answer is asked
 * for, and answers once the steer shows as pending; an abort turn is
 * aborted by Escape once its answer is asked for; a compaction turn is
 * typed as `/compact` and ends with its compaction, noting nothing.
 */
async function typed(
	host: ScreenHost,
	one: Conversation,
	viewer: Viewer,
	turn: Turn,
	woke: string | undefined,
): Promise<void> {
	const ack = acknowledged(turn.tag);
	const from = sizeOf(one.file);
	const shown = firstShown(viewer, turn.tag, DRAWN_MS);
	const keyAt = Date.now();
	// The write that first draws the answer settles it; a turn whose
	// answer is never seen drawn settles empty and is counted. An abort
	// or a compaction draws no acknowledgement to wait for.
	const acked = turn.kind !== "abort" && turn.kind !== "compact";
	const drawn = acked
		? viewer.shows(ack, turnMs).then(
				() => Date.now(),
				() => undefined,
			)
		: Promise.resolve(undefined);
	const held = turn.kind === "steer" || turn.kind === "abort";
	if (held) provider.hold(turn.tag);
	viewer.type(`${turn.prompt}${ENTER}`);
	if (turn.kind === "steer") await steerHeld(viewer, turn);
	if (turn.kind === "abort") await abortHeld(viewer, turn);
	const ended = await logged(one.file, from, endOf(turn), turnMs);
	// Let go of an answer no steer or abort reached, so the turn can end.
	if (held) provider.release(turn.tag);
	if (!ended) {
		const said = host.errors().slice(-SAID_CHARACTERS);
		fault(`${turn.tag} wasn't answered in ${turnMs} ms: ${said}`);
		return;
	}
	await tried(
		host.idle(one.sessionId, TURN_MS),
		`${turn.tag} answered but never went idle, its log ending ${lastOf(one.file)}`,
	);
	const late = () =>
		new Promise<undefined>((gone) =>
			setTimeout(() => gone(undefined), DRAWN_AFTER_IDLE_MS),
		);
	const drawnAt = await Promise.race([drawn, late()]);
	const shownAt = await Promise.race([shown, late()]);
	if (turn.kind === "compact") return;
	typedAt.set(turn.tag, {
		keyAt,
		...(shownAt === undefined ? {} : { shownAt }),
		...(drawnAt === undefined ? {} : { drawnAt }),
		...(woke === undefined ? {} : { woke }),
	});
}

/** Steer a held turn once its answer is asked for, letting it answer once the steer shows as pending. */
async function steerHeld(viewer: Viewer, turn: Turn): Promise<void> {
	const words = steerOf(turn.tag);
	await tried(
		provider.held(turn.tag, turnMs),
		`${turn.tag}'s answer was never asked for`,
	);
	viewer.type(`${words}${ENTER}`);
	await tried(
		viewer.shows(`Steering: ${words}`, DRAWN_MS),
		`${turn.tag}'s steer never showed as pending`,
	);
	provider.release(turn.tag);
}

/** Abort a held turn by Escape once its answer is asked for, which cuts the request it holds. */
async function abortHeld(viewer: Viewer, turn: Turn): Promise<void> {
	await tried(
		provider.held(turn.tag, turnMs),
		`${turn.tag}'s answer was never asked for`,
	);
	viewer.type(ESCAPE);
}

/** What a turn's log holds once it has ended: its cut answer, its compaction, or its acknowledgement. */
function endOf(turn: Turn): string {
	if (turn.kind === "abort") return ABORTED;
	if (turn.kind === "compact") return COMPACTED;
	return acknowledged(turn.tag);
}

/**
 * Whether `file`, past its first `from` bytes, comes to hold `words`
 * within `ms`, read every few ms: only what a turn wrote, so an earlier
 * turn's like ending never counts.
 */
async function logged(
	file: string,
	from: number,
	words: string,
	ms: number,
): Promise<boolean> {
	const until = Date.now() + ms;
	while (!sinceOf(file, from).includes(words)) {
		if (Date.now() > until) return false;
		// The log says a turn ended only when read, so this waits between reads.
		await new Promise((done) => setTimeout(done, LOOK_EVERY_MS));
	}
	return true;
}

/**
 * When `viewer`'s output from now on first shows `tag`, looked for every
 * few ms, or nothing once `ms` pass: the first drawing a key typed into
 * it brings, which is what a person waits on as they type. The writes
 * are read joined with their escapes stripped, so a tag split across
 * frames still counts. The time is the look's, not the write's arrival,
 * so it reads high by up to SHOWN_LOOK_MS plus this process's own loop
 * lag, which errs towards failing the bar.
 */
function firstShown(
	viewer: Viewer,
	tag: string,
	ms: number,
): Promise<number | undefined> {
	const from = viewer.output.length;
	let looked = from;
	const until = Date.now() + ms;
	return new Promise((done) => {
		const look = () => {
			const { output } = viewer;
			if (output.length > looked) {
				looked = output.length;
				if (showsTag(output.slice(from), tag)) {
					done(Date.now());
					return;
				}
			}
			if (Date.now() > until) done(undefined);
			else setTimeout(look, SHOWN_LOOK_MS);
		};
		look();
	});
}

/** `env` with node told to write a CPU profile into `folder`, under --profile. */
/** An install of two copies of this tree, its `current` on the first. */
function installOf(): string {
	const made = mkdtempSync(join(tmpdir(), "soak-install-"));
	version(made, "one");
	version(made, "two");
	moveTo(made, "one");
	return made;
}

/** `env`, naming the install's `current` to link extensions from, under --reload-wave. */
function linkedFrom(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
	return install
		? { ...env, SCREEN_HOST_HARNESS: join(install, "current") }
		: env;
}

/**
 * Whether `entry` is a reload's own note to the model, written once the
 * wave began at `since`: plain pi, never reloaded, writes none, so each
 * is left out of the records compared.
 */
function waveNote(
	entry: Record<string, unknown>,
	since: number | undefined,
): boolean {
	return (
		since !== undefined &&
		entry.customType === LOADED_MESSAGE &&
		Date.parse(String(entry.timestamp)) >= since
	);
}

/**
 * Reload each of `conversations` through `host` in turn, onto the copy
 * the install has moved to, as the follower does: a window attached and
 * drawn, the host weighed so its loop's figures begin here, the reload
 * asked for and timed to the screen saying it landed, and the host
 * weighed again for the most its loop ran late meanwhile. A reload that
 * never lands is a fault, and left out.
 */
async function reloadWave(
	host: ScreenHost,
	conversations: readonly Conversation[],
): Promise<WaveReload[]> {
	const reloads: WaveReload[] = [];
	for (const one of conversations) {
		const window = await attach(host.path, one.sessionId, ROWS, COLUMNS);
		await tried(
			window.sent(/\S/, DRAWN_MS),
			`a window on ${one.sessionId} drew nothing before its reload`,
		);
		await host.weigh();
		const asked = Date.now();
		window.type(`/host-reload${ENTER}`);
		const landed = await window.sent(RELOADED, TURN_MS).then(
			() => true,
			(error: unknown) => {
				fault(`${one.sessionId}'s reload never landed: ${String(error)}`);
				return false;
			},
		);
		const ms = Date.now() - asked;
		const { loopMaxMs } = await host.weigh();
		if (landed) reloads.push({ conversation: one.index, ms, loopMaxMs });
		await tried(
			host.idle(one.sessionId, TURN_MS),
			`${one.sessionId} didn't settle after its reload`,
		);
		await window.leave();
	}
	return reloads;
}

function profiled(env: NodeJS.ProcessEnv, folder: string): NodeJS.ProcessEnv {
	if (!values.profile) return env;
	mkdirSync(folder, { recursive: true });
	const options = `--cpu-prof --cpu-prof-dir=${folder}`;
	const before = env.NODE_OPTIONS;
	return {
		...env,
		NODE_OPTIONS: before ? `${before} ${options}` : options,
	};
}

/** Every CPU profile node wrote into `folder`, parsed. */
function profilesIn(folder: string): unknown[] {
	let names: string[];
	try {
		names = readdirSync(folder);
	} catch {
		// A side that wrote no profile has no folder; it reports none.
		return [];
	}
	return names
		.filter((name) => name.endsWith(".cpuprofile"))
		.map((name) => JSON.parse(readFileSync(join(folder, name), "utf8")));
}

/** The kinds of a log's last entries, to say where a conversation stopped. */
function lastOf(file: string): string {
	const kinds = entriesOf(readOr(file))
		.slice(-LAST_ENTRIES)
		.map((entry) => {
			const message = isRecord(entry.message) ? entry.message : {};
			const words = textOf(message).slice(0, LAST_WORDS);
			return [entry.type, entry.customType, message.role, words]
				.filter((part) => typeof part === "string" && part !== "")
				.join(" ");
		});
	return kinds.join(" | ");
}

/** The plain side: one plain pi a conversation, all at once. */
async function runPlain(sealed: Seal): Promise<{
	readonly logs: readonly Record<string, unknown>[][];
	readonly errors: readonly string[];
	/** When each turn's prompt was sent, by tag, in ms since the epoch. */
	readonly sent: ReadonlyMap<string, number>;
	/** Each plain pi's start and weight, the measure of a child a conversation. */
	readonly processes: readonly PlainProcess[];
	/** The warming plain pi's start on a cold jiti cache, unless --cold. */
	readonly coldOpenMs?: number;
}> {
	const agentDir = join(sealed.home, ".pi", "agent");
	mkdirSync(join(agentDir, "extensions"), { recursive: true });
	writeFileSync(
		join(agentDir, "models.json"),
		JSON.stringify({ providers: agent.providers }),
	);
	writeFileSync(
		join(agentDir, "settings.json"),
		JSON.stringify(agent.settings),
	);
	// A link to each extension's folder, as the hosted side's fixture
	// makes, so each file's real path lies in the harness on both sides.
	for (const extension of [...FIXTURE_LOADS, ...also]) {
		const link = join(agentDir, "extensions", extension);
		rmSync(link, { force: true });
		symlinkSync(join(HARNESS, "extensions", extension), link);
	}
	extensionsThere("plain", sealed, "at its start");
	const work = folders(sealed);
	const stringsOf = (all: NodeJS.ProcessEnv): Record<string, string> =>
		Object.fromEntries(
			Object.entries(all).filter(
				(pair): pair is [string, string] => typeof pair[1] === "string",
			),
		);
	const offline = { ...sealed.env, PI_OFFLINE: "1" };
	// The timed pis take their folders first, so each has the folder its
	// hosted twin had, and the warming pi the next.
	const cwds = counts.map(() => workingFolder(work));
	// Unprofiled, so its start isn't among the timed pis' profiles.
	const coldOpenMs = values.cold
		? undefined
		: await warmPlain(workingFolder(work), stringsOf(offline));
	const env = stringsOf(profiled(offline, profiles.plain));
	const sent = new Map<string, number>();
	const ran = await Promise.all(
		counts.map(async (count, index) => {
			const log = join(out, `plain-${index}.rpc.log`);
			const startedAt = performance.now();
			const client = rpcClient(
				{
					command: process.execPath,
					args: [join(packageDir ?? "", "dist/bundle/cli.js"), "--mode", "rpc"],
				},
				cwds[index] ?? "",
				env,
				log,
			);
			// Answered once pi listens, as a hosted conversation is open
			// before its first key, so a first prompt's time leaves out pi's
			// start on either side. Asked before the stagger, so every plain
			// pi's start is timed with all of them starting at once.
			await client.request({ type: "get_state" });
			const readyMs = performance.now() - startedAt;
			const ready = weighed(client.pid);
			await waited(staggerOf(index, staggerMs));
			for (const turn of turnsOf(index, count)) {
				if (turn.kind === "compact") {
					await tried(
						client.request({
							type: "compact",
							customInstructions: focusOf(turn),
						}),
						`plain ${turn.tag}`,
					);
					continue;
				}
				if (turn.kind === "steer" || turn.kind === "abort") {
					sent.set(turn.tag, Date.now());
					await heldPlain(client, turn);
					continue;
				}
				// A job's report starts a turn of its own once the job ends, so
				// the next prompt waits for that turn too, as the hosted side
				// waits for the host to list the conversation idle.
				const reported =
					turn.kind === "job"
						? client.wait(reportSettled(), turnMs)
						: undefined;
				// Awaited below; a failure before then is its to report.
				reported?.catch(() => undefined);
				sent.set(turn.tag, Date.now());
				await tried(client.prompt(turn.prompt, turnMs), `plain ${turn.tag}`);
				if (reported)
					await tried(reported, `plain ${turn.tag}'s job report never settled`);
			}
			const { data } = await client.request({ type: "get_state" });
			const file = isRecord(data) ? data.sessionFile : undefined;
			const done = weighed(client.pid);
			await client.close();
			const entries =
				typeof file === "string" ? entriesOf(readFileSync(file, "utf8")) : [];
			const spread = spreadOf(latencies(entries).map((one) => one.ms));
			say(`plain ${index} done ${JSON.stringify(spread)}`);
			const weights = {
				...(ready ? { ready } : {}),
				...(done ? { done } : {}),
			};
			return {
				entries,
				errors: readOr(`${log}.stderr`),
				process: { readyMs, ...weights },
			};
		}),
	);
	return {
		logs: ran.map((one) => one.entries),
		errors: ran.map((one) => one.errors),
		sent,
		processes: ran.map((one) => one.process),
		...(coldOpenMs === undefined ? {} : { coldOpenMs }),
	};
}

/**
 * Start one plain pi in `cwd` until it listens and end it, paying the
 * transpile into plain's jiti cache before the timed pis start, and
 * say how long that start took.
 */
async function warmPlain(
	cwd: string,
	env: Record<string, string>,
): Promise<number> {
	const startedAt = performance.now();
	const client = rpcClient(
		{
			command: process.execPath,
			args: [join(packageDir ?? "", "dist/bundle/cli.js"), "--mode", "rpc"],
		},
		cwd,
		env,
		join(out, "plain-warming.rpc.log"),
	);
	await client.request({ type: "get_state" });
	const ms = Math.round(performance.now() - startedAt);
	await client.close();
	say(`plain cold open ${ms} ms`);
	return ms;
}

/**
 * Take a steer or abort turn through plain pi as the hosted side does:
 * its answer held until asked for, then the steer sent and the answer
 * let go, or the abort sent, which cuts the request it holds.
 */
async function heldPlain(
	client: ReturnType<typeof rpcClient>,
	turn: Turn,
): Promise<void> {
	provider.hold(turn.tag);
	const settled = client.prompt(turn.prompt, turnMs);
	// Awaited below; a failure before then is its to report.
	settled.catch(() => undefined);
	await tried(
		provider.held(turn.tag, turnMs),
		`plain ${turn.tag}'s answer was never asked for`,
	);
	await tried(
		client.request(
			turn.kind === "steer"
				? { type: "steer", message: steerOf(turn.tag) }
				: { type: "abort" },
		),
		`plain ${turn.tag}'s ${turn.kind}`,
	);
	// A steer is pending once pi answers it; an abort has cut the request.
	if (turn.kind === "steer") provider.release(turn.tag);
	await tried(settled, `plain ${turn.tag}`);
	provider.release(turn.tag);
}

/** A process's weight from its rollup, or undefined once it has gone. */
function weighed(pid: number | undefined): Rollup | undefined {
	if (pid === undefined) return undefined;
	try {
		return rollupOf(readFileSync(`/proc/${pid}/smaps_rollup`, "utf8"));
	} catch {
		// Gone, or no rollup here: counted as unread in the report.
		return undefined;
	}
}

/**
 * A match for the first settling after a job's report is heard: the
 * report is a message neither the model's nor a tool's, holding what
 * the job printed.
 */
function reportSettled(): (event: RpcEvent) => boolean {
	let heard = false;
	return (event) => {
		const message = isRecord(event.message) ? event.message : undefined;
		if (
			event.type === "message_end" &&
			message !== undefined &&
			message.role !== "assistant" &&
			message.role !== "toolResult" &&
			JSON.stringify(message).includes(JOB_SAYS)
		)
			heard = true;
		return heard && event.type === "agent_settled";
	};
}

/**
 * A barrier for `parties`: each calls it with how many turns it has done,
 * and all wait until the last arrives, which runs `then` first.
 */
function barrierOf(
	parties: number,
	then: (done: number) => Promise<void>,
): (done: number) => Promise<void> {
	let arrived = 0;
	let most = 0;
	let release: () => void = () => {};
	let gate = new Promise<void>((open) => {
		release = open;
	});
	return async (done) => {
		arrived += 1;
		most = Math.max(most, done);
		const waiting = gate;
		if (arrived < parties) return waiting;
		arrived = 0;
		const opening = release;
		gate = new Promise<void>((open) => {
			release = open;
		});
		await tried(then(most), "checkpoint");
		most = 0;
		opening();
		return waiting;
	};
}

/**
 * The host's weight once it holds none of `ids`' sessions. Parked is
 * said before the host has closed a conversation's runtime and let its
 * session go, and a parked conversation stays listed, so this weighs
 * again until the weighing names none of them. One still held at the
 * end is a fault, and the last weighing stands.
 */
async function weighedOnceLetGo(
	host: ScreenHost,
	ids: readonly string[],
	done: number,
): Promise<Weight> {
	const until = Date.now() + PARK_MS;
	for (;;) {
		const weighed = await host.weigh();
		const held = ids.filter((id) => weighed.sessions.includes(id));
		if (held.length === 0) return weighed;
		if (Date.now() > until) {
			fault(`${held.join(", ")} parked but still held at ${done} turns`);
			return weighed;
		}
		await new Promise((later) => setTimeout(later, REWEIGH_EVERY_MS));
	}
}

/** Wait for `work`, counting its failure as a fault saying `what`. */
async function tried(work: Promise<unknown>, what: string): Promise<void> {
	await work.catch((error: unknown) => fault(`${what}: ${String(error)}`));
}

/** A log past its first `from` bytes, or nothing while it isn't written yet. */
function sinceOf(file: string, from: number): string {
	let handle: number;
	try {
		handle = openSync(file, "r");
	} catch {
		// pi writes a conversation's log once its first answer comes.
		return "";
	}
	try {
		const size = statSync(file).size;
		const length = Math.max(0, size - from);
		const buffer = Buffer.alloc(length);
		readSync(handle, buffer, 0, length, size - length);
		return buffer.toString("utf8");
	} finally {
		closeSync(handle);
	}
}

function sizeOf(file: string): number {
	try {
		return statSync(file).size;
	} catch {
		// A conversation that has had no answer yet has no log.
		return 0;
	}
}

function readOr(file: string): string {
	try {
		return readFileSync(file, "utf8");
	} catch {
		// A pi that wrote nothing to stderr left no file.
		return "";
	}
}

/** The lines of what a process wrote that say something went wrong. */
function errorsIn(written: string): string[] {
	return written.split("\n").filter((line) => /error|fail|warn/i.test(line));
}

/** A promise settled once `ms` have passed. */
function waited(ms: number): Promise<void> {
	return new Promise((done) => setTimeout(done, ms));
}

function sum(values: readonly number[]): number {
	return values.reduce((all, value) => all + value, 0);
}
