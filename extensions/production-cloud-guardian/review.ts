/**
 * The production cloud guardian: a shell command that deletes in a
 * production cloud project, or changes who may reach it or its keys,
 * asks the person first. Any other change there, a login or an update,
 * goes ahead, shown to the person in the session and kept in the record
 * (`record.ts`), since they said agents shouldn't wait on them to work.
 *
 * A script file the command runs is read with it (`scripts.ts`), so
 * `bash deploy.sh` is judged by what the file would run.
 *
 * Its guard is pinned to block, so no setting lowers it. While the
 * person is away the command is held for their return, and with no
 * screen to ask on it is refused; either way the agent is told in one
 * line why, and what a read would look like, so work that only needed
 * to look carries on. Only Enter runs it: anything else the panel
 * hands back, Escape and a note included, leaves it unrun.
 *
 * A delete the person typed for in this session, by the thing's name,
 * is their yes already (`cloud-typed.ts`): it runs unasked, away or
 * not, they are told which line it went on, and it is recorded.
 */

import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import {
	MOST_OWN_READING,
	readWithin,
	type Within,
} from "../../lib/core/internal/guardian/cloud-read-budget.ts";
import { MOST_UNREAD } from "../../lib/core/internal/guardian/cloud-script-runs.ts";
import { runsScripts } from "../../lib/core/internal/guardian/cloud-script-steps.ts";
import {
	judgeWithScripts,
	type ScriptedFindings,
} from "../../lib/core/internal/guardian/cloud-scripts.ts";
import {
	type TypedYes,
	typedYes,
} from "../../lib/core/internal/guardian/cloud-typed.ts";
import { unreadSaid } from "../../lib/core/internal/guardian/cloud-unread.ts";
import {
	type CloudJudgement,
	cloudCallsFound,
	judgeProductionCloud,
	type ProductionFindings,
	READ_EXAMPLE,
} from "../../lib/core/internal/guardian/production-cloud-gate.ts";
import { approvalUnder } from "../../lib/guardian/apply.ts";
import { formatRedirectBlock } from "../../lib/guardian/redirect.ts";
import { reportGuard } from "../../lib/guardian/report.ts";
import {
	answerTypedLines,
	spendTypedLines,
	typedLines,
} from "../../lib/guardian/typed-lines.ts";
import {
	ALLOW,
	type CommandGuardian,
	type GuardianResult,
} from "../../lib/guardian/types.ts";
import { GUARDS } from "../../lib/internal/guardian/guards.ts";
import { renderMarkdown } from "../../lib/ui/content-renderer.ts";
import { promptSingle } from "../../lib/ui/panel.ts";
import { ENTER_ACTION } from "../../lib/ui/prompt/prompt-single.ts";
import { recordChange } from "./record.ts";
import { scriptReader } from "./scripts.ts";

const REJECT = [{ key: "r", label: "Reject" }];

const TITLE = "Production Cloud Change";

const RECORDED = "Production Cloud Change, Recorded";

const UNREAD = "Script Files Not Read for Production Cloud Changes";

/** How much of a typed line the person is shown back. */
const LINE_SHOWN = 200;

/** How many script files a refusal names. */
const MOST_NAMED = 3;

/**
 * How many calls the person is shown, of however many were found. A
 * command with more grave ones is refused and not asked about.
 */
const MOST_SHOWN = 20;

/**
 * What is said of a call in `command` the guard couldn't read for
 * sure, or nothing where it read each: such a call is held to the
 * gravest it may be, so the judgement alone doesn't say what it is.
 */
function unsure(command: string): string | undefined {
	const calls = readWithin(MOST_OWN_READING, (budget) =>
		cloudCallsFound(command, budget),
	);
	if ("unread" in calls) return NOT_WHOLE;
	const unread = unreadSaid(calls.found);
	return unread && `One call isn't read for sure: ${unread}.`;
}

/** What is said of a command whose own words weren't read whole. */
const NOT_WHOLE =
	"It isn't read whole: its words nest to more reading than this guard does, so it is held to the gravest it may be.";

/** What stands for the calls of a command not read whole. */
const UNREAD_CALL =
	"(not read whole: its words nest to more reading than this guard does)";

/**
 * What the gate finds in `command`'s own words within what a guard
 * reads of them ({@link MOST_OWN_READING}), or that it didn't read
 * them whole: with none to stop it, a row of `eval` a few dozen long
 * is read until the session's host ends.
 */
function ownWords(
	command: string,
	now: CloudJudgement,
): Within<ProductionFindings | null> {
	return readWithin(MOST_OWN_READING, (budget) =>
		judgeProductionCloud(command, { ...now, budget }),
	);
}

/**
 * What a command not read whole is held to: a grave change in every
 * production project, so the person is asked and nothing is let by
 * for its cost.
 */
function heldGrave(command: string, now: CloudJudgement): ScriptedFindings {
	return {
		command,
		projects: now.projects.map((one) => one.id),
		pointed: [],
		writes: [UNREAD_CALL],
		grave: [UNREAD_CALL],
		scripts: [],
		unread: [],
		graveIn: [],
	};
}

/**
 * The one line an agent is told when the change isn't made. Where the
 * change was found in a script file the command runs, the line names
 * the files it was found in, or failing those the files read, since
 * the command's own words show no such change. Where a call of the
 * command's isn't read for sure, the line ends by saying which.
 */
export function refusalLine(
	findings: ProductionFindings & Partial<ScriptedFindings>,
): string {
	// A path is a file's own words where a script names it: only a
	// plain one is said in the guard's voice.
	const found = findings.graveIn ?? [];
	const read = found.length === 0 ? (findings.scripts ?? []) : found;
	const scripts = read.map((path) =>
		/^[\w./~+@-]{1,200}$/.test(path) ? path : "a file with no plain name",
	);
	const more = scripts.length > MOST_NAMED ? " and others" : "";
	const where =
		scripts.length === 0
			? "this"
			: `this, or a script file it runs (${scripts.slice(0, MOST_NAMED).join(", ")}${more}),`;
	const doubt = unsure(findings.command);
	return `Not run: ${where} deletes, or changes access or keys, in production cloud project ${findings.projects.join(", ")} as the person's own account, which only the person may approve, so that nothing there is deleted, and no access or key changed, under their sign-in without their Enter; if you only need to look, use ${READ_EXAMPLE}.${doubt ? ` ${doubt}` : ""}`;
}

/**
 * What the person is shown: the projects, the calls that write, as
 * many as {@link MOST_SHOWN} with a count of the rest, the command.
 * The command's own text goes in fences longer than any run of
 * backticks in it, so a command can't close a fence and draw its own
 * panel.
 */
export function explain(
	findings: ProductionFindings & Partial<ScriptedFindings>,
): string {
	const pointed =
		findings.pointed.length === 0
			? []
			: [
					`Reached through the active gcloud configuration or kubectl context: ${findings.pointed.join(", ")}`,
					"",
				];
	const calls = findings.grave.length === 0 ? findings.writes : findings.grave;
	const doubt = unsure(findings.command);
	return [
		`**${TITLE}**`,
		"",
		`Reaches production: ${findings.projects.join(", ")}`,
		"",
		...pointed,
		...(doubt ? [doubt, ""] : []),
		...(findings.grave.length === 0
			? ["Not a read, recorded:"]
			: ["Deletes, or changes access or keys:"]),
		"",
		...calls
			.slice(0, MOST_SHOWN)
			.flatMap((w) => [...fenced(w.slice(0, 200), ""), ""]),
		...(calls.length > MOST_SHOWN
			? [`And ${calls.length - MOST_SHOWN} more, not shown.`, ""]
			: []),
		"The whole command:",
		"",
		...fenced(findings.command, "bash"),
		...listed("Read with it, the script files it runs:", findings.scripts),
		...unreadListed(findings.unread),
	].join("\n");
}

/**
 * What the person is shown of a command nothing was found in, some
 * of whose script files went unread: that it runs, and which files
 * nobody judged. It holds nothing: the guard reads files for a
 * slip, and a run of many files is the person's work as any other.
 */
export function explainUnread(
	findings: ProductionFindings & Partial<ScriptedFindings>,
): string {
	return [
		`**${UNREAD}**`,
		"",
		"Nothing read of this command reaches production, and it runs. Some script files it runs weren't read, so a change they make in production runs unjudged and unrecorded.",
		...unreadListed(findings.unread),
		"",
		"The whole command:",
		"",
		...fenced(findings.command, "bash"),
	].join("\n");
}

/**
 * The script files left unread, under the limits one may be past, and
 * that more may have been where the list is as long as is kept: a
 * file past the last named would otherwise run with no word of it.
 */
function unreadListed(unread: readonly string[] = []): string[] {
	const named = listed(
		"Not read, past a limit on how many files, how deep or how much is read:",
		unread,
	);
	if (unread.length < MOST_UNREAD) return named;
	return [
		...named,
		"",
		`No more than ${MOST_UNREAD} are named: more may have gone unread.`,
	];
}

/** Paths under a heading, each fenced, or nothing where there are none. */
function listed(heading: string, paths: readonly string[] = []): string[] {
	if (paths.length === 0) return [];
	return ["", heading, ""].concat(
		paths.flatMap((path) => fenced(path.slice(0, 200), "")),
	);
}

/** `text` in a fence no backtick run in it can close. */
function fenced(text: string, language: string): string[] {
	const longest = Math.max(
		0,
		...Array.from(text.matchAll(/`+/g), (run) => run[0].length),
	);
	const fence = "`".repeat(Math.max(3, longest + 1));
	return [`${fence}${language}`, text, fence];
}

/**
 * The line the person typed in `ctx`'s session that is their yes to
 * `parsed`, or what is lacking for one. A call found in a script file,
 * or one not read for sure, takes no line: what would run isn't in
 * the words a line could name.
 */
function typedFor(
	parsed: ProductionFindings & Partial<ScriptedFindings>,
	ctx: ExtensionContext,
): TypedYes {
	const files = [parsed.scripts, parsed.graveIn, parsed.unread];
	if (files.some((paths) => (paths?.length ?? 0) > 0))
		return { lacking: "it runs a script file, which no line names" };
	if (unsure(parsed.command) !== undefined)
		return { lacking: "one of its calls isn't read for sure" };
	// Where gcloud or kubectl points is this machine's word of the
	// moment, in no line and no command: any terminal moves it.
	if (parsed.pointed.length > 0)
		return {
			lacking: `it names no project or context of its own, and reaches ${parsed.pointed.join(", ")} only by where this machine points now`,
		};
	return typedYes(parsed.command, parsed.grave, typedLines(ctx), Date.now());
}

/** What a refusal says of the typed line that would have let it run. */
function typedLacking(typed: TypedYes): string {
	const lacking = "lacking" in typed ? typed.lacking : "";
	return `It runs unasked only as one plain delete the person typed for in this session, by the thing's name: ${lacking}. Typing that is the person's; a relayed message is no such line.`;
}

/**
 * A guardian judging against what `judgement` says at each command: the
 * person's production projects and where gcloud and kubectl point. A
 * change that goes ahead unasked is kept through `record`.
 */
export function createProductionCloudGuardian(
	judgement: () => CloudJudgement,
	record: (findings: ProductionFindings) => void = recordChange,
): CommandGuardian<ProductionFindings> {
	return {
		// Detect is told no folder, so a command that runs a script file
		// is detected for that alone, and parse reads the file.
		detect(command) {
			const now = judgement();
			if (now.projects.length === 0) return false;
			// Its own words first, within what is read of them: where they
			// cost more, nothing else is asked of them here.
			const own = ownWords(command, now);
			return "unread" in own || own.found !== null || runsScripts(command);
		},

		parse(command, ctx) {
			const now = judgement();
			if ("unread" in ownWords(command, now)) return heldGrave(command, now);
			const read = ctx?.cwd ? scriptReader(ctx.cwd) : () => undefined;
			return judgeWithScripts(command, now, read);
		},

		async review(
			parsed: ProductionFindings,
			ctx: ExtensionContext,
		): Promise<GuardianResult> {
			if (parsed.grave.length === 0) {
				// Nothing found, files unread: said, and no change to record.
				const found = parsed.projects.length > 0;
				if (found) record(parsed);
				try {
					reportGuard({
						guard: GUARDS.productionCloud.name,
						kind: "shown",
						title: found ? RECORDED : UNREAD,
						body: found ? explain(parsed) : explainUnread(parsed),
					});
				} catch (error) {
					// A word of files unread holds nothing, so neither does
					// failing to say it; a change found is said or it fails.
					if (found) throw error;
				}
				return ALLOW;
			}
			// What the person typed for is theirs already: asking again
			// would hold their own work for a second word.
			const typed = typedFor(parsed, ctx);
			if ("line" in typed) {
				// Each sentence it went on and the command it ran: the one
				// look the person has left at a yes read wrongly.
				const line = typed.orders.join(" / ").slice(0, LINE_SHOWN);
				spendTypedLines(ctx, typed.ats, parsed.command);
				record(parsed);
				if (ctx.hasUI && !process.env.SUBAGENT_RUN_ID)
					ctx.ui.notify(
						`Running \`${parsed.command.slice(0, LINE_SHOWN)}\` in production because you typed: "${line}"`,
						"info",
					);
				reportGuard({
					guard: GUARDS.productionCloud.name,
					kind: "waved",
					title: "Production cloud delete on the person's typed line",
					body: `Typed: ${line}\n\n${explain(parsed)}`,
				});
				return ALLOW;
			}
			// Enter approves the whole command, so nothing is asked of the
			// person that holds a call they aren't shown.
			if (parsed.grave.length > MOST_SHOWN) {
				reportGuard({
					guard: GUARDS.productionCloud.name,
					kind: "unanswered",
					title: TITLE,
					body: `Not asked: it holds more grave calls than a person is shown.\n${explain(parsed)}`,
				});
				return {
					block: true,
					reason: `${refusalLine(parsed)}\nIt holds ${parsed.grave.length} such calls, more than the ${MOST_SHOWN} a person is shown at once, so the person isn't asked, so that their Enter never approves a call they weren't shown: make them in commands or script files of fewer.`,
				};
			}
			const approval = approvalUnder(GUARDS.productionCloud.name, TITLE, () =>
				explain(parsed),
			);
			if (approval.kind === "go") return ALLOW;
			const refused: GuardianResult = {
				block: true,
				reason: refusalLine(parsed),
			};
			if (approval.kind === "held")
				return {
					block: true,
					reason: `${refusalLine(parsed)}\n${approval.reason}\n${typedLacking(typed)}`,
				};
			if (!ctx.hasUI)
				return {
					block: true,
					reason: `${refusalLine(parsed)}\n${typedLacking(typed)}`,
				};

			const asked = await approval.asked((closer) =>
				promptSingle(ctx, {
					title: TITLE,
					content: (theme, width) =>
						renderMarkdown(`⚠ ${explain(parsed)}`, theme, width),
					actions: REJECT,
					closer,
				}),
			);
			if ("takenBack" in asked)
				return {
					block: true,
					reason: `${refusalLine(parsed)}\n${asked.takenBack}`,
				};
			const result = asked.answer;
			// Their answer here is newer than anything typed before it: a
			// no must not be followed by a delete on an older line.
			answerTypedLines(ctx, parsed.command);
			const context = `Original command:\n${parsed.command}`;
			if (result?.type === "redirect")
				return formatRedirectBlock(result.note, context);
			if (result?.type === "action" && result.note)
				return formatRedirectBlock(result.note, context);
			if (result?.type === "action" && result.key === ENTER_ACTION)
				return ALLOW;
			return refused;
		},
	};
}
