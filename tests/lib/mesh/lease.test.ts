import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installHost } from "../../../lib/core/session/index.ts";
import {
	awaitedSessions,
	carryLeases,
	changeOf,
	changeSubject,
	changesOf,
	claimsCheckout,
	createBoard,
	holdingFrom,
	type Lease,
	leaseEventFrom,
	othersIn,
	othersOn,
	ownLeases,
	RUN_KINDS,
} from "../../../lib/mesh/lease.ts";
import { discardsWork, rewriteIn } from "../../../lib/mesh/rewrite.ts";
import { senderOf } from "../../../lib/mesh/transport.ts";

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-lease-"));
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
});

const at = Date.parse("2026-10-22T05:00:00Z");
const minutes = (count: number) => count * 60 * 1000;

function lease(over: Partial<Lease> = {}): Lease {
	return {
		kind: "change",
		subject: "widget:src/a.ts",
		since: new Date(at).toISOString(),
		until: new Date(at + minutes(10)).toISOString(),
		...over,
	};
}

describe("the board", () => {
	it("keeps each peer's leases in a file of its own, gone when it holds none", () => {
		const board = createBoard(join(root, "leases"));

		board.hold({ session: "one", leases: [lease()] });
		board.hold({ session: "two/x", leases: [lease({ kind: "hold" })] });

		expect(board.of("one")?.leases).toEqual([lease()]);
		expect(board.all().map(({ session }) => session)).toEqual(["one", "two/x"]);
		board.hold({ session: "one", leases: [] });
		const emptied = join(root, "leases", "one.json");
		expect(existsSync(emptied), `${emptied} is gone`).toBe(false);
		expect(board.all().map(({ session }) => session)).toEqual(["two/x"]);
	});

	it("carries a peer's leases to the session it carries on in", () => {
		const board = createBoard(join(root, "leases"));
		const held = lease({ kind: "hold", subject: "1-a" });
		const waited = lease({ kind: "wait", subject: "2-b" });
		board.hold({ session: "old", leases: [held] });
		board.hold({ session: "new", leases: [waited] });

		carryLeases(board, "old", "new");

		expect(board.of("new")?.leases).toEqual([waited, held]);
		expect(board.of("old")).toBeUndefined();
		carryLeases(board, "new", "new");
		expect(board.of("new")?.leases).toEqual([waited, held]);
	});

	it("reads as empty before any peer has written to it", () => {
		expect(createBoard(join(root, "nowhere")).all()).toEqual([]);
	});
});

describe("the board on a host", () => {
	let uninstall: (() => void) | undefined;

	beforeEach(() => {
		uninstall = installHost({
			kind: "pi-durable",
			key: "board-host",
			owner: { pid: 101, startedAt: 1000, bootId: "boot", startTicks: 10 },
			holds: () => "idle",
			env: () => {
				throw new Error("Board tests do not consume host env");
			},
			hints: () => ({}),
			close: () => {},
			stamp: () => {},
		});
	});

	afterEach(() => {
		uninstall?.();
	});

	it("holds off the thread, answering with what waits until it lands", async () => {
		const dir = join(root, "leases");
		const board = createBoard(dir);
		board.hold({ session: "two", leases: [lease({ kind: "hold" })] });
		await vi.waitFor(() => {
			expect(existsSync(join(dir, "two.json")), "two's landed").toBe(true);
		});

		board.hold({ session: "one", leases: [lease()] });
		board.hold({ session: "two", leases: [] });
		expect(existsSync(join(dir, "one.json")), "not on the holder's turn").toBe(
			false,
		);
		expect(board.of("one")?.leases, "its own hold").toEqual([lease()]);
		expect(board.of("two"), "its own release").toBeUndefined();
		expect(
			board.all().map(({ session }) => session),
			"every hold as asked",
		).toEqual(["one"]);

		await vi.waitFor(() => {
			expect(existsSync(join(dir, "two.json")), "released off the thread").toBe(
				false,
			);
			expect(existsSync(join(dir, "one.json")), "held off the thread").toBe(
				true,
			);
		});
		expect(createBoard(dir).of("one")?.leases).toEqual([lease()]);
	});

	it("settles what waits on the thread, as a conversation ends", () => {
		const dir = join(root, "leases");
		const board = createBoard(dir);
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "two.json"),
			JSON.stringify({ session: "two", leases: [lease()] }),
		);

		board.hold({ session: "one", leases: [lease()] });
		board.hold({ session: "two", leases: [] });
		board.settle();

		expect(existsSync(join(dir, "one.json")), "held at once").toBe(true);
		expect(existsSync(join(dir, "two.json")), "released at once").toBe(false);
	});

	it("says a hold that couldn't land once", async () => {
		const failed = vi.fn();
		// A file where its folder should be, so no write can land there.
		const dir = join(root, "not-a-folder");
		writeFileSync(dir, "");

		const board = createBoard(dir, { failed });
		board.hold({ session: "one", leases: [lease()] });

		await vi.waitFor(() => {
			expect(failed, "said").toHaveBeenCalledTimes(1);
		});
		expect(failed).toHaveBeenCalledWith(
			join(dir, "one.json"),
			expect.any(Error),
		);

		// Once it can land it does, and nothing is left trying.
		rmSync(dir);
		board.settle();
		expect(existsSync(join(dir, "one.json")), "landed at the settle").toBe(
			true,
		);
	});

	it("answers with what is on its way before its folder is made", () => {
		const dir = join(root, "leases");
		const board = createBoard(dir, { write: () => new Promise(() => {}) });

		board.hold({ session: "one", leases: [lease()] });

		expect(board.all().map(({ session }) => session)).toEqual(["one"]);
	});

	it("leaves a lapsed hold whose renewal is on its way", () => {
		const dir = join(root, "leases");
		mkdirSync(dir, { recursive: true });
		const lapsed = lease({
			since: new Date(Date.now() - 120_000).toISOString(),
			until: new Date(Date.now() - 60_000).toISOString(),
		});
		writeFileSync(
			join(dir, "one.json"),
			JSON.stringify({ session: "one", leases: [lapsed] }),
		);
		const board = createBoard(dir, { write: () => new Promise(() => {}) });

		board.hold({ session: "one", leases: [lease()] });
		board.expire(Date.now());

		expect(existsSync(join(dir, "one.json")), "its file stays").toBe(true);
	});
});

describe("a holding as read", () => {
	it("keeps only the leases that read", () => {
		expect(
			holdingFrom({
				session: "one",
				leases: [
					lease({ why: "a test" }),
					{ ...lease(), kind: "lock" },
					{ ...lease(), until: 5 },
					"x",
				],
			}),
		).toEqual({ session: "one", leases: [lease({ why: "a test" })] });
	});

	it("keeps the peer a hand claimed it for", () => {
		expect(
			holdingFrom({ session: "me.hand.1", leases: [], handOf: "me" }),
		).toEqual({ session: "me.hand.1", leases: [], handOf: "me" });
		expect(
			holdingFrom({ session: "me.hand.1", leases: [], handOf: "" }),
		).toEqual({ session: "me.hand.1", leases: [] });
	});

	it("is nothing without a session and its leases", () => {
		expect(holdingFrom({ leases: [] })).toBeUndefined();
		expect(holdingFrom({ session: "one" })).toBeUndefined();
		expect(holdingFrom(null)).toBeUndefined();
	});
});

describe("who the live peers wait on", () => {
	it("is the sender of a hold a live peer is parked on, and its hands", () => {
		const wait = (subject: string, over: Partial<Lease> = {}) =>
			lease({ kind: "wait", subject, ...over });
		const board = [
			{ session: "waiter", leases: [wait("1792698000000-P9R1KI-5402-aaaa")] },
			// Gone from the census, so whatever it waits on no longer counts.
			{ session: "ended", leases: [wait("1792698000000-WCJQSG-7-bbbb")] },
			{
				session: "lapsed",
				leases: [
					wait("1792698000000-2HN63P-8-cccc", {
						until: new Date(at).toISOString(),
					}),
				],
			},
			{ session: "hand", handOf: "holder", leases: [lease()] },
		];
		const present = [
			{ session: "waiter", addresses: ["LUQ49E"] },
			{ session: "lapsed", addresses: ["X7FXPL"] },
			{ session: "holder", addresses: ["P9R1KI", "26502274"] },
			{ session: "launcher", addresses: ["WCJQSG"] },
			{ session: "stick", addresses: ["2HN63P"] },
		];

		expect([...awaitedSessions(board, present, at)].sort()).toEqual([
			"hand",
			"holder",
		]);
		expect(senderOf("1792698000000-P9R1KI-5402-aaaa")).toBe("P9R1KI");
		expect(senderOf("not-a-stamp")).toBeUndefined();
	});
});

describe("what a peer is changing now", () => {
	it("is its standing change leases, latest first, each once and at most twelve", () => {
		const older = lease({ subject: "widget:src/old.ts" });
		const later = (subject: string, plus: number) =>
			lease({ subject, since: new Date(at + minutes(plus)).toISOString() });
		const leases = [
			older,
			later("widget:src/new.ts", 2),
			later("widget:src/old.ts", 1),
			lease({ kind: "answer", subject: "1-WCJQSG-1-aaaa" }),
			lease({
				subject: "widget:src/lapsed.ts",
				until: new Date(at).toISOString(),
			}),
		];

		expect(changesOf(leases, at)).toEqual([
			"widget:src/new.ts",
			"widget:src/old.ts",
		]);
		const many = Array.from({ length: 15 }, (_, one) =>
			later(`widget:src/${one}.ts`, one),
		);
		expect(changesOf(many, at)).toHaveLength(12);
		expect(changesOf(many, at)[0]).toBe("widget:src/14.ts");
	});
});

describe("others on a subject", () => {
	it("are the other peers' current leases of that kind on it", () => {
		const board = [
			{ session: "me", leases: [lease()] },
			{
				session: "them",
				leases: [
					lease(),
					lease({ kind: "answer" }),
					lease({ subject: "widget:src/b.ts" }),
				],
			},
			{
				session: "lapsed",
				leases: [lease({ until: new Date(at - 1).toISOString() })],
			},
		];

		expect(othersOn(board, "me", "change", "widget:src/a.ts", at)).toEqual([
			{ session: "them", lease: lease() },
		]);
	});

	it("count a hand's leases as its peer's, and never a peer's own hands or the peer a hand works for", () => {
		const board = [
			{ session: "me", leases: [lease()] },
			{ session: "me.hand.1", handOf: "me", leases: [lease()] },
			{ session: "them.hand.2", handOf: "them", leases: [lease()] },
		];

		expect(othersOn(board, "me", "change", "widget:src/a.ts", at)).toEqual([
			{ session: "them", lease: lease() },
		]);
		// A hand leases as its peer, so neither its peer nor itself is other.
		expect(othersOn(board, "them", "change", "widget:src/a.ts", at)).toEqual([
			{ session: "me", lease: lease() },
			{ session: "me", lease: lease() },
		]);
	});
});

describe("a change's subject", () => {
	it("is alike in two worktrees of one repository", () => {
		const main = join(root, "main");
		mkdirSync(join(main, ".git", "worktrees", "other"), { recursive: true });
		writeFileSync(
			join(main, ".git", "config"),
			'[remote "origin"]\n\turl = git@github.com:someone/widget.git\n',
		);
		writeFileSync(
			join(main, ".git", "worktrees", "other", "commondir"),
			"../..\n",
		);
		const other = join(root, "other");
		mkdirSync(join(other, "src"), { recursive: true });
		writeFileSync(
			join(other, ".git"),
			`gitdir: ${join(main, ".git", "worktrees", "other")}\n`,
		);
		mkdirSync(join(main, "src"), { recursive: true });

		const here = changeSubject("src/a.ts", main);
		const there = changeSubject(join(other, "src", "a.ts"), root);

		expect(here).toMatch(/widget:src\/a\.ts$/);
		expect(there).toBe(here);
	});

	it("is the absolute path outside any checkout", () => {
		expect(changeSubject("notes.md", root)).toBe(join(root, "notes.md"));
	});

	it("says which checkout it is in, and the board keeps that", () => {
		const main = checkout("main");
		mkdirSync(join(main, "src"));
		const board = createBoard(join(root, "leases"));
		const change = changeOf("src/a.ts", main);
		const own = ownLeases(board, "me", at);
		own.take("change", change.subject, minutes(10), undefined, at, main);

		expect(change.checkout).toBe(main);
		expect(changeOf("notes.md", root).checkout).toBeUndefined();
		expect(board.of("me")?.leases[0]?.checkout).toBe(main);
	});
});

function checkout(name: string): string {
	const path = join(root, name);
	mkdirSync(join(path, ".git"), { recursive: true });
	return path;
}

describe("a command that rewrites a checkout", () => {
	it("is a git command that changes the files, where it runs", () => {
		const main = checkout("main");
		const other = checkout("other");

		expect(rewriteIn("git checkout main", main)).toEqual({
			checkout: main,
			command: "git checkout main",
			catchesUp: false,
			discards: false,
			keptFirst: false,
		});
		expect(rewriteIn(`cd ${other} && git reset --hard HEAD~1`, main)).toEqual({
			checkout: other,
			command: "git reset --hard HEAD~1",
			catchesUp: false,
			discards: true,
			keptFirst: false,
		});
		expect(rewriteIn(`git -C ${other} stash`, main)?.checkout).toBe(other);
		expect(rewriteIn("git pull -q --ff-only origin main", main)).toEqual({
			checkout: main,
			command: "git pull -q --ff-only origin main",
			catchesUp: true,
			discards: false,
			keptFirst: false,
		});
		for (const run of [
			"switch fix",
			"checkout -b fix origin/main",
			"stash pop",
			"rebase origin/main",
			"pull --ff-only",
			"clean -fd",
			"restore src",
			"-c core.pager=cat merge fix",
		]) {
			expect(rewriteIn(`git ${run}`, main)?.checkout).toBe(main);
		}
	});

	it("says a later command on the line throws work away, where the first does not", () => {
		const main = checkout("main");

		expect(rewriteIn("git checkout main; git reset --hard", main)).toEqual({
			checkout: main,
			command: "git checkout main",
			catchesUp: false,
			discards: true,
			keptFirst: false,
		});
	});

	it.each([
		["with no force, which git refuses", ["-d"], false],
		["that only lists", ["-n", "-f"], false],
		["forced", ["-fd"], true],
	] as const)("reads a clean %s", (_what, args, discards) => {
		expect(discardsWork("clean", args, checkout("main"))).toBe(discards);
	});

	it("says where the history guard's step goes before one, keeping that work first", () => {
		const main = checkout("main");
		const step = "bash '/pkg/extensions/history-guardian/aside.sh'";
		const kept = (command: string) => rewriteIn(command, main)?.keptFirst;

		expect(
			kept(`${step} git restore a.ts && git restore a.ts`),
			"the step for these words",
		).toBe(true);
		expect(
			kept(`${step} git reset --hard 'HEAD~1' && git reset --hard 'HEAD~1'`),
			"words in quotes",
		).toBe(true);
		for (const after of ["2>&1", "> out.txt", "&> out.txt", "# as asked"]) {
			expect(
				kept(`${step} git restore a.ts && git restore a.ts ${after}`),
				`the command followed by ${after}`,
			).toBe(true);
		}
		expect(
			kept(`${step} git restore a.ts && git restore a.ts b.ts`),
			"a step that names fewer words",
		).toBe(false);
		expect(
			kept(`${step} git restore a.ts && git restore a.tsx`),
			"a step for a word this one only starts with",
		).toBe(false);
		expect(
			kept(
				"bash '/pkg/extensions/history-guardian/aside.sh.bak' git restore a.ts && git restore a.ts",
			),
			"a script named past the guard's",
		).toBe(false);
		expect(kept("git restore a.ts"), "no step").toBe(false);
		expect(
			kept(
				`${step} git restore a.ts && git restore a.ts; git checkout -- b.ts`,
			),
			"a later one on the line that throws work away with no step",
		).toBe(false);
		expect(
			kept(
				`${step} git restore a.ts && git restore a.ts && ${step} git checkout -- b.ts && git checkout -- b.ts`,
			),
			"each on the line with its own step",
		).toBe(true);
		expect(
			kept(`${step} git restore a.ts && git restore a.ts; git checkout main`),
			"a later one that throws nothing away",
		).toBe(true);
		expect(
			kept(`${step} git restore b.ts && git restore a.ts`),
			"a step for another command",
		).toBe(false);
		expect(
			kept("bash '/tmp/other.sh' git restore a.ts && git restore a.ts"),
			"a script that is not the guard's",
		).toBe(false);
		expect(
			kept(`${step} git restore a.ts; git restore a.ts`),
			"run whether or not the step ended well",
		).toBe(false);
	});

	it("says which of them throw away work nobody committed", () => {
		const main = checkout("main");
		writeFileSync(join(main, "a.ts"), "");
		const discards = (run: string) => rewriteIn(`git ${run}`, main)?.discards;

		for (const run of [
			"restore a.ts",
			"restore --staged --worktree a.ts",
			"checkout -- a.ts",
			// A file removed from the folder, which the checkout writes again.
			"checkout -- gone.ts",
			"checkout a.ts",
			"checkout main a.ts",
			"checkout .",
			"checkout -f main",
			"checkout 'a b.ts'",
			"checkout $FILE",
			"checkout *.ts",
			"switch -f main",
			"switch --discard-changes main",
			"reset --merge",
			"reset --hard",
			"clean -fd",
		]) {
			expect(discards(run), run).toBe(true);
		}
		for (const run of [
			"restore --staged a.ts",
			"checkout main",
			"checkout -B fix origin/main",
			"checkout -b a.ts origin/main",
			"switch main",
			"stash",
			"rebase main",
			"merge fix",
			"pull",
			"reset --keep HEAD~1",
			"cherry-pick abc1234",
		]) {
			expect(discards(run), run).toBe(false);
		}
	});

	it("is nothing for git that leaves the files as they are, or outside a checkout", () => {
		const main = checkout("main");

		for (const run of [
			"status",
			"checkout -b fix",
			"switch -c fix",
			"reset HEAD~1",
			"stash list",
			"clean -n",
			"clean -fn",
			"commit -m wip",
			"push",
		]) {
			expect(rewriteIn(`git ${run}`, main)).toBeUndefined();
		}
		expect(rewriteIn('echo "git checkout main"', main)).toBeUndefined();
		expect(rewriteIn("git checkout main", root)).toBeUndefined();
	});

	it("is nothing where the shell names the folder, not the session's checkout", () => {
		const main = checkout("main");
		const other = checkout("other");

		for (const command of [
			"cd $C && git rebase -q -i --autosquash origin/main",
			'cd "$C" && git rebase origin/main',
			`cd "${other}" && git rebase origin/main`,
			"cd $(git rev-parse --show-toplevel) && git stash",
			"cd - && git checkout main",
			"cd $C && cd src && git reset --hard",
			"git -C $C rebase origin/main",
			'git -C "$C" rebase origin/main',
		]) {
			expect(rewriteIn(command, main), command).toBeUndefined();
		}
		expect(
			rewriteIn(`cd $C && cd ${other} && git rebase origin/main`, main)
				?.checkout,
		).toBe(other);
	});
});

describe("other peers in a checkout", () => {
	it("are those changing files or all of it there, not in another worktree", () => {
		const here = { checkout: "/src/widget" };
		const file = lease(here);
		const whole = lease({ subject: "/src/widget", ...here });
		const board = [
			{ session: "me", leases: [lease(here)] },
			{ session: "two", leases: [file, lease({ kind: "answer", ...here })] },
			{ session: "two.hand", handOf: "two", leases: [whole] },
			{ session: "three", leases: [lease({ checkout: "/src/widget-2" })] },
			{
				session: "four",
				leases: [lease({ ...here, until: new Date(at).toISOString() })],
			},
		];

		expect(othersIn(board, "me", "/src/widget", at)).toEqual([
			{ session: "two", lease: file },
			{ session: "two", lease: whole },
		]);
		expect(
			claimsCheckout(whole),
			"a lease on the whole checkout claims it",
		).toBe(true);
		expect(
			claimsCheckout(file),
			"a lease on one file does not claim the checkout",
		).toBe(false);
		expect(holdingFrom(board[2])?.leases).toEqual([whole]);
	});
});

describe("a peer's own leases", () => {
	it("keep what outlives a run, and drop what a run took or what lapsed", () => {
		const board = createBoard(join(root, "leases"));
		board.hold({
			session: "me",
			leases: [
				lease({ kind: "hold", subject: "kept" }),
				lease({ kind: "change" }),
				lease({ kind: "answer", subject: "asked" }),
				lease({
					kind: "wait",
					subject: "lapsed",
					until: new Date(at - 1).toISOString(),
				}),
			],
		});

		const own = ownLeases(board, "me", at);

		expect(own.leases.map(({ subject }) => subject)).toEqual(["kept"]);
		expect(board.of("me")?.leases.map(({ subject }) => subject)).toEqual([
			"kept",
		]);
	});

	it("are written again only when renewing moves their end a minute or more", () => {
		const dir = join(root, "leases");
		const own = ownLeases(createBoard(dir), "me", at);
		const file = join(dir, "me.json");

		const taken = own.take("change", "x", minutes(10), undefined, at);
		const written = readFileSync(file, "utf8");
		const kept = own.take("change", "x", minutes(10), undefined, at + 59_000);
		expect(kept).toBe(taken);
		expect(readFileSync(file, "utf8")).toBe(written);

		const renewed = own.take(
			"change",
			"x",
			minutes(10),
			undefined,
			at + 60_000,
		);
		expect(renewed.since).toBe(taken.since);
		expect(renewed.until).toBe(new Date(at + minutes(11)).toISOString());
		expect(readFileSync(file, "utf8")).not.toBe(written);
	});

	it("are given up one at a time, or a run's all at once", () => {
		const board = createBoard(join(root, "leases"));
		const own = ownLeases(board, "me", at);
		own.take("change", "x", minutes(10), undefined, at);
		own.take("answer", "q", minutes(10), undefined, at);
		own.take("hold", "h", minutes(10), "builds", at);

		expect(own.release("hold", "h")?.why).toBe("builds");
		expect(own.release("hold", "h")).toBeUndefined();
		expect(own.held("change", "x", at)).toBeDefined();
		own.releaseAll(RUN_KINDS);
		expect(own.leases).toEqual([]);
		expect(board.of("me")).toBeUndefined();
	});

	it("name the peer a hand takes them for", () => {
		const dir = join(root, "leases");
		const own = ownLeases(createBoard(dir), "me.hand.1", at, "me");

		own.take("heavy", "nix", minutes(10), undefined, at);

		expect(createBoard(dir).of("me.hand.1")?.handOf).toBe("me");
	});

	it("are not held past their end", () => {
		const own = ownLeases(createBoard(join(root, "leases")), "me", at);
		own.take("hold", "h", minutes(1), undefined, at);

		expect(own.held("hold", "h", at + minutes(1))).toBeUndefined();
	});
});

describe("the lease event", () => {
	it("takes or releases heavy work by its subject", () => {
		expect(
			leaseEventFrom({ take: { subject: " qemu ", why: "vm test", ms: 5 } }),
		).toEqual({ take: { subject: "qemu", why: "vm test", ms: 5 } });
		expect(leaseEventFrom({ take: { subject: "qemu", ms: -1 } })).toEqual({
			take: { subject: "qemu" },
		});
		expect(leaseEventFrom({ release: "qemu" })).toEqual({ release: "qemu" });
		expect(
			leaseEventFrom({ take: { subject: "background j1: ls", quiet: true } }),
			"a quiet take stays quiet",
		).toEqual({ take: { subject: "background j1: ls", quiet: true } });
		expect(
			leaseEventFrom({ take: { subject: "qemu", quiet: "yes" } }),
			"and only a true one is",
		).toEqual({ take: { subject: "qemu" } });
	});

	it("is nothing without a subject", () => {
		expect(leaseEventFrom({ take: { subject: "" } })).toBeUndefined();
		expect(leaseEventFrom({ release: " " })).toBeUndefined();
		expect(leaseEventFrom({ take: "qemu" })).toBeUndefined();
		expect(leaseEventFrom("qemu")).toBeUndefined();
	});
});
