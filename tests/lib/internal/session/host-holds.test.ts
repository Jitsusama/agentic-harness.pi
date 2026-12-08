/**
 * Which host holds a conversation, open in its list or kept on its
 * roster, so readers judge a hosted conversation by its host rather than
 * by the pid an old record names.
 */
import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HostRegistry } from "../../../../lib/core/session/host.ts";
import type { TickedOwner } from "../../../../lib/internal/process-ticks.ts";
import {
	ATTACH_FAILED_ENV,
	attachWords,
	carriedJoinWords,
	carriedViewingOf,
	conversationsIn,
	heldByHost,
	holdOf,
	hostHold,
	lastingViewWords,
	RELEASED_EXIT,
	rosterHolds,
	rostersRead,
	viewingWords,
	viewWords,
	wakeHeld,
} from "../../../../lib/internal/session/host-holds.ts";
import { writeParked } from "../../../../lib/internal/session/park.ts";

const kept = "01a1be5c-fff0-70a1-9301-f505d5634bf6";
const open = "019e0c11-2b2c-7bd5-9e04-1c3c0a5b7a10";
const loose = "019e0c11-2b2c-7bd5-9e04-1c3c0a5b7a11";
let root: string;
let dir: string;
let rosters: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "host-holds-"));
	dir = join(root, "hosts");
	rosters = join(root, "host-rosters");
	mkdirSync(dir, { recursive: true });
	mkdirSync(rosters, { recursive: true });
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const running = { pid: 4100, startedAt: 1_794_370_632_830, startTicks: 141 };
const standing = async (owner: TickedOwner) =>
	owner.pid === running.pid ? ("running" as const) : ("gone" as const);

/** Write a host's list as session-host.ts does. */
function list(key: string, owner: TickedOwner, sessions: string[]): void {
	const registry: HostRegistry = {
		key,
		owner,
		sessions: sessions.map((id) => ({
			id,
			state: "idle",
			since: "2026-11-11T00:30:00.000Z",
		})),
	};
	writeFileSync(
		join(dir, `${owner.pid}-${owner.startTicks}.json`),
		JSON.stringify(registry),
	);
}

/** Write a host's roster as roster.ts does, each working where `cwdOf` says. */
function roster(
	key: string,
	sessions: string[],
	cwdOf: (sessionId: string) => string = () => "/home/someone/src/core.nix",
): void {
	writeFileSync(
		join(rosters, `${key}.json`),
		JSON.stringify({
			v: 1,
			key,
			sessions: sessions.map((sessionId) => ({
				sessionId,
				file: `/home/someone/.pi/sessions/${sessionId}.jsonl`,
				cwd: cwdOf(sessionId),
				attended: false,
				since: "2026-11-11T00:30:00.000Z",
			})),
		}),
	);
}

/** Write a park marker as the host's rest after a crash does, naming a wake under the case's root. */
function markParked(session: string, parks: string, pid: number): void {
	writeParked(
		{
			session,
			sessionFile: `/home/someone/.pi/sessions/${session}.jsonl`,
			cwd: "/home/someone/src/core.nix",
			addresses: ["1DZYLJ"],
			parkedAt: "2026-11-28T01:56:00.000Z",
			pid,
			wake: join(root, "wake"),
		},
		parks,
	);
}

describe("the conversations a roster keeps working in a folder", () => {
	it("are those whose folder is it or inside it, through links too", () => {
		const scratch = join(root, "QEST-20261111-AAAAAA");
		const clone = join(scratch, "clone");
		const beside = join(root, "QEST-20261111-AAAAAA-old");
		mkdirSync(clone, { recursive: true });
		mkdirSync(beside, { recursive: true });
		const link = join(root, "pi-quest-link");
		symlinkSync(scratch, link);
		const cwds: Record<string, string> = {
			[kept]: clone,
			[open]: join(link, "clone"),
			[loose]: beside,
		};
		roster("work-background", [kept, loose], (id) => cwds[id] ?? "");
		roster("work-attended", [open], (id) => cwds[id] ?? "");

		expect(conversationsIn(scratch, rosters).sort()).toEqual(
			[kept, open].sort(),
		);
		expect(
			conversationsIn(join(root, "elsewhere"), rosters),
			"a folder nobody works in",
		).toEqual([]);
	});

	it("are none where no roster folder is", () => {
		expect(conversationsIn(root, join(root, "missing"))).toEqual([]);
	});
});

describe("the conversations the rosters keep", () => {
	it("maps each to the host keeping it", () => {
		roster("work-background", [kept]);
		roster("work-attended", [open]);

		expect(rosterHolds(rosters)).toEqual(
			new Map([
				[kept, "work-background"],
				[open, "work-attended"],
			]),
		);
	});

	it("keeps nothing from a malformed roster or a missing folder", () => {
		writeFileSync(join(rosters, "work-background.json"), "{not json");

		expect(rosterHolds(rosters).size).toBe(0);
		expect(rosterHolds(join(root, "none")).size).toBe(0);
	});
});

describe("the rosters that are there and can't be read", () => {
	/** Those of them in the folder `dir`. */
	const rostersUnread = (dir: string) => rostersRead(dir).unread;

	// Read apart, a roster replaced between the two readings could keep
	// a conversation to neither.
	it("are told in the one reading that says what the others keep", () => {
		roster("work-background", [kept]);
		writeFileSync(join(rosters, "work-attended.json"), "{not json");

		expect(rostersRead(rosters)).toEqual({
			holds: new Map([[kept, "work-background"]]),
			unread: ["work-attended.json"],
		});
		expect(rostersRead(join(root, "none"))).toEqual({
			holds: new Map(),
			unread: [],
		});
	});

	it("are those that hold no roster of their own key, or can't be opened, by name in order", () => {
		roster("work-background", [kept]);
		writeFileSync(join(rosters, "work-attended.json"), "{not json");
		// One entry out of shape and the whole roster is refused.
		writeFileSync(
			join(rosters, "home-background.json"),
			JSON.stringify({
				v: 1,
				key: "home-background",
				sessions: [{ sessionId: open }],
			}),
		);
		mkdirSync(join(rosters, "home-attended.json"));
		writeFileSync(join(rosters, "notes.txt"), "no roster");

		expect(rostersUnread(rosters)).toEqual([
			"home-attended.json",
			"home-background.json",
			"work-attended.json",
		]);
	});

	it("are none where every roster reads, or no roster folder is", () => {
		roster("work-background", [kept]);

		expect(rostersUnread(rosters)).toEqual([]);
		expect(rostersUnread(join(root, "none"))).toEqual([]);
		expect(
			rostersUnread(join(rosters, "work-background.json")),
			"a file where the folder would be is no folder",
		).toEqual([]);
	});

	// Root lists any folder, whatever its mode.
	it.skipIf(process.getuid?.() === 0)(
		"is the folder itself where it is there and can't be listed",
		() => {
			roster("work-background", [kept]);
			chmodSync(rosters, 0o000);

			try {
				expect(rostersUnread(rosters)).toEqual([rosters]);
			} finally {
				// So the folder can be taken out whatever failed above.
				chmodSync(rosters, 0o700);
			}
		},
	);
});

describe("the host holding a conversation", () => {
	it("is open in a running host whose list names it", async () => {
		list("work-background", running, [open]);

		expect(await hostHold(open, { dir, standing, rosters })).toEqual({
			key: "work-background",
			realm: "work",
			open: true,
		});
	});

	it("is kept by a roster while its host is down", async () => {
		list("work-background", { ...running, pid: 4300 }, [kept]);
		roster("work-background", [kept]);

		expect(await hostHold(kept, { dir, standing, rosters })).toEqual({
			key: "work-background",
			realm: "work",
			open: false,
		});
	});

	it("is parked in a running host whose roster keeps it under a park marker, naming its wake", async () => {
		list("work-background", running, [open]);
		roster("work-background", [open, kept]);
		const parks = join(root, "park-workflow");
		markParked(kept, parks, running.pid);

		expect(
			await hostHold(kept, { dir, standing, rosters, parks }),
			"as a child that crashed leaves it, its marker written by the host",
		).toEqual({
			key: "work-background",
			realm: "work",
			open: false,
			parked: true,
			wake: join(root, "wake"),
		});
	});

	it("is only kept under a park marker while its host is down, which takes it up as it starts", async () => {
		list("work-background", { ...running, pid: 4300 }, [open]);
		roster("work-background", [open, kept]);
		const parks = join(root, "park-workflow");
		markParked(kept, parks, 4300);

		expect(await hostHold(kept, { dir, standing, rosters, parks })).toEqual({
			key: "work-background",
			realm: "work",
			open: false,
		});
	});

	it("is none when no list or roster names it", async () => {
		list("work-background", running, [open]);
		roster("work-background", [kept]);

		expect(await hostHold(loose, { dir, standing, rosters })).toBeUndefined();
	});
});

describe("waking a conversation its host holds parked", () => {
	const parkedHold = {
		...holdOf("work-background", false),
		parked: true,
		wake: "/run/pi-host/kept/wake",
	};

	it("writes its wake file, naming what asked, and answers the hold it is open under", () => {
		const written: string[][] = [];

		const woken = wakeHeld(kept, parkedHold, "quest-spawn", (...asked) =>
			written.push(asked),
		);

		expect(written).toEqual([["/run/pi-host/kept/wake", kept, "quest-spawn"]]);
		expect(woken).toEqual(holdOf("work-background", true));
	});

	it("writes a sender's record whole by default", () => {
		const wake = join(root, "wake");

		wakeHeld(kept, { ...parkedHold, wake }, "quest-reopen");

		expect(JSON.parse(readFileSync(wake, "utf8"))).toMatchObject({
			session: kept,
			messageId: "quest-reopen",
		});
	});

	it("wakes nothing not parked, nor one whose wake can't be written", () => {
		const write = () => {
			throw new Error("EACCES");
		};

		expect(
			wakeHeld(kept, holdOf("work-background", false), "quest-spawn"),
		).toBeUndefined();
		expect(wakeHeld(kept, parkedHold, "quest-spawn", write)).toBeUndefined();
	});
});

describe("reaching a held conversation", () => {
	it("names the realm, host and session to attach to", () => {
		expect(attachWords(holdOf("work-attended", true), open)).toEqual([
			"mycelium",
			"--realm",
			"work",
			"attach",
			"--host",
			"work-attended",
			"--session",
			open,
		]);
	});

	it("says whether the host has it open or takes it up as it starts", () => {
		const said = heldByHost(kept, holdOf("work-background", false));

		expect(said).toContain("kept by the work-background host");
		expect(said).toContain(
			`mycelium --realm work attach --host work-background --session ${kept}`,
		);
		expect(heldByHost(open, holdOf("work-background", true))).toContain(
			"is open in the work-background host",
		);
	});

	it("says a conversation its running host parked wakes through its wake file", () => {
		const said = heldByHost(kept, {
			...holdOf("work-background", false),
			parked: true,
			wake: "/run/pi-host/work-background/wake",
		});

		expect(said).toContain(
			"is parked in the work-background host, and wakes as anything is written to its wake file, /run/pi-host/work-background/wake, as a message to it, a key in its window, or a quest spawn or reopen of it writes",
		);
		expect(said, "no start is waited on").not.toContain("as it starts");
	});

	it("says one its running host keeps but can't run waits on that host's next start", () => {
		const said = heldByHost(kept, {
			...holdOf("work-background", false),
			stranded: true,
		});

		expect(said).toContain(
			"is held but not running in the work-background host, since its last start or park failed",
		);
		expect(said).toContain(
			"systemctl --user restart pi-host-work-background.service starts it now, and restarts every conversation it hosts",
		);
	});
});

describe("the words a window on a hosted conversation runs", () => {
	it("start the join looking once, with plain pi's words to fall back on", () => {
		const words = viewWords("01a1", ["pi", "--session", "/logs/01a1.jsonl"]);

		expect(words[0]).toBe(process.execPath);
		expect(words[1]).toBe("--disable-warning=MODULE_TYPELESS_PACKAGE_JSON");
		expect(words[2]).toMatch(/\/scripts\/host-join\.ts$/);
		expect(words.slice(3)).toEqual([
			"--view",
			"--session",
			"01a1",
			"--",
			"pi",
			"--session",
			"/logs/01a1.jsonl",
		]);
	});

	it("are kept past this process only where the join outlasts its tree", () => {
		const plainPi = ["pi", "--session", "/logs/01a1.jsonl"];

		expect(lastingViewWords("01a1", plainPi, true)).toEqual(
			viewWords("01a1", plainPi),
		);
		expect(
			lastingViewWords("01a1", plainPi, false),
			"none from a tree that may be given back",
		).toBeUndefined();
		expect(
			lastingViewWords("01a1", plainPi),
			"none from this tree, which no install's link names",
		).toBeUndefined();
	});
});

describe("viewing a hosted conversation in a window", () => {
	/**
	 * Run the viewing words with a stand-in mycelium that keeps the words
	 * it was given and leaves as `code` says, and words after it that say
	 * whether the attach failed, and with what.
	 */
	function viewed(
		code: number,
		carried?: string,
	): {
		status: number | null;
		out: string;
		attached: string[];
	} {
		const bin = join(root, "bin");
		const attached = join(root, "attached");
		const note = join(root, "carried.json");
		if (carried !== undefined) writeFileSync(note, carried);
		mkdirSync(bin);
		writeFileSync(
			join(bin, "mycelium"),
			`#!/bin/sh\nprintf '%s\\n' "$@" > '${attached}'\nexit ${code}\n`,
			{ mode: 0o755 },
		);
		const words = viewingWords(
			holdOf("work-attended", true),
			open,
			[
				"sh",
				"-c",
				`echo "carried on after ${"$"}{${ATTACH_FAILED_ENV}:-a release}"`,
			],
			{
				note,
				join: ["sh", "-c", 'echo "joined where it went: $1"', "sh", note],
			},
		);
		// One left set from an earlier failure, which a release must clear.
		const ran = spawnSync(words[0] ?? "", words.slice(1), {
			encoding: "utf8",
			env: {
				PATH: `${bin}:${process.env.PATH ?? ""}`,
				[ATTACH_FAILED_ENV]: "9",
			},
		});
		return {
			status: ran.status,
			out: ran.stdout,
			attached: readFileSync(attached, "utf8").trim().split("\n"),
		};
	}

	it("carries on as what it was released to once the host lets it go", () => {
		const ran = viewed(RELEASED_EXIT);

		expect(ran.attached).toEqual(
			attachWords(holdOf("work-attended", true), open).slice(1),
		);
		expect(ran.out).toBe("carried on after a release\n");
		expect(ran.status).toBe(0);
	});

	it("carries on, saying how attach failed, when attach fails, rather than closing the window", () => {
		expect(viewed(1)).toMatchObject({ out: "carried on after 1\n", status: 0 });
	});

	it("ends as attach did when its person left", () => {
		expect(viewed(0)).toMatchObject({ out: "", status: 0 });
	});

	it("joins the session where it went once its host closed it for a carry", () => {
		expect(viewed(0, '{"to":"kestrel"}')).toMatchObject({
			out: `joined where it went: ${join(root, "carried.json")}\n`,
			status: 0,
		});
	});

	it("takes a carried note only when attach ended as a close does", () => {
		expect(viewed(RELEASED_EXIT, '{"to":"kestrel"}').out).toBe(
			"carried on after a release\n",
		);
	});

	it("joins the carried session by the carried join, through the install's link", () => {
		const { note, join: words } = carriedViewingOf(open);

		expect(note).toMatch(new RegExp(`/pi-carried/${open}\\.json$`));
		expect(words.slice(-4)).toEqual(["--session", open, "--noted", note]);
		expect(words[2]).toMatch(/\/scripts\/carried-join\.ts$/);
	});

	// A window parked on a join that gave up may be woken hours on: by
	// then a join told to read a note finds the note stale and closes,
	// and one named by its own version's folder may find it removed.
	it("names the join a parked window looks again by: through the install's link, by its machine and never by a note", () => {
		const words = carriedJoinWords(open, "kestrel");

		expect(words.slice(0, 2)).toEqual([
			process.execPath,
			"--disable-warning=MODULE_TYPELESS_PACKAGE_JSON",
		]);
		expect(words[2], "the script a note's join names").toBe(
			carriedViewingOf(open).join[2],
		);
		expect(words.slice(3)).toEqual(["--session", open, "--to", "kestrel"]);
	});

	it("keeps the session's id beside --session, as the node finds it", () => {
		const words = viewingWords(holdOf("work-attended", true), open, []);

		expect(words[words.indexOf("--session") + 1]).toBe(open);
	});
});
