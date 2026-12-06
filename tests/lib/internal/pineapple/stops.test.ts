import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
	guardedFolders,
	reachOf,
	readAgainWords,
	recordsFolder,
	STOPS_FOLDER_VARIABLE,
	type Standing,
	standingStops,
	stopOf,
	stopsPlace,
	stopsReader,
	unreadSaid,
	unreadWords,
} from "../../../../lib/internal/pineapple/stops.ts";

describe("reachOf", () => {
	it("reads each reach the reader writes", () => {
		expect(reachOf("everything")).toEqual({ kind: "everything" });
		expect(reachOf("realm:work")).toEqual({ kind: "realm", name: "work" });
		expect(reachOf("pr:Example/Shop#12")).toEqual({
			kind: "pr",
			repo: "example/shop",
			number: 12,
		});
		expect(reachOf("pr:#12")).toEqual({ kind: "pr", number: 12 });
		expect(reachOf("branch:example/shop@fix-it")).toEqual({
			kind: "branch",
			repo: "example/shop",
			name: "fix-it",
		});
		expect(reachOf("branch:@fix-it")).toEqual({
			kind: "branch",
			name: "fix-it",
		});
		expect(reachOf("repo:example/shop")).toEqual({
			kind: "repo",
			repo: "example/shop",
		});
		expect(reachOf("quest:qest-1")).toEqual({ kind: "quest", id: "QEST-1" });
		expect(reachOf("named:Aquifer")).toEqual({
			kind: "named",
			name: "aquifer",
		});
	});

	it("reads a reach it doesn't know as everything, leaning toward stopping", () => {
		expect(reachOf("this-pr")).toEqual({ kind: "everything" });
		expect(reachOf("pr:example/shop#x")).toEqual({ kind: "everything" });
		expect(reachOf("lane:infra")).toEqual({ kind: "everything" });
	});
});

describe("stopOf", () => {
	it("is nothing once Joel has resumed it", () => {
		expect(
			stopOf({ reaches: ["everything"], resumed: { at: 1 } }, "a"),
		).toBeUndefined();
	});

	it("is shadow unless its record says plainly it is live", () => {
		expect(stopOf({ reaches: ["everything"] }, "a")).toMatchObject({
			shadow: true,
		});
		expect(
			stopOf({ reaches: ["everything"], shadow: false }, "a"),
		).toMatchObject({ shadow: false });
	});

	it("reaches everything when its record names no reach", () => {
		expect(stopOf({ shadow: false }, "a")?.reaches).toEqual([
			{ kind: "everything" },
		]);
	});
});

describe("standingStops", () => {
	it("is none where the reader has never written", () => {
		expect(standingStops(join(tmpdir(), "no-such-pineapple-folder"))).toEqual({
			stops: [],
			unreadable: [],
		});
	});

	it("reads standing stops, skips resumed and half-written ones, names unreadable ones", () => {
		const folder = mkdtempSync(join(tmpdir(), "pineapple-stops-"));
		const record = (name: string, body: unknown) =>
			writeFileSync(join(folder, name), JSON.stringify(body));
		record("one.json", {
			id: "slack:C1:1.2",
			shadow: false,
			said_by: "U0OTHER001",
			words: "pineapple override",
			reaches: ["pr:example/shop#12"],
			resumed: null,
		});
		record("two.json", {
			id: "two",
			reaches: ["everything"],
			resumed: { by: "joel" },
		});
		record("three.new", { id: "three", reaches: ["everything"] });
		writeFileSync(join(folder, "four.json"), "{torn");
		const { stops, unreadable } = standingStops(folder);
		expect(stops.map((stop) => stop.id)).toEqual(["slack:C1:1.2"]);
		expect(stops[0]?.saidBy).toBe("U0OTHER001");
		expect(unreadable).toEqual(["four.json"]);
	});

	// A room's launcher names a folder that is there from the room's
	// start: one that can't be listed is no sign that nothing was stopped.
	it("says a folder named to pi is unread where it can't be listed, never that it holds none", () => {
		const gone = join(tmpdir(), "no-such-pineapple-folder");

		expect(standingStops(gone, true)).toEqual({
			stops: [],
			unreadable: [],
			unread: gone,
		});
	});

	it("says nothing is unread of a named folder it lists", () => {
		const folder = mkdtempSync(join(tmpdir(), "pineapple-stops-"));

		expect(standingStops(folder, true)).toEqual({ stops: [], unreadable: [] });
	});
});

describe("recordsFolder", () => {
	it("is under the XDG state folder, or ~/.local/state without one", () => {
		expect(recordsFolder({ XDG_STATE_HOME: "/s" }, "/h")).toBe("/s/pineapple");
		expect(recordsFolder({}, "/h")).toBe("/h/.local/state/pineapple");
	});
});

describe("stopsPlace", () => {
	it("is among the records under the state folder where pi is told no folder", () => {
		expect(stopsPlace({ XDG_STATE_HOME: "/s" }, "/h")).toEqual({
			folder: "/s/pineapple/stops",
			named: false,
		});
		expect(stopsPlace({}, "/h")).toEqual({
			folder: "/h/.local/state/pineapple/stops",
			named: false,
		});
	});

	it("is the folder pi's own environment names, over the one under the state folder", () => {
		expect(
			stopsPlace(
				{
					[STOPS_FOLDER_VARIABLE]: "/var/lib/pineapple/stops",
					XDG_STATE_HOME: "/s",
				},
				"/h",
			),
		).toEqual({ folder: "/var/lib/pineapple/stops", named: true });
	});

	it("takes a name of nothing but spaces as no name", () => {
		expect(stopsPlace({ [STOPS_FOLDER_VARIABLE]: "  " }, "/h")).toEqual({
			folder: "/h/.local/state/pineapple/stops",
			named: false,
		});
	});

	// Where pi runs is a tree its seat writes.
	it("takes a name that isn't whole from the root, never from where pi runs", () => {
		expect(stopsPlace({ [STOPS_FOLDER_VARIABLE]: "told" }, "/h")).toEqual({
			folder: "/told",
			named: true,
		});
	});

	it("reads the variable by the name a launcher sets", () => {
		expect(STOPS_FOLDER_VARIABLE).toBe("PINEAPPLE_STOPS_DIR");
	});
});

describe("guardedFolders", () => {
	it("are the records alone where the stops are among them", () => {
		expect(
			guardedFolders(
				{ folder: "/s/pineapple/stops", named: false },
				"/s/pineapple",
			),
		).toEqual(["/s/pineapple"]);
	});

	it("are the records and the folder pi was told", () => {
		expect(
			guardedFolders({ folder: "/told", named: true }, "/s/pineapple"),
		).toEqual(["/s/pineapple", "/told"]);
	});
});

describe("stopsReader", () => {
	const live = { id: "one", shadow: false, reaches: ["everything"] };

	function named() {
		const folder = mkdtempSync(join(tmpdir(), "pineapple-named-"));
		return { folder, read: stopsReader({ folder, named: true }) };
	}

	it("keeps the stops it last read while a named folder can't be read", () => {
		const { folder, read } = named();
		writeFileSync(join(folder, "one.json"), JSON.stringify(live));
		expect(read().stops.map((stop) => stop.id)).toEqual(["one"]);

		rmSync(folder, { recursive: true });

		const standing = read();
		expect(standing.stops.map((stop) => stop.id)).toEqual(["one"]);
		expect(standing.unread).toBe(folder);
	});

	it("has none to keep where it never read the folder, and says it is unread", () => {
		const { folder, read } = named();
		rmSync(folder, { recursive: true });

		expect(read()).toEqual({ stops: [], unreadable: [], unread: folder });
	});

	it("goes by the folder again once it reads, a stop resumed meanwhile gone", () => {
		const standings: Standing[] = [
			{ stops: [{ id: "one", shadow: false, reaches: [] }], unreadable: [] },
			{ stops: [], unreadable: [], unread: "/named" },
			{ stops: [], unreadable: [] },
		];
		const read = stopsReader({ folder: "/named", named: true }, () => {
			const next = standings.shift();
			if (next === undefined) throw new Error("read more often than staged");
			return next;
		});

		expect(read().stops).toHaveLength(1);
		expect(read().stops).toHaveLength(1);
		expect(read()).toEqual({ stops: [], unreadable: [] });
	});

	describe("where a named folder lists and a record in it can't be read", () => {
		const one = { id: "one", shadow: false, reaches: [] };
		const two = { id: "two", shadow: false, reaches: [] };

		function staged(named: boolean, standings: Standing[]) {
			return stopsReader({ folder: "/named", named }, () => {
				const next = standings.shift();
				if (next === undefined) throw new Error("read more often than staged");
				return next;
			});
		}

		// HBZALA's run (177687d1): a stop Joel resumed stayed held for as
		// long as any one record couldn't be read.
		it("lets go a stop resumed while another record can't be read", () => {
			const read = staged(true, [
				{ stops: [one, two], unreadable: [] },
				{ stops: [two], unreadable: ["junk.json"] },
				{ stops: [two], unreadable: ["junk.json"] },
			]);
			read();
			read();

			expect(read()).toEqual({
				stops: [two],
				unreadable: ["junk.json"],
				unread: "/named",
			});
		});

		it("holds a stop once where one record gives it and its namesake can't be read", () => {
			const read = staged(true, [
				{ stops: [one], unreadable: [] },
				{ stops: [one], unreadable: ["one.json"] },
			]);
			read();

			expect(read().stops).toEqual([one]);
		});

		it("keeps the stops last read beside those it reads, and says the folder is unread", () => {
			const read = staged(true, [
				{ stops: [one, two], unreadable: [] },
				{ stops: [two], unreadable: ["one.json"] },
			]);
			read();

			expect(read()).toEqual({
				stops: [two, one],
				unreadable: ["one.json"],
				unread: "/named",
			});
		});

		it("goes on keeping them through a folder that can't be listed, until it reads whole", () => {
			const read = staged(true, [
				{ stops: [one], unreadable: [] },
				{ stops: [], unreadable: ["one.json"] },
				{ stops: [], unreadable: [], unread: "/named" },
				{ stops: [], unreadable: [] },
			]);
			read();
			read();

			expect(read().stops, "while it can't be listed").toEqual([one]);
			expect(read(), "once it reads whole").toEqual({
				stops: [],
				unreadable: [],
			});
		});

		it("reads a folder under the state folder as it always did", () => {
			const read = staged(false, [
				{ stops: [one, two], unreadable: [] },
				{ stops: [two], unreadable: ["one.json"] },
			]);
			read();

			expect(read()).toEqual({ stops: [two], unreadable: ["one.json"] });
		});
	});

	it("reads a folder under the state folder as it always did, none where there is none", () => {
		const folder = join(tmpdir(), "no-such-pineapple-folder");
		const read = stopsReader({ folder, named: false });

		expect(read()).toEqual({ stops: [], unreadable: [] });
	});

	it("asks for the place's folder, saying whether pi was told it", () => {
		const asked: unknown[] = [];
		const read = stopsReader({ folder: "/named", named: true }, (...how) => {
			asked.push(how);
			return { stops: [], unreadable: [] };
		});

		read();

		expect(asked).toEqual([["/named", true]]);
	});
});

describe("unreadSaid", () => {
	it("says a folder once each time it stops being readable, and once each time it reads again", () => {
		const said: string[] = [];
		const heard = unreadSaid({
			unread: (folder) => said.push(`unread ${folder}`),
			readAgain: (folder) => said.push(`read again ${folder}`),
		});
		const reads: Standing = { stops: [], unreadable: [] };
		const unread: Standing = { ...reads, unread: "/named" };

		heard(reads);
		heard(reads);
		expect(said, "nothing of a folder that always read").toEqual([]);
		heard(unread);
		heard(unread);
		expect(said).toEqual(["unread /named"]);
		heard(reads);
		heard(reads);
		expect(said).toEqual(["unread /named", "read again /named"]);
		heard(unread);
		expect(said).toEqual([
			"unread /named",
			"read again /named",
			"unread /named",
		]);
	});

	it("names the folder in what a session is told once it reads again", () => {
		expect(readAgainWords("/var/lib/pineapple/stops")).toContain(
			"from /var/lib/pineapple/stops:",
		);
	});

	it("names the folder in what a session is told", () => {
		expect(unreadWords("/var/lib/pineapple/stops")).toContain(
			"from /var/lib/pineapple/stops,",
		);
	});
});
