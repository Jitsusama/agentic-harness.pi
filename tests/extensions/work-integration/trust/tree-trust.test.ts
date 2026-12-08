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
	approving,
	inBrokerTrees,
	piBegan,
	registerTreeTrust,
	type TreeTrustFacts,
} from "../../../../extensions/work-integration/tree-trust.ts";

/** When this file was loaded, which is after its process began. */
const LOADED_AT = Date.now();

/** What the handlers are handed to say things with. */
interface Said {
	readonly message: string;
	readonly type: string | undefined;
}

type Handler = (event: unknown, ctx: unknown) => unknown;

/** Where a tree lies and who runs the pi, the rest left as a plain start in no carried tree. */
type Facts = Pick<TreeTrustFacts, "cut" | "inTrees" | "hosted"> &
	Partial<TreeTrustFacts>;

/** The handlers the trust registers, and what they were let say. */
function registered(facts: Facts) {
	const handlers = new Map<string, Handler>();
	const said: Said[] = [];
	registerTreeTrust(
		{
			on: (event: string, handler: Handler) => handlers.set(event, handler),
		} as never,
		{
			brought: () => undefined,
			approved: () => false,
			began: () => 0,
			lift: () => {},
			...facts,
		},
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
		started: (cwd: string, hasUI = true, reason = "startup") =>
			handler("session_start")({ reason }, { cwd, hasUI, ui }),
	};
}

/** A plain pi, in a tree an agent cut. */
const inCutTree: Facts = {
	cut: () => true,
	inTrees: () => true,
	hosted: () => false,
};

/** A plain pi, in a folder among the broker's trees that no record names. */
const unrecorded: Facts = {
	cut: () => false,
	inTrees: () => true,
	hosted: () => false,
};

/** A plain pi whose records of the trees cut can't be read. */
const unread: Facts = {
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

/** A plain pi, in a checkout under home that no record names. */
const inCheckout = {
	cut: () => false,
	inTrees: () => false,
	hosted: () => false,
};

const LOADED_NONE =
	"pi would run that code outside the fence, so this pi loaded none of the folder's own extensions, settings, skills or prompts: pi trusts a folder whole or not at all. Start pi here with --approve to load them.";

describe("a pi asked whether a tree a carry came to is trusted", () => {
	it("answers no where the carry brought code its .pi still holds, naming the files", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const asked: unknown[] = [];
		const pi = registered({
			...inCheckout,
			brought: (cwd, held) => {
				asked.push([cwd, held]);
				return { files: [".pi/extensions/x.ts", ".pi/mcp.json"] };
			},
		});

		expect(await pi.asked(tree)).toEqual({ trusted: "no", remember: false });
		expect(pi.said).toEqual([
			{
				message: `This tree came here by a carry, which brought .pi code its repository's trunk doesn't hold (.pi/extensions/x.ts, .pi/mcp.json). ${LOADED_NONE}`,
				type: "warning",
			},
		]);
		expect(asked, "asked of the folder and the code it holds").toEqual([
			[tree, [".pi/extensions"]],
		]);
	});

	it("names five of the files and counts the rest", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const files = ["a", "b", "c", "d", "e", "f", "g"].map(
			(name) => `.pi/extensions/${name}.ts`,
		);
		const pi = registered({ ...inCheckout, brought: () => ({ files }) });

		await pi.asked(tree);

		expect(pi.said[0]?.message).toContain(
			"(.pi/extensions/a.ts, .pi/extensions/b.ts, .pi/extensions/c.ts, .pi/extensions/d.ts, .pi/extensions/e.ts and 2 more). pi would",
		);
	});

	it("names all of six files, since counting one saves no words", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const files = ["a", "b", "c", "d", "e", "f"].map((name) => `${name}.ts`);
		const pi = registered({ ...inCheckout, brought: () => ({ files }) });

		await pi.asked(tree);

		expect(pi.said[0]?.message).toContain(
			"(a.ts, b.ts, c.ts, d.ts, e.ts, f.ts). pi would",
		);
	});

	it("answers no where the tree is marked whole, saying why and what its .pi holds", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		write(".pi/mcp.json", "{}");
		const pi = registered({
			...inCheckout,
			brought: () => ({ whole: "its trunk couldn't be read" }),
		});

		expect(await pi.asked(tree)).toEqual({ trusted: "no", remember: false });
		expect(pi.said).toEqual([
			{
				message: `This tree came here by a carry, which may have brought the code its .pi holds (.pi/extensions, .pi/mcp.json): its trunk couldn't be read. ${LOADED_NONE}`,
				type: "warning",
			},
		]);
	});

	// A pi that can't read its own state leaves no folder's .pi out
	// for it, as where the marks can't be listed, and says so.
	it("leaves the folder to pi, saying so, where what a carry brought can't be read", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({
			...inCheckout,
			brought: () => {
				throw new Error("EIO: the marks went unread");
			},
		});

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([
			{
				message:
					"What a carry may have brought to this folder's .pi couldn't be read (EIO: the marks went unread), so pi loads it as its own trust store says.",
				type: "warning",
			},
		]);
	});

	it("leaves the folder to pi where the carry brought none of the code it holds", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({ ...inCheckout, brought: () => undefined });

		expect(await pi.asked(tree)).toEqual({ trusted: "undecided" });
		expect(pi.said).toEqual([]);
	});

	it.each([
		["it holds no code", inCheckout, false, { trusted: "undecided" }],
		[
			"a host pins the code itself",
			{ ...inCheckout, hosted: () => true },
			true,
			{ trusted: "undecided" },
		],
		[
			"it is a tree an agent cut, which is answered as one",
			inCutTree,
			true,
			{ trusted: "no", remember: false },
		],
	])(
		"never asks what a carry brought where %s",
		async (_why, facts, code, answer) => {
			if (code) write(".pi/extensions/x.ts", "export default () => {};");
			const pi = registered({
				...facts,
				brought: () => {
					throw new Error("what a carry brought was asked");
				},
			});

			expect(await pi.asked(tree)).toEqual(answer);
		},
	);

	it("is told so at its screen when its session starts", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const pi = registered({
			...inCheckout,
			brought: () => ({ files: [".pi/extensions/x.ts"] }),
		});
		await pi.asked(tree, {
			notify: () => {
				throw new Error("no screen yet");
			},
		});

		await pi.started(tree);

		expect(pi.said).toEqual([
			{
				message: `This tree came here by a carry, which brought .pi code its repository's trunk doesn't hold (.pi/extensions/x.ts). ${LOADED_NONE}`,
				type: "warning",
			},
		]);
	});
});

describe("a plain pi the person started with --approve", () => {
	/** A pi with `facts`, and the folders whose marks it lifts, with when it began. */
	function lifting(facts: Partial<TreeTrustFacts> = {}) {
		const lifted: [string, number][] = [];
		const pi = registered({
			...inCheckout,
			approved: () => true,
			began: () => 1234,
			lift: (cwd, began) => {
				lifted.push([cwd, began]);
			},
			...facts,
		});
		return { pi, lifted };
	}

	it("lifts what a carry brought to the folder its first session starts in, if marked before it began", async () => {
		const { pi, lifted } = lifting();

		await pi.started(tree);

		expect(lifted).toEqual([[tree, 1234]]);
	});

	it.each(["reload", "new", "resume", "fork"])(
		"lifts nothing at a %s, which is no new word on what came since",
		async (reason) => {
			const { pi, lifted } = lifting();

			await pi.started(tree, true, reason);

			expect(lifted).toEqual([]);
		},
	);

	it("lifts nothing as it is registered, before any session starts", () => {
		expect(lifting().lifted).toEqual([]);
	});

	it("lifts nothing where it was started without", async () => {
		const { pi, lifted } = lifting({ approved: () => false });

		await pi.started(tree);

		expect(lifted).toEqual([]);
	});

	it("lifts nothing in a host, whose start is no word on one folder", async () => {
		const { pi, lifted } = lifting({ hosted: () => true });

		await pi.started(tree);

		expect(lifted).toEqual([]);
	});

	it.each([
		[["--approve"], true],
		[["-p", "words", "-a"], true],
		[[], false],
		[["--approved", "-ab"], false],
		// The last of the two decides, as pi reads them.
		[["--approve", "--no-approve"], false],
		[["-a", "-na"], false],
		[["-na", "--approve"], true],
	])("reads %j as pi does: approved %s", (argv, approved) => {
		expect(approving(argv)).toBe(approved);
	});

	it("still starts its session where the mark can't be lifted, and says the mark stays", async () => {
		const { pi } = lifting({
			lift: () => {
				throw new Error("EACCES: the mark can't be taken away");
			},
		});

		await pi.started(tree);

		expect(pi.said, "its start ran on to its end").toEqual([
			{
				message:
					"pi loaded this folder's .pi on --approve, but what a carry brought to it stays marked (EACCES: the mark can't be taken away), so a plain pi started here leaves it out until it is started with --approve again.",
				type: "warning",
			},
		]);
	});

	// As where an arrival marked the tree after this pi began: the
	// person's word was on what stood before, so the mark is kept.
	it("says the mark stays where the folder is still marked once lifted", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const { pi, lifted } = lifting({
			brought: () => ({ files: [".pi/extensions/x.ts"] }),
		});

		await pi.started(tree);

		expect(lifted, "the lift was asked for first").toEqual([[tree, 1234]]);
		expect(pi.said).toEqual([
			{
				message:
					"pi loaded this folder's .pi on --approve, but what a carry brought to it stays marked (a carry arrived here after this pi began), so a plain pi started here leaves it out until it is started with --approve again.",
				type: "warning",
			},
		]);
	});

	it("says nothing where the lift left the folder unmarked", async () => {
		write(".pi/extensions/x.ts", "export default () => {};");
		const { pi } = lifting({ brought: () => undefined });

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});

	it("asks nothing of what a carry brought where the folder holds no code", async () => {
		const { pi } = lifting({
			brought: () => {
				throw new Error("what a carry brought was asked");
			},
		});

		await pi.started(tree);

		expect(pi.said).toEqual([]);
	});

	it("says when it began as its process's start, not as the moment asked", () => {
		expect(piBegan()).toBeLessThan(LOADED_AT);
		expect(piBegan(), "the same however late it is asked").toBe(piBegan());
		expect(LOADED_AT - piBegan(), "in the clock's milliseconds").toBeLessThan(
			24 * 60 * 60 * 1000,
		);
	});
});
