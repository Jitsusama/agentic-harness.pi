/**
 * A session whose log lost an entry comes back with its core tools.
 *
 * pi sets a resumed session's tools by replaying the system messages
 * on its branch, and the branch is walked back from the leaf through
 * each entry's parent. Only a session's first system message names
 * the tools pi declares by itself. So where one entry is gone, the
 * walk ends there, the replay never reaches that first message, and
 * the session starts without `read`, `bash`, `edit` and `write`; its
 * first run then writes their removal into the log, and every later
 * start replays that. On 8 December a cloud session came back from a
 * restart with no shell or file tools: a write had stopped part way
 * three days before, the next ran into it on one line, and both
 * entries were gone. It had run on with its tools in memory until
 * that start.
 *
 * So when a session starts on a branch whose first entry names a
 * parent the log does not hold, it is given back each of those four
 * that this start registers, that is not active, and that nothing it
 * can still read ever added. One a readable system message added and
 * a later one removed was put down on purpose, and stays down. No
 * other tool is touched: pi declares an extension's tool that nothing
 * readable names, as one registered since, so the break costs a
 * session none of those, and one that is down was put down. A start
 * that sets its tools itself, by a flag, is left as it asked.
 *
 * The first run after writes the tools into the log, so later starts
 * read them there. Until then each start gives them back again.
 *
 * Two things it cannot do. pi writes a tool lost to the break as
 * removed, exactly as it writes one an earlier start's flag took away:
 * where the log lost the tool's adding the two read alike, and the
 * tool comes back. And a rollover asked for before that first run
 * writes a fresh log that holds neither the tools nor the break, so
 * the session it starts is without them again.
 */

import type {
	ExtensionAPI,
	ExtensionContext,
} from "@earendil-works/pi-coding-agent";

/** The custom entry a log gets when its tools are given back. */
export const TOOLS_GIVEN_BACK = "tools-given-back";

/** A log entry, as far as this reads one. */
interface Linked {
	readonly type?: unknown;
	readonly parentId?: unknown;
	readonly message?: {
		readonly role?: unknown;
		readonly toolsAdded?: ReadonlyArray<{ readonly name?: unknown }>;
	};
}

/**
 * The parent a branch's first entry names though the log holds no such
 * entry, or undefined for a branch that reaches its log's first entry.
 * pi's walk back from the leaf stops at the first parent it can't find,
 * so only a broken branch begins with an entry that names one.
 */
export function missingParent(branch: readonly unknown[]): string | undefined {
	const parent = (branch[0] as Linked | undefined)?.parentId;
	return typeof parent === "string" && parent !== "" ? parent : undefined;
}

/**
 * pi's flags by which a start sets its tools itself. pi takes each
 * only as a word of its own, its value the next word, and reads
 * `--tools=read` as some extension's flag. A start that excludes
 * tools is not among them: pi never registers an excluded tool, so
 * none can be given back, and what the flag leaves in is mended.
 */
const TOOL_FLAGS: ReadonlySet<string> = new Set([
	"--tools",
	"-t",
	"--no-tools",
	"-nt",
	"--no-builtin-tools",
	"-nbt",
]);

/** Whether a start sets its tools itself, by one of pi's flags. */
export function namesItsTools(argv: readonly string[]): boolean {
	return argv.some((arg) => TOOL_FLAGS.has(arg));
}

/**
 * The tools a fresh session declares by pi's own doing, which only a
 * session's first system message names.
 */
const DECLARED_AT_FIRST: readonly string[] = ["read", "bash", "edit", "write"];

/** A log entry saying which tools were given back, as far as read. */
interface GivenBack {
	readonly type?: unknown;
	readonly customType?: unknown;
	readonly data?: {
		readonly tools?: unknown;
		readonly missingParent?: unknown;
	};
}

/** Whether `branch` already holds a record saying exactly this. */
function recorded(
	branch: readonly unknown[],
	tools: readonly string[],
	missing: string,
): boolean {
	return (branch as readonly GivenBack[]).some(
		(entry) =>
			entry?.type === "custom" &&
			entry.customType === TOOLS_GIVEN_BACK &&
			entry.data?.missingParent === missing &&
			Array.isArray(entry.data.tools) &&
			entry.data.tools.join() === tools.join(),
	);
}

/** The tools the system messages a branch reaches ever added. */
function addedOn(branch: readonly unknown[]): Set<string> {
	const added = new Set<string>();
	for (const entry of branch as readonly Linked[]) {
		if (entry?.type !== "message" || entry.message?.role !== "system") continue;
		for (const tool of entry.message.toolsAdded ?? []) {
			if (typeof tool?.name === "string") added.add(tool.name);
		}
	}
	return added;
}

/**
 * Give a session on a broken branch the tools its start could not
 * read, saying so in its window and its log. Returns their names.
 */
export function restoreToolsOfBrokenChain(
	pi: Pick<
		ExtensionAPI,
		"getActiveTools" | "getAllTools" | "setActiveTools" | "appendEntry"
	>,
	ctx: Pick<ExtensionContext, "sessionManager" | "hasUI" | "ui">,
	argv: readonly string[] = process.argv,
): string[] {
	if (namesItsTools(argv)) return [];
	// Most logs are whole, and their branch's first entry says so.
	const branch = ctx.sessionManager.getBranch();
	const missing = missingParent(branch);
	if (missing === undefined) return [];
	const active = new Set(pi.getActiveTools());
	const added = addedOn(branch);
	const registered = new Set(pi.getAllTools().map((tool) => tool.name));
	const lost = DECLARED_AT_FIRST.filter(
		(name) => registered.has(name) && !active.has(name) && !added.has(name),
	);
	if (lost.length === 0) return [];
	pi.setActiveTools([...active, ...lost]);
	if (ctx.hasUI) {
		ctx.ui.notify(
			`Gave back ${lost.join(", ")}: this session's log has lost an entry, so its start could not read which tools it had.`,
			"info",
		);
	}
	if (recorded(branch, lost, missing)) return lost;
	try {
		pi.appendEntry(TOOLS_GIVEN_BACK, { tools: lost, missingParent: missing });
	} catch {
		// The disk that tore a log may refuse its record: the window said it.
	}
	return lost;
}
