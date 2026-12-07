/**
 * A command handed to the background holds a heavy lease while it runs,
 * so a mycelium node never moves a session out from under it (5HJZ8Z,
 * 16 November), unless it only waits and reads (23 November).
 */
import {
	type AgentToolResult,
	createEventBus,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import {
	createHeavyCalls,
	parkWaitingCalls,
	takeWaitingCalls,
} from "../../../../extensions/mesh-workflow/leases.ts";
import { runOrHandOff as bashHandsOff } from "../../../../extensions/shell-workflow/hand-off.ts";
import { runOrHandOff } from "../../../../lib/jobs/hand-off.ts";
import { announceJobHost } from "../../../../lib/jobs/index.ts";
import { saySteered } from "../../../../lib/jobs/steer.ts";
import { type LeaseEvent, MOST_HOLD_MS } from "../../../../lib/mesh/lease.ts";

const text = (words: string) => [{ type: "text", text: words }];

const tracked = () => {
	const events: LeaseEvent[] = [];
	const waiting = new Map<string, string>();
	const calls = createHeavyCalls(
		(event) => events.push(event),
		(command) => `why: ${command}`,
		[],
		waiting,
	);
	return { events, calls, waiting };
};

const BACKGROUND =
	"Running as background command j7. Its result will arrive as a message of its own when it ends.";

// Our own council: the claim is known by the hand-off's own opening
// words, written in another module, so each opening is said by the
// code that says it and read here.
describe("a hand-off as bash really says it", () => {
	const disposers: (() => void)[] = [];
	afterEach(() => {
		for (const dispose of disposers.splice(0)) dispose();
	});

	/** A bus whose job host takes whatever it is handed as j1. */
	const hosted = () => {
		const bus = createEventBus();
		disposers.push(
			announceJobHost(bus, {
				start: () => ({
					id: "j1",
					signal: new AbortController().signal,
					finish: () => {},
					onDelivered: () => {},
					withdraw: () => false,
				}),
			}),
		);
		return bus;
	};
	/** A call that never ends by itself. */
	const unending = () => new Promise<AgentToolResult<undefined>>(() => {});
	/** What the mesh claims for a bash call answered with `content`. */
	const claimed = (content: readonly unknown[]) => {
		const { events, calls } = tracked();
		calls.called("1", "./watch.sh");
		calls.answered("1", content);
		return events;
	};
	const CLAIM = [{ take: { subject: "background j1: ./watch.sh" } }];

	it.each([
		["asked for", { background: true }],
		["made when its time came", { afterMs: 5 }],
	])("claims heavy work for one %s", async (_how, how) => {
		const result = await bashHandsOff({
			command: "./watch.sh",
			session: "background-leases",
			nested: false,
			signal: undefined,
			onUpdate: undefined,
			bus: hosted(),
			run: unending,
			...how,
		});

		expect(claimed(result.content)).toMatchObject(CLAIM);
	});

	it("claims heavy work for one made so the person's line can be read", async () => {
		const bus = hosted();
		const running = runOrHandOff({
			kind: "shell",
			label: "./watch.sh",
			noun: "background command",
			stopping: (jobId) => `Stop it with ${jobId}.`,
			filePrefix: "pi-test",
			session: "background-leases",
			nested: false,
			signal: undefined,
			onUpdate: undefined,
			bus,
			run: unending,
			afterMs: 60_000,
			steeredMs: 5,
		});
		saySteered(bus);
		const result = await running;

		expect(claimed(result.content)).toMatchObject(CLAIM);
	});
});

describe("a command handed to the background", () => {
	it("claims heavy work named by its job and first words until the job ends", () => {
		const { events, calls } = tracked();
		calls.called("1", "./watch.sh\nsleep 600");
		expect(events, "a plain command claims nothing as it starts").toEqual([]);

		calls.answered("1", text(BACKGROUND));
		expect(events).toEqual([
			{
				take: {
					subject: "background j7: ./watch.sh",
					why: "./watch.sh",
					ms: MOST_HOLD_MS,
					quiet: true,
				},
			},
		]);
		calls.finished("1");

		expect(events.filter((event) => "release" in event)).toEqual([
			{ release: "background j7: ./watch.sh" },
		]);
	});

	// 3 December: every peer's lease board shows a lease's subject and why.
	it("says no credential its command holds, in a claim of either kind", () => {
		const token = `ghp_${"a1B2".repeat(9)}`;
		const { events, calls } = tracked();
		calls.called("1", `./upload.sh ${token}`);
		calls.answered("1", text(BACKGROUND));
		calls.called("2", `pnpm test --reporter=dot ${token}`);

		const said = JSON.stringify(events);
		expect(events.map((event) => "take" in event)).toEqual([true, true]);
		expect(said).not.toContain("a1B2");
		expect(said).toContain("./upload.sh [secret scrubbed");
	});

	it("claims nothing for a loop that only waits and reads, so a carry may stop it", () => {
		const { events, calls } = tracked();
		calls.called(
			"1",
			"while ! grep -q '^rc=' $TMPDIR/test.log; do sleep 10; done; tail -5 $TMPDIR/test.log",
		);

		calls.answered("1", text(BACKGROUND));
		calls.finished("1");

		expect(events).toEqual([]);
	});

	it("keeps a long wait by its job until it ends, so a carry names it though its label is cut", () => {
		const { events, calls, waiting } = tracked();
		calls.called(
			"1",
			"while ! grep -q rc= /tmp/pi-quest-QEST-20261025-85PKB2/ht-2019.log; do sleep 10; done",
		);
		calls.called("2", "until test -f done; do\n  sleep 5\ndone");
		calls.called("3", "./watch.sh");

		calls.answered("1", text(BACKGROUND));
		calls.answered("2", text(BACKGROUND.replace("j7", "j8")));
		calls.answered("3", text(BACKGROUND.replace("j7", "j9")));

		expect([...waiting]).toEqual([
			["1", "j7"],
			["2", "j8"],
		]);
		calls.finished("1");
		expect([...waiting]).toEqual([["2", "j8"]]);
		expect(events, "only the script claims").toHaveLength(1);
	});

	it("keeps the waits through a reload", () => {
		const { calls, waiting } = tracked();
		calls.called("1", "sleep 600");
		calls.answered("1", text(BACKGROUND));

		parkWaitingCalls(waiting);
		calls.clear();

		expect(waiting.size).toBe(0);
		expect(takeWaitingCalls()).toEqual([["1", "j7"]]);
		expect(takeWaitingCalls(), "taken once").toEqual([]);
	});

	it("claims nothing for a wait taken up through a restart", () => {
		const { events, calls } = tracked();

		calls.takenUp("1", "j3", "sleep 300; cat $TMPDIR/out.log");

		expect(events).toEqual([]);
	});

	it("still claims a wait known only by a label cut short, since what was cut can't be read", () => {
		const { events, calls } = tracked();

		calls.takenUp("1", "j3", "sleep 300 ...");

		expect(events).toHaveLength(1);
	});

	it("claims nothing more for heavy work it already holds", () => {
		const { events, calls } = tracked();
		calls.called("1", "nix build .#a");

		calls.answered("1", text(BACKGROUND));

		expect(events).toEqual([
			{ take: { subject: "build", why: "why: nix build .#a" } },
		]);
	});

	it("claims nothing for a plain command that answers in its turn", () => {
		const { events, calls } = tracked();
		calls.called("1", "ls -la");

		calls.answered("1", text("total 0"));
		calls.finished("1");

		expect(events).toEqual([]);
	});

	// 7 December: a seat that read this code's own source held two
	// claims for two hours, one named for a pattern, since a job
	// that never was never ends.
	it.each([
		[
			"the pattern it is known by",
			"41:const HANDED_OFF = /in the background as job (\\S+)|as background command (\\S+)/;",
		],
		["a hand-off quoted further on", `384:\ttext: "${BACKGROUND}"`],
		["a hand-off after its first line", `total 0\n${BACKGROUND}`],
	])(
		"claims nothing for a command that answers in its turn with %s in its output",
		(_what, output) => {
			const { events, calls } = tracked();
			calls.called("1", "./read-the-source.sh");

			calls.answered("1", text(output));
			calls.finished("1");

			expect(events).toEqual([]);
		},
	);

	it.each([
		"Still running after 1 minute, so it now runs as background command j7. Its result will arrive later.",
		"Moved after 12 seconds so the person's new message can be read: it now runs as background command j7.",
		"Still running after 5 minutes, so it now runs in the background as job j7.",
		"Running in the background as job j7.",
	])("claims a command handed over as: %s", (handed) => {
		const { events, calls } = tracked();
		calls.called("1", "./watch.sh");

		calls.answered("1", text(handed));

		expect(events).toMatchObject([
			{ take: { subject: "background j7: ./watch.sh" } },
		]);
	});

	it("cuts long first words, so a subject stays a line", () => {
		const { events, calls } = tracked();
		const long = `./say.sh ${"x".repeat(200)}`;
		calls.called("1", long);

		calls.answered("1", text(BACKGROUND));

		const [taken] = events;
		expect(taken !== undefined && "take" in taken, "a take").toBe(true);
		if (taken === undefined || !("take" in taken)) return;
		expect(taken.take.subject.length).toBeLessThanOrEqual(80);
		expect(taken.take.subject).toMatch(/^background j7: \.\/say\.sh x+\.\.\.$/);
	});

	// A node keeps at most 4096 bytes of one lease, and refuses a whole
	// list that holds a longer one: a command of one long line said whole
	// as the claim's reason left a session's leases unkept.
	it("cuts long first words in the claim's reason too, so the lease is one a node keeps", () => {
		const { events, calls } = tracked();
		calls.called("1", `./say.sh ${"x".repeat(4300)}\nsleep 600`);

		calls.answered("1", text(BACKGROUND));

		const [taken] = events;
		if (taken === undefined || !("take" in taken)) {
			throw new Error("the command claimed nothing");
		}
		expect(taken.take.why).toBe(`./say.sh ${"x".repeat(111)}...`);
	});

	it("cuts a subject between characters, never through one", () => {
		const { events, calls } = tracked();
		calls.called("1", `./say.sh ${"x".repeat(52)}${"😀".repeat(20)}`);

		calls.answered("1", text(BACKGROUND));

		const [taken] = events;
		if (taken === undefined || !("take" in taken)) {
			throw new Error("the command claimed nothing");
		}
		expect(taken.take.subject).toBe(
			`background j7: ./say.sh ${"x".repeat(52)}😀...`,
		);
	});

	it("claims a background command taken up through a restart until it ends", () => {
		const { events, calls } = tracked();

		calls.takenUp("1", "j3", "pnpm -s lint");
		calls.finished("1");

		expect(events).toEqual([
			{
				take: {
					subject: "background j3: pnpm -s lint",
					why: "pnpm -s lint",
					ms: MOST_HOLD_MS,
					quiet: true,
				},
			},
			{ release: "background j3: pnpm -s lint" },
		]);
	});

	it("keeps its claim through a reload, given back when the job ends there", () => {
		const first = tracked();
		first.calls.called("1", "./watch.sh");
		first.calls.answered("1", text(BACKGROUND));

		const events: LeaseEvent[] = [];
		const after = createHeavyCalls(
			(event) => events.push(event),
			undefined,
			first.calls.held(),
		);
		after.finished("1");

		expect(events).toEqual([{ release: "background j7: ./watch.sh" }]);
	});
});
