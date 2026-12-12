/**
 * Away mode driven through the events pi emits, with a job host on the
 * bus standing in for job-workflow.
 *
 * Long because every case drives the same fake session, job host and
 * mocked desktop through the one extension, and splitting it would copy
 * that harness into each part.
 */

import {
	existsSync,
	mkdirSync,
	readFileSync,
	rmSync,
	statSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	createEventBus,
	type ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QUIET_MS } from "../../../extensions/away-workflow/carry-on.ts";
import {
	HELD_BACK_ENTRY,
	HELD_LOOK_MS,
} from "../../../extensions/away-workflow/held-back.ts";
import awayWorkflow from "../../../extensions/away-workflow/index.ts";
import { automatedText } from "../../../lib/internal/automated.ts";
import {
	AT_DESK_FOR_MS,
	deskMark,
	MARK_FRESH_MS,
	ONE_SITTING_MS,
	PARTING_MS,
	typedDir,
} from "../../../lib/internal/away/evidence.ts";
import {
	hereMarkPath,
	machineAwayPath,
	publishMachineWord,
	readMachineWord,
} from "../../../lib/internal/away/machine.ts";
import type { Notice } from "../../../lib/internal/away/notify.ts";
import { ROOM_GOAL } from "../../../lib/internal/away/room.ts";
import {
	comeBack,
	goAway,
	hold,
	isAway,
	resetAway,
	setProgressSource,
	snapshot,
	stoppingFromOutside,
} from "../../../lib/internal/away/state.ts";
import { PERSON_TALKED } from "../../../lib/internal/priority/typed.ts";
import { isRecord } from "../../../lib/internal/record.ts";
import {
	keptWantsDir,
	readKept,
} from "../../../lib/internal/session/kept-wants.ts";
import {
	leaveSession,
	stayInSession,
} from "../../../lib/internal/session/left.ts";
import {
	forgetNoPerson,
	noPersonHere,
} from "../../../lib/internal/session/no-person.ts";
import {
	onPersonWord,
	type PersonWordSaid,
} from "../../../lib/internal/session/person-word.ts";
import {
	isWakersAsk,
	WAKERS_ASK,
} from "../../../lib/internal/session/wakers.ts";
import {
	forgetWants,
	onWants,
	showWants,
	type WantEvent,
} from "../../../lib/internal/session/wants.ts";
import {
	announceJobHost,
	type Job,
	type RunningJob,
} from "../../../lib/jobs/index.ts";
import { until } from "../../support/until.ts";
import { dir, node, useStandInNode } from "../../support/worker-node.ts";

/** What would have reached the desktop. */
/**
 * A room's worker socket nothing listens at, in the tests' own state:
 * a seat dials its socket as it starts, and the real one's path would
 * reach a node where the tests run on a room.
 */
const NO_NODE = join(
	String(process.env.XDG_STATE_HOME),
	"no-node",
	"worker.sock",
);

const desktop = vi.hoisted(() => [] as Notice[]);
/** Whether the desktop has stopped answering, as while a reboot stops it. */
const silence = vi.hoisted(() => ({ on: false }));
vi.mock("../../../lib/internal/away/notify.ts", () => ({
	notify: async (notice: Notice) => {
		desktop.push(notice);
		return { id: desktop.length };
	},
	withdrawNotice: ({ id = 0 }) =>
		silence.on
			? new Promise(() => {})
			: Promise.resolve(Reflect.deleteProperty(desktop, id - 1)),
}));

/** The session's move as its presence and note would say it. */
const move = vi.hoisted(() => ({ waits: false, movedOn: false }));
vi.mock(
	"../../../extensions/away-workflow/held-back.ts",
	async (importOriginal) => ({
		...(await importOriginal<object>()),
		moveWaits: () => move.waits,
		movedOn: () => move.movedOn,
	}),
);

/** The login's runtime folder as a case names it, else the machine's own. */
const login = vi.hoisted(() => ({ folder: undefined as string | undefined }));
vi.mock(
	"../../../lib/internal/fence/compile-cache-place.ts",
	async (importOriginal) => {
		const real =
			await importOriginal<
				typeof import("../../../lib/internal/fence/compile-cache-place.ts")
			>();
		return {
			...real,
			loginRuntimeFolder: () => login.folder ?? real.loginRuntimeFolder(),
		};
	},
);

type Handler = (event: unknown, ctx: unknown) => unknown;

interface Tool {
	execute: (
		id: string,
		params: unknown,
		signal: undefined,
		onUpdate: undefined,
		ctx: unknown,
	) => Promise<{ content: { text: string }[] }>;
}

interface Said {
	customType: string;
	content: string;
	options: unknown;
}

interface FakeJob {
	summary?: string;
	withdrawn: boolean;
	/** Said to the model already, so no longer taken back. */
	said?: boolean;
}

const disposers: (() => unknown)[] = [];

function activate({
	hasUI = true,
	sessionId = "live",
	cwd = "/work/live",
} = {}) {
	const commands = new Map<
		string,
		(args: string, ctx: unknown) => Promise<void>
	>();
	const handlers = new Map<string, Handler[]>();
	const events = createEventBus();
	const said: Said[] = [];
	const entries: unknown[] = [];
	const jobs: FakeJob[] = [];
	// Background work the host says is under way, which the test sets.
	const running: RunningJob[] = [];
	const notices: string[] = [];
	const session = { busy: false };
	const wants: WantEvent[] = [];
	disposers.push(onWants(events, (want) => wants.push(want)));
	let tool: Tool | undefined;

	disposers.push(
		announceJobHost(events, {
			running: () => running,
			start: (): Job => {
				const job: FakeJob = { withdrawn: false };
				jobs.push(job);
				return {
					id: `j${jobs.length}`,
					signal: new AbortController().signal,
					finish: (outcome) => {
						job.summary = outcome.summary;
					},
					onDelivered: () => {},
					withdraw: () => {
						if (job.said) return false;
						job.withdrawn = true;
						return true;
					},
				};
			},
		}),
	);

	const pi = {
		events,
		on: (name: string, handler: Handler) => {
			handlers.set(name, [...(handlers.get(name) ?? []), handler]);
		},
		registerCommand: (
			name: string,
			definition: { handler: (args: string, ctx: unknown) => Promise<void> },
		) => commands.set(name, definition.handler),
		registerTool: (definition: Tool) => {
			tool = definition;
		},
		sendMessage: (
			message: { customType: string; content: string },
			options: unknown,
		) => said.push({ ...message, options }),
		appendEntry: (customType: string, data: unknown) =>
			entries.push({ type: "custom", customType, data }),
	};
	const ctx = {
		hasUI,
		cwd,
		isIdle: () => !session.busy,
		sessionManager: {
			getBranch: () => entries,
			getEntries: () => entries,
			getSessionId: () => sessionId,
		},
		ui: {
			setStatus: () => {},
			notify: (text: string) => notices.push(text),
			theme: { fg: (_colour: string, text: string) => text },
		},
	};
	awayWorkflow(pi as unknown as ExtensionAPI);
	const fire = async (name: string, event: unknown = {}) => {
		for (const handler of handlers.get(name) ?? []) await handler(event, ctx);
	};
	// Each session watches the machine's word until it shuts down.
	disposers.push(() => fire("session_shutdown"));
	const goAway = async (goal?: string) => {
		await tool?.execute("t1", goal ? { goal } : {}, undefined, undefined, ctx);
	};
	/** The model calling the away tool, and what it is told. */
	const call = async (params: Record<string, unknown>): Promise<string> => {
		const answer = await tool?.execute("t3", params, undefined, undefined, ctx);
		return answer?.content[0]?.text ?? "";
	};
	/** The model taking back a call it no longer wants held. */
	const withdraw = async (id: number): Promise<string> =>
		call({ withdraw: id });
	/** The model passing on that the person says they are back. */
	const sayBack = async (): Promise<string> => {
		const answer = await tool?.execute(
			"t2",
			{ back: true },
			undefined,
			undefined,
			ctx,
		);
		return answer?.content[0]?.text ?? "";
	};
	/** The person running `/name args`. */
	const command = async (name: string, args = "") => {
		await commands.get(name)?.(args, ctx);
	};
	/** A run that ends with this reply, with this many tool calls. */
	const runEnds = async (text: string, toolCalls = 1, stopReason = "stop") => {
		await fire("agent_end", {
			messages: [
				{
					role: "assistant",
					stopReason,
					content: [
						...Array.from({ length: toolCalls }, () => ({ type: "toolCall" })),
						{ type: "text", text },
					],
				},
			],
		});
		await fire("agent_settled", {});
	};
	/**
	 * Have the bus say something will wake this session, as the mesh would,
	 * for a resting line `named` takes.
	 */
	const wakeable = (
		waker = "a question [1] awaiting B",
		named: (line: string | undefined) => boolean = () => true,
	) => {
		events.on(WAKERS_ASK, (data: unknown) => {
			if (isWakersAsk(data) && data.session === sessionId && named(data.line)) {
				data.wakers.push(waker);
			}
		});
	};
	return {
		fire,
		events,
		said,
		entries,
		wakeable,
		jobs,
		running,
		notices,
		session,
		goAway,
		sayBack,
		withdraw,
		call,
		command,
		runEnds,
		wants,
	};
}

beforeEach(async () => {
	// A room's sessions start away; these sessions are at a desk.
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	desktop.splice(0);
	silence.on = false;
	move.waits = false;
	move.movedOn = false;
	forgetWants();
	// What one case's node said of its start is not the next one's.
	forgetNoPerson();
	// What an earlier case's session kept is not this one's.
	rmSync(keptWantsDir(), { recursive: true, force: true });
	rmSync(typedDir(), { recursive: true, force: true });
	rmSync(deskMark() ?? "", { force: true });
	resetAway();
	rmSync(machineAwayPath(), { force: true });
	rmSync(hereMarkPath(), { force: true });
});

afterEach(async () => {
	for (const dispose of disposers.splice(0)) await dispose();
	vi.unstubAllEnvs();
	vi.useRealTimers();
	resetAway();
	rmSync(machineAwayPath(), { force: true });
});

/** Move the clock on a second, so what follows is plainly later. */
function aSecondLater(): void {
	const now = Date.now();
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(now + 1_000);
}

describe("a session on a room", () => {
	useStandInNode();
	const LEFT = Date.parse("2026-12-10T03:00:00.000Z");

	/**
	 * Seat the sessions started after it on a room whose node says
	 * `home.mark` of the person's own machine to each ask; a reload asks
	 * again. The node's answers are counted once the seat has taken them.
	 */
	async function onRoomWhere(mark: unknown) {
		const home = { mark };
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "worker.sock"));
		const heard = await node(() => [
			JSON.stringify({ Ok: { HereMark: home.mark } }),
		]);
		/** Once the seat has taken the node's `nth` answer. */
		const taken = (nth = 1) =>
			until(`the seat to take answer ${nth}`, () => {
				// The start's own ask of whose start it was is not a mark's.
				const done = heard.connections.filter(
					(on) =>
						on.socket.destroyed &&
						!on.said.some((one) => isRecord(one) && "StartedOwn" in one),
				);
				return done.length >= nth;
			});
		return { home, taken };
	}

	/** A room whose node can't be asked: nothing listens at its socket. */
	function onRoomUnasked(): void {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "worker.sock"));
	}

	/**
	 * A seat as the harness before this rule left one: away by itself,
	 * with the room's goal, its node not yet asked.
	 */
	async function seatFromBefore() {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");
		goAway(ROOM_GOAL);
		return room;
	}

	// Joel, 10 December: "cloud machines and non cloud machines need to
	// be treated the same". A room's seat went away as it started, for
	// where it ran, and held what he could have answered from a window.
	it("starts here, as a seat at the person's own machine does", async () => {
		const { taken } = await onRoomWhere(null);
		const room = activate();

		await room.fire("session_start");
		await taken();

		expect(isAway(), "nobody said they left").toBe(false);
	});

	// The one line that turns it on: a start waits for its node's word
	// of whether it has a person, before anything of it is said.
	it("has learnt by its start's end that its node says it has no person", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "worker.sock"));
		await node((asked) => [
			JSON.stringify(
				"StartedOwn" in asked
					? { Ok: { StartedOwn: { held: "hold-7", unattended: true } } }
					: { Ok: { HereMark: null } },
			),
		]);
		const room = activate();

		await room.fire("session_start");

		expect(noPersonHere(), "learnt from the node as it started").toBe(true);
	});

	it("starts here where its node can't be asked", async () => {
		onRoomUnasked();
		const room = activate();

		await room.fire("session_start");

		expect(isAway(), "nothing is begun on a guess").toBe(false);
	});

	it("goes away once home's mark says the person left, from when it was written", async () => {
		await onRoomWhere({ mark: "away", written: LEFT, heard: LEFT + 40_000 });
		const room = activate();

		await room.fire("session_start");
		await until("the seat to go away", isAway);

		expect(snapshot().since).toBe("2026-12-10T03:00:00.000Z");
		expect(snapshot().goal, "the mark names no goal").toBe(undefined);
	});

	it("comes back once home's mark says they are here", async () => {
		const { home } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);

		home.mark = { mark: "here", written: LEFT + 60_000 };
		await room.fire("session_start", { reason: "reload" });
		await until("the seat to come back", () => !isAway());

		expect(room.notices).toContain(
			"Away mode ended: you are back at the machine.",
		);
	});

	it("stays away where its node then holds no mark, or refuses the ask", async () => {
		const { home, taken } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);

		home.mark = null;
		await room.fire("session_start", { reason: "reload" });
		await taken(2);
		const unmarked = isAway();
		home.mark = { mark: "asleep", written: LEFT + 60_000 };
		await room.fire("session_start", { reason: "reload" });
		await taken(3);

		expect(unmarked, "no mark ends nothing").toBe(true);
		expect(isAway(), "a word that doesn't read ends nothing").toBe(true);
	});

	// Joel, 9 December: "a number of sessions think i am away, i am not
	// away". A room's word was every seat's, so one seat's start or
	// leave sent away the seats he was typing in.
	it("reads no word kept on the room, and writes none as it starts", async () => {
		publishMachineWord({
			since: "2026-12-04T10:40:02.649Z",
			goal: "another seat's order",
		});
		rmSync(hereMarkPath(), { force: true });
		const stood = readFileSync(machineAwayPath(), "utf8");
		const { taken } = await onRoomWhere(null);
		const room = activate();

		await room.fire("session_start");
		await taken();

		expect(isAway(), "the room's word is no seat's").toBe(false);
		expect(readFileSync(machineAwayPath(), "utf8")).toBe(stood);
		expect(existsSync(hereMarkPath()), "a room keeps no mark").toBe(false);
	});

	it("goes away alone when told in it, and tells no other seat", async () => {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");

		const told = await room.call({ goal: "carry on my own order" });

		expect(isAway(), "the seat is away").toBe(true);
		expect(snapshot().goal).toBe("carry on my own order");
		expect(readMachineWord(), "no word is written").toBe(undefined);
		expect(told).toContain("in this session alone");
	});

	// Joel, 11 December, said he was leaving in a seat on a room; his
	// own machine rang for him nine minutes later. What he says in a
	// seat now goes on the bus as a dated word, which the seat's
	// presence carries to his own machine.
	/** A room's seat, and each word it says for the person's machine. */
	async function seatHeard() {
		onRoomUnasked();
		const room = activate();
		const heard: PersonWordSaid[] = [];
		disposers.push(onPersonWord(room.events, (said) => heard.push(said)));
		await room.fire("session_start");
		/** A run that a line the person typed in the seat began. */
		const typed = async (text: string) => {
			await room.fire("input", { text, source: "interactive" });
			await room.fire("agent_start");
		};
		return { room, heard, typed };
	}

	it("says that the person left, where a line of theirs began the run", async () => {
		const { room, heard, typed } = await seatHeard();
		await typed("I'm off for the night, carry on my own order");

		const told = await room.call({ goal: "carry on my own order" });

		expect(heard).toEqual([
			{ session: "live", word: { mark: "away", since: snapshot().since } },
		]);
		expect(told).toContain("own machine to take up within about a minute");
	});

	// One council said a call nobody's line began, as one a peer's
	// message woke, sent his own machine away with the seat's goal.
	it("says nothing of a leave the model called in a run no line of theirs began", async () => {
		const { room, heard } = await seatHeard();
		await room.fire("agent_start");

		const told = await room.call({ goal: "carry on my own order" });

		expect(heard, "words said for their machine").toEqual([]);
		expect(told).toContain("in this session alone");
	});

	it("says nothing of a leave called where nothing is known of the run", async () => {
		const { room, heard } = await seatHeard();

		const told = await room.call({ goal: "carry on my own order" });

		expect(heard, "words said for their machine").toEqual([]);
		expect(told).toContain("in this session alone");
	});

	it("says no goal, which stays the seat's own", async () => {
		const { room, heard, typed } = await seatHeard();
		await typed("I'm off, finish the drawer");

		await room.call({ goal: "finish the drawer" });

		expect(snapshot().goal).toBe("finish the drawer");
		expect(Object.keys(heard[0]?.word ?? {}).sort()).toEqual(["mark", "since"]);
	});

	// Words from the launcher end no absence by themselves, so the
	// seat is still away when the model passes his leaving on.
	it("dates a leave said again by when it was said, not by the absence's start", async () => {
		const { room, heard } = await seatHeard();
		await room.call({ goal: "carry on" });
		const began = snapshot().since;
		aSecondLater();
		room.events.emit(PERSON_TALKED, { at: new Date().toISOString() });
		await room.fire("agent_start");

		await room.call({ goal: "carry on" });

		expect(snapshot().since, "the absence keeps its start").toBe(began);
		expect(heard.map((said) => said.word)).toEqual([
			{ mark: "away", since: new Date().toISOString() },
		]);
	});

	it("says that the person left by their command", async () => {
		const { room, heard } = await seatHeard();

		await room.command("away", "carry on my own order");

		expect(heard.map((said) => said.word)).toEqual([
			{ mark: "away", since: snapshot().since },
		]);
	});

	it("says that they are back once they say so in it, and not for a line typed", async () => {
		const { room, heard, typed } = await seatHeard();
		await typed("I'm off");
		await room.goAway("carry on my own order");

		// A line typed brings back its own conversation alone.
		await typed("what stands?");
		const afterLine = heard.length;
		await typed("I'm off again");
		await room.goAway("carry on my own order");
		// A line typed in the instant they left is no return.
		aSecondLater();
		await typed("I'm back");
		const told = await room.sayBack();

		expect(afterLine, "words said once a line was typed").toBe(1);
		expect(heard.at(-1)).toEqual({
			session: "live",
			word: { mark: "here", since: new Date().toISOString() },
		});
		expect(heard.map((said) => said.word.mark)).toEqual([
			"away",
			"away",
			"here",
		]);
		expect(told).toContain("own machine is told they are back");
	});

	// The same council: a seat that was never away answered the
	// model's word with a return said home, which ended an absence he
	// had said at his own machine.
	it("says no return the model called in a run no line of theirs began", async () => {
		const { room, heard } = await seatHeard();
		await room.fire("agent_start");

		const told = await room.sayBack();

		expect(heard, "words said for their machine").toEqual([]);
		expect(told).toContain("No other was told");
	});

	it("says that they are back by their command", async () => {
		const { room, heard } = await seatHeard();
		await room.command("away", "carry on");

		await room.command("away", "off");

		expect(heard.map((said) => said.word.mark)).toEqual(["away", "here"]);
	});

	it("says nothing on the bus at a desk, whose word is the machine's file", async () => {
		const desk = activate();
		const heard: PersonWordSaid[] = [];
		disposers.push(onPersonWord(desk.events, (said) => heard.push(said)));
		await desk.fire("session_start");
		await desk.fire("input", { text: "I'm off", source: "interactive" });
		await desk.fire("agent_start");

		await desk.goAway("carry on");

		expect(heard).toEqual([]);
		expect(readMachineWord()?.away?.goal).toBe("carry on");
	});

	it("keeps an absence said in it through an older mark that they are here", async () => {
		const { taken } = await onRoomWhere({
			mark: "here",
			written: Date.now() - 3_600_000,
		});
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.goAway();

		await room.fire("session_start", { reason: "reload" });
		await taken(2);

		expect(isAway(), "they said it here since").toBe(true);
	});

	it("ends an absence said in it once home says, later, that they are here", async () => {
		const { home } = await onRoomWhere(null);
		const room = activate();
		await room.fire("session_start");
		await room.goAway("carry on my own order");

		home.mark = { mark: "here", written: Date.now() + 60_000 };
		await room.fire("session_start", { reason: "reload" });
		await until("the seat to come back", () => !isAway());

		expect(snapshot().goal).toBe(undefined);
	});

	it("keeps a goal said in it through a reload", async () => {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");
		await room.goAway("carry on my own order");

		await room.fire("session_start", { reason: "reload" });

		expect(snapshot().goal).toBe("carry on my own order");
	});

	it("keeps a goal the person's command said in it, as one its tool said", async () => {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");
		await room.command("away", "carry on my own order");

		await room.fire("session_start", { reason: "reload" });

		expect(snapshot().goal).toBe("carry on my own order");
	});

	// Until 10 December a room's seat went away by itself as it started,
	// with the room's goal: an absence nobody said, which a seat started
	// before this rule still holds.
	it("ends an absence an earlier rule began by itself once home says they are here", async () => {
		const room = await seatFromBefore();
		await onRoomWhere({ mark: "here", written: 0 });

		await room.fire("session_start", { reason: "reload" });
		await until("the seat to come back", () => !isAway());

		expect(room.notices).toContain(
			"Away mode ended: this session went away by itself as it started, and you never said you left.",
		);
	});

	// A node that holds no mark has not heard home yet, or home keeps
	// none: the person may be away, and a seat that came back on it
	// would hold every call for them.
	it("keeps such an absence while its node holds no mark of home", async () => {
		const room = await seatFromBefore();
		const { taken } = await onRoomWhere(null);

		await room.fire("session_start", { reason: "reload" });
		await taken();

		expect(isAway(), "nothing is ended on a guess").toBe(true);
		expect(room.notices.join("\n")).not.toContain("went away by itself");
	});

	// Only an absence nobody said ends on a `here` older than itself.
	it("keeps an absence said in it, with a goal or with none, while home's here is older", async () => {
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.goAway("carry on my own order");
		await room.fire("session_start", { reason: "reload" });
		await taken(2);
		const withGoal = isAway();
		comeBack();
		await room.goAway();

		await room.fire("session_start", { reason: "reload" });
		await taken(3);

		expect(withGoal, "one said with a goal").toBe(true);
		expect(isAway(), "one said with none").toBe(true);
	});

	// A seat that went away by a call of its own, in a run no line of the
	// person's began or joined, had no door back: home's `here` was
	// written before the absence, and a seat nobody types in is told
	// they are back by no line. Nobody said such an absence, so the
	// model's word ends it where home, asked then, says they are here.
	// Home's `here` is no sign that they are at the machine, only that
	// they never said there that they left: an absence their own line
	// or command began in the seat is theirs, and keeps to a typed line.
	/** A seat away by a call in a run that no line of the person's began. */
	async function awayUnbidden(mark: unknown = { mark: "here", written: LEFT }) {
		const { home, taken } = await onRoomWhere(mark);
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.fire("agent_start");
		await room.goAway("carry on my own order");
		return { room, home, taken };
	}

	it("takes the model's word that they are back where home says they are here", async () => {
		const { room } = await awayUnbidden();

		const told = await room.sayBack();

		expect(told).toContain("Away mode has ended in this session");
		expect(told).toContain("own machine says they are here");
		expect(isAway(), "the seat agrees with home").toBe(false);
	});

	it("keeps an absence a line of the person's began, though home says they are here", async () => {
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.fire("input", {
			text: "I'm off for the night, carry on",
			source: "interactive",
		});
		await room.fire("agent_start");
		await room.goAway("carry on");

		const told = await room.sayBack();

		expect(told).toContain("Away mode stays on");
		expect(isAway(), "their own leave is ended by a model's word").toBe(true);
	});

	it("keeps an absence begun in a run a line of theirs joined", async () => {
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.fire("agent_start");
		await room.fire("input", {
			text: "and I'm leaving",
			source: "interactive",
		});
		await room.goAway("carry on");

		const told = await room.sayBack();

		expect(told).toContain("Away mode stays on");
		expect(isAway(), "a leave typed into the run is ended").toBe(true);
	});

	it("keeps an absence their command began", async () => {
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.fire("agent_start");
		await room.command("away", "carry on");

		const told = await room.sayBack();

		expect(told).toContain("Away mode stays on");
		expect(isAway(), "a leave by command is ended").toBe(true);
	});

	it("keeps an absence begun before any run it knows of", async () => {
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.goAway("carry on my own order");

		const told = await room.sayBack();

		expect(told).toContain("Away mode stays on");
		expect(isAway(), "a run nothing is known of is no one's word").toBe(true);
	});

	it("keeps the door through a reload, and shuts it once they say again that they leave", async () => {
		const { room, taken } = await awayUnbidden();
		await room.fire("session_start", { reason: "reload" });
		await taken(2);
		const kept = snapshot().unbidden;
		room.events.emit(PERSON_TALKED, { at: new Date().toISOString() });
		await room.fire("agent_start");

		await room.goAway("carry on");

		expect(kept, "the reload forgot how the absence began").toBe(true);
		expect(snapshot().unbidden, "a leave they said again is nobody's").toBe(
			undefined,
		);
	});

	it("is still back after a reload, once back by home's mark", async () => {
		const { room, taken } = await awayUnbidden();
		await room.sayBack();

		await room.fire("session_start", { reason: "reload" });
		await taken(3);

		expect(isAway(), "the return is lost in the reload").toBe(false);
	});

	it("says what was held without saying they typed, once back by home's mark", async () => {
		const { room } = await awayUnbidden();
		hold({ guard: "slack", title: "Save a draft", body: "hello" });

		await room.sayBack();

		const steered = room.said.map((one) => one.content).join("\n");
		expect(steered).toContain("Save a draft");
		expect(steered).toContain("own machine says they are here");
		expect(steered).not.toContain("Deal with what they said first");
	});

	it("says a seat already back is not away, and asks its node nothing", async () => {
		const { room, taken } = await awayUnbidden();
		await room.sayBack();
		await taken(2);

		const again = await room.sayBack();

		expect(again).toContain("is not away");
		expect(again).not.toContain("Away mode stays on");
		expect(again).not.toContain("has ended");
	});

	it("takes a line typed while its node is asked as their return", async () => {
		const { room } = await awayUnbidden();
		aSecondLater();

		const telling = room.sayBack();
		await room.fire("input", { text: "I'm here", source: "interactive" });
		const told = await telling;

		expect(told).toContain("Deal with what the user said first");
		expect(told).not.toContain("typed nothing");
		expect(isAway(), "their line ends it").toBe(false);
	});

	it("keeps the absence where home says they left, and says that is why", async () => {
		const { room, home } = await awayUnbidden();
		home.mark = { mark: "away", written: Date.now() + 60_000 };

		const told = await room.sayBack();

		expect(told).toContain("Away mode stays on");
		expect(told).toContain("own machine says they left");
		expect(told).not.toContain("call away with back again");
		expect(isAway(), "the absence is ended against home").toBe(true);
	});

	it("keeps the absence where its node holds no mark, or gives no word", async () => {
		const { room } = await awayUnbidden(null);
		const unmarked = await room.sayBack();
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "no-node.sock"));

		const unasked = await room.sayBack();

		expect(unmarked).toContain("Away mode stays on");
		expect(unmarked).toContain("holds no word from the user's own machine");
		expect(unasked).toContain("Away mode stays on");
		expect(unasked).toContain("gave no word");
		expect(isAway(), "nothing is ended on a guess").toBe(true);
	});

	it("ends such an absence once home says they are here, however long ago", async () => {
		const room = await seatFromBefore();
		await onRoomWhere({ mark: "here", written: LEFT });

		await room.fire("session_start", { reason: "reload" });
		await until("the seat to come back", () => !isAway());

		expect(isAway(), "the mark is older than the absence, and ends it").toBe(
			false,
		);
	});

	it("says what such an absence held, and that nobody left", async () => {
		const room = await seatFromBefore();
		hold({ guard: "slack", title: "Save a draft", body: "hello" });
		await onRoomWhere({ mark: "here", written: LEFT });

		await room.fire("session_start", { reason: "reload" });
		await until("the seat to come back", () => !isAway());

		expect(room.said.map((one) => one.content).join("\n")).toContain(
			"this session went away by itself as it started",
		);
	});

	it("keeps such an absence while home says they left, and while its node can't be asked", async () => {
		const room = await seatFromBefore();
		const { taken } = await onRoomWhere({ mark: "away", written: LEFT });
		await room.fire("session_start", { reason: "reload" });
		await taken();
		const marked = isAway();

		vi.stubEnv("MYCELIUM_WORKER_SOCKET", join(dir, "no-node.sock"));
		await room.fire("session_start", { reason: "reload" });

		expect(marked, "home says they left").toBe(true);
		expect(isAway(), "nothing is ended on a guess").toBe(true);
	});

	// A harness before 8 December handed the room's word's goal to every
	// session on the room, so a goal a session holds that its log
	// doesn't say was said in it is not known to be its own.
	it("lets go of a goal its log doesn't say was said in it, for the room's own, and writes so", async () => {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");
		// As a session took it from the room's word, before 8 December.
		goAway("an order from days ago");

		await room.fire("session_start", { reason: "reload" });

		expect(isAway(), "it stays away").toBe(true);
		expect(snapshot().goal).toBe(ROOM_GOAL);
		expect(room.entries, "its log says what was let go").toContainEqual(
			expect.objectContaining({
				customType: "away-goal-let-go",
				data: expect.objectContaining({ goal: "an order from days ago" }),
			}),
		);
	});

	it("writes nothing of a goal let go where it holds the room's own, or none", async () => {
		const room = await seatFromBefore();
		await room.fire("session_start", { reason: "reload" });
		const held = snapshot().goal;
		comeBack();
		// As an absence taken from home's mark stands.
		goAway(undefined, new Date(LEFT));

		await room.fire("session_start", { reason: "reload" });

		expect(held).toBe(ROOM_GOAL);
		expect(snapshot().goal, "an absence with no goal gains none").toBe(
			undefined,
		);
		expect(room.entries).not.toContainEqual(
			expect.objectContaining({ customType: "away-goal-let-go" }),
		);
	});

	it("stays away through the brief its start hands pi as a line", async () => {
		// On 3 December two room lanes hung on a dialog: the brief their
		// start typed ended away mode as a line of the person's (HBZALA).
		await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);
		const argv = process.argv;
		process.argv = [argv[0] ?? "node", "pi", "--", "take up the brief"];
		try {
			await room.fire("input", {
				text: "take up the brief",
				source: "interactive",
			});
		} finally {
			process.argv = argv;
		}

		expect(isAway(), "a brief is no line of theirs").toBe(true);
	});

	it("stays away through a line a peer or the machine wrote", async () => {
		await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);

		await room.fire("input", {
			text: automatedText("a peer's brief", "do the thing"),
			source: "interactive",
		});

		expect(isAway(), "nobody typed it").toBe(true);
	});

	// A seat he has joined from a window is one he can answer.
	it("comes back alone at a line the person types in it, and stays back while home still says they left", async () => {
		const { taken } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);

		await room.fire("input", {
			text: "are you there?",
			source: "interactive",
		});
		const typed = isAway();
		await room.fire("session_start", { reason: "reload" });
		await taken(2);

		expect(typed, "his line ends the seat's absence").toBe(false);
		expect(isAway(), "the same leave sends it nowhere").toBe(false);
		expect(readMachineWord(), "no other seat is told anything").toBe(undefined);
	});

	it("goes away again when home says they left anew", async () => {
		const { home } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);
		await room.fire("input", {
			text: "are you there?",
			source: "interactive",
		});

		home.mark = { mark: "away", written: LEFT + 7_200_000 };
		await room.fire("session_start", { reason: "reload" });
		await until("the seat to go away again", isAway);

		expect(snapshot().since).toBe("2026-12-10T05:00:00.000Z");
	});

	it("comes back alone when told they are back, and says no other was told", async () => {
		const { taken } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);
		await room.goAway("carry on my own order");
		const untyped = await room.sayBack();
		await room.fire("input", { text: "I'm back", source: "interactive" });

		const told = await room.sayBack();
		await room.fire("session_start", { reason: "reload" });
		await taken(2);

		expect(untyped, "a return nobody typed here is not taken").toContain(
			"Away mode stays on",
		);
		expect(told).toContain("own machine is told they are back");
		expect(isAway(), "it stays back while home says they left").toBe(false);
		expect(readMachineWord(), "no word is written").toBe(undefined);
	});

	it("comes back when told they are back after words of theirs came from outside its window", async () => {
		await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);
		room.events.emit(PERSON_TALKED, { at: new Date().toISOString() });
		const still = isAway();

		const told = await room.sayBack();

		expect(still, "their words alone end no absence").toBe(true);
		expect(told).toContain("own machine is told they are back");
		expect(isAway(), "the telling ends it").toBe(false);
	});

	it("stays back from the person's command while home still says they left", async () => {
		const { taken } = await onRoomWhere({ mark: "away", written: LEFT });
		const room = activate();
		await room.fire("session_start");
		await until("the seat to go away", isAway);

		await room.command("away", "off");
		await room.fire("session_start", { reason: "reload" });
		await taken(2);

		expect(isAway(), "the same leave sends it away no more").toBe(false);
	});

	it("keeps an absence said in it with a goal while its node holds no mark", async () => {
		const { taken } = await onRoomWhere(null);
		const room = activate();
		await room.fire("session_start");
		await taken();
		await room.goAway("carry on my own order");

		await room.fire("session_start", { reason: "reload" });
		await taken(2);

		expect(snapshot().goal).toBe("carry on my own order");
	});

	it("keeps a leave said with no goal in a seat an earlier rule sent away, though home says here", async () => {
		const room = await seatFromBefore();
		await room.goAway();
		const { taken } = await onRoomWhere({ mark: "here", written: LEFT });

		await room.fire("session_start", { reason: "reload" });
		await taken();

		expect(isAway(), "the person said they left, in it").toBe(true);
	});

	it("is ended in the seat alone by the person's command, which says so", async () => {
		onRoomUnasked();
		const room = activate();
		await room.fire("session_start");
		await room.command("away", "carry on my own order");

		await room.command("away", "off");

		expect(isAway(), "the seat is back").toBe(false);
		expect(room.notices).toContain(
			"Away mode ended in this session; your own machine is told, which the others follow.",
		);
		expect(readMachineWord(), "no word is written").toBe(undefined);
	});

	it("stays at hand on a machine a person sits at", async () => {
		const desk = activate();

		await desk.fire("session_start");

		expect(isAway(), "a desk's session starts here").toBe(false);
	});

	it("keeps the mark its rooms follow as it starts on a machine a person sits at", async () => {
		const desk = activate();

		await desk.fire("session_start");
		const here = readFileSync(hereMarkPath(), "utf8");
		await desk.goAway("sleep");

		expect(here, "nobody left").toBe("here");
		expect(readFileSync(hereMarkPath(), "utf8")).toBe("away");
	});

	// A session still on a harness from before the mark writes the
	// word alone: one that keeps the mark carries the word to it.
	it("carries to the mark a word written without one, on a machine a person sits at", async () => {
		const desk = activate();
		await desk.fire("session_start");
		const left = new Date(Date.now() - 60_000);

		writeFileSync(
			machineAwayPath(),
			`${JSON.stringify({
				away: { since: left.toISOString() },
				at: left.toISOString(),
			})}\n`,
		);

		await until(
			"the mark to say away",
			() => readFileSync(hereMarkPath(), "utf8") === "away",
		);
		expect(
			statSync(hereMarkPath()).mtimeMs,
			"dated by its word, not by when it was carried",
		).toBe(left.getTime());
	});

	it("takes the goal the machine's word says, on a machine a person sits at", async () => {
		publishMachineWord({ since: new Date().toISOString(), goal: "sleep" });
		const desk = activate();

		await desk.fire("session_start");

		expect(isAway(), "it is away as the machine is").toBe(true);
		expect(snapshot().goal).toBe("sleep");
	});
});

describe("a session this process rolled away from", () => {
	// On 3 November a copy left running on a log that had rolled over
	// kept writing the person's absence into it, hours after the switch.
	it("writes nothing of an absence into its old log", async () => {
		const live = activate();
		const left = activate({ sessionId: "left-1" });
		leaveSession("left-1");
		try {
			await left.fire("session_start");
			await live.fire("session_start");

			await live.goAway("finish the subquests");
		} finally {
			stayInSession("left-1");
		}

		expect(live.entries).not.toEqual([]);
		expect(left.entries).toEqual([]);
	});
});

describe("while away", () => {
	it("sends a run that stopped short back to work with the goal", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway("finish the subquests");

		await pi.runEnds("Here's where things stand.");

		expect(pi.jobs).toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain("finish the subquests");
	});

	it("names the plan's next item when quest-workflow says where it stands", async () => {
		const pi = activate();
		await pi.fire("session_start");
		setProgressSource(() => ({
			document: "PLAN-9",
			done: 1,
			total: 4,
			next: "Docs",
		}));
		await pi.goAway();

		await pi.runEnds("Paused.");

		expect(pi.jobs[0]?.summary).toContain(
			"PLAN-9: 1 of 4 items done. Next: Docs",
		);
	});

	it("lets a run that says Blocked rest while something will wake it", async () => {
		const pi = activate();
		pi.wakeable();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your credentials.");

		expect(pi.jobs).toHaveLength(0);
		expect(isAway(), "a Blocked run leaves away mode on").toBe(true);
	});

	it("sends a Blocked run with nothing to wake it back once, then lets it rest", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: waiting on #12 merging.");
		expect(pi.jobs).toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain(
			"nothing is set to wake this session",
		);

		await pi.runEnds("Blocked: waiting on #12 merging.");
		expect(pi.jobs, "the same line again rests").toHaveLength(1);
		expect(
			pi.entries.filter(
				(entry) =>
					isRecord(entry) && entry.customType === "away-blocked-unwoken",
			),
		).toEqual([
			{
				type: "custom",
				customType: "away-blocked-unwoken",
				data: { line: "Blocked: waiting on #12 merging.", sentBack: true },
			},
			{
				type: "custom",
				customType: "away-blocked-unwoken",
				data: { line: "Blocked: waiting on #12 merging.", sentBack: false },
			},
		]);
	});

	it("does not nudge when the person is here", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Want me to continue?");

		expect(pi.jobs).toHaveLength(0);
	});

	it("says in the transcript when it stops nudging", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		for (let i = 0; i < 3; i++) await pi.runEnds("Hmm.", 0);

		expect(pi.jobs).toHaveLength(2);
		expect(pi.said.map((s) => s.customType)).toContain("away-stopped");
	});
});

describe("reaching the person", () => {
	it("reaches them once when the first call is held, however many follow", async () => {
		const pi = activate();
		await pi.fire("session_start");
		setProgressSource(() => ({ document: "PLAN-9", done: 0, total: 2 }));
		await pi.goAway();

		hold({ guard: "pr", title: "Open PR #1" });
		hold({ guard: "pr", title: "Open PR #2" });

		expect(desktop).toHaveLength(1);
		expect(desktop[0]?.title).toBe("PLAN-9 holds a call for you");
	});

	it("reaches them with what a Blocked run needs, once for each thing", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Built it.\n\nBlocked: needs your npm one-time password.");
		await pi.runEnds("Blocked: needs your npm one-time password.");

		expect(desktop.map((n) => n.body)).toEqual([
			"needs your npm one-time password.",
		]);
	});

	it("leaves what it wants to the launcher while presence shows its wants", async () => {
		// The launcher posts a notice for each want in presence, so a desktop
		// notification of the same held call or Blocked: reached Joel twice,
		// and the second one was never withdrawn.
		const hide = showWants();
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		hold({ guard: "pr", title: "Open PR #1" });
		await pi.runEnds("Blocked: needs your npm one-time password.");
		for (let i = 0; i < 3; i++) await pi.runEnds("Hmm.", 0);
		hide();

		// Resting is no want, so it still says so, quietly.
		expect(desktop.map((n) => n.urgency)).toEqual(["low"]);
	});

	it("ends within the holder's grace while the desktop stops answering", async () => {
		// In the 22:22 reboot on 14 November, 8 of 10 held sessions outlived
		// the holder's 3 s after asking them to end and were killed.
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "pr", title: "Open PR #1" });
		await vi.waitFor(() => expect(desktop, "a notice is up").toHaveLength(1));

		silence.on = true;
		const started = performance.now();
		await pi.fire("session_shutdown", { reason: "quit" });
		const took = performance.now() - started;

		expect(took, "left well inside the holder's 3 s").toBeLessThan(2_000);
	}, 5_000);

	it("says quietly that a session rests once it stops being sent back", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		for (let i = 0; i < 3; i++) await pi.runEnds("Hmm.", 0);

		expect(desktop.map((n) => n.urgency)).toEqual(["low"]);
		await pi.fire("agent_start");
		expect(desktop.filter(Boolean), "a run took it back").toEqual([]);
	});

	it("reaches nobody while the person is here", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Blocked: needs you.");

		expect(desktop).toEqual([]);
	});

	it("reaches nobody from a session nobody is at", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");
		await pi.goAway();

		hold({ guard: "pr", title: "Open PR #1" });
		await pi.runEnds("Blocked: needs you.");

		expect(desktop).toEqual([]);
	});
});

describe("saying what it wants of the person", () => {
	const saidOf = (wants: WantEvent[]) => wants.map((w) => [w.kind, w.said]);
	const askedOf = (wants: WantEvent[]) =>
		wants.map((w) => ("asked" in w ? w.asked : undefined));

	// 4 December: a room lane's held call it no longer needed stood on
	// the person's list, and nothing the lane could call took it off.
	it("stops waiting on the person for a held call its session takes back", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "cloud", title: "Production Cloud Change" });
		hold({ guard: "pr", title: "Open PR #2" });

		const first = await pi.withdraw(1);
		const none = await pi.withdraw(1);
		const last = await pi.withdraw(2);

		expect(first).toBe(
			"Took back #1 (Production Cloud Change): it waits on the user no longer, and the call was not made. They are still told of it when they are back.",
		);
		expect(none).toBe("⊘ No held call goes by #1. Held: #2 (Open PR #2).");
		expect(last).toMatch(/^Took back #2/);
		expect(await pi.withdraw(2)).toBe(
			"⊘ No held call goes by #2. Nothing is held.",
		);
		expect(saidOf(pi.wants).slice(2)).toEqual([
			["approval", "Holds a call for you: Open PR #2"],
			["approval", null],
		]);
		expect(isAway(), "taking a call back ends no absence").toBe(true);
	});

	// Raised once an absence, the notice was never raised again for a
	// call held after the last one was taken back and its notice withdrawn.
	it("raises the desktop notice again for a call held after the last was taken back", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "pr", title: "Open PR #1" });
		await pi.withdraw(1);

		hold({ guard: "pr", title: "Open PR #2" });

		expect(desktop, "one raised for each").toHaveLength(2);
		expect(desktop[1]?.title).toMatch(/ holds a call for you$/);
	});

	// A model that fills every field sends a 0 or a null beside its goal,
	// and means the goal; a number beside a goal could mean either.
	it("takes back nothing for a withdraw that names no call, and refuses one beside a goal", async () => {
		const pi = activate();
		await pi.fire("session_start");

		const went = await pi.call({ goal: "finish the plan", withdraw: 0 });
		hold({ guard: "pr", title: "Open PR #1" });
		const beside = await pi.call({ goal: "something else", withdraw: 1 });
		const nothing = await pi.call({ withdraw: null });

		expect(went).toMatch(/finish the plan/);
		expect(isAway(), "a withdraw of 0 is no take-back").toBe(true);
		expect(beside).toMatch(
			/^⊘ withdraw takes back one held call and does nothing else/,
		);
		expect(nothing).not.toMatch(/Took back|No held call/);
		expect(snapshot().held, "nothing was taken back").toHaveLength(1);
	});

	it("tells a room's session that takes a call back nothing of its orchestrator", async () => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", NO_NODE);
		const room = activate();
		await room.fire("session_start");
		await room.goAway();
		hold({ guard: "cloud", title: "Production Cloud Change" });

		expect(await room.withdraw(1), "what a room's session is told").toBe(
			"Took back #1 (Production Cloud Change): it waits on the user no longer, and the call was not made. They are still told of it when they are back.",
		);
	});

	it("says the calls held, latest last, until the person is back", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		hold({ guard: "pr", title: "Open PR #1" });
		hold({ guard: "pr", title: "Open PR #2" });
		await pi.fire("input", { text: "morning", source: "interactive" });

		expect(saidOf(pi.wants)).toEqual([
			["approval", "Holds a call for you: Open PR #1"],
			["approval", "Holds 2 calls for you, the latest: Open PR #2"],
			["approval", null],
		]);
		expect(askedOf(pi.wants), "every call held, beside the latest").toEqual([
			undefined,
			"Holds 2 calls for you:\n- Open PR #1\n- Open PR #2",
			undefined,
		]);
		expect(
			pi.wants.map((w) => "held" in w && w.held),
			"each said as a held call, which no screen waits on",
		).toEqual([true, true, false]);
		const since = pi.wants.map((w) => ("since" in w ? w.since : null));
		expect(since[0]).toBe(since[1]);
	});

	it("says what a Blocked run needs until the person types", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Built it.\n\nBlocked: needs your npm one-time password.");
		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
		]);
		expect(askedOf(pi.wants)).toEqual([
			"Built it.\n\nBlocked: needs your npm one-time password.",
		]);

		await pi.fire("input", { text: "123456", source: "interactive" });
		expect(saidOf(pi.wants).at(-1)).toEqual(["blocked", null]);
	});

	// 9 December: with him away, a seat's runs each ended on one
	// `Blocked:` line, each started by a peer's message, and each rest
	// said the want again with that reply's own words.
	it("says a Blocked: once, however many runs rest on it while away", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Built it.\n\nBlocked: needs your npm one-time password.");
		for (let run = 2; run <= 4; run++) {
			await pi.runEnds(
				`A peer wrote (run ${run}).\n\nBlocked: needs your npm one-time password.`,
			);
		}

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
		]);
		expect(
			askedOf(pi.wants),
			"it keeps the words of the reply that first laid the ask out",
		).toEqual(["Built it.\n\nBlocked: needs your npm one-time password."]);
	});

	// Their words from the launcher end no absence, so a run it judges
	// can answer a line of theirs: that reply's words are what they wait
	// for, though it rests on the line that stands.
	it("says the reply that answers words of theirs, though it rests on the same Blocked:", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();
		const before = new Date(Date.now() - 60_000).toISOString();
		await pi.runEnds("Built it.\n\nBlocked: needs your npm one-time password.");

		// Written before the block stood, so they answer nothing it asks.
		pi.events.emit(PERSON_TALKED, { at: before });
		await pi.runEnds(
			"The build log is above.\n\nBlocked: needs your npm one-time password.",
		);

		expect(askedOf(pi.wants)).toEqual([
			"Built it.\n\nBlocked: needs your npm one-time password.",
			"The build log is above.\n\nBlocked: needs your npm one-time password.",
		]);
	});

	it("says a Blocked: again while away once a run between ended with nothing left", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("A peer lent one.\n\nDone: published.");
		await pi.runEnds(
			"It lapsed.\n\nBlocked: needs your npm one-time password.",
		);

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
			["blocked", null],
			["blocked", "needs your npm one-time password."],
		]);
	});

	it("says a Blocked: whose words changed while away", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("Blocked: the token expired, and only you can renew it.");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
			["blocked", "the token expired, and only you can renew it."],
		]);
	});

	it("says a bare Blocked: each time while away, as nothing tells two apart", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("The login failed.\n\nBlocked:");
		await pi.runEnds("The disk is full.\n\nBlocked:");

		expect(askedOf(pi.wants)).toEqual([
			"The login failed.\n\nBlocked:",
			"The disk is full.\n\nBlocked:",
		]);
	});

	it("takes a Blocked run's want back when a later run, sent back or woken, ends otherwise", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		expect(desktop.filter(Boolean), "its notice is up").toHaveLength(1);
		await pi.runEnds("A peer lent one.\n\nDone: published.");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
			["blocked", null],
		]);
		expect(desktop.filter(Boolean), "and its notice goes with it").toEqual([]);
	});

	// An unmarked ending while away is no ending: the run is sent back,
	// or rests past its nudges, blocked on the person all the same.
	it("keeps a Blocked run's want through a later run that ends unmarked", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		for (let i = 0; i < 4; i++) await pi.runEnds("Noted.", 0);

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
		]);
	});

	it("says what a bare Blocked: can, away as here", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked:");
		await pi.runEnds("Blocked:");

		expect(saidOf(pi.wants).at(-1)).toEqual([
			"blocked",
			"Blocked, and it didn't say on what",
		]);
	});

	it("keeps the notice of a Blocked: their words were written before", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();
		const before = new Date(Date.now() - 60_000).toISOString();
		await pi.runEnds("Blocked: needs your npm one-time password.");

		pi.events.emit(PERSON_TALKED, { at: before });
		expect(desktop.filter(Boolean), "written before it stood").toHaveLength(1);
		expect(saidOf(pi.wants)).toHaveLength(1);

		pi.events.emit(PERSON_TALKED, {
			at: new Date(Date.now() + 1_000).toISOString(),
		});
		await vi.waitFor(() => expect(desktop.filter(Boolean)).toEqual([]));
		expect(saidOf(pi.wants).at(-1)).toEqual(["blocked", null]);
	});

	// Back at the machine, they have still not given it what it needs.
	it("keeps a Blocked run's want when they come back in another window", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, npm-otp, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();
		await pi.runEnds("Blocked: needs your npm one-time password.");

		publishMachineWord(undefined, new Date(Date.now() + 1_000));
		await vi.waitFor(() => expect(isAway(), "back").toBe(false));

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
		]);
	});

	it("says a Blocked run's want with the person here, until a later run ends otherwise", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("A peer lent one.\n\nDone: published.");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
			["blocked", null],
		]);
	});

	// A plain pi has its own window: a reply there is read where it is.
	it("lists no answer to a typed line as unseen", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.fire("input", { text: "where are we at?", source: "interactive" });
		await pi.runEnds("Step 3 of 5, tests green.");

		expect(pi.wants).toEqual([]);
	});

	// On 30 November cells waiting only on a peer wrote "Blocked: nothing
	// needs Joel", and showed as asks for him.
	it("reaches nobody for a run that rests waiting, and takes back a Blocked before it", async () => {
		const pi = activate();
		pi.wakeable("a question awaiting an answer");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("Asked 1OGSE7.\n\nWaiting: 1OGSE7's round on #12.");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "needs your npm one-time password."],
			["blocked", null],
		]);
		expect(desktop, "only the Blocked notice was sent").toHaveLength(1);
		expect(desktop.filter(Boolean), "and it was taken back").toEqual([]);
		expect(pi.jobs, "it rests").toHaveLength(0);

		await pi.runEnds("Blocked: needs your npm one-time password.");
		expect(
			desktop.filter(Boolean).map((n) => n.body),
			"the same ask, made again, reaches them again",
		).toEqual(["needs your npm one-time password."]);
	});

	it("lets a run rest waiting on a peer its line names, as the mesh says it wakes for", async () => {
		const pi = activate();
		pi.wakeable("a word from 1OGSE7, named in the line it rests on", (line) =>
			(line ?? "").includes("1OGSE7"),
		);
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Asked for round 2.\n\nWaiting: 1OGSE7's round on #12.");
		expect(pi.jobs, "it rests").toHaveLength(0);
	});

	it("takes back a Blocked ask when a Waiting run is sent back, not only when it rests", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("Blocked: needs your npm one-time password.");
		await pi.runEnds("Asked nobody.\n\nWaiting: #12 merging.");

		expect(saidOf(pi.wants).at(-1)).toEqual(["blocked", null]);
		expect(pi.jobs.length, "the Waiting run was sent back").toBe(2);
	});

	it("says the question a run ended on, with the person here, until they answer", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nShall I take the first?");
		await pi.runEnds("Here's what I found.");
		expect(saidOf(pi.wants)).toEqual([["question", "Shall I take the first?"]]);
		expect(askedOf(pi.wants)).toEqual([
			"Two ways on.\n\nShall I take the first?",
		]);

		await pi.fire("input", { text: "yes", source: "interactive" });
		expect(saidOf(pi.wants).at(-1)).toEqual(["question", null]);
	});

	it("says no question from a Waiting: line, and takes back an earlier one", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nShall I take the first?");
		await pi.runEnds(
			"Waiting: 09:00, then ask WCJQSG whether B opens or waits?",
		);

		expect(saidOf(pi.wants)).toEqual([
			["question", "Shall I take the first?"],
			["question", null],
		]);
	});

	// On 9 December a seat's question was answered through a peer; its
	// next reply ended so and its row stood on its person's list.
	it("takes back a question when a later run ends Needs you: nothing", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nNeeds you: which of the two?");
		await pi.runEnds("A peer answered it.\n\nNeeds you: nothing");

		expect(saidOf(pi.wants)).toEqual([
			["question", "which of the two?"],
			["question", null],
		]);
	});

	it("keeps a question through a later run that ends unmarked", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nNeeds you: which of the two?");
		await pi.runEnds("A peer's line was read.");

		expect(saidOf(pi.wants)).toEqual([["question", "which of the two?"]]);
	});

	// The natural way to write the line where a peer answered: with why.
	it("takes back a question when a later run ends Needs you: nothing and says why", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nNeeds you: which of the two?");
		await pi.runEnds("Read it.\n\nNeeds you: nothing, a peer answered it.");

		expect(saidOf(pi.wants), "taken back, and no new ask said").toEqual([
			["question", "which of the two?"],
			["question", null],
		]);
		expect(pi.entries, "and its log says what went").toContainEqual({
			type: "custom",
			customType: "away-ask-taken-back",
			data: {
				asked: "which of the two?",
				by: "Needs you: nothing, a peer answered it.",
			},
		});
	});

	for (const last of [
		"Needs you: nothing else",
		"Needs you: nothing more.",
		"> Needs you: nothing",
		"Needs you: nothing\nI'll keep watching the build.",
	]) {
		it(`keeps a question through a later run that ends "${last.replace("\n", " / ")}"`, async () => {
			const pi = activate();
			await pi.fire("session_start");

			await pi.runEnds("Two ways on.\n\nNeeds you: which of the two?");
			await pi.runEnds(`A peer's line was read.\n\n${last}`);

			expect(saidOf(pi.wants)).toEqual([["question", "which of the two?"]]);
			expect(
				pi.entries.filter(
					(entry) =>
						(entry as { customType?: string }).customType ===
						"away-ask-taken-back",
				),
				"nothing taken back",
			).toEqual([]);
		});
	}

	it("writes no entry for a Needs you: nothing line with no question standing", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("A peer's line was read.\n\nNeeds you: nothing");

		expect(pi.wants).toEqual([]);
		expect(
			pi.entries.filter(
				(entry) =>
					(entry as { customType?: string }).customType ===
					"away-ask-taken-back",
			),
		).toEqual([]);
	});

	// A block is what costs most to lose, and a reply to a peer's line
	// that closes on the mark by habit is no word that it is over.
	it("keeps a Blocked: through a later run that ends Needs you: nothing", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Blocked: your login to the registry.");
		await pi.runEnds("A peer's line was read.\n\nNeeds you: nothing");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "your login to the registry."],
		]);
	});

	it("takes back a question when a run away ends Needs you: nothing", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Two ways on.\n\nNeeds you: which of the two?");
		await pi.goAway();
		await pi.runEnds("A peer answered it.\n\nNeeds you: nothing");

		expect(saidOf(pi.wants)).toEqual([
			["question", "which of the two?"],
			["question", null],
		]);
	});

	it("keeps a Blocked: said away through a run away that ends Needs you: nothing", async () => {
		const pi = activate();
		pi.wakeable("a Needs You item, registry-login, not yet settled");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: your login to the registry.");
		await pi.runEnds("A peer's line was read.\n\nNeeds you: nothing");

		expect(saidOf(pi.wants)).toEqual([
			["blocked", "your login to the registry."],
		]);
	});

	for (const ending of ["Waiting: #12 merging.", "Done: merged it."]) {
		it(`takes back a question when a run away ends "${ending}"`, async () => {
			const pi = activate();
			await pi.fire("session_start");

			await pi.runEnds("Shall I take the first?");
			await pi.goAway();
			await pi.runEnds(`Asked nobody.\n\n${ending}`);

			expect(saidOf(pi.wants)).toContainEqual(["question", null]);
		});
	}

	it("says nothing from a session nobody is at", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");
		await pi.goAway();

		hold({ guard: "pr", title: "Open PR #1" });
		await pi.runEnds("Blocked: needs you.");

		expect(pi.wants).toEqual([]);
		expect(readKept("live"), "and keeps none of it on disk").toBeUndefined();
	});
});

// On 12 December a session's reply ended `Needs you: nothing` while its
// question stood, and twelve minutes on it asked again in near words:
// the ask reached his launcher as new.
describe("a session that takes its ask back and asks it again", () => {
	const ASKED = "The head is ready.\n\nNeeds you: merge it now, or hold it?";
	const UNSAID = "A peer wrote.\n\nNeeds you: nothing, the peer has it.";
	const AGAIN =
		"Still ready.\n\nNeeds you: merge it now, or hold it for the release?";

	/** The session as it stood at 07:58: its ask of 06:41 taken back. */
	async function askedAndTakenBack() {
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(new Date("2026-12-12T06:41:36.000Z"));
		const pi = activate();
		await pi.fire("session_start");
		await pi.runEnds(ASKED);
		vi.setSystemTime(new Date("2026-12-12T07:58:36.000Z"));
		await pi.runEnds(UNSAID);
		return pi;
	}

	it("raises the one ask from its first start, in the process that wakes it after a park, and says so in its log", async () => {
		await askedAndTakenBack();
		const taken = readKept("live");
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));
		const woken = activate();
		await woken.fire("session_start");

		await woken.runEnds(AGAIN);

		expect(taken, "taken back").toEqual([]);
		expect(readKept("live")).toMatchObject([
			{
				said: "merge it now, or hold it for the release?",
				since: "2026-12-12T06:41:36.000Z",
			},
		]);
		expect(woken.entries).toContainEqual({
			type: "custom",
			customType: "away-ask-asked-again",
			data: {
				asked: "merge it now, or hold it for the release?",
				taken: {
					said: "merge it now, or hold it?",
					since: "2026-12-12T06:41:36.000Z",
					at: "2026-12-12T07:58:36.000Z",
				},
			},
		});
	});

	it("raises it as new once he typed between", async () => {
		const pi = await askedAndTakenBack();
		vi.setSystemTime(new Date("2026-12-12T08:05:00.000Z"));
		await pi.fire("input", { text: "carry on", source: "interactive" });
		vi.setSystemTime(new Date("2026-12-12T08:11:09.000Z"));

		await pi.runEnds(AGAIN);

		expect(readKept("live")).toMatchObject([
			{ since: "2026-12-12T08:11:09.000Z" },
		]);
		expect(
			pi.entries.filter(
				(entry) =>
					(entry as { customType?: string }).customType ===
					"away-ask-asked-again",
			),
		).toEqual([]);
	});
});

describe("coming back", () => {
	it("ends on a message the person submits, and tells the model what was held", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "slack", title: "Send to #team", body: "hi" });

		await pi.fire("input", { text: "morning", source: "interactive" });

		expect(isAway(), "a message the person submits ends away mode").toBe(false);
		const back = pi.said.find((s) => s.customType === "away-return");
		expect(back?.content).toContain("#1 Send to #team");
		expect(back?.options).toEqual({ deliverAs: "nextTurn" });
	});

	it("steers the note into a run already under way, so it is read now", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "slack", title: "Send" });
		pi.session.busy = true;

		await pi.fire("input", { text: "stop that", source: "interactive" });

		const back = pi.said.find((s) => s.customType === "away-return");
		expect(back?.options).toEqual({ deliverAs: "steer" });
	});

	it("takes back a nudge not yet said", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		await pi.runEnds("Summary.");

		await pi.fire("input", { text: "I'm back", source: "interactive" });

		expect(pi.jobs[0]).toMatchObject({ withdrawn: true });
	});

	it("is not triggered by a message an extension sent", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.fire("input", {
			text: "[Automated message]",
			source: "extension",
		});

		expect(isAway(), "a message an extension sent leaves away mode on").toBe(
			true,
		);
	});

	it("ends when the person stops a run with Escape, and does not nudge", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("", 0, "aborted");

		expect(isAway(), "the person's Escape ends away mode").toBe(false);
		expect(pi.jobs).toHaveLength(0);
		expect(
			readMachineWord()?.away,
			"every other session stays away",
		).toBeDefined();
	});

	it("stays away when a steer stopped the run, and lets it rest", async () => {
		// The orchestrator's Stop, from outside the window, aborts the run
		// as Escape does; the person is still asleep.
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		stoppingFromOutside();
		await pi.runEnds("", 0, "aborted");

		expect(isAway(), "a steer's stop leaves away mode on").toBe(true);
		expect(pi.jobs).toHaveLength(0);
		expect(readMachineWord()?.away).toBeDefined();
	});

	it("takes the person's Escape after a steer's stop as theirs", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		stoppingFromOutside();
		await pi.runEnds("", 0, "aborted");

		await pi.runEnds("", 0, "aborted");

		expect(isAway(), "an Escape after a steer's stop ends away mode").toBe(
			false,
		);
	});

	it("ends on pi's own aborted flag too", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		await pi.fire("agent_end", { messages: [] });

		await pi.fire("agent_settled", { aborted: true });

		expect(isAway(), "pi's aborted flag ends away mode").toBe(false);
	});
});

describe("a message that reads like leaving", () => {
	it("adds a hint for the model rather than switching away mode on", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.fire("input", {
			text: "I'm going to bed, keep working on the plan",
			source: "interactive",
		});

		expect(isAway(), "words that read as a departure leave away mode off").toBe(
			false,
		);
		expect(pi.said.map((s) => s.customType)).toEqual(["away-hint"]);
	});
});

describe("across a restart", () => {
	it("comes back away, with what was held", async () => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway("overnight work");
		hold({ guard: "slack", title: "Send" });
		const saved = [...first.entries];
		resetAway();

		const second = activate();
		second.entries.push(...saved);
		await second.fire("session_start");

		expect(isAway(), "a reloaded session comes back away").toBe(true);
		await second.fire("input", { text: "hi", source: "interactive" });
		expect(
			second.said.find((s) => s.customType === "away-return")?.content,
		).toContain("#1 Send");
	});

	it("starts present in another session when only this one went away", async () => {
		const first = activate({ hasUI: false });
		await first.fire("session_start");
		await first.goAway();

		const other = activate();
		await other.fire("session_start");

		expect(isAway(), "another session starts present").toBe(false);
	});

	it("starts away in another session while the machine is away", async () => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway("overnight work");
		resetAway();

		const other = activate();
		await other.fire("session_start");

		expect(isAway(), "another session starts away with the machine").toBe(true);
	});
});

describe("across the machine", () => {
	it("says the person left, for every session to follow", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.goAway("overnight work");

		expect(readMachineWord()?.away?.goal).toBe("overnight work");
	});

	it("goes away when another window says the person left", async () => {
		const pi = activate();
		await pi.fire("session_start");

		publishMachineWord({ since: new Date().toISOString(), goal: "sleep" });

		await vi.waitFor(() =>
			expect(isAway(), "another window's word sends this one away").toBe(true),
		);
	});

	it("comes back when the person says so in another window", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		hold({ guard: "slack", title: "Send to #team" });

		publishMachineWord(undefined, new Date(Date.now() + 1_000));

		await vi.waitFor(() =>
			expect(
				isAway(),
				"their word in another window brings this one back",
			).toBe(false),
		);
		const back = pi.said.find((s) => s.customType === "away-return");
		expect(back?.content).toContain("said so in another window");
		expect(back?.content).toContain("#1 Send to #team");
	});

	// On 29 November a compaction's stop, taken for Escape, ended every
	// session's absence twice while the person slept; a line typed in one
	// window may be answered from bed too.
	it("comes back in this session alone when the person types here", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		const since = readMachineWord()?.away?.since ?? "";

		await pi.fire("input", { text: "morning", source: "interactive" });

		expect(isAway(), "this session is back").toBe(false);
		expect(readMachineWord()?.away, "every other one stays away").toBeDefined();
		expect(pi.notices.at(-1)).toContain("/away off");

		publishMachineWord({ since }, new Date(Date.now() + 1_000));
		// A reload follows the machine's word as it reads, at once.
		await pi.fire("session_start", { reason: "reload" });
		expect(isAway(), "the same absence's word leaves it back").toBe(false);

		publishMachineWord(
			{ since: new Date(Date.now() + 2_000).toISOString() },
			new Date(Date.now() + 2_000),
		);
		await vi.waitFor(() =>
			expect(isAway(), "a new absence takes it away again").toBe(true),
		);
	});

	// A session still away hears no new leave: a line typed there would
	// have brought it back first. A new start would send every session
	// the person came back to away again with nobody behind it.
	it("keeps the absence's start when a session still away is told to leave again", async () => {
		const old = "2026-01-01T00:00:00.000Z";
		publishMachineWord({ since: old });
		const pi = activate();
		await pi.fire("session_start");
		expect(isAway(), "it follows the old absence").toBe(true);

		await pi.goAway("second night");

		expect(readMachineWord()?.away).toEqual({
			since: old,
			goal: "second night",
		});
	});

	it("says a fresh absence when the person leaves again from a session they came back to", async () => {
		const old = "2026-01-01T00:00:00.000Z";
		publishMachineWord({ since: old });
		const pi = activate();
		await pi.fire("session_start");
		await pi.fire("input", { text: "morning", source: "interactive" });

		await pi.goAway("second night");

		const since = readMachineWord()?.away?.since ?? "";
		expect(since > old, "the next leave is a new absence").toBe(true);
		expect(isAway(), "leaving again sets away").toBe(true);
	});

	it("stays back across a restart that hears the same absence", async () => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway();
		await first.fire("input", { text: "morning", source: "interactive" });
		const saved = [...first.entries];
		resetAway();

		const second = activate();
		second.entries.push(...saved);
		await second.fire("session_start");

		expect(isAway(), "a restart remembers it came back alone").toBe(false);
		expect(readMachineWord()?.away).toBeDefined();
	});

	it("lets the session the person came back to say so across a restart", async () => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway();
		aSecondLater();
		await first.fire("input", { text: "i'm back", source: "interactive" });
		const saved = [...first.entries];
		resetAway();

		const second = activate();
		second.entries.push(...saved);
		await second.fire("session_start");
		const answer = await second.sayBack();

		expect(answer, "the typed line was saved with the return").not.toContain(
			"Away mode stays on",
		);
		expect(readMachineWord()?.away, "ended everywhere").toBeUndefined();
	});

	it("tells the model the others stay away when the person is back here alone", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		await pi.fire("input", { text: "morning", source: "interactive" });

		const back = pi.said.find((s) => s.customType === "away-return");
		expect(back?.content).toContain("Every other session stays away");
	});

	it("stays at hand in the void, which they talk to from bed, and follows no absence", async () => {
		const pi = activate({ cwd: join(homedir(), ".local/state/void") });
		await pi.fire("session_start");

		await pi.goAway("overnight work");

		expect(readMachineWord()?.away?.goal, "the void tells the others").toBe(
			"overnight work",
		);
		expect(isAway(), "the void itself stays at hand").toBe(false);
		publishMachineWord(
			{ since: new Date(Date.now() + 1_000).toISOString() },
			new Date(Date.now() + 1_000),
		);
		await pi.fire("session_start", { reason: "reload" });
		expect(isAway(), "the void follows no machine word").toBe(false);

		await pi.fire("input", { text: "how goes it", source: "interactive" });
		expect(
			readMachineWord()?.away,
			"a line in the void ends nothing",
		).toBeDefined();
	});

	it("ends the absence when /away is run again in the void", async () => {
		const pi = activate({ cwd: join(homedir(), ".local/state/void") });
		await pi.fire("session_start");
		await pi.command("away", "overnight work");
		expect(readMachineWord()?.away, "the others go away").toBeDefined();

		await pi.command("away");

		expect(readMachineWord()?.away, "run again, it ends").toBeUndefined();
	});

	it("changes nothing when a bare /away in the void can't read the machine's word", async () => {
		const pi = activate({ cwd: join(homedir(), ".local/state/void") });
		await pi.fire("session_start");
		writeFileSync(machineAwayPath(), "not a word");

		await pi.command("away");

		expect(readFileSync(machineAwayPath(), "utf8"), "left as it was").toBe(
			"not a word",
		);
		expect(pi.notices.at(-1)).toContain(`word at ${machineAwayPath()}`);
		expect(
			pi.notices.at(-1),
			"and how to end it, /away off again after a removal",
		).toContain(
			"To end the absence, run /away off; if it can't rewrite the word, remove what is at that path and run /away off again.",
		);
		expect(pi.notices.at(-1), "and how to leave after").toContain(
			"To leave instead, do the same, then run /away.",
		);
	});

	it("writes the machine's word afresh when /away off finds it unreadable, in the void or a window", async () => {
		for (const cwd of [join(homedir(), ".local/state/void"), process.cwd()]) {
			const pi = activate({ cwd });
			await pi.fire("session_start");
			writeFileSync(machineAwayPath(), "not a word");

			await pi.command("away", "off");

			const word = readMachineWord();
			expect(word, `rewritten from ${cwd}`).toBeDefined();
			expect(word?.away, "nobody away").toBeUndefined();
		}
	});

	it("says a new goal from the void rather than ending the absence", async () => {
		const pi = activate({ cwd: join(homedir(), ".local/state/void") });
		await pi.fire("session_start");
		await pi.command("away", "overnight work");

		await pi.command("away", "finish the docs");

		expect(readMachineWord()?.away?.goal).toBe("finish the docs");
	});

	it("brings back a void restored as away from before it stopped following", async () => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway("overnight work");
		const saved = [...first.entries];
		resetAway();

		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		theVoid.entries.push(...saved);
		await theVoid.fire("session_start");

		expect(isAway(), "the void is at hand").toBe(false);
		expect(readMachineWord()?.away, "the others stay away").toBeDefined();
	});

	it("stays away when the model says the person is back with no line typed here", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();

		const answer = await pi.sayBack();

		expect(answer).toContain("Away mode stays on");
		expect(isAway(), "text the model read is no one's word").toBe(true);
		expect(readMachineWord()?.away).toBeDefined();
	});

	// On 1 December Joel left and came back through the void, each from
	// the launcher, and only his leaving took.
	it("ends the absence everywhere when the person says from the launcher, in the void, that they are back", async () => {
		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		await theVoid.fire("session_start");
		await theVoid.goAway("going to sleep for the night");
		expect(readMachineWord()?.away, "the others go away").toBeDefined();
		aSecondLater();

		theVoid.events.emit(PERSON_TALKED, { at: new Date().toISOString() });
		const answer = await theVoid.sayBack();

		expect(answer).not.toContain("Away mode stays on");
		expect(readMachineWord()?.away, "ended everywhere").toBeUndefined();
	});

	// A session parked or restarting takes its inbox late, so words from
	// the launcher can be taken after the leaving they came before.
	it("stays away for the person's launcher words written before they left, though taken after", async () => {
		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		await theVoid.fire("session_start");
		const written = new Date().toISOString();
		aSecondLater();
		await theVoid.goAway("going to sleep for the night");
		aSecondLater();

		theVoid.events.emit(PERSON_TALKED, { at: written });
		const answer = await theVoid.sayBack();

		expect(answer).toContain("Away mode stays on");
		expect(readMachineWord()?.away, "the others stay away").toBeDefined();
	});

	// A name or another machine's clock can run ahead of this one.
	it("stays away for the person's launcher words that say a time to come, given before they left", async () => {
		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		await theVoid.fire("session_start");
		theVoid.events.emit(PERSON_TALKED, { at: "2099-01-01T00:00:00.000Z" });
		aSecondLater();
		await theVoid.goAway("going to sleep for the night");
		aSecondLater();

		const answer = await theVoid.sayBack();

		expect(answer).toContain("Away mode stays on");
	});

	// A session parked or restarting takes old words late.
	it("ends the absence on a line typed since leaving, though older launcher words are taken after it", async () => {
		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		await theVoid.fire("session_start");
		const written = new Date().toISOString();
		aSecondLater();
		await theVoid.goAway("going to sleep for the night");
		aSecondLater();
		await theVoid.fire("input", { text: "i'm back", source: "interactive" });

		theVoid.events.emit(PERSON_TALKED, { at: written });
		const answer = await theVoid.sayBack();

		expect(answer).not.toContain("Away mode stays on");
	});

	it("stays away for the person's launcher words that say no time", async () => {
		const theVoid = activate({ cwd: join(homedir(), ".local/state/void") });
		await theVoid.fire("session_start");
		await theVoid.goAway("going to sleep for the night");
		aSecondLater();

		theVoid.events.emit(PERSON_TALKED, {});
		const answer = await theVoid.sayBack();

		expect(answer).toContain("Away mode stays on");
	});

	it("ends nothing by the person's words from the launcher alone", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		aSecondLater();

		pi.events.emit(PERSON_TALKED, {
			intoRun: true,
			at: new Date().toISOString(),
		});

		expect(isAway(), "until the model passes on a return").toBe(true);
		expect(readMachineWord()?.away).toBeDefined();
	});

	it("stays away when the only line typed here came before the person left", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.fire("input", { text: "going to bed", source: "interactive" });
		aSecondLater();
		await pi.goAway();

		const answer = await pi.sayBack();

		expect(answer).toContain("Away mode stays on");
		expect(readMachineWord()?.away).toBeDefined();
	});

	// An unreadable word may hide an absence begun after any line typed
	// here, the leaving one included, which saying so would write over.
	it("says nothing for the person when the machine's word can't be read, whatever was typed here", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.fire("input", { text: "night", source: "interactive" });
		writeFileSync(machineAwayPath(), "not a word");

		const answer = await pi.sayBack();

		expect(answer).toContain(`word at ${machineAwayPath()} can't be read`);
		expect(answer, "nor said to stay on, away or not").not.toContain(
			"stays on",
		);
		expect(readFileSync(machineAwayPath(), "utf8"), "left as it was").toBe(
			"not a word",
		);
	});

	it("says nothing for the person from a return older than an unreadable word", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		aSecondLater();
		await pi.fire("input", { text: "morning", source: "interactive" });
		writeFileSync(machineAwayPath(), "not a word");

		const answer = await pi.sayBack();

		expect(answer).toContain("none was told the user is back");
		expect(readFileSync(machineAwayPath(), "utf8"), "left as it was").toBe(
			"not a word",
		);
	});

	it("says the person is back when nobody is away, as it always has", async () => {
		publishMachineWord(undefined);
		const pi = activate();
		await pi.fire("session_start");

		const answer = await pi.sayBack();

		expect(answer).toContain("Away mode has ended on every session");
	});

	it("says the person is back when no word was ever written", async () => {
		rmSync(machineAwayPath(), { force: true });
		const pi = activate();
		await pi.fire("session_start");

		const answer = await pi.sayBack();

		expect(answer).toContain("Away mode has ended on every session");
	});

	it("finds the void under the state folder the session was started with", async () => {
		const state = process.env.XDG_STATE_HOME;
		if (!state) throw new Error("the test sandbox sets XDG_STATE_HOME");
		const pi = activate({ cwd: join(state, "void") });
		await pi.fire("session_start");

		await pi.command("away", "overnight work");

		expect(readMachineWord()?.away, "the machine goes").toBeDefined();
		expect(isAway(), "the void stays at hand").toBe(false);
	});

	it("says the others couldn't be told from a session with no window", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");
		await pi.goAway();
		aSecondLater();
		await pi.fire("input", { text: "i'm back", source: "interactive" });

		const answer = await pi.sayBack();

		expect(answer).toContain("couldn't be told");
		expect(isAway(), "coming back ends away here").toBe(false);
	});

	it("tells every window when the person runs /away off, even when no session has said anything yet", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");
		await pi.goAway();
		const here = activate();
		await here.fire("session_start");

		await here.command("away", "off");

		expect(isAway(), "/away off ends away").toBe(false);
		expect(readMachineWord()).toEqual({
			at: expect.any(String),
			by: expect.stringMatching(/^ran \/away off in session live at /),
		});
	});

	it("says the others weren't told when the machine's word can't be written", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		rmSync(machineAwayPath(), { force: true });
		mkdirSync(machineAwayPath(), { recursive: true });

		const answer = await pi.sayBack();
		await pi.command("away", "off");

		expect(answer, "a folder can't be rewritten").toContain(
			"what is at that path has to be removed",
		);
		expect(isAway(), "/away off ends away here").toBe(false);
		expect(pi.notices.at(-1)).toContain("couldn't be told");
		rmSync(machineAwayPath(), { recursive: true, force: true });
	});

	it("tells every window when the model passes on that the person is back", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		aSecondLater();
		await pi.fire("input", { text: "i'm back", source: "interactive" });

		await pi.sayBack();

		expect(readMachineWord()).toEqual({
			at: expect.any(String),
			by: expect.stringMatching(/^said they are back in session live at /),
		});
	});

	it("leaves the machine alone in a session nobody is at", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");

		await pi.goAway();

		expect(readMachineWord()).toBeUndefined();
	});
});

describe("carrying on when nobody answers", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		setProgressSource(() => ({
			document: "PLAN-9",
			done: 1,
			total: 4,
			next: "Docs",
		}));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("takes the plan's next item once a quiet stretch passes", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		vi.advanceTimersByTime(QUIET_MS - 1);
		expect(pi.jobs).toHaveLength(0);
		vi.advanceTimersByTime(1);

		expect(pi.jobs).toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain("Next: Docs");
		expect(desktop).toEqual([]);
	});

	it("waits again for as long as the person stays quiet", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("First piece.");
		vi.advanceTimersByTime(QUIET_MS);
		await pi.fire("agent_start");
		await pi.runEnds("Second piece.");
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs).toHaveLength(2);
	});

	it("carries on nothing once the person answers", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		await pi.fire("input", { text: "hold on", source: "interactive" });
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs).toHaveLength(0);
	});

	it("withdraws a carry-on not yet said when the person types", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		vi.advanceTimersByTime(QUIET_MS);
		await pi.fire("input", { text: "wait", source: "interactive" });

		expect(pi.jobs[0]).toMatchObject({ withdrawn: true });
	});

	it("reaches the person once with a question it asked, and carries on", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Built it.\n\nShall I merge it?");
		vi.advanceTimersByTime(QUIET_MS);

		expect(desktop.map((n) => n.title)).toEqual(["PLAN-9 asked you something"]);
		expect(pi.jobs[0]?.summary).toContain("Your question stands");
	});

	it("tells each carry-on the question stands, not only the first", async () => {
		// Round 000007, A: a later carry-on ending Waiting: took back a
		// question still open, never told how to keep it.
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Built it.\n\nShall I merge it?");
		vi.advanceTimersByTime(QUIET_MS);
		await pi.runEnds("Took the next item.");
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs[1]?.summary).toContain("Your question stands");
	});

	it("does not carry on while a run is under way", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		pi.session.busy = true;
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs).toHaveLength(0);
	});

	it("leaves a session nobody is at alone", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs).toHaveLength(0);
	});

	it("hands over to keep-going once the person says they are away", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Merged the first piece.");
		await pi.goAway();
		vi.advanceTimersByTime(QUIET_MS);

		expect(pi.jobs).toHaveLength(0);
	});
});

// On 18 and 19 November a session ended turns with "Waiting on the eval
// tests (j27)." while j27 ran on for an hour, telling the person nothing.
describe("a run that ends only naming a job that runs", () => {
	const evalTests = { id: "j27", kind: "shell", label: "the eval tests" };

	it("is sent back once to say where things stand", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");

		await pi.runEnds("Waiting on the eval tests (j27).");
		expect(pi.jobs).toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain("Running now: j27 (the eval tests)");

		await pi.runEnds("Still waiting on j27.", 0);
		expect(pi.jobs, "the answer is never sent back").toHaveLength(1);
	});

	it("is left alone with no job running", async () => {
		const pi = activate();
		await pi.fire("session_start");

		await pi.runEnds("Waiting on the eval tests (j27).");

		expect(pi.jobs).toHaveLength(0);
	});

	it("is left alone in a session nobody is at", async () => {
		const pi = activate({ hasUI: false });
		pi.running.push(evalTests);
		await pi.fire("session_start");

		await pi.runEnds("Waiting on j27.");

		expect(pi.jobs).toHaveLength(0);
	});

	it("speaks for the run while away, and keep-going judges the answer", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");
		await pi.goAway("finish the subquests");

		await pi.runEnds("Waiting on j27.");
		expect(pi.jobs, "one send-back, not two").toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain("Running now: j27");
		expect(pi.jobs[0]?.summary).not.toContain("finish the subquests");

		await pi.runEnds("j27 runs the eval tests; then I push.", 0);
		expect(pi.jobs).toHaveLength(2);
		expect(pi.jobs[1]?.summary).toContain("finish the subquests");
	});

	it("starts no quiet wait for the bare run, only for its answer", async () => {
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			setProgressSource(() => ({ document: "PLAN-9", done: 1, total: 4 }));
			const pi = activate();
			pi.running.push(evalTests);
			await pi.fire("session_start");

			await pi.runEnds("Waiting on j27.", 3);
			vi.advanceTimersByTime(QUIET_MS);
			expect(pi.jobs, "only the send-back").toHaveLength(1);

			// The answer made no calls of its own; the bare run's count for it.
			await pi.runEnds("j27 runs the eval tests, about five minutes more.", 0);
			vi.advanceTimersByTime(QUIET_MS);
			expect(pi.jobs).toHaveLength(2);
			expect(pi.jobs[1]?.summary).toContain("PLAN-9 has 3 open items");
		} finally {
			setProgressSource(undefined);
			vi.useRealTimers();
		}
	});

	it("lets a Blocked: ending while away rest on the job that wakes it", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		pi.wakeable("1 background job");
		await pi.fire("session_start");
		await pi.goAway();

		await pi.runEnds("Blocked: waiting on j27.");

		expect(pi.jobs).toHaveLength(0);
	});

	it("sends nothing back while a move waits, and the next run starts afresh", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");
		await pi.runEnds("Waiting on j27.");

		move.waits = true;
		await pi.runEnds("Waiting on j27.");
		expect(pi.jobs, "none while the move waits").toHaveLength(1);

		move.waits = false;
		await pi.runEnds("Waiting on j27.");
		expect(pi.jobs, "the skipped run answered the send-back").toHaveLength(2);
	});

	it("is off with PI_JOB_WAIT=off", async () => {
		vi.stubEnv("PI_JOB_WAIT", "off");
		try {
			const pi = activate();
			pi.running.push(evalTests);
			await pi.fire("session_start");

			await pi.runEnds("Waiting on j27.");

			expect(pi.jobs).toHaveLength(0);
		} finally {
			vi.unstubAllEnvs();
		}
	});

	it("still answers a send-back already said when the person types into its answer", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");
		await pi.runEnds("Waiting on j27.");
		const sent = pi.jobs[0];
		if (sent) sent.said = true;

		await pi.fire("input", { text: "and j31?", source: "interactive" });
		await pi.runEnds("Waiting on j27.");

		expect(pi.jobs, "the answer is not sent back").toHaveLength(1);
	});

	it("starts afresh once the person stops the run answering a send-back", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");
		await pi.runEnds("Waiting on j27.");

		// pi from 1.1 says so on the settled event itself.
		await pi.fire("agent_end", { messages: [] });
		await pi.fire("agent_settled", { aborted: true });
		await pi.runEnds("Waiting on j27.");

		expect(pi.jobs, "a stopped run answers nothing").toHaveLength(2);
	});

	it("takes back a send-back not yet said when the person types, and starts afresh", async () => {
		const pi = activate();
		pi.running.push(evalTests);
		await pi.fire("session_start");
		await pi.runEnds("Waiting on j27.");

		await pi.fire("input", { text: "what's j27?", source: "interactive" });
		expect(pi.jobs[0]).toMatchObject({ withdrawn: true });

		await pi.runEnds("Waiting on j27.");
		expect(
			pi.jobs,
			"the person's run is no answer to a send-back",
		).toHaveLength(2);
	});
});

/** The send-backs a session's log holds back for a move. */
function heldBack(entries: readonly unknown[]): unknown[] {
	return entries.filter(
		(entry) => isRecord(entry) && entry.customType === HELD_BACK_ENTRY,
	);
}

// On 15 November a release waited out its whole deadline on a hosted
// conversation away mode kept sending back: each send-back started the
// next run as the last settled, and a move looks only between runs.
describe("while a move waits for the session", () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("writes the send-back into the log rather than start a run", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway("finish the subquests");
		move.waits = true;

		await pi.runEnds("Here's where things stand.");

		expect(pi.jobs, "no run is started").toHaveLength(0);
		expect(heldBack(pi.entries)).toEqual([
			{
				type: "custom",
				customType: HELD_BACK_ENTRY,
				data: { text: expect.stringContaining("finish the subquests") },
			},
		]);
	});

	it("sends it back itself once the move is called off", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway("finish the subquests");
		move.waits = true;
		await pi.runEnds("Here's where things stand.");

		vi.advanceTimersByTime(HELD_LOOK_MS);
		expect(pi.jobs, "not while the move waits").toHaveLength(0);
		move.waits = false;
		vi.advanceTimersByTime(HELD_LOOK_MS);

		expect(pi.jobs).toHaveLength(1);
		expect(pi.jobs[0]?.summary).toContain("finish the subquests");
	});

	it("leaves it to the next pi once the session has moved on", async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway("finish the subquests");
		move.waits = true;
		await pi.runEnds("Here's where things stand.");

		move.movedOn = true;
		vi.advanceTimersByTime(HELD_LOOK_MS * 2);

		expect(pi.jobs).toHaveLength(0);
	});
});

describe("a session opened on a log that held a send-back back", () => {
	/** A log that went away and held a send-back back as it moved. */
	const movedLog = async (): Promise<unknown[]> => {
		const first = activate();
		await first.fire("session_start");
		await first.goAway("finish the subquests");
		move.waits = true;
		await first.runEnds("Here's where things stand.");
		move.waits = false;
		move.movedOn = true;
		const log = [...first.entries];
		await first.fire("session_shutdown");
		resetAway();
		return log;
	};

	it("sends it on as it opens, the person still away", async () => {
		const log = await movedLog();
		const next = activate();
		next.entries.push(...log);

		await next.fire("session_start", { reason: "resume" });

		const sent = next.said.filter((s) => s.customType === "away-sent-on");
		expect(sent).toEqual([
			{
				customType: "away-sent-on",
				content: expect.stringContaining("finish the subquests"),
				display: true,
				options: { triggerTurn: true },
			},
		]);
	});

	it("leaves it on a reload, which keeps the session's own look", async () => {
		const log = await movedLog();
		const next = activate();
		next.entries.push(...log);

		await next.fire("session_start", { reason: "reload" });

		expect(next.said.filter((s) => s.customType === "away-sent-on")).toEqual(
			[],
		);
	});

	it("leaves it once the person is back", async () => {
		const log = await movedLog();
		publishMachineWord(undefined, new Date(Date.now() + 1_000));
		const next = activate();
		next.entries.push(...log);

		await next.fire("session_start", { reason: "resume" });

		expect(next.said.filter((s) => s.customType === "away-sent-on")).toEqual(
			[],
		);
	});
});

// The desktop touches a mark as a key or touch comes and removes it two
// minutes after the last (core.nix's swayidle-away), so a line typed at
// the desk finds it fresh and one typed over ssh from bed doesn't.
describe("lines typed at the desk while the machine says away", () => {
	/** Mark someone at the desk, as the desktop did `ago` before now. */
	const atTheDesk = (ago = 0) => {
		const mark = deskMark() ?? "";
		mkdirSync(join(mark, ".."), { recursive: true });
		writeFileSync(mark, "");
		const touched = (Date.now() - ago) / 1000;
		utimesSync(mark, touched, touched);
	};
	/** Move the clock on from now; it stands still between moves. */
	const later = (ms: number) => {
		const now = Date.now();
		vi.useFakeTimers({ toFake: ["Date"] });
		vi.setSystemTime(now + ms);
	};
	const type = (pi: ReturnType<typeof activate>, text: string) =>
		pi.fire("input", { text, source: "interactive" });
	/** A session whose person left long enough ago to have gone. */
	const left = async () => {
		const pi = activate();
		await pi.fire("session_start");
		await pi.goAway();
		later(PARTING_MS);
		return pi;
	};

	// A prompt given on pi's command line, and a sprout's or a spawn's
	// brief, come as typed input too, and nobody at the machine typed them.
	it("takes no line pi was handed as it started, nor an automated one, as typed", async () => {
		const pi = await left();
		atTheDesk();
		const argv = process.argv;
		process.argv = [argv[0] ?? "node", "pi", "--", "Carry on"];
		const uptime = vi.spyOn(process, "uptime").mockReturnValue(5);
		delete (globalThis as Record<symbol, unknown>)[
			Symbol.for("agentic-harness.pi/first-prompt")
		];
		try {
			await type(pi, "Carry on");
		} finally {
			process.argv = argv;
			uptime.mockRestore();
		}
		await type(pi, automatedText("a peer's brief", "do the thing"));

		later(AT_DESK_FOR_MS + 1_000);
		atTheDesk();
		await type(pi, "morning");

		expect(
			readMachineWord()?.away,
			"the first line anyone typed, so one line and no proof",
		).toBeDefined();
		expect(pi.notices.at(-1), "a line that lacked nothing says no more").toBe(
			"Away mode ended in this session: you typed here. The others stay away until /away off.",
		);
	});

	it("takes no line typed into a session with no window as typed", async () => {
		const pi = activate({ hasUI: false });
		await pi.fire("session_start");
		publishMachineWord({ since: new Date().toISOString() });
		later(PARTING_MS);
		atTheDesk();
		await type(pi, "a subagent's task");

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "and its next");

		expect(readMachineWord()?.away, "nobody sat at it").toBeDefined();
		expect(existsSync(typedDir()), "and nothing was written down").toBe(false);
	});

	it("end the absence on every session once they span ten minutes", async () => {
		const pi = await left();
		atTheDesk();
		await type(pi, "one answer in the night");
		expect(
			readMachineWord()?.away,
			"one line ends it here alone",
		).toBeDefined();

		later(AT_DESK_FOR_MS - 1_000);
		atTheDesk();
		await type(pi, "and one more");
		expect(readMachineWord()?.away, "not yet ten minutes").toBeDefined();

		later(1_000);
		atTheDesk();
		await type(pi, "morning");

		expect(readMachineWord()?.away, "the machine's word").toBeUndefined();
		expect(readMachineWord()?.by).toContain(
			"typed at the desk over ten minutes",
		);
		expect(pi.notices.at(-1)).toContain("ended on every session");
	});

	it("take a word typed within ten minutes of leaving as a parting one", async () => {
		const pi = activate();
		await pi.fire("session_start");
		// The clock stands still from before the leave, so the margin below
		// is the whole of what passes.
		later(0);
		await pi.goAway();
		atTheDesk();
		later(PARTING_MS - 1);
		atTheDesk();
		await type(pi, "one more thing before I go");
		expect(isAway(), "which still ends it here").toBe(false);

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "an answer in the night");
		expect(
			readMachineWord()?.away,
			"ten minutes after a parting word is one answer",
		).toBeDefined();

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "morning");
		expect(readMachineWord()?.away, "ten minutes of sitting").toBeUndefined();
	});

	it("take two answers over an hour apart as two sittings", async () => {
		const pi = await left();
		atTheDesk();
		await type(pi, "an answer at one");

		later(ONE_SITTING_MS + 1_000);
		atTheDesk();
		await type(pi, "an answer at three");
		expect(readMachineWord()?.away, "each was one answer").toBeDefined();

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "morning");
		expect(
			readMachineWord()?.away,
			"the second sitting reached ten minutes",
		).toBeUndefined();
	});

	it("take a mark the desktop last touched over ten minutes ago as nobody there", async () => {
		const pi = await left();
		atTheDesk();
		await type(pi, "one answer");

		later(AT_DESK_FOR_MS);
		atTheDesk(MARK_FRESH_MS + 1_000);
		await type(pi, "typed from elsewhere, the mark's keeper gone");
		expect(readMachineWord()?.away, "a mark left standing").toBeDefined();

		atTheDesk(MARK_FRESH_MS - 1_000);
		await type(pi, "morning");
		expect(readMachineWord()?.away, "a mark still kept").toBeUndefined();
	});

	it("end it here alone with nobody at the desk, however long the sitting", async () => {
		const pi = await left();
		await type(pi, "an answer from bed");

		later(AT_DESK_FOR_MS);
		await type(pi, "and another");

		expect(readMachineWord()?.away, "every other one stays away").toBeDefined();
		expect(isAway(), "this one is back").toBe(false);
		// A desktop whose mark nothing keeps would otherwise leave him
		// typing all day with no word of why the absence stands.
		expect(pi.notices.at(-1)).toBe(
			"Away mode ended in this session: you typed here, and nothing marks you at the desk. The others stay away until /away off.",
		);
	});

	// Someone who answered from bed, got up for one answer and went back
	// has typed one line at the desk, whatever the first line's age.
	it("count no line typed with nobody at the desk towards a sitting", async () => {
		const pi = await left();
		await type(pi, "an answer from bed");

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "one answer at the desk");
		expect(
			readMachineWord()?.away,
			"one line at the desk is one answer",
		).toBeDefined();

		later(AT_DESK_FOR_MS - 1);
		atTheDesk();
		await type(pi, "and one more");
		expect(readMachineWord()?.away, "not yet ten minutes").toBeDefined();

		later(1);
		atTheDesk();
		await type(pi, "morning");
		expect(readMachineWord()?.away, "ten minutes at the desk").toBeUndefined();
	});

	// A full disk, or a state folder nothing can write to: the line still
	// ends the absence where it was typed, and says why no further.
	it("end it here alone where the line can't be written down", async () => {
		const pi = await left();
		atTheDesk();
		writeFileSync(typedDir(), "a file where the folder would be");

		await type(pi, "one answer");

		expect(isAway(), "this one is back").toBe(false);
		expect(readMachineWord()?.away, "every other one stays away").toBeDefined();
		expect(pi.notices.at(-1)).toBe(
			"Away mode ended in this session: you typed here, which couldn't be written down. The others stay away until /away off.",
		);
	});

	it("ask a machine with no place for a mark for lines in two sessions", async () => {
		const pi = await left();
		const other = activate({ sessionId: "other" });
		await other.fire("session_start");
		vi.stubEnv("XDG_RUNTIME_DIR", "");
		const getuid = process.getuid;
		Reflect.deleteProperty(process, "getuid");
		try {
			await type(pi, "one answer");
			later(AT_DESK_FOR_MS);
			await type(pi, "and another");
			expect(
				readMachineWord()?.away,
				"one session's lines may be a relay's",
			).toBeDefined();

			await type(other, "morning");
			expect(readMachineWord()?.by).toContain(
				"typed in two sessions over ten minutes",
			);
		} finally {
			if (getuid) process.getuid = getuid;
		}
	});

	// A pi started over ssh or from cron is told of no runtime folder,
	// and the login's own is one its commands may write: a mark there,
	// fresh as a command's touch leaves it, is not read, and such a pi
	// isn't taken for a machine that keeps none.
	it("take a pi told of no runtime folder as one that can read no mark", async () => {
		const pi = await left();
		const folder = join(deskMark() ?? "", "..", "the-logins-own");
		const forge = () => {
			const mark = join(folder, "someone-at-the-machine");
			mkdirSync(folder, { recursive: true });
			writeFileSync(mark, "");
			utimesSync(mark, Date.now() / 1000, Date.now() / 1000);
		};
		login.folder = folder;
		vi.stubEnv("XDG_RUNTIME_DIR", "");
		try {
			forge();
			await type(pi, "one answer");
			later(AT_DESK_FOR_MS);
			forge();
			await type(pi, "and another");

			expect(
				readMachineWord()?.away,
				"a mark it can't trust makes no sitting",
			).toBeDefined();
			expect(pi.notices.at(-1)).toBe(
				"Away mode ended in this session: you typed here, and this pi was told of no runtime folder to read the desk's mark in. The others stay away until /away off.",
			);
		} finally {
			login.folder = undefined;
			rmSync(folder, { recursive: true, force: true });
		}
	});

	// A leave said through a session still away keeps the start it holds
	// (machine-word.ts), so the start alone can't date the lines.
	it("count from when the leave was last said, whatever start it names", async () => {
		const pi = await left();
		atTheDesk();
		await type(pi, "one answer");
		const since = readMachineWord()?.away?.since ?? "";

		later(60_000);
		publishMachineWord({ since });
		later(PARTING_MS);
		atTheDesk();
		await type(pi, "an answer in the night");
		expect(
			readMachineWord()?.away,
			"the line from before the leave was said again counts for nothing",
		).toBeDefined();

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "morning");
		expect(readMachineWord()?.away, "ten minutes since").toBeUndefined();
	});

	it("write nothing down once the person is back", async () => {
		const pi = await left();
		await pi.command("away", "off");
		later(PARTING_MS);
		atTheDesk();
		await type(pi, "back at it");

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(pi, "and on");

		expect(existsSync(typedDir()), "no absence to end").toBe(false);
		expect(pi.notices.join("\n")).not.toContain("ended on every session");
	});

	it("take no line in the void as one, at the desk or not", async () => {
		const theVoid = activate({
			sessionId: "void",
			cwd: join(homedir(), ".local/state/void"),
		});
		await theVoid.fire("session_start");
		await theVoid.goAway("overnight work");
		later(PARTING_MS);
		atTheDesk();
		await type(theVoid, "how goes it");
		const pi = activate();
		await pi.fire("session_start");

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(theVoid, "and now");
		expect(readMachineWord()?.away, "the void ends nothing").toBeDefined();

		await type(pi, "one answer");
		expect(
			readMachineWord()?.away,
			"nor starts a sitting another session's line ends",
		).toBeDefined();
	});

	it("end no absence past the seat they are typed in on a room, which has no desk", async () => {
		publishMachineWord({ since: new Date().toISOString() });
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", NO_NODE);
		const room = activate();
		await room.fire("session_start");
		await room.goAway();
		later(PARTING_MS);
		atTheDesk();
		await type(room, "take up the work");

		later(AT_DESK_FOR_MS);
		atTheDesk();
		await type(room, "and this");

		expect(isAway(), "the seat they typed in is back").toBe(false);
		expect(
			readMachineWord()?.away,
			"a word kept on the room is none of the seat's to write",
		).toBeDefined();
	});
});
