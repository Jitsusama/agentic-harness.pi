import { describe, expect, it } from "vitest";
import {
	CELL_USAGE,
	type CellDeps,
	cellCommand,
	holderOf,
	liveCellDeps,
	NO_CELL_SAID,
	typedCell,
} from "../../../extensions/mesh-workflow/cell-command.ts";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import type { CellAct, Signer } from "../../../lib/mesh/cell-steer.ts";
import type { Presence } from "../../../lib/mesh/presence.ts";

/** Who the session steering signs as, and goes by. */
const SIGNER: Signer = { from: "85PKB2", own: ["85PKB2"] };

/** What a run of /cell did: what it ran, steered and told him. */
interface Ran {
	readonly ran: string[][];
	readonly steered: [string, CellAct, Signer][];
	readonly told: string[];
}

/** /cell run against fakes, he picking `pick` when asked. */
async function run(
	args: string,
	options: {
		pick?: string;
		from?: string | undefined;
		refused?: string;
		code?: number;
		killed?: boolean;
		unheard?: boolean;
		/** Who holds each cell paused, by its address. */
		holds?: Record<string, string>;
	} = {},
): Promise<Ran> {
	const ran: string[][] = [];
	const steered: [string, CellAct, Signer][] = [];
	const told: string[] = [];
	const deps: CellDeps = {
		exec: async (command, rest) => {
			ran.push([command, ...rest]);
			return {
				stdout: "",
				stderr: "",
				code: options.code ?? 0,
				killed: options.killed ?? false,
			};
		},
		ui: {
			select: async (_title: string, choices: string[]) =>
				choices.find(
					(choice) => options.pick && choice.startsWith(options.pick),
				),
			notify: (message: string) => {
				told.push(message);
			},
		},
		from: "from" in options ? options.from : "85PKB2",
		own: ["85PKB2"],
		sessions: async () =>
			options.unheard
				? undefined
				: [
						{ id: "s1", address: "A1B2C3", machine: "tern", state: "idle" },
						{
							id: "01a1-session-0000-77d3c0de",
							address: "QPLM42",
							machine: "heron",
							state: "idle",
						},
					],
		steer: async (address, act, signer) => {
			steered.push([address, act, signer]);
			return options.refused
				? { ok: false, reason: options.refused }
				: { ok: true, machine: "tern" };
		},
		machine: "optimus",
		heldBy: (address) => options.holds?.[address.toUpperCase()],
	};
	await cellCommand(args, deps);
	return { ran, steered, told };
}

// Joel, 24 November: "any interface i'm in should be directly engagable
// to a meaningful level".
describe("/cell", () => {
	it("reads the cell and the act typed, and refuses what it can't read", () => {
		expect(typedCell("A1B2C3 hold")).toEqual({
			address: "A1B2C3",
			act: "hold",
		});
		expect(typedCell(" A1B2C3 ")).toEqual({ address: "A1B2C3" });
		expect(typedCell("")).toEqual({ usage: CELL_USAGE });
		expect(typedCell("A1B2C3 stop")).toEqual({ usage: CELL_USAGE });
		expect(typedCell("A1B2C3 go now")).toEqual({ usage: CELL_USAGE });
	});

	it("goes to the cell on the machine the node says runs it", async () => {
		const { ran } = await run("a1b2c3 go");

		expect(ran).toEqual([["xdg-open", "mycelium:cell/A1B2C3@tern/go"]]);
	});

	it("finds a cell by the address its id gives as well as the one it signs", async () => {
		const { ran } = await run(
			`${sessionAddress("01a1-session-0000-77d3c0de").toLowerCase()} go`,
		);

		expect(ran).toEqual([
			[
				"xdg-open",
				`mycelium:cell/${sessionAddress("01a1-session-0000-77d3c0de")}@heron/go`,
			],
		]);
	});

	it("says it guesses this machine when the node didn't answer", async () => {
		const { ran, told } = await run("A1B2C3 go", { unheard: true });

		expect(ran).toEqual([["xdg-open", "mycelium:cell/A1B2C3@optimus/go"]]);
		expect(told.join("\n")).toContain("didn't say where A1B2C3 runs");
	});

	it("opens nothing for a name the map can't go to", async () => {
		const { ran, told } = await run("../x go");

		expect(ran).toEqual([]);
		expect(told.join("\n")).toContain("isn't a cell the map can go to");
	});

	it("says a link whose opener was stopped didn't open", async () => {
		const { told } = await run("A1B2C3 go", { killed: true });

		expect(told.join("\n")).toContain("didn't open within");
	});

	it("goes to a cell the node doesn't name on this machine", async () => {
		const { ran } = await run("Z9Y8X7 go");

		expect(ran).toEqual([["xdg-open", "mycelium:cell/Z9Y8X7@optimus/go"]]);
	});

	it("holds and wakes a cell signed by this session, and says so", async () => {
		const held = await run("A1B2C3 hold");
		const woken = await run("A1B2C3 wake");

		expect([...held.steered, ...woken.steered]).toEqual([
			["A1B2C3", "hold", SIGNER],
			["A1B2C3", "wake", SIGNER],
		]);
		expect(held.told[0]).toContain("A1B2C3 on tern was told to hold");
		expect(woken.told[0]).toContain("wake and carry on");
	});

	// A presence a node passed on names no holder either, so the wake
	// always goes: the cell it reaches knows who holds it (#2902's round).
	it("wakes a cell whose presence names no holder, saying it is left if he paused it", async () => {
		const { steered, told } = await run("a1b2c3 wake", {
			holds: { A1B2C3: NO_CELL_SAID },
		});

		expect(steered).toEqual([["a1b2c3", "wake", SIGNER]]);
		expect(told).toEqual([
			"a1b2c3 on tern was told to wake and carry on, as 85PKB2 asked. Its presence names no session as holding it: if you paused it yourself it leaves this wake, since nothing sent from a session proves you typed it, so wake it from the launcher or talk to it.",
		]);
	});

	it("says nothing of a wake being left for a cell a cell holds, a hold, or a wake the node refused", async () => {
		const woken = await run("A1B2C3 wake", { holds: { A1B2C3: "WCJQSG" } });
		const held = await run("A1B2C3 hold", {
			holds: { A1B2C3: NO_CELL_SAID },
		});
		const refused = await run("A1B2C3 wake", {
			holds: { A1B2C3: NO_CELL_SAID },
			refused: "no node answers",
		});

		expect(
			[...woken.told, ...held.told, ...refused.told].join("\n"),
		).not.toContain("paused it yourself");
	});

	it("asks the presences it is given who holds a cell", () => {
		const deps = liveCellDeps(
			{
				exec: async () => ({ stdout: "", stderr: "", code: 0, killed: false }),
			},
			{ select: async () => undefined, notify: () => undefined },
			undefined,
			"85PKB2",
			["85PKB2"],
			"optimus",
			() => [
				{
					session: "s-1",
					addresses: ["A1B2C3"],
					groups: [],
					worksOn: "",
					owns: [],
					busy: false,
					at: "2026-12-06T07:00:00.000Z",
					state: "paused",
					pausedBy: "WCJQSG",
				},
			],
		);

		expect(deps.heldBy("a1b2c3")).toBe("WCJQSG");
	});

	it("reads who holds a cell from the live presence that goes by its address", () => {
		const one = (over: Partial<Presence>): Presence => ({
			session: "s-1",
			addresses: ["A1B2C3", "77D3C0DE"],
			groups: [],
			worksOn: "",
			owns: [],
			busy: false,
			at: "2026-12-06T07:00:00.000Z",
			...over,
		});

		expect(holderOf([one({ state: "paused" })], "a1b2c3")).toBe(NO_CELL_SAID);
		expect(
			holderOf(
				[one({ state: "paused", machine: "tern", relayedFrom: "heron" })],
				"a1b2c3",
			),
			"a stub a node passed on",
		).toBe(NO_CELL_SAID);
		expect(
			holderOf(
				[
					one({ state: "paused", pausedBy: "WCJQSG" }),
					one({
						session: "s-2",
						state: "busy",
						at: "2026-12-06T07:05:00.000Z",
					}),
				],
				"A1B2C3",
			),
			"the newest presence going by it",
		).toBeUndefined();
		expect(
			holderOf([one({ state: "paused", pausedBy: "WCJQSG" })], "77d3c0de"),
		).toBe("WCJQSG");
		expect(holderOf([one({ state: "busy" })], "A1B2C3")).toBeUndefined();
		expect(
			holderOf(
				[one({ state: "parked", paused: true, pausedBy: "WCJQSG" })],
				"A1B2C3",
			),
			"held, then parked",
		).toBe("WCJQSG");
		expect(holderOf([one({ state: "parked", paused: true })], "A1B2C3")).toBe(
			NO_CELL_SAID,
		);
		expect(holderOf([one({ state: "parked" })], "A1B2C3")).toBeUndefined();
		expect(
			holderOf(
				[one({ state: "paused", ended: "2026-12-06T06:00:00.000Z" })],
				"A1B2C3",
			),
			"an ended session's last word",
		).toBeUndefined();
		expect(holderOf([one({ state: "paused" })], "QPLM42")).toBeUndefined();
	});

	it("offers the acts when none is typed, and takes the one picked", async () => {
		const { steered } = await run("A1B2C3", { pick: "Hold" });
		const none = await run("A1B2C3");

		expect(steered).toEqual([["A1B2C3", "hold", SIGNER]]);
		expect([...none.steered, ...none.ran]).toEqual([]);
	});

	it("says the node's reason when it isn't told", async () => {
		const { told } = await run("A1B2C3 hold", {
			refused: "no session goes by A1B2C3 now",
		});

		expect(told).toEqual(["A1B2C3 wasn't told: no session goes by A1B2C3 now"]);
	});

	it("steers nothing from a session off the mesh", async () => {
		const { steered, told } = await run("A1B2C3 wake", { from: undefined });

		expect(steered).toEqual([]);
		expect(told[0]).toContain("isn't on the mesh");
	});
});
