/**
 * The reload workflow driven through the events pi emits: the tool
 * asks, the end of the run hands the request to the command, the
 * command reloads, and the new runtime says it landed. pi's `reload()`
 * is played by starting a second instance of the extension, which is
 * what a reload does, in an agent dir of the test's own.
 */

import {
	lutimesSync,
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
import {
	createEventBus,
	type EventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import reloadWorkflow from "../../../extensions/reload-workflow/index.ts";
import {
	PACKAGE_ROOT,
	STATUS_KEY,
} from "../../../extensions/reload-workflow/lifecycle.ts";
import {
	LINKS_MOVED_AS_IT_WAITED,
	RELOAD_CALLED_OFF,
	STILL_MS,
	TAKEN_BY_RELOAD,
} from "../../../extensions/reload-workflow/transitions.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { linksMovedSince } from "../../../lib/internal/reload/extension-links.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import {
	leaveSession,
	stayInSession,
} from "../../../lib/internal/session/left.ts";
import {
	holdForMove,
	letMoveGo,
	moveWaiting,
} from "../../../lib/internal/session/move-waiting.ts";
import {
	STILL_MOMENT,
	STILL_RETURNED,
	type StillMoment,
} from "../../../lib/internal/session/still.ts";
import { announceJobHost, type Job } from "../../../lib/jobs/index.ts";
import { FOOTER_GLYPH } from "../../../lib/ui/footer-mark.ts";
import { quietFor, until } from "../../support/until.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

// In this fixture the install is this checkout, so pi's installed
// packages are the folder holding it, where a fenced session's reload
// onto "installed" checks the settings' entry lies.
vi.mock(
	"../../../lib/internal/fence/installed-only.ts",
	async (
		importOriginal: () => Promise<
			typeof import("../../../lib/internal/fence/installed-only.ts")
		>,
	) => {
		const { realpathSync } = await import("node:fs");
		const { dirname, join } = await import("node:path");
		const real = await importOriginal();
		const checkout = realpathSync(join(import.meta.dirname, "..", "..", ".."));
		return { ...real, installedPackages: () => dirname(checkout) };
	},
);

interface Tool {
	execute: (
		id: string,
		params: unknown,
		signal: undefined,
		onUpdate: undefined,
		ctx: unknown,
	) => Promise<{ content: { text: string }[] }>;
}

interface Command {
	handler: (args: string, ctx: unknown) => Promise<void>;
}

const GIT_SOURCE = "git:github.com/Jitsusama/agentic-harness.pi";

/** The session every runtime here runs in, as its session manager names it. */
const SESSION_ID = "wiring-session";

/**
 * How long a landing may take to be said. Each asks git twice what this
 * checkout is, each ask allowed 2 s, and a test lands several times, so
 * beside other suites on a busy machine one ran past vitest's 5 s. Its
 * landing then went on after the test was over and was said by the next
 * test's runtime, failing that one too. They return as soon as it is
 * said, so a quiet machine pays nothing for the room.
 */
const LANDING_MS = 20_000;

/** Every test here waits on a landing, so each is given its room. */
const LANDS = { timeout: LANDING_MS + 10_000 };

/** Wait for a landing to be said, or kept, as `until` waits. */
function untilSaid(what: string, predicate: () => boolean): Promise<void> {
	return until(what, predicate, LANDING_MS);
}

let dir: string;
let agentDir: string;
let events: EventBus;
let reported: string[];
const disposers: (() => void)[] = [];
const savedAgentDir = process.env.PI_CODING_AGENT_DIR;

/** Name the packages the settings hold. */
function settingsName(packages: unknown[]): void {
	writeFileSync(join(agentDir, "settings.json"), JSON.stringify({ packages }));
}

function packagesOnDisk(): unknown {
	return JSON.parse(readFileSync(join(agentDir, "settings.json"), "utf8"))
		.packages;
}

/** One runtime of the extension, as pi would load it. */
function runtime() {
	const handlers = new Map<string, Handler[]>();
	const hidden: string[] = [];
	// Every message sent, as pi was given it, with its options.
	const sent: {
		message: { content: string; customType?: string };
		options: unknown;
	}[] = [];
	const sentToPrompt: { text: string; options: unknown }[] = [];
	const statuses = new Map<string, string | undefined>();
	const notices: string[] = [];
	const entries: { type: string; data: unknown }[] = [];
	let tool: Tool | undefined;
	let command: Command | undefined;
	// A runtime the session replaced: pi refuses its captured pi from then on.
	let replaced = false;
	const live = () => {
		if (replaced) {
			throw new Error(
				"This extension ctx is stale after session replacement or reload.",
			);
		}
	};
	const pi = {
		events,
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: (_name: string, definition: Command) => {
			command = definition;
		},
		registerTool: (definition: Tool) => {
			tool = definition;
		},
		sendMessage: (
			message: { content: string; display: boolean; customType?: string },
			options?: unknown,
		) => {
			live();
			sent.push({ message, options });
			if (!message.display) hidden.push(message.content);
		},
		sendUserMessage: (text: string, options: unknown) =>
			sentToPrompt.push({ text, options }),
		appendEntry: (type: string, data: unknown) => entries.push({ type, data }),
	};
	const ui = {
		setStatus: (key: string, text: string | undefined) =>
			statuses.set(key, text),
		notify: (text: string) => notices.push(text),
		theme: { fg: (_colour: string, text: string) => text },
	};
	reloadWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}, ctx: unknown = {}) => {
		for (const handler of handlers.get(name) ?? []) {
			// Descriptors, not a spread, so a getter stays live as pi's does.
			await handler(
				event,
				Object.defineProperties(
					{ ui, cwd: dir },
					Object.getOwnPropertyDescriptors(ctx as object),
				),
			);
		}
	};
	return {
		/** The session replaced this runtime, as a rollover does. */
		replace: () => {
			replaced = true;
		},
		hidden,
		sent,
		entries,
		sentToPrompt,
		statuses,
		notices,
		fire,
		start: (reason: string) => fire("session_start", { reason }),
		ask: (params: object) =>
			tool?.execute("t1", params, undefined, undefined, { cwd: dir, ui }) ??
			Promise.reject(new Error("no tool")),
		/**
		 * Run `/harness <args>`; `reload()` brings up `next`. `idThrows`
		 * reads the session's id as a stale context does; `waiting` is
		 * called as the command waits for the session to be idle.
		 */
		command: (
			args: string,
			next?: { start: (reason: string) => Promise<void> },
			idThrows = false,
			waiting?: () => void,
		) =>
			command?.handler(args, {
				ui,
				cwd: dir,
				sessionManager: {
					getSessionId: () => {
						if (idThrows) throw new Error("This extension ctx is stale.");
						return SESSION_ID;
					},
				},
				waitForIdle: async () => {
					waiting?.();
				},
				isIdle: () => true,
				hasPendingMessages: () => false,
				reload: async () => {
					await next?.start("reload");
				},
			}),
	};
}

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "reload-wiring-"));
	agentDir = join(dir, "agent");
	mkdirSync(agentDir, { recursive: true });
	process.env.PI_CODING_AGENT_DIR = agentDir;
	events = createEventBus();
	reported = [];
	disposers.push(
		announceJobHost(events, {
			start: (): Job => ({
				id: "j1",
				signal: new AbortController().signal,
				finish: (outcome) => {
					reported.push(outcome.summary);
				},
				onDelivered: () => {},
				withdraw: () => false,
			}),
		}),
	);
	const slot = reloadSlot();
	slot.request = undefined;
	slot.dispatched = undefined;
	slot.reloading = undefined;
	slot.performing = undefined;
	slot.performingIn = undefined;
	slot.tookStill = undefined;
	slot.rolling = undefined;
	slot.landed = undefined;
	slot.unsaid = undefined;
	slot.turnOwed = undefined;
});

afterEach(() => {
	vi.unstubAllEnvs();
	for (const dispose of disposers.splice(0)) dispose();
	if (savedAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
	else process.env.PI_CODING_AGENT_DIR = savedAgentDir;
	rmSync(dir, { recursive: true, force: true });
});

/** The install pi's settings name is the code that runs. */
function runningTheInstall(): void {
	settingsName([PACKAGE_ROOT]);
}

/** The settings name a git install; the code that runs is this checkout. */
function runningATree(): string {
	const install = join(
		agentDir,
		"git",
		"github.com",
		"Jitsusama",
		"agentic-harness.pi",
	);
	mkdirSync(install, { recursive: true });
	writeFileSync(
		join(install, "package.json"),
		JSON.stringify({ name: "agentic-harness.pi" }),
	);
	settingsName([GIT_SOURCE]);
	return install;
}

/** A runtime started on the install, as a session opens. */
async function startedOnTheInstall(): Promise<ReturnType<typeof runtime>> {
	runningTheInstall();
	const now = runtime();
	await now.start("startup");
	return now;
}

/** A follower's reload for the install, asked and dispatched just now. */
function dispatchedForTheInstall(): void {
	const slot = reloadSlot();
	slot.request = { reason: "the install moved", by: "self" };
	slot.dispatched = true;
	slot.dispatchedAt = Date.now();
}

/** Ask `now` to reload onto `next` while the session's work is carried to penelope. */
async function reloadUnderCarry(
	now: ReturnType<typeof runtime>,
	next: { start: () => Promise<void> },
): Promise<void> {
	const hold = holdForCarry(SESSION_ID, "penelope");
	try {
		await now.command("reload", next);
	} finally {
		hold.release();
	}
}

describe("the agent asking for a reload", LANDS, () => {
	it("queues it for the end of the run and says to end the turn", async () => {
		const now = await startedOnTheInstall();

		const answer = await now.ask({ reason: "try it", onto: "installed" });

		expect(answer.content[0]?.text).toMatch(
			/^Reload queued onto the install\./,
		);
		expect(answer.content[0]?.text).toContain("end your turn now");
		expect(now.sentToPrompt).toEqual([]);
	});

	it("reads an onto given as null as left out, not as a path named null", async () => {
		const now = await startedOnTheInstall();

		// Raw, and as the string pi's schema coercion makes of it.
		for (const onto of [null, "null"]) {
			const answer = await now.ask({ reason: "try it", onto });
			expect(answer.content[0]?.text).toMatch(
				/^Reload queued onto the install\./,
			);
		}
	});

	it("hands it to the command once, when the run ends", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try it" });

		await now.fire("agent_settled");
		await now.fire("agent_settled");

		expect(now.sentToPrompt).toEqual([
			{ text: "/harness reload", options: { expandPromptTemplates: true } },
		]);
	});

	it("waits for a run that started after it was handed over, whatever pi says", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try it" });
		await now.fire("agent_settled");
		// The run a compaction resumes, starting before the command runs.
		await now.fire("agent_start");
		let reloaded = false;
		const next = {
			start: async () => {
				reloaded = true;
			},
		};

		const command = now.command("reload", next);
		// A still window and a half, in which the reload must not go.
		await quietFor(STILL_MS, 1.5);
		expect(reloaded, "the reload waits out the resumed run").toBe(false);

		await now.fire("agent_settled");
		await command;
		expect(reloaded, "the reload goes ahead once the run settles").toBe(true);
		expect(now.entries).toMatchObject([
			{ type: "reload-waited-for-run", data: { times: expect.any(Number) } },
		]);
	}, 10_000);

	it("is called off while a carry of the session's work is under way, and goes once it lets go", async () => {
		const now = await startedOnTheInstall();
		let reloads = 0;
		const next = {
			start: async () => {
				reloads += 1;
			},
		};
		await reloadUnderCarry(now, next);

		expect(reloads, "nothing reloads under the carry").toBe(0);
		expect(now.notices).toContain(
			"Did not reload: its work is being carried to penelope, and a reload would end the carry part-way.",
		);
		expect(
			reloadSlot().request,
			"no request is left for the next settle to run",
		).toBeUndefined();

		expect(
			now.hidden.filter((text) => text.startsWith("Did not reload")),
			"a person's is said on screen alone",
		).toEqual([]);

		await now.command("reload", next);
		expect(reloads, "the reload goes once the carry lets go").toBe(1);
	});

	// A move taken while the follower's reload waited for the run to be
	// still is one it never saw (5BACCAC3's F76 and F101 on #2029): going
	// would stop the move unwritten, as E30 failed.
	describe("a move taken while a reload waits for the run to be still", () => {
		let reloads = 0;
		const next = {
			start: async () => {
				reloads += 1;
			},
		};
		const moveTaken = () => holdForMove(SESSION_ID, "background");
		beforeEach(() => {
			reloads = 0;
		});
		afterEach(() => letMoveGo(SESSION_ID));

		it("takes the follower's back quietly, clearing the slot for its next ask", async () => {
			const now = await startedOnTheInstall();
			dispatchedForTheInstall();
			const said = now.notices.length;
			await now.command("reload", next, false, moveTaken);

			expect(reloads, "nothing reloads under the move").toBe(0);
			expect(
				reloadSlot().request,
				"taken back for the follower to ask again",
			).toBeUndefined();
			expect(
				reloadSlot().dispatched,
				"the slot is cleared, not dispatched",
			).toBe(false);
			expect(
				reloadSlot().dispatchedAt,
				"its dispatch forgotten, so no stuck dispatch is read",
			).toBeUndefined();
			expect(now.notices.slice(said), "nothing is said").toEqual([]);
			expect(now.hidden, "nor told the agent").toEqual([]);
		});

		it("lets a person's go, and the move carries over it", async () => {
			const now = await startedOnTheInstall();
			await now.command("reload", next, false, moveTaken);
			expect(reloads).toBe(1);
			expect(moveWaiting(SESSION_ID), "the move still waits").toBe(
				"background",
			);
		});

		it("lets the agent's go", async () => {
			const now = await startedOnTheInstall();
			await now.ask({ reason: "try it" });
			await now.fire("agent_settled");
			expect(reloadSlot().request?.by).toBe("agent");
			await now.command("reload", next, false, moveTaken);
			expect(reloads).toBe(1);
		});

		// 5BACCAC3's F103 on #2029: a person's typed while the follower's
		// waits was turned away as already under way, and the follower's
		// then taken back, so nothing reloaded and nobody was told.
		it("lets a person's typed meanwhile go in the follower's place", async () => {
			const now = await startedOnTheInstall();
			const slot = reloadSlot();
			slot.request = { reason: "the install moved", by: "self" };
			slot.dispatched = true;
			let typed: Promise<unknown> | undefined;
			await now.command("reload", next, false, () => {
				moveTaken();
				typed ??= Promise.resolve(now.command("reload", next));
			});
			await typed;

			expect(reloads, "the person's goes").toBe(1);
			expect(now.notices).toContain(
				"A reload is already waiting for the session to be still; yours goes with it.",
			);
		});
	});

	// The follower asks its own reload over links made again onto the same
	// code; a switch while it waits for the run to be still can move one
	// onto other code, which a reload would load half from its first target.
	describe("an extension link moved while a reload waits for the run to be still", () => {
		let reloads = 0;
		const next = {
			start: async () => {
				reloads += 1;
			},
		};
		const linkMoved = () => {
			const extensions = join(agentDir, "extensions");
			mkdirSync(join(dir, "elsewhere"), { recursive: true });
			mkdirSync(extensions, { recursive: true });
			symlinkSync(join(dir, "elsewhere"), join(extensions, "the-proxy"));
		};
		beforeEach(() => {
			reloads = 0;
		});

		it("takes the follower's back quietly, logging why", async () => {
			const now = await startedOnTheInstall();
			dispatchedForTheInstall();
			const said = now.notices.length;
			await now.command("reload", next, false, linkMoved);

			expect(reloads, "nothing reloads onto the moved link").toBe(0);
			expect(reloadSlot().request, "taken back").toBeUndefined();
			expect(reloadSlot().dispatched, "not dispatched").toBe(false);
			expect(
				reloadSlot().dispatchedAt,
				"its dispatch forgotten",
			).toBeUndefined();
			expect(now.notices.slice(said), "nothing is said").toEqual([]);
			expect(
				now.entries,
				"the log says why the reload it was told of never came",
			).toContainEqual({
				type: "reload-waiting",
				data: expect.objectContaining({
					reason: LINKS_MOVED_AS_IT_WAITED,
					moved: ["the-proxy"],
				}),
			});
		});

		// 85PKB2's round 4 on #2246 (F42, F44): the check after the wait must
		// read the links under the start the follower noted them under, and
		// pass over one made again onto the same code, or a refused session
		// asks its own reload at each look and has it taken back each time.
		it("lets the follower's go over a link made again onto the same code", async () => {
			const store = realpathSync(dir);
			vi.stubEnv("NIX_STORE_DIR", store);
			const tree = (name: string) => {
				const at = join(store, name);
				mkdirSync(at, { recursive: true });
				writeFileSync(join(at, "index.ts"), "export const a = 1;\n");
				return at;
			};
			const first = tree("first");
			const second = tree("second");
			const extensions = join(agentDir, "extensions");
			mkdirSync(extensions, { recursive: true });
			const link = join(extensions, "the-proxy");
			symlinkSync(first, link);
			// Made an hour before this process, as a switch before pi started.
			const hourBefore = (performance.timeOrigin - 3_600_000) / 1000;
			lutimesSync(link, hourBefore, hourBefore);
			// The follower's first look, which notes each link's first target.
			expect(
				linksMovedSince(extensions, performance.timeOrigin),
				"nothing moved yet",
			).toEqual([]);
			const now = await startedOnTheInstall();
			dispatchedForTheInstall();
			await now.command("reload", next, false, () => {
				rmSync(link);
				symlinkSync(second, link);
			});

			expect(reloads, "the same code loads through either target").toBe(1);
			expect(now.notices, "no link is said to have moved").not.toContainEqual(
				expect.stringContaining("Extension links moved"),
			);
		});

		it("lets a person's go, warning what loads from its first target", async () => {
			const now = await startedOnTheInstall();
			await now.command("reload", next, false, linkMoved);

			expect(reloads).toBe(1);
			expect(now.notices).toContainEqual(
				expect.stringContaining(
					"Extension links moved since this pi started (the-proxy)",
				),
			);
		});
	});

	// PV3TE0's round 4 (F2, F7, F10): the agent, told to wait for word of
	// a landing, heard nothing when a carry called its reload off.
	it("tells the agent its reload was called off by a carry, since no landing will come", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try it" });
		await now.fire("agent_settled");
		let reloads = 0;
		const next = {
			start: async () => {
				reloads += 1;
			},
		};
		await reloadUnderCarry(now, next);

		expect(reloads).toBe(0);
		expect(
			now.hidden.filter((text) => text.startsWith("Did not reload")),
		).toEqual([
			"Did not reload: its work is being carried to penelope, and a reload would end the carry part-way. Nothing was reloaded; ask again if this session is still here once the carry has ended.",
		]);
		const told = now.sent.find((one) =>
			one.message.content.startsWith("Did not reload"),
		);
		expect(told?.message.customType, "typed as the harness's").toBe(
			RELOAD_CALLED_OFF,
		);
		expect(
			(told?.options as { triggerTurn?: boolean } | undefined)?.triggerTurn,
			"it starts no turn",
		).toBeUndefined();
		expect(reloadSlot().request).toBeUndefined();
	});

	it("reloads though the session's id throws as it is read, holding no carry for it", async () => {
		const now = await startedOnTheInstall();
		let reloads = 0;
		const next = {
			start: async () => {
				reloads += 1;
			},
		};

		await now.command("reload", next, true);

		expect(reloads).toBe(1);
	});

	it("is called off when the person stops the run", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try it" });

		await now.fire("agent_settled", { aborted: true });
		await now.fire("agent_settled");

		expect(now.sentToPrompt).toEqual([]);
		expect(now.notices).toContain("Reload called off: you stopped the run.");
	});

	it("comes back as a turn, through the job host, saying what runs", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try the new mark" });
		await now.fire("agent_settled");

		const next = runtime();
		await now.command("reload", next);
		await untilSaid("the reload is said", () => reported.length > 0);

		expect(reported).toHaveLength(1);
		expect(reported[0]).toMatch(
			/^Reloaded, as asked: try the new mark\. agentic-harness\.pi runs its install, /,
		);
		expect(reported[0]).toMatch(/Carry on from where you were\.$/);
		expect(next.hidden).toEqual([]);
	});

	it("reloads once when a second command comes while the first is under way", async () => {
		// pi's reload is not one at a time: a second begun while the first
		// loads shuts down the same old runtime, and the runtime the first
		// starts is replaced without being made stale. Its job host stayed
		// first on the bus on 24 October, holding carried jobs the new
		// runtime's list never showed, and saying the landing every 30 s.
		const now = await startedOnTheInstall();
		await now.ask({ reason: "take the install" });
		await now.fire("agent_settled");
		let reloads = 0;
		const loading: (() => void)[] = [];
		const next = runtime();
		const slow = {
			start: async (reason: string) => {
				reloads += 1;
				await new Promise<void>((done) => {
					loading.push(done);
				});
				await next.start(reason);
			},
		};
		const loaded = () => {
			for (const done of loading.splice(0)) done();
		};

		const first = now.command("reload", slow);
		await until("the first reload is under way", () => reloads === 1);
		const second = now.command("reload", slow);
		// A still window and a half, in which the second must not start.
		await quietFor(STILL_MS, 1.5);
		loaded();
		await Promise.all([first, second]);
		await untilSaid("the reload is said", () => reported.length > 0);
		// Proving no second landing is said: nothing to wait on, so a span
		// as long as the first took to be said goes by.
		await new Promise((done) => setTimeout(done, 200));

		expect(reloads).toBe(1);
		expect(reported).toHaveLength(1);
		expect(now.notices).toContain(
			"A reload is already under way, so this one did nothing.",
		);
	});

	it("refuses a directory that is not this package", async () => {
		const now = await startedOnTheInstall();
		mkdirSync(join(dir, "elsewhere"));

		await expect(
			now.ask({ reason: "x", onto: join(dir, "elsewhere") }),
		).rejects.toThrow(/is not a checkout of agentic-harness\.pi/);
		expect(reloadSlot().request).toBeUndefined();
	});

	it("refuses a tree in a fenced session, whose commands may have written it", async () => {
		vi.stubEnv("PI_SANDBOX", "fence");
		const now = await startedOnTheInstall();
		// Another checkout of this package, since in this fixture this
		// checkout is the install.
		const tree = join(dir, "tree");
		mkdirSync(tree);
		writeFileSync(
			join(tree, "package.json"),
			JSON.stringify({ name: "agentic-harness.pi" }),
		);

		await expect(now.ask({ reason: "x", onto: tree })).rejects.toThrow(
			/run in the fence sandbox, and a reload would run/,
		);
		expect(reloadSlot().request).toBeUndefined();
	});

	it("still takes a fenced session back onto the install", async () => {
		vi.stubEnv("PI_SANDBOX", "strict");
		const now = await startedOnTheInstall();

		const answer = await now.ask({ reason: "x", onto: "installed" });

		expect(answer.content[0]?.text).toMatch(
			/^Reload queued onto the install\./,
		);
	});
});

describe("a reload that lands as the session is replaced", LANDS, () => {
	// On 22 October a rollover replaced the session while a landing was
	// still asking git what runs, and the stale pi's throw took pi down.
	const landing = { reason: "feat: x", by: "person" } as const;

	it("hands the landing to the runtime that replaced it", async () => {
		runningTheInstall();
		const old = runtime();
		await old.start("startup");
		const say = reloadSlot().landed;
		old.replace();
		const next = runtime();
		await next.start("resume");

		say?.(landing);
		await untilSaid("the landing is said", () => next.hidden.length > 0);

		expect(next.hidden[0]).toContain("as asked: feat: x.");
	});

	it("tells the model of its own reload quietly, never the person", async () => {
		const now = await startedOnTheInstall();

		reloadSlot().landed?.({ reason: "feat: y", by: "self" });
		await untilSaid("the model is told", () => now.hidden.length > 0);

		expect(now.hidden[0]).toContain(
			"Reloaded between runs, because the install moved: feat: y.",
		);
	});

	it("starts the turn a delivery put off for it, whoever asked", async () => {
		const now = await startedOnTheInstall();
		reloadSlot().turnOwed = true;

		reloadSlot().landed?.({ reason: "feat: z", by: "self" });
		await untilSaid("a turn is started", () => reported.length > 0);

		expect(reported[0]).toContain("because the install moved: feat: z.");
		expect(reported[0]).toContain("Act on what reached you while it waited.");
		expect(now.hidden).toEqual([]);
		expect(reloadSlot().turnOwed).toBeUndefined();
	});

	it("keeps a landing its replaced runtime could not say for the next one", async () => {
		runningTheInstall();
		const old = runtime();
		await old.start("startup");
		old.replace();

		reloadSlot().landed?.(landing);
		await untilSaid("it is kept", () => reloadSlot().unsaid !== undefined);
		const next = runtime();
		await next.start("resume");

		expect(next.hidden).toHaveLength(1);
		expect(next.hidden[0]).toContain("as asked: feat: x.");
		expect(reloadSlot().unsaid).toBeUndefined();
	});
});

describe("a reload nobody asked the agent for", LANDS, () => {
	it("tells the model quietly which code now runs", async () => {
		runningTheInstall();
		const next = runtime();
		await next.start("reload");

		expect(next.hidden).toHaveLength(1);
		expect(next.hidden[0]).toMatch(
			/^The harness was reloaded\. agentic-harness\.pi runs its install, /,
		);
		expect(reported).toEqual([]);
	});

	it("says nothing at startup, when nothing changed under the model", async () => {
		const now = await startedOnTheInstall();
		expect(now.hidden).toEqual([]);
	});

	it("says what runs at startup when the log's last note names other code", async () => {
		// On 13 November a session woken at 19:06 ran the new install while
		// its log's last note named the code of 17:26.
		runningTheInstall();
		const now = runtime();
		const stale = {
			type: "custom_message",
			customType: "harness-loaded",
			content:
				"Reloaded between runs. agentic-harness.pi runs its install, ~/elsewhere at 233d61cf.",
			display: false,
		};
		await now.fire(
			"session_start",
			{ reason: "startup" },
			{ sessionManager: { getBranch: () => [stale] } },
		);
		expect(now.hidden, "the stale note was left standing").toEqual([
			expect.stringMatching(
				/^This pi started afresh .* out of date\. agentic-harness\.pi runs its install, /,
			),
		]);
	});

	it("does nothing while the session rolls over, saying why", async () => {
		// On 3 November a reload begun as a rollover switched finished on
		// the log left behind, a runtime that went on reloading the live
		// session every 30 seconds.
		const now = await startedOnTheInstall();
		const next = runtime();
		reloadSlot().rolling = true;

		await now.command("reload", next);

		expect(next.hidden).toEqual([]);
		expect(now.notices).toEqual([
			expect.stringMatching(/^The session is rolling over/),
		]);
		expect(reloadSlot().request).toBeUndefined();
	});

	it("starts nothing on a log this process rolled away from", async () => {
		runningTheInstall();
		const left = runtime();
		leaveSession("left-1");
		try {
			await left.fire(
				"session_start",
				{ reason: "reload" },
				{ sessionManager: { getSessionId: () => "left-1" } },
			);
		} finally {
			stayInSession("left-1");
		}

		expect(left.hidden).toEqual([]);
		expect([...left.statuses.keys()]).not.toContain(STATUS_KEY);
	});

	it("drops a request the old code was still waiting to run", async () => {
		const now = await startedOnTheInstall();
		await now.ask({ reason: "try it" });

		const next = runtime();
		await next.start("reload");
		await next.fire("agent_settled");

		expect(next.sentToPrompt).toEqual([]);
		expect(next.hidden).toHaveLength(1);
	});
});

describe("a reload waiting for the session to be still", LANDS, () => {
	// A session nobody is at ends no run by itself: the compaction that
	// cuts its run resumes it as it lands, so the wait never ends unless
	// the reload takes the moment the compaction offers.

	/** The follower's reload, handed to its command as a run goes on. */
	async function waiting(reload: () => Promise<void> = async () => {}) {
		const now = await startedOnTheInstall();
		dispatchedForTheInstall();
		await now.fire("agent_start");
		const returned: unknown[] = [];
		events.on(STILL_RETURNED, (data) => returned.push(data));
		const command = now.command("reload", { start: reload });
		return { now, command, returned };
	}

	/** Say a still moment of `session`, and answer what the bus left on it. */
	function moment(session = SESSION_ID, taken?: string): StillMoment {
		const said: StillMoment = { session, ...(taken ? { taken } : {}) };
		events.emit(STILL_MOMENT, said);
		return said;
	}

	/** The compaction's stop of the run, which the command then sees end. */
	const cut = (now: ReturnType<typeof runtime>) =>
		now.fire("agent_settled", { aborted: true });

	it("takes the still moment its session's compaction offers", async () => {
		const { now, command } = await waiting();

		const said = moment();

		expect(said.taken).toBe(TAKEN_BY_RELOAD);
		expect(now.entries, "the log says what holds the run").toContainEqual({
			type: "reload-took-still",
			data: expect.objectContaining({ session: SESSION_ID }),
		});
		await cut(now);
		await command;
	});

	it("takes it for a reload the person typed, which the run's stop doesn't call off", async () => {
		const now = await startedOnTheInstall();
		await now.fire("agent_start");
		let landed = 0;
		const said = now.notices.length;
		const command = now.command("reload", {
			start: async () => {
				landed += 1;
			},
		});
		await cut(now);

		const taken = moment().taken;
		await command;

		expect(taken).toBe(TAKEN_BY_RELOAD);
		expect(landed, "the reload the person typed went").toBe(1);
		expect(now.notices.slice(said).join("\n")).not.toContain("called off");
	});

	it("leaves the moment of another session", async () => {
		const { now, command } = await waiting();

		const said = moment("another-session");

		expect(said.taken).toBeUndefined();
		await cut(now);
		await command;
	});

	it("leaves a moment something else took first, and gives none back", async () => {
		// Under a carry its reload loads nothing, so a moment it had
		// wrongly kept would go back.
		const hold = holdForCarry(SESSION_ID, "penelope");
		try {
			const { now, command, returned } = await waiting();

			const said = moment(SESSION_ID, "a rollover");
			await cut(now);
			await command;

			expect(said.taken).toBe("a rollover");
			expect(returned, "none was its to give back").toEqual([]);
		} finally {
			hold.release();
		}
	});

	it("leaves the moment where no reload waits", async () => {
		await startedOnTheInstall();

		expect(moment().taken).toBeUndefined();
	});

	it("leaves the moment where one is asked for and not yet at its command", async () => {
		await startedOnTheInstall();
		dispatchedForTheInstall();

		expect(moment().taken).toBeUndefined();
	});

	it("leaves the moment once its command has ended, though one is asked for again", async () => {
		const hold = holdForCarry(SESSION_ID, "penelope");
		try {
			const { now, command } = await waiting();
			await cut(now);
			await command;
			dispatchedForTheInstall();

			expect(moment().taken).toBeUndefined();
		} finally {
			hold.release();
		}
	});

	it("leaves a moment said once the reload is under way", async () => {
		let said: StillMoment | undefined;
		const { now, command } = await waiting(async () => {
			said = moment();
		});
		await cut(now);
		await command;

		expect(said, "a moment was said as the reload loaded").toBeDefined();
		expect(said?.taken).toBeUndefined();
	});

	it("leaves every moment once its runtime has shut down", async () => {
		// pi's bus outlives a reload, and the runtime that came next
		// listens for itself.
		const { now, command } = await waiting();
		await now.fire("session_shutdown");

		const said = moment();

		expect(said.taken).toBeUndefined();
		await cut(now);
		await command;
	});

	it("gives nothing back once it has landed: the new runtime reads the log", async () => {
		const { now, command, returned } = await waiting();
		moment();

		await cut(now);
		await command;

		expect(returned).toEqual([]);
		expect(reloadSlot().tookStill).toBeUndefined();
	});

	it("gives the moment back when its reload is called off", async () => {
		const hold = holdForCarry(SESSION_ID, "penelope");
		try {
			const { now, command, returned } = await waiting();
			moment();

			await cut(now);
			await command;

			expect(returned).toEqual([{ session: SESSION_ID }]);
		} finally {
			hold.release();
		}
	});

	it("gives the moment back when its reload throws, which still throws", async () => {
		const { now, command, returned } = await waiting(async () => {
			throw new Error("the reload failed");
		});
		moment();
		await cut(now);

		await expect(command).rejects.toThrow("the reload failed");

		expect(returned).toEqual([{ session: SESSION_ID }]);
	});

	it("gives the moment back when a move takes its reload back", async () => {
		const { now, command, returned } = await waiting();
		holdForMove(SESSION_ID, "background");
		try {
			moment();
			await cut(now);
			await command;

			expect(returned).toEqual([{ session: SESSION_ID }]);
		} finally {
			letMoveGo(SESSION_ID);
		}
	});

	it("gives the moment back when a link that moved takes its reload back", async () => {
		const { now, command, returned } = await waiting();
		const extensions = join(agentDir, "extensions");
		mkdirSync(join(dir, "elsewhere"), { recursive: true });
		mkdirSync(extensions, { recursive: true });
		symlinkSync(join(dir, "elsewhere"), join(extensions, "the-proxy"));
		moment();
		await cut(now);
		await command;

		expect(returned).toEqual([{ session: SESSION_ID }]);
	});

	it("gives the moment back when the settings can't be pointed at its tree", async () => {
		const { now, command, returned } = await waiting();
		reloadSlot().request = { reason: "a tree", by: "agent", tree: dir };
		settingsName([]);
		moment();
		await cut(now);
		await command;

		expect(now.notices.join("\n")).toContain("Did not reload");
		expect(returned).toEqual([{ session: SESSION_ID }]);
	});

	it("gives it back once, and nothing where it took none", async () => {
		const hold = holdForCarry(SESSION_ID, "penelope");
		try {
			const { now, command, returned } = await waiting();
			await cut(now);
			await command;
			expect(returned, "it took none").toEqual([]);

			dispatchedForTheInstall();
			await now.fire("agent_start");
			const again = now.command("reload", { start: async () => {} });
			moment();
			await cut(now);
			await again;
			dispatchedForTheInstall();
			await now.command("reload", { start: async () => {} });

			expect(returned).toEqual([{ session: SESSION_ID }]);
		} finally {
			hold.release();
		}
	});
});

describe("running a tree in place of the install", LANDS, () => {
	it("shows the mark only while the tree runs", async () => {
		runningATree();
		const tree = runtime();
		await tree.start("startup");
		expect(tree.statuses.get(STATUS_KEY)).toBe(FOOTER_GLYPH.swapped);

		runningTheInstall();
		const install = runtime();
		await install.start("startup");
		expect(install.statuses.get(STATUS_KEY)).toBeUndefined();
	});

	it("points the settings at the tree for the reload alone", async () => {
		runningATree();
		const now = runtime();
		await now.start("startup");

		let duringReload: unknown;
		const next = runtime();
		await now.command("reload", {
			...next,
			start: async (reason: string) => {
				duringReload = packagesOnDisk();
				await next.start(reason);
			},
		});

		await untilSaid("the reload is said", () => next.hidden.length > 0);

		expect(duringReload).toEqual([PACKAGE_ROOT]);
		expect(packagesOnDisk()).toEqual([GIT_SOURCE]);
		expect(next.statuses.get(STATUS_KEY)).toBe(FOOTER_GLYPH.swapped);
		expect(next.hidden[0]).toMatch(
			/^Reloaded onto .*, as asked: you asked with \/harness reload\. agentic-harness\.pi runs .*, not its install: /,
		);
		expect(reported).toEqual([]);
	});

	// 22 November: a hosted engine replaced its session while the hold
	// ran, so reading the stale ctx's hasUI threw where nothing caught
	// it, and the child died of the unhandled rejection.
	it("says nothing of a missed hold through a session replaced while the hold ran", async () => {
		const store = globalThis as Record<symbol, unknown>;
		const heldKey = Symbol.for("pi.install.held");
		const saidKey = Symbol.for("pi.install.held.said");
		const before = { held: store[heldKey], said: store[saidKey] };
		let letHold = () => {};
		store[heldKey] = new Promise((resolve) => {
			letHold = () => resolve({ links: [], missed: ["pi: not rooted"] });
		});
		store[saidKey] = { said: false };
		const unhandled: unknown[] = [];
		const heard = (reason: unknown) => unhandled.push(reason);
		process.on("unhandledRejection", heard);
		try {
			runningTheInstall();
			const now = runtime();
			let replaced = false;
			await now.fire(
				"session_start",
				{ reason: "startup" },
				{
					get hasUI() {
						if (replaced)
							throw new Error(
								"This extension ctx is stale after session replacement or reload.",
							);
						return true;
					},
				},
			);
			replaced = true;
			letHold();
			await quietFor(10, 5);
			expect(unhandled, "nothing thrown where none catches it").toEqual([]);
			expect(now.notices, "the next session says it").toEqual([]);
			expect(
				(store[saidKey] as { said: boolean }).said,
				"left for the next session to say",
			).toBe(false);
		} finally {
			process.off("unhandledRejection", heard);
			store[heldKey] = before.held;
			store[saidKey] = before.said;
			if (before.held === undefined) delete store[heldKey];
			if (before.said === undefined) delete store[saidKey];
		}
	});

	it("says a missed hold once, where a live session shows it", async () => {
		const store = globalThis as Record<symbol, unknown>;
		const heldKey = Symbol.for("pi.install.held");
		const saidKey = Symbol.for("pi.install.held.said");
		const before = { held: store[heldKey], said: store[saidKey] };
		store[heldKey] = Promise.resolve({ links: [], missed: ["pi: not rooted"] });
		store[saidKey] = { said: false };
		try {
			runningTheInstall();
			const now = runtime();
			await now.fire("session_start", { reason: "startup" }, { hasUI: true });
			await now.fire("session_start", { reason: "new" }, { hasUI: true });
			await quietFor(10, 5);
			const said = now.notices.filter((text) =>
				text.includes("pi: not rooted"),
			);
			expect(said, "said once across two sessions").toHaveLength(1);
			expect(said[0]).toContain("A system switch may collect the pi");
		} finally {
			store[heldKey] = before.held;
			store[saidKey] = before.said;
			if (before.held === undefined) delete store[heldKey];
			if (before.said === undefined) delete store[saidKey];
		}
	});

	it("says what runs, and where the install is, on /harness", async () => {
		const install = runningATree();
		const now = runtime();
		await now.start("startup");
		await now.command("");
		expect(now.notices[0]).toContain("not its install: the install is");
		expect(now.notices[0]).toContain(install.split("/").slice(-2).join("/"));
	});
});
