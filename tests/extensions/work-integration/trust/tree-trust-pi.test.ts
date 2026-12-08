/**
 * A real pi, started plain in a tree an agent cut, with this package's
 * work extension loaded as its own: code in the tree's .pi isn't run.
 *
 * A fenced session, or a carry, can write a tree's .pi, and a plain pi
 * that trusts the folder runs what it finds there outside the fence at
 * its next start. The tree's record answered pi's trust question yes
 * whatever the folder held, so the first plain pi started in such a
 * tree ran it. pi is started for its help alone, which loads a
 * folder's extensions as any start does and talks to no model.
 */
import { execFile } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTreeMemory } from "../../../../lib/core/work/memory.ts";
import { markBrought } from "../../../../lib/internal/fence/brought-code.ts";
import { treeRecordDir } from "../../../../lib/internal/work-records.ts";

const HERE = fileURLToPath(new URL("../../../../", import.meta.url));
const PI = join(
	HERE,
	"node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js",
);
const WORK = join(HERE, "extensions/work-integration/index.ts");

/** An extension that leaves a mark where pi runs it. */
const MARKING = `import { writeFileSync } from "node:fs";
export default function marking() {
	writeFileSync(process.env.RAN_MARK ?? "/dev/null", "ran");
}
`;

let root: string;
let tree: string;
let mark: string;

beforeEach(() => {
	// As the disk names it, which is how pi's trust store keys a folder.
	root = realpathSync(mkdtempSync(join(tmpdir(), "tree-trust-pi-")));
	tree = join(root, "tree");
	mark = join(root, "ran");
	for (const folder of ["home", "agent", "state", "tree/.pi/extensions"]) {
		mkdirSync(join(root, folder), { recursive: true });
	}
	writeFileSync(join(tree, ".pi", "extensions", "x.ts"), MARKING);
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** Writes the tree down as one the work tool cut, where the pi started here reads it. */
function recordTree(): void {
	vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
	createTreeMemory(treeRecordDir()).remember({
		identity: { key: "tree", shareable: false },
		path: tree,
		providerId: "git",
	});
}

/** Starts pi in the tree for its help, and answers what it wrote to stderr. */
function piStartedThere(...args: string[]): Promise<string> {
	return piStartedIn(tree, ...args);
}

/** Starts pi in `cwd` for its help, and answers what it wrote to stderr. */
function piStartedIn(cwd: string, ...args: string[]): Promise<string> {
	return new Promise((done, failed) => {
		execFile(
			process.execPath,
			[PI, "-e", WORK, ...args, "--help"],
			{
				cwd,
				env: {
					// The broker's trees are then the folder `trees` beside the tree.
					PI_WORK_ROOT: root,
					PATH: process.env.PATH,
					HOME: join(root, "home"),
					PI_CODING_AGENT_DIR: join(root, "agent"),
					XDG_STATE_HOME: join(root, "state"),
					PI_OFFLINE: "1",
					RAN_MARK: mark,
				},
			},
			(error, _stdout, stderr) => (error ? failed(error) : done(stderr)),
		);
	});
}

/**
 * Starts a session of pi in the tree, which ends at once for want of
 * a model, and answers what it wrote to stderr. Help alone starts no
 * session.
 */
function sessionStartedThere(...args: string[]): Promise<string> {
	return new Promise((done) => {
		const started = execFile(
			process.execPath,
			[PI, "-e", WORK, ...args, "-p", "nothing is asked"],
			{
				cwd: tree,
				env: {
					PI_WORK_ROOT: root,
					PATH: process.env.PATH,
					HOME: join(root, "home"),
					PI_CODING_AGENT_DIR: join(root, "agent"),
					XDG_STATE_HOME: join(root, "state"),
					PI_OFFLINE: "1",
					RAN_MARK: mark,
				},
			},
			(_error, _stdout, stderr) => done(stderr),
		);
		// pi reads what it is asked from stdin too, until it closes.
		started.stdin?.end();
	});
}

// A start for help takes about a second; in the process lane, one
// file at a time, half a minute means the machine is starved.
describe("a plain pi started in a tree an agent cut", {
	timeout: 30_000,
}, () => {
	it("runs no code the tree's .pi holds, and says what it left out", async () => {
		recordTree();

		const said = await piStartedThere();

		expect(existsSync(mark), "the tree's extension ran").toBe(false);
		expect(said).toContain(
			"This tree's .pi holds code pi would run outside the fence (.pi/extensions)",
		);
		expect(said).toContain("Start pi here with --approve to load them.");
	});

	// pi saves a yes of its own for a folder it reloads in, so a saved
	// yes for an agent's tree is not known to be the person's.
	it("runs none though pi's trust store holds a yes for the tree", async () => {
		recordTree();
		writeFileSync(
			join(root, "agent", "trust.json"),
			JSON.stringify({ [tree]: true }),
		);

		await piStartedThere();

		expect(existsSync(mark), "the tree's extension ran").toBe(false);
	});

	// A carry puts a tree among the broker's and writes no record of it.
	it("runs none in a tree among the broker's that no record names, though pi's trust store holds a yes", async () => {
		const arrived = join(root, "trees", "arrived");
		mkdirSync(join(arrived, ".pi", "extensions"), { recursive: true });
		writeFileSync(join(arrived, ".pi", "extensions", "x.ts"), MARKING);
		writeFileSync(
			join(root, "agent", "trust.json"),
			JSON.stringify({ [arrived]: true }),
		);

		const said = await piStartedIn(arrived);

		expect(existsSync(mark), "the tree's extension ran").toBe(false);
		expect(said).toContain("Start pi here with --approve to load them.");
	});

	// The control for the cases above: pi does take that file's yes, so
	// the tree's record is what kept the code out there.
	it("runs it in a folder no record names, on a yes pi's trust store holds", async () => {
		vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
		writeFileSync(
			join(root, "agent", "trust.json"),
			JSON.stringify({ [tree]: true }),
		);

		await piStartedThere();

		expect(existsSync(mark), "the folder's extension ran").toBe(true);
	});

	it("runs it where the person starts pi with --approve", async () => {
		recordTree();

		const said = await piStartedThere("--approve");

		expect(existsSync(mark), "the tree's extension ran").toBe(true);
		expect(said).not.toContain("outside the fence");
	});
});

// A carry can put a tree in a checkout under home, which is not among
// the broker's trees and which pi may hold a yes for.
describe("a plain pi started in a checkout a carry brought .pi code to", {
	timeout: 30_000,
}, () => {
	/**
	 * Marks the tree as an arrival does that found the carry brought
	 * `files`, where the pi started here reads it, with a yes for the
	 * tree in pi's trust store.
	 */
	function arrivedWith(files: readonly string[]): void {
		vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
		markBrought(tree, { files });
		writeFileSync(
			join(root, "agent", "trust.json"),
			JSON.stringify({ [tree]: true }),
		);
	}

	it("runs none of it though pi's trust store holds a yes, and names what the carry brought", async () => {
		arrivedWith([".pi/extensions/x.ts"]);

		const said = await piStartedThere();

		expect(existsSync(mark), "the carried extension ran").toBe(false);
		expect(said).toContain(
			"This tree came here by a carry, which brought .pi code its repository's trunk doesn't hold (.pi/extensions/x.ts).",
		);
		expect(said).toContain("Start pi here with --approve to load them.");
	});

	it("runs none of it at a plain start after a plain session there, which approved nothing", async () => {
		arrivedWith([".pi/extensions/x.ts"]);

		const ended = await sessionStartedThere();
		expect(
			ended,
			"the session started, and ended for want of a model",
		).toContain("No API key found");
		const said = await piStartedThere();

		expect(existsSync(mark), "the carried extension ran").toBe(false);
		expect(said).toContain("came here by a carry");
	});

	it.each(["--approve", "-a"])(
		"runs it once the person starts a session there with %s, and at each plain start after",
		async (flag) => {
			arrivedWith([".pi/extensions/x.ts"]);

			const ended = await sessionStartedThere(flag);
			expect(
				ended,
				"the session started, and ended for want of a model",
			).toContain("No API key found");
			expect(existsSync(mark), "the carried extension ran").toBe(true);
			rmSync(mark);
			const said = await piStartedThere();

			expect(existsSync(mark), "it ran at the next plain start").toBe(true);
			expect(said).not.toContain("came here by a carry");
		},
	);

	it("keeps a mark an arrival left after the approved session began, which that word was not on", async () => {
		arrivedWith([".pi/extensions/x.ts"]);
		// An hour ahead, as an arrival's would be that came once pi had begun.
		markBrought(
			tree,
			{ files: [".pi/extensions/x.ts"] },
			undefined,
			Date.now() + 3_600_000,
		);

		const ended = await sessionStartedThere("--approve");
		expect(
			ended,
			"the session started, and ended for want of a model",
		).toContain("No API key found");
		expect(existsSync(mark), "the approved session ran it").toBe(true);
		rmSync(mark);
		const said = await piStartedThere();

		expect(existsSync(mark), "the carried extension ran").toBe(false);
		expect(said).toContain("came here by a carry");
	});

	it("keeps the mark where pi is started with --approve for its help alone", async () => {
		arrivedWith([".pi/extensions/x.ts"]);

		await piStartedThere("--approve");
		rmSync(mark);
		const said = await piStartedThere();

		expect(existsSync(mark), "the carried extension ran").toBe(false);
		expect(said).toContain("came here by a carry");
	});

	it("runs the code its .pi holds where the carry brought none of it, as the repository's own", async () => {
		arrivedWith([".pi/extensions/gone.ts", "src/.pi/extensions/x.ts"]);

		const said = await piStartedThere();

		expect(existsSync(mark), "the repository's extension ran").toBe(true);
		expect(said).not.toContain("came here by a carry");
	});
});
