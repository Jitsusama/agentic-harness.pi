/**
 * An orchestrator's standing rules, flowing down to the quests below it.
 *
 * The person writes the rules every quest in an orchestration follows
 * into the orchestrator quest's README, under Context. Each session
 * was told to read that README before starting, and the mission's was
 * 49 KB, of which the Context section is about 4 KB. This puts that
 * section, and only it, in the prompt of every session on a quest
 * below a marked orchestrator, as a standing context (lib/prompt): it
 * freezes into the system prompt at the first turn, and a later edit
 * to the section, or a session loading a quest under another
 * orchestrator, is said once as a message. The orchestrator's own
 * session reads its README itself and gets nothing here.
 *
 * A quest whose README says `context-stands: true` carries its own
 * Context after them, for a session whose whole work is its Context,
 * such as a router: read once by hand, an edit would never reach it.
 */

import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { parseQuestFrontMatter } from "../../../lib/internal/quest/documents/frontmatter.ts";
import { extractSection } from "../../../lib/internal/quest/documents/quest-doc.ts";
import { orchestrationOf } from "../../../lib/internal/quest/fields/orchestration.ts";
import { readmeFor } from "../../../lib/internal/quest/workspace/above.ts";
import type { StandingContextWording } from "../../../lib/prompt/index.ts";
import type { QuestFrontMatter } from "../../../lib/quest/types.ts";

const LABEL = "[Standing rules]";

/** How the standing rules read in the prompt and when they change. */
export const STANDING_RULES: StandingContextWording = {
	customType: "orchestrator-standing-rules",
	inPrompt: (text) => `\n\n${LABEL} ${text}`,
	changed: (text) =>
		text === null
			? `${LABEL} Now: no orchestrator's standing rules apply. This supersedes the standing rules given earlier.`
			: `${LABEL} Now: ${text} This supersedes the standing rules given earlier.`,
};

/**
 * What the rules end with where the orchestrator's README is a copy a
 * carry brought: an edit made since, on the machine the quest lives
 * on, is not in it.
 */
const CARRIED =
	"These were read from a copy of that README brought here with this session's carry, as old as that carry: the quest itself lives on another machine, and an edit made there since is not in them.";

/** Reads a quest's README by id, or undefined when it has none. */
export type ReadmeReader = (quest: string) => string | undefined;

/**
 * The standing rules for a session on this quest: the Context section
 * of the orchestrator quest above it, then the quest's own when its
 * README says it stands, or null when neither has any.
 */
export function standingRulesFor(
	quest: string,
	read: ReadmeReader,
): string | null {
	return rulesOf(quest, orchestratorOf(quest, read), read);
}

/**
 * The orchestrator's rules, said to be `carried` where they were read
 * from a copy, then the quest's own Context where it stands.
 */
function rulesOf(
	quest: string,
	by: string | undefined,
	read: ReadmeReader,
	carried = false,
): string | null {
	const above = by === undefined ? null : rulesIn(by, read(by));
	const parts = [
		above !== null && carried ? `${above}\n\n${CARRIED}` : above,
		ownContextOf(quest, read(quest)),
	].filter((part) => part !== null);
	return parts.length === 0 ? null : parts.join("\n\n");
}

/**
 * The standing rules for whichever quest is loaded, read again only
 * when the loaded quest changes, or any README the walk up to its
 * orchestrator read or looked for: its own (a reparent, a moved mark,
 * its own Context), each quest's between, the orchestrator's, and the
 * one the walk stopped at for want of it. The prompt asks on every
 * turn, so each is only looked at, by where it is read from and when
 * it was written. One that wasn't there is looked for again each
 * time: a room is brought the quests above a session's own after the
 * session first asked, and rules kept as absent until its own README
 * changed were never read. `workspaces` names the quests' scratches:
 * on a machine the session was carried to, the orchestrator's README
 * is read from the copy its carry laid beside them, where no quest of
 * that id lives here (quest/workspace/above.ts), and the rules say so.
 */
export function standingRules(
	questsRoot: () => string,
	workspaces?: () => string,
): (quest: string | null) => string | null {
	let last:
		| {
				quest: string;
				/** Each README asked for, by quest, as it then stood. */
				read: ReadonlyMap<string, string>;
				rules: string | null;
		  }
		| undefined;
	return (quest) => {
		if (!quest) return null;
		const found = (id: string) =>
			readmeFor(
				questsRoot(),
				id,
				workspaces === undefined
					? undefined
					: { workspaces: workspaces(), quest },
			);
		// Where a README is read from and when it was written: one a carry
		// laid a copy of, or the quests were brought since, stands otherwise.
		const standsAs = (id: string) => {
			const { path } = found(id);
			return `${path} ${modified(path)}`;
		};
		const same =
			last?.quest === quest &&
			[...last.read].every(([id, stood]) => standsAs(id) === stood);
		if (!same || last === undefined) {
			const asked = new Map<string, string>();
			const read: ReadmeReader = (id) => {
				asked.set(id, standsAs(id));
				return textAt(found(id).path);
			};
			const by = orchestratorOf(quest, read);
			const copy = by === undefined ? undefined : found(by).copy;
			last = { quest, read: asked, rules: rulesOf(quest, by, read, copy) };
		}
		return last.rules;
	};
}

/** The quest orchestrating `quest`, by id, as its READMEs say, if any. */
export function orchestratorOf(
	quest: string,
	read: ReadmeReader,
): string | undefined {
	const seen = new Map<string, QuestFrontMatter | undefined>();
	const frontMatter = (id: string) => {
		if (!seen.has(id)) {
			const readme = read(id);
			seen.set(
				id,
				readme ? parseQuestFrontMatter(readme)?.frontMatter : undefined,
			);
		}
		return seen.get(id);
	};
	return orchestrationOf(quest, frontMatter).by;
}

function rulesIn(by: string, readme: string | undefined): string | null {
	const body = readme ? parseQuestFrontMatter(readme)?.body : undefined;
	const context = body ? extractSection(body, "context").join("\n").trim() : "";
	if (!context) return null;
	return `The quest orchestrating this one, ${by}, sets these for every quest below it, from its README's Context section, so its README need not be read for them:\n\n${context}`;
}

function ownContextOf(
	quest: string,
	readme: string | undefined,
): string | null {
	const parsed = readme ? parseQuestFrontMatter(readme) : undefined;
	if (parsed?.frontMatter._extra?.["context-stands"] !== true) return null;
	const context = extractSection(parsed.body, "context").join("\n").trim();
	if (!context) return null;
	return `This quest, ${quest}, sets these in its own README's Context section, so its README need not be read for them:\n\n${context}`;
}

/** A reader of each quest's README under a quests root. */
export function readmeIn(questsRoot: string): ReadmeReader {
	return (quest) => textAt(join(questsRoot, quest, "README.md"));
}

/** The README at `path`, or nothing where none can be read. */
function textAt(path: string): string | undefined {
	try {
		return readFileSync(path, "utf8");
	} catch {
		// No README, no quest: the walk stops there.
		return undefined;
	}
}

function modified(path: string): number | undefined {
	try {
		return statSync(path).mtimeMs;
	} catch {
		// The orchestrator's README went away; its rules go with it.
		return undefined;
	}
}
