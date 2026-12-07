/**
 * SQLite-backed memory store.
 *
 * Facts are keyed by a serialized scope so recall is a plain
 * lookup. Retention is by lifecycle, never by age: a fact
 * leaves recall only when invalidated, when its scope is
 * concluded, or never. The store is its own database file,
 * separate from any other structured store an adapter keeps.
 */

import { openDb } from "../core/internal/sqlite/db.ts";
import { sqlFile } from "../core/internal/sqlite/sql-file.ts";
import { serializeScope } from "./scope.ts";
import type {
	Fact,
	FactStatus,
	MemoryStore,
	NewestFacts,
	RecallQuery,
	RetainInput,
	Scope,
} from "./types.ts";

/** Default number of facts a single recall returns. */
const DEFAULT_RECALL_LIMIT = 20;

interface FactRow {
	id: number;
	scope: string;
	text: string;
	tags: string;
	source: string | null;
	status: FactStatus;
	created_at: number;
	recalled_count: number;
	last_recalled_at: number | null;
}

function rowToFact(row: FactRow): Fact {
	return {
		id: row.id,
		scope: row.scope,
		text: row.text,
		tags: JSON.parse(row.tags) as string[],
		...(row.source ? { source: row.source } : {}),
		status: row.status,
		createdAt: row.created_at,
		recalledCount: row.recalled_count,
		...(row.last_recalled_at !== null
			? { lastRecalledAt: row.last_recalled_at }
			: {}),
	};
}

/** The facts table, made when missing. */
const SCHEMA = sqlFile(new URL("./schema.sql", import.meta.url));

/** Open (and migrate) a memory store at the given path. */
export async function openMemoryStore(dbPath: string): Promise<MemoryStore> {
	const db = await openDb(dbPath);
	await db.exec(SCHEMA);

	const factById = async (id: number): Promise<Fact | null> => {
		const rows = await db.all<FactRow>("SELECT * FROM facts WHERE id = ?", [
			id,
		]);
		return rows[0] ? rowToFact(rows[0]) : null;
	};

	const api: MemoryStore = {
		async retain(input: RetainInput): Promise<Fact> {
			const scope = serializeScope(input.scope);
			const now = Date.now();
			// The insert names the row it made. Reading back the newest row
			// in the scope instead answered a retain with whatever another
			// call running beside it had just saved.
			const rows = await db.all<FactRow>(
				"INSERT INTO facts (scope, text, tags, source, status, created_at) VALUES (?, ?, ?, ?, 'active', ?) RETURNING *",
				[
					scope,
					input.text,
					JSON.stringify(input.tags ?? []),
					input.source ?? null,
					now,
				],
			);
			const made = rows[0];
			if (!made) throw new Error("The fact was not saved.");
			return rowToFact(made);
		},

		async recall(query: RecallQuery): Promise<Fact[]> {
			const scopes = [serializeScope(query.scope)];
			if (query.includeGlobal !== false && query.scope.kind !== "global") {
				scopes.push("global");
			}
			const placeholders = scopes.map(() => "?").join(", ");
			const params: unknown[] = [...scopes];
			let where = `status = 'active' AND scope IN (${placeholders})`;
			if (query.text) {
				where += " AND (text LIKE ? OR tags LIKE ?)";
				params.push(`%${query.text}%`, `%${query.text}%`);
			}
			const limit = query.limit ?? DEFAULT_RECALL_LIMIT;
			params.push(limit);
			const rows = await db.all<FactRow>(
				`SELECT * FROM facts WHERE ${where} ORDER BY recalled_count DESC, created_at DESC LIMIT ?`,
				params,
			);
			if (rows.length > 0) {
				const now = Date.now();
				await db.run(
					`UPDATE facts SET recalled_count = recalled_count + 1, last_recalled_at = ? WHERE id IN (${rows
						.map(() => "?")
						.join(", ")})`,
					[now, ...rows.map((r) => r.id)],
				);
			}
			// Reflect the bumped stats in what we hand back.
			return rows.map((r) =>
				rowToFact({
					...r,
					recalled_count: r.recalled_count + 1,
					last_recalled_at: Date.now(),
				}),
			);
		},

		async newest(scope: Scope, limit: number): Promise<NewestFacts> {
			// The global scope asked for twice is still asked for once.
			const scopes = [serializeScope(scope), "global"];
			const where = "status = 'active' AND scope IN (?, ?)";
			const rows = await db.all<FactRow>(
				`SELECT * FROM facts WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT ?`,
				[...scopes, limit],
			);
			const [kept] = await db.all<{ count: number }>(
				`SELECT COUNT(*) AS count FROM facts WHERE ${where}`,
				scopes,
			);
			return {
				facts: rows.map(rowToFact),
				older: Math.max(0, (kept?.count ?? 0) - rows.length),
			};
		},

		async active(scope: Scope): Promise<Fact[]> {
			const rows = await db.all<FactRow>(
				"SELECT * FROM facts WHERE scope = ? AND status = 'active' ORDER BY created_at ASC, id ASC",
				[serializeScope(scope)],
			);
			return rows.map(rowToFact);
		},

		async reflect(query): Promise<string> {
			const facts = await api.recall({ scope: query.scope });
			if (facts.length === 0) return "No remembered facts for this scope.";
			const lines = facts.map((f) => `- ${f.text}`).join("\n");
			return `Remembered facts relevant to "${query.question}":\n${lines}`;
		},

		async edit(id, patch): Promise<Fact | null> {
			const sets: string[] = [];
			const params: unknown[] = [];
			if (patch.text !== undefined) {
				sets.push("text = ?");
				params.push(patch.text);
			}
			if (patch.tags !== undefined) {
				sets.push("tags = ?");
				params.push(JSON.stringify(patch.tags));
			}
			if (sets.length === 0) return factById(id);
			params.push(id);
			await db.run(`UPDATE facts SET ${sets.join(", ")} WHERE id = ?`, params);
			return factById(id);
		},

		async invalidate(id): Promise<void> {
			await db.run("UPDATE facts SET status = 'invalidated' WHERE id = ?", [
				id,
			]);
		},

		async hold(holds): Promise<number[]> {
			const now = Date.now();
			const marked: number[] = [];
			for (const { id, reason } of holds) {
				// Only a fact the store has: the trigger owes a mark by its
				// fact's scope, so a mark with no fact would be newly
				// marked and owed to nobody (the second round on #2767, C).
				const made = await db.all<{ fact_id: number }>(
					"INSERT INTO held (fact_id, reason, held_at) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM facts WHERE id = ?) ON CONFLICT (fact_id) DO NOTHING RETURNING fact_id",
					[id, reason, now, id],
				);
				// The mark's own statement owes it (schema.sql's trigger).
				if (made.length > 0) marked.push(id);
			}
			return marked;
		},

		async owed(scope: Scope) {
			return await db.all<{ id: number; reason: string }>(
				"SELECT held.fact_id AS id, held.reason AS reason FROM held_owed JOIN held ON held.fact_id = held_owed.fact_id WHERE held_owed.scope = ? ORDER BY held.fact_id ASC",
				[serializeScope(scope)],
			);
		},

		async recorded(ids): Promise<void> {
			// One statement, so they are recorded together or not at all.
			await db.run(
				"DELETE FROM held_owed WHERE fact_id IN (SELECT value FROM json_each(?))",
				[JSON.stringify(ids)],
			);
		},

		async marked(ids): Promise<number[]> {
			const rows = await db.all<{ id: number }>(
				// By the mark alone, asking nothing of the fact: a look
				// reads its facts and then asks this, and a fact
				// invalidated between the two, or dropped with its scope,
				// was answered as not held, so its note left with what
				// its mark held it for (the rounds on #2780 and #2784, A).
				// An id is never given to a second fact: every store's
				// facts were made by schema.sql's statement, which has
				// said so since its first day (7 July). Were one given
				// again, its fact would read as marked, which keeps a
				// note home and lets none out.
				"SELECT fact_id AS id FROM held WHERE fact_id IN (SELECT value FROM json_each(?)) ORDER BY fact_id ASC",
				[JSON.stringify(ids)],
			);
			return rows.map((row) => row.id);
		},

		async concludeScope(scope: Scope, mode): Promise<number> {
			const key = serializeScope(scope);
			const before = await db.all<{ n: number }>(
				"SELECT COUNT(*) AS n FROM facts WHERE scope = ? AND status = 'active'",
				[key],
			);
			if (mode === "drop") {
				await db.run("DELETE FROM facts WHERE scope = ?", [key]);
			} else {
				await db.run(
					"UPDATE facts SET status = 'archived' WHERE scope = ? AND status = 'active'",
					[key],
				);
			}
			return before[0]?.n ?? 0;
		},

		async weakestBeyondCap(scope: Scope, cap: number): Promise<Fact[]> {
			const key = serializeScope(scope);
			const rows = await db.all<FactRow>(
				"SELECT * FROM facts WHERE scope = ? AND status = 'active' ORDER BY recalled_count ASC, created_at ASC",
				[key],
			);
			if (rows.length <= cap) return [];
			return rows.slice(0, rows.length - cap).map(rowToFact);
		},

		async close(): Promise<void> {
			await db.close();
		},
	};
	return api;
}
