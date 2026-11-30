/**
 * The engine as the host runs it: each step of a host's life is a node
 * process of its own, sealed from this session's environment, driving
 * createEngine through SessionHost with pi's own runtime, a scripted
 * provider and a probe extension. A folder outlives a step, so the next
 * step plays the host's next start. Runs on a pi built with the host's
 * patches, found as tests/host/end-to-end/support/host-pi.ts finds it;
 * without one each case is skipped saying how to get one, and fails
 * under `pnpm test:host`. tests/host/engine/README.md says more. Long
 * because each case is a step or two of one host's life, and they share
 * the steps, the folders and the sealed environment they run in.
 */
import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Started } from "../../support/spawns.ts";
import { hostPiFor } from "../end-to-end/support/host-pi.ts";
import { itOnlyOn } from "../end-to-end/support/only-on.mts";

/** A case that reads what a host holds open from /proc, which only Linux has. */
const onLinux = itOnlyOn("linux", "it reads a host's open logs from /proc");

/** A case that a host's tool processes are found and ended in, which only Linux's /proc lets a host do. */
const reapsOnLinux = itOnlyOn("linux", "it finds tool processes in /proc");

const run = promisify(execFile);
/** The host's pi, found again for each case, which skips or fails without one. */
let packageDir = "";
const FIXTURE = join(import.meta.dirname, "fixtures", "hosted-engine.mts");
/** The entry script a pi install's package names as its pi command. */
function piBin(root: string): string {
	const manifest: { bin?: { pi?: string } } = JSON.parse(
		readFileSync(join(root, "package.json"), "utf8"),
	);
	return manifest.bin?.pi ?? "";
}

/**
 * How long before its case's own timeout a step is given up as hung, so
 * it fails by its own name and what it said, not as a case timed out.
 * Every case's limit carries it on top, so the guard falls where the
 * case's own timeout fell before it, and passes every case that passed.
 */
const HANG_SAID_MS = 10_000;

/** A few host starts in a row, each loading pi's whole package. */
const HOST_LIFE_MS = 90_000 + HANG_SAID_MS;

/**
 * A host's life plus the fixture's 60 s wait for a held build, so a build
 * that never reaches its hold fails by that wait's name, not the case's
 * timeout, however long the host took to start.
 */
const HELD_BUILD_LIFE_MS = HOST_LIFE_MS + 60_000;

/**
 * A step that loads this whole harness into its conversation, the first
 * of a run with nothing transpiled yet (`TRANSPILED`). On a lent builder
 * under load one took 17 to 84 s by 30 November, and the background
 * case timed out at a host's life 4 times in about 60 runs.
 */
const HARNESS_STEP_LIFE_MS = HOST_LIFE_MS * 2;

/** When the running case began and when it times out, set as each case starts. */
let caseStartedAt = 0;
let caseEndsAt = Number.POSITIVE_INFINITY;
beforeEach(({ task }) => {
	caseStartedAt = Date.now();
	caseEndsAt = caseStartedAt + task.timeout;
});

/**
 * How long a step may run before it is given up as hung: what its case
 * has left, less {@link HANG_SAID_MS}, so a case of several steps shares
 * its own limit among them as it always did. A step that comes once its
 * case's time is spent fails saying so, not naming itself as hung.
 */
function hangAfterMs(scenario: string): number {
	const left = caseEndsAt - HANG_SAID_MS - Date.now();
	if (left <= 0)
		throw new Error(
			`the case's time ran out before its ${scenario} step began; an earlier step took it`,
		);
	return left;
}

/** Whether a step's failure is its hang guard's kill, not output past its buffer. */
function hung(error: { killed?: boolean; code?: unknown }): boolean {
	return (
		error.killed === true && error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER"
	);
}

/**
 * Where every step's pi keeps what jiti transpiled, shared by the run as
 * a live pi's temp folders share /tmp/jiti. jiti keeps it under
 * tmpdir()/jiti, so a step's fresh temp folder of its own transpiled
 * the whole harness again: 32 s a harness step on optimus on 30
 * November, against 7 s with what an earlier step left.
 */
const TRANSPILED = mkdtempSync(join(tmpdir(), "hosted-engine-jiti-"));
afterAll(() => rmSync(TRANSPILED, { recursive: true, force: true }));

interface Seen {
	readonly sessionId?: string;
	readonly sameId?: boolean;
	readonly file?: string | boolean;
	readonly transcript?: readonly string[];
	readonly state?: string;
	readonly after?: string;
	readonly keysSeen: readonly string[];
	/** Whether the host collected while one build was held in its load and another had settled. */
	readonly collectedWhileHeld?: boolean;
	/** The keys a budget's conversation sent for its turn and its warm, then a personal one's. */
	readonly budgetKeys?: {
		readonly turn: readonly string[];
		readonly warm: readonly string[];
		readonly personal: readonly string[];
	};
	/** The header the provider's extension registration sets, on each request that carried it. */
	readonly registeredHeadersSeen: readonly string[];
	readonly ran: number;
	readonly childrenAlive: readonly number[];
	/** What still ran once a resume had reaped, before the step closed it. */
	readonly resumed?: readonly number[];
	readonly probe: readonly Record<string, string>[];
	/** The subagent install the probe extension found each time it loaded. */
	readonly installs: readonly {
		readonly node: string;
		readonly entry: string;
		readonly packageDir?: string;
	}[];
	readonly reported: readonly string[];
	readonly piVersion: string;
	/** The request each launch environment was derived for, in that run. */
	readonly derived: readonly string[];
	readonly env?: Readonly<Record<string, unknown>>;
	/** Whether a start left the conversation parked, as one that parked before it. */
	readonly rests?: boolean;
	/** What leaving it to the next start answered: `left`, or why it couldn't be. */
	readonly left?: string;
	/** What the conversation's screen was handed to show as it started. */
	readonly diagnostics?: readonly { type: string; message: string }[];
	/**
	 * The background work the engine counted, before and after an extension
	 * handed some off, in all and in that conversation, and in one it never held.
	 */
	readonly background?: {
		readonly before: number;
		readonly during: number;
		readonly own: number;
		readonly unheld: number;
	};
	/** A carry's hold on a conversation: the background counted and what a restart waits on, and its reload, while held and after. */
	readonly carryHeld?: {
		readonly before: number;
		readonly during: number;
		readonly after: number;
		readonly holding: readonly string[];
		readonly reloadDuring: string;
		readonly reloadAfter: string;
	};
	/** A waiting move's hold on a conversation: how its reloads went, the follower's and another's, while held and after. */
	readonly moveHeld?: {
		readonly yieldingDuring: string;
		readonly otherDuring: string;
		readonly yieldingAfter: string;
	};
	/** What a restart would wait on of a heavy run, before and while the host drains, and what the drain said goes. */
	readonly heavyHeld?: {
		readonly holding: readonly string[];
		readonly drained: readonly string[];
		readonly holdingDrained: readonly string[];
	};
	/** Each rebind a screen was asked for, and whether the host still held the conversation replaced, its close not begun. */
	readonly rebounds?: readonly {
		readonly sessionId: string;
		readonly previousId: string;
		readonly previousOpen: boolean;
	}[];
	/** Which conversation each probe load and event ran as, beside the one pi named. */
	readonly as: readonly {
		readonly at: string;
		readonly reason?: string;
		readonly id?: string;
		readonly ambient: string | null;
	}[];
	/** What the engine told the service of conversations becoming others. */
	readonly became: readonly {
		readonly previousId: string;
		readonly sessionId: string;
		readonly held: string;
	}[];
	/** What the engine told the service of conversations ending themselves. */
	readonly ended: readonly {
		readonly sessionId: string;
		readonly why: string;
	}[];
	readonly firstId?: string;
	readonly firstViewed?: boolean;
	readonly held?: readonly string[];
	/** How its host held a conversation whose park was refused, before its close. */
	readonly runsOn?: string;
	/** Each conversation a screen was told closed, and each told it parks. */
	readonly screensClosed?: readonly string[];
	readonly screensParked?: readonly string[];
	readonly bothIds?: readonly string[];
	readonly header?: Readonly<Record<string, unknown>>;
	readonly refused?: string;
	/** What each roll entry a parked conversation's log holds, in the order written. */
	readonly rolled?: readonly unknown[];
	/** Whether a close for good left the calls a park carried recorded. */
	readonly recordLeft?: boolean;
	/** The warms a parked conversation's host kept for its next start. */
	readonly pending?: number;
	/** How the host held each conversation's log open at each point, one `read` or `write` a descriptor. */
	readonly logs?: Readonly<Record<string, unknown>>;
	/**
	 * What a resumed, an adopted and a switched-to conversation held of
	 * their compacted logs; whether the switched-to one was closed before
	 * the switch; whether the switch opened its log; and whether kept
	 * history ran on the host's pi-ai, which pins the fixture's hook order,
	 * not the engine's late import.
	 */
	readonly keptHistory?: Readonly<Record<string, unknown>>;
	/** Whether a fresh host's first resume held the view's record, and the probe's own once its load said it stays behind. */
	readonly resumedFirst?: Readonly<Record<string, unknown>>;
	/** The folder each opened conversation was given, opened through a symlink to the work folder. */
	readonly openedIn: readonly string[];
	/** The work folder's own path, past any symlink. */
	readonly work: string;
	/** The folder a resumed conversation's pi runs in, and the one its host holds it in. */
	readonly cwd?: string;
	readonly heldIn?: string;
	/** Each load of the extension the engine was given as pi's `-e` gives one. */
	readonly flagged: readonly unknown[];
	/** The process's listeners for each event, once pi loaded and once the step was done. */
	/** Whether an open on a waiting command answered while it still waited. */
	readonly answeredWhileWaiting?: boolean;
	/** Whether an attended open answered while its screen asked whether to trust its folder. */
	readonly answeredWhileAsking?: boolean;
	/** The trust question its screen was asked, and whether it named that conversation and folder. */
	readonly question?: {
		readonly asked: boolean;
		readonly cwd: boolean;
		readonly title: string;
		readonly labels: readonly string[];
	};
	/** The project folder of each trust question asked, in order. */
	readonly questionsFor?: readonly string[];
	readonly closingScreenClosed?: boolean;
	readonly closingHeld?: string;
	/** What the conversation with nobody to ask was told as it started. */
	readonly nobodySaid?: readonly { type: string; message: string }[];
	readonly swappedSaid?: readonly { type: string; message: string }[];
	readonly built?: readonly boolean[];
	/** What a conversation's screen was told failed after its start answered, and whether it was the one meant to. */
	readonly screenFailures?: readonly { lost: boolean; message: string }[];
	/** Each load of a project folder's own extension. */
	readonly projectLoads?: readonly { loaded: string }[];
	/** Which copy of a linked extension each load ran, once its link moved. */
	readonly linked?: readonly { copy: string }[];
	/** What the first conversation's extensions failed with once it reloaded. */
	readonly afterReload?: readonly string[];
	/** The children a turn started with a call that holds the loop, and where from. */
	readonly blocking?: readonly Started[];
	/** Every child a turn started, and how. */
	readonly started?: readonly string[];
	readonly listeners: {
		readonly atStart: Readonly<Record<string, number>>;
		readonly atEnd: Readonly<Record<string, number>>;
	};
}

const folders: string[] = [];
afterEach(() => {
	for (const folder of folders.splice(0)) {
		for (const pid of leftRunning(folder).filter(alive)) {
			try {
				process.kill(pid, "SIGKILL");
			} catch {
				// It ended between the look and the kill.
			}
		}
		rmSync(folder, { recursive: true, force: true });
	}
});

/** The pids a step's crashing tool left running, as it wrote them down. */
function leftRunning(folder: string): number[] {
	const file = join(folder, "children");
	return existsSync(file)
		? readFileSync(file, "utf8").split("\n").filter(Boolean).map(Number)
		: [];
}

/** Whether a process still runs, a zombie counting as ended. */
function alive(pid: number): boolean {
	try {
		return !/^\S+ \(.*\) Z /.test(readFileSync(`/proc/${pid}/stat`, "utf8"));
	} catch {
		// No such process.
		return false;
	}
}

/** A host's folder, with a home, runtime folder and temp folder of its own. */
function hostFolder(): string {
	const folder = mkdtempSync(join(tmpdir(), "hosted-engine-"));
	folders.push(folder);
	for (const name of ["home", "run", "tmp"])
		mkdirSync(join(folder, name), { recursive: true });
	symlinkSync(TRANSPILED, join(folder, "tmp", "jiti"));
	return folder;
}

/** A host's folder whose provider an extension registers, as Shopify's proxy registers anthropic. */
function registeredProviderFolder(): string {
	const folder = hostFolder();
	writeFileSync(join(folder, "provider-by-extension"), "");
	return folder;
}

/** A step's environment: none of this session's pi or credentials, and a home inside its folder. */
function sealedEnv(
	folder: string,
	extra: Readonly<Record<string, string>> = {},
): NodeJS.ProcessEnv {
	return {
		PATH: process.env.PATH ?? "",
		HOME: join(folder, "home"),
		XDG_RUNTIME_DIR: join(folder, "run"),
		TMPDIR: join(folder, "tmp"),
		...extra,
	};
}

/**
 * The scripted provider's key, for a step that compares a hosted pi with a
 * plain one: without it pi 1.6 has no model it can use, which its print
 * mode warns of and a hosted screen leaves to its own start screen.
 */
const PROVIDER_KEY = { SHOPIFY_PROXY_KEY: "faux-key" };

function args(folder: string, scenario: string): string[] {
	return ["--no-warnings", FIXTURE, packageDir, folder, scenario];
}

/** One step of a host's life, and what it printed. */
async function step(
	folder: string,
	scenario: string,
	extra: Readonly<Record<string, string>> = {},
): Promise<Seen> {
	const spentMs = Date.now() - caseStartedAt;
	const hangMs = hangAfterMs(scenario);
	const { stdout } = await run(process.execPath, args(folder, scenario), {
		env: sealedEnv(folder, extra),
		timeout: hangMs,
		killSignal: "SIGKILL",
	}).catch((error: { killed?: boolean; code?: unknown; stderr?: string }) => {
		if (!hung(error)) throw error;
		const said = error.stderr?.trim() || "nothing";
		throw new Error(
			`the ${scenario} step hung, ending nothing in ${hangMs} ms, after its case's earlier steps took ${spentMs} ms; it said: ${said}`,
		);
	});
	return JSON.parse(stdout);
}

/** What a plain pi on the same folder, settings and environment does with `words`. */
async function plainPi(
	folder: string,
	words: string,
	extra: Readonly<Record<string, string>> = {},
): Promise<{ type: string; message: string }[]> {
	const running = run(
		process.execPath,
		[join(packageDir, "dist", "bundle", "cli.js"), "-p", words],
		{ cwd: join(folder, "work"), env: sealedEnv(folder, extra) },
	);
	// pi reads piped stdin into its prompt, waiting for its end, so it gets
	// an empty one at once.
	running.child.stdin?.end();
	const { stderr } = await running.catch((error: { stderr?: string }) => {
		// pi's print mode exits 1 when an extension fails to load, after saying which.
		return { stderr: error.stderr ?? String(error) };
	});
	return [...stderr.matchAll(/^(Error|Warning): (.*)$/gm)].map(
		([, prefix, message]) => ({
			type: prefix === "Error" ? "error" : "warning",
			message: message ?? "",
		}),
	);
}

/** Each tool list the probe noted, in the order it noted them. */
function toolLists(folder: string): unknown[] {
	return readFileSync(join(folder, "tools.jsonl"), "utf8")
		.split("\n")
		.filter(Boolean)
		.map((line) => JSON.parse(line));
}

/** A step that dies of a signal; answers the signal. */
async function killedStep(
	folder: string,
	scenario: string,
): Promise<string | null> {
	try {
		await run(process.execPath, args(folder, scenario), {
			env: sealedEnv(folder),
		});
		return null;
	} catch (error) {
		if (error instanceof Error && "signal" in error)
			return typeof error.signal === "string" ? error.signal : null;
		throw error;
	}
}

describe("the host's engine", () => {
	beforeEach(({ skip }) => {
		packageDir = hostPiFor(skip);
	});

	it(
		"answers a conversation's first words with the conversation's own key, and closes it",
		async () => {
			const seen = await step(hostFolder(), "open");
			expect(
				seen.sameId,
				"pi's session is the conversation the host named",
			).toBe(true);
			expect(seen.transcript).toEqual([
				"system: ",
				"user: hi",
				"assistant: hello there",
			]);
			expect(seen.keysSeen).toEqual(["first-key"]);
			expect(seen.state).toBe("idle");
			expect(seen.after).toBe("gone");
			expect(seen.derived, "the launch is derived once, at open").toEqual([
				"open",
			]);
			expect(seen.env).toEqual({
				openedAs: "open",
				marker: seen.sessionId,
				settings: expect.objectContaining({
					harness: "pi",
					harness_version: seen.piVersion,
					surface: "background",
					launch_mode: "fresh",
					model_source: "cli",
					reasoning_source: "default",
				}),
			});
			expect(seen.probe).toEqual([
				{ event: "session_start", reason: "startup" },
				{ event: "stamp", how: "closed" },
				{ event: "session_shutdown", reason: "quit" },
			]);
			expect(seen.ended, "a closed conversation is said to have ended").toEqual(
				[{ sessionId: seen.sessionId, why: "closed" }],
			);
			expect(
				seen.openedIn,
				"pi works in the folder's own path, as process.cwd() would name it",
			).toEqual([seen.work]);
			expect(
				seen.flagged,
				"an extension the engine is given loads as pi's -e loads it",
			).toEqual([{ loaded: true }]);
			expect(
				seen.listeners.atEnd,
				"a conversation opened and closed leaves the process's listeners as pi left them",
			).toEqual(seen.listeners.atStart);
			expect(seen.reported).toEqual([]);
		},
		HOST_LIFE_MS,
	);

	it(
		"becomes a new conversation from an extension's command, held before pi builds it, and resumes it after a restart",
		async () => {
			const folder = hostFolder();
			const seen = await step(folder, "replace");
			const first = seen.firstId ?? "";
			const next = seen.sessionId ?? "";
			expect(next).not.toBe(first);
			expect(
				seen.became,
				"the service holds it first, before the host registers it",
			).toEqual([{ previousId: first, sessionId: next, held: "not yet" }]);
			expect(
				seen.ended,
				"the conversation it was ends as replaced; a host stopping ends nothing",
			).toEqual([{ sessionId: first, why: "replaced" }]);
			expect(
				seen.firstViewed,
				"the conversation it was has no view left once replaced",
			).toBe(false);
			expect(seen.held).toEqual([next]);
			expect(seen.transcript).toEqual([
				"system: ",
				"user: and you",
				"assistant: fine, thanks",
			]);
			expect(seen.header).toEqual(
				expect.objectContaining({ type: "session", id: next }),
			);
			expect(
				seen.derived,
				"the launch carries over, never derived again",
			).toEqual(["open"]);
			expect(seen.env).toEqual({
				openedAs: "open",
				marker: next,
				settings: expect.objectContaining({ launch_mode: "fresh" }),
			});
			expect(
				seen.as,
				"each load and event runs as the conversation it belongs to",
			).toEqual([
				{ at: "load", ambient: first },
				{ at: "session_start", reason: "startup", id: first, ambient: first },
				{ at: "session_shutdown", reason: "new", id: first, ambient: first },
				{ at: "load", ambient: next },
				{ at: "session_start", reason: "new", id: next, ambient: next },
				{ at: "session_shutdown", reason: "quit", id: next, ambient: next },
			]);
			expect(seen.reported).toEqual([]);
			const resumed = await step(folder, "resume");
			expect(resumed.sessionId).toBe(next);
			expect(
				resumed.sameId,
				"a restart resumes pi's session under the new id",
			).toBe(true);
			expect(resumed.transcript).toEqual([
				"system: ",
				"user: and you",
				"assistant: fine, thanks",
				"user: are you there",
				"assistant: after the restart",
			]);
			expect(resumed.env).toEqual({
				openedAs: "open",
				marker: next,
				settings: expect.objectContaining({ launch_mode: "restore" }),
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"refuses to resume a file another conversation holds, before tearing anything down",
		async () => {
			const seen = await step(hostFolder(), "replace-held");
			expect(seen.refused).toMatch(/open in the host already/);
			expect(seen.held).toEqual(seen.bothIds);
			expect(seen.became).toEqual([]);
			expect(
				seen.probe.filter((line) => line.reason === "resume"),
				"pi never began the switch",
			).toEqual([]);
			expect(seen.transcript).toEqual([
				"system: ",
				"user: hi",
				"assistant: hello there",
				"user: still there",
				"assistant: still here",
			]);
			expect(seen.reported).toEqual([]);
		},
		HOST_LIFE_MS,
	);

	it(
		"has the host's own pi pinned for subagents before any extension loads",
		async () => {
			const seen = await step(hostFolder(), "open");
			const root = realpathSync(packageDir);
			expect(seen.installs).toEqual([
				{
					node: realpathSync(process.execPath),
					entry: join(root, piBin(root)),
					packageDir: root,
				},
			]);
			const [install] = seen.installs;
			const said = await run(
				install?.node ?? "",
				[install?.entry ?? "", "--version"],
				{
					env: {
						PATH: process.env.PATH ?? "",
						HOME: join(hostFolder(), "home"),
						PI_PACKAGE_DIR: root,
					},
				},
			);
			expect(
				`${said.stdout}${said.stderr}`.trim(),
				"the pinned pi runs, and is the pi the host loaded",
			).toContain(seen.piVersion);
		},
		HOST_LIFE_MS,
	);

	it(
		"counts the background work a conversation's job host holds, which a restart would end",
		async () => {
			const seen = await step(hostFolder(), "background");
			expect(seen.probe).toContainEqual({ event: "job", started: "true" });
			expect(seen.background).toEqual({
				before: 0,
				during: 1,
				own: 1,
				unheld: 0,
			});
		},
		HARNESS_STEP_LIFE_MS,
	);

	it(
		"gives a hosted conversation every tool a plain pi on the same settings has",
		async () => {
			const folder = hostFolder();
			const seen = await step(folder, "tools", PROVIDER_KEY);
			const plainSaid = await plainPi(folder, "/tools-probe", PROVIDER_KEY);
			const hostedSaid = (seen.diagnostics ?? []).filter(
				({ type }) => type !== "info",
			);
			expect(hostedSaid, "what the hosted screen shows as it starts").toEqual(
				plainSaid,
			);
			expect(plainSaid, "what plain pi says as it starts").toEqual([]);
			expect(seen.diagnostics, "the screen is handed a list").toBeDefined();
			const [hosted, plain, ...more] = toolLists(folder);
			expect(more).toEqual([]);
			expect(hosted).toEqual(plain);
			expect(hosted).toEqual(
				expect.arrayContaining([
					expect.objectContaining({ name: "tool_search", declared: true }),
					expect.objectContaining({ name: "codemode" }),
					expect.objectContaining({ name: "spend", exposure: "deferred" }),
					expect.objectContaining({ name: "subagent", exposure: "deferred" }),
					expect.objectContaining({ name: "review_see", declared: true }),
				]),
			);
		},
		// A hosted step and a plain pi, one after the other, each loading the
		// whole harness.
		HARNESS_STEP_LIFE_MS * 2,
	);

	// A host runs every conversation on one loop, so a child one of them
	// starts with spawnSync, execFileSync or execSync holds them all until
	// it exits: 903 ms of one turn in a soak of twelve (13 November). This
	// covers one turn on this package from its prompt to idle, a bash call
	// included, and whatever timers fire meanwhile; not a conversation's
	// start, nor tools the turn doesn't call.
	it(
		"starts no child that holds the loop in a turn on this package",
		async () => {
			const seen = await step(hostFolder(), "turn-children");
			expect(seen.ran, "the turn's bash call ran").toBe(1);
			expect(seen.transcript?.at(-1)).toBe("assistant: done");
			expect(seen.started, "the watch saw the bash call start").not.toEqual([]);
			expect(seen.blocking, "children that held the loop").toEqual([]);
		},
		HARNESS_STEP_LIFE_MS,
	);

	it(
		"sends a refused request once more on a renewed key",
		async () => {
			const seen = await step(hostFolder(), "renew");
			expect(seen.keysSeen).toEqual(["first-key", "second-key"]);
			expect(seen.transcript).toEqual([
				"system: ",
				"user: hi",
				"assistant: hello again",
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"sends the host's key, under both names it goes by, over one a conversation's launch names for itself",
		async () => {
			const gateway = await step(hostFolder(), "own-key");
			expect(gateway.keysSeen, "the gateway key the provider was sent").toEqual(
				["first-key"],
			);
			const proxy = await step(hostFolder(), "own-proxy-key");
			expect(proxy.keysSeen, "the proxy key the provider was sent").toEqual([
				"first-key",
			]);
		},
		HOST_LIFE_MS,
	);

	// A team's quest draws on its agent's key, which the quest workflow
	// lays over the conversation's environment. The host wrote its own key
	// over it on every request, so from 17 to 18 November Delta's hosted
	// conversations logged $170.55 and Delta's key was billed nothing.
	it(
		"sends a budget's key for a conversation on it, warms included, and the host's for one on none",
		async () => {
			const seen = await step(hostFolder(), "budget-key");
			expect(
				seen.reported.filter((line) => line.includes("Parked warm")),
				"no parked warm failed",
			).toEqual([]);
			expect(seen.budgetKeys).toEqual({
				turn: ["team-key"],
				warm: ["team-key"],
				personal: ["first-key"],
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"sends what only the host's process holds, unless the conversation names its own",
		async () => {
			const read = await step(hostFolder(), "host-read");
			expect(
				read.keysSeen,
				"the host's read, the conversation naming none",
			).toEqual(["the-host-read"]);
			const own = await step(hostFolder(), "own-read");
			expect(own.keysSeen, "the conversation's own, over the host's").toEqual([
				"its-own-read",
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"ends both conversations when pi fails to build the one an extension's command replaces another with, the new one first",
		async () => {
			const seen = await step(hostFolder(), "replace-lost");
			const first = seen.firstId ?? "";
			const next = seen.became[0]?.sessionId ?? "";
			const refused = seen.probe.find((line) => line.event === "new-refused");
			expect(
				refused?.error ?? "",
				`the command's new session fails, saying why (the prompt said: ${seen.refused ?? ""})`,
			).not.toBe("");
			expect(next, "pi named the conversation it was becoming").not.toBe("");
			expect(
				seen.ended,
				"the one it was becoming ends, then the one it was",
			).toEqual([
				{ sessionId: next, why: "pi failed to build it" },
				{ sessionId: first, why: "pi failed to replace it" },
			]);
			expect(seen.held, "the host holds neither").toEqual([]);
		},
		HOST_LIFE_MS,
	);

	it(
		"rebinds the screen to the conversation an extension's command becomes before the one it was ends",
		async () => {
			const seen = await step(hostFolder(), "replace-rebound");
			const next = seen.became[0]?.sessionId ?? "";
			expect(
				seen.rebounds,
				"one rebind, onto the new conversation, before the old one's close begins",
			).toEqual([
				{ sessionId: next, previousId: seen.firstId, previousOpen: true },
			]);
			expect(seen.ended, "the conversation it was ends as replaced").toEqual([
				{ sessionId: seen.firstId, why: "replaced" },
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"keeps a conversation whose build fails once the host holds it, parked",
		async () => {
			const seen = await step(hostFolder(), "start-fails");
			expect(seen.refused, "the open fails, saying why").not.toBe("");
			expect(seen.state, "the host still holds it, parked").toBe("parked");
			expect(
				seen.recordLeft,
				"its close for good stops what a park carried",
			).toBe(false);
		},
		HOST_LIFE_MS,
	);

	it.each([
		["is built", "open-collected"],
		["fails", "start-fails-collected"],
		["is built beside a start asking its person", "asking-collected"],
	])(
		"collects what a conversation's load left once its build %s, with nothing else to stir it",
		async (_settled, scenario) => {
			const seen = await step(hostFolder(), scenario);
			expect(seen.reported).toContainEqual(
				expect.stringMatching(/^Collected while quiet in \d+ ms/),
			);
		},
		HOST_LIFE_MS,
	);

	it(
		"holds the quiet collection while a build is under way, and collects once it settles",
		async () => {
			// The scenario itself fails, naming what never came, when no
			// collection follows the held build's settle.
			const seen = await step(hostFolder(), "held-build-collected");
			expect(
				seen.collectedWhileHeld,
				"a collection came while a build was under way",
			).toBe(false);
		},
		HELD_BUILD_LIFE_MS,
	);

	it(
		"counts a carry under way as what a restart waits on, and refuses a reload until it lets go",
		async () => {
			const seen = await step(hostFolder(), "carry-held");
			expect(seen.carryHeld).toEqual({
				before: 0,
				during: 1,
				after: 0,
				holding: [`${seen.firstId}: a carry to penelope`],
				reloadDuring:
					"its work is being carried to penelope, and a reload would end the carry part-way",
				reloadAfter: "reloaded",
			});
		},
		HOST_LIFE_MS,
	);

	// 5BACCAC3's F98 on #2029: the host's reload waits for the run to
	// end, as the follower's still-wait does, so a move taken as it
	// settles was stopped unwritten there too. The reload is asked and
	// the move taken while a run is under way (5BACCAC3's F127), so only
	// a look after the wait for idle refuses it.
	it(
		"refuses the follower's reload once idle while a move waits, and lets another go",
		async () => {
			const seen = await step(hostFolder(), "move-held");
			expect(seen.moveHeld).toEqual({
				yieldingDuring:
					"a move to background waits, and a reload would stop it unwritten",
				otherDuring: "reloaded",
				yieldingAfter: "reloaded",
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"names only a conversation's heavy run as what a drain says goes, and each run it holds as what a restart waits on",
		async () => {
			const seen = await step(hostFolder(), "heavy-held");
			const run = (label: string) =>
				expect.stringMatching(
					new RegExp(`^${seen.firstId}: \\S+ probe: ${label}$`),
				);
			const heavy = run("nix-offload there --changed");
			const light = run("held");
			const asked = seen.heavyHeld;
			expect(
				asked?.drained,
				"what the drain says goes: the heavy run alone",
			).toEqual([heavy]);
			for (const [held, when] of [
				[asked?.holding, "before the drain"],
				[asked?.holdingDrained, "while draining"],
			] as const) {
				expect(held, `what a restart waits on ${when}`).toHaveLength(2);
				expect(held, `what a restart waits on ${when}`).toEqual(
					expect.arrayContaining([heavy, light]),
				);
			}
		},
		HARNESS_STEP_LIFE_MS,
	);

	it(
		"warms a parked conversation's cache on its own key, once the host has let it go",
		async () => {
			const seen = await step(hostFolder(), "warm-parked");
			expect(
				seen.reported.filter((line) => line.includes("Parked warm")),
				"no parked warm failed",
			).toEqual([]);
			expect(seen.keysSeen, "its turn, then its warm").toEqual([
				"first-key",
				"first-key",
			]);
			expect(seen.pending, "the warm waits for its next start").toBe(1);
		},
		HOST_LIFE_MS,
	);

	// #2249 F8: the engine's half of a park its host refused after the ask.
	it(
		"tells a conversation its host refused its park, and closes it as one awake",
		async () => {
			const seen = await step(hostFolder(), "park-refused");
			expect(
				seen.probe.filter((line) => line.event === "park-refused"),
				"its own bus heard why",
			).toEqual([{ event: "park-refused", why: expect.stringMatching(/\S/) }]);
			expect(seen.runsOn, "it runs on, idle as it was").toBe("idle");
			expect(seen.screensParked, "its close is no park").toEqual([]);
			expect(seen.screensClosed).toEqual([seen.sessionId]);
		},
		HOST_LIFE_MS,
	);

	// The engine's half of saying a roll in the log, which rolled.test.ts holds alone.
	// A window viewing it no longer keeps it on stale code, so it rolls as well.
	it.each([
		["no window views it", "park-rolls"],
		["a window views it", "park-rolls-viewed"],
	])(
		"says in a rolling conversation's log, as it parks where %s, the code it rolls from and onto",
		async (_where, scenario) => {
			const seen = await step(hostFolder(), scenario);
			expect(seen.held, "the park let it go").toBe("let go");
			expect(seen.rolled, "one entry, naming the code").toEqual([
				{ from: "code-before", onto: "code-after", at: expect.any(String) },
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"says once more, and only once, that the host wakes it, where its park carries a bash call",
		async () => {
			const seen = await step(hostFolder(), "park-rolls-carrying");
			const [rolled] = seen.rolled ?? [];
			expect(
				seen.rolled,
				"the roll, then its wake, though the carry was said twice",
			).toEqual([
				{ from: "code-before", onto: "code-after", at: expect.any(String) },
				{ ...(rolled as object), wakes: true },
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"says nothing of a roll in the log of a conversation that parks where its host's roll names no code",
		async () => {
			const seen = await step(hostFolder(), "park-rolls-unnamed");
			expect(seen.held, "the park let it go").toBe("let go");
			expect(seen.rolled, "no roll entry").toEqual([]);
		},
		HOST_LIFE_MS,
	);

	it(
		"keeps warming a conversation that rests parked through the host's restart",
		async () => {
			const folder = hostFolder();
			const parked = await step(folder, "park-to-restart");
			expect(parked.held, "the park let it go").toBe("let go");
			const seen = await step(folder, "warm-resting");
			expect(seen.rests, "its next start leaves it parked").toBe(true);
			expect(
				seen.reported.filter((line) => line.includes("Parked warm")),
				"no parked warm failed",
			).toEqual([]);
			expect(seen.keysSeen, "only its warm, on its own key").toEqual([
				"first-key",
			]);
			expect(seen.pending, "the warm waits for its wake").toBe(1);
		},
		2 * HOST_LIFE_MS,
	);

	// A warm's runtime loads no extensions, so a provider one registered, as
	// Shopify's proxy registers anthropic, failed every warm on 14 November
	// with "Provider is not configured".
	it(
		"warms a parked conversation through the provider its extension registered",
		async () => {
			const folder = registeredProviderFolder();
			const seen = await step(folder, "warm-parked");
			expect(
				seen.reported.filter((line) => line.includes("Parked warm")),
				"no parked warm failed",
			).toEqual([]);
			expect(seen.keysSeen, "its turn, then its warm").toEqual([
				"first-key",
				"first-key",
			]);
			expect(
				seen.registeredHeadersSeen,
				"both with the registration's headers",
			).toEqual(["its-extension", "its-extension"]);
			expect(seen.pending, "the warm waits for its next start").toBe(1);
		},
		HOST_LIFE_MS,
	);

	it(
		"warms one resting parked through the host's restart on the provider its extension registered",
		async () => {
			const folder = registeredProviderFolder();
			const parked = await step(folder, "park-to-restart");
			expect(parked.held, "the park let it go").toBe("let go");
			const seen = await step(folder, "warm-resting");
			expect(seen.rests, "its next start leaves it parked").toBe(true);
			expect(
				seen.reported.filter((line) => line.includes("Parked warm")),
				"no parked warm failed",
			).toEqual([]);
			expect(seen.keysSeen, "only its warm, on its own key").toEqual([
				"first-key",
			]);
			expect(
				seen.registeredHeadersSeen,
				"with the registration's headers",
			).toEqual(["its-extension"]);
			expect(seen.pending, "the warm waits for its wake").toBe(1);
		},
		2 * HOST_LIFE_MS,
	);

	onLinux(
		"holds each conversation's log open to read for as long as it holds the conversation, parked or running",
		async () => {
			const seen = await step(hostFolder(), "logs-held");
			expect(seen.logs).toEqual({
				opened: ["read"],
				afterNew: { first: [], next: ["read"] },
				whileParked: ["read"],
				woken: ["read"],
				closed: [],
				closedParked: [],
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"holds only the kept history of a compacted log it resumes, adopts, or that a command switches it to",
		async () => {
			const seen = await step(hostFolder(), "kept-history");
			const held = {
				record: true,
				keptAfterItsParent: true,
				earlyHeld: false,
				userMessages: 3,
				forks: ["early", "kept", "after"],
			};
			expect(seen.keptHistory).toEqual({
				// Resumed and adopted logs are opened light; a switch holds the
				// manager pi built for it, which pi's own open read whole.
				resumed: { ...held, light: true },
				adopted: { ...held, light: true },
				replaced: { ...held, light: false },
				closedBefore: true,
				switchedTo: true,
				onHostPi: true,
				lightOpens: [],
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"leaves out the records a conversation's extensions say stay behind, though its log was held before they loaded",
		async () => {
			const folder = hostFolder();
			await step(folder, "compacted-to-come-back");
			const seen = await step(folder, "resumed-first");
			expect(seen.resumedFirst).toEqual({ record: true, probeRecord: false });
		},
		2 * HOST_LIFE_MS,
	);

	onLinux(
		"holds the log of one resting parked through the host's restart",
		async () => {
			const folder = hostFolder();
			await step(folder, "park-to-restart");
			const seen = await step(folder, "log-resting");
			expect(seen.rests, "its next start leaves it parked").toBe(true);
			expect(seen.logs).toEqual({ resting: ["read"] });
		},
		2 * HOST_LIFE_MS,
	);

	// F10 on #2423: the engine's own leaveToStart clears the marker its
	// park wrote, so its next start resumes it rather than resting it.
	onLinux(
		"leaves one resting parked to its next start, which resumes it",
		async () => {
			const folder = hostFolder();
			await step(folder, "park-to-restart");
			const left = await step(folder, "left-to-start");
			expect(left.rests, "rested as it parked").toBe(true);
			expect(left.left, "its marker cleared").toBe("left");
			const next = await step(folder, "log-resting");
			expect(next.rests, "its next start resumes it").toBe(false);
		},
		3 * HOST_LIFE_MS,
	);

	onLinux(
		"lets go of the log of one resting parked once a child runs it",
		async () => {
			const folder = hostFolder();
			await step(folder, "park-to-restart");
			const seen = await step(folder, "moved-out");
			expect(seen.rests, "its next start leaves it parked").toBe(true);
			expect(seen.logs).toEqual({ resting: ["read"], movedOut: [] });
		},
		2 * HOST_LIFE_MS,
	);

	it(
		"answers an open whose first words are a command still waiting on a person",
		async () => {
			const seen = await step(hostFolder(), "open-waiting");
			expect(
				seen.answeredWhileWaiting,
				"the open answers before the command's wait ends",
			).toBe(true);
			expect(seen.probe).toContainEqual({ event: "wait-started" });
		},
		HOST_LIFE_MS,
	);

	it(
		"trusts each folder as pi decides, asking an attended conversation's screen",
		async () => {
			const seen = await step(hostFolder(), "trust");
			expect(
				seen.projectLoads,
				"only the folders pi's store trusts or the person trusted load their own extension",
			).toEqual([{ loaded: "stored" }, { loaded: "asked" }]);
			expect(seen.questionsFor, "only attended opens are asked").toEqual([
				"asked",
				"closing",
			]);
			expect(seen.question).toMatchObject({ asked: true, cwd: true });
			expect(seen.question?.title).toMatch(/^Trust project folder\?\n/);
			expect(seen.question?.labels).toContain("Trust (this session only)");
			expect(
				seen.answeredWhileAsking,
				"the open answers before the person does",
			).toBe(true);
			expect(seen.built).toEqual([true, true, true]);
			expect(seen.nobodySaid).toEqual([
				{
					type: "warning",
					message: expect.stringMatching(/nobody\/? is not trusted/),
				},
			]);
			expect(
				seen.closingScreenClosed,
				"a close while asking tells the screen",
			).toBe(true);
			expect(seen.closingHeld).toBe("gone");
			expect(
				seen.reported,
				"a warning is one line, an error thrown keeps its kind",
			).toEqual([
				expect.stringMatching(/^Conversation [\w-]+: .*nobody is not trusted/),
				expect.stringMatching(/^Error: .*closed before it was built$/),
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"loads code planted in a trusted folder after the host first looked only once a person allows it",
		async () => {
			const seen = await step(hostFolder(), "planted-code");
			expect(
				seen.projectLoads,
				"the code found at the first look loads, planted code only once allowed, a reload leaves out code planted beside found code and the next loads it again once it is gone, and neither a no nor code changed while asked loads",
			).toEqual([
				{ loaded: "found" },
				{ loaded: "found" },
				{ loaded: "asked" },
			]);
			expect(seen.questionsFor, "only the attended opens are asked").toEqual([
				"asked",
				"refused",
				"swapped",
			]);
			expect(seen.question).toMatchObject({
				asked: true,
				labels: ["Yes", "No"],
			});
			expect(seen.question?.title).toMatch(
				/asked's \.pi holds code pi would run outside the sandbox \(1 file: \.pi\/extensions\/project\.ts\) that is new or changed since it was last allowed\.\nLoad it, as you would any program you run\?$/,
			);
			expect(seen.nobodySaid).toEqual([
				{
					type: "warning",
					message: expect.stringMatching(
						/planted's \.pi holds code .* only a conversation first opened there at a screen can allow it/,
					),
				},
			]);
			expect(seen.reported, "the reload's refusal reaches the journal").toEqual(
				[
					expect.stringMatching(
						/^Conversation [\w-]+: .*planted's \.pi holds code/,
					),
					expect.stringMatching(
						/^Conversation [\w-]+: .*found's \.pi holds code .*\.pi\/extensions\/beside\.ts.* loads leave out .* until it is allowed/,
					),
					expect.stringMatching(
						/^Conversation [\w-]+: .*swapped's \.pi code changed while you were asked/,
					),
				],
			);
			expect(seen.swappedSaid, "the swapped screen is told why").toEqual([
				{
					type: "warning",
					message: expect.stringMatching(/changed while you were asked/),
				},
			]);
		},
		HOST_LIFE_MS,
	);

	it(
		"answers an open its screen says is asking the person, and shows what fails after",
		async () => {
			const seen = await step(hostFolder(), "open-asking");
			expect(
				seen.answeredWhileAsking,
				"the open answers before the input handler's question is",
			).toBe(true);
			expect(seen.transcript).toEqual([
				"system: ",
				"user: ask me first",
				"assistant: went on",
			]);
			expect(seen.probe).toContainEqual({
				event: "input-asked",
				answer: "Yes",
			});
			expect(seen.screenFailures).toEqual([
				{ lost: true, message: expect.stringMatching(/^No model selected/) },
			]);
			expect(seen.reported).toEqual([
				expect.stringMatching(/No model selected/),
			]);
		},
		HOST_LIFE_MS,
	);

	// On 23 November a cell's conversation was dropped at a host's restart:
	// its tree had been released once its change merged, and pi refuses a
	// log whose folder is gone (WCJQSG [400576ca]).
	it(
		"resumes a conversation whose folder was released in the nearest folder that stands, telling it once",
		async () => {
			const folder = hostFolder();
			const opened = await step(folder, "open-in-tree");
			const left = opened.openedIn[0] ?? "";
			expect(left, "it opened in the tree").toBe(
				join(opened.work, "tree", "deep"),
			);
			rmSync(join(opened.work, "tree"), { recursive: true });

			const resumed = await step(folder, "resume");
			const told = (seen: Seen) =>
				(seen.transcript ?? []).filter((line) =>
					line.includes("is gone, so it opened in"),
				);

			expect(resumed.sameId, "it resumes, not refused by pi").toBe(true);
			expect(resumed.cwd, "in the nearest folder that stands").toBe(
				opened.work,
			);
			expect(resumed.heldIn, "the host holds it there too").toBe(opened.work);
			expect(told(resumed), resumed.transcript?.join("\n")).toEqual([
				expect.stringContaining(
					`was in, ${left}, is gone, so it opened in ${opened.work} instead`,
				),
			]);
			expect(resumed.transcript?.slice(-2)).toEqual([
				"user: are you there",
				"assistant: after the restart",
			]);
			expect(resumed.reported).toContain(
				`Conversation ${resumed.sessionId}'s folder ${left} is gone, so it opens in ${opened.work}`,
			);

			const again = await step(folder, "resume");
			expect(again.cwd).toBe(opened.work);
			expect(told(again), "told of the same move once").toHaveLength(1);
		},
		HOST_LIFE_MS,
	);

	it(
		"keeps a conversation never answered, and resumes it under its own id",
		async () => {
			const folder = hostFolder();
			const quiet = await step(folder, "open-quiet");
			expect(quiet.file, "pi's file is kept before any answer").toBe(true);
			expect(quiet.probe.at(-2)).toEqual({ event: "stamp", how: "signalled" });
			expect(quiet.ended, "a host stopping ends nothing").toEqual([]);
			const resumed = await step(folder, "resume");
			expect(resumed.sameId, "the resumed session keeps its id").toBe(true);
			expect(resumed.transcript).toEqual([
				"system: ",
				"user: are you there",
				"assistant: after the restart",
			]);
			expect(resumed.derived, "a resume replays the held launch").toEqual([]);
			expect(resumed.env).toEqual({
				openedAs: "open",
				marker: resumed.sessionId,
				settings: expect.objectContaining({
					harness_version: resumed.piVersion,
					launch_mode: "restore",
				}),
			});
		},
		HOST_LIFE_MS,
	);

	it(
		"loads a linked extension through where its link now points, once the copy it first loaded is gone",
		async () => {
			const seen = await step(hostFolder(), "extension-moved");
			expect(
				seen.afterReload,
				"a reload loads the moved extension's helper beside its entry",
			).toEqual([]);
			expect(
				seen.reported,
				"the next conversation's build loads every extension",
			).toEqual([]);
			expect(
				seen.linked,
				"the first build ran the first copy, the reload and the next build the second",
			).toEqual([{ copy: "first" }, { copy: "second" }, { copy: "second" }]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"carries on a conversation whose host was killed mid-tool, running the tool once",
		async () => {
			const folder = hostFolder();
			expect(await killedStep(folder, "crash")).toBe("SIGKILL");
			const left = leftRunning(folder);
			expect(
				left.filter(alive),
				"both commands outlive the killed host",
			).toHaveLength(2);
			const resumed = await step(folder, "resume");
			expect(resumed.ran).toBe(1);
			expect(
				resumed.childrenAlive,
				"the next start ends what the cut-off tool left, in its group or out",
			).toEqual([]);
			expect(resumed.transcript).toEqual([
				"system: ",
				"user: run it",
				"assistant: [toolCall]",
				"toolResult: Tool bash was interrupted by a restart and may have partially run",
				"assistant: after the restart",
				"user: are you there",
				"assistant: and again",
			]);
			const ordinary = await step(folder, "reopen");
			expect(ordinary.sessionId).toBe(resumed.sessionId);
			expect(ordinary.transcript).toEqual(resumed.transcript);
		},
		HOST_LIFE_MS,
	);

	// F35: a child's start on a key its siblings share must not end what
	// their tools left running; the supervisor sweeps for the dead.
	reapsOnLinux(
		"spares at a child's start what a host on its key left running",
		async () => {
			const folder = hostFolder();
			expect(await killedStep(folder, "crash")).toBe("SIGKILL");
			const left = leftRunning(folder);
			expect(left.filter(alive), "both outlive the killed host").toHaveLength(
				2,
			);
			const child = await step(folder, "child-start");
			expect(child.childrenAlive, "a child reaps nothing of its key's").toEqual(
				left,
			);
			const started = await step(folder, "start");
			expect(
				started.childrenAlive,
				"a realm host's start still ends them",
			).toEqual([]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"keeps through a park and the next host's start what an ended command left under its call's mark",
		async () => {
			const folder = hostFolder();
			const parked = await step(folder, "leave-and-park");
			const [marked, unmarked] = leftRunning(folder);
			expect(parked.held, "the park let it go").toBe("let go");
			expect(
				parked.childrenAlive,
				"the park ends only what carries no call's mark",
			).toEqual([marked]);
			expect(unmarked).toBeDefined();
			expect(parked.reported, "said as one line, not an error").toEqual([
				expect.stringMatching(/park what 1 ended command left$/),
			]);
			const started = await step(folder, "start");
			expect(
				started.childrenAlive,
				"the next host's start spares it, though its host is gone",
			).toEqual([marked]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"keeps through a restart's stop of a conversation never parked what an ended command left",
		async () => {
			const folder = hostFolder();
			const stopped = await step(folder, "leave-and-stop");
			const [marked] = leftRunning(folder);
			expect(stopped.held, "the stop let it go").toBe("let go");
			expect(
				stopped.childrenAlive,
				"the stop ends only what carries no call's mark",
			).toEqual([marked]);
			expect(stopped.reported, "said as one line, not an error").toEqual([
				expect.stringMatching(/stop what 1 ended command left$/),
			]);
			const started = await step(folder, "start");
			expect(started.childrenAlive, "the next host's start spares it").toEqual([
				marked,
			]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"keeps what an ended command left once its conversation is released while it runs",
		async () => {
			const folder = hostFolder();
			const released = await step(folder, "leave-and-release");
			const [marked] = leftRunning(folder);
			expect(released.held, "the release let it go").toBe("let go");
			expect(
				released.childrenAlive,
				"plain pi takes the conversation on, and keeps what its ended call left, as a close for good would not",
			).toEqual([marked]);
			expect(released.reported, "said as one line, not an error").toEqual([
				expect.stringMatching(/stop what 1 ended command left$/),
			]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"keeps what a park kept once its conversation is released while parked",
		async () => {
			const folder = hostFolder();
			await step(folder, "leave-and-park");
			const [marked] = leftRunning(folder);
			const released = await step(folder, "release-parked");
			expect(
				released.childrenAlive,
				"plain pi takes the conversation on, and keeps what it left",
			).toEqual([marked]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"ends what a park kept once its conversation is closed for good while parked",
		async () => {
			const folder = hostFolder();
			const parked = await step(folder, "leave-and-park");
			const [marked] = leftRunning(folder);
			expect(parked.childrenAlive, "the park kept it").toEqual([marked]);
			const closed = await step(folder, "close-parked");
			expect(
				closed.childrenAlive,
				"the close ends it, as the next host's start would not",
			).toEqual([]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"ends what a park kept once its conversation, resumed by the next host, is closed for good",
		async () => {
			const folder = hostFolder();
			const parked = await step(folder, "leave-and-park");
			const [marked] = leftRunning(folder);
			expect(parked.childrenAlive, "the park kept it").toEqual([marked]);
			const closed = await step(folder, "resume-and-close");
			expect(closed.resumed, "the resume's reap spares it").toEqual([marked]);
			expect(
				closed.childrenAlive,
				"the close ends it, as the resume would not",
			).toEqual([]);
		},
		HOST_LIFE_MS,
	);

	reapsOnLinux(
		"ends at its start what a killed host's tools left, for a conversation it does not resume",
		async () => {
			const folder = hostFolder();
			expect(await killedStep(folder, "crash")).toBe("SIGKILL");
			expect(
				leftRunning(folder).filter(alive),
				"both commands outlive the killed host",
			).toHaveLength(2);
			const started = await step(folder, "start");
			expect(
				started.childrenAlive,
				"the next start ends them before it resumes anything",
			).toEqual([]);
			expect(started.reported, "said as one line, not an error").toEqual([
				expect.stringMatching(
					/^Ended what an earlier host's tools left running/,
				),
			]);
		},
		HOST_LIFE_MS,
	);
});
