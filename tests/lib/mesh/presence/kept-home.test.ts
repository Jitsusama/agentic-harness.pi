/**
 * A quest whose README keeps its documents home says its id alone on
 * the mesh. Every machine reads every presence, so its title, the
 * opening of its summary, its window's title, the name its share goes
 * by and the subjects it declares all stay off the row.
 */
import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questSharesRoot } from "../../../../lib/internal/quest/workspace/workspace-root.ts";
import type { Landing } from "../../../../lib/internal/session/landings.ts";
import { localPeer, type Surroundings } from "../../../../lib/mesh/peer.ts";
import { windowTitle } from "../../../../lib/mesh/presence.ts";
import { session, surroundingsAt } from "./support/presences.ts";

const HOME = "QEST-20261203-K3STR1";
const TITLE = "The Case Against Sending Robin";
/** Words only its title, summary, session name or subjects hold. */
const ITS_WORDS = ["Case", "Robin", "errand", "sooner"];

let root: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "mesh-kept-home-"));
	vi.stubEnv("XDG_CACHE_HOME", join(root, "cache"));
});

afterEach(() => {
	vi.unstubAllEnvs();
	rmSync(root, { recursive: true, force: true });
});

/** This session with the quest loaded, its README's front matter holding `front`. */
function loaded(front: string, body = ""): void {
	mkdirSync(join(root, "sessions"), { recursive: true });
	writeFileSync(
		join(root, "sessions", `${session}.json`),
		JSON.stringify({ quest: HOME }),
	);
	mkdirSync(join(root, "quests", HOME), { recursive: true });
	writeFileSync(
		join(root, "quests", HOME, "README.md"),
		`---\nid: ${HOME}\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-12-03\nupdated: 2026-12-03\nsubjects: [errand]\nstands-at-top: {name: The Robin File, keywords: [errand]}\nserves:\n  - cell: IKQ63G\n    need: the errand for Robin\n    since: 2026-12-03T11:00:00Z\n    id: 01a1af3c-26bc-7b80-990f-37848859ff67\n${front}---\n# ${TITLE}\n\n## 📜 Summary\n\nWhy it should go sooner.\n${body}`,
	);
	mkdirSync(join(questSharesRoot(), HOME), { recursive: true });
	// What the quest workflow said it is doing, were it to say any.
	mkdirSync(join(root, "doing"), { recursive: true });
	writeFileSync(
		join(root, "doing", `${session}.json`),
		JSON.stringify({
			plan: "PLAN-20261203-AAAAAA",
			next: "Ask about the errand",
			chose: "Robin goes sooner",
			at: "2026-12-03T12:00:00.000Z",
		}),
	);
}

/** This session's surroundings, its window titled as `named` says. */
function around(
	named: () => string = () => TITLE,
	over: Partial<Surroundings> = {},
) {
	const about = surroundingsAt(root);
	return {
		...about,
		records: { ...about.records, doing: join(root, "doing") },
		title: () => windowTitle(named(), root),
		...over,
	};
}

/** A landing history that keeps what it is handed, as the machine's does. */
function history() {
	const kept: Landing[] = [];
	return {
		kept,
		keeper: {
			landed: (landing: Landing) => {
				kept.push(landing);
			},
			unlanded: () => {},
		},
	};
}

/** The session put down its quest, and its peer read that. */
function putDown(peer: ReturnType<typeof localPeer>): void {
	writeFileSync(join(root, "sessions", `${session}.json`), "{}");
	peer.refresh();
}

/** This session's peer, its window titled as its quest names the session. */
function published() {
	const at = around();
	localPeer(at);
	return at.presences.of(session);
}

/**
 * What the session says of itself in its own words, each holding one of
 * the quest's, stamped `when` as the peer's own clock reads.
 */
function saysItsOwn(
	peer: ReturnType<typeof localPeer>,
	when = Date.now(),
): void {
	const now = new Date(when).toISOString();
	peer.setStrip({ now: { text: "Robin's errand", at: when } });
	peer.landed({ at: now, ref: "PLAN-20261203-AAAAAA#3", what: "Asked Robin" });
	peer.did({
		at: now,
		kind: "stage",
		where: HOME,
		title: "the errand, sooner",
	});
	peer.want({
		id: `question@${now}`,
		kind: "question",
		since: now,
		said: "Shall Robin go sooner?",
		// As a run ending on questions says it whole, and as the ask tool
		// says its choices.
		asked: "The errand waits.\n\nShall Robin go sooner?",
		ask: {
			choices: [
				{
					value: "sooner",
					label: "Send Robin sooner",
					description: "The errand is done by Friday",
				},
			],
			recommended: "sooner",
		},
	});
	peer.setLooks([
		{
			v: 1,
			id: "look-errand",
			at: now,
			session,
			kind: "page",
			target: "https://example.test/errand",
			title: "Robin's errand, drawn",
			why: "The errand is drawn.",
			state: "waiting",
		},
	]);
	peer.setBusy(true);
	peer.setStep("quest", "tick the errand for Robin");
}

/** Everything the presence folder holds, as another machine would read it. */
function written(): string {
	const folder = join(root, "presence");
	return readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
		.join("\n");
}

describe("this session's peer on a quest that keeps its documents home", () => {
	it("says the quest's id where it would say its title and summary", () => {
		loaded("documents: home\n");

		expect(published()).toMatchObject({
			quest: HOME,
			worksOn: HOME,
			questInfo: { id: HOME, title: HOME },
		});
	});

	it("says no window title, which names the session after its quest", () => {
		loaded("documents: home\n");

		expect(published()?.title).toBeUndefined();
	});

	it("writes none of its title's, summary's or subjects' words where other machines read", () => {
		loaded("documents: home\n");
		published();

		const row = written();

		expect(row, "the row is written, and names the quest").toContain(HOME);
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
	});

	it.each([
		["in another case", "Documents: HOME\n"],
		["quoted", '"documents": "home"\n'],
		["set in", "  documents: home\n"],
		["said on the line below", "documents:\n  home\n"],
		["as a list", "documents:\n  - home\n"],
		["as a list set in no further than its key", "documents:\n- home\n"],
		["quoted as nothing, which is a word", 'documents: "null"\n'],
		["with a word nobody defined", "documents: elsewhere\n"],
	])("reads the mark %s as its node does", (_how, front) => {
		loaded(front);
		published();

		expect(ITS_WORDS.filter((word) => written().includes(word))).toEqual([]);
	});

	it.each([
		["no mark", ""],
		["a mark of nothing", "documents: null\n"],
		["a mark of nothing, the short way", "documents: ~\n"],
		["a key with no word", "documents:\n"],
		["another key that ends alike", "my_documents: home\n"],
	])("says its title and summary as any quest with %s", (_how, front) => {
		loaded(front);

		expect(published()).toMatchObject({
			worksOn: `${TITLE}: Why it should go sooner.`,
			questInfo: { id: HOME, title: TITLE },
			title: windowTitle(TITLE, root),
			doing: { chose: "Robin goes sooner" },
			standsAtTop: { name: "The Robin File" },
			serves: [{ need: "the errand for Robin" }],
		});
	});

	it("says no window title where its quest's README can't be read as one", () => {
		loaded("rank: [\n");

		const said = published();

		expect(said?.questInfo, "it reads as no quest").toBeUndefined();
		expect(said?.title).toBeUndefined();
	});

	it("says none of the words its session writes itself: its strip, landings, events, looks, want and step", () => {
		loaded("documents: home\n");
		const at = around();

		saysItsOwn(localPeer(at));

		const row = written();
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
		expect(at.presences.of(session), "it still says it waits").toMatchObject({
			wants: { kind: "question", said: `kept home with ${HOME}` },
			wanting: [{ kind: "question", said: `kept home with ${HOME}` }],
			step: "quest",
		});
		expect(at.presences.of(session), "nor a look").not.toHaveProperty("looks");
		const want = at.presences.of(session)?.wants;
		expect(want, "nor the whole of what it asked").not.toHaveProperty("asked");
		expect(want, "nor the choices it offered").not.toHaveProperty("ask");
	});

	it("keeps what it lands out of the machine's landing history, which the node serves whole", () => {
		loaded("documents: home\n");
		const { kept, keeper } = history();

		saysItsOwn(localPeer(around(undefined, { history: keeper })));

		expect(kept).toEqual([]);
	});

	it("keeps what a quest with no mark lands in the machine's landing history", () => {
		loaded("");
		const { kept, keeper } = history();

		saysItsOwn(localPeer(around(undefined, { history: keeper })));

		expect(kept).toMatchObject([{ what: "Asked Robin" }]);
	});

	it("names none of the areas its changes led, which the history keeps by its quest", () => {
		loaded("documents: home\n");
		const at = around(undefined, { ledAreas: () => ["sooner"] });

		localPeer(at);

		expect(at.presences.of(session)?.subjects ?? []).not.toContain("sooner");
	});

	it("names the areas a quest with no mark led", () => {
		loaded("");
		const at = around(undefined, { ledAreas: () => ["sooner"] });

		localPeer(at);

		expect(at.presences.of(session)?.subjects).toContain("sooner");
	});

	it("says whether its quest keeps its words home, for what tells of its landings", () => {
		loaded("documents: home\n");
		const kept = localPeer(around());
		expect(kept.keepsHome, "on a quest kept home").toBe(true);

		putDown(kept);

		expect(kept.keepsHome, "once it is put down").toBe(false);
	});

	it("says no word of the step it is on where nothing waits on its person", () => {
		loaded("documents: home\n");
		const at = around();
		const peer = localPeer(at);

		peer.setBusy(true);
		peer.setStep("quest", "tick the errand for Robin");

		expect(at.presences.of(session), "it says the step").toMatchObject({
			step: "quest",
		});
		const row = written();
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
	});

	it("says them as any session on a quest with no mark", () => {
		loaded("");
		const at = around();

		saysItsOwn(localPeer(at));

		expect(at.presences.of(session)).toMatchObject({
			strip: { now: { text: "Robin's errand" } },
			landings: [{ what: "Asked Robin" }],
			events: [{ title: "the errand, sooner" }],
			looks: [{ title: "Robin's errand, drawn" }],
			wants: {
				said: "Shall Robin go sooner?",
				asked: expect.stringContaining("errand"),
				ask: { choices: [{ label: "Send Robin sooner" }] },
			},
		});
	});

	it("says them for a quest whose README is not on this machine, which no mark can be read from", () => {
		loaded("documents: home\n");
		rmSync(join(root, "quests", HOME, "README.md"));
		const at = around();

		saysItsOwn(localPeer(at));

		expect(at.presences.of(session)).toMatchObject({
			strip: { now: { text: "Robin's errand" } },
			wants: { said: "Shall Robin go sooner?" },
		});
	});

	it("keeps them unsaid once the quest is put down, with the name it gave the session", () => {
		loaded("documents: home\n");
		const at = around();
		const peer = localPeer(at);
		saysItsOwn(peer);
		peer.setBusy(false);

		writeFileSync(join(root, "sessions", `${session}.json`), "{}");
		peer.refresh();

		const row = written();
		expect(
			at.presences.of(session)?.quest,
			"the quest is down",
		).toBeUndefined();
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
	});

	// A look's file outlives the session that laid it, and a start
	// carries no memory of what the last one said on its quest.
	it("says no look laid on the quest by a session that starts again off it", () => {
		loaded("documents: home\n");
		writeFileSync(join(root, "sessions", `${session}.json`), "{}");
		const at = around();
		const peer = localPeer(at);
		const laid = {
			v: 1 as const,
			at: new Date().toISOString(),
			session,
			kind: "page" as const,
			target: "https://example.test/errand",
			why: "The errand is drawn.",
			state: "waiting" as const,
		};

		peer.setLooks([
			{ ...laid, id: "look-errand", title: "Robin's errand", quest: HOME },
			{ ...laid, id: "look-own", title: "Its own" },
		]);

		expect(
			at.presences.of(session)?.looks?.map((one) => one.id),
			"the one laid on no quest is said",
		).toEqual(["look-own"]);
	});

	it("says no word of the step it was on when the quest is put down mid-run", () => {
		loaded("documents: home\n");
		const at = around();
		const peer = localPeer(at);
		peer.setBusy(true);
		peer.setStep("quest", "tick the errand for Robin");

		putDown(peer);

		expect(at.presences.of(session), "it still says the step").toMatchObject({
			step: "quest",
		});
		const row = written();
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
	});

	it("says what the session says after the quest is put down, and still none of what it said on it", () => {
		loaded("documents: home\n");
		let clock = Date.now();
		const stamp = () => new Date(clock).toISOString();
		const at = around(undefined, { now: () => clock });
		const peer = localPeer(at);
		saysItsOwn(peer, clock);
		peer.setBusy(false);
		putDown(peer);

		// Past the second a strip's time is said to.
		clock += 5000;
		peer.setStrip({ now: { text: "Reading the mail", at: clock } });
		peer.landed({ at: stamp(), ref: "notes#12", what: "Filed the mail" });
		peer.did({ at: stamp(), kind: "stage", where: "notes", title: "the mail" });
		peer.want({
			id: `question@${stamp()}`,
			kind: "question",
			since: stamp(),
			said: "Which letter first?",
			asked: "Two came.\n\nWhich letter first?",
		});
		peer.setBusy(true);
		peer.setStep("read", "the first letter");

		expect(at.presences.of(session)).toMatchObject({
			strip: { now: { text: "Reading the mail" } },
			landings: [{ what: "Filed the mail" }],
			events: [{ title: "the mail" }],
			wants: {
				said: "Which letter first?",
				asked: "Two came.\n\nWhich letter first?",
			},
			stepDetail: { detail: "Which letter first?" },
		});
		const row = written();
		expect(ITS_WORDS.filter((word) => row.includes(word))).toEqual([]);
	});

	it("says a title the session takes after the quest is put down", () => {
		loaded("documents: home\n");
		let name = TITLE;
		const at = around(() => name);
		const peer = localPeer(at);

		writeFileSync(join(root, "sessions", `${session}.json`), "{}");
		name = "Another Thing";
		peer.refresh();

		expect(at.presences.of(session)?.title).toBe(
			windowTitle("Another Thing", root),
		);
	});

	it("says no title the session took before its quest was marked", () => {
		loaded("");
		const at = around();
		const peer = localPeer(at);

		loaded("documents: home\n");
		peer.refresh();
		writeFileSync(join(root, "sessions", `${session}.json`), "{}");
		peer.refresh();

		expect(at.presences.of(session)?.title).toBeUndefined();
	});

	// The one line its README reaches its presence by: where a tree it
	// lists lies, which whoever moves sessions reads before a carry.
	it("says of rooms the path of a tree its README lists, and none of its words", () => {
		const home = join(root, "home");
		const tree = join(home, "src", "app");
		mkdirSync(tree, { recursive: true });
		loaded(
			`documents: home\ntrees:\n  - path: ${tree}\n    providerId: git\n    host: ${hostname()}\n`,
		);
		const about = around();
		const at = {
			...about,
			records: { ...about.records, trees: join(root, "cut") },
			leaving: { home, trees: join(home, "state", "trees") },
		};
		const peer = localPeer(at);

		const said = at.presences.of(session);
		peer.dispose();
		expect(said?.refusesRooms).toBe(
			"its quest holds ~/src/app, which no room takes, and a carry takes its quest's trees too",
		);
		expect(said?.worksOn, "and still its id alone").toBe(HOME);
		for (const word of ITS_WORDS) {
			expect(JSON.stringify(said), `nothing says ${word}`).not.toContain(word);
		}
	});

	it("reads no mark in the README's body", () => {
		loaded("", "\ndocuments: home\n");

		expect(published()?.questInfo?.title).toBe(TITLE);
	});
});
