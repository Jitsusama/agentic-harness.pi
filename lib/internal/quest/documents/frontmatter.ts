/**
 * Front-matter parser and serializer for quest READMEs
 * and quest documents.
 *
 * The block is YAML between two `---` fences. We use the
 * `yaml` library for parsing and serialization, and then
 * project the result onto the typed `QuestFrontMatter` /
 * `DocumentFrontMatter` shapes the rest of the library
 * works with.
 *
 * Validation rules:
 *
 * - Required scalars must be present; missing or invalid
 *   ones yield `undefined` from the parser so callers can
 *   surface a clean error.
 * - Enums (kind, status, priority, stage) are strict; an
 *   unknown value is rejected.
 * - Aliases serialize as objects (`{type, value}`) rather
 *   than `type:value` strings, so consumers don't have to
 *   reparse them.
 * - Sessions serialize as objects with `id` plus optional
 *   `name`, `cwd`, `started` and `status` fields.
 * - Optional fields (`due`, `eta`, etc.) only appear in the
 *   output when set.
 *
 * Long because it reads and writes the same two shapes: each
 * field's parser is in the same file as the keys its
 * serializer writes, so a field added on one side is found
 * missing from the other in one file, and the round-trip
 * test over every field fails until both sides hold it.
 */

import { parse as parseYaml, stringify as stringifyYaml } from "yaml";
import { isOwner } from "../../../core/process/index.ts";
import type {
	DocumentFrontMatter,
	DocumentKind,
	DocumentStage,
	PendingPrune,
	QuestAlias,
	QuestFrontMatter,
	QuestKind,
	QuestPriority,
	QuestSession,
	QuestStatus,
	QuestTree,
	SessionStatus,
} from "../../../quest/types.ts";

const QUEST_KINDS: QuestKind[] = ["quest", "subquest", "sidequest"];
const QUEST_STATUSES: QuestStatus[] = [
	"active",
	"paused",
	"blocked",
	"concluded",
	"retired",
];
const QUEST_PRIORITIES: QuestPriority[] = [
	"driving",
	"active",
	"queued",
	"bench",
	"someday",
];
const DOCUMENT_KINDS: DocumentKind[] = ["plan", "research", "brief", "report"];
const DOCUMENT_STAGES: DocumentStage[] = [
	"think",
	"draft",
	"build",
	"concluded",
	"retired",
];
const SESSION_STATUSES: SessionStatus[] = ["active", "detached"];

/**
 * Split a text into the front-matter block (raw YAML) and the body.
 *
 * It walks line boundaries in place rather than splitting the text into
 * lines, because discovery runs this over every README and document in
 * the quest tree and the body is usually most of the text.
 */
export function splitFrontMatter(
	text: string,
): { fmText: string; body: string } | undefined {
	const lineEnd = (start: number): number => {
		const end = text.indexOf("\n", start);
		return end === -1 ? text.length : end;
	};
	const isFence = (start: number, end: number): boolean =>
		text.slice(start, end).trim() === "---";

	const openEnd = lineEnd(0);
	if (!isFence(0, openEnd)) return undefined;
	const blockStart = openEnd + 1;
	for (let start = blockStart; start <= text.length; ) {
		const end = lineEnd(start);
		if (isFence(start, end)) {
			const fmText = text.slice(blockStart, Math.max(blockStart, start - 1));
			let body = text.slice(end + 1);
			if (body.startsWith("\n")) body = body.slice(1);
			return { fmText, body };
		}
		start = end + 1;
	}
	return undefined;
}

function parseFrontMatterBlock(
	text: string,
): Record<string, unknown> | undefined {
	const split = splitFrontMatter(text);
	if (!split) return undefined;
	let raw: unknown;
	try {
		raw = parseYaml(split.fmText) ?? {};
	} catch {
		return undefined;
	}
	if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
		return undefined;
	}
	return raw as Record<string, unknown>;
}

function asEnum<T extends string>(value: unknown, options: T[]): T | undefined {
	if (typeof value !== "string") return undefined;
	return options.includes(value as T) ? (value as T) : undefined;
}

function asString(value: unknown): string | undefined {
	return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isFinite(value)) return value;
	if (typeof value === "string") {
		const n = Number(value);
		return Number.isFinite(n) ? n : undefined;
	}
	return undefined;
}

function parseAliasValue(raw: unknown): QuestAlias | undefined {
	if (typeof raw === "string") {
		const colon = raw.indexOf(":");
		if (colon <= 0) return undefined;
		const type = raw.slice(0, colon).trim();
		const value = raw.slice(colon + 1).trim();
		if (!type || !value) return undefined;
		return { type, value };
	}
	if (raw && typeof raw === "object" && !Array.isArray(raw)) {
		const obj = raw as Record<string, unknown>;
		const type = asString(obj.type);
		const value = asString(obj.value);
		if (type && value) return { type, value };
	}
	return undefined;
}

function parseAliases(raw: unknown): QuestAlias[] {
	if (!Array.isArray(raw)) return [];
	const out: QuestAlias[] = [];
	for (const entry of raw) {
		const alias = parseAliasValue(entry);
		if (alias) out.push(alias);
	}
	return out;
}

function parseSession(raw: unknown): QuestSession | undefined {
	if (typeof raw === "string") {
		return raw.length > 0 ? { id: raw } : undefined;
	}
	if (raw && typeof raw === "object" && !Array.isArray(raw)) {
		const obj = raw as Record<string, unknown>;
		const id = asString(obj.id);
		if (!id) return undefined;
		const session: QuestSession = { id };
		const name = asString(obj.name);
		if (name) session.name = name;
		const cwd = asString(obj.cwd);
		if (cwd) session.cwd = cwd;
		const started = asString(obj.started);
		if (started) session.started = started;
		const status = asEnum(obj.status, SESSION_STATUSES);
		if (status) session.status = status;
		if (obj.deliberate === true) session.deliberate = true;
		const instanceId = asString(obj.instanceId);
		if (instanceId) session.instanceId = instanceId;
		const process = parseSessionProcess(obj.process);
		if (process) session.process = process;
		const terminal = parseSessionTerminal(obj.terminal);
		if (terminal) session.terminal = terminal;
		return session;
	}
	return undefined;
}

function parseSessionProcess(
	raw: unknown,
): QuestSession["process"] | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const obj = raw as Record<string, unknown>;
	const hostId = asString(obj.hostId);
	const startToken = asString(obj.startToken);
	const pid = typeof obj.pid === "number" ? obj.pid : undefined;
	if (!hostId || pid === undefined || !startToken) return undefined;
	// The boot token is optional on both sides: a record written before
	// it was captured stays valid, and reading it back is what lets a
	// pre-reboot session be retired without probing a meaningless pid.
	const bootToken = asString(obj.bootToken);
	// Ticks are kept only when they are a count, so a malformed field is
	// dropped rather than deciding anything.
	const startTicks =
		typeof obj.startTicks === "number" && Number.isSafeInteger(obj.startTicks)
			? obj.startTicks
			: undefined;
	const hosted = obj.hosted;
	if (hosted !== undefined && !isHostedProcess(hosted)) return undefined;
	return {
		hostId,
		pid,
		startToken,
		...(hosted ? { hosted } : {}),
		...(bootToken ? { bootToken } : {}),
		...(startTicks !== undefined ? { startTicks } : {}),
	};
}

function isHostedProcess(
	value: unknown,
): value is NonNullable<NonNullable<QuestSession["process"]>["hosted"]> {
	return (
		!!value &&
		typeof value === "object" &&
		"host" in value &&
		typeof value.host === "string" &&
		value.host.length > 0 &&
		"session" in value &&
		typeof value.session === "string" &&
		value.session.length > 0 &&
		"owner" in value &&
		isOwner(value.owner)
	);
}

function parseSessionTerminal(
	raw: unknown,
): QuestSession["terminal"] | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const obj = raw as Record<string, unknown>;
	const driverId = asString(obj.driverId);
	const value = asString(obj.value);
	if (!driverId || !value) return undefined;
	const terminal: NonNullable<QuestSession["terminal"]> = { driverId, value };
	const scope = asString(obj.scope);
	if (scope) terminal.scope = scope;
	const hostId = asString(obj.hostId);
	if (hostId) terminal.hostId = hostId;
	return terminal;
}

function parseSessions(raw: unknown): QuestSession[] {
	if (!Array.isArray(raw)) return [];
	const out: QuestSession[] = [];
	for (const entry of raw) {
		const session = parseSession(entry);
		if (session) out.push(session);
	}
	return out;
}

function parseTree(raw: unknown): QuestTree | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const obj = raw as Record<string, unknown>;
	const path = asString(obj.path);
	const providerId = asString(obj.providerId);
	if (!path || !providerId) return undefined;
	const tree: QuestTree = { path, providerId };
	const branch = asString(obj.branch);
	if (branch) tree.branch = branch;
	const repoRoot = asString(obj.repoRoot);
	if (repoRoot) tree.repoRoot = repoRoot;
	if (Array.isArray(obj.zones)) {
		const zones: string[] = [];
		for (const z of obj.zones) {
			const zone = asString(z);
			if (zone) zones.push(zone);
		}
		if (zones.length > 0) tree.zones = zones;
	}
	const origin = asString(obj.origin);
	if (origin === "scaffolded" || origin === "adopted") tree.origin = origin;
	const host = asString(obj.host);
	if (host) tree.host = host;
	return tree;
}

function parseTrees(raw: unknown): QuestTree[] {
	if (!Array.isArray(raw)) return [];
	const out: QuestTree[] = [];
	for (const entry of raw) {
		const tree = parseTree(entry);
		if (tree) out.push(tree);
	}
	return out;
}

function parsePendingPruneEntry(raw: unknown): PendingPrune | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const obj = raw as Record<string, unknown>;
	const path = asString(obj.path);
	const reason = asString(obj.reason);
	const detectedAt = asString(obj.detectedAt);
	if (!path || !reason || !detectedAt) return undefined;
	return { path, reason, detectedAt };
}

function parsePendingPrune(raw: unknown): PendingPrune[] {
	// Accept both the legacy scalar form (one entry as an
	// object) and the canonical array form, so an older
	// README round-trips without losing data.
	if (Array.isArray(raw)) {
		const out: PendingPrune[] = [];
		for (const entry of raw) {
			const parsed = parsePendingPruneEntry(entry);
			if (parsed) out.push(parsed);
		}
		return out;
	}
	const single = parsePendingPruneEntry(raw);
	return single ? [single] : [];
}

/**
 * Keys the quest-frontmatter parser recognises. Anything
 * outside this set is captured into `_extra` so a
 * round-trip preserves user-added fields.
 */
const KNOWN_QUEST_KEYS = new Set<string>([
	"id",
	"short",
	"orchestrator",
	"orchestratedBy",
	"steward",
	"hears",
	"realm",
	"kind",
	"parent",
	"status",
	"priority",
	"rank",
	"started",
	"updated",
	"due",
	"eta",
	"aliases",
	"sessions",
	"trees",
	"pendingPrune",
	"primaryPlanId",
	"scratchDir",
	"verify",
]);

const KNOWN_DOCUMENT_KEYS = new Set<string>([
	"id",
	"kind",
	"quest",
	"stage",
	"updated",
	"rounds",
	"subject",
]);

function captureExtras(
	raw: Record<string, unknown>,
	known: Set<string>,
): Record<string, unknown> | undefined {
	let extras: Record<string, unknown> | undefined;
	for (const key of Object.keys(raw)) {
		if (known.has(key)) continue;
		extras ??= {};
		putOwn(extras, key, raw[key]);
	}
	return extras;
}

/**
 * Set a key as the object's own field. A plain assignment to
 * `__proto__` would swap the object's prototype instead, and a
 * person's field of that name would be lost.
 */
function putOwn(
	target: Record<string, unknown>,
	key: string,
	value: unknown,
): void {
	Object.defineProperty(target, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true,
	});
}

/**
 * Write the person's own extra fields after the known ones, never over
 * one. Only the payload's own keys count as written: `in` would also
 * see `constructor` or `toString` on every object and drop an extra of
 * that name.
 */
function putExtras(
	payload: Record<string, unknown>,
	extras: Record<string, unknown> | undefined,
): void {
	if (!extras) return;
	for (const [key, value] of Object.entries(extras)) {
		if (!Object.hasOwn(payload, key)) putOwn(payload, key, value);
	}
}

/**
 * A way of hearing written by hand that the parser can't read, kept
 * among the extras, so a rewrite doesn't erase the slip and the quest
 * tool's config can name it. `all` is how every peer hears, so it
 * needs no keeping.
 */
function withUnreadHearing(
	extras: Record<string, unknown> | undefined,
	hears: unknown,
): Record<string, unknown> | undefined {
	const said = typeof hears === "string" ? hears.trim() : hears;
	if (said === undefined || said === "addressed" || said === "all") {
		return extras;
	}
	return { ...extras, hears };
}

/**
 * A steward written by hand that the parser can't read, such as
 * `steward: "yes"`, kept among the extras as an unread hearing is, so a
 * rewrite doesn't erase the slip and the quest tool's config can name
 * it. Only `true` makes a steward; `false` says plainly it isn't one.
 */
function withUnreadSteward(
	extras: Record<string, unknown> | undefined,
	steward: unknown,
): Record<string, unknown> | undefined {
	if (steward === undefined || typeof steward === "boolean") return extras;
	return { ...extras, steward };
}

/** Parse the quest README front-matter from raw text. */
export function parseQuestFrontMatter(
	text: string,
): { frontMatter: QuestFrontMatter; body: string } | undefined {
	const split = splitFrontMatter(text);
	if (!split) return undefined;
	const raw = parseFrontMatterBlock(text);
	if (!raw) return undefined;

	const id = asString(raw.id);
	const kind = asEnum(raw.kind, QUEST_KINDS);
	const status = asEnum(raw.status, QUEST_STATUSES);
	const priority = asEnum(raw.priority, QUEST_PRIORITIES);
	const rank = asNumber(raw.rank);
	const started = asString(raw.started);
	const updated = asString(raw.updated);

	if (
		!id ||
		!kind ||
		!status ||
		!priority ||
		rank === undefined ||
		!started ||
		!updated
	) {
		return undefined;
	}

	const parentRaw = raw.parent;
	const parent =
		parentRaw === null ||
		parentRaw === undefined ||
		parentRaw === "null" ||
		parentRaw === "~"
			? null
			: typeof parentRaw === "string"
				? parentRaw
				: null;

	const frontMatter: QuestFrontMatter = {
		id,
		kind,
		parent,
		status,
		priority,
		rank,
		started,
		updated,
		aliases: parseAliases(raw.aliases),
		sessions: parseSessions(raw.sessions),
	};
	const due = asString(raw.due);
	const eta = asString(raw.eta);
	if (due) frontMatter.due = due;
	if (eta) frontMatter.eta = eta;
	const trees = parseTrees(raw.trees);
	if (trees.length > 0) frontMatter.trees = trees;
	const pendingPrune = parsePendingPrune(raw.pendingPrune);
	if (pendingPrune.length > 0) frontMatter.pendingPrune = pendingPrune;
	const scratchDir = asString(raw.scratchDir);
	if (scratchDir) frontMatter.scratchDir = scratchDir;
	const short = asString(raw.short)?.trim();
	if (short) frontMatter.short = short;
	if (raw.orchestrator === true) frontMatter.orchestrator = true;
	const orchestratedBy = asString(raw.orchestratedBy)?.trim();
	if (orchestratedBy) frontMatter.orchestratedBy = orchestratedBy;
	if (raw.steward === true) frontMatter.steward = true;
	if (asString(raw.hears)?.trim() === "addressed") {
		frontMatter.hears = "addressed";
	}
	const realm = asString(raw.realm)?.trim();
	if (realm) frontMatter.realm = realm;
	const primaryPlanId = asString(raw.primaryPlanId);
	if (primaryPlanId) frontMatter.primaryPlanId = primaryPlanId;
	const verify = asString(raw.verify);
	if (verify) frontMatter.verify = verify;
	const extras = withUnreadSteward(
		withUnreadHearing(captureExtras(raw, KNOWN_QUEST_KEYS), raw.hears),
		raw.steward,
	);
	if (extras) frontMatter._extra = extras;

	return { frontMatter, body: split.body };
}

/**
 * Why a document's front-matter would not parse, in plain words.
 *
 * Discovery drops what it cannot read, and a dropped document is
 * worse than a broken one: it exists on disk, it is not in any
 * listing, and nothing anywhere says a record was skipped. Three
 * documents were invisible this way, two carrying a stage of
 * `verified` and one `final`, neither of which is a stage.
 *
 * Kept apart from {@link parseDocumentFrontMatter} rather than
 * changing what it returns. The parser has a dozen callers that all
 * want the same yes-or-no answer, and only the one walking the tree
 * needs to explain itself.
 */
export function explainDocumentFrontMatter(text: string): string[] {
	if (!splitFrontMatter(text)) return ["it has no front-matter block"];
	const raw = parseFrontMatterBlock(text);
	if (!raw) return ["its front-matter block is not readable"];

	const said: string[] = [];
	if (!asString(raw.id)) said.push("it has no id");
	if (!asString(raw.quest)) said.push("it names no quest");
	if (!asString(raw.updated)) said.push("it has no updated date");
	// The two closed vocabularies, reported with the offending value,
	// because "kind is invalid" sends the reader to go and look and the
	// whole point is that they cannot see the record.
	for (const [field, options] of [
		["kind", DOCUMENT_KINDS],
		["stage", DOCUMENT_STAGES],
	] as const) {
		const value = raw[field];
		if (asEnum(value, options as unknown as string[])) continue;
		said.push(
			value === undefined
				? `it has no ${field}`
				: `its ${field} is ${JSON.stringify(value)}, and the ${field}s are ${options.join(", ")}`,
		);
	}
	return said;
}

/**
 * Why a document's front-matter will not parse, or undefined when it
 * will.
 *
 * Named fields rather than a verdict, because "no valid front-matter" sends
 * a reader to diff the file against a sibling to work out which key is
 * wrong. The required set is small and knowable, so it can simply be said.
 */
export function documentFrontMatterProblem(text: string): string | undefined {
	const split = splitFrontMatter(text);
	if (!split) return "it has no front-matter block";
	const raw = parseFrontMatterBlock(text);
	if (!raw) return "its front-matter block is not readable as key: value";

	const missing = [
		...(asString(raw.id) ? [] : ["id"]),
		...(asEnum(raw.kind, DOCUMENT_KINDS) ? [] : ["kind"]),
		...(asString(raw.quest) ? [] : ["quest"]),
		...(asEnum(raw.stage, DOCUMENT_STAGES) ? [] : ["stage"]),
		...(asString(raw.updated) ? [] : ["updated"]),
	];
	if (missing.length === 0) return undefined;

	// A present-but-wrong value reads as missing here, so the two enums say
	// what they accept rather than leaving somebody to guess at a typo.
	const detail = missing.map((field) => {
		if (field === "kind" && raw.kind !== undefined) {
			return `kind (${DOCUMENT_KINDS.join(", ")})`;
		}
		if (field === "stage" && raw.stage !== undefined) {
			return `stage (${DOCUMENT_STAGES.join(", ")})`;
		}
		return field;
	});
	return `its front-matter is missing or unreadable: ${detail.join(", ")}`;
}

/** Parse a quest document (plan/research/brief/report) front-matter. */
export function parseDocumentFrontMatter(
	text: string,
): { frontMatter: DocumentFrontMatter; body: string } | undefined {
	const split = splitFrontMatter(text);
	if (!split) return undefined;
	const raw = parseFrontMatterBlock(text);
	if (!raw) return undefined;

	const id = asString(raw.id);
	const kind = asEnum(raw.kind, DOCUMENT_KINDS);
	const quest = asString(raw.quest);
	const stage = asEnum(raw.stage, DOCUMENT_STAGES);
	const updated = asString(raw.updated);

	if (!id || !kind || !quest || !stage || !updated) return undefined;

	const fm: DocumentFrontMatter = { id, kind, quest, stage, updated };
	const rounds = asNumber(raw.rounds);
	if (rounds !== undefined && Number.isInteger(rounds) && rounds >= 0) {
		fm.rounds = rounds;
	}
	const subject = asString(raw.subject);
	if (subject) fm.subject = subject;
	const extras = captureExtras(raw, KNOWN_DOCUMENT_KEYS);
	if (extras) fm._extra = extras;

	return { frontMatter: fm, body: split.body };
}

/** The order a session's process is written in, whatever built it. */
const PROCESS_KEYS = [
	"hostId",
	"pid",
	"startToken",
	"bootToken",
	"startTicks",
	"hosted",
] as const;

/** The order a hosted process is written in. */
const HOSTED_KEYS = ["host", "session", "owner"] as const;

/** The order a process's owner is written in. */
const OWNER_KEYS = [
	"pid",
	"startedAt",
	"bootId",
	"startTicks",
	"session",
	"host",
] as const;

/** The order a session's terminal is written in. */
const TERMINAL_KEYS = ["driverId", "value", "scope", "hostId"] as const;

/**
 * `record`'s fields with `known` first, in that order, and any others
 * after them by name, so the same record is written the same way
 * whichever code built it. A quest README is shared between machines,
 * and a rewrite that only moves keys reads there as a change of its own,
 * which the share can't tell from one made apart (315D0071 [884962e9]).
 * Only a hosted process and its owner are read whole, so only they
 * carry keys this build doesn't know; a process's and a terminal's
 * other fields are dropped on read, as before. The result is built from
 * its entries, so a `__proto__` key read from a README stays a key
 * rather than setting the written object's prototype. Two limits, both
 * still the same on every machine: a key that reads as a whole number
 * comes before every other, as JavaScript lists such keys first, and
 * only the top level is ordered, so an unknown field's own value keeps
 * the order it was read in.
 */
function inOrder(
	record: object,
	known: readonly string[],
): Record<string, unknown> {
	const fields = Object.entries(record).filter(
		([, value]) => value !== undefined,
	);
	const rank = (key: string): number => {
		const at = known.indexOf(key);
		return at === -1 ? known.length : at;
	};
	fields.sort(([a], [b]) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
	return Object.fromEntries(fields);
}

/**
 * A process as a README says it: only the fields one read back keeps.
 * Any other is dropped on read, so written it would have every attach
 * find the session changed and write it again. The pid namespace a
 * session's record keeps beside its pid is one such, and means nothing
 * off the machine that read it besides.
 */
function processToPlain(
	process: NonNullable<QuestSession["process"]>,
): Record<string, unknown> {
	const read: readonly string[] = PROCESS_KEYS;
	const shared = Object.fromEntries(
		Object.entries(process).filter(([key]) => read.includes(key)),
	);
	const out = inOrder(shared, PROCESS_KEYS);
	if (process.hosted !== undefined) {
		out.hosted = {
			...inOrder(process.hosted, HOSTED_KEYS),
			owner: inOrder(process.hosted.owner, OWNER_KEYS),
		};
	}
	return out;
}

/**
 * Whether `a` and `b` are written alike, so a caller that would only
 * rewrite one with the other can skip the write. Comparing them as built
 * would see keys in another order as a change: a process read back from
 * a README puts `hosted` before `bootToken`, and one just captured puts
 * it last, so every attach of a hosted session rewrote its README.
 */
export function writtenAlike(a: QuestSession, b: QuestSession): boolean {
	return (
		JSON.stringify(sessionToPlain(a)) === JSON.stringify(sessionToPlain(b))
	);
}

/** Sessions as plain values, as front matter writes them, for a file kept beside it. */
export function sessionsToPlain(
	sessions: readonly QuestSession[],
): Record<string, unknown>[] {
	return sessions.map(sessionToPlain);
}

/** Sessions read from plain values as front matter's are: one naming no id is left out. */
export function sessionsFromPlain(raw: unknown): QuestSession[] {
	return parseSessions(raw);
}

function sessionToPlain(session: QuestSession): Record<string, unknown> {
	const out: Record<string, unknown> = { id: session.id };
	if (session.name !== undefined) out.name = session.name;
	if (session.cwd !== undefined) out.cwd = session.cwd;
	if (session.started !== undefined) out.started = session.started;
	if (session.status !== undefined) out.status = session.status;
	if (session.deliberate === true) out.deliberate = true;
	if (session.instanceId !== undefined) out.instanceId = session.instanceId;
	if (session.process !== undefined) {
		out.process = processToPlain(session.process);
	}
	if (session.terminal !== undefined) {
		out.terminal = inOrder(session.terminal, TERMINAL_KEYS);
	}
	return out;
}

function renderYamlBlock(payload: Record<string, unknown>): string {
	// stringifyYaml emits with a trailing newline. Trim so the
	// fenced block is exactly the fields we care about and the
	// downstream join keeps the fence shape stable.
	const text = stringifyYaml(payload, {
		lineWidth: 0,
		nullStr: "null",
	}).replace(/\n$/, "");
	return ["---", text, "---"].join("\n");
}

/**
 * Serialize front matter over a body, refusing a result the strict
 * parser cannot read back.
 *
 * Every quest writer has to meet this rule, and until now each one
 * decided for itself whether to. The mutation core checked, the tree
 * writer carried its own copy of the check, and the scratch writer
 * did not check at all, which is how a write can leave a README that
 * discovery then cannot see. Serializing and checking is the part
 * they genuinely share; taking the lock is not, since a caller
 * already holding one cannot take it again.
 */
export function serializeReadable(
	fm: QuestFrontMatter,
	body: string,
): { ok: true; text: string } | { ok: false; reason: string } {
	const text = `${serializeQuestFrontMatter(fm)}\n${body}`;
	if (!parseQuestFrontMatter(text)) {
		return {
			ok: false,
			reason: `Refusing the write: it would give ${fm.id} front matter the parser cannot read back.`,
		};
	}
	return { ok: true, text };
}

/** Serialize a quest front-matter back to a `---` block. */
export function serializeQuestFrontMatter(fm: QuestFrontMatter): string {
	const payload: Record<string, unknown> = { id: fm.id };
	if (fm.short) payload.short = fm.short;
	if (fm.orchestrator) payload.orchestrator = true;
	if (fm.orchestratedBy) payload.orchestratedBy = fm.orchestratedBy;
	if (fm.steward) payload.steward = true;
	if (fm.hears) payload.hears = fm.hears;
	if (fm.realm) payload.realm = fm.realm;
	Object.assign(payload, {
		kind: fm.kind,
		parent: fm.parent,
		status: fm.status,
		priority: fm.priority,
		rank: fm.rank,
		started: fm.started,
		updated: fm.updated,
	});
	if (fm.due) payload.due = fm.due;
	if (fm.eta) payload.eta = fm.eta;
	payload.aliases = fm.aliases.map((a) => ({ type: a.type, value: a.value }));
	payload.sessions = fm.sessions.map(sessionToPlain);
	if (fm.trees && fm.trees.length > 0) {
		payload.trees = fm.trees.map(treeToPlain);
	}
	if (fm.pendingPrune && fm.pendingPrune.length > 0) {
		payload.pendingPrune = fm.pendingPrune.map((entry) => ({
			path: entry.path,
			reason: entry.reason,
			detectedAt: entry.detectedAt,
		}));
	}
	if (fm.scratchDir) payload.scratchDir = fm.scratchDir;
	if (fm.primaryPlanId) payload.primaryPlanId = fm.primaryPlanId;
	if (fm.verify) payload.verify = fm.verify;
	putExtras(payload, fm._extra);
	return renderYamlBlock(payload);
}

function treeToPlain(tree: QuestTree): Record<string, unknown> {
	const out: Record<string, unknown> = {
		path: tree.path,
		providerId: tree.providerId,
	};
	if (tree.branch !== undefined) out.branch = tree.branch;
	if (tree.repoRoot !== undefined) out.repoRoot = tree.repoRoot;
	if (tree.zones && tree.zones.length > 0) out.zones = tree.zones;
	if (tree.origin !== undefined) out.origin = tree.origin;
	if (tree.host !== undefined) out.host = tree.host;
	return out;
}

/** Serialize a document front-matter back to a `---` block. */
export function serializeDocumentFrontMatter(fm: DocumentFrontMatter): string {
	const payload: Record<string, unknown> = {
		id: fm.id,
		kind: fm.kind,
		quest: fm.quest,
		stage: fm.stage,
		updated: fm.updated,
	};
	if (fm.rounds !== undefined) payload.rounds = fm.rounds;
	if (fm.subject) payload.subject = fm.subject;
	putExtras(payload, fm._extra);
	return renderYamlBlock(payload);
}
