/**
 * Memory Integration extension.
 *
 * Durable, quest-scoped facts so the agent stops re-onboarding
 * every session. Four tools let the agent retain, recall,
 * reflect over and curate facts; a prompt contributor
 * rehydrates the active scope's facts into the resident system
 * prompt (frozen per session by the coordinator, so a
 * mid-session retain reaches the agent through recall rather
 * than by changing the frozen block). When a quest concludes
 * or retires, its scoped facts are archived.
 *
 * A quest's facts are also written beside its record, for the
 * machines the quest is shared with, and what those machines
 * keep is shown beside this one's facts, never taken in among
 * them (`shared.ts`): written when the scope's facts change,
 * when a session starts and where its prompt is first built,
 * and read there and at each recall. The prompt says only how
 * many machines keep notes and how many notes; a recall's
 * answer holds their text, stored whole where it is cut.
 *
 * The domain logic lives in lib/memory; this extension is the
 * thin wiring plus the store handle cached for the session.
 * No slash command: the agent calls the tools.
 */

import type {
	AgentToolResult,
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import { citeListing } from "../../lib/core/result/listing.ts";
import { openSessionStore } from "../../lib/core/result/location.ts";
import type { ResultStore } from "../../lib/core/result/store.ts";
import {
	type Fact,
	type MemoryStore,
	memoryDbPath,
	openMemoryStore,
	resolveScope,
} from "../../lib/memory/index.ts";
import { registerPromptContributor } from "../../lib/prompt/index.ts";
import {
	createSharing,
	type Recalled,
	recalledNotes,
	residentNotes,
} from "./shared.ts";

/** Memory recall sits just below the conventions in the resident block. */
const MEMORY_ORDER = 10;
/** How many facts to rehydrate into the prompt on resume. */
const REHYDRATE_LIMIT = 12;
/** How many of another machine's notes a recall shows unless told. */
const SHARED_RECALL_LIMIT = 20;

interface MemoryDetails {
	readonly ok: boolean;
	readonly count?: number;
}

export default function memoryIntegration(pi: ExtensionAPI) {
	let store: MemoryStore | null = null;
	const sharing = createSharing();

	pi.on("session_start", async (_event, ctx) => {
		store ??= await openMemoryStore(await memoryDbPath());
		// A session resumed or reloaded builds no prompt again, so what
		// this machine keeps is written here too. Nothing it says reaches
		// an agent, and a start never fails for it.
		try {
			await sharing.share(store, ctx, false);
		} catch {
			// The next write of a fact says what went wrong.
		}
	});

	pi.on("session_shutdown", async () => {
		const closing = store;
		store = null;
		await closing?.close();
	});

	// Rehydrate the active scope's facts into the resident prompt.
	registerPromptContributor({
		id: "memory",
		order: MEMORY_ORDER,
		async contribute(ctx) {
			if (!store) return undefined;
			// Where the session's quest is known first: what this machine
			// keeps is written for the others, and what they keep is read
			// to be counted, not shown, after this one's own. What the
			// write says reaches no agent from here, so it isn't spent.
			await sharing.share(store, ctx, false);
			const view = await sharing.read(store, ctx);
			// The newest, and no recall counted: nobody asked for them, and
			// a start that counted as one kept showing what it had shown.
			const { facts, older } = await store.newest(
				resolveScope(ctx),
				REHYDRATE_LIMIT,
			);
			const blocks: string[] = [];
			if (facts.length > 0) {
				const lines = facts.map((f) => `- ${f.text}`).join("\n");
				blocks.push(
					`Facts retained from earlier work on this quest or project, newest first:\n${lines}${olderKept(older, facts.length + older)}`,
				);
			}
			const theirs = view === undefined ? undefined : residentNotes(view);
			if (theirs !== undefined) blocks.push(theirs);
			if (blocks.length === 0) return undefined;
			return `## Remembered\n\n${blocks.join("\n\n")}`;
		},
	});

	// Archive a quest's facts when it concludes or retires.
	pi.on("tool_result", async (event, ctx) => {
		if (event.isError || event.toolName !== "quest") return;
		const action = event.input.action;
		if (action !== "conclude" && action !== "retire") return;
		if (!store) return;
		for (const id of concludedQuestIds(event.input, ctx)) {
			await store.concludeScope({ kind: "quest", id }, "archive");
			// Its facts are no longer recalled here, so the quest's other
			// machines stop reading them now, not whenever a session next
			// opens the quest.
			await sharing.shareQuest(store, id);
		}
	});

	pi.registerTool({
		name: "memory_retain",
		label: "Retain Memory",
		description:
			"Remember a durable fact scoped to the loaded quest (or the " +
			"project). Use for decisions, where things live, and rationale " +
			"worth keeping across sessions; not for transient detail.",
		promptSnippet:
			"Retain durable facts (decisions, locations, rationale) with " +
			"memory_retain so they survive across sessions.",
		parameters: Type.Object({
			text: Type.String({
				description: "The fact to remember, in one sentence.",
			}),
			tags: Type.Optional(
				Type.Array(Type.String(), {
					description: "Optional keywords for recall.",
				}),
			),
			source: Type.Optional(
				Type.String({
					description: "Where the fact came from, for later checking.",
				}),
			),
		}),
		async execute(
			_id,
			params,
			_signal,
			_onUpdate,
			ctx,
		): Promise<AgentToolResult<MemoryDetails>> {
			if (!store) return notReady();
			const fact = await store.retain({
				scope: resolveScope(ctx),
				text: params.text,
				...(params.tags ? { tags: params.tags } : {}),
				...(params.source ? { source: params.source } : {}),
			});
			const shared = await sharing.share(store, ctx);
			return {
				content: [
					{
						type: "text",
						text: withNote(`Retained #${fact.id}: ${fact.text}`, shared),
					},
				],
				details: { ok: true, count: 1 },
			};
		},
	});

	pi.registerTool({
		name: "memory_recall",
		label: "Recall Memory",
		description:
			"Recall durable facts for the loaded quest or project, optionally " +
			"filtered by a keyword. Use before re-deriving context you may have " +
			"already recorded.",
		promptSnippet:
			"Before re-deriving project context, recall it with memory_recall.",
		parameters: Type.Object({
			query: Type.Optional(
				Type.String({
					description:
						"Keyword or tag to filter by. Omit for all facts in scope.",
				}),
			),
			limit: Type.Optional(
				Type.Number({ description: "Maximum facts to return." }),
			),
		}),
		async execute(
			_id,
			params,
			_signal,
			_onUpdate,
			ctx,
		): Promise<AgentToolResult<MemoryDetails>> {
			if (!store) return notReady();
			// One reading of the limit for both halves of the answer.
			const limit = wholeLimit(params.limit);
			const view = await sharing.read(store, ctx);
			const theirs =
				view === undefined
					? undefined
					: recalledNotes(view, {
							...(params.query ? { query: params.query } : {}),
							limit: limit ?? SHARED_RECALL_LIMIT,
						});
			const facts = await store.recall({
				scope: resolveScope(ctx),
				...(params.query ? { text: params.query } : {}),
				...(limit === undefined ? {} : { limit }),
			});
			const results = openSessionStore(ctx);
			const ours = citeListing(results, {
				view: formatFacts(facts),
				records: facts,
				unit: "facts",
				narrowing: "Narrow with 'query' to a keyword or tag, or lower 'limit'.",
			});
			return {
				content: [
					{
						type: "text",
						text: withNote(
							ours,
							theirs === undefined ? undefined : citedNotes(results, theirs),
						),
					},
				],
				details: { ok: true, count: facts.length },
			};
		},
	});

	pi.registerTool({
		name: "memory_reflect",
		// Not called once in 77 sessions from 8 October: loaded on demand.
		exposure: "deferred",
		label: "Reflect Memory",
		description:
			"Ask memory to synthesize an answer over the facts it holds for the " +
			"current scope, rather than listing raw facts.",
		parameters: Type.Object({
			question: Type.String({
				description: "The question to answer from remembered facts.",
			}),
		}),
		async execute(
			_id,
			params,
			_signal,
			_onUpdate,
			ctx,
		): Promise<AgentToolResult<MemoryDetails>> {
			if (!store) return notReady();
			const text = await store.reflect({
				scope: resolveScope(ctx),
				question: params.question,
			});
			return { content: [{ type: "text", text }], details: { ok: true } };
		},
	});

	pi.registerTool({
		name: "memory_edit",
		// Called in 15 of 66 sessions from 18 October: loaded on demand.
		exposure: "deferred",
		label: "Edit Memory",
		description:
			"Amend a fact's text or tags, or invalidate it when it is wrong or " +
			"superseded. An invalidated fact is never recalled again.",
		parameters: Type.Object({
			id: Type.Number({ description: "The fact id from memory_recall." }),
			text: Type.Optional(Type.String({ description: "Replacement text." })),
			tags: Type.Optional(
				Type.Array(Type.String(), { description: "Replacement tags." }),
			),
			invalidate: Type.Optional(
				Type.Boolean({
					description: "Forget the fact instead of amending it.",
				}),
			),
		}),
		async execute(
			_id,
			params,
			_signal,
			_onUpdate,
			ctx,
		): Promise<AgentToolResult<MemoryDetails>> {
			if (!store) return notReady();
			if (params.invalidate) {
				// An edit that changes nothing answers the fact as it stands,
				// which says whose it is before it goes.
				const going = await store.edit(params.id, {});
				await store.invalidate(params.id);
				await shareElsewhere(store, going, ctx);
				const shared = await sharing.share(store, ctx);
				return {
					content: [
						{
							type: "text",
							text: withNote(`Invalidated #${params.id}.`, shared),
						},
					],
					details: { ok: true },
				};
			}
			const fact = await store.edit(params.id, {
				...(params.text !== undefined ? { text: params.text } : {}),
				...(params.tags !== undefined ? { tags: params.tags } : {}),
			});
			await shareElsewhere(store, fact, ctx);
			const shared = fact ? await sharing.share(store, ctx) : undefined;
			return {
				content: [
					{
						type: "text",
						text: fact
							? withNote(`Updated #${fact.id}: ${fact.text}`, shared)
							: `No fact #${params.id}.`,
					},
				],
				details: { ok: fact !== null },
			};
		},
	});

	/**
	 * Writes the notes of the quest `fact` belongs to, where that isn't
	 * the session's own: a fact is amended or forgotten by its id, which
	 * may be another quest's, and that quest's other machines read it.
	 */
	async function shareElsewhere(
		kept: MemoryStore,
		fact: Fact | null,
		ctx: ExtensionContext,
	): Promise<void> {
		const quest = fact?.scope.startsWith(QUEST_SCOPE)
			? fact.scope.slice(QUEST_SCOPE.length)
			: undefined;
		const here = resolveScope(ctx);
		if (quest === undefined) return;
		if (here.kind === "quest" && here.id === quest) return;
		await sharing.shareQuest(kept, quest);
	}
}

/** How a quest's scope opens, as `serializeScope` writes it. */
const QUEST_SCOPE = "quest:";

/**
 * The line saying how many older facts a start doesn't show, of `kept`
 * in all, or nothing. It names the limit that reads them all, since a
 * recall given none hands twenty, the most recalled first.
 */
function olderKept(older: number, kept: number): string {
	if (older === 0) return "";
	return older === 1
		? `\n1 older fact is kept and not shown here: memory_recall with limit ${kept} reads it.`
		: `\n${older} older facts are kept and not shown here: memory_recall with limit ${kept} reads them all, and with a query those that match.`;
}

/**
 * A recall's limit as a whole number of at least one, or undefined
 * where none was given or what was given is no count, so the store's
 * facts and the other machines' notes are limited alike.
 */
function wholeLimit(limit: number | undefined): number | undefined {
	if (limit === undefined || !Number.isFinite(limit) || limit < 1) {
		return undefined;
	}
	return Math.floor(limit);
}

/**
 * What a recall says of the other machines' notes: their lines cut to
 * a listing's budget of their own, with every matching note stored
 * under a handle where any is cut or left out, and what was not read
 * said after the cut.
 */
function citedNotes(results: ResultStore, theirs: Recalled): string {
	if (theirs.records.length === 0) {
		return [theirs.view, theirs.trailer]
			.filter((said) => said !== undefined && said !== "")
			.join("\n\n");
	}
	return citeListing(results, {
		view: theirs.view,
		records: theirs.records,
		unit: "notes from other machines",
		narrowing: "Narrow with 'query' to a keyword or tag, or lower 'limit'.",
		...(theirs.trailer === undefined ? {} : { trailer: theirs.trailer }),
		...(theirs.elided ? { elided: true } : {}),
	});
}

function notReady(): AgentToolResult<MemoryDetails> {
	return {
		content: [{ type: "text", text: "Memory store is not open." }],
		details: { ok: false },
	};
}

/** An answer with what the quest's shared notes had to say after it. */
function withNote(answer: string, note: string | undefined): string {
	return note === undefined ? answer : `${answer}\n\n${note}`;
}

function formatFacts(facts: readonly Fact[]): string {
	if (facts.length === 0) return "No matching facts.";
	return facts.map((f) => `#${f.id} ${f.text}`).join("\n");
}

/** The quest ids a conclude/retire call targets. */
function concludedQuestIds(
	input: Record<string, unknown>,
	ctx: ExtensionContext,
): string[] {
	const id = input.id;
	if (typeof id === "string" && id.trim()) {
		return id
			.split(",")
			.map((part) => part.trim())
			.filter((part) => part.startsWith("QEST-"));
	}
	const scope = resolveScope(ctx);
	return scope.kind === "quest" ? [scope.id] : [];
}
