/**
 * A machine as the trees that go along with a quest's last session
 * are read from it: its quest store, session records, tree records
 * and handover, each a folder of a case's own, and what its hosts'
 * rosters keep.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { createTreeMemory } from "../../../../../lib/core/work/memory.ts";
import type { AlongPlaces } from "../../../../../lib/internal/carry/quest-trees-along.ts";
import { serializeQuestFrontMatter } from "../../../../../lib/internal/quest/documents/frontmatter.ts";
import type { SessionRecord } from "../../../../../lib/internal/quest/sessions/session-registry.ts";
import type { RostersRead } from "../../../../../lib/internal/session/host-holds.ts";
import { folder } from "./machines.ts";

export const QUEST = "QEST-20261210-ALONGL";
export const OTHER = "QEST-20261210-OTHERL";

/** The time every case is asked at. */
export const NOW = Date.parse("2026-12-10T12:00:00.000Z");

/** Closed by its own choice, an hour before {@link NOW}. */
export const QUIT: Partial<SessionRecord> = {
	closedAt: "2026-12-10T11:00:00.000Z",
	endReason: "quit",
};

/** What the rosters here keep, where every one was read: `kept`, by its host. */
export const rostersKeep = (
	...kept: [session: string, host: string][]
): RostersRead => ({ holds: new Map(kept), unread: [] });

/**
 * A machine's stores, each a folder of its own among `made`, and a
 * home; no host keeps anything on it unless a case says one does.
 */
export function alongMachine(
	made: string[],
): AlongPlaces & { readonly handover: string } {
	return {
		quests: folder(made, "quests"),
		registry: folder(made, "registry"),
		records: folder(made, "records"),
		handover: folder(made, "handover"),
		home: folder(made, "home"),
		now: () => NOW,
		rosters: () => rostersKeep(),
	};
}

/**
 * As {@link alongMachine}, but what its hosts' rosters keep is read
 * from this machine's own roster folder, as a carry reads it.
 */
export function machineOfOwnRosters(
	made: string[],
): AlongPlaces & { readonly handover: string } {
	const { rosters: _given, ...places } = alongMachine(made);
	return places;
}

/** Writes `quest`'s README in `at`, listing `trees`, this machine's unless `host` names another. */
export function lists(
	at: AlongPlaces,
	quest: string,
	trees: readonly string[],
	host: string = hostname(),
): void {
	mkdirSync(join(at.quests, quest), { recursive: true });
	writeFileSync(
		join(at.quests, quest, "README.md"),
		`${serializeQuestFrontMatter({
			id: quest,
			kind: "quest",
			parent: null,
			status: "active",
			priority: "active",
			rank: 1,
			started: "2026-12-10",
			updated: "2026-12-10",
			aliases: [],
			sessions: [],
			trees: trees.map((path) => ({ path, providerId: "git", host })),
		})}\n# Along\n`,
	);
}

/** A folder under `at`'s home, made, as a tree stands. */
export function tree(at: AlongPlaces, name: string): string {
	const path = join(at.home, "src", name);
	mkdirSync(path, { recursive: true });
	return path;
}

/** The quest workflow's record of `id` on `quest` in `at`, with `more` laid over it. */
export function recorded(
	at: AlongPlaces,
	id: string,
	quest: string,
	more: Partial<SessionRecord> = {},
): void {
	writeFileSync(
		join(at.registry, `${id}.json`),
		JSON.stringify({
			sessionId: id,
			instanceId: "i-1",
			cwd: "/home/joel",
			quest,
			openedAt: "2026-12-09T20:00:00.000Z",
			...more,
		}),
	);
}

/** Record in `at` that the sessions `ids` hold `path`. */
export function holds(
	at: AlongPlaces,
	path: string,
	ids: readonly string[],
): void {
	createTreeMemory(at.records).remember({
		identity: { key: `held-${ids.join("-")}-${path}`, shareable: false },
		path,
		providerId: "git",
		sessions: [...ids],
	});
}

/** A tree record in `at` of `path`, its `sessions` written as given. */
export function writeRecord(
	at: AlongPlaces,
	key: string,
	path: string,
	sessions: unknown,
): void {
	writeFileSync(
		join(at.records, `${key}.json`),
		JSON.stringify({
			identity: { key, shareable: false },
			path,
			providerId: "git",
			sessions,
		}),
	);
}

/**
 * A tree of {@link QUEST}'s in `at` as one a session that then quit
 * had cut: listed, recorded, its holder closed on purpose.
 */
export function cutByOneThatQuit(at: AlongPlaces, name: string): string {
	const path = tree(at, name);
	recorded(at, `s-cut-${name}`, QUEST, QUIT);
	holds(at, path, [`s-cut-${name}`]);
	return path;
}
