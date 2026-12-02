/**
 * The production-cloud section of the package configuration: which
 * cloud projects are production, by id and number.
 *
 * ```json
 * { "sections": { "production-cloud": {
 *     "projects": [{ "id": "my-prod", "number": "123456789012" }] } } }
 * ```
 *
 * Which projects are production is the person's to say, and saying it
 * in this public package would publish it, so the list lives only in
 * their own settings. An empty or missing list judges nothing. The file
 * is read as each command is judged, from a copy kept while the file is
 * unchanged, so a project added takes hold at the next command with no
 * reload. A file that won't parse keeps the last list read well, so a
 * half-saved edit doesn't drop the guard. One bad entry drops only
 * itself, and a number written as a JSON number is taken as written;
 * what was dropped, or why the file won't read, is kept for the session
 * to say.
 */

import { readFileSync, statSync } from "node:fs";
import type { ProductionProject } from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { packageConfigPath } from "../../lib/internal/paths.ts";
import { isRecord } from "../../lib/internal/record.ts";

/** The section's name in the package configuration. */
export const PRODUCTION_CLOUD_SLUG = "production-cloud";

/** A section's projects as read, and what was dropped from it, and why. */
export type ParsedProjects =
	| { ok: true; value: ProductionProject[]; dropped?: string }
	| { ok: false; error: string };

/**
 * The section's projects, or why it won't parse. An entry with no id,
 * or a number that is neither text nor a whole number, is dropped and
 * named, and the rest are kept.
 */
export function parseProductionProjects(value: unknown): ParsedProjects {
	if (value === undefined) return { ok: true, value: [] };
	if (!isRecord(value) || !Array.isArray(value.projects))
		return {
			ok: false,
			error: `${PRODUCTION_CLOUD_SLUG}.projects must be a list`,
		};
	const projects: ProductionProject[] = [];
	const dropped: string[] = [];
	for (const [at, entry] of value.projects.entries()) {
		if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "") {
			dropped.push(`entry ${at + 1} has no id`);
			continue;
		}
		const number =
			typeof entry.number === "number" && Number.isSafeInteger(entry.number)
				? String(entry.number)
				: entry.number;
		if (number !== undefined && typeof number !== "string") {
			dropped.push(`${entry.id}'s number isn't a project number`);
			projects.push({ id: entry.id });
			continue;
		}
		projects.push(
			number === undefined ? { id: entry.id } : { id: entry.id, number },
		);
	}
	return dropped.length === 0
		? { ok: true, value: projects }
		: { ok: true, value: projects, dropped: dropped.join("; ") };
}

let kept: { stamp: string; projects: ProductionProject[] } | undefined;

/** What the last read of the settings couldn't take, if anything. */
let problem: string | undefined;

/**
 * Why the guard judges less than the settings meant, as of the last
 * read: an entry it dropped, or a file it couldn't read.
 */
export function productionProjectsProblem(): string | undefined {
	return problem;
}

/** The production projects the person's settings name now. */
export function productionProjectsNow(
	path: string = packageConfigPath(),
): readonly ProductionProject[] {
	const stamp = stampOf(path);
	if (kept?.stamp === stamp) return kept.projects;
	const read = readProjects(path);
	if (read === undefined) return kept?.projects ?? [];
	kept = { stamp, projects: read };
	return read;
}

function stampOf(path: string): string {
	try {
		const found = statSync(path, { bigint: true });
		return `${found.dev}:${found.ino}:${found.size}:${found.mtimeNs}`;
	} catch {
		return "absent";
	}
}

/** The file's list, an empty one with no file, or nothing when it won't read. */
function readProjects(path: string): ProductionProject[] | undefined {
	let text: string;
	try {
		text = readFileSync(path, "utf8");
	} catch (error) {
		const missing =
			error instanceof Error && "code" in error && error.code === "ENOENT";
		problem = missing ? undefined : "its settings file can't be read";
		return missing ? [] : undefined;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		problem = "its settings file isn't JSON, so it keeps the last list read";
		return undefined;
	}
	const sections = isRecord(parsed) ? parsed.sections : undefined;
	const section = isRecord(sections)
		? sections[PRODUCTION_CLOUD_SLUG]
		: undefined;
	const read = parseProductionProjects(section);
	if (!read.ok) {
		problem = `${read.error}, so it keeps the last list read`;
		return undefined;
	}
	problem = read.dropped && `some projects were left out: ${read.dropped}`;
	return read.value;
}
