/**
 * A room's seat and the harness its node lays: where the node's link
 * leads, and the ask that has the node start the seat's hold again.
 */

import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sessionFolderOf } from "../../../../lib/internal/quest/reopening/carried.ts";
import {
	againCommand,
	askAgain,
	askHereMark,
	endOwn,
	FOLDER_GONE,
	FOLDER_REMADE,
	FOLDER_UNREAD,
	folderMisses,
	fromBeforeAgain,
	laidElsewhere,
	nameAgain,
	START_MISSES,
	START_UNREAD,
	startMisses,
	takeBackAgain,
} from "../../../../lib/internal/reload/laid.ts";
import { until } from "../../../support/until.ts";
import { dir, node, useStandInNode } from "../../../support/worker-node.ts";

const made: string[] = [];

afterEach(() => {
	for (const folder of made.splice(0)) {
		rmSync(folder, { recursive: true, force: true });
	}
});

/** What a room's launcher needs of a harness before it starts one on it. */
const NEEDED = [
	"extensions/sandbox-file-interceptor/index.ts",
	"extensions/shell-workflow/index.ts",
	"extensions/secret-scrub-interceptor/index.ts",
];

/** A store of harnesses: each named one laid whole, but for `without`. */
function store(names: readonly string[], without: readonly string[] = []) {
	const root = mkdtempSync(join(tmpdir(), "laid-"));
	made.push(root);
	for (const name of names) {
		for (const file of NEEDED.filter((needed) => !without.includes(needed))) {
			mkdirSync(dirname(join(root, name, file)), { recursive: true });
			writeFileSync(join(root, name, file), "");
		}
		mkdirSync(join(root, name), { recursive: true });
	}
	return {
		at: (name: string) => join(root, name),
		/** A link to one of them, as the node's profile is. */
		linkTo: (name: string) => {
			const link = join(root, `profile-${name}`);
			symlinkSync(join(root, name), link);
			return link;
		},
	};
}

describe("the harness a room's node has laid", () => {
	it("is the folder its link leads to, when a seat runs another", () => {
		const harnesses = store(["was", "now"]);

		const laid = laidElsewhere(harnesses.at("was"), harnesses.linkTo("now"));

		expect(laid).toBe(harnesses.at("now"));
	});

	it("is nothing new to a seat that already runs it", () => {
		const harnesses = store(["now"]);

		const laid = laidElsewhere(harnesses.at("now"), harnesses.linkTo("now"));

		expect(laid).toBeUndefined();
	});

	it("is nothing new to a seat that runs it by a link of its own", () => {
		const harnesses = store(["now"]);

		const link = harnesses.linkTo("now");

		const laid = laidElsewhere(link, link);

		expect(laid).toBeUndefined();
	});

	it("is nothing where the node has laid none", () => {
		const harnesses = store(["was"]);

		const laid = laidElsewhere(
			harnesses.at("was"),
			join(harnesses.at("was"), "no-such-link"),
		);

		expect(laid).toBeUndefined();
	});

	it.each(NEEDED)(
		"is passed over when it lacks %s, as the launcher passes it over",
		(missing) => {
			const harnesses = store(["was", "now"], [missing]);

			const laid = laidElsewhere(harnesses.at("was"), harnesses.linkTo("now"));

			expect(laid).toBeUndefined();
		},
	);

	it("is nothing to a pi run from a tree, which no node laid", () => {
		const harnesses = store(["now"]);
		const link = harnesses.linkTo("now");
		const tree = mkdtempSync(join(tmpdir(), "tree-"));
		made.push(tree);

		expect(laidElsewhere(tree, link)).toBeUndefined();
		expect(
			laidElsewhere(join(harnesses.at("now"), "sub"), link),
			"nor to one run from inside a laid harness",
		).toBeUndefined();
	});

	it("is still told from a running harness whose folder has gone", () => {
		const harnesses = store(["now"]);

		const laid = laidElsewhere(
			join(harnesses.at("now"), "..", "collected"),
			harnesses.linkTo("now"),
		);

		expect(laid).toBe(harnesses.at("now"));
	});

	it("is told from one that has gone and was run by a link to its store", () => {
		const harnesses = store(["now"]);
		const byLink = join(harnesses.at("now"), "..", "by-link");
		symlinkSync(dirname(harnesses.at("now")), byLink);

		const laid = laidElsewhere(
			join(byLink, "collected"),
			harnesses.linkTo("now"),
		);

		expect(laid).toBe(harnesses.at("now"));
	});
});

describe("asking a node for the mark the person's own machine keeps", () => {
	useStandInNode();
	const socket = () => join(dir, "worker.sock");

	it("asks the bare word, on a connection of its own, and says the line it heard", async () => {
		const line = '{"Ok":{"HereMark":{"mark":"away","written":1,"heard":2}}}';
		const heard = await node(() => [line]);

		const answer = await askHereMark(socket());

		expect(answer).toEqual({ ok: true, said: JSON.parse(line) });
		expect(heard.connections.map((on) => on.said)).toEqual([["HereMark"]]);
	});
});

describe("asking a node to start a seat's hold again", () => {
	useStandInNode();
	const socket = () => join(dir, "worker.sock");
	const command = ["pi", "--session", "the-session", "--model", "a/b"];

	it("names the command on a connection of its own, to start at once", async () => {
		const heard = await node(() => ['{"Ok":{"Named":{"held":"hold-7"}}}']);

		const answer = await askAgain(socket(), command);

		expect(answer).toEqual({ ok: true, held: "hold-7" });
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ AgainOwn: { command, at_once: true } }],
		]);
	});

	it("names the command for the hold's next wake, and no sooner, where asked so", async () => {
		const heard = await node(() => ['{"Ok":{"Named":{"held":"hold-7"}}}']);

		const answer = await nameAgain(socket(), command);

		expect(answer).toEqual({ ok: true, held: "hold-7" });
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ AgainOwn: { command, at_once: false } }],
		]);
	});

	it("hangs up and leaves no clock running once it is answered", async () => {
		let closed = false;
		await node((_asked, on) => {
			on.socket.once("close", () => {
				closed = true;
			});
			return ['{"Ok":{"Named":{"held":"hold-7"}}}'];
		});
		vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
		try {
			await askAgain(socket(), command);

			expect(vi.getTimerCount(), "its wait for an answer is over").toBe(0);
		} finally {
			vi.useRealTimers();
		}
		await until("the node to see the connection close", () => closed);
	});

	it("passes on the node's own words when it refuses", async () => {
		await node(() => ['{"Err":"the asker runs in no hold"}']);

		const answer = await askAgain(socket(), command);

		expect(answer).toEqual({ ok: false, why: "the asker runs in no hold" });
	});

	it("keeps a refusal to one line of a few hundred characters", async () => {
		const long = `the hold is\n${"busy ".repeat(200)}`;
		await node(() => [JSON.stringify({ Err: long })]);

		const answer = await askAgain(socket(), command);

		const why = answer.ok ? "" : answer.why;
		expect(why).toMatch(/^the hold is busy busy /);
		expect(why).toHaveLength(300);
	});

	it("gives up on an answer that never ends its line", async () => {
		await node((_asked, on) => {
			on.socket.write("x".repeat(20 * 1024));
			return [];
		});

		const answer = await askAgain(socket(), command, 60_000);

		expect(answer).toEqual({
			ok: false,
			why: "its node answered what doesn't read",
		});
	});

	it("reads an answer that arrives in pieces", async () => {
		await node((_asked, on) => {
			on.socket.write('{"Ok":{"Named":');
			// any time: long enough for the first piece to arrive alone.
			setTimeout(() => on.socket.write('{"held":"hold-7"}}}\n'), 30);
			return [];
		});

		const answer = await askAgain(socket(), command);

		expect(answer).toEqual({ ok: true, held: "hold-7" });
	});

	it.each([
		["text that isn't JSON", "started"],
		["an answer of another shape", '{"Ok":"Present"}'],
		["a hold named by no id", '{"Ok":{"Named":{"held":7}}}'],
		["a refusal that gives no reason", '{"Err":{"code":3}}'],
	])("takes %s as no start", async (_what, line) => {
		await node(() => [line]);

		const answer = await askAgain(socket(), command);

		expect(answer).toEqual({
			ok: false,
			why: "its node answered what doesn't read",
		});
	});

	it("says so when the node hangs up without an answer", async () => {
		await node((_asked, on) => {
			on.socket.destroy();
			return [];
		});

		const answer = await askAgain(socket(), command);

		expect(answer).toEqual({
			ok: false,
			why: "its node hung up without an answer",
		});
	});

	it("gives up on a node that never answers", async () => {
		const heard = await node(() => []);

		// any time: long enough for the ask to arrive, short for the test.
		const answer = await askAgain(socket(), command, 150);

		expect(answer).toEqual({
			ok: false,
			why: "its node didn't answer in 0 s",
		});
		expect(heard.connections).toHaveLength(1);
	});

	it("says what failed where no node listens", async () => {
		const answer = await askAgain(socket(), command);

		expect(answer.ok, "nothing listens, so nothing started").toBe(false);
		expect(answer).toMatchObject({
			why: expect.stringMatching(
				/^its node's worker socket couldn't be asked: .*ENOENT/,
			),
		});
	});

	it("asks a node to take back what the seat's hold was named, on a connection of its own", async () => {
		const heard = await node(() => ['{"Ok":{"Unnamed":{"held":"hold-7"}}}']);

		const answer = await takeBackAgain(socket());

		expect(answer).toEqual({ ok: true, held: "hold-7" });
		expect(heard.connections.map((on) => on.said)).toEqual([
			[{ UnnameOwn: {} }],
		]);
	});

	it("reads a naming's answer as no answer to a take-back, and the other way", async () => {
		await node((asked) => [
			"UnnameOwn" in asked
				? '{"Ok":{"Named":{"held":"hold-7"}}}'
				: '{"Ok":{"Unnamed":{"held":"hold-7"}}}',
		]);

		expect(await takeBackAgain(socket())).toEqual({
			ok: false,
			why: "its node answered what doesn't read",
		});
		expect(await askAgain(socket(), command)).toEqual({
			ok: false,
			why: "its node answered what doesn't read",
		});
	});

	it("asks a node to end the seat's hold, and reads its ending as done", async () => {
		const heard = await node(() => ['{"Ok":"Ending"}']);

		const answer = await endOwn(socket());

		expect(answer).toEqual({ ok: true });
		expect(heard.connections.map((on) => on.said)).toEqual([[{ EndOwn: {} }]]);
	});

	it("reads no naming as an ending, and says an end's refusal in its node's words", async () => {
		const answers = [
			'{"Ok":{"Named":{"held":"hold-7"}}}',
			'{"Err":"this process runs in no hold here"}',
		];
		await node(() => [answers.shift() ?? ""]);

		expect(await endOwn(socket())).toEqual({
			ok: false,
			why: "its node answered what doesn't read",
		});
		expect(await endOwn(socket())).toEqual({
			ok: false,
			why: "this process runs in no hold here",
		});
	});

	it("says a take-back's refusal in its node's words", async () => {
		await node(() => ['{"Err":"not an ask of the worker socket: unknown"}']);

		const answer = await takeBackAgain(socket());

		expect(answer).toEqual({
			ok: false,
			why: "not an ask of the worker socket: unknown",
		});
	});

	it("gives up on a take-back its node never answers", async () => {
		await node(() => []);

		// any time: long enough for the ask to arrive, short for the test.
		const answer = await takeBackAgain(socket(), 150);

		expect(answer).toEqual({
			ok: false,
			why: "its node didn't answer in 0 s",
		});
	});

	it("tells a node from before the ask by its refusal", () => {
		expect(
			fromBeforeAgain('not an ask of the worker socket: {"AgainOwn":{}}'),
			"an old node's words",
		).toBe(true);
		expect(
			fromBeforeAgain("the asker runs in no hold"),
			"a refusal that may pass",
		).toBe(false);
	});
});

describe("the command a seat names to be started again with", () => {
	it("is pi, the session's id and nothing else where no model flag was said", () => {
		expect(againCommand("the-session", [])).toEqual([
			"pi",
			"--session",
			"the-session",
		]);
	});

	it("names each model flag once, a word and its value apart, the last said winning", () => {
		expect(
			againCommand("the-session", [
				"--model",
				"a/first",
				"--thinking=low",
				"--model=a/second",
				"--provider",
				"p",
				"--thinking",
				"high",
				"--models",
				"a/*,b/*",
			]),
		).toEqual([
			"pi",
			"--session",
			"the-session",
			"--model",
			"a/second",
			"--thinking",
			"high",
			"--provider",
			"p",
			"--models",
			"a/*,b/*",
		]);
	});

	it("takes the word after a flag as its value, whatever it reads as", () => {
		expect(
			againCommand("the-session", [
				"--model",
				"--provider",
				"--thinking",
				"high",
			]),
		).toEqual([
			"pi",
			"--session",
			"the-session",
			"--model",
			"--provider",
			"--thinking",
			"high",
		]);
	});

	it("keeps a value that holds an equals sign whole", () => {
		expect(againCommand("the-session", ["--model=a/b=c"])).toEqual([
			"pi",
			"--session",
			"the-session",
			"--model",
			"a/b=c",
		]);
	});

	// The line a node reads as a seat's own start and nothing more: its
	// node keeps who asked the seat's start only through exactly this.
	it("is never more than pi, the session's id and the four model flags, once each", () => {
		const said = againCommand("the-session", [
			"env",
			"A_NAME=a-value",
			"/a/path/to/pi",
			"--session",
			"/a/path/to/a.jsonl",
			"--model",
			"a/b",
			"--models=a/*",
			"--provider",
			"p",
			"--thinking",
			"high",
			"--model",
			"c/d",
			"--extension",
			"/a/path",
			"--",
			"words",
		]);

		expect(said.slice(0, 3)).toEqual(["pi", "--session", "the-session"]);
		const flags = said.slice(3).filter((_, at) => at % 2 === 0);
		expect([...flags].sort()).toEqual([
			"--model",
			"--models",
			"--provider",
			"--thinking",
		]);
		expect(said).toHaveLength(3 + 2 * flags.length);
		expect(said).toEqual([
			"pi",
			"--session",
			"the-session",
			"--model",
			"c/d",
			"--models",
			"a/*",
			"--provider",
			"p",
			"--thinking",
			"high",
		]);
	});

	it("names no flag its node's screen doesn't take, nor one said with no value", () => {
		expect(
			againCommand("the-session", ["-e", "/a/path", "--name", "x", "--model"]),
		).toEqual(["pi", "--session", "the-session"]);
	});
});

describe("a conversation a start made again on a room would miss", () => {
	/** A sessions folder as a room's launcher names it, and one beneath. */
	function sessions() {
		const root = mkdtempSync(join(tmpdir(), "sessions-"));
		made.push(root);
		const reads = join(root, "sessions");
		const arrived = join(reads, "--world-trees-a-tree--");
		mkdirSync(arrived, { recursive: true });
		return { root, reads, arrived };
	}

	it("is none lying directly in the folder that start reads", () => {
		const { reads } = sessions();

		expect(startMisses(join(reads, "one.jsonl"), reads)).toBeUndefined();
	});

	it("is one a carry laid in a folder of its own beneath it", () => {
		const { reads, arrived } = sessions();

		expect(startMisses(join(arrived, "one.jsonl"), reads)).toBe(START_MISSES);
	});

	it("is none in that folder reached through a link", () => {
		const { root, reads } = sessions();
		symlinkSync(reads, join(root, "linked"));

		expect(
			startMisses(join(root, "linked", "one.jsonl"), reads),
		).toBeUndefined();
	});

	it("is one anywhere else", () => {
		const { root, reads } = sessions();

		expect(startMisses(join(root, "one.jsonl"), reads)).toBe(START_MISSES);
	});

	it("is none where the folder that start reads is a link to where it lies", () => {
		const { root, reads } = sessions();
		symlinkSync(reads, join(root, "linked"));

		expect(
			startMisses(join(reads, "one.jsonl"), join(root, "linked")),
		).toBeUndefined();
	});

	it("is one that can't be told, where either folder isn't there or no record is named", () => {
		const { root, reads } = sessions();

		expect(startMisses(join(reads, "one.jsonl"), join(root, "gone"))).toBe(
			START_UNREAD,
		);
		expect(startMisses(join(root, "gone", "one.jsonl"), reads)).toBe(
			START_UNREAD,
		);
		expect(startMisses(undefined, reads)).toBe(START_UNREAD);
	});

	it("is read, where no folder is named, against pi's sessions folder itself, as a room's launcher names it", () => {
		const { root, reads, arrived } = sessions();
		vi.stubEnv("PI_CODING_AGENT_DIR", root);

		try {
			expect(startMisses(join(reads, "one.jsonl"))).toBeUndefined();
			expect(startMisses(join(arrived, "one.jsonl"))).toBe(START_MISSES);
		} finally {
			vi.unstubAllEnvs();
		}
	});
});

describe("a carried conversation, where a room's launcher begins a start made again in the folder it arrived in", () => {
	const SESSION = "the-session";

	/** A record a carry laid, in the folder pi keeps for where it arrived. */
	function carried() {
		const root = realpathSync(mkdtempSync(join(tmpdir(), "carried-")));
		made.push(root);
		const reads = join(root, "sessions");
		const tree = join(root, "trees", "a-tree");
		mkdirSync(tree, { recursive: true });
		const first = `${JSON.stringify({ type: "session", id: SESSION, cwd: tree })}\n`;
		const lay = (folder: string, line = first) => {
			mkdirSync(folder, { recursive: true });
			writeFileSync(join(folder, "one.jsonl"), line);
			return join(folder, "one.jsonl");
		};
		return {
			root,
			reads,
			tree,
			lay,
			record: lay(sessionFolderOf(reads, tree)),
		};
	}

	/** The launcher's program, answering `folder` and saying what it was asked. */
	const answering = (folder: string | undefined) => {
		const asked: string[] = [];
		return {
			asked,
			begins: {
				session: SESSION,
				asks: (session: string) => {
					asked.push(session);
					return folder;
				},
			},
		};
	};

	it("is none that start would miss, the launcher's program naming the folder it arrived in", () => {
		const { reads, tree, record } = carried();
		const program = answering(tree);

		expect(startMisses(record, reads, program.begins)).toBeUndefined();
		expect(program.asked, "asked by the id its start names").toEqual([SESSION]);
	});

	it("is one it would miss where the launcher doesn't say it begins there", () => {
		const { reads, record } = carried();

		expect(startMisses(record, reads)).toBe(START_MISSES);
	});

	it("is one it would miss where the launcher's program names no folder, though its record lies whole: an older program knows no such question", () => {
		const { reads, record } = carried();

		expect(startMisses(record, reads, answering(undefined).begins)).toBe(
			START_MISSES,
		);
	});

	it("is one it would miss where the program names another folder than the one pi keeps its record's for", () => {
		const { root, reads, record } = carried();
		const other = join(root, "trees", "another");
		mkdirSync(other);

		expect(startMisses(record, reads, answering(other).begins)).toBe(
			START_MISSES,
		);
	});

	it("is one it would miss where its record is another session's than the start will name, and the program is asked nothing", () => {
		const { reads, tree, record } = carried();
		const program = answering(tree);

		expect(
			startMisses(record, reads, {
				...program.begins,
				session: "another-session",
			}),
		).toBe(START_MISSES);
		expect(program.asked).toEqual([]);
	});

	it("is one it would miss lying anywhere but where the launcher is led, though the program names a folder", () => {
		const { root, reads, tree, lay } = carried();
		const { begins } = answering(tree);

		expect(startMisses(lay(join(root, "elsewhere")), reads, begins)).toBe(
			START_MISSES,
		);
		expect(
			startMisses(lay(join(reads, "--somewhere-else--")), reads, begins),
		).toBe(START_MISSES);
	});

	it("is one it would miss whose first line names no session", () => {
		const { reads, tree, lay } = carried();
		const { begins } = answering(tree);

		expect(
			startMisses(lay(sessionFolderOf(reads, tree), "{}\n"), reads, begins),
		).toBe(START_MISSES);
	});

	it("is still none lying directly in the folder a start reads, and the program is asked nothing", () => {
		const { reads, tree } = carried();
		const program = answering(tree);

		expect(
			startMisses(join(reads, "two.jsonl"), reads, program.begins),
		).toBeUndefined();
		expect(program.asked).toEqual([]);
	});
});

describe("whether a start made again on a room would have a folder to begin in", () => {
	/** A folder that stands, removed after the case. */
	function standing(): string {
		const folder = mkdtempSync(join(tmpdir(), "runs-in-"));
		made.push(folder);
		return folder;
	}

	it("says nothing where the folder the seat runs in stands", () => {
		const folder = standing();

		expect(folderMisses(folder)).toBeUndefined();
	});

	it("says the folder is gone where nothing lies there", () => {
		expect(folderMisses(join(standing(), "removed"))).toBe(FOLDER_GONE);
	});

	it("says the folder is gone where a file lies in its place", () => {
		const file = join(standing(), "a-file");
		writeFileSync(file, "");

		expect(folderMisses(file)).toBe(FOLDER_GONE);
		expect(
			folderMisses(join(file, "beneath")),
			"a path through a file names no folder either",
		).toBe(FOLDER_GONE);
	});

	it("can't tell where nothing names the folder", () => {
		expect(folderMisses(undefined)).toBe(FOLDER_UNREAD);
		expect(folderMisses("")).toBe(FOLDER_UNREAD);
	});

	it("can't tell where the folder won't be read", () => {
		const refused = () => {
			throw Object.assign(new Error("EACCES"), { code: "EACCES" });
		};

		expect(
			folderMisses("/somewhere", { stat: refused }),
			"a folder that can't be looked at is not known to be gone, or to stand",
		).toBe(FOLDER_UNREAD);
	});

	it("can't tell of a path that isn't whole, which names a folder only from where this pi sits", () => {
		expect(folderMisses(".")).toBe(FOLDER_UNREAD);
		expect(folderMisses("runs-in")).toBe(FOLDER_UNREAD);
	});

	it("says nothing of a folder reached through a link", () => {
		const folder = standing();
		const link = join(standing(), "a-link");
		symlinkSync(folder, link);

		expect(folderMisses(link)).toBeUndefined();
	});

	it("says the folder was made again where the kernel names this pi's own removed, though one stands at its path", () => {
		const folder = standing();

		expect(
			folderMisses(folder, { removed: () => true }),
			"a holder keeps the folder it began in, not the one made at its path since",
		).toBe(FOLDER_REMADE);
		expect(folderMisses(folder, { removed: () => false })).toBeUndefined();
	});

	it("says the folder is gone, not made again, where nothing stands at its path either", () => {
		expect(
			folderMisses(join(standing(), "removed"), { removed: () => true }),
		).toBe(FOLDER_GONE);
	});
});
