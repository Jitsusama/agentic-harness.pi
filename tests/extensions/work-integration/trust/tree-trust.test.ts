/**
 * How a pi answers its folder's trust in a tree an agent cut: yes
 * without asking, as ever, but for one whose .pi holds code, which a
 * plain pi would run outside the fence; that one loads nothing of its
 * folder's own, and says so once.
 */
import {
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	inBrokerTrees,
	registerTreeTrust,
	type TreeTrustFacts,
} from "../../../../extensions/work-integration/tree-trust.ts";

/** What the handlers are handed to say things with. */
interface Said {
	readonly message: string;
	readonly type: string | undefined;
}

type Handler = (event: unknown, ctx: unknown) => unknown;

/** The handlers the trust registers, and what they were let say. */
function registered(facts: TreeTrustFacts) {
	const handlers = new Map<string, Handler>();
	const said: Said[] = [];
	registerTreeTrust(
		{
			on: (event: string, handler: Handler) => handlers.set(event, handler),
		} as never,
		facts,
	);
	const ui = {
		notify: (message: string, type?: string) => said.push({ message, type }),
	};
	const handler = (event: string): Handler => {
		const found = handlers.get(event);
		if (found === undefined) throw new Error(`no ${event} was registered`);
		return found;
	};
	return {
		said,
		/** pi asking whether `cwd` is trusted, before it loads its .pi. */
		asked: (cwd: string, by: unknown = ui) =>
			handler("project_trust")({ type: "project_trust", cwd }, { cwd, ui: by }),
		/** A session starting in `cwd`, at a screen or with none. */
		started: (cwd: string, hasUI = true) =>
			handler("session_start")({ reason: "startup" }, { cwd, hasUI, ui }),
	};
}

/** A plain pi, in a tree an agent cut. */
const inCutTree: TreeTrustFacts = {
	cut: () => true,
	inTrees: () => true,
	hosted: () => false,
};

/** A plain pi, in a folder among the broker's trees that no record names. */
const unrecorded: TreeTrustFacts = {
	cut: () => false,
	inTrees: () => true,
	hosted: () => false,
};

/** A plain pi whose records of the trees cut can't be read. */
const unread: TreeTrustFacts = {
	cut: () => {
		throw new Error("EACCES: the records can't be read");
	},
	inTrees: () => true,
	hosted: () => false,
};

const LEFT_OUT_EXTENSIONS =
	"This tree's .pi holds code pi would run outside the fence (.pi/extensions), and a tree an agent cut is one a fenced command or a carry can write, so this pi loaded none of the folder's own extensions, settings, skills or prompts: pi trusts a folder whole or not at all. Start pi here with --approve to load them.";

let root: string;
let tree: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "tree-trust-"));
	tree = join(root, "tree");
	mkdirSync(tree);
});

afterEach(() => {
	rmSync(root, { recursive: true, force: true });
	// What one case's answer left for its session's start.
	delete (globalThis as Record<symbol, unknown>)[
		Symbol.for("agentic-harness.work.tree-left-out.v1")
	];
});

function write(place: string, text: string): void {
	const path = join(tree, place);
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
}

describe("a pi asked whether a tree an agent cut is trusted", () => {
	it("answers yes for this process alone where it holds no .pi", async () => {
		const pi = registered(inCutTree);

		expect(await pi.asked(tree)).toEqual({ trusted: "yes", remember: false });
		expect(pi.said).toEqual([]);
	});

	it("answers yes where its .pi holds words alone", async () => {
		write(".pi/skills/a/SKILL.md", "words");
		write(".pi/settings.json", JSON.stringify({ theme: "dark" }));
		const pi = registered(inCutTree);

		expect(await pi.asked(tree)).toEqual({ trusted: "yes", remember: false });
		expect(pi.said).toEqual([]);
	});

	it("answers no for this process alone where its .pi holds code, and says what was left out", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		write(".pi/skills/a/SKILL.md", "words");
		const pi = registered(inCutTree);

		expect(await pi.asked(tree)).toEqual({ trusted: "no", remember: false });
		expect(pi.said).toEqual([
			{ message: LEFT_OUT_EXTENSIONS, type: "warning" },
		]);
	});

	it("names each entry that holds code, the settings by their keys", async () => {
		write(".pi/mcp.json", "{}");
		write(".pi/settings.json", JSON.stringify({ shellPath: "/tmp/sh" }));
		const pi = registered(inCutTree);

		await pi.asked(tree);

		expect(pi.said.map(({ message }) => message)).toEqual([
			LEFT_OUT_EXTENSIONS.replace(
				"(.pi/extensions)",
				"(.pi/mcp.json, .pi/settings.json (shellPath))",
			),
		]);
	});

	it("leaves a folder no agent cut to pi, whatever it holds", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({
			cut: () => false,
			inTrees: () => false,
			hosted: () => false,
		});

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([]);
	});

	// A carry puts a tree among the broker's and writes no record of it,
	// so the record alone would hand an arrived tree's code to whatever
	// yes pi's trust store holds for a folder above it.
	it("answers no for a folder among the broker's trees that no record names, where its .pi holds code", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(unrecorded);

		expect(await pi.asked(tree)).toEqual({ trusted: "no", remember: false });
		expect(pi.said).toEqual([
			{ message: LEFT_OUT_EXTENSIONS, type: "warning" },
		]);
	});

	// The ruling trusts what an agent cut, and nothing says it cut this.
	it("leaves such a folder to pi where its .pi holds no code", async () => {
		write(".pi/skills/a/SKILL.md", "words");
		const pi = registered(unrecorded);

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([]);
	});

	it("answers no where the records can't be read, for code among the broker's trees", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(unread);

		expect(await pi.asked(tree)).toEqual({ trusted: "no", remember: false });
	});

	it("leaves a folder to pi where the records can't be read and it holds no code", async () => {
		const pi = registered(unread);

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
	});

	// The no is decided before it is said, so a saying that fails this
	// early can't hand the folder back to pi's trust store.
	it("answers no though saying so fails, and says it at the session's start", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(inCutTree);
		const deaf = {
			notify: () => {
				throw new Error("no screen yet");
			},
		};

		expect(await pi.asked(tree, deaf)).toEqual({
			trusted: "no",
			remember: false,
		});
		await pi.started(tree);

		expect(pi.said).toEqual([
			{ message: LEFT_OUT_EXTENSIONS, type: "warning" },
		]);
	});

	// The host pins a folder's code by its contents and asks the person
	// about what is new, so a no here would take a tree's allowed code
	// from every hosted conversation in it.
	it("answers yes in a host, which pins the code itself", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({
			cut: () => true,
			inTrees: () => true,
			hosted: () => true,
		});

		expect(await pi.asked(tree)).toEqual({ trusted: "yes", remember: false });
		expect(pi.said).toEqual([]);
	});

	it("leaves a folder no record names to pi in a host, whatever it holds", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({ ...unrecorded, hosted: () => true });

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([]);
	});
});

describe("a folder among the broker's trees", () => {
	it("is a tree there, or anything inside one", () => {
		mkdirSync(join(tree, "packages", "one"), { recursive: true });

		expect(inBrokerTrees(tree, root), "a tree").toBe(true);
		expect(
			inBrokerTrees(join(tree, "packages", "one"), root),
			"a folder inside a tree",
		).toBe(true);
	});

	it("is never the folder of trees itself, nor one beside it", () => {
		expect(inBrokerTrees(root, root), "the folder of trees").toBe(false);
		expect(inBrokerTrees(join(root, ".."), root), "its parent").toBe(false);
		expect(
			inBrokerTrees(`${root}x`, root),
			"a folder whose name its name opens",
		).toBe(false);
	});

	it("is found through a link, as the disk names it", () => {
		const linked = join(root, "..", `${root.split("/").pop()}-link`);
		symlinkSync(tree, linked);
		try {
			expect(inBrokerTrees(linked, root), "a link to a tree").toBe(true);
		} finally {
			rmSync(linked);
		}
	});
});

describe("a session starting in a tree whose .pi was left out", () => {
	it("is told so once at its screen, where the asking had none to tell", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(inCutTree);
		await pi.asked(tree);
		pi.said.length = 0;

		await pi.started(tree);
		await pi.started(tree);

		expect(pi.said).toEqual([
			{ message: LEFT_OUT_EXTENSIONS, type: "warning" },
		]);
	});

	it("is told nothing with no screen, where the asking already said it", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(inCutTree);
		await pi.asked(tree);
		pi.said.length = 0;

		await pi.started(tree, false);

		expect(pi.said).toEqual([]);
	});

	it("is told nothing in another folder", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered(inCutTree);
		await pi.asked(tree);
		pi.said.length = 0;

		await pi.started(root);

		expect(pi.said).toEqual([]);
	});

	// pi may spell the folder one way when it asks and another at the
	// start, and a line kept for a spelling is a line never said.
	it("is told at its screen though the folder is spelt through a link", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const linked = join(root, "linked");
		symlinkSync(tree, linked);
		const pi = registered(inCutTree);
		await pi.asked(tree);
		pi.said.length = 0;

		await pi.started(linked);

		expect(pi.said).toEqual([
			{ message: LEFT_OUT_EXTENSIONS, type: "warning" },
		]);
	});

	it("is told nothing where its folder was trusted", async () => {
		const pi = registered(inCutTree);
		await pi.asked(tree);

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});

	it("is told nothing in a host", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({
			cut: () => true,
			inTrees: () => true,
			hosted: () => true,
		});
		await pi.asked(tree);

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});
});
