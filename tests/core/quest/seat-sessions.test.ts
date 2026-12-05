/**
 * A room's sessions of a quest kept beside its README: attaching,
 * detaching and pruning there write no session into the README, and
 * every reader of the quest still finds them.
 */

import { execFileSync } from "node:child_process";
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	symlinkSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	attachSessionInQuestDir,
	detachSessionInQuestDir,
	renameSessionInQuestDir,
} from "../../../lib/core/quest/lifecycle.ts";
import {
	clearDiscoveryCache,
	discoverQuests,
} from "../../../lib/internal/quest/discovery/discovery.ts";
import { mutateQuestFrontMatter } from "../../../lib/internal/quest/fields/mutate.ts";
import {
	keepSeatSessions,
	readSeatSessions,
	seatSessionsPath,
} from "../../../lib/internal/quest/sessions/seat-sessions.ts";
import { prunePhantomSessions } from "../../../lib/internal/quest/sessions/session-liveness.ts";
import type { QuestSession } from "../../../lib/quest/index.ts";
import {
	LONG_AGO,
	questOnDisk,
	seedQuest,
	useQuestsRoot,
} from "./support/quests.ts";

const state = useQuestsRoot();

afterEach(() => {
	vi.unstubAllEnvs();
});

const FIRST = "2026-01-01T00:00:00.000Z";
const HOME: QuestSession = { id: "home", started: FIRST, status: "active" };
const SEAT: QuestSession = { id: "seat", started: FIRST, status: "active" };

/** The README of the quest in `questDir`, byte for byte. */
function readme(questDir: string): string {
	return readFileSync(join(questDir, "README.md"), "utf8");
}

/** The sessions the index holds for the quest in `questDir`. */
function indexed(questDir: string): QuestSession[] {
	const { index } = discoverQuests(state().questsRoot);
	const entry = [...index.quests.values()].find((q) => q.dir === questDir);
	if (!entry) throw new Error(`${questDir} is not in the index`);
	return entry.doc.frontMatter.sessions;
}

describe("on a room", () => {
	beforeEach(() => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", "/run/mycelium/worker.sock");
		clearDiscoveryCache();
	});

	it("attaches a session beside the README, whose bytes stay as they were", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		const before = readme(dir);

		expect(attachSessionInQuestDir(dir, SEAT)).toEqual({
			ok: true,
			added: true,
		});

		expect(readme(dir)).toBe(before);
		expect(readSeatSessions(dir)).toEqual({ sessions: [SEAT], gone: [] });
	});

	it("shows the index a session attached since its last walk", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		expect(indexed(dir)).toEqual([HOME]);

		attachSessionInQuestDir(dir, SEAT);
		expect(indexed(dir)).toEqual([HOME, SEAT]);

		detachSessionInQuestDir(dir, "seat");
		expect(indexed(dir)).toEqual([HOME, { ...SEAT, status: "detached" }]);
	});

	it("shows the index what another pi of the room kept since its last walk", () => {
		const dir = seedQuest(state(), "A");
		keepSeatSessions(dir, { sessions: [SEAT], gone: [] });
		expect(indexed(dir)).toEqual([SEAT]);

		const second = { ...SEAT, id: "seat-2" };
		keepSeatSessions(dir, { sessions: [SEAT, second], gone: [] });

		expect(indexed(dir)).toEqual([SEAT, second]);
	});

	// The round on #2882: a fenced command can write a quest's
	// attachments, and a pipe read by its name held every walk.
	it("walks past a pipe planted under its file's name, reading the README's list", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		const path = seatSessionsPath(dir);
		mkdirSync(dirname(path), { recursive: true });
		execFileSync("mkfifo", [path]);

		expect(indexed(dir)).toEqual([HOME]);
	});

	it("keeps the body of a quest whose sessions are laid over, read from its file", () => {
		const dir = seedQuest(state(), "A", {}, "\nWords of the body.\n");
		attachSessionInQuestDir(dir, SEAT);
		const { index } = discoverQuests(state().questsRoot);
		const entry = [...index.quests.values()].find((q) => q.dir === dir);
		expect(entry?.doc.body).toContain("Words of the body.");
		expect(entry?.doc.title).toBe("A");
	});

	it("writes nothing for an attach that changes nothing", () => {
		const dir = seedQuest(state(), "A");
		attachSessionInQuestDir(dir, SEAT);
		const path = join(dir, "attachments");
		const before = readFileSync(
			join(path, `sessions-from-${hostname().split(".")[0]}.json`),
			"utf8",
		);
		expect(attachSessionInQuestDir(dir, SEAT)).toEqual({
			ok: true,
			added: false,
		});
		expect(
			readFileSync(
				join(path, `sessions-from-${hostname().split(".")[0]}.json`),
				"utf8",
			),
		).toBe(before);
	});

	it("detaches a session home attached without touching the README", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		const before = readme(dir);

		expect(detachSessionInQuestDir(dir, "home")).toEqual({
			ok: true,
			detached: true,
		});

		expect(readme(dir)).toBe(before);
		expect(indexed(dir)).toEqual([{ ...HOME, status: "detached" }]);
		// Said again, it finds the session detached already.
		expect(detachSessionInQuestDir(dir, "home")).toEqual({
			ok: true,
			detached: false,
		});
	});

	it("renames a session beside the README", () => {
		const dir = seedQuest(state(), "A");
		attachSessionInQuestDir(dir, SEAT);
		renameSessionInQuestDir(dir, "seat", "the seat");
		expect(indexed(dir)).toEqual([{ ...SEAT, name: "the seat" }]);
		expect(questOnDisk(dir).sessions).toEqual([]);
	});

	it("takes a session out by naming it gone, the README still holding it", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME, SEAT] });
		const before = readme(dir);

		mutateQuestFrontMatter(dir, (fm) => ({
			...fm,
			sessions: fm.sessions.filter((s) => s.id !== "seat"),
		}));

		expect(readme(dir)).toBe(before);
		expect(readSeatSessions(dir)).toEqual({ sessions: [], gone: ["seat"] });
		expect(indexed(dir)).toEqual([HOME]);
	});

	it("stamps no day on a README for a change of sessions alone", () => {
		const dir = seedQuest(state(), "A");
		attachSessionInQuestDir(dir, SEAT);
		expect(questOnDisk(dir).updated).toBe(LONG_AGO);
	});

	// The round on #2882: a touch hands back what it was handed to have
	// the day stamped, and read as "sessions alone" it stamped none.
	it("stamps the day for a transform that changes nothing, as a touch means to", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		attachSessionInQuestDir(dir, SEAT);

		const result = mutateQuestFrontMatter(dir, (fm) => fm);

		const written = questOnDisk(dir);
		expect(written.updated).not.toBe(LONG_AGO);
		expect(written.sessions).toEqual([HOME]);
		expect(result.ok && result.fm.sessions).toEqual([HOME, SEAT]);
	});

	// Root opens whatever a file's mode says, so the refusal can't be had
	// as root; the builders and the gate run as a user.
	it.skipIf(process.getuid?.() === 0)(
		"refuses a write where its file can't be read, leaving both as they lie",
		() => {
			const dir = seedQuest(state(), "A", { sessions: [HOME] });
			attachSessionInQuestDir(dir, SEAT);
			const path = seatSessionsPath(dir);
			const kept = readFileSync(path, "utf8");
			const before = readme(dir);
			chmodSync(path, 0o000);
			let result: ReturnType<typeof mutateQuestFrontMatter>;
			try {
				result = mutateQuestFrontMatter(dir, (fm) => ({
					...fm,
					priority: "driving",
					sessions: [...fm.sessions, { ...SEAT, id: "seat-2" }],
				}));
			} finally {
				chmodSync(path, 0o644);
			}

			expect(result.ok, "the write was taken").toBe(false);
			expect(!result.ok && result.guidance).toContain(
				"it can't be read (EACCES)",
			);
			expect(readme(dir)).toBe(before);
			expect(readFileSync(path, "utf8")).toBe(kept);
		},
	);

	it("writes nothing, the README neither, through an attachments folder that is a link", () => {
		const dir = seedQuest(state(), "A");
		const elsewhere = mkdtempSync(join(tmpdir(), "seat-elsewhere-"));
		symlinkSync(elsewhere, join(dir, "attachments"));
		const before = readme(dir);

		const result = mutateQuestFrontMatter(dir, (fm) => ({
			...fm,
			priority: "driving",
			sessions: [...fm.sessions, SEAT],
		}));

		expect(result.ok, "the write was taken").toBe(false);
		expect(!result.ok && result.guidance).toContain("is a link or no folder");
		expect(
			attachSessionInQuestDir(dir, SEAT).ok,
			"an attach alone was taken",
		).toBe(false);
		expect(readdirSync(elsewhere)).toEqual([]);
		expect(readme(dir)).toBe(before);
		rmSync(elsewhere, { recursive: true, force: true });
	});

	it("writes the README for what else changed, with the sessions it held", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });

		const result = mutateQuestFrontMatter(dir, (fm) => ({
			...fm,
			priority: "driving",
			sessions: [...fm.sessions, SEAT],
		}));

		const written = questOnDisk(dir);
		expect(written.priority).toBe("driving");
		expect(written.updated).not.toBe(LONG_AGO);
		expect(written.sessions).toEqual([HOME]);
		expect(readSeatSessions(dir)).toEqual({ sessions: [SEAT], gone: [] });
		expect(result.ok && result.fm.sessions).toEqual([HOME, SEAT]);
	});

	it("hands a transform the sessions as the room reads them", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		attachSessionInQuestDir(dir, SEAT);
		let handed: QuestSession[] = [];
		mutateQuestFrontMatter(dir, (fm) => {
			handed = fm.sessions;
			return undefined;
		});
		expect(handed).toEqual([HOME, SEAT]);
	});
});

describe("on a machine a person sits at", () => {
	beforeEach(() => {
		vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
		clearDiscoveryCache();
	});

	it("writes a session into the README and keeps nothing beside it", () => {
		const dir = seedQuest(state(), "A", { sessions: [HOME] });
		attachSessionInQuestDir(dir, SEAT);
		expect(questOnDisk(dir).sessions).toEqual([HOME, SEAT]);
		expect(readSeatSessions(dir)).toBeUndefined();
		expect(indexed(dir)).toEqual([HOME, SEAT]);
	});
});

describe("prunePhantomSessions", () => {
	const process = { pid: 7, startToken: "t" };

	it("keeps a detached session another machine ran, whose log lies there", () => {
		const away: QuestSession = {
			id: "away",
			status: "detached",
			process: { ...process, hostId: "optimus" },
		};
		const here: QuestSession = {
			id: "here",
			status: "detached",
			process: { ...process, hostId: "room-7" },
		};
		const unsaid: QuestSession = { id: "unsaid", status: "detached" };
		expect(
			prunePhantomSessions([away, here, unsaid], () => false, "room-7"),
		).toEqual({ kept: [away], removed: [here, unsaid] });
	});
});
