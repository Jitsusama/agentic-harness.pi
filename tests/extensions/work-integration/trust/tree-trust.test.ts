/**
 * How a pi answers its folder's trust in a tree an agent cut: yes
 * without asking, as ever, but for one whose .pi holds code, which a
 * plain pi would run outside the fence; that one loads nothing of its
 * folder's own, and says so once.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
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
		asked: (cwd: string) =>
			handler("project_trust")({ type: "project_trust", cwd }, { cwd, ui }),
		/** A session starting in `cwd`, at a screen or with none. */
		started: (cwd: string, hasUI = true) =>
			handler("session_start")({ reason: "startup" }, { cwd, hasUI, ui }),
	};
}

/** A plain pi, in a tree an agent cut. */
const inCutTree: TreeTrustFacts = { cut: () => true, hosted: () => false };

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
		const pi = registered({ cut: () => false, hosted: () => false });

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([]);
	});

	// The host pins a folder's code by its contents and asks the person
	// about what is new, so a no here would take a tree's allowed code
	// from every hosted conversation in it.
	it("answers yes in a host, which pins the code itself", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({ cut: () => true, hosted: () => true });

		expect(await pi.asked(tree)).toEqual({ trusted: "yes", remember: false });
		expect(pi.said).toEqual([]);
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

	it("is told nothing where its folder was trusted", async () => {
		const pi = registered(inCutTree);
		await pi.asked(tree);

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});

	it("is told nothing in a host", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({ cut: () => true, hosted: () => true });
		await pi.asked(tree);

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});
});
