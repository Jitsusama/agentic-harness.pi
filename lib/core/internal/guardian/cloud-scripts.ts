/**
 * The script files a shell command runs, read into the production
 * cloud gate's judgement.
 *
 * The gate reads the words of a command. `bash deploy.sh` has none that
 * reach the cloud, so a delete inside the file ran unjudged: the gate
 * stopped a slip typed at a prompt and not the same slip saved first.
 * This finds the files a command runs and has the gate read them too:
 *
 * - a shell's script (`bash FILE`, `sh -eu FILE`, `source FILE`,
 *   `. FILE`) and a file run by its path (`./FILE`, `dir/FILE`) whose
 *   first line names a shell, or none, are read as shell text, and the
 *   scripts they run in turn;
 * - any other program's (`python3 FILE`, `node FILE`, a path whose
 *   first line names one) can't be read as calls, so one whose text
 *   names a cloud program counts as a change, and as a grave one where
 *   it also holds a word that deletes or changes access.
 *
 * What a file holds is fetched by the caller, so this stays pure. It
 * is a reader for a slip, not a boundary. It does not see: a relative
 * path after a `cd`; a program found by name on `PATH`; a script fed on
 * standard input or to a runner (`xargs bash FILE`, `ssh host bash
 * FILE`); a file a script writes and then runs; and a program that
 * reaches the cloud through a client library rather than a cloud
 * program.
 */

import {
	programName,
	type ShellCommand,
	type ShellWord,
	shellCommands,
} from "./cloud-shell.ts";
import {
	type CloudJudgement,
	judgeProductionCloud,
	namedProjects,
	type ProductionFindings,
} from "./production-cloud-gate.ts";

/** A script file a command runs, and how its text can be read. */
export interface ScriptRun {
	/** The path as the command wrote it. */
	readonly path: string;
	/**
	 * `shell` for a shell's script; `program` for another program's;
	 * `named` for a file run by its path, whose first line says which.
	 */
	readonly kind: "shell" | "program" | "named";
	/** The program it is handed to, where the command names one. */
	readonly by?: string;
}

/** What the gate found, with the script files read in finding it. */
export interface ScriptedFindings extends ProductionFindings {
	/** Each script file read, by the path that named it. */
	readonly scripts: readonly string[];
}

/** Fetches a script's text by its path, or nothing where it can't. */
export type ReadScript = (path: string) => string | undefined;

const SHELLS = new Set(["bash", "sh", "zsh", "dash", "ksh"]);

/** Programs that run the file they are given, which this can't read. */
const PROGRAMS = /^(python[0-9.]*|node|nodejs|deno|bun|tsx|ruby|perl)$/;

const NONE: ReadonlySet<string> = new Set();

/**
 * Words a command starts with that run the rest of it, each with its
 * flags that hold the next word, as `sudo -u NAME`. A flag or a
 * number is passed without being named here.
 */
const WRAPPERS = new Map<string, ReadonlySet<string>>([
	["sudo", new Set(["-u", "-g", "-h", "-p", "-D", "-R", "-U", "--user"])],
	["doas", new Set(["-u"])],
	["env", new Set(["-u", "-C", "--unset", "--chdir"])],
	["timeout", new Set(["-s", "--signal"])],
	["stdbuf", new Set(["-i", "-o", "-e"])],
	["time", NONE],
	["nice", NONE],
	["ionice", NONE],
	["nohup", NONE],
	["exec", NONE],
	["command", NONE],
	["setsid", NONE],
]);

/** Flags that hold the next word, by the program they are given to. */
const HOLDS_NEXT: Record<string, ReadonlySet<string>> = {
	shell: new Set(["-o", "+o", "-O", "+O", "--rcfile", "--init-file"]),
	python: new Set(["-W", "-X", "-Q"]),
	node: new Set([
		"-r",
		"--require",
		"--import",
		"--loader",
		"--experimental-loader",
		"-C",
		"--conditions",
	]),
};

/** Flags that have a program run its words or its input, not a file. */
const NO_FILE: Record<string, RegExp> = {
	shell: /^-[a-zA-Z]*[cs][a-zA-Z]*$/,
	python: /^(-c|-m|-)$/,
	node: /^(-e|--eval|-p|--print|-)$/,
	other: /^(-e|-E|-)$/,
};

/** How deep scripts that run scripts are followed. */
const DEEPEST = 4;

/** How many script files one command is read through. */
const MOST_SCRIPTS = 16;

/** Cloud programs a script of another language names when it runs one. */
const NAMES_CLOUD_PROGRAM =
	/(?<![\w.-])(gcloud|gsutil|bq|kubectl|helm|terraform|tofu|pulumi)(?![\w-])/g;

/**
 * Words that delete, or change who may reach a project or its keys,
 * where they stand in a program's text: there is no call to read them
 * in, so the word alone makes the script a grave one.
 */
const GRAVE_WORD =
	/(?<![\w-])(delete|destroy|purge|set-iam-policy|add-iam-policy-binding|remove-iam-policy-binding|sign-blob|sign-jwt)(?![\w-])|(?<![\w-])(gsutil|bq)(?![\w-])[^\n]*(?<![\w-])(rm|rb)(?![\w-])|(?<![\w-])keys(?![\w-])[^\n]*(?<![\w-])create(?![\w-])/;

/** The script files `command` runs, in the order found, each once. */
export function scriptsRun(command: string): ScriptRun[] {
	const found: ScriptRun[] = [];
	for (const run of shellCommands(command).flatMap(scriptOf)) {
		if (!found.some((one) => one.path === run.path)) found.push(run);
	}
	return found;
}

/** The script one simple command runs, where it runs one. */
function scriptOf(command: ShellCommand): ScriptRun[] {
	const words = command.words;
	const at = startsAt(words);
	const first = words[at];
	if (first === undefined) return [];
	const name = programName(first.text);
	const rest = words.slice(at + 1);
	if (first.text === "." || first.text === "source") {
		const path = rest[0]?.text;
		return path ? [{ path, kind: "shell", by: "source" }] : [];
	}
	const family = SHELLS.has(name)
		? "shell"
		: /^python/.test(name)
			? "python"
			: /^(node|nodejs|deno|bun|tsx)$/.test(name)
				? "node"
				: PROGRAMS.test(name)
					? "other"
					: undefined;
	if (family !== undefined) {
		const path = fileGiven(rest, family);
		if (path === undefined) return [];
		return [{ path, kind: family === "shell" ? "shell" : "program", by: name }];
	}
	// A file run by its own path; a bare name is looked up on PATH,
	// which this doesn't follow.
	if (first.text.includes("/")) return [{ path: first.text, kind: "named" }];
	return [];
}

/**
 * Where a command's own program stands: past each `NAME=value`, and
 * past a wrapper with its flags, its numbers and its own `NAME=value`,
 * as in `sudo -E env TZ=UTC timeout 30 ./deploy.sh`.
 */
function startsAt(words: readonly ShellWord[]): number {
	let at = 0;
	let holds: ReadonlySet<string> | undefined;
	while (at < words.length) {
		const text = words[at]?.text ?? "";
		const wrapper = WRAPPERS.get(programName(text));
		if (/^[A-Za-z_]\w*=/.test(text)) at += 1;
		else if (wrapper !== undefined) {
			holds = wrapper;
			at += 1;
		} else if (holds === undefined) break;
		else if (holds.has(text)) at += 2;
		else if (/^(-.*|\d+(\.\d+)?[smhd]?)$/.test(text)) at += 1;
		else break;
	}
	return at;
}

/** The file a program is given to run, or nothing where it runs none. */
function fileGiven(
	words: readonly ShellWord[],
	family: string,
): string | undefined {
	const holds = HOLDS_NEXT[family] ?? new Set<string>();
	const none = NO_FILE[family] ?? NO_FILE.other;
	for (let at = 0; at < words.length; at += 1) {
		const text = words[at]?.text ?? "";
		if (none?.test(text)) return undefined;
		if (text === "--") return words[at + 1]?.text;
		if (holds.has(text)) at += 1;
		else if (!text.startsWith("-") && !text.startsWith("+")) return text;
	}
	return undefined;
}

/** A file's text sorted by how it can be read. */
interface ScriptsRead {
	/** Each file read, by the path that named it. */
	readonly paths: string[];
	/** Shell text, each file's whole. */
	readonly shell: string[];
	/** Another program's text, with what ran it. */
	readonly programs: { readonly run: ScriptRun; readonly text: string }[];
}

/**
 * Every script `command` runs, and each a shell script among them
 * runs, as far as {@link DEEPEST} and {@link MOST_SCRIPTS} go. A file
 * that can't be fetched is left out.
 */
function scriptsRead(command: string, read: ReadScript): ScriptsRead {
	const found: ScriptsRead = { paths: [], shell: [], programs: [] };
	const seen = new Set<string>();
	const follow = (text: string, depth: number): void => {
		if (depth > DEEPEST) return;
		for (const run of scriptsRun(text)) {
			if (seen.has(run.path) || seen.size >= MOST_SCRIPTS) continue;
			seen.add(run.path);
			const held = read(run.path);
			if (held === undefined) continue;
			found.paths.push(run.path);
			if (readsAsShell(run, held)) {
				found.shell.push(held);
				follow(held, depth + 1);
			} else found.programs.push({ run, text: held });
		}
	};
	follow(command, 1);
	return found;
}

/**
 * Whether a script's text is a shell's: by what it is handed to, or
 * for a file run by its path by its first line, where none is a
 * shell's too, as the kernel hands such a file to `sh`.
 */
function readsAsShell(run: ScriptRun, text: string): boolean {
	if (run.kind !== "named") return run.kind === "shell";
	const first = /^#!\s*(\S+)(?:\s+(\S+))?/.exec(text);
	if (first === null) return true;
	const program = programName(first[1] ?? "");
	return SHELLS.has(program === "env" ? programName(first[2] ?? "") : program);
}

/**
 * What a command does to production, the script files it runs
 * included: the gate's judgement of the command and its shell scripts
 * read as one text, so a project the command names holds for a bare
 * call in the script, joined by each program's script that names a
 * cloud program. Null as the gate's is.
 */
export function judgeWithScripts(
	command: string,
	judgement: CloudJudgement,
	read: ReadScript,
): ScriptedFindings | null {
	if (judgement.projects.length === 0) return null;
	const scripts = scriptsRead(command, read);
	const whole = [command, ...scripts.shell].join("\n");
	const found = judgeProductionCloud(whole, judgement);
	const programs = scripts.programs.flatMap(({ run, text }) =>
		programFindings(run, `${whole}\n${text}`, text, judgement),
	);
	if (found === null && programs.length === 0) return null;
	const all = [...(found === null ? [] : [found]), ...programs];
	const each = (pick: (one: ProductionFindings) => readonly string[]) => [
		...new Set(all.flatMap(pick)),
	];
	const projects = each((one) => one.projects);
	return {
		command,
		projects,
		pointed: each((one) => one.pointed),
		writes: each((one) => one.writes),
		grave: each((one) => one.grave),
		scripts: scripts.paths,
	};
}

/**
 * What a program's script does to production, as far as its text
 * says: nothing unless it names a cloud program and a production
 * project is named beside it or pointed at; then one change, grave
 * where the text holds a {@link GRAVE_WORD}.
 */
function programFindings(
	run: ScriptRun,
	around: string,
	text: string,
	judgement: CloudJudgement,
): ProductionFindings[] {
	const runs = [
		...new Set(Array.from(text.matchAll(NAMES_CLOUD_PROGRAM), (m) => m[1])),
	].filter((name): name is string => name !== undefined);
	if (runs.length === 0) return [];
	const named = namedProjects(around, judgement.projects);
	const ambient = [
		...(runs.some((name) => /^(gcloud|gsutil|bq)$/.test(name))
			? [judgement.ambient?.gcloudProject ?? ""]
			: []),
		...(runs.some((name) => /^(kubectl|helm)$/.test(name))
			? [judgement.ambient?.kubeContext ?? ""]
			: []),
	];
	const pointed = namedProjects(ambient.join("\n"), judgement.projects).filter(
		(id) => !named.includes(id),
	);
	const projects = [...named, ...pointed];
	if (projects.length === 0) return [];
	const said = `${run.by ? `${run.by} ` : ""}${run.path} (names ${runs.join(", ")}; a program's script, whose calls can't be read)`;
	return [
		{
			command: around,
			projects,
			pointed,
			writes: [said],
			grave: GRAVE_WORD.test(text) ? [said] : [],
		},
	];
}
