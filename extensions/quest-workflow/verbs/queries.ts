/**
 * Read-only query verbs: tree (whole forest), expand (one
 * subtree), find (by query/date/field), who (by role/name)
 * and links (incoming/outgoing for the loaded quest). Plus
 * the subdirForDocumentId helper used by focus and other
 * lifecycle verbs to map a document id to its storage
 * subdir.
 */

import { currentBootToken } from "../../../lib/internal/boot-token.ts";
import { realmSegments } from "../../../lib/internal/machine/realm.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import {
	discoverQuests,
	type QuestIndex,
} from "../../../lib/internal/quest/discovery/discovery.ts";
import {
	callLauncher,
	type HandedSession,
	handOver,
	type LauncherCall,
} from "../../../lib/internal/quest/reopening/hand-over.ts";
import { settleHere } from "../../../lib/internal/quest/reopening/reopen-in-place.ts";
import type { RestoreEntry } from "../../../lib/internal/quest/reopening/restore-file.ts";
import {
	type BootWindows,
	readWindowsNote,
	windowsNotePath,
	windowsToReopen,
} from "../../../lib/internal/quest/reopening/windows-elsewhere.ts";
import {
	restoreRecipe,
	type SessionRecord,
	shellSingleQuote,
	wasLost,
} from "../../../lib/internal/quest/sessions/session-registry.ts";
import { count } from "../../../lib/ui/count.ts";
import { OUTCOME_GLYPH } from "../../../lib/ui/outcome-glyphs.ts";
import {
	ancestorsOf,
	buildRowExpansion,
	expandQuest,
	findPeople,
	findQuestEntries,
	getQuestEntry,
	linksForLoaded,
	locateOwner,
	resolveRefQuery,
	type TreeNode,
	treeAll,
} from "../lookup.ts";
import {
	type ListingDetails,
	type ListingFlatRow,
	paginate,
	type QuestRowBrief,
	renderListing,
	renderRowBrief,
} from "../render-rows.ts";
import { pruneClosedRecords, seedLiveSessions } from "../sessions/records.ts";
import { reopenLostSessions } from "../sessions/reopen.ts";
import {
	carriedHome,
	lastBootRestorable,
	recentlyClosedSessions,
	savedSessions,
} from "../sessions/restore.ts";
import { recentSessions, sessionsAtWork } from "../sessions/views.ts";
import type { QuestState } from "../state.ts";
import { type TerminalCall, terminalOptions } from "../terminal.ts";
import {
	handedPlaceFor,
	presencesHere,
	windowPlaceFor,
} from "../window-place.ts";
import {
	ok,
	type QuestResult,
	type QuestToolParams,
	refuse,
} from "./shared.ts";

export function find(state: QuestState, params: QuestToolParams): QuestResult {
	const ALLOWED_FIELDS = ["started", "updated", "due", "eta", "activity"];
	if (params.field && !ALLOWED_FIELDS.includes(params.field)) {
		return refuse(
			`Unknown field "${params.field}". Use started, updated, due, eta or activity.`,
		);
	}
	const field = params.field as
		| "started"
		| "updated"
		| "due"
		| "eta"
		| "activity"
		| undefined;
	const matches = findQuestEntries(
		state,
		resolveRefQuery({
			query: params.query,
			since: params.since,
			until: params.until,
			field,
			priority: params.priority,
			kind: params.kind,
			status: params.status,
			parent: params.parent,
			refType: params.refType,
		}),
	);
	const view = paginate(matches, {
		limit: params.limit,
		offset: params.offset,
	});
	const rows: ListingFlatRow[] = view.rows.map(({ hit, entry }) => ({
		id: hit.id,
		kind: hit.kind as ListingFlatRow["kind"],
		status: hit.status as ListingFlatRow["status"],
		title: hit.title,
		priority: hit.priority,
		parent: entry.doc.frontMatter.parent,
		updated: hit.updated,
		depth: 0,
		...buildRowExpansion(entry),
	}));
	const rendered = rows.map((row) =>
		renderRowBrief({
			id: row.id,
			kind: row.kind,
			status: row.status,
			priority: row.priority,
			title: row.title,
		}),
	);
	const listing: ListingDetails = {
		rows,
		total: view.total,
		offset: view.offset,
		limit: view.limit,
		remaining: view.remaining,
	};
	return ok(renderListing(rendered, view), {
		listing,
		total: view.total,
		offset: view.offset,
		limit: view.limit,
		remaining: view.remaining,
	});
}

export function who(state: QuestState, params: QuestToolParams): QuestResult {
	const hits = findPeople(state, { name: params.name, role: params.role });
	const view = paginate(hits, {
		limit: params.limit,
		offset: params.offset,
	});
	const rendered = view.rows.map((h) =>
		`${h.subject} (${h.role}) - ${h.questId} ${h.questTitle ?? ""}`.trimEnd(),
	);
	const hint = params.name || params.role ? " matching filter" : "";
	if (view.total === 0) {
		return ok(`(no cast bullets${hint})`, {
			hits: view.rows,
			total: view.total,
			offset: view.offset,
			limit: view.limit,
			remaining: view.remaining,
		});
	}
	return ok(renderListing(rendered, view), {
		hits: view.rows,
		total: view.total,
		offset: view.offset,
		limit: view.limit,
		remaining: view.remaining,
	});
}

export function linksAction(
	state: QuestState,
	params: QuestToolParams,
): QuestResult {
	if (!state.questId) return refuse("Load a quest first.");
	const links = linksForLoaded(state, {
		kind: params.kind,
		pattern: params.pattern,
		priority: params.priority,
		status: params.status,
	});
	if (!links) return refuse("Could not project links for this quest.");
	const outgoingCount =
		links.outgoing.quests.length +
		links.outgoing.refs.length +
		links.outgoing.urls.length;
	const lines: string[] = [];
	lines.push(
		`Outgoing (${outgoingCount}): ${count(links.outgoing.quests.length, "quest")}, ${count(links.outgoing.refs.length, "ref")}, ${count(links.outgoing.urls.length, "url")}.`,
	);
	for (const q of links.outgoing.quests) {
		lines.push(`  -> ${q.id} ${q.title ?? ""}`.trimEnd());
	}
	for (const r of links.outgoing.refs) {
		lines.push(`  -> ${r.type}:${r.value}${r.url ? ` (${r.url})` : ""}`);
		// A ref that should have had a link and does not says so here.
		// Silently rendering it beside the ones that resolved is how 621
		// of these went unnoticed for months.
		if (r.why) lines.push(`     no link: ${r.why}`);
	}
	for (const u of links.outgoing.urls) {
		lines.push(`  -> ${u}`);
	}
	lines.push("");
	lines.push(`Incoming (${links.incoming.length}):`);
	for (const i of links.incoming) {
		const ctx = i.context ? `\n     ${i.context}` : "";
		lines.push(`  <- ${i.questId} ${i.questTitle ?? ""}${ctx}`.trimEnd());
	}
	return ok(lines.join("\n"), { links });
}

export function locate(
	state: QuestState,
	params: QuestToolParams,
): QuestResult {
	const needle = (params.id ?? params.query ?? "").trim();
	if (!needle) {
		return refuse(
			"Pass the thing to locate in `id` (or `query`): a quest id, document id, alias ref or session id.",
		);
	}
	const hits = locateOwner(state, needle);
	if (hits.length === 0) {
		return ok(`No quest owns "${needle}".`, { hits });
	}
	const lines = hits.map(
		(h) =>
			`${h.matchKind}: ${h.questId} ${h.questTitle ?? ""}`.trimEnd() +
			(h.detail ? ` (${h.detail})` : ""),
	);
	return ok(lines.join("\n"), { hits });
}

/**
 * The sessions at work right now, one row each, live first: every
 * quest's, or only the quest `id` names.
 */
export async function sessions(
	state: QuestState,
	params: QuestToolParams,
): Promise<QuestResult> {
	const only = params.id?.trim() || undefined;
	if (only !== undefined && getQuestEntry(state, only) === undefined) {
		return refuse(
			`No quest with id "${only}". Pass a quest's id, or leave id out to list every quest's sessions.`,
		);
	}
	const entries = await sessionsAtWork(state, only);
	if (entries.length === 0) {
		return ok(
			only === undefined
				? "No quests are being worked on right now."
				: `No session is at work on ${only} right now.`,
			{ sessions: [] },
		);
	}
	const lines = entries.map((e) => {
		const where = e.cwd ? ` ${e.cwd}` : "";
		return `${livenessMark(e.liveness)} ${e.questId} ${e.title ?? ""} [${e.status}]${where}`.trimEnd();
	});
	return ok(lines.join("\n"), { sessions: entries });
}

/**
 * How many terminals restore will open in one go.
 *
 * Sized above a heavy but real working set, since the crash this
 * exists for took twelve tabs, and well below the point where the
 * screen fills with windows nobody asked for. Past it the first of
 * them are opened and the rest are said, for the next call: until
 * 8 December none were opened and every line was handed back to run
 * by hand, which did nothing of what was asked.
 */
const MAX_REOPEN_AT_ONCE = 16;

/**
 * How many recently closed sessions restore lists. Enough for an
 * evening's tabs, few enough that the lost ones above stay the thing
 * the eye lands on.
 */
const RECENTLY_CLOSED_SHOWN = 10;

/**
 * The backstop under the lost sessions: what was closed on purpose in
 * the last day, as lines to run. Restore never reopens these unasked,
 * but pi reports some signals as a quit, so a tab that was taken away
 * can land here, and listing it keeps it one line away.
 */
/** How many older lost sessions a listing names before it just counts. */
const OLDER_LOST_SHOWN = 5;

/**
 * The lost sessions restore doesn't offer, since they ended before the
 * last boot did: the newest few by name, so one can still be reopened
 * with `id`, and the rest as a count.
 */
function olderLostSection(older: readonly SessionRecord[]): string[] {
	if (older.length === 0) return [];
	const shown = older.slice(0, OLDER_LOST_SHOWN);
	const rest = older.length - shown.length;
	return [
		"",
		`Lost before the last boot ended, so not offered; name one with id to reopen it (${count(older.length, "session")}):`,
		...shown.map(
			(record) =>
				`- ${record.quest ?? "(no quest)"} ${record.cwd} (session ${record.sessionId}, lost ${record.closedAt})`,
		),
		...(rest > 0 ? [`- and ${count(rest, "older one")}`] : []),
	];
}

/**
 * The windows the last boot had open on sessions other machines hold.
 * Those sessions still run there, so each is rejoined with its attach
 * words rather than reopened: the launcher's row runs them, and this
 * lists them so they can be run by hand.
 */
function elsewhereSection(joins: BootWindows | undefined): string[] {
	if (!joins || joins.windows.length === 0) return [];
	return [
		"",
		`Joined from here to a session another machine holds, still running there (${count(joins.windows.length, "window")}); rejoin each with:`,
		...joins.windows.map(
			(window) =>
				`- ${window.quest ?? window.title} on ${window.machine}: ${window.attach.join(" ")}`,
		),
	];
}

/** Sessions another machine carried here as it went away, not yet run here. */
function carriedSection(carried: readonly RestoreEntry[]): string[] {
	if (carried.length === 0) return [];
	return [
		"",
		`Carried here from a machine that went away (${count(carried.length, "session")}); open each with:`,
		...carried.map(
			(entry) =>
				`- ${entry.title} from ${entry.carried?.from ?? "another machine"}: (cd ${shellSingleQuote(entry.cwd)} && pi --session ${shellSingleQuote(entry.id)})`,
		),
	];
}

function recentlyClosedSection(closed: readonly SessionRecord[]): string[] {
	if (closed.length === 0) return [];
	const shown = closed.slice(0, RECENTLY_CLOSED_SHOWN);
	const lines = [
		"",
		`Closed in the last day, left alone unless you ask (${count(closed.length, "session")}):`,
		...restoreRecipe(shown),
	];
	if (closed.length > shown.length) {
		lines.push(`and ${closed.length - shown.length} more.`);
	}
	return lines;
}

/**
 * The sessions an `id` list names, out of those restore would list.
 *
 * Each name is a session id or the front of one, since the ids are
 * long and the listing shows them whole. A name that matches nothing
 * or matches several is refused outright rather than guessed at,
 * because a wrong guess opens a terminal.
 */
function namedSessions(
	candidates: readonly SessionRecord[],
	ids: string,
): { ok: true; records: SessionRecord[] } | { ok: false; guidance: string } {
	const picked = new Map<string, SessionRecord>();
	for (const name of ids.split(",").map((part) => part.trim())) {
		if (!name) continue;
		const matches = candidates.filter((r) => r.sessionId.startsWith(name));
		if (matches.length === 0) {
			return {
				ok: false,
				guidance: `No lost or recently closed session matches "${name}". Run reopen-sessions without id to see the ones it knows.`,
			};
		}
		if (matches.length > 1) {
			return {
				ok: false,
				guidance: `"${name}" matches more than one session: ${matches.map((r) => r.sessionId).join(", ")}. Give more of the id.`,
			};
		}
		const [match] = matches as [SessionRecord];
		picked.set(match.sessionId, match);
	}
	if (picked.size === 0) {
		return { ok: false, guidance: "id named no sessions." };
	}
	return { ok: true, records: [...picked.values()] };
}

/** Every session any quest claims, paired with the quest claiming it. */
function claimedSessions(state: QuestState) {
	const { index } = discoverQuests(state.questsRoot);
	return [...index.quests.values()].flatMap((entry) =>
		entry.doc.frontMatter.sessions.map((session) => ({
			questId: entry.doc.frontMatter.id,
			session,
		})),
	);
}

/** What restore is asked to do, and where its terminals open. */
export interface RestoreOptions extends TerminalCall {
	/** Reopen rather than list. */
	readonly act?: boolean;
	/** Session ids or unique prefixes to narrow to. */
	readonly ids?: string;
	/** The desktop launcher's call; its own `qs` call by default. */
	readonly launcher?: LauncherCall;
}

/**
 * What hands the sessions to the launcher, or nothing when they open
 * as the call or the settings say: when the call names a terminal, a
 * layout or a nesting, since the launcher opens a kitty window of its
 * own; and in a realm other than the machine's home one, since the
 * launcher holds what it opens in that realm. `PI_LAUNCHER=off` leaves
 * its own call out, as the test suite does so nothing it restores
 * reaches the person's screen.
 */
function launcherFor(
	opts: RestoreOptions,
):
	| ((sessions: readonly HandedSession[]) => Promise<number | undefined>)
	| undefined {
	if (opts.terminal?.trim() || opts.layout?.trim() || opts.nesting?.trim()) {
		return undefined;
	}
	if (realmSegments().length > 0) return undefined;
	if (!opts.launcher && process.env.PI_LAUNCHER === "off") return undefined;
	const call = opts.launcher ?? callLauncher;
	return (sessions) => handOver(sessions, call);
}

export async function restore(
	state: QuestState,
	opts: RestoreOptions = {},
): Promise<QuestResult> {
	// Seed before asking, so tabs that were already open when the
	// registry arrived are known to be open rather than absent, and
	// prune after, so a window that has passed is not carried by every
	// later read.
	seedLiveSessions(claimedSessions(state));
	const saved = savedSessions();
	// Only what the last boot's end took away is offered: on 29 October
	// restore offered 55 sessions going back to the 19th, and nobody
	// could trust it to bring back just what was open.
	const { offered, older } = lastBootRestorable(saved);
	const allClosed = recentlyClosedSessions();
	pruneClosedRecords(state.sessionRetentionDays);
	// Naming sessions makes them the whole set: listed alone, and the
	// ones force reopens, whichever list they came from.
	let toRestore = offered;
	let closed = allClosed;
	let olderLost = older;
	if (opts.ids !== undefined) {
		const named = namedSessions([...offered, ...older, ...allClosed], opts.ids);
		if (!named.ok) return refuse(named.guidance);
		toRestore = named.records;
		closed = [];
		olderLost = [];
	}
	const thisBoot = currentBootToken();
	const joins =
		opts.ids === undefined
			? windowsToReopen(
					readWindowsNote(windowsNotePath(stateDir("quest-workflow"))),
					thisBoot,
					offered[0]?.process?.bootToken,
				)
			: undefined;
	const closedSection = [
		...elsewhereSection(joins),
		...(opts.ids === undefined
			? carriedSection(carriedHome(state.questsRoot))
			: []),
		...olderLostSection(olderLost),
		...recentlyClosedSection(closed),
	];
	if (toRestore.length === 0) {
		return ok(
			[
				joins && joins.windows.length > 0
					? "No session here was running when the last boot ended."
					: "No session was running when the last boot ended; nothing to reopen.",
				...closedSection,
			].join("\n"),
			{ restore: { toRestore: [], recipe: [], recentlyClosed: closed } },
		);
	}
	const recipe = restoreRecipe(toRestore, saved);
	const rows = toRestore.map(
		(record) =>
			`- ${record.quest ?? "(no quest)"} ${record.cwd} (session ${record.sessionId}, ${wasLost(record) ? "lost" : "closed"} ${record.closedAt}${saved(record.sessionId) ? "" : `; pi never saved it, so it starts fresh${record.quest ? " on its quest" : ""}`})`,
	);
	const read = await terminalOptions(
		{ ...opts, dryRun: opts.dryRun === true || !opts.act },
		{
			...(state.questId ? { questId: state.questId } : {}),
			...(toRestore[0]?.cwd ? { cwd: toRestore[0].cwd } : {}),
		},
	);
	if (!read.ok) return refuse(read.refusal);
	const launcher = launcherFor(opts);
	const { index } = discoverQuests(state.questsRoot);
	const presences = presencesHere();
	const reopenWith = {
		...read.options,
		...(read.layout ? { layout: read.layout } : {}),
		saved,
		...(launcher ? { handOver: launcher } : {}),
		// A restart replaces the session's window rather than adding one.
		settle: (sessions: readonly string[]) => settleHere(sessions),
		handedPlaceOf: (record: SessionRecord) =>
			record.quest ? handedPlaceFor(record.quest, index) : {},
		placeOf: (record: SessionRecord) =>
			record.quest
				? windowPlaceFor(
						record.quest,
						record.cwd,
						index,
						presences,
						record.sessionId,
					)
				: undefined,
	};
	if (!opts.act || opts.dryRun) {
		// Planning opens nothing, so the listing can say how force would
		// open them, which is the question a person asks before passing it.
		const planned = await reopenLostSessions(toRestore, reopenWith);
		const how = planned.used
			? [
					"",
					`force would open them through ${planned.used}.`,
					...(launcher
						? [
								"First it would hand those pi saved to the launcher, which puts each back where it sat; any the launcher doesn't take open as above.",
							]
						: []),
					...(toRestore.length > MAX_REOPEN_AT_ONCE
						? [
								`force opens the first ${MAX_REOPEN_AT_ONCE} of them and names the rest for the next call.`,
							]
						: []),
					...planned.notes.map((note) => `Note: ${note}.`),
				]
			: planned.failed.length > 0
				? ["", `force could not open them: ${planned.failed[0]?.reason}.`]
				: [];
		const body = [
			`${count(toRestore.length, "session")} to reopen:`,
			...rows,
			...how,
			"",
			"Run to reopen them, or pass force to have restore do it:",
			...recipe,
			...closedSection,
		].join("\n");
		return ok(body, {
			restore: { toRestore, recipe, recentlyClosed: closed, planned },
		});
	}
	// A registry that has gone wrong, or a machine off for a month,
	// should not turn one verb into a screenful of windows, so one call
	// opens so many and names the rest by id. The next call is given
	// those ids: left to take whatever was still lost, it handed out
	// again any of these not yet seen running, ahead of the rest.
	const opening = toRestore.slice(0, MAX_REOPEN_AT_ONCE);
	const left = toRestore.slice(MAX_REOPEN_AT_ONCE);
	const outcome = await reopenLostSessions(opening, reopenWith);
	const lines = [
		`Reopened ${outcome.reopened.length + outcome.fresh.length} of ${count(opening.length, "session")}${outcome.used ? `, through ${outcome.used}` : ""}.`,
		...outcome.notes.map((note) => `Note: ${note}.`),
	];
	if (outcome.woken.length > 0) {
		lines.push(
			"",
			"Woken in their own windows, where their holders kept them parked:",
			...outcome.woken.map((id) => `- ${id}`),
		);
	}
	if (outcome.running.length > 0) {
		lines.push(
			"",
			"Left alone, since a holder already runs them:",
			...outcome.running.map((id) => `- ${id}`),
		);
	}
	if (outcome.hosted.length > 0) {
		lines.push(
			"",
			"Left alone, since a host holds them; reach each with the launcher's Go To or its line:",
			...outcome.hosted.map(
				(each) =>
					`- ${each.sessionId} (${each.host}): ${each.attach.join(" ")}`,
			),
		);
	}
	if (outcome.fresh.length > 0) {
		lines.push(
			"",
			"Started fresh on their quests, since pi never saved them:",
			...outcome.fresh.map(
				(each) => `- ${each.sessionId}: ${each.quest ?? "(no quest)"}`,
			),
		);
	}
	if (outcome.unconfirmed.length > 0) {
		lines.push(
			"",
			`Opened but not yet seen running (${count(outcome.unconfirmed.length, "session")}); look at their terminals:`,
			...outcome.unconfirmed.map((id) => `- ${id}`),
		);
	}
	if (outcome.failed.length > 0) {
		lines.push(
			"",
			"Could not reopen these; run the lines by hand:",
			...outcome.failed.map((f) => `- ${f.sessionId}: ${f.reason}`),
			...restoreRecipe(
				opening.filter((r) =>
					outcome.failed.some((f) => f.sessionId === r.sessionId),
				),
				saved,
			),
		);
	}
	if (left.length > 0) {
		const next = left.slice(0, MAX_REOPEN_AT_ONCE);
		lines.push(
			"",
			`${left.length} more ${left.length === 1 ? "session was" : "sessions were"} lost, past the ${MAX_REOPEN_AT_ONCE} one call opens. Where the person asked for every one back, reopen-sessions with force and id ${next.map((record) => record.sessionId).join(",")} opens ${next.length < left.length ? `the next ${next.length}` : "them"}, or run:`,
			...restoreRecipe(left, saved),
		);
	}
	return ok(lines.join("\n"), {
		restore: {
			...outcome,
			recipe,
			left: left.map((record) => record.sessionId),
		},
	});
}

export async function recent(state: QuestState): Promise<QuestResult> {
	const { rows, total } = await recentSessions(state);
	if (rows.length === 0) {
		return ok("No recent pi sessions on any quest.", { recent: [] });
	}
	const lines = rows.map((r) => {
		const where = r.cwd ? ` ${r.cwd}` : "";
		const resume = r.cwd ? `  → pi --session ${r.sessionId}` : "";
		return `${livenessMark(r.liveness)} ${r.questId} ${r.title ?? ""} [${r.liveness}]${where}${resume}`.trimEnd();
	});
	// Say what was cut. The cap used to trim silently, so a listing
	// that was missing the session you wanted looked exactly like a
	// listing that had everything.
	const capped =
		total > rows.length
			? ["", `Showing ${rows.length} of ${total} sessions.`]
			: [];
	return ok([...lines, ...capped].join("\n"), { recent: rows, total });
}

/** Glyph for a workspace row's liveness. */
function livenessMark(liveness: string): string {
	switch (liveness) {
		case "live":
			return "\u25cf"; // filled circle
		case "idle":
			return "\u25cb"; // hollow circle
		case "dead":
			// Its process went without concluding: the one cross for anything
			// that ended badly.
			return OUTCOME_GLYPH.failed;
		case "conflicted":
			return "\u26a0"; // warning sign
		default:
			return "?"; // unknown
	}
}

export function ancestors(
	state: QuestState,
	params: QuestToolParams,
): QuestResult {
	const id = (params.id ?? state.questId ?? "").trim();
	if (!id) {
		return refuse("Load a quest first, or pass the quest `id` to trace up.");
	}
	const chain = ancestorsOf(state, id);
	if (chain === undefined) {
		return refuse(`No quest with id "${id}".`);
	}
	if (chain.length === 0) {
		return ok(`${id} is top-level; it has no ancestors.`, { ancestors: [] });
	}
	const lines = chain.map((a, i) =>
		`${"  ".repeat(i)}-> ${a.id} ${a.title ?? ""} [${a.status}]`.trimEnd(),
	);
	return ok(lines.join("\n"), { ancestors: chain });
}

export function tree(state: QuestState, _params: QuestToolParams): QuestResult {
	const { index } = discoverQuests(state.questsRoot);
	const nodes = treeAll(index);
	return renderTreeAsListing(index, nodes);
}

export function expand(
	state: QuestState,
	params: QuestToolParams,
): QuestResult {
	const id = params.id ?? state.questId;
	if (!id) {
		return refuse("Pass a quest id in `id` or load one first.");
	}
	const { index } = discoverQuests(state.questsRoot);
	const node = expandQuest(index, id);
	if (!node) return refuse(`No quest with id "${id}".`);
	return renderTreeAsListing(index, [node]);
}

function renderTreeAsListing(
	index: QuestIndex,
	nodes: TreeNode[],
): QuestResult {
	if (nodes.length === 0) return ok("(no quests)");
	const rows: ListingFlatRow[] = [];
	const briefLines: string[] = [];
	const visit = (node: TreeNode, depth: number): void => {
		const indent = "  ".repeat(depth);
		const brief: QuestRowBrief = {
			id: node.id,
			kind: node.kind as QuestRowBrief["kind"],
			status: node.status as QuestRowBrief["status"],
			priority: node.priority,
			title: node.title,
		};
		briefLines.push(`${indent}${renderRowBrief(brief)}`);
		const entry = index.quests.get(node.id);
		if (entry) {
			rows.push({
				...brief,
				priority: node.priority,
				parent: entry.doc.frontMatter.parent,
				updated: entry.doc.frontMatter.updated,
				depth,
				...buildRowExpansion(entry),
			});
		} else {
			// The node exists in the tree but discovery dropped
			// the entry. Surface a sparse row so the expanded
			// view still reflects every brief row.
			rows.push({
				...brief,
				priority: node.priority,
				parent: null,
				updated: "",
				depth,
			});
		}
		for (const child of node.children) visit(child, depth + 1);
	};
	for (const node of nodes) visit(node, 0);
	const listing: ListingDetails = {
		rows,
		total: rows.length,
		offset: 0,
		limit: rows.length,
		remaining: 0,
	};
	return ok(briefLines.join("\n"), { listing });
}

/** Map a document id's prefix to its storage subdir. */
export function subdirForDocumentId(id: string): string | undefined {
	const prefix = id.split("-")[0];
	switch (prefix) {
		case "PLAN":
			return "plans";
		case "RSCH":
			return "research";
		case "BRIF":
			return "briefs";
		case "RPRT":
			return "reports";
		default:
			return undefined;
	}
}
