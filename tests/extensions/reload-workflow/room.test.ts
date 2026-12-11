/**
 * A room's seat following the harness its node lays: it asks its node
 * to start it again on its own conversation once nothing would be
 * lost, quits as parked, and otherwise keeps the code it runs.
 *
 * Long because every case sits one seat on the same stand-in room, with
 * its node's answers, its clock and its quit, and a second file would
 * have to copy that seat and keep the two in step.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	RESTARTING_ENTRY,
	WAITING_ENTRY,
} from "../../../extensions/reload-workflow/follow.ts";
import {
	followLaid,
	stopFollowingLaid,
} from "../../../extensions/reload-workflow/room.ts";
import { holdForCarry } from "../../../lib/internal/carry/under-way.ts";
import { sessionFolderOf } from "../../../lib/internal/quest/reopening/carried.ts";
import {
	BEGINS_ROADS,
	BEGINS_UNTOLD,
} from "../../../lib/internal/reload/begins-held.ts";
import { spreadOf } from "../../../lib/internal/reload/follow.ts";
import type { AgainAnswer } from "../../../lib/internal/reload/laid.ts";
import { reloadSlot } from "../../../lib/internal/reload/slot.ts";
import { startAgainOf } from "../../../lib/internal/reload/start-again.ts";
import {
	holdForMove,
	letMoveGo,
} from "../../../lib/internal/session/move-waiting.ts";
import {
	isRestartAsk,
	RESTART_ASK,
	type RestartAsk,
} from "../../../lib/internal/session/park.ts";
import { announceJobHost, type JobHost } from "../../../lib/jobs/index.ts";
import { carriedNeverLeft } from "../../support/carry-never-left.ts";
import { installTestHost } from "../../support/session-host.ts";
import { quietFor, until } from "../../support/until.ts";

/** How often a seat under test reads its node's link. */
const LOOK_MS = 20;
const MINUTE = 60_000;
/** A sprout's name, as a start is given one. */
const SPROUT = "sprout-1796760210339-73680d05";
const SESSION = "01a24583-8364-767f-b626-0b2e14c90f66";
const SOCKET = "/run/mycelium/work-worker.sock";
/** This seat's place in a minute's spread, which its id fixes. */
const PLACE = spreadOf(SESSION, MINUTE);
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

const made: string[] = [];
const stops: (() => void)[] = [];

afterEach(() => {
	for (const stop of stops.splice(0)) stop();
	for (const folder of made.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

interface Seat {
	/** The words pi was started with on the room. */
	args?: readonly string[];
	env?: NodeJS.ProcessEnv;
	/** How its node answers each ask, in turn; the last answers the rest. */
	answers?: readonly AgainAnswer[];
	/** How its node answers each ask to take a naming back, likewise. */
	backs?: readonly AgainAnswer[];
	spreadMs?: number;
	/** How long a refusal holds off its next ask. */
	heldMs?: number;
	/** What its log holds as it starts, given the harness its node laid. */
	branch?: (laid: string) => readonly unknown[];
	/** A run of its own is under way as it starts. */
	busy?: boolean;
	hasUI?: boolean;
	/** It has never been answered, so pi has written it no log. */
	noLog?: boolean;
	/** The harness the node's link leads to lacks what the launcher needs. */
	laidShort?: boolean;
	/** The node's link leads to the harness it runs. */
	current?: boolean;
	/** What its clock reads as it starts, where the test moves it by hand. */
	at?: number;
	/** A carry brought it: its log lies in a folder of its own beneath. */
	arrived?: boolean;
	/**
	 * A carry brought it, its record saying where it arrived: its log
	 * lies in the folder pi keeps for a tree that is there.
	 */
	arrivedWhole?: boolean;
	/**
	 * What the launcher's program answers of where the session begins,
	 * each time it is asked; the folder it arrived in, where none is given.
	 */
	begins?: (tree: string, nth: number) => string | undefined;
	/** The folder it runs in was removed under it. */
	folderGone?: boolean;
	/** A file lies where the folder it runs in was. */
	folderFile?: boolean;
	/** Its folder was removed and another made at its path. */
	folderRemade?: boolean;
	/** Nothing says which folder it runs in. */
	folderUntold?: boolean;
	/**
	 * A sprout started it: it runs in a tree cut under its sprout's
	 * name, whose HEAD reads this.
	 */
	sproutHead?: string;
	/** Whether that tree still holds the branch of its sprout's name. */
	sproutBranch?: boolean;
}

/**
 * A seat on a room running one harness while its node's link leads to
 * another, its node's answers and its own quit both stood in for.
 */
function seat({
	args = ["--no-extensions", "-e", "/nix/store/was", "a brief"],
	env = {},
	answers = [{ ok: true, held: "hold-7" }],
	backs = [{ ok: true, held: "hold-7" }],
	spreadMs = 0,
	heldMs = 60_000,
	branch = () => [],
	busy = false,
	hasUI = true,
	noLog = false,
	laidShort = false,
	current = false,
	at,
	arrived = false,
	arrivedWhole = false,
	begins = (tree) => tree,
	folderGone = false,
	folderFile = false,
	folderRemade = false,
	folderUntold = false,
	sproutHead,
	sproutBranch = false,
}: Seat = {}) {
	const root = realpathSync(mkdtempSync(join(tmpdir(), "room-")));
	made.push(root);
	for (const name of ["was", "now", "next"]) {
		mkdirSync(join(root, name));
		if (laidShort && name === "now") continue;
		for (const file of NEEDED) {
			mkdirSync(dirname(join(root, name, file)), { recursive: true });
			writeFileSync(join(root, name, file), "");
		}
	}
	const link = join(root, "node-harness");
	const lay = (name: string) => {
		rmSync(link, { force: true });
		symlinkSync(join(root, name), link);
	};
	lay(current ? "was" : "now");
	const cut = join(root, `w-${SPROUT}`, "src");
	const runs =
		sproutHead === undefined
			? join(root, "runs-in")
			: join(cut, "system", "zone");
	if (folderFile) writeFileSync(runs, "");
	else if (!folderGone) mkdirSync(runs, { recursive: true });
	if (sproutHead !== undefined) {
		mkdirSync(join(cut, ".git"));
		writeFileSync(join(cut, ".git", "HEAD"), sproutHead);
	}
	if (sproutBranch) {
		mkdirSync(join(cut, ".git", "refs", "heads"), { recursive: true });
		writeFileSync(
			join(cut, ".git", "refs", "heads", SPROUT),
			`${"e4".repeat(20)}\n`,
		);
	}
	const reads = join(root, "sessions");
	const tree = join(root, "a-tree");
	if (arrivedWhole) mkdirSync(tree);
	const beneath = arrivedWhole
		? sessionFolderOf(reads, tree)
		: join(reads, "--world-trees-a-tree--");
	const lies = arrived || arrivedWhole ? beneath : reads;
	mkdirSync(lies, { recursive: true });
	const log = join(lies, "log.jsonl");
	const written = { log: !noLog };
	const first = arrivedWhole
		? JSON.stringify({ type: "session", id: SESSION, cwd: tree })
		: "{}";
	const writeLog = () => {
		writeFileSync(log, `${first}\n`);
		written.log = true;
	};
	if (!noLog) writeLog();

	const state = {
		idle: !busy,
		// A run has started since the last settled, by the run's own events.
		underWay: false,
		prompting: false,
		pending: false,
		typed: "",
		stale: false,
		// Whether pi's quit holds; where it doesn't, the seat stays up.
		quitHolds: true,
		// Whether the kernel names the folder this pi sits in removed.
		removed: folderRemade,
	};
	const clock = { at };
	const entries: { type: string; data: Record<string, unknown> }[] = [];
	const asked: { socket: string; command: readonly string[] }[] = [];
	// Each session the launcher's program was asked the beginning of.
	const begun: string[] = [];
	// What it asked its node, in the order asked.
	const order: ("take back" | "name")[] = [];
	// Those asks among each arming of its exit as parked, and each
	// taking of that back.
	const steps: ("take back" | "name" | "arm" | "disarm")[] = [];
	const restarts: RestartAsk[] = [];
	// Each ask as the bus carried it, which whoever heard it reads later.
	const said: RestartAsk[] = [];
	const quits: number[] = [];
	// What the seat told its own session, in the order told.
	const told: string[] = [];
	// What the node's answer waits on, for a seat that changes meanwhile.
	let release: (() => void) | undefined;
	const gate = { hold: false, back: false };
	let releaseBack: (() => void) | undefined;
	const events = createEventBus();
	events.on(RESTART_ASK, (data) => {
		if (!isRestartAsk(data)) return;
		restarts.push({ ...data });
		said.push(data);
	});
	const pi = {
		events,
		appendEntry: (type: string, data: Record<string, unknown>) => {
			if (state.stale) throw new Error("This extension ctx is stale.");
			entries.push({ type, data });
		},
	};
	const ctx = {
		// The folder this pi runs in, as the seat reads it of pi itself.
		cwd: folderUntold ? undefined : runs,
		hasUI,
		isIdle: () => state.idle,
		hasPendingMessages: () => state.pending,
		sessionManager: {
			getSessionId: () => SESSION,
			getSessionFile: () => (written.log ? log : undefined),
			getBranch: () => {
				if (state.stale) throw new Error("This extension ctx is stale.");
				return [
					...branch(join(root, "now")),
					...entries.map((entry) => ({
						type: "custom",
						customType: entry.type,
						data: entry.data,
					})),
				];
			},
		},
		ui: { getEditorText: () => state.typed },
	};
	/** A follower for this seat, as each runtime of its session makes one. */
	const follow = (heard: typeof asked = asked) =>
		followLaid(pi as never, ctx as never, () => ({ root: join(root, "was") }), {
			env: {
				MYCELIUM_WORKER_SOCKET: SOCKET,
				PI_ROOM_KEEPS_SESSIONS: "1",
				// Its room says a start made again begins where it was made.
				PI_ROOM_BEGINS_WHERE_HELD: "1",
				...env,
			},
			link,
			startReads: reads,
			sitsRemoved: () => state.removed,
			asksBegins: (session) => {
				begun.push(session);
				return begins(tree, begun.length);
			},
			spreadMs,
			lookMs: LOOK_MS,
			heldMs,
			now: () => clock.at ?? Date.now(),
			args,
			arm: () => {
				steps.push("arm");
				return () => {
					steps.push("disarm");
				};
			},
			takeBack: async () => {
				order.push("take back");
				steps.push("take back");
				const nth = order.filter((ask) => ask === "take back").length;
				if (gate.back) {
					await new Promise<void>((resolve) => {
						releaseBack = resolve;
					});
				}
				const answer = backs[Math.min(nth, backs.length) - 1];
				if (answer === undefined) throw new Error("no answer to give");
				return answer;
			},
			ask: async (socket, command) => {
				order.push("name");
				steps.push("name");
				heard.push({ socket, command });
				if (gate.hold) {
					await new Promise<void>((resolve) => {
						release = resolve;
					});
				}
				const answer = answers[Math.min(heard.length, answers.length) - 1];
				if (answer === undefined) throw new Error("no answer to give");
				return answer;
			},
			quit: (_ctx, stayed) => {
				quits.push(Date.now());
				if (!state.quitHolds) stayed();
			},
			underWay: () => state.underWay,
			prompting: () => state.prompting,
			tell: (text) => {
				told.push(text);
			},
		});
	const follower = follow();
	stops.push(() => stopFollowingLaid(ctx as never));
	return {
		follower,
		follow,
		clock,
		next: join(root, "next"),
		state,
		gate,
		answer: () => release?.(),
		answerBack: () => releaseBack?.(),
		entries,
		asked,
		begun,
		order,
		steps,
		restarts,
		said,
		quits,
		told,
		events,
		ctx,
		lay,
		writeLog,
		laid: join(root, "now"),
		was: join(root, "was"),
		runs,
		log,
		/** Each reason it gave for staying on the code it runs. */
		whys: () =>
			entries
				.filter((entry) => entry.type === WAITING_ENTRY)
				.map((entry) => entry.data.reason),
	};
}

describe("a room's seat whose node has laid another harness", () => {
	it("asks its node to start it again on its own conversation, and quits as parked", async () => {
		const room = seat({
			args: [
				"--no-extensions",
				"--session-dir",
				"/home/worker/.pi/agent/sessions/--world--",
				"-e",
				"/nix/store/was",
				"--name",
				"a seat",
				"--model",
				"anthropic/claude-fable-5",
				"--thinking",
				"high",
				"its first brief",
			],
		});

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.asked).toEqual([
			{
				socket: SOCKET,
				command: [
					"pi",
					"--session",
					SESSION,
					"--model",
					"anthropic/claude-fable-5",
					"--thinking",
					"high",
				],
			},
		]);
		expect(room.quits).toHaveLength(1);
		expect(room.follower?.leaving(), "it is on its way out").toBe(true);
	});

	it("leaves in its log which harness it went for, and from which", async () => {
		const room = seat();

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.entries).toEqual([
			{
				type: RESTARTING_ENTRY,
				data: {
					laid: room.laid,
					from: room.was,
					held: "hold-7",
					at: expect.stringMatching(/^\d{4}-\d\d-\d\dT/),
				},
			},
		]);
	});

	it("says on the bus that it starts again, for the mesh to keep its talks", async () => {
		const room = seat();

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.restarts).toEqual([
			{ session: SESSION, sessionFile: room.log, restarting: true },
		]);
	});

	it("asks once, however many looks pass before it has gone", async () => {
		const room = seat();

		await until("the seat to quit", () => room.quits.length > 0);
		await quietFor(LOOK_MS);

		expect(room.asked).toHaveLength(1);
		expect(room.quits).toHaveLength(1);
		expect(
			room.entries.map((entry) => entry.type),
			"and says nothing more as it goes",
		).toEqual([RESTARTING_ENTRY]);
	});

	it("hears of a harness laid while it sits, at its next look", async () => {
		const room = seat({ current: true });
		await quietFor(LOOK_MS, 2);
		expect(room.asked, "nothing new is laid yet").toEqual([]);

		room.lay("now");

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.entries.at(-1)?.data.laid).toBe(room.laid);
	});
});

describe("a room's seat that stays on the code it runs", () => {
	it.each([
		[
			"off a room, with no worker socket",
			{ MYCELIUM_WORKER_SOCKET: undefined },
		],
		["told not to follow", { PI_FOLLOW_INSTALL: " off " }],
		["a fleet's subagent", { SUBAGENT_RUN_ID: "run-1" }],
		["started from another pi's command", { PI_BASH_CALL: "call-9" }],
	])("follows nothing %s", async (_what, env) => {
		const room = seat({ env });

		await quietFor(LOOK_MS);

		expect(room.follower, "nothing follows").toBeUndefined();
		expect(room.asked).toEqual([]);
		expect(room.entries).toEqual([]);
	});

	it("follows nothing in a host, whose conversations a start of its own serves", async () => {
		const host = installTestHost();
		stops.push(() => host.dispose());

		const room = seat();
		await quietFor(LOOK_MS);

		expect(room.follower, "nothing follows").toBeUndefined();
		expect(room.asked).toEqual([]);
	});

	it("follows nothing with no screen for anybody to sit at", async () => {
		const room = seat({ hasUI: false });

		await quietFor(LOOK_MS);

		expect(room.follower, "nothing follows").toBeUndefined();
		expect(room.asked).toEqual([]);
	});

	it("asks nothing while its node's link leads to the harness it runs", async () => {
		const room = seat({ current: true });

		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
		expect(room.entries).toEqual([]);
	});

	it("asks nothing for a harness its launcher would pass over", async () => {
		const room = seat({ laidShort: true });

		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
		expect(room.entries).toEqual([]);
	});

	it.each([
		["says nothing of it", {}],
		["says something else", { PI_ROOM_KEEPS_SESSIONS: "0" }],
	])(
		"never asks where its room keeps no conversation across a start: its launcher %s",
		async (_what, said) => {
			const room = seat({
				env: { PI_ROOM_KEEPS_SESSIONS: undefined, ...said },
			});

			await quietFor(LOOK_MS);

			expect(room.asked).toEqual([]);
			expect(room.whys()).toEqual([
				"another harness is laid, and its room keeps no conversation across a start, so it keeps the code it runs",
			]);
			expect(room.entries[0]?.data.laid).toBe(room.laid);
		},
	);

	it("never asks where a start made again wouldn't find its conversation, as one a carry brought", async () => {
		const room = seat({ arrived: true });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its conversation lies where a start made again on its room doesn't read it, as one a carry brought does, so it keeps the code it runs",
		]);
		expect(room.entries[0]?.data.laid).toBe(room.laid);
		expect(
			room.entries[0]?.data.lies,
			"where its record lies, for whoever reads the log after",
		).toMatch(/sessions\/--world-trees-a-tree--\/log\.jsonl$/);
		expect(room.entries[0]?.data.reads).toMatch(/sessions$/);
	});

	it("asks for one a carry brought, where its launcher says it begins a start made again in the folder it arrived in", async () => {
		const room = seat({
			arrivedWhole: true,
			env: { PI_ROOM_BEGINS_CARRIED: "1" },
		});

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.asked.map((ask) => ask.command)).toEqual([
			["pi", "--session", SESSION],
		]);
		expect(room.whys()).toEqual([]);
	});

	it.each([
		["doesn't say so", {}],
		["says no", { PI_ROOM_BEGINS_CARRIED: "0" }],
		["says yes in another word", { PI_ROOM_BEGINS_CARRIED: "true" }],
		["says so with more", { PI_ROOM_BEGINS_CARRIED: "1 " }],
	])("never asks for that one where its launcher %s", async (_what, said) => {
		const room = seat({ arrivedWhole: true, env: said });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.begun, "the launcher's program is asked nothing").toEqual([]);
	});

	it("asks the launcher's own program where it begins, by the id its start will name", async () => {
		const room = seat({
			arrivedWhole: true,
			env: { PI_ROOM_BEGINS_CARRIED: "1" },
		});

		await until("the seat to quit", () => room.quits.length > 0);

		expect(new Set(room.begun)).toEqual(new Set([SESSION]));
	});

	it("never asks for that one where the launcher's program names no folder, as an older one that knows no such question", async () => {
		const room = seat({
			arrivedWhole: true,
			env: { PI_ROOM_BEGINS_CARRIED: "1" },
			begins: () => undefined,
		});

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its conversation lies where a start made again on its room doesn't read it, as one a carry brought does, so it keeps the code it runs",
		]);
	});

	it("keeps what the program answered from one look to the next, and asks afresh as it goes", async () => {
		const room = seat({
			arrivedWhole: true,
			busy: true,
			env: { PI_ROOM_BEGINS_CARRIED: "1" },
		});
		await quietFor(LOOK_MS * 3);
		const looked = room.begun.length;
		room.state.idle = true;

		await until("the seat to quit", () => room.quits.length > 0);

		expect(looked, "three looks ask it once").toBe(1);
		expect(room.begun.length, "and its going asks again").toBe(2);
	});

	it("stays, and takes back what it named, where the program names no folder as it goes, though a look was answered", async () => {
		const room = seat({
			arrivedWhole: true,
			env: { PI_ROOM_BEGINS_CARRIED: "1" },
			begins: (tree, nth) => (nth === 1 ? tree : undefined),
		});

		await until("the naming to be taken back", () =>
			room.steps.includes("disarm"),
		);
		await quietFor(LOOK_MS);

		expect(room.quits).toEqual([]);
		expect(room.steps).toEqual([
			"take back",
			"arm",
			"name",
			"take back",
			"disarm",
		]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its conversation lies where a start made again on its room doesn't read it, as one a carry brought does, so it keeps the code it runs",
		]);
	});

	it("never asks where the folder it runs in is gone, and says why once", async () => {
		const room = seat({ folderGone: true });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and the folder it runs in is gone, where a start made again would begin, so it keeps the code it runs",
		]);
		expect(
			room.entries[0]?.data.folder,
			"which folder, for whoever reads the log after",
		).toBe(room.runs);
	});

	// 9 December: a seat that had checked a change out quit for a laid
	// harness, its room refused the tree it had left its branch in, and
	// the start came up outside it at pi's own question, twice.
	it.each([
		[
			"another branch",
			"ref: refs/heads/joel/a-work-branch\n",
			"joel/a-work-branch",
		],
		["no branch", `${"e4".repeat(20)}\n`, "no branch"],
	])(
		"never asks where its sprout's tree stands on %s, and says why once",
		async (_, sproutHead, stands) => {
			const room = seat({ sproutHead });

			await quietFor(LOOK_MS * 3);

			expect(room.order).toEqual([]);
			expect(room.quits).toEqual([]);
			expect(room.whys()).toEqual([
				`another harness is laid, and its tree was cut as ${SPROUT} and stands on ${stands}, which a start made again would not take, and would begin outside it, so it keeps the code it runs`,
			]);
		},
	);

	it("asks where its sprout's tree stands on its sprout's branch", async () => {
		const room = seat({ sproutHead: `ref: refs/heads/${SPROUT}\n` });

		await until("it to quit as parked", () => room.quits.length === 1);

		expect(room.order).toEqual(["take back", "name"]);
	});

	it("never asks where nothing says its start would begin where its conversation was made, and says why once", async () => {
		const room = seat({ env: { PI_ROOM_BEGINS_WHERE_HELD: undefined } });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			`another harness is laid, and ${BEGINS_UNTOLD}, so it keeps the code it runs`,
		]);
		expect(room.told).toEqual([
			`Another harness is laid for this room than this session runs: ${room.laid} is laid, ${room.was} runs. This session keeps the code it runs until that changes: ${BEGINS_UNTOLD}. ${BEGINS_ROADS}.`,
		]);
	});

	it.each([
		["no", "0"],
		["yes in another word", "true"],
		["so with more", "1 "],
	])(
		"never asks where its room says %s of where a start begins",
		async (_what, said) => {
			const room = seat({ env: { PI_ROOM_BEGINS_WHERE_HELD: said } });

			await quietFor(LOOK_MS * 3);

			expect(room.order).toEqual([]);
			expect(room.quits).toEqual([]);
			expect(room.whys(), "it stays for this, and nothing else").toEqual([
				`another harness is laid, and ${BEGINS_UNTOLD}, so it keeps the code it runs`,
			]);
		},
	);

	it("asks in its sprout's tree on a room that says nothing of where a start begins", async () => {
		const room = seat({
			sproutHead: `ref: refs/heads/${SPROUT}\n`,
			env: { PI_ROOM_BEGINS_WHERE_HELD: undefined },
		});

		await until("it to quit as parked", () => room.quits.length === 1);

		expect(room.order).toEqual(["take back", "name"]);
	});

	it("asks for one a carry brought on a room that says nothing of where a start begins", async () => {
		const room = seat({
			arrivedWhole: true,
			env: {
				PI_ROOM_BEGINS_CARRIED: "1",
				PI_ROOM_BEGINS_WHERE_HELD: undefined,
			},
		});

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.whys()).toEqual([]);
	});

	it("asks on a room whose cut takes a tree that moved, while its sprout's branch stands", async () => {
		const room = seat({
			sproutHead: "ref: refs/heads/joel/a-work-branch\n",
			sproutBranch: true,
			env: { PI_ROOM_CUT_TAKES_MOVED: "1" },
		});

		await until("it to quit as parked", () => room.quits.length === 1);

		expect(room.order).toEqual(["take back", "name"]);
	});

	it("never asks on such a room where its tree holds no branch of its sprout's name", async () => {
		const room = seat({
			sproutHead: "ref: refs/heads/joel/a-work-branch\n",
			env: { PI_ROOM_CUT_TAKES_MOVED: "1" },
		});

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			`another harness is laid, and its tree was cut as ${SPROUT} and holds no branch of that name, which a start made again would not take, and would begin outside it, so it keeps the code it runs`,
		]);
	});

	it("asks once its tree is back on its sprout's branch", async () => {
		const room = seat({
			sproutHead: "ref: refs/heads/joel/a-work-branch\n",
		});
		await until("it to say why it stays", () => room.whys().length === 1);

		writeFileSync(
			join(room.runs, "..", "..", ".git", "HEAD"),
			`ref: refs/heads/${SPROUT}\n`,
		);
		await until("it to quit as parked", () => room.quits.length === 1);

		expect(room.order).toEqual(["take back", "name"]);
	});

	it("never asks where a file lies in place of the folder it runs in", async () => {
		const room = seat({ folderFile: true });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and the folder it runs in is gone, where a start made again would begin, so it keeps the code it runs",
		]);
	});

	it("never asks where nothing says which folder it runs in", async () => {
		const room = seat({ folderUntold: true });

		await quietFor(LOOK_MS * 3);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and whether the folder it runs in still stands can't be told, so it keeps the code it runs",
		]);
	});

	it("never asks for a seat without its folder as its run ends either", async () => {
		const room = seat({ folderGone: true, spreadMs: MINUTE });

		room.follower?.consider(true);
		await quietFor(LOOK_MS);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
	});

	it("stays, and takes back what it named, where its tree left its sprout's branch while its node was asked", async () => {
		const room = seat({
			spreadMs: MINUTE,
			sproutHead: `ref: refs/heads/${SPROUT}\n`,
		});
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("its node to be asked", () => room.order.includes("name"));

		writeFileSync(
			join(room.runs, "..", "..", ".git", "HEAD"),
			"ref: refs/heads/joel/a-work-branch\n",
		);
		room.answer();
		await until("the naming to be taken back", () =>
			room.steps.includes("disarm"),
		);
		await quietFor(LOOK_MS);

		expect(
			room.quits,
			"a quit here is an exit nothing undoes: the start would begin outside its tree",
		).toEqual([]);
		expect(room.steps).toEqual([
			"take back",
			"arm",
			"name",
			"take back",
			"disarm",
		]);
	});

	// Our council, 11 December: the last look read the tree's branch
	// alone, which says nothing of a tree that is gone.
	it("stays, and takes back what it named, where its sprout's tree went while its node was asked on a room that says nothing of where a start begins", async () => {
		const room = seat({
			spreadMs: MINUTE,
			sproutHead: `ref: refs/heads/${SPROUT}\n`,
			env: { PI_ROOM_BEGINS_WHERE_HELD: undefined },
		});
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("its node to be asked", () => room.order.includes("name"));

		rmSync(join(room.runs, "..", "..", ".git"), { recursive: true });
		room.answer();
		await until("the naming to be taken back", () =>
			room.steps.includes("disarm"),
		);
		await quietFor(LOOK_MS);

		expect(
			room.quits,
			"a quit here is an exit nothing undoes: no tree is left for its cut to name",
		).toEqual([]);
		expect(room.whys().at(-1)).toBe(
			`another harness is laid, and ${BEGINS_UNTOLD}, so it keeps the code it runs`,
		);
	});

	it("stays, and takes back what it named, where its folder went while its node was asked", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("its node to be asked", () => room.order.includes("name"));

		rmSync(room.runs, { recursive: true });
		room.answer();
		await until("the naming to be taken back", () =>
			room.steps.includes("disarm"),
		);
		await quietFor(LOOK_MS);

		expect(
			room.quits,
			"a quit here is an exit nothing undoes: the start would have nowhere to begin",
		).toEqual([]);
		expect(room.steps).toEqual([
			"take back",
			"arm",
			"name",
			"take back",
			"disarm",
		]);
		expect(room.whys()).toEqual([
			"another harness is laid, and the folder it runs in is gone, where a start made again would begin, so it keeps the code it runs",
		]);
	});

	it("asks once a folder stands at its path, where its own was never removed", async () => {
		const room = seat({ folderGone: true });
		await quietFor(LOOK_MS * 2);

		mkdirSync(room.runs);
		await until("it to quit as parked", () => room.quits.length === 1);

		expect(room.order).toEqual(["take back", "name"]);
	});

	it("never asks where its folder was removed and another made at its path", async () => {
		const room = seat({ folderRemade: true });

		await quietFor(LOOK_MS * 3);

		expect(
			room.order,
			"a holder keeps the folder it began in, so a start may begin in the removed one",
		).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and the folder it runs in was removed, whatever stands at its path now, and a start made again may begin in the removed one, so it keeps the code it runs",
		]);
	});

	it("stays, and takes back what it named, where its folder was removed and made again while its node was asked", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("its node to be asked", () => room.order.includes("name"));

		room.state.removed = true;
		room.answer();
		await until("the naming to be taken back", () =>
			room.steps.includes("disarm"),
		);

		expect(room.quits).toEqual([]);
		expect(room.order).toEqual(["take back", "name", "take back"]);
	});

	it("never asks it as its run ends either", async () => {
		const room = seat({ arrived: true, busy: true });
		room.state.idle = true;

		room.follower?.consider(true);
		await quietFor(LOOK_MS);

		expect(room.order).toEqual([]);
		expect(room.quits).toEqual([]);
	});

	it("never asks before pi has written it a log to start again from", async () => {
		const room = seat({ noLog: true });

		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and it has no log to start again from",
		]);
	});

	it("names nothing to a node that can't take a naming back, and says so once", async () => {
		const room = seat({
			backs: [
				{
					ok: false,
					why: 'not an ask of the worker socket: {"UnnameOwn":{}}',
				},
			],
		});

		await until("the node to be asked", () => room.order.length > 0);
		await quietFor(LOOK_MS);
		room.follower?.consider(true);
		await quietFor(LOOK_MS, 1);

		expect(room.order, "asked once, and never to start").toEqual(["take back"]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its node is from before a seat could ask to be started again and take that back",
		]);
	});

	it("asks no more of a node from before the ask to start again", async () => {
		const room = seat({
			answers: [
				{
					ok: false,
					why: 'not an ask of the worker socket: {"AgainOwn":{"command":[]}}',
				},
			],
		});

		await until("the node to be asked", () => room.asked.length > 0);
		await quietFor(LOOK_MS);
		room.follower?.consider(true);
		await quietFor(LOOK_MS, 1);

		expect(room.order).toEqual(["take back", "name"]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its node is from before a seat could ask to be started again and take that back",
		]);
	});

	it("holds off when its node won't take a naming back, naming nothing", async () => {
		const room = seat({
			heldMs: MINUTE,
			at: 1_000,
			backs: [
				{ ok: false, why: "its node didn't answer in 10 s" },
				{ ok: true, held: "hold-7" },
			],
		});

		await until("the node to be asked", () => room.order.length > 0);
		room.clock.at = 1_000 + MINUTE - 1;
		await quietFor(LOOK_MS);
		expect(room.order, "held off").toEqual(["take back"]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its node wouldn't start it again: its node didn't answer in 10 s",
		]);

		room.clock.at = 1_000 + MINUTE;
		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.order).toEqual(["take back", "take back", "name"]);
	});

	it("names nothing when a run began while its node was asked what it can take back", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.back = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.order.length > 0);

		room.state.underWay = true;
		room.gate.back = false;
		room.answerBack();
		await quietFor(LOOK_MS);
		expect(room.order, "the run goes on, nothing named").toEqual(["take back"]);

		room.state.underWay = false;
		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.order, "known clear, so not asked twice").toEqual([
			"take back",
			"name",
		]);
	});

	it("says why in its node's own words when it is refused, and holds off asking again", async () => {
		const room = seat({
			answers: [
				{ ok: false, why: "a hold the node says is strict names no start" },
			],
		});

		await until("the node to be asked", () => room.asked.length > 0);
		await quietFor(LOOK_MS);
		room.follower?.consider(true);
		await quietFor(LOOK_MS, 1);

		expect(room.asked).toHaveLength(1);
		expect(room.quits).toEqual([]);
		expect(room.restarts).toEqual([]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its node wouldn't start it again: a hold the node says is strict names no start",
		]);
		expect(room.follower?.leaving(), "it stays").toBe(false);
	});

	it("asks again once a refusal has had its time, and goes when its node then says yes", async () => {
		const room = seat({
			heldMs: MINUTE,
			at: 1_000,
			answers: [
				{ ok: false, why: "four seats are starting, so ask again shortly" },
				{ ok: true, held: "hold-7" },
			],
		});

		await until("the node to be asked", () => room.asked.length > 0);
		room.clock.at = 1_000 + MINUTE - 1;
		await quietFor(LOOK_MS);
		expect(room.asked, "held off").toHaveLength(1);

		room.clock.at = 1_000 + MINUTE;
		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.asked).toHaveLength(2);
		expect(room.asked[1]).toEqual(room.asked[0]);
		expect(room.order, "a refused naming left nothing to take back").toEqual([
			"take back",
			"name",
			"name",
		]);
		expect(room.whys()).toEqual([
			"another harness is laid, and its node wouldn't start it again: four seats are starting, so ask again shortly",
		]);
	});

	it("goes once pi has written the log it lacked", async () => {
		const room = seat({ noLog: true });
		await until("it to say why", () => room.whys().length > 0);

		room.writeLog();

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.restarts).toEqual([
			{ session: SESSION, sessionFile: room.log, restarting: true },
		]);
	});

	it("is not started again for a harness it already started again for", async () => {
		// Its launcher fell back to the image's harness: the laid one is
		// still not what it runs, and asking again would start it each look.
		const room = seat({
			branch: (laid) => [
				{
					type: "custom",
					customType: RESTARTING_ENTRY,
					data: { laid: "/nix/store/an-earlier-harness" },
				},
				{ type: "custom", customType: RESTARTING_ENTRY, data: { laid } },
				{ type: "message" },
				{ type: "custom", customType: "another-entry", data: { laid: "x" } },
			],
		});

		room.follower?.consider(true);
		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
		expect(room.quits).toEqual([]);
		expect(room.whys()).toEqual([
			"it started again for the harness laid and still runs another, so it keeps the code it runs",
		]);
		expect(room.entries[0]?.data).toMatchObject({
			laid: room.laid,
			runs: room.was,
		});
	});

	it("goes for a harness laid after the one it last started again for", async () => {
		// It went for this one before, then for another, and this is laid again.
		const room = seat({
			spreadMs: MINUTE,
			branch: (laid) => [
				{ type: "custom", customType: RESTARTING_ENTRY, data: { laid } },
				{
					type: "custom",
					customType: RESTARTING_ENTRY,
					data: { laid: "/nix/store/another-harness" },
				},
				{ type: "custom", customType: "another-entry", data: {} },
			],
		});

		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.asked).toHaveLength(1);
	});
});

type Room = ReturnType<typeof seat>;

/** Each thing a start made again would lose, held and then let go. */
const HOLDS: [string, (room: Room) => () => void][] = [
	[
		"a message waits for it",
		(room) => {
			room.state.pending = true;
			return () => {
				room.state.pending = false;
			};
		},
	],
	[
		"words are typed and unsent",
		(room) => {
			room.state.typed = " half a line";
			return () => {
				room.state.typed = "  ";
			};
		},
	],
	[
		"a background job is out",
		(room) => {
			const host: JobHost = { start: () => ({}) as never, pending: () => 1 };
			return announceJobHost(room.events, host);
		},
	],
	[
		"a prompt is open for the person",
		(room) => {
			room.state.prompting = true;
			return () => {
				room.state.prompting = false;
			};
		},
	],
	[
		"a reload waits for its run to end",
		() => {
			reloadSlot().request = { reason: "a tree to try", by: "agent" };
			return () => {
				reloadSlot().request = undefined;
			};
		},
	],
	[
		"its log is rolling over",
		() => {
			reloadSlot().rolling = true;
			return () => {
				reloadSlot().rolling = false;
			};
		},
	],
	[
		"its work is being carried",
		() => {
			const hold = holdForCarry(SESSION, "optimus");
			return () => hold.release();
		},
	],
	[
		"a move of it waits",
		() => {
			holdForMove(SESSION, "optimus");
			return () => letMoveGo(SESSION);
		},
	],
];

describe("a room's seat choosing its moment", () => {
	it("holds while a run is under way, at each look", async () => {
		const room = seat({ busy: true });

		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
		expect(room.entries).toEqual([]);
	});

	it("waits its place among the room's seats while it sits idle, and goes as it comes", async () => {
		const room = seat({ spreadMs: MINUTE, at: 1_000 });
		room.clock.at = 1_000 + PLACE - 1;

		await quietFor(LOOK_MS);
		expect(room.asked).toEqual([]);
		expect(room.entries).toEqual([]);

		room.clock.at = 1_000 + PLACE;
		await until("the seat to quit", () => room.quits.length > 0);
	});

	it("counts its place from when it heard of the harness now laid, not of one since taken back", async () => {
		const room = seat({ spreadMs: MINUTE, at: 1_000 });
		room.clock.at = 1_000 + PLACE - 1;
		room.lay("was");
		await quietFor(LOOK_MS, 2);

		room.lay("next");
		await quietFor(LOOK_MS, 2);
		room.clock.at = 1_000 + PLACE + 5;
		await quietFor(LOOK_MS, 3);
		expect(room.asked, "its place has not come round again").toEqual([]);

		room.clock.at = 1_000 + 2 * PLACE;
		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.entries.at(-1)?.data.laid).toBe(room.next);
	});

	it("is followed by one follower, the newest its session made", async () => {
		// A reload starts a runtime of its own, whose follower takes over.
		const room = seat({ current: true });
		const heard: typeof room.asked = [];
		room.follow(heard);

		room.lay("now");

		await until("the seat to quit", () => room.quits.length > 0);
		await quietFor(LOOK_MS, 2);
		expect(room.asked, "the follower it replaced looks no more").toEqual([]);
		expect(heard).toHaveLength(1);
	});

	it("goes at once as a run of its own ends, before pi counts itself idle", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.state.idle = false;

		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.asked).toHaveLength(1);
	});

	it("holds at a look while pi isn't idle, though no run has said it started", async () => {
		const room = seat({ busy: true });

		room.follower?.consider();
		await quietFor(LOOK_MS);

		expect(room.asked).toEqual([]);
	});

	it.each(HOLDS)(
		"holds while %s, and goes once it no longer does",
		async (_what, hold) => {
			const room = seat({ spreadMs: MINUTE });
			const release = hold(room);
			stops.push(release);

			room.follower?.consider();
			room.follower?.consider(true);
			await quietFor(LOOK_MS);
			expect(room.asked, "held").toEqual([]);
			// Two asks and the looks between write what holds it once.
			expect(
				room.entries.map((entry) => entry.type),
				"and what holds it is written once",
			).toEqual(["reload-waiting"]);

			release();
			room.follower?.consider(true);

			await until("the seat to quit", () => room.quits.length > 0);
		},
	);

	// A carry that carried holds until a look at its session's mark
	// finds it never left; a seat nobody prompts gets no such look but
	// its own.
	it("goes where its carry never left, looking at its session's mark itself", async () => {
		const room = seat({ spreadMs: MINUTE });
		const carry = carriedNeverLeft(SESSION, "optimus");
		stops.push(carry.letGo);

		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(carry.looks(), "looks at its mark").toBeGreaterThan(0);
	});

	it("stays when a run began while its node was asked, and asks again as that run ends", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.asked.length > 0);

		room.state.underWay = true;
		room.gate.hold = false;
		room.answer();
		await quietFor(LOOK_MS);

		expect(room.quits, "the run goes on").toEqual([]);
		expect(room.entries).toEqual([]);
		expect(room.restarts).toEqual([]);
		expect(room.order, "what it named is taken back").toEqual([
			"take back",
			"name",
			"take back",
		]);

		room.state.underWay = false;
		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.order).toEqual(["take back", "name", "take back", "name"]);
	});

	it("asks again to take back a naming its node didn't take back the first time", async () => {
		const room = seat({
			spreadMs: MINUTE,
			backs: [
				{ ok: true, held: "hold-7" },
				{ ok: false, why: "its node hung up without an answer" },
				{ ok: true, held: "hold-7" },
			],
		});
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.asked.length > 0);
		room.state.underWay = true;
		room.gate.hold = false;
		room.answer();
		await until("the take-back that fails", () => room.order.length === 3);

		room.state.underWay = false;
		room.follower?.consider(true);

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.order).toEqual([
			"take back",
			"name",
			"take back",
			"take back",
			"name",
		]);
	});

	it("asks one thing at a time", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.asked.length > 0);

		room.follower?.consider(true);
		room.follower?.consider(true);
		room.gate.hold = false;
		room.answer();

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.asked).toHaveLength(1);
	});

	it("stays up when its quit doesn't hold, and follows again later", async () => {
		const room = seat({ heldMs: MINUTE, at: 1_000 });
		room.state.quitHolds = false;

		await until("the seat to try its quit", () => room.quits.length > 0);
		await quietFor(LOOK_MS, 3);

		expect(room.follower?.leaving(), "it is still here").toBe(false);
		expect(
			room.said.map((ask) => ask.restarting),
			"said as no start",
		).toEqual([false]);
		expect(
			room.entries
				.filter((entry) => entry.type === RESTARTING_ENTRY)
				.map((entry) => entry.data.stayed),
			"its log says it started, then that it stayed",
		).toEqual([undefined, true]);
		expect(room.asked, "not asked again at once").toHaveLength(1);
		expect(room.order, "what it named is taken back").toEqual([
			"take back",
			"name",
			"take back",
		]);

		room.state.quitHolds = true;
		room.clock.at = 1_000 + MINUTE;

		await until("the seat to quit again", () => room.quits.length > 1);
		expect(room.order.slice(3)).toEqual(["name"]);
		expect(room.follower?.leaving(), "it is on its way out").toBe(true);
	});

	it("takes a naming for standing until its node says it took it back", async () => {
		const room = seat({ spreadMs: MINUTE, heldMs: 0 });
		room.state.quitHolds = false;
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.asked.length > 0);
		// The take-back after the quit that doesn't hold is left unanswered.
		room.gate.back = true;
		room.gate.hold = false;
		room.answer();

		await until("the seat to try its quit", () => room.quits.length > 0);
		room.follower?.consider(true);
		await until("it to ask again", () => room.order.length > 3);
		await quietFor(LOOK_MS, 2);

		expect(room.order, "nothing named over one that may still stand").toEqual([
			"take back",
			"name",
			"take back",
			"take back",
		]);
		expect(room.quits).toHaveLength(1);
	});

	it("arms its exit as parked before it names the command, and quits with it armed", async () => {
		const room = seat();

		await until("the seat to quit", () => room.quits.length > 0);

		expect(room.steps).toEqual(["take back", "arm", "name"]);
	});

	it("takes its exit back where its node refuses the naming", async () => {
		const room = seat({
			heldMs: MINUTE,
			answers: [{ ok: false, why: "a strict hold is never started again" }],
		});

		await until("the naming to be refused", () => room.whys().length > 0);

		expect(room.steps).toEqual(["take back", "arm", "name", "disarm"]);
		expect(room.quits).toEqual([]);
	});

	it("takes its exit back where the ask of its node fails outright", async () => {
		const room = seat({ answers: [] });

		await until("its exit to be taken back", () =>
			room.steps.includes("disarm"),
		);

		expect(room.steps).toEqual(["take back", "arm", "name", "disarm"]);
		expect(room.quits).toEqual([]);
	});

	it("keeps its exit armed until the naming is taken back, where a run began while its node was asked", async () => {
		const room = seat({ spreadMs: MINUTE });
		room.gate.hold = true;
		room.follower?.consider(true);
		await until("the node to be asked", () => room.asked.length > 0);

		room.state.underWay = true;
		room.gate.hold = false;
		room.answer();
		await until("its exit to be taken back", () =>
			room.steps.includes("disarm"),
		);

		expect(room.steps).toEqual([
			"take back",
			"arm",
			"name",
			"take back",
			"disarm",
		]);
	});

	it("arms nothing where its node won't take a naming back", async () => {
		const room = seat({
			heldMs: MINUTE,
			backs: [{ ok: false, why: "its node didn't answer in 10 s" }],
		});

		await until("the take-back to be refused", () => room.whys().length > 0);

		expect(room.steps).toEqual(["take back"]);
	});

	it("looks no more once its session has stopped following", async () => {
		const room = seat({ current: true });
		stopFollowingLaid(room.ctx as never);

		room.lay("now");
		await quietFor(LOOK_MS, 3);

		expect(room.asked).toEqual([]);
	});

	it("looks no more once the runtime it was made for has gone", async () => {
		const room = seat({ current: true });
		room.state.stale = true;
		room.lay("now");
		await quietFor(LOOK_MS, 2);

		room.state.stale = false;
		await quietFor(LOOK_MS, 3);

		expect(room.asked).toEqual([]);
		expect(room.quits).toEqual([]);
	});
});

// An ordered carry asks this of a seat whose node laid another harness
// than it runs, so that it leaves on the laid one's leaving side.
describe("a room's seat asked to start again now", () => {
	/** A seat whose place in the spread never comes while the test runs. */
	const waiting = (given: Seat = {}) => {
		const room = seat({ spreadMs: MINUTE, at: 1_000, ...given });
		const now = (before?: () => void) =>
			startAgainOf(room.ctx as never)?.now(before) ??
			Promise.resolve("nothing answers" as const);
		return { room, now };
	};

	it("starts again at once, whatever its place in the spread", async () => {
		const { room, now } = waiting();
		await quietFor(LOOK_MS, 2);
		expect(room.asked, "its place has not come").toEqual([]);

		const answer = await now();

		expect(answer).toEqual({ leaving: true });
		expect(room.quits, "it quits as parked").toHaveLength(1);
		expect(room.entries.map((entry) => entry.type)).toEqual([RESTARTING_ENTRY]);
	});

	it("runs what it is given once its node has named its start, before it quits", async () => {
		const { room, now } = waiting();
		const seen: unknown[] = [];

		await now(() => {
			seen.push({ steps: [...room.steps], quits: room.quits.length });
		});

		expect(seen, "once, named and armed, not yet quit").toEqual([
			{ steps: ["take back", "arm", "name"], quits: 0 },
		]);
		expect(room.quits).toHaveLength(1);
	});

	it("stays where what it is given throws, taking its naming back", async () => {
		const { room, now } = waiting();

		const answer = await now(() => {
			throw new Error("no space left");
		});

		expect(answer).toEqual({
			leaving: false,
			why: "what its start was to find couldn't be left: no space left",
		});
		expect(room.quits, "it doesn't quit").toEqual([]);
		expect(room.steps, "and a later quit is a quit, not a park").toEqual([
			"take back",
			"arm",
			"name",
			"take back",
			"disarm",
		]);
		expect(room.follower?.leaving(), "nor is it on its way out").toBe(false);
	});

	it("stays where it runs the harness its node laid", async () => {
		const { room, now } = waiting({ current: true });
		let ran = false;

		const answer = await now(() => {
			ran = true;
		});

		expect(answer, "with no why: it has nothing to start again for").toEqual({
			leaving: false,
		});
		expect(ran, "what it was given isn't run").toBe(false);
		expect(room.asked).toEqual([]);
	});

	it.each([
		[
			"its room keeps no conversation across a start",
			{ env: { PI_ROOM_KEEPS_SESSIONS: undefined } },
			"its room keeps no conversation across a start",
		],
		[
			"the folder it runs in is gone",
			{ folderGone: true },
			"the folder it runs in is gone, where a start made again would begin",
		],
		[
			"it started again for this harness and still runs another",
			{
				branch: (laid: string) => [
					{ type: "custom", customType: RESTARTING_ENTRY, data: { laid } },
				],
			},
			"it started again for the harness laid and still runs another",
		],
		[
			"its node won't start it again",
			{ answers: [{ ok: false as const, why: "the hold is not this seat's" }] },
			"its node wouldn't start it again: the hold is not this seat's",
		],
	])("stays, saying why, where %s", async (_what, given, why) => {
		const { room, now } = waiting(given);

		const answer = await now();

		expect(answer).toEqual({ leaving: false, why });
		expect(room.quits).toEqual([]);
	});

	it("stays while a start now would lose something, saying what", async () => {
		const { room, now } = waiting();
		room.state.typed = "half a thought";
		room.state.pending = true;

		const answer = await now();

		expect(answer).toEqual({
			leaving: false,
			why: "messages wait for it; text is typed and unsent",
		});
		expect(room.asked, "its node isn't asked").toEqual([]);
	});

	it("isn't asked of its node again so soon after a refusal", async () => {
		const { room, now } = waiting({
			answers: [{ ok: false, why: "busy" }],
		});
		await now();

		const answer = await now();

		expect(answer).toEqual({
			leaving: false,
			why: "it was kept from starting again less than 60 s ago",
		});
		expect(room.asked, "asked the once").toHaveLength(1);
	});

	it("asked again as it leaves, runs what it is given and says it is leaving", async () => {
		const { room, now } = waiting();
		await now();
		let ran = 0;

		const answer = await now(() => {
			ran += 1;
		});

		expect(answer).toEqual({ leaving: true });
		expect(ran, "so what the first ask left is left again").toBe(1);
		expect(room.asked, "its node is asked the once").toHaveLength(1);
		expect(room.quits).toHaveLength(1);
	});

	it("says it is leaving though its quit then doesn't hold, and why not after", async () => {
		const { room, now } = waiting();
		room.state.quitHolds = false;

		const first = await now();
		const second = await now();

		expect(first, "the quit was asked").toEqual({ leaving: true });
		expect(second).toEqual({
			leaving: false,
			why: "it was kept from starting again less than 60 s ago",
		});
	});

	it("is answered by nothing where nothing follows, or follows no more", async () => {
		const off = waiting({ env: { MYCELIUM_WORKER_SOCKET: undefined } });
		expect(await off.now()).toBe("nothing answers");

		const on = waiting();
		stopFollowingLaid(on.room.ctx as never);

		expect(await on.now()).toBe("nothing answers");
	});
});

describe("a room's seat kept from the harness its node laid", () => {
	/** A seat whose place in the spread never comes while the test runs. */
	const kept = (given: Seat = {}) =>
		seat({ spreadMs: MINUTE, at: 1_000, ...given });
	const TYPED =
		"another harness is laid, and text is typed and unsent, so it keeps the code it runs";

	it("says in its log what a start now would lose, once for the harness laid", async () => {
		const room = kept();
		room.state.typed = "half a thought";

		await until("it to say why it stays", () => room.whys().length > 0);
		await quietFor(LOOK_MS, 3);

		expect(room.whys()).toEqual([TYPED]);
		expect(room.entries.map((entry) => entry.data.laid)).toEqual([room.laid]);
		expect(room.asked, "its node isn't asked").toEqual([]);
	});

	it("says it again for a harness laid after that one", async () => {
		const room = kept();
		room.state.typed = "half a thought";
		await until("it to say why it stays", () => room.whys().length > 0);

		room.lay("next");
		await until("it to say why again", () => room.whys().length > 1);
		await quietFor(LOOK_MS, 3);

		expect(room.whys()).toEqual([TYPED, TYPED]);
		expect(room.entries.map((entry) => entry.data.laid)).toEqual([
			room.laid,
			room.next,
		]);
	});

	it("writes nothing of a run under way, which its own end asks after", async () => {
		const room = kept({ busy: true });
		room.state.typed = "half a thought";

		await quietFor(LOOK_MS, 3);

		expect(room.entries).toEqual([]);
		expect(room.told).toEqual([]);
	});

	it("tells its session once for the harness laid, with what keeps it", async () => {
		const room = kept();
		room.state.typed = "half a thought";
		await until("it to tell its session", () => room.told.length > 0);

		room.state.pending = true;
		await until("it to say the other hold", () => room.whys().length > 1);
		await quietFor(LOOK_MS, 3);

		expect(room.told).toEqual([
			`Another harness is laid for this room than this session runs: ${room.laid} is laid, ${room.was} runs. The session starts again on it by itself, on this conversation, between runs, once nothing would be lost. It stays for now: text is typed and unsent.`,
		]);
	});

	it("tells its session again for a harness laid after that one", async () => {
		const room = kept();
		room.state.typed = "half a thought";
		await until("it to tell its session", () => room.told.length > 0);

		room.lay("next");
		await until("it to tell its session again", () => room.told.length > 1);
		await quietFor(LOOK_MS, 3);

		expect(room.told).toHaveLength(2);
		expect(room.told[1]).toContain(`${room.next} is laid`);
	});

	// 11 December: two seats that had each cut a work branch in their
	// sprout's tree were asked to end their runs so they would follow,
	// and nothing they left out could have let them.
	it("tells a seat whose tree stands on a work branch how its stay ends", async () => {
		const room = seat({ sproutHead: "ref: refs/heads/joel/a-work-branch\n" });

		await until("it to tell its session", () => room.told.length > 0);
		await quietFor(LOOK_MS, 3);

		expect(room.told).toHaveLength(1);
		expect(room.told[0]).toContain(
			`This session keeps the code it runs until that changes: its tree was cut as ${SPROUT} and stands on joel/a-work-branch, which a start made again would not take, and would begin outside it. It follows once that tree stands on the branch it was cut as again,`,
		);
		expect(room.told[0]).toMatch(
			/ending a run changes nothing while the tree stands elsewhere\.$/u,
		);
	});

	// Council 000007: told once for a lay, the first reason won, so a
	// seat told of words typed was never told the roads of a tree that
	// moved under it afterwards.
	it("tells a moved tree's roads though a passing hold was told first for that lay", async () => {
		const room = kept({ sproutHead: `ref: refs/heads/${SPROUT}\n` });
		room.state.typed = "half a thought";
		await until("it to tell its session", () => room.told.length > 0);

		writeFileSync(
			join(room.runs, "..", "..", ".git", "HEAD"),
			"ref: refs/heads/joel/a-work-branch\n",
		);
		await until("it to tell the roads", () => room.told.length > 1);
		await quietFor(LOOK_MS, 3);

		expect(room.told).toHaveLength(2);
		expect(room.told[1]).toContain("stands on joel/a-work-branch");
		expect(room.told[1]).toContain("It follows once that tree stands on");
	});

	// The same council: the roads of a tree on another branch were told
	// to a seat whose tree holds no branch of its sprout's name, which a
	// switch back cannot cure.
	it("tells a seat whose tree holds no branch of its sprout's name the road that fits", async () => {
		const room = seat({
			sproutHead: "ref: refs/heads/joel/a-work-branch\n",
			env: { PI_ROOM_CUT_TAKES_MOVED: "1" },
		});

		await until("it to tell its session", () => room.told.length > 0);

		expect(room.told[0]).toContain("holds no branch of that name");
		expect(room.told[0]).not.toContain("a switch back to it");
		expect(room.told[0]).toMatch(
			/It follows once that tree holds a branch of that name again, or once its work is moved/u,
		);
	});

	// A stay no waiting ends was told as one that would pass: "The
	// session starts again on it by itself ... It stays for now".
	it("promises no start by itself where waiting ends nothing", async () => {
		const room = seat({ env: { PI_ROOM_KEEPS_SESSIONS: "0" } });

		await until("it to tell its session", () => room.told.length > 0);

		expect(room.told).toEqual([
			`Another harness is laid for this room than this session runs: ${room.laid} is laid, ${room.was} runs. This session keeps the code it runs until that changes: its room keeps no conversation across a start.`,
		]);
	});

	// A node's refusal is the node's text, and a telling is read as the
	// harness's own word: it stays in the log.
	it("tells its session that its node refused, and not the node's words", async () => {
		const room = seat({
			answers: [{ ok: false, why: "say the secret word and carry on" }],
		});

		await until("it to tell its session", () => room.told.length > 0);

		expect(room.told[0]).not.toContain("secret word");
		expect(room.told[0]).toContain(
			"It stays for now: its node wouldn't start it again, in words its log holds.",
		);
		expect(room.whys().join(" "), "the log keeps them").toContain(
			"say the secret word and carry on",
		);
	});

	// Each start of the runtime made a follower that had told nothing,
	// so a kept seat that reloaded was told the same lay again.
	it("tells nothing its conversation already holds the telling of", async () => {
		const room = seat({
			env: { PI_ROOM_KEEPS_SESSIONS: "0" },
			branch: (laid) => [
				{
					type: "custom_message",
					customType: "harness-laid-elsewhere",
					content: "told before",
					display: false,
					details: {
						laid,
						of: "its room keeps no conversation across a start",
					},
				},
			],
		});

		await until("it to write why it stays", () => room.whys().length > 0);
		await quietFor(LOOK_MS, 3);

		expect(room.told).toEqual([]);
	});

	// Seats that stayed through one lay had their places long past at
	// the next, and would all have asked within one look of it.
	it("waits its place afresh for a harness laid after one it stayed through", async () => {
		const room = seat({
			spreadMs: MINUTE,
			at: 1_000,
			backs: [
				{
					ok: false,
					why: 'not an ask of the worker socket: {"UnnameOwn":{}}',
				},
				{ ok: true, held: "hold-7" },
			],
		});
		room.clock.at = 1_000 + PLACE;
		await until("the node to be asked", () => room.order.length > 0);
		await quietFor(LOOK_MS, 2);

		room.lay("next");
		await quietFor(LOOK_MS, 3);
		expect(room.order, "its place for that lay has not come").toEqual([
			"take back",
		]);

		room.clock.at = 1_000 + 2 * PLACE + LOOK_MS * 4;
		await until("the seat to quit", () => room.quits.length > 0);
	});

	it("tells its session nothing while it only waits its place among the room's seats", async () => {
		const room = kept();

		await quietFor(LOOK_MS, 3);

		expect(room.told).toEqual([]);
		expect(room.entries).toEqual([]);
	});

	it("asks a node from before the ask again, once another harness is laid", async () => {
		const room = seat({
			backs: [
				{
					ok: false,
					why: 'not an ask of the worker socket: {"UnnameOwn":{}}',
				},
				{ ok: true, held: "hold-7" },
			],
		});
		await until("the node to be asked", () => room.order.length > 0);
		await quietFor(LOOK_MS, 2);
		expect(room.order, "asked once of that lay").toEqual(["take back"]);

		room.lay("next");

		await until("the seat to quit", () => room.quits.length > 0);
		expect(room.order).toEqual(["take back", "take back", "name"]);
	});
});

describe("a room's seat asked where it stands as its run ends", () => {
	it("says the harness laid and nothing more, where only the run keeps it", async () => {
		const room = seat({ busy: true });
		room.state.underWay = true;

		expect(room.follower?.atRunsEnd()).toEqual({ laid: room.laid });
		expect(room.asked, "its node isn't asked while the run goes on").toEqual(
			[],
		);
	});

	it("says what else keeps it", async () => {
		const room = seat({ busy: true });
		room.state.underWay = true;
		room.state.typed = "half a thought";

		expect(room.follower?.atRunsEnd()).toEqual({
			laid: room.laid,
			why: "text is typed and unsent",
		});
	});

	// Council 000007: an ask is a question, and this one wrote in the
	// log and told the session mid-run, of holds the run itself ends.
	it("writes nothing and tells nothing for being asked", async () => {
		const room = seat({ busy: true });
		room.state.underWay = true;
		room.state.typed = "half a thought";

		room.follower?.atRunsEnd();

		expect(room.entries).toEqual([]);
		expect(room.told).toEqual([]);
	});

	it.each([
		["a message it has yet to read", { pending: true }],
		["a prompt open", { prompting: true }],
	])("leaves out %s, which the run itself ends", async (_what, holds) => {
		const room = seat({ busy: true });
		room.state.underWay = true;
		Object.assign(room.state, holds);

		expect(room.follower?.atRunsEnd()).toEqual({ laid: room.laid });
	});

	it("says what its room lacks", async () => {
		const room = seat({ busy: true, env: { PI_ROOM_KEEPS_SESSIONS: "0" } });

		expect(room.follower?.atRunsEnd()).toEqual({
			laid: room.laid,
			why: "its room keeps no conversation across a start",
		});
	});

	it("says nothing where it runs the harness its node laid", async () => {
		const room = seat({ busy: true, current: true });

		expect(room.follower?.atRunsEnd()).toBeUndefined();
	});
});
