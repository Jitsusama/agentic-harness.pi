/**
 * The node's worker socket in the fence: on a machine whose node serves
 * one, a fenced or strict command reaches it and is told where it is,
 * and nothing else of the node's; on S99IA2's VM trial (24 November) a
 * strict start found no node at all.
 */

import { spawnSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
	fenceArgs,
	fenceRefusesWrite,
	fenceRules,
} from "../../../../lib/internal/fence/fence.ts";
import { DISK, type Disk } from "../../../../lib/internal/fence/fence-disk.ts";
import { fenceRunText } from "../../../../lib/internal/fence/fence-run.ts";
import {
	type FolderStat,
	fencedWorkerSocket,
	ownerKeepsFolder,
	SOCKET_DISK,
	type SocketDisk,
	WORKER_SOCKET_FOLDER,
} from "../../../../lib/internal/fence/fence-worker-socket.ts";
import type { GrantPlace } from "../../../../lib/internal/sandbox/machine-grants.ts";
import {
	type Sandbox,
	wrapFor,
} from "../../../../lib/internal/sandbox/sandbox.ts";
import { fileToolRefusal } from "../../../../lib/internal/sandbox/sandbox-files.ts";
import { strictRules } from "../../../../lib/internal/sandbox/strict-rules.ts";
import { ROOM_STEER_INBOXES } from "../../../../lib/mesh/worker-socket.ts";
import { SOCKET_ROOT } from "../../../setup/temp-root.ts";

const RUNTIME = "/run/user/1000";
const WORKER = `${WORKER_SOCKET_FOLDER}/work-worker.sock`;

/** A reader granting nothing, so no case reads this machine's grants file. */
const GRANTING_NONE = () => ({ read: [], write: [] });

/**
 * A disk holding `sockets` and `files` where they are named, with links
 * followed by `links` (a path's real place), and the worker folder kept
 * by its owner unless `open`.
 */
function diskWith({
	sockets = [],
	files = [],
	links = {},
	open = false,
}: {
	sockets?: readonly string[];
	files?: readonly string[];
	links?: Readonly<Record<string, string>>;
	open?: boolean;
}): SocketDisk {
	const held = [...sockets, ...files, WORKER_SOCKET_FOLDER];
	return {
		real: (path) => links[path] ?? (held.includes(path) ? path : undefined),
		present: (path) => held.includes(path) || path in links,
		isSocket: (path) => sockets.includes(path),
		keptByItsOwner: (folder) => folder === WORKER_SOCKET_FOLDER && !open,
	};
}

/** An environment naming `socket` as the worker socket. */
function naming(
	socket: string | undefined,
	runtime: string | undefined = RUNTIME,
): NodeJS.ProcessEnv {
	return {
		...(runtime === undefined ? {} : { XDG_RUNTIME_DIR: runtime }),
		...(socket === undefined ? {} : { MYCELIUM_WORKER_SOCKET: socket }),
	};
}

describe("the worker socket a fenced command may reach", () => {
	it("is the node's worker socket, where the node serves it", () => {
		expect(
			fencedWorkerSocket(naming(WORKER), diskWith({ sockets: [WORKER] })),
			"the node's worker socket wasn't let through",
		).toBe(WORKER);
	});

	it("is the same with no runtime folder named, which it doesn't depend on", () => {
		expect(
			fencedWorkerSocket(
				naming(WORKER, undefined),
				diskWith({ sockets: [WORKER] }),
			),
			"the worker socket wasn't let through without a runtime folder",
		).toBe(WORKER);
	});

	it("is none where the machine names none", () => {
		expect(
			fencedWorkerSocket(naming(undefined), diskWith({ sockets: [WORKER] })),
			"a socket was let through with none named",
		).toBeUndefined();
	});

	it("is still the worker socket while the node is between restarts, so a command started then reaches it once it is back", () => {
		expect(
			fencedWorkerSocket(naming(WORKER), diskWith({})),
			"a worker socket not yet bound again was refused",
		).toBe(WORKER);
	});

	it("is never one in a folder that is itself a link elsewhere", () => {
		expect(
			fencedWorkerSocket(
				naming(WORKER),
				diskWith({
					sockets: [WORKER],
					links: { [WORKER_SOCKET_FOLDER]: "/home/someone/folder" },
				}),
			),
			"a socket in a linked folder was let through",
		).toBeUndefined();
	});

	it.each([
		["the node's full socket", `${RUNTIME}/mycelium/work.sock`],
		["another realm's full socket", `${RUNTIME}/mycelium/home.sock`],
		["the full socket in the worker folder", "/run/mycelium/work.sock"],
		["a name not a worker's", "/run/mycelium/other"],
		["a socket in the runtime folder", `${RUNTIME}/systemd/private`],
		["a container engine's socket", `${RUNTIME}/podman/podman.sock`],
		["X's socket", "/tmp/.X11-unix/X0"],
		["the session bus", `${RUNTIME}/bus`],
		["the system bus", "/run/dbus/system_bus_socket"],
		["a worker's name elsewhere", "/tmp/work-worker.sock"],
		["a relative path", "mycelium/work-worker.sock"],
		["a path spelt with ..", "/run/mycelium/../user/1000/work-worker.sock"],
		["a path spelt with a doubled slash", "/run//mycelium/work-worker.sock"],
	])("is never %s", (_what, socket) => {
		expect(
			fencedWorkerSocket(naming(socket), diskWith({ sockets: [socket] })),
			`${socket} was let through`,
		).toBeUndefined();
	});

	it("is never a path a link in any part of it leads elsewhere", () => {
		expect(
			fencedWorkerSocket(
				naming(WORKER),
				diskWith({
					sockets: [`${RUNTIME}/bus`],
					links: { [WORKER]: `${RUNTIME}/bus` },
				}),
			),
			"a link to the session bus was let through",
		).toBeUndefined();
	});

	it("is never a file that isn't a socket", () => {
		expect(
			fencedWorkerSocket(naming(WORKER), diskWith({ files: [WORKER] })),
			"a plain file was let through",
		).toBeUndefined();
	});

	it("is never one in a folder others may write", () => {
		expect(
			fencedWorkerSocket(
				naming(WORKER),
				diskWith({ sockets: [WORKER], open: true }),
			),
			"a socket in a folder anyone may write was let through",
		).toBeUndefined();
	});
});

describe("the fence around a command on a machine whose node serves a worker socket", () => {
	const place = { home: "/home/someone", env: {}, runtimeDir: RUNTIME };
	const folders: Disk = {
		kind: (path) =>
			path === WORKER
				? "file"
				: path === WORKER_SOCKET_FOLDER
					? "folder"
					: undefined,
		entries: () => [],
	};

	/** What Landlock is told to let a connect reach. */
	const unix = (rules: readonly string[]) =>
		rules.flatMap((rule, at) => (rule === "--unix" ? [rules[at + 1]] : []));

	it("tells Landlock of the socket's folder, so a node that restarts is still reached", () => {
		expect(
			unix(fenceRules({ ...place, workerSocket: WORKER })),
			"the fence's Landlock wasn't told of the worker folder",
		).toContain(WORKER_SOCKET_FOLDER);
		expect(
			strictRules({ ...place, cwd: "/tmp/work", workerSocket: WORKER })
				.filter(([flag]) => flag === "--unix")
				.map(([, path]) => path),
			"the strict profile wasn't told of the worker folder",
		).toContain(WORKER_SOCKET_FOLDER);
	});

	it("binds its folder read-only, so a command can't take the node's place, and empties no folder holding it", () => {
		const args = fenceArgs({ ...place, workerSocket: WORKER }, folders);
		expect(
			args.filter((arg) => arg.startsWith(WORKER_SOCKET_FOLDER)),
			`the fence laid something else over the worker folder: ${args.join(" ")}`,
		).toEqual([WORKER_SOCKET_FOLDER, WORKER_SOCKET_FOLDER]);
		const at = args.indexOf(WORKER_SOCKET_FOLDER);
		expect(args[at - 1], "the worker folder was bound writable").toBe(
			"--ro-bind",
		);
		expect(
			fenceArgs(place, folders).filter((arg) =>
				arg.startsWith(WORKER_SOCKET_FOLDER),
			),
			"the worker folder was bound with no socket let through",
		).toEqual([]);
		const emptied = args.flatMap((arg, at) =>
			arg === "--tmpfs" ? [args[at + 1] ?? ""] : [],
		);
		expect(
			emptied.filter((folder) => WORKER.startsWith(`${folder}/`)),
			"a folder holding the worker socket was emptied",
		).toEqual([]);
	});

	it("tells nothing of the node's where the machine serves none", () => {
		expect(
			unix(fenceRules(place)),
			"the fence's Landlock was told of a socket with none served",
		).not.toContain(WORKER_SOCKET_FOLDER);
		expect(
			strictRules({ ...place, cwd: "/tmp/work" }).flat(),
			"the strict profile was told of a socket with none served",
		).not.toContain(WORKER_SOCKET_FOLDER);
	});
});

describe("a strict command on a machine whose node serves a worker socket", () => {
	// The strict case makes its folders under home before a command, so
	// home and the folder it runs in are the test's own.
	let base: string;
	beforeAll(() => {
		base = realpathSync(mkdtempSync(join(tmpdir(), "ws-")));
		mkdirSync(join(base, "home"));
		mkdirSync(join(base, "work"));
	});
	afterAll(() => rmSync(base, { recursive: true, force: true }));

	const strict = (served = false): Extract<Sandbox, { kind: "strict" }> => ({
		kind: "strict",
		landrun: "/bin/landrun",
		workerSockets: diskWith({ sockets: [WORKER] }),
		grants: GRANTING_NONE,
		...(served ? { served } : {}),
	});

	/** The text a strict command runs as, its environment naming `socket`. */
	const text = (socket: string, sandbox: Sandbox = strict()) => {
		const wrap = wrapFor(
			sandbox,
			{ cwd: join(base, "work"), env: { ...naming(socket), PATH: "/bin" } },
			join(base, "home"),
		);
		return wrap ? wrap("true") : "";
	};

	it("is handed where the socket is, and Landlock lets it reach the folder", () => {
		const made = text(WORKER);
		expect(made, "the strict command wasn't handed the socket").toContain(
			`MYCELIUM_WORKER_SOCKET='${WORKER}'`,
		);
		expect(made, "landrun wasn't told to hand it on").toContain(
			"--env MYCELIUM_WORKER_SOCKET",
		);
		expect(made, "Landlock wasn't told of the folder").toContain(
			`--unix '${WORKER_SOCKET_FOLDER}'`,
		);
	});

	it("is handed nothing of a socket the fence won't let through", () => {
		const made = text(`${RUNTIME}/mycelium/work.sock`);
		expect(made, "a refused socket was named to the command").not.toContain(
			"MYCELIUM_WORKER_SOCKET",
		);
		expect(made, "Landlock was told of a refused socket").not.toContain(
			"work.sock",
		);
	});

	it("is handed nothing of it in a language server's sandbox, which runs no one's ask", () => {
		const made = text(WORKER, strict(true));
		expect(made, "a language server was handed the socket").not.toContain(
			"MYCELIUM_WORKER_SOCKET",
		);
		expect(made, "a language server's Landlock was told of it").not.toContain(
			`--unix '${WORKER_SOCKET_FOLDER}'`,
		);
	});

	it("is handed it by pi-fence's strict run too, and nothing of a refused one", () => {
		const run = (socket: string) => {
			const made = fenceRunText(
				{ kind: "strict", folder: join(base, "work"), words: ["true"] },
				{
					env: naming(socket, undefined),
					home: join(base, "home"),
					platform: "linux",
					sandbox: {
						kind: "fence",
						bwrap: "/bin/bwrap",
						landrun: "/bin/landrun",
						workerSockets: diskWith({ sockets: [WORKER] }),
						grants: GRANTING_NONE,
					},
				},
			);
			return "text" in made ? made.text : JSON.stringify(made);
		};
		const made = run(WORKER);
		expect(made, "pi-fence's strict run wasn't handed the socket").toContain(
			"--env MYCELIUM_WORKER_SOCKET",
		);
		expect(made, "its Landlock wasn't told of the folder").toContain(
			`--unix '\\''${WORKER_SOCKET_FOLDER}'\\''`,
		);
		expect(
			run(`${RUNTIME}/bus`),
			"pi-fence's strict run was handed a refused socket",
		).not.toContain("MYCELIUM_WORKER_SOCKET");
	});

	// The root binds only folders the disk holds, so it is laid against
	// this machine's disk with the worker folder added, and runs anywhere.
	it("is bound into the root pi-fence's strict run lays, as Landlock is told of it", () => {
		const node: Disk = {
			kind: (path) =>
				path === WORKER_SOCKET_FOLDER ? "folder" : DISK.kind(path),
			entries: (folder) => DISK.entries(folder),
		};
		const made = fenceRunText(
			{ kind: "strict", folder: join(base, "work"), words: ["true"] },
			{
				env: naming(WORKER, undefined),
				home: join(base, "home"),
				platform: "linux",
				disk: node,
				sandbox: {
					kind: "fence",
					bwrap: "/bin/bwrap",
					landrun: "/bin/landrun",
					workerSockets: diskWith({ sockets: [WORKER] }),
					grants: GRANTING_NONE,
				},
			},
		);
		if (!("text" in made)) throw new Error(JSON.stringify(made));
		// The root's arguments sit in a file bubblewrap reads, NUL between
		// each, or with no runtime folder to hold one, quoted in the text.
		const file = /--args 3 3<'([^']+)'/.exec(made.text)?.[1];
		const root = file
			? readFileSync(file, "utf8").split("\0").join(" ")
			: made.text.replaceAll("'", "");
		expect(root, "the root binds the worker socket's folder").toContain(
			`--ro-bind ${WORKER_SOCKET_FOLDER} ${WORKER_SOCKET_FOLDER}`,
		);
	});

	it("is handed it in the bubblewrap fence too, the session's own value never, and nothing in a language server's", () => {
		const fence = (served = false): Sandbox => ({
			kind: "fence",
			bwrap: "/bin/bwrap",
			landrun: "/bin/landrun",
			workerSockets: diskWith({ sockets: [WORKER] }),
			...(served ? { served } : {}),
		});
		/** The variables the fence's own filter keeps of a session exporting the socket's. */
		const kept = (made: string) => {
			const filter = made
				.split("\n")
				.find((line) => line.startsWith("__pi_env=()"));
			expect(filter, `the fence has no filter: ${made}`).toBeDefined();
			const ran = spawnSync(
				"bash",
				["-c", `${filter}; printf '%s\\n' "\${__pi_env[@]}"`],
				{
					env: {
						PATH: process.env.PATH,
						MYCELIUM_WORKER_SOCKET: "/tmp/listening.sock",
						KEPT_BESIDE: "1",
					},
					encoding: "utf8",
				},
			);
			return ran.stdout;
		};
		const made = text(WORKER, fence());
		expect(made, "the fenced command wasn't handed the socket").toContain(
			`MYCELIUM_WORKER_SOCKET='${WORKER}'`,
		);
		const refused = text(`${RUNTIME}/bus`, fence());
		expect(
			refused,
			"a refused socket was named to the fenced command",
		).not.toContain("MYCELIUM_WORKER_SOCKET='");
		for (const shell of [made, refused]) {
			const passed = kept(shell);
			expect(passed, "the filter kept nothing at all").toContain("KEPT_BESIDE");
			expect(
				passed,
				"the session's own value of the variable went into the fence",
			).not.toContain("MYCELIUM_WORKER_SOCKET");
		}
		const served = text(WORKER, fence(true));
		expect(
			served,
			"a language server's fence was handed the socket",
		).not.toContain(`MYCELIUM_WORKER_SOCKET='`);
	});

	it("leaves pi's file tools reading the machine's grants beside it; a language server's tools read no grants at all", () => {
		/** The places the file tools' grants were read for. */
		const judgedFor = (served: boolean) => {
			const asked: GrantPlace[] = [];
			fileToolRefusal(
				{ toolName: "read", input: { path: "notes.md" } },
				{
					cwd: join(base, "work"),
					env: { ...naming(WORKER), PI_SANDBOX: "strict" },
					home: join(base, "home"),
					grants: (place) => {
						asked.push(place);
						return { read: [], write: [] };
					},
					...(served ? { served } : {}),
				},
			);
			return asked;
		};
		expect(judgedFor(false), "the session's tools").toEqual([
			{ home: join(base, "home"), runtimeDir: RUNTIME },
		]);
		expect(judgedFor(true), "a language server's tools").toEqual([]);
	});
});

describe("whose folder the worker socket may sit in", () => {
	const SESSION = 1000;
	const NODE = 990;
	const folders =
		(listed: Record<string, FolderStat>) =>
		(path: string): FolderStat | undefined =>
			listed[path];
	const run: FolderStat = { uid: 0, mode: 0o40755, isFolder: true };

	it("takes the node's own account's folder where only root could have made it", () => {
		const stat = folders({
			"/run": run,
			"/run/mycelium": { uid: NODE, mode: 0o40755, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/run/mycelium", stat, SESSION),
			"the node's folder under root's is taken",
		).toBe(true);
	});

	it("takes whichever account root gave the folder to, not the node's alone", () => {
		const stat = folders({
			"/run": run,
			"/run/mycelium": { uid: 65_534, mode: 0o40700, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/run/mycelium", stat, SESSION),
			"the folder root gave away is taken",
		).toBe(true);
	});

	it("refuses another account's folder in a folder that isn't root's", () => {
		const stat = folders({
			"/run": { uid: NODE, mode: 0o40755, isFolder: true },
			"/run/mycelium": { uid: NODE, mode: 0o40755, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/run/mycelium", stat, SESSION),
			"another account's folder outside root's is refused",
		).toBe(false);
	});

	it("refuses another account's folder in root's folder its group may write", () => {
		const stat = folders({
			"/run": { uid: 0, mode: 0o40775, isFolder: true },
			"/run/mycelium": { uid: NODE, mode: 0o40755, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/run/mycelium", stat, SESSION),
			"another account's folder its group may write is refused",
		).toBe(false);
	});

	it("refuses another account's folder whose parent can't be read as a folder", () => {
		const mycelium = { uid: NODE, mode: 0o40755, isFolder: true };
		const unread = folders({ "/run/mycelium": mycelium });
		const linked = folders({
			"/run": { uid: 0, mode: 0o120777, isFolder: false },
			"/run/mycelium": mycelium,
		});

		expect(
			ownerKeepsFolder("/run/mycelium", unread, SESSION),
			"an unreadable parent is refused",
		).toBe(false);
		expect(
			ownerKeepsFolder("/run/mycelium", linked, SESSION),
			"a linked parent is refused",
		).toBe(false);
	});

	it("lets a strict command through to a worker socket in the node's own folder", () => {
		const judged = (parent: FolderStat): SocketDisk => ({
			...diskWith({ sockets: [WORKER] }),
			keptByItsOwner: (folder) =>
				ownerKeepsFolder(
					folder,
					folders({
						"/run": parent,
						[WORKER_SOCKET_FOLDER]: {
							uid: NODE,
							mode: 0o40755,
							isFolder: true,
						},
					}),
					SESSION,
				),
		});

		expect(fencedWorkerSocket(naming(WORKER), judged(run))).toBe(WORKER);
		expect(
			fencedWorkerSocket(
				naming(WORKER),
				judged({ uid: NODE, mode: 0o40755, isFolder: true }),
			),
		).toBeUndefined();
	});

	it("refuses another account's folder where anyone could have made it", () => {
		const stat = folders({
			"/tmp": { uid: 0, mode: 0o41777, isFolder: true },
			"/tmp/mycelium": { uid: NODE, mode: 0o40755, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/tmp/mycelium", stat, SESSION),
			"a folder anyone could make is refused",
		).toBe(false);
	});

	it("refuses a folder others may write, whoever made it", () => {
		const stat = folders({
			"/run": run,
			"/run/mycelium": { uid: 0, mode: 0o40775, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/run/mycelium", stat, SESSION),
			"a folder others may write is refused",
		).toBe(false);
	});

	it("takes root's or the session's own folder wherever it is", () => {
		const stat = folders({
			"/home/s/mine": { uid: SESSION, mode: 0o40700, isFolder: true },
			"/opt/roots": { uid: 0, mode: 0o40755, isFolder: true },
		});

		expect(
			ownerKeepsFolder("/home/s/mine", stat, SESSION),
			"the session's own folder is taken",
		).toBe(true);
		expect(
			ownerKeepsFolder("/opt/roots", stat, SESSION),
			"root's folder is taken",
		).toBe(true);
	});
});

describe("the disk a worker socket is judged on, as it is", () => {
	let base: string;
	let server: Server;
	const socket = () => join(base, "open", "w.sock");
	beforeAll(async () => {
		// The socket goes in the run's short folder in /tmp where there is
		// one: a session's TMPDIR can be long enough that a socket under it
		// passes a Unix address's limit, and listen refuses it.
		const roomy = process.env[SOCKET_ROOT] ?? tmpdir();
		base = realpathSync(mkdtempSync(join(roomy, "wd-")));
		mkdirSync(join(base, "kept"), { mode: 0o755 });
		mkdirSync(join(base, "open"), { mode: 0o755 });
		chmodSync(join(base, "open"), 0o777);
		writeFileSync(join(base, "kept", "file"), "");
		server = createServer();
		await new Promise<void>((done) => server.listen(socket(), done));
		symlinkSync(socket(), join(base, "kept", "link.sock"));
		symlinkSync(join(base, "kept"), join(base, "kept-link"));
	});
	afterAll(async () => {
		await new Promise<void>((done) => server.close(() => done()));
		rmSync(base, { recursive: true, force: true });
	});

	it("keeps a folder only its own account may write, never one others may", () => {
		expect(
			SOCKET_DISK.keptByItsOwner(join(base, "kept")),
			"the account's own 0755 folder wasn't kept",
		).toBe(true);
		expect(
			SOCKET_DISK.keptByItsOwner(join(base, "open")),
			"a folder anyone may write was kept",
		).toBe(false);
		expect(
			SOCKET_DISK.keptByItsOwner(join(base, "kept-link")),
			"a link to a kept folder was read as the folder",
		).toBe(false);
	});

	it("reads a socket as one, never a link to one or a file", () => {
		expect(SOCKET_DISK.isSocket(socket()), "a socket wasn't read").toBe(true);
		expect(
			SOCKET_DISK.isSocket(join(base, "kept", "link.sock")),
			"a link to a socket was read as one",
		).toBe(false);
		expect(
			SOCKET_DISK.isSocket(join(base, "kept", "file")),
			"a file was read as a socket",
		).toBe(false);
	});

	it("follows a link to where it ends, and finds nothing where nothing is", () => {
		expect(
			SOCKET_DISK.real(join(base, "kept", "link.sock")),
			"a link wasn't followed",
		).toBe(socket());
		expect(
			SOCKET_DISK.present(join(base, "kept", "link.sock")),
			"a link wasn't read as there",
		).toBe(true);
		expect(
			SOCKET_DISK.present(join(base, "kept", "gone")),
			"nothing was read as something",
		).toBe(false);
		expect(SOCKET_DISK.real(join(base, "kept", "gone"))).toBeUndefined();
	});
});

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

	// Council 000024, A: pi's own write and edit tools are judged apart
	// from the commands' binds.
	it("are kept from pi's own file tools, named or the room's", () => {
		const place = { home: join(base, "home"), runtimeDir: RUNTIME };
		const answer = join(inboxes, "AB12CD", "1.json");
		expect(
			fenceRefusesWrite(answer, { ...place, steerInboxes: inboxes }),
			"a named inbox was left writable",
		).toBe(true);
		expect(fenceRefusesWrite(answer, place)).toBe(false);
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
