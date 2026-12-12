/**
 * The looks a rollover's handing on left behind, tried again by the
 * looks clock: at each tick while any is left and no try is out, the
 * session told what became its own, and of a handing on that failed
 * whole, once.
 */

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOOKS_CHECK_MS } from "../../../extensions/mesh-workflow/peer/looks.ts";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { keepLooksClock } from "../../../extensions/mesh-workflow/peer/start-looks.ts";
import type { HandedOn } from "../../../lib/mesh/looks/handed-on.ts";
import type { Peer } from "../../../lib/mesh/peer.ts";

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "looks-tried-again-"));
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	rmSync(dir, { recursive: true, force: true });
});

/** What a session was told of looks that stayed as it started. */
const STAYED = "mesh-looks-not-handed-on";

/** What a session was told of looks that became its own later. */
const LATE = "mesh-looks-handed-on-late";

/** What opens every word of the looks from before a rollover. */
const THE_LOOKS =
	"the looks this session pointed at before its log rolled over";

/** When what stayed is tried again, as the session is told at its start. */
const TRIED_AGAIN =
	"They are tried again each minute while this session runs, and no more once its log rolls over again.";

/** A mesh as far as the clock reads it, and what its session was told. */
function mesh() {
	const sent: { type: unknown; said: unknown; options: unknown }[] = [];
	const peer = {
		session: "S1",
		signature: "SSS111",
		landings: [],
		keepsHome: false,
		setLooks: () => undefined,
	} as unknown as Peer;
	const m = {
		pi: {
			events: createEventBus(),
			on: () => undefined,
			sendMessage: (
				message: { customType?: unknown; content?: unknown },
				options: unknown,
			) => {
				sent.push({
					type: message.customType,
					said: message.content,
					options,
				});
			},
			exec: async () => ({ code: 0, stdout: "", stderr: "", killed: false }),
		},
		paths: {
			looks: dir,
			sessions: join(dir, "sessions"),
			quests: join(dir, "quests"),
		},
		peer,
		transport: { send: () => undefined },
		seen: new Set<string>(),
		presences: { listed: () => [] },
	} as unknown as MeshState;
	/** What it was told with `type`, in the order it was. */
	const told = (type: string) =>
		sent.filter((one) => one.type === type).map((one) => one.said);
	return { m, peer, sent, told };
}

/** What a handing on answers: its counts, or nothing where it failed whole. */
type Answer = HandedOn | undefined;

/**
 * A start's handing on that answered `first`, whose later tries answer
 * `later` in turn, the last of them from then on; `tries` counts them.
 */
function handing(first: Answer, later: readonly (Answer | Promise<Answer>)[]) {
	let tries = 0;
	return {
		tries: () => tries,
		handing: {
			first: Promise.resolve(first),
			again: () => {
				const answer = later[Math.min(tries, later.length - 1)];
				tries += 1;
				return Promise.resolve(answer);
			},
		},
	};
}

/** The start's own handing on has answered, and no tick has come. */
const started = () => vi.advanceTimersByTimeAsync(1);

/** One tick of the looks clock, and what it began has ended. */
const aTick = () => vi.advanceTimersByTimeAsync(LOOKS_CHECK_MS);

describe("the looks a rollover's handing on left behind", () => {
	it("are tried again at the next tick, the session told what became its own", async () => {
		const { m, peer, sent, told } = mesh();
		const left = handing({ handed: 1, stayed: 2 }, [{ handed: 2, stayed: 0 }]);

		keepLooksClock(m, peer, left.handing);
		await started();
		expect(left.tries(), "none is tried before a tick").toBe(0);
		await aTick();

		expect(left.tries()).toBe(1);
		expect(told(LATE)).toEqual([
			`2 of ${THE_LOOKS} could now be made its own. None stays behind.`,
		]);
		expect(
			sent.map((one) => one.options),
			"no word of them begins a turn",
		).toEqual([{ triggerTurn: false }, { triggerTurn: false }]);
		clearInterval(m.looksClock);
	});

	it("are told at the start with when they are tried again", async () => {
		const { m, peer, told } = mesh();
		const left = handing({ handed: 0, stayed: 1 }, [{ handed: 0, stayed: 1 }]);

		keepLooksClock(m, peer, left.handing);
		await started();

		expect(told(STAYED)).toEqual([
			`1 of ${THE_LOOKS} could not be made its own, so it can't take them back, replace them or bring them along when it is carried. ${TRIED_AGAIN}`,
		]);
		clearInterval(m.looksClock);
	});

	it("are tried no more once none stays", async () => {
		const { m, peer } = mesh();
		const left = handing({ handed: 0, stayed: 2 }, [{ handed: 2, stayed: 0 }]);

		keepLooksClock(m, peer, left.handing);
		await started();
		await aTick();
		await aTick();
		await aTick();

		expect(left.tries()).toBe(1);
		clearInterval(m.looksClock);
	});

	// What the retry costs is a listing a minute, and only while any is
	// left: a start that handed every look on lists the folder for none.
	it("are not tried where none stayed", async () => {
		const { m, peer, sent } = mesh();
		const left = handing({ handed: 3, stayed: 0 }, [{ handed: 0, stayed: 0 }]);

		keepLooksClock(m, peer, left.handing);
		await started();
		await aTick();
		await aTick();

		expect(left.tries()).toBe(0);
		expect(sent, "and the session is told nothing").toEqual([]);
		clearInterval(m.looksClock);
	});

	it("are tried at each tick while any stays, the session told only of a try that handed one on", async () => {
		const { m, peer, told } = mesh();
		const left = handing({ handed: 0, stayed: 2 }, [
			{ handed: 0, stayed: 2 },
			{ handed: 1, stayed: 1 },
			{ handed: 0, stayed: 1 },
			{ handed: 1, stayed: 0 },
		]);

		keepLooksClock(m, peer, left.handing);
		await started();
		await aTick();
		await aTick();
		await aTick();
		await aTick();
		await aTick();

		expect(left.tries(), "four tries, and none once none stays").toBe(4);
		expect(told(LATE)).toEqual([
			`1 of ${THE_LOOKS} could now be made its own. 1 still can't be, and are tried again each minute.`,
			`1 of ${THE_LOOKS} could now be made its own. None stays behind.`,
		]);
		expect(told(STAYED).length, "what stayed is said once").toBe(1);
		clearInterval(m.looksClock);
	});

	// A folder slow to list is asked once: a second try beside the
	// first would hand the same looks on twice over.
	it("are not tried a second time while a try is out", async () => {
		const { m, peer } = mesh();
		const left = handing({ handed: 0, stayed: 1 }, [
			new Promise<Answer>(() => undefined),
		]);

		keepLooksClock(m, peer, left.handing);
		await started();
		await aTick();
		await aTick();
		await aTick();

		expect(left.tries()).toBe(1);
		clearInterval(m.looksClock);
	});

	// A start's handing on that hasn't answered is out on the folder: a
	// try beside it would wait on the same one.
	it("are not tried before the start's own handing on answers", async () => {
		const { m, peer } = mesh();
		let answers = (_answer: Answer): void => undefined;
		const first = new Promise<Answer>((resolve) => {
			answers = resolve;
		});
		let tries = 0;
		const again = (): Promise<Answer> => {
			tries += 1;
			return Promise.resolve({ handed: 0, stayed: 1 });
		};

		keepLooksClock(m, peer, { first, again });
		await aTick();
		await aTick();
		expect(tries, "none while the start's own is out").toBe(0);
		answers({ handed: 0, stayed: 1 });
		await aTick();

		expect(tries, "and one at the tick after it answers").toBe(1);
		clearInterval(m.looksClock);
	});

	// A try that fails is over: it holds no later tick back.
	it("are tried again at the next tick after a try that fails", async () => {
		const { m, peer, told } = mesh();
		let tries = 0;
		const again = (): Promise<Answer> => {
			tries += 1;
			return tries === 1
				? Promise.reject(new Error("the folder gave way"))
				: Promise.resolve({ handed: 1, stayed: 0 });
		};
		const first = Promise.resolve<Answer>({ handed: 0, stayed: 1 });

		keepLooksClock(m, peer, { first, again });
		await started();
		await aTick();
		expect(tries, "the try that fails").toBe(1);
		expect(told(LATE), "which says nothing").toEqual([]);
		await aTick();

		expect(tries).toBe(2);
		expect(told(LATE)).toEqual([
			`1 of ${THE_LOOKS} could now be made its own. None stays behind.`,
		]);
		clearInterval(m.looksClock);
	});

	it("are tried again where the handing on failed whole, the session told of that once", async () => {
		const { m, peer, told } = mesh();
		const left = handing(undefined, [undefined, { handed: 2, stayed: 0 }]);

		keepLooksClock(m, peer, left.handing);
		await started();
		expect(told(STAYED)).toEqual([
			`The looks this session pointed at before its log rolled over could not be read to be made its own, so until they are it can't take them back, replace them or bring them along when it is carried. ${TRIED_AGAIN}`,
		]);
		await aTick();
		expect(left.tries(), "tried at the first tick").toBe(1);
		expect(told(LATE), "a try that fails whole says nothing").toEqual([]);
		await aTick();
		await aTick();

		expect(left.tries(), "and no more once it was handed on").toBe(2);
		expect(told(STAYED).length, "the failure is said once").toBe(1);
		expect(told(LATE)).toEqual([
			`2 of ${THE_LOOKS} could now be made its own. None stays behind.`,
		]);
		clearInterval(m.looksClock);
	});

	// A reload or another rollover sets a clock of its own, which tries
	// its own handing on: the earlier one's try says nothing by then.
	it("are said by no try that ends once another clock stands", async () => {
		const { m, peer, told } = mesh();
		let ends = (_answer: Answer): void => undefined;
		const out = new Promise<Answer>((resolve) => {
			ends = resolve;
		});
		const left = handing({ handed: 0, stayed: 1 }, [out]);

		keepLooksClock(m, peer, left.handing);
		await started();
		await aTick();
		expect(left.tries(), "the try is out").toBe(1);
		keepLooksClock(m, peer);
		ends({ handed: 1, stayed: 0 });
		await started();

		expect(told(LATE)).toEqual([]);
		clearInterval(m.looksClock);
	});
});
