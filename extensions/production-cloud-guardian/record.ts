/**
 * The record of production cloud changes that went ahead without asking:
 * one JSON line each, so a day's count can be read from the file.
 *
 * A line keeps when, which projects, and each change by its program and
 * the words that name what it does (`gcloud compute ssh`), never a
 * flag, a value or the rest of the command, which may hold a token or a
 * secret.
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import type { ProductionFindings } from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { stateDir } from "../../lib/internal/paths.ts";

/** Where the record is kept. */
export function recordPath(): string {
	return join(stateDir("production-cloud-guardian"), "changes.jsonl");
}

/** How many of a change's leading words name what it does, at most. */
const NAMING_WORDS = 5;

/**
 * A change as the record keeps it: past any leading `NAME=value`, its
 * words before the first flag, quote, `=` or word that could be an
 * address, a header or a path (`:`, `@`, `/`, `?`, `%`, `&`), so
 * `gcloud run services update svc --image x` keeps `gcloud run services
 * update svc`, and `curl https://user:pass@host` keeps only `curl`.
 * Its quotes are gone by the time it gets here, so the marks a value
 * holds are what stop it.
 */
export function changeName(write: string): string {
	const words = write.split(/\s+/).filter((word) => word !== "");
	const start = words.findIndex((word) => !/^[A-Za-z_]\w*=/.test(word));
	const kept: string[] = [];
	for (const word of start < 0 ? [] : words.slice(start)) {
		if (/^-|["'=$`:@/?%&\\]/.test(word)) break;
		kept.push(word);
		if (kept.length >= NAMING_WORDS) break;
	}
	return kept.join(" ");
}

/** How many changes one record line names. */
const MOST_CHANGES = 50;

/**
 * One record line for `findings`, at `at`: each change's name once, as
 * many as {@link MOST_CHANGES}, and how many more there were.
 */
export function recordLine(findings: ProductionFindings, at: Date): string {
	const changes = [...new Set(findings.writes.map(changeName))];
	const more = changes.length - MOST_CHANGES;
	return JSON.stringify({
		at: at.toISOString(),
		projects: findings.projects,
		pointed: findings.pointed,
		changes: changes.slice(0, MOST_CHANGES),
		...(more > 0 ? { more } : {}),
	});
}

/**
 * Add `findings` to the record at `path`. A record that can't be written
 * stops nothing: the change is still shown in the session.
 */
export function recordChange(
	findings: ProductionFindings,
	path = recordPath(),
	at = new Date(),
): void {
	try {
		mkdirSync(dirname(path), { recursive: true });
		appendFileSync(path, `${recordLine(findings, at)}\n`);
	} catch {
		// Shown in the session regardless, which is what the person reads.
	}
}
