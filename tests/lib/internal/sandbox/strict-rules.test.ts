/**
 * The strict profile lets a command read nothing of the person's but
 * settings, write only its work and its own folders, and reach no socket
 * but name lookups and Nix's door for sandboxes. It runs what it built
 * only in its work and its temporary folder, where a build runs what it
 * builds, and that folder is its session's own, so no session runs what
 * another planted.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	afterAll,
	afterEach,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import {
	fileReach,
	NIX_DOOR,
	processFolderName,
	STRICT_TMPDIR,
	standingOnRoom,
	strictRules,
	writesOnRoom,
} from "../../../../lib/internal/sandbox/strict-rules.ts";
import { offARoom, onARoom } from "../../../support/room-disk.ts";

// These cases stand off a room unless one names a work folder of its
// own: `undefined` for it asks the machine (tests/support/room-disk.ts).
// Set as the file loads, since some cases build their rules as they
// are declared, and again before each, whatever a case restored.
offARoom();
beforeEach(() => {
	offARoom();
});
afterAll(() => vi.restoreAllMocks());

/** The session these cases run in, and the temporary folder it is given. */
const SESSION = { PI_SESSION_ID: "0a1b-session" };
const TEMPORARY = "/home/someone/.cache/pi-sandbox/tmp/0a1b-session";

describe("the strict profile", () => {
	const rules = strictRules({
		home: "/home/someone",
		env: SESSION,
		runtimeDir: "/run/user/1000",
		cwd: "/home/someone/src/thing",
	});
	const paths = (flag: string) =>
		rules.filter(([given]) => given === flag).map(([, path]) => path);

	it("lets nothing in the home folder be read but settings, the work and its own cache", () => {
		const home = [
			...paths("--ro"),
			...paths("--rox"),
			...paths("--rwx"),
			...paths("--rw"),
		]
			.filter((path) => path.startsWith("/home/someone"))
			.sort();
		expect(home, "the home folder's reachable paths").toEqual(
			[
				"/home/someone/.cache/pi-sandbox/cache",
				"/home/someone/.cache/pi-sandbox/gcloud",
				TEMPORARY,
				"/home/someone/.config/dev",
				"/home/someone/.config/git",
				"/home/someone/.config/nix/nix.conf",
				"/home/someone/.gitconfig",
				"/home/someone/.local/state/nix/profile",
				"/home/someone/.nix-profile",
				"/home/someone/src/thing",
			].sort(),
		);
	});

	it("runs what it wrote in its work and its temporary folder", () => {
		const flagsOf = (path: string) =>
			rules.filter(([, given]) => given === path).map(([flag]) => flag);
		expect(flagsOf("/home/someone/src/thing"), "the work").toEqual(["--rwx"]);
		expect(flagsOf(TEMPORARY), "the temporary folder").toEqual(["--rwx"]);
	});

	it("gives each session a temporary folder of its own, and none the one they share", () => {
		const other = strictRules({
			home: "/home/someone",
			env: { PI_SESSION_ID: "9z8y-other" },
			runtimeDir: undefined,
			cwd: "/home/someone/src/thing",
		});
		const reached = (given: readonly (readonly [string, string])[]) =>
			given.map(([, path]) => path);
		expect(reached(other)).toContain(
			"/home/someone/.cache/pi-sandbox/tmp/9z8y-other",
		);
		expect(reached(other)).not.toContain(TEMPORARY);
		expect(reached(rules)).not.toContain("/home/someone/.cache/pi-sandbox/tmp");
		expect(reached(other)).not.toContain("/home/someone/.cache/pi-sandbox/tmp");
	});

	describe("handed a temporary folder by what started it", () => {
		let home: string;
		let every: string;
		/** The folder a command handed `TMPDIR` is given, inside a strict command handed `strict` when one is named. */
		const within = (TMPDIR: string, strict?: string) =>
			strictRules({
				home,
				env: {
					PI_SESSION_ID: "9z8y-inner",
					TMPDIR,
					...(strict === undefined ? {} : { [STRICT_TMPDIR]: strict }),
				},
				runtimeDir: undefined,
				cwd: join(home, "src/thing"),
			}).filter(([flag]) => flag === "--rwx")[1]?.[1];

		beforeEach(() => {
			home = mkdtempSync(join(tmpdir(), "strict-rules-home-"));
			every = join(home, ".cache/pi-sandbox/tmp");
			mkdirSync(join(every, "0a1b-session"), { recursive: true });
		});

		afterEach(() => {
			chmodSync(every, 0o700);
			rmSync(home, { recursive: true, force: true });
		});

		it("keeps its own session's", () => {
			expect(within(join(every, "9z8y-inner"))).toBe(join(every, "9z8y-inner"));
		});

		it("spells a kept one anew, so no trailing slash has the link check follow a link", () => {
			const handed = `${every}/0a1b-session/`;
			expect(within(handed, handed)).toBe(join(every, "0a1b-session"));
		});

		it("takes its own in place of another session's, outside a sandbox", () => {
			expect(
				within(join(every, "0a1b-session")),
				"an unfenced spawner's, naming another session",
			).toBe(join(every, "9z8y-inner"));
		});

		it("keeps the one a strict command already runs in, as its rules name it", () => {
			const handed = join(every, "0a1b-session");
			expect(within(handed, handed), "a strict pi's own command").toBe(handed);
		});

		// The #2460 council's F69: any command could set the shared folder's
		// mode, which a strict command was once known by.
		it("takes its own outside a sandbox, though the folder they share can't be listed", () => {
			chmodSync(every, 0o300);
			expect(within(join(every, "0a1b-session"))).toBe(
				join(every, "9z8y-inner"),
			);
		});

		it("keeps a handed folder only where its strict rules name that same one", () => {
			expect(
				within(join(every, "0a1b-session"), join(every, "7x6w-another")),
			).toBe(join(every, "9z8y-inner"));
		});

		it("keeps none but a session's own folder, sandboxed or not", () => {
			const own = join(every, "9z8y-inner");
			const handed = [
				["/run/user/1000/quest/tmp", "an unfenced session's"],
				[every, "the folder they share"],
				// Spelt as given, not joined, which would take the dots away.
				[`${every}/a/b`, "a folder deeper in it"],
				[`${every}/..`, "the sandbox's own folder"],
				[`${every}/.`, "the folder they share"],
				[`${every}/a b`, "a name no session takes"],
			] as const;
			for (const strict of [false, true]) {
				for (const [folder, what] of handed) {
					expect(within(folder, strict ? folder : undefined), what).toBe(own);
				}
			}
		});
	});

	it("names the folder for the process when the session's id isn't a folder's name", () => {
		for (const PI_SESSION_ID of ["..", "a/b", "", "x".repeat(65)]) {
			const given = strictRules({
				home: "/home/someone",
				env: { PI_SESSION_ID },
				runtimeDir: undefined,
				cwd: "/home/someone/src/thing",
			}).map(([, path]) => path);
			expect(given, JSON.stringify(PI_SESSION_ID)).toContain(
				`/home/someone/.cache/pi-sandbox/tmp/${processFolderName()}`,
			);
		}
	});

	it("writes its cache and gcloud's settings without running anything there", () => {
		for (const path of [
			"/home/someone/.cache/pi-sandbox/cache",
			"/home/someone/.cache/pi-sandbox/gcloud",
		]) {
			const flags = rules
				.filter(([, given]) => given === path)
				.map(([flag]) => flag);
			expect(flags, path).toEqual(["--rw"]);
		}
	});

	it("lets nothing else written be run", () => {
		expect(paths("--rwx"), "the paths written and run").toEqual([
			"/home/someone/src/thing",
			TEMPORARY,
		]);
	});

	it("leaves pi's file tools writing where they did", () => {
		const place = {
			home: "/home/someone",
			env: SESSION,
			runtimeDir: "/run/user/1000",
			cwd: "/home/someone/src/thing",
		};
		expect(fileReach(place, "write")).toEqual([
			"/home/someone/src/thing",
			TEMPORARY,
			"/home/someone/.cache/pi-sandbox/cache",
			"/home/someone/.cache/pi-sandbox/gcloud",
		]);
		expect(fileReach(place, "read")).toEqual(
			expect.arrayContaining(["/home/someone/src/thing", TEMPORARY]),
		);
	});

	it("lets a worktree's repository be read and never written", () => {
		const given = strictRules({
			home: "/home/someone",
			env: SESSION,
			runtimeDir: undefined,
			cwd: "/home/someone/trees/thing",
			repository: "/home/someone/src/thing/.git",
		});
		const flags = given
			.filter(([, path]) => path === "/home/someone/src/thing/.git")
			.map(([flag]) => flag);
		expect(flags, "the repository is read-only").toEqual(["--ro"]);
	});

	describe("a worktree's repository's hooks", () => {
		let top: string;
		let repository: string;
		let cwd: string;
		beforeEach(() => {
			top = realpathSync(mkdtempSync(join(tmpdir(), "strict-hooks-")));
			repository = join(top, "world.git");
			cwd = join(top, "trees", "thing");
			mkdirSync(repository);
			mkdirSync(cwd, { recursive: true });
		});
		afterEach(() => rmSync(top, { recursive: true, force: true }));

		const hooksRules = (place: { cwd: string; write?: string[] }) => {
			const hooks = join(repository, "hooks");
			const given = strictRules({
				home: "/home/someone",
				env: SESSION,
				runtimeDir: undefined,
				cwd: place.cwd,
				repository,
				...(place.write ? { grants: { read: [], write: place.write } } : {}),
			});
			return given.filter(([, path]) => path === hooks).map(([flag]) => flag);
		};

		it("run from a real folder of the account's, never written", () => {
			mkdirSync(join(repository, "hooks"));
			expect(hooksRules({ cwd }), "the hooks run, read-only").toEqual([
				"--rox",
			]);
			expect(
				fileReach(
					{
						home: "/home/someone",
						env: SESSION,
						runtimeDir: undefined,
						cwd,
						repository,
					},
					"write",
				),
			).not.toContain(join(repository, "hooks"));
		});

		it("never run through a link, which could lead anywhere", () => {
			const elsewhere = join(top, "elsewhere");
			mkdirSync(elsewhere);
			symlinkSync(elsewhere, join(repository, "hooks"));
			expect(hooksRules({ cwd })).toEqual([]);
			expect(
				strictRules({
					home: "/home/someone",
					env: SESSION,
					runtimeDir: undefined,
					cwd,
					repository,
				}).filter(([, path]) => path === elsewhere),
				"nothing reaches where the link leads",
			).toEqual([]);
		});

		it("never run where the command may write them", () => {
			const hooks = join(repository, "hooks");
			mkdirSync(hooks);
			expect(hooksRules({ cwd: repository }), "cwd is the repository").toEqual(
				[],
			);
			expect(hooksRules({ cwd: top }), "cwd holds the repository").toEqual([]);
			expect(
				hooksRules({ cwd: hooks }),
				"cwd is the hooks, written as the cwd and given no grant of their own",
			).toEqual(["--rwx"]);
			expect(
				hooksRules({ cwd, write: [join(hooks, "pre-commit")] }),
				"a grant writes inside them",
			).toEqual([]);
			const spelled = join(top, "spelled");
			symlinkSync(repository, spelled);
			expect(
				hooksRules({ cwd, write: [join(spelled, "hooks")] }),
				"a grant spelled through a link",
			).toEqual([]);
		});

		it("run beside the writes a commit takes in the repository", () => {
			mkdirSync(join(repository, "hooks"));
			const commit = ["objects", "refs", "logs", "worktrees"].map((folder) =>
				join(repository, folder),
			);
			expect(
				hooksRules({ cwd, write: commit }),
				"as World's nodes grant them",
			).toEqual(["--rox"]);
		});

		it("never run from a folder another may write", () => {
			const hooks = join(repository, "hooks");
			mkdirSync(hooks);
			chmodSync(hooks, 0o775);
			expect(hooksRules({ cwd }), "its group writes it").toEqual([]);
			chmodSync(hooks, 0o757);
			expect(hooksRules({ cwd }), "anyone writes it").toEqual([]);
		});

		it("give no rule where there is no hooks folder", () => {
			expect(hooksRules({ cwd }), "none there").toEqual([]);
			writeFileSync(join(repository, "hooks"), "");
			expect(hooksRules({ cwd }), "a file in its place").toEqual([]);
		});
	});

	it("never reaches a room's gcloud door, which the ordinary fence reaches", () => {
		expect(
			paths("--unix").filter((path) => path?.startsWith("/run/gcloud-door")),
			"the door's rules",
		).toEqual([]);
	});

	it("reaches no socket but name lookups and Nix's door for sandboxes", () => {
		expect(paths("--unix"), "the sockets a command reaches").toEqual([
			"/run/nscd/socket",
			`/run/user/1000/${NIX_DOOR}`,
		]);
		expect(paths("--env"), "the variables the profile sets").toEqual([
			`TMPDIR=${TEMPORARY}`,
			`PI_STRICT_TMPDIR=${TEMPORARY}`,
			"XDG_CACHE_HOME=/home/someone/.cache/pi-sandbox/cache",
			`NIX_REMOTE=unix:///run/user/1000/${NIX_DOOR}`,
		]);
	});

	// 80ECO2's agents' door, 2 December: an agent's build goes to a lent
	// builder rather than onto the machine Joel works at.
	it("reaches Nix through nix-offload's agents' door alone where the machine opens one", () => {
		const lent = strictRules({
			home: "/home/someone",
			env: SESSION,
			runtimeDir: "/run/user/1000",
			cwd: "/home/someone/src/thing",
			nixAgents: "/run/nix-offload-agents.sock",
		});
		const of = (kind: string) =>
			lent.filter(([rule]) => rule === kind).map(([, value]) => value);
		expect(of("--unix")).toEqual([
			"/run/nscd/socket",
			"/run/nix-offload-agents.sock",
		]);
		expect(of("--env")).toContain(
			"NIX_REMOTE=unix:///run/nix-offload-agents.sock",
		);
		expect(of("--env").join("\n")).not.toContain(NIX_DOOR);
	});
});

describe("the strict profile on a machine that grants more", () => {
	// A folder no machine has: one that is really there is read, and a
	// room's `/world` holds a repository, which is granted in parts.
	const GRANTED = "/granted-by-no-machine/work";
	const place = {
		home: "/home/worker",
		runtimeDir: "/run/user/1001",
		cwd: "/home/worker/work",
		env: SESSION,
		grants: {
			read: ["/run/worker-signing"],
			write: [GRANTED, "/dev/kvm"],
		},
	};
	const rules = strictRules(place);
	const flagsOf = (path: string) =>
		rules.filter(([, given]) => given === path).map(([flag]) => flag);

	it("lets a granted read be read and never written", () => {
		expect(flagsOf("/run/worker-signing"), "a granted read").toEqual(["--ro"]);
	});

	it("lets a granted folder be written and what is built there run", () => {
		expect(flagsOf(GRANTED), "a granted folder").toEqual(["--rwx"]);
	});

	// The one case that takes the machine's own answer through the
	// rules: without it the default could stop asking and every other
	// case would still pass. A room's `/world` holds the work folder, so
	// it is granted in parts where it is real and not at all where not.
	it("never grants a room's disk whole where the machine's disk is a room's", () => {
		onARoom();

		const onRoom = strictRules({
			...place,
			grants: { read: [], write: ["/world"] },
		});

		expect(onRoom).not.toContainEqual(["--rwx", "/world"]);
		expect(
			onRoom,
			"nor the folder every lane's trees stand in",
		).not.toContainEqual(["--rwx", "/world/trees"]);
	});

	it("lets a granted device be written and never run", () => {
		expect(flagsOf("/dev/kvm"), "a granted device").toEqual(["--rw"]);
	});

	it("lets pi's file tools reach a granted folder but no granted device", () => {
		const writes = fileReach(place, "write");
		const reads = fileReach(place, "read");
		expect(writes, "file tools write a granted folder").toContain(GRANTED);
		expect(writes, "file tools write no device").not.toContain("/dev/kvm");
		expect(reads, "file tools read a granted read").toContain(
			"/run/worker-signing",
		);
		expect(writes, "file tools never write a granted read").not.toContain(
			"/run/worker-signing",
		);
	});

	it("grants nothing more where the machine grants nothing", () => {
		const plain = strictRules({ ...place, grants: { read: [], write: [] } });
		const bare = strictRules({
			home: place.home,
			runtimeDir: place.runtimeDir,
			cwd: place.cwd,
			env: place.env,
		});
		expect(plain, "an empty grant changes nothing").toEqual(bare);
	});
});

describe("the strict profile above a repository", () => {
	// A World node starts its lanes in /world, beside world.git, and
	// grants /world write whatever folder a lane starts in. Landlock only
	// adds, so a folder granted whole grants the git folder in it.
	let world: string;
	const home = "/home/worker";
	const flagsOf = (rules: ReturnType<typeof strictRules>, path: string) =>
		rules.filter(([, given]) => given === path).map(([flag]) => flag);

	beforeEach(() => {
		world = mkdtempSync(join(tmpdir(), "strict-rules-world-"));
		mkdirSync(join(world, "world.git/objects"), { recursive: true });
		mkdirSync(join(world, "world.git/hooks"));
		writeFileSync(join(world, "world.git/HEAD"), "ref: refs/heads/main\n");
		writeFileSync(join(world, "world.git/config"), "");
		mkdirSync(join(world, "trees/zone"), { recursive: true });
		writeFileSync(join(world, "trees/zone/.git"), "gitdir: x\n");
	});

	afterEach(() => {
		rmSync(world, { recursive: true, force: true });
	});

	it("runs the working folder, and writes only what lies beside its git folder", () => {
		const rules = strictRules({
			home,
			env: SESSION,
			runtimeDir: undefined,
			cwd: world,
		});
		expect(flagsOf(rules, world), "the working folder").toEqual(["--rox"]);
		expect(flagsOf(rules, join(world, "trees")), "beside it").toEqual([
			"--rwx",
		]);
		const written = rules
			.filter(([flag]) => flag === "--rw" || flag === "--rwx")
			.map(([, path]) => path);
		expect(
			written.filter((path) => path.startsWith(join(world, "world.git"))),
			"the git folder written",
		).toEqual([]);
	});

	// Landlock can't part a clone's index and HEAD from its settings, so
	// closing one would stop a command committing in it.
	it("writes a folder whole that holds only a working clone", () => {
		const work = join(world, "trees");
		mkdirSync(join(work, "repo/.git/objects"), { recursive: true });
		writeFileSync(join(work, "repo/.git/HEAD"), "ref: refs/heads/main\n");
		const rules = strictRules({
			home,
			env: SESSION,
			runtimeDir: undefined,
			cwd: work,
		});
		expect(flagsOf(rules, work), "the working folder").toEqual(["--rwx"]);
	});

	it("splits a folder the machine grants the same way, wherever the command starts", () => {
		const cwd = join(world, "trees/zone");
		const place = {
			home,
			env: SESSION,
			runtimeDir: undefined,
			cwd,
			grants: { read: [], write: [world, "/dev/kvm"] },
		};
		const rules = strictRules(place);
		expect(flagsOf(rules, world), "the granted folder").toEqual(["--rox"]);
		expect(flagsOf(rules, cwd), "the working folder").toEqual(["--rwx"]);
		expect(flagsOf(rules, "/dev/kvm"), "a granted device").toEqual(["--rw"]);
		const writes = fileReach(place, "write");
		expect(
			writes.filter((path) => path.startsWith(join(world, "world.git"))),
			"pi's file tools write the git folder",
		).toEqual([]);
		expect(writes, "pi's file tools write beside it").toContain(
			join(world, "trees"),
		);
	});

	// Every session the machine starts takes the same grant, a World node's
	// (World's build refuses /world itself), so none of them can plant a
	// hook in world.git; withholding the hooks would stop every lane's
	// commit hooks on a node.
	it("runs the repository's hooks under a World node's grants", () => {
		const repository = join(world, "world.git");
		const rules = strictRules({
			home,
			env: SESSION,
			runtimeDir: undefined,
			cwd: join(world, "trees/zone"),
			repository,
			grants: {
				read: [repository],
				write: [
					join(world, "trees"),
					...["objects", "refs", "logs", "worktrees"].map((part) =>
						join(repository, part),
					),
				],
			},
		});
		expect(
			flagsOf(rules, realpathSync(join(repository, "hooks"))),
			"the hooks run, read-only",
		).toEqual(["--rox"]);
	});
});

// On a room every lane's trees share one repository's worktrees, and
// another lane's git folder there is that lane's tree, so a machine's
// grant of it whole would reach them all (round 000008 on #2660, B).
describe("the strict profile on a room", () => {
	let top: string;
	let bare: string;
	let tree: string;

	beforeEach(() => {
		top = realpathSync(mkdtempSync(join(tmpdir(), "strict-room-")));
		// No one's settings, so neither the person's nor the machine's decide.
		const env = {
			...process.env,
			GIT_CONFIG_GLOBAL: "/dev/null",
			GIT_CONFIG_NOSYSTEM: "1",
			GIT_AUTHOR_NAME: "t",
			GIT_AUTHOR_EMAIL: "t@t",
			GIT_COMMITTER_NAME: "t",
			GIT_COMMITTER_EMAIL: "t@t",
		};
		const run = (cwd: string, ...args: string[]) =>
			execFileSync("git", args, { cwd, env, stdio: "ignore" });
		const source = join(top, "source");
		mkdirSync(source);
		run(source, "init", "-q");
		run(source, "commit", "-q", "--allow-empty", "-m", "first");
		bare = join(top, "world.git");
		run(top, "clone", "-q", "--bare", source, bare);
		tree = join(top, "trees", "mine");
		run(bare, "worktree", "add", "-q", "--detach", tree);
		run(
			bare,
			"worktree",
			"add",
			"-q",
			"--detach",
			join(top, "trees", "theirs"),
		);
	});

	afterEach(() => rmSync(top, { recursive: true, force: true }));

	it("grants only the git folder of the tree it stands in, never the worktrees whole", () => {
		const worktrees = join(bare, "worktrees");
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: join(tree, "zone"),
			grants: { read: [], write: [join(bare, "objects"), worktrees] },
		};
		mkdirSync(place.cwd);
		const work = join(top, "trees", ".pi-work");
		mkdirSync(join(work, "lane-b", "trees", "x"), { recursive: true });

		const written = writesOnRoom(place, [bare], work);

		expect(written).toContain(join(bare, "objects"));
		expect(written, "its own tree's").toContain(join(worktrees, "mine"));
		expect(written, "never whole").not.toContain(worktrees);
		expect(written, "never another lane's").not.toContain(
			join(worktrees, "theirs"),
		);
		expect(
			writesOnRoom(place, [bare], undefined),
			"off a room, as the machine grants it",
		).toEqual(place.grants.write);

		// Landlock can't take back what a grant of the repository gives, so
		// it is given in parts (ISXEG8 [969c4691]).
		const wholly = { ...place, grants: { read: [], write: [bare] } };
		const parts = writesOnRoom(wholly, [bare], work);
		expect(parts, "what a commit writes").toEqual(
			expect.arrayContaining([join(bare, "objects"), join(bare, "refs")]),
		);
		expect(parts, "its own tree's").toContain(join(worktrees, "mine"));
		for (const never of [bare, worktrees, join(bare, "hooks")]) {
			expect(parts, never.slice(top.length)).not.toContain(never);
		}

		// A room grants its trees folder, where the fence's lanes keep
		// their trees in the work folder (48BD93D0 [ec775acd]).
		const trees = join(top, "trees");
		// A link a fence lane planted, leading back into the work folder.
		symlinkSync(work, join(trees, "planted"));
		const folder = { ...place, grants: { read: [], write: [trees] } };
		const beside = writesOnRoom(folder, [bare], work);
		expect(beside, "the trees beside the work folder").toEqual(
			expect.arrayContaining([join(trees, "mine"), join(trees, "theirs")]),
		);
		for (const never of [
			trees,
			work,
			join(trees, "planted"),
			join(work, "lane-b"),
			join(worktrees, "mine"),
		]) {
			expect(beside, never.slice(top.length)).not.toContain(never);
		}

		// A grant of the folder above both, as World nodes grant /world,
		// splits the repository it holds (round 000022, A).
		mkdirSync(join(trees, "a,b"));
		const world = { ...place, grants: { read: [], write: [top] } };
		const above = writesOnRoom(world, [bare], work);
		expect(above, "what a commit writes, and its own tree's").toEqual(
			expect.arrayContaining([
				join(bare, "objects"),
				join(worktrees, "mine"),
				join(trees, "mine"),
			]),
		);
		for (const never of [
			top,
			bare,
			worktrees,
			join(bare, "hooks"),
			join(bare, "config"),
			join(worktrees, "theirs"),
			trees,
			work,
			join(trees, "a,b"),
		]) {
			expect(above, never.slice(top.length)).not.toContain(never);
		}
	});

	it("writes nothing of the work folder or the repository where it stands above them", () => {
		const trees = join(top, "trees");
		const work = join(trees, ".pi-work");
		mkdirSync(join(work, "lane-b", "trees", "x"), { recursive: true });
		const never = [work, join(work, "lane-b"), bare, trees, top];

		for (const cwd of [top, trees]) {
			const written = standingOnRoom(cwd, [bare], work);
			expect(written, cwd.slice(top.length)).toEqual(
				expect.arrayContaining([join(trees, "mine"), join(trees, "theirs")]),
			);
			for (const each of never) {
				expect(written, `${cwd.slice(top.length)}: ${each}`).not.toContain(
					each,
				);
			}
		}
		expect(standingOnRoom(join(work, "lane-b"), [bare], work)).toEqual([]);
		expect(standingOnRoom(tree, [bare], work), "a tree beside it").toEqual([
			tree,
		]);
		expect(standingOnRoom(top, [bare], undefined), "off a room").toEqual([top]);
	});

	it("splits a repository beside the work folder the machine doesn't name, and reads a link to it through", () => {
		const trees = join(top, "trees");
		const work = join(trees, ".pi-work");
		mkdirSync(join(work, "lane-b"), { recursive: true });
		const link = join(top, "home-link");
		symlinkSync(top, link);
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: tree,
			grants: { read: [], write: [top] },
		};
		const never = [top, link, bare, join(bare, "hooks"), trees, work];

		// Round 000003 on #2660, A: a grant of /world names no repository.
		for (const [what, written] of [
			["granted, named by none", writesOnRoom(place, [], work)],
			[
				"granted through a link",
				writesOnRoom(
					{ ...place, grants: { read: [], write: [link] } },
					[],
					work,
				),
			],
			["standing, named by none", standingOnRoom(top, [], work)],
			["standing through a link", standingOnRoom(link, [], work)],
		] as const) {
			expect(written, what).toContain(join(trees, "mine"));
			for (const each of never) {
				expect(written, `${what}: ${each}`).not.toContain(each);
			}
		}
		expect(writesOnRoom(place, [], work), "what a commit writes").toEqual(
			expect.arrayContaining([
				join(bare, "objects"),
				join(bare, "worktrees", "mine"),
			]),
		);

		// A .git planted in a tree it writes, naming another's git folder (B).
		const theirs = join(trees, "theirs");
		writeFileSync(join(theirs, ".git"), `gitdir: ${bare}/worktrees/mine\n`);
		expect(
			writesOnRoom({ ...place, cwd: theirs }, [], work),
			"no git folder a planted .git names",
		).not.toContain(join(bare, "worktrees", "mine"));
	});

	it("writes no tree in the room's work folder, which only the fence's lanes cut in", () => {
		const work = join(top, "trees");
		const place = {
			home: join(top, "home"),
			env: SESSION,
			runtimeDir: "/run/user/1001",
			cwd: tree,
			grants: { read: [], write: [join(bare, "worktrees")] },
		};

		expect(
			writesOnRoom(place, [bare], work),
			"no git folder of a tree there",
		).not.toContain(join(bare, "worktrees", "mine"));
	});
});
