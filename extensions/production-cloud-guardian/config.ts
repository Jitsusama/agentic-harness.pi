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
 * half-saved edit doesn't drop the guard.
 */

import { readFileSync, statSync } from "node:fs";
import type { ProductionProject } from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { packageConfigPath } from "../../lib/internal/paths.ts";
import { isRecord } from "../../lib/internal/record.ts";

/** The section's name in the package configuration. */
export const PRODUCTION_CLOUD_SLUG = "production-cloud";

/** The section's projects, or why it won't parse. */
export function parseProductionProjects(
	value: unknown,
): { ok: true; value: ProductionProject[] } | { ok: false; error: string } {
	if (value === undefined) return { ok: true, value: [] };
	if (!isRecord(value) || !Array.isArray(value.projects))
		return {
			ok: false,
			error: `${PRODUCTION_CLOUD_SLUG}.projects must be a list`,
		};
	const projects: ProductionProject[] = [];
	for (const entry of value.projects) {
		if (!isRecord(entry) || typeof entry.id !== "string" || entry.id === "")
			return { ok: false, error: "each project needs an id" };
		if (entry.number !== undefined && typeof entry.number !== "string")
			return {
				ok: false,
				error: `project ${entry.id}'s number must be a string`,
			};
		projects.push(
			entry.number === undefined
				? { id: entry.id }
				: { id: entry.id, number: entry.number },
		);
	}
	return { ok: true, value: projects };
}

let kept: { stamp: string; projects: ProductionProject[] } | undefined;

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
		return missing ? [] : undefined;
	}
	try {
		const parsed: unknown = JSON.parse(text);
		const sections = isRecord(parsed) ? parsed.sections : undefined;
		const section = isRecord(sections)
			? sections[PRODUCTION_CLOUD_SLUG]
			: undefined;
		const read = parseProductionProjects(section);
		return read.ok ? read.value : undefined;
	} catch {
		return undefined;
	}
}
