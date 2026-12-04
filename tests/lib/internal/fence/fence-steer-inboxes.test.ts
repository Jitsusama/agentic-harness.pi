/**
 * The steer inboxes a room's node names, kept read-only inside the agent
 * fence: bound so to every fenced command, refused to pi's own file
 * tools, and followed through a link to the folder it leads to.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	fenceArgs,
	fenceRefusesWrite,
} from "../../../../lib/internal/fence/fence.ts";
import type { Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
import { wrapFor } from "../../../../lib/internal/sandbox/sandbox.ts";
import { fileToolRefusal } from "../../../../lib/internal/sandbox/sandbox-files.ts";
import { ROOM_STEER_INBOXES } from "../../../../lib/mesh/worker-socket.ts";

const RUNTIME = "/run/user/1000";

/** A reader granting nothing, so no case reads this machine's grants file. */
const GRANTING_NONE = () => ({ read: [], write: [] });

// Council 000010, A: the steer inboxes a room's node names lie outside
// pi's state folder, so a command that could write them could answer its
// own session's gated call as the person.
describe("the steer inboxes a room's node names", () => {
	let base: string;
	let inboxes: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "si-")));
		mkdirSync(join(base, "home"));
		mkdirSync(join(base, "work"));
		inboxes = join(base, "steer");
		mkdirSync(inboxes);
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	/** The root's arguments bubblewrap reads, from a file or the text. */
	const rootOf = (text: string) => {
		const file = /--args 3 3<'([^']+)'/.exec(text)?.[1];
		return file
			? readFileSync(file, "utf8").split("\0").join(" ")
			: text.replaceAll("'", "");
	};

	it("are bound read-only over themselves where named, and nothing where not", () => {
		const place = { home: "/home/someone", runtimeDir: RUNTIME };
		const disk: Disk = {
			kind: (path) => (path === "/var/lib/steer" ? "folder" : undefined),
			entries: () => [],
		};
		const args = fenceArgs({ ...place, steerInboxes: "/var/lib/steer" }, disk);
		const at = args.indexOf("/var/lib/steer");
		expect(args[at - 1], "the inboxes were bound writable").toBe("--ro-bind");
		expect(args[at + 1]).toBe("/var/lib/steer");
		expect(fenceArgs(place, disk)).not.toContain("/var/lib/steer");
	});

	it("binds a room's own inboxes read-only though this session wasn't told of them", () => {
		const place = { home: "/home/someone", runtimeDir: RUNTIME };
		const room: Disk = {
			kind: (path) => (path === ROOM_STEER_INBOXES ? "folder" : undefined),
			entries: () => [],
		};
		const args = fenceArgs(place, room);
		const at = args.indexOf(ROOM_STEER_INBOXES);
		expect(args[at - 1], "the room's inboxes were left writable").toBe(
			"--ro-bind",
		);
		expect(
			fenceArgs({ ...place, steerInboxes: ROOM_STEER_INBOXES }, room).filter(
				(arg) => arg === ROOM_STEER_INBOXES,
			),
			"the room's inboxes were bound twice",
		).toHaveLength(2);
		const bare: Disk = { kind: () => undefined, entries: () => [] };
		expect(fenceArgs(place, bare)).not.toContain(ROOM_STEER_INBOXES);
	});

	// Council 000026, B: bubblewrap refuses to bind over a link, which
	// would fail every fenced start.
	it("binds where a link among them leads, never the link, and nothing where it leads nowhere", () => {
		const place = { home: "/home/someone", runtimeDir: RUNTIME };
		const linked: Disk = {
			kind: (path) =>
				path === "/srv/steer"
					? "link"
					: path === "/srv/real-steer"
						? "folder"
						: undefined,
			entries: () => [],
			real: (path) => (path === "/srv/steer" ? "/srv/real-steer" : path),
		};
		const args = fenceArgs({ ...place, steerInboxes: "/srv/steer" }, linked);
		expect(args, "the link itself was bound").not.toContain("/srv/steer");
		const at = args.indexOf("/srv/real-steer");
		expect(args[at - 1], "where the link leads was left writable").toBe(
			"--ro-bind",
		);
		expect(
			fenceRefusesWrite(
				"/srv/real-steer/AB12CD/1.json",
				{ ...place, steerInboxes: "/srv/steer" },
				linked,
			),
			"pi's tools could write where the link leads",
		).toBe(true);
		const dangling: Disk = {
			kind: (path) => (path === "/srv/steer" ? "link" : undefined),
			entries: () => [],
			real: () => undefined,
		};
		expect(
			fenceArgs({ ...place, steerInboxes: "/srv/steer" }, dangling),
		).not.toContain("/srv/steer");
	});

	// Council 000035, A: a link above the folder's own name leaves its
	// last name a folder, so only its real path says where it is.
	it("are kept at their real path when a folder above them is a link", () => {
		const place = { home: "/home/someone", runtimeDir: RUNTIME };
		const above: Disk = {
			kind: (path) =>
				path === "/srv/up/steer" || path === "/data/steer"
					? "folder"
					: undefined,
			entries: () => [],
			real: (path) => path.replace(/^\/srv\/up/, "/data"),
		};
		const named = { ...place, steerInboxes: "/srv/up/steer" };
		expect(
			fenceRefusesWrite("/data/steer/AB12CD/1.json", named, above),
			"pi's tools could write the inboxes by their real path",
		).toBe(true);
		const args = fenceArgs(named, above);
		expect(args[args.indexOf("/data/steer") - 1]).toBe("--ro-bind");
	});

	// Council 000024, A: pi's own write and edit tools are judged apart
	// from the commands' binds.
	it("are kept from pi's own file tools, named or the room's", () => {
		const place = { home: join(base, "home"), runtimeDir: RUNTIME };
		const answer = join(inboxes, "AB12CD", "1.json");
		expect(
			fenceRefusesWrite(answer, { ...place, steerInboxes: inboxes }),
			"a named inbox was left writable",
		).toBe(true);
		expect(
			fenceRefusesWrite(answer, place),
			"an inbox not named was refused",
		).toBe(false);
		expect(
			fenceRefusesWrite(join(ROOM_STEER_INBOXES, "AB12CD", "1.json"), place),
			"the room's inboxes were left writable",
		).toBe(true);
		const refusal = fileToolRefusal(
			{ toolName: "write", input: { path: answer } },
			{
				cwd: join(base, "work"),
				env: {
					PI_SANDBOX: "fence",
					XDG_RUNTIME_DIR: RUNTIME,
					MYCELIUM_STEER_INBOXES: inboxes,
				},
				home: join(base, "home"),
				grants: GRANTING_NONE,
			},
		);
		expect(refusal, "pi's write tool reached a named inbox").toContain(
			"didn't run",
		);
	});

	it("are read-only in pi-fence's strict run, from the variable the machine sets", () => {
		const made = fenceRunText(
			{ kind: "strict", folder: join(base, "work"), words: ["true"] },
			{
				env: { PATH: "/bin", MYCELIUM_STEER_INBOXES: inboxes },
				home: join(base, "home"),
				platform: "linux",
				sandbox: {
					kind: "fence",
					bwrap: "/bin/bwrap",
					landrun: "/bin/landrun",
					grants: GRANTING_NONE,
				},
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		expect(rootOf(made.text)).toContain(`--ro-bind ${inboxes} ${inboxes}`);
	});

	it("are read-only in the bubblewrap fence, from the variable the machine sets", () => {
		const wrap = wrapFor(
			{
				kind: "fence",
				bwrap: "/bin/bwrap",
				landrun: "/bin/landrun",
				grants: GRANTING_NONE,
			},
			{
				cwd: join(base, "work"),
				env: { PATH: "/bin", MYCELIUM_STEER_INBOXES: inboxes },
			},
			join(base, "home"),
		);
		const made = wrap ? wrap("true") : "";
		expect(rootOf(made)).toContain(`--ro-bind ${inboxes} ${inboxes}`);
	});
});
