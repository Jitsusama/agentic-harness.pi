/** Two conversations in one host each name only themselves on the trees they cut. */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
	forgetTreeBroker,
	treeBroker,
	treesHeldBySession,
} from "../../../extensions/work-integration/broker.ts";
import {
	installHost,
	releaseSession,
	withSession,
} from "../../../lib/core/session/index.ts";
import {
	registerTreeProvider,
	type TreeProvider,
	unregisterTreeProvider,
} from "../../../lib/core/work/index.ts";
import { recordedTrees } from "../../../lib/internal/work-records.ts";
import { sessionHost } from "../../support/session-host.ts";

const REPO = "test:elsewhere/hosted";

let root: string;
let removeHost: () => void;

/** A provider cutting a real, empty git checkout per purpose. */
const CUTTING: TreeProvider = {
	id: "hosted-cutting",
	specificity: 1_000,
	appliesTo: (repo) => repo.key === REPO,
	ensure: async (request) => {
		const path = join(root, "cut", request.purpose);
		mkdirSync(path, { recursive: true });
		execFileSync("git", ["init", "-q", path]);
		return { path };
	},
	release: async () => {},
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "hosted-broker-"));
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	const { host } = sessionHost({ pid: process.pid, startedAt: Date.now() });
	removeHost = installHost(host);
	registerTreeProvider(CUTTING);
});
afterEach(() => {
	unregisterTreeProvider(CUTTING.id);
	removeHost();
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

it("records A's tree under A even after B started last", async () => {
	await withSession("a", () => treesHeldBySession("a", undefined));
	await withSession("b", () => treesHeldBySession("b", undefined));

	const cut = (purpose: string) =>
		treeBroker().ensure({
			intent: "worktree",
			repo: { key: REPO },
			purpose,
			branch: purpose,
		});
	await withSession("a", () => cut("of-a"));
	await withSession("b", () => cut("of-b"));

	const byPath = new Map(
		recordedTrees().map((tree) => [tree.path, tree.sessions]),
	);
	expect(byPath.get(join(root, "cut", "of-a"))).toEqual(["a"]);
	expect(byPath.get(join(root, "cut", "of-b"))).toEqual(["b"]);
});

it("keeps B's broker when A starts again", async () => {
	const b = withSession("b", () => treeBroker());
	const a = withSession("a", () => treeBroker());
	expect(a, "each conversation has its own broker").not.toBe(b);

	forgetTreeBroker("a");
	expect(
		withSession("b", () => treeBroker()),
		"forgetting A's broker leaves B's cached",
	).toBe(b);
	expect(withSession("a", () => treeBroker())).not.toBe(a);
});

it("counts A's asks through A's broker made anew, and apart from B's", async () => {
	await withSession("a", () => treesHeldBySession("a", undefined));
	await withSession("b", () => treesHeldBySession("b", undefined));
	const asked = {
		intent: "worktree" as const,
		repo: { key: REPO },
		purpose: "counted",
		branch: "counted",
	};
	const older = withSession("a", () => treeBroker());
	const held = await withSession("a", () => older.ensure(asked));

	forgetTreeBroker("a");
	const newer = withSession("a", () => treeBroker());
	await withSession("a", () => newer.ensure(asked));

	expect(newer, "A's broker was made anew").not.toBe(older);
	expect(
		older.asks(held.path),
		"the older broker sees what the newer was asked",
	).toMatchObject({ answered: 2, cut: true });
	expect(
		withSession("b", () => treeBroker()).asks(held.path).answered,
		"B counts none of A's asks",
	).toBe(0);
});

it("gives a tree back through the broker of a conversation that stands", async () => {
	await withSession("a", () => treesHeldBySession("a", undefined));
	const broker = withSession("a", () => treeBroker());
	const held = await withSession("a", () =>
		broker.ensure({
			intent: "worktree",
			repo: { key: REPO },
			purpose: "stands",
			branch: "stands",
		}),
	);
	const made = broker.asks(held.path);

	const outcome = await withSession("a", () =>
		broker.releaseIfOnly(held.path, { life: made.life, asks: made.answered }),
	);

	expect(outcome, "the give-back's outcome").not.toBe(undefined);
	expect(
		recordedTrees().some((tree) => tree.path === held.path),
		"the tree is still on the record",
	).toBe(false);
});

it("gives nothing back through the broker of a conversation the host let go", async () => {
	// A host frees a conversation's state at a stop or a park, while a
	// round handed to a job runs on with the broker it was given. The
	// conversation started again counts its asks apart, so the older
	// count can't see that the newer life took the tree up.
	await withSession("a", () => treesHeldBySession("a", undefined));
	const asked = {
		intent: "worktree" as const,
		repo: { key: REPO },
		purpose: "let-go",
		branch: "let-go",
	};
	const older = withSession("a", () => treeBroker());
	const held = await withSession("a", () => older.ensure(asked));
	const made = older.asks(held.path);

	releaseSession("a");
	await withSession("a", () => treesHeldBySession("a", undefined));
	const newer = withSession("a", () => treeBroker());
	const again = await withSession("a", () => newer.ensure(asked));
	// The job's call carries on in the conversation it was made in.
	const outcome = await withSession("a", () =>
		older.releaseIfOnly(held.path, {
			life: made.life,
			asks: made.answered,
		}),
	);

	expect(newer, "the conversation's broker was made anew").not.toBe(older);
	expect(again.path, "the newer life took up the same tree").toBe(held.path);
	expect(outcome, "the older life's give-back").toBe(undefined);
	expect(
		recordedTrees().some((tree) => tree.path === held.path),
		"the tree the newer life reads is still on the record",
	).toBe(true);
});
