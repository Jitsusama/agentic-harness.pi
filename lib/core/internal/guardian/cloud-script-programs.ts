/**
 * A script file the production cloud gate can't read as calls: a
 * program's, or a shell's too long to read within the budget. It is
 * judged by what its text names.
 */

import { type ReadBudget, withinBudget } from "./cloud-shell.ts";
import {
	type CloudJudgement,
	hasGraveCloudCall,
	namedProjects,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

/** Cloud programs a script of another language names when it runs one. */
const NAMES_CLOUD_PROGRAM =
	/(?<![\w.-])(gcloud|gsutil|bq|kubectl|helm|terraform|tofu|pulumi)(?![\w-])/g;

/** The flag by which a call of each says which project it goes to. */
const POINTS_GCLOUD: Record<string, RegExp> = {
	gcloud: / --project[= ]/,
	gsutil: / -p /,
	bq: / --project_id[= ]/,
};

/** The flag by which a call of each says which cluster it goes to. */
const POINTS_KUBECTL: Record<string, RegExp> = {
	kubectl: / --context[= ]/,
	helm: / --kube-context[= ]/,
};

/** How many of a program's namings of a cloud program are read as calls. */
const MOST_NAMINGS = 200;

/** How many lines one call written in a program is read over. */
const MOST_CALL_LINES = 8;

/** How many characters one call written in a program is read over. */
export const MOST_CALL_CHARS = 4000;

/** A line's end that says the call it writes goes on at the next. */
const GOES_ON = /[,([{+\\]\s*$/;

/**
 * What a program's script does to production, as far as its text
 * says: nothing unless it names a cloud program and a production
 * project is named in it, beside it or pointed at; then one change, grave
 * where a call it writes is ({@link writesGraveCall}). The change is
 * worded so that its first five words, which the record keeps, say
 * what ran it and which programs it names, and hold no path.
 */
export function programFindings(
	run: { readonly by?: string; readonly path: string },
	text: string,
	beside: readonly string[],
	judgement: CloudJudgement,
	budget: ReadBudget,
): ProductionFindings[] {
	const runs = [
		...new Set(Array.from(text.matchAll(NAMES_CLOUD_PROGRAM), (m) => m[1])),
	].filter((name): name is string => name !== undefined);
	if (runs.length === 0) return [];
	const named = [
		...new Set([...beside, ...namedProjects(text, judgement.projects)]),
	];
	const ambient = [
		...(leftToAmbient(text, POINTS_GCLOUD)
			? [judgement.ambient?.gcloudProject ?? ""]
			: []),
		...(leftToAmbient(text, POINTS_KUBECTL)
			? [judgement.ambient?.kubeContext ?? ""]
			: []),
	];
	const pointed = namedProjects(ambient.join("\n"), judgement.projects).filter(
		(id) => !named.includes(id),
	);
	const projects = [...named, ...pointed];
	if (projects.length === 0) return [];
	const said = `script by ${run.by ?? "path"} naming ${runs.join(",")} in ${run.path} (a program's script, whose calls can't be read)`;
	return [
		{
			command: text,
			projects,
			pointed,
			writes: [said],
			grave: writesGraveCall(text, budget) ? [said] : [],
		},
	];
}

/**
 * Whether a program's text names one of `points`' programs in a call
 * with no flag of that program's saying where it goes, which is so
 * left to where the machine points. Past {@link MOST_NAMINGS} it is
 * taken to.
 */
function leftToAmbient(text: string, points: Record<string, RegExp>): boolean {
	const namings = Array.from(text.matchAll(NAMES_CLOUD_PROGRAM)).filter(
		(naming) => points[naming[1] ?? ""] !== undefined,
	);
	return (
		namings.length > MOST_NAMINGS ||
		namings.some(
			(naming) =>
				!points[naming[1] ?? ""]?.test(callWritten(text, naming.index)),
		)
	);
}

/**
 * Whether a program's text writes a grave call: at each place it
 * names a cloud program, the words from the name to the end of what
 * it writes there, over the lines a list or a joined string runs on,
 * are read as that program's call and judged as the gate judges one.
 * So `delete` counts where it follows `gcloud` in a call, and not as a
 * word of the language. Text too long to read within the budget, or
 * that names cloud programs more than {@link MOST_NAMINGS} times,
 * counts, since nobody read it.
 */
function writesGraveCall(text: string, budget: ReadBudget): boolean {
	const namings = Array.from(text.matchAll(NAMES_CLOUD_PROGRAM));
	if (namings.length > MOST_NAMINGS) return true;
	const grave = withinBudget(() =>
		namings.some((naming) =>
			hasGraveCloudCall(callWritten(text, naming.index), budget),
		),
	);
	return grave ?? true;
}

/**
 * The call a program's text writes from `at`, as bare words: its line,
 * and each next one while the line before ends as a list or a joined
 * string goes on, with every mark of the language taken for a space.
 */
function callWritten(text: string, at: number): string {
	const lines = text
		.slice(at, at + MOST_CALL_CHARS)
		.split("\n", MOST_CALL_LINES);
	const last = lines.findIndex((line) => !GOES_ON.test(line));
	return lines
		.slice(0, last < 0 ? lines.length : last + 1)
		.join(" ")
		.replace(/[^A-Za-z0-9_.:/=@%~-]+/g, " ");
}
