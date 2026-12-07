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
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questSharesRoot } from "../../../../lib/internal/quest/workspace/workspace-root.ts";
import { localPeer } from "../../../../lib/mesh/peer.ts";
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
		`---\nid: ${HOME}\nkind: quest\nparent: null\nstatus: active\npriority: active\nrank: 1\nstarted: 2026-12-03\nupdated: 2026-12-03\nsubjects: [errand]\n${front}---\n# ${TITLE}\n\n## 📜 Summary\n\nWhy it should go sooner.\n${body}`,
	);
	mkdirSync(join(questSharesRoot(), HOME), { recursive: true });
}

/** This session's peer, its window titled as its quest names the session. */
function published() {
	const at = {
		...surroundingsAt(root),
		title: () => windowTitle(TITLE, root),
	};
	localPeer(at);
	return at.presences.of(session);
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
		});
	});

	it("says no window title where its quest's README can't be read as one", () => {
		loaded("rank: [\n");

		const said = published();

		expect(said?.questInfo, "it reads as no quest").toBeUndefined();
		expect(said?.title).toBeUndefined();
	});

	it("reads no mark in the README's body", () => {
		loaded("", "\ndocuments: home\n");

		expect(published()?.questInfo?.title).toBe(TITLE);
	});
});
