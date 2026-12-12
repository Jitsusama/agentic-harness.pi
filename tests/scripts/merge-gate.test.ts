/**
 * merge-gate.sh as review_offer merge runs it: bash running the script as
 * it stands, in a clone of a bare origin with this harness's Biome and
 * vitest installed, the commit to merge as its last word. Each case
 * commits a change on a branch off a main that holds a Biome config, the
 * package.json pinning Biome, and the package's two count rules with
 * one script waiting on its suppression, so only the change's own files
 * are judged. A change that passes goes on to lent-check-gate.sh, whose
 * stand-in keeper here holds a passing check of every commit, and on to
 * host-gate.sh, which lets a change that touches nothing hosts run
 * through without a test:host run.
 *
 * Long because every case drives the one gate through the same harness,
 * change and gate helpers, which hold main's rules, lists and settings,
 * and a second file would have to copy them and keep them in step.
 */

import { execFile, execFileSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { isRecord } from "../../lib/internal/record.ts";
import {
	bareOrigin,
	cloneAt,
	folder,
	removeAll,
} from "../lib/internal/carry/support/machines.ts";
import { git } from "../support/git-fixture.ts";
import { plantParentByGraph } from "./support/commit-graph.ts";
import { forgeAsMerged } from "./support/forged-object.ts";
// Imported only to be named, so `--changed` runs this file when a script
// it runs changes alone: merge-gate.sh, from its path below, and the
// lent-check-gate.sh and host-gate.sh it runs in turn, the words the
// first works out, and the gate-objects.sh each sources.
import "../../scripts/gate-objects.sh";
import "../../scripts/host-gate.sh";
import "../../scripts/lent-check-gate.sh";
import "../../scripts/lent-check-words.sh";
import "./merge-gate-nix-offload.sh";
import "../../scripts/merge-gate.sh";

const run = promisify(execFile);
const ROOT = join(import.meta.dirname, "..", "..");
const GATE = join(ROOT, "scripts", "merge-gate.sh");
/** The fetching and printing both gates source. */
const OBJECTS = join(ROOT, "scripts", "gate-objects.sh");
/** Biome's own launcher, as this checkout installed it. */
const BIOME = realpathSync(
	join(ROOT, "node_modules", "@biomejs", "biome", "bin", "biome"),
);
/** vitest's own launcher, as this checkout installed it. */
const VITEST = realpathSync(join(ROOT, "node_modules", "vitest", "vitest.mjs"));
/** Where the package rules on code live, here and in the fixture. */
const CODE_RULES = "tests/package/code";
/** The package rules whose counts only fall, which the gate runs, and what they import. */
const COUNT_RULES = [
	"every-long-file-says-why.test.ts",
	"linters-stay-on.test.ts",
	"names-stay-out.test.ts",
	"package-files.ts",
];
/** The long-file rule's list on main: nothing waits. */
const LONG_LIST = `${CODE_RULES}/long-files-waiting.txt`;
/** The suppression rule's list, whose one line on main is OLD's. */
const SUPPRESSION_LIST = `${CODE_RULES}/suppressions-waiting.txt`;
/** The names rule's list on main: nothing waits. */
const NAMES_LIST = `${CODE_RULES}/names-waiting.txt`;
/** A script on main that turns shellcheck off once, and waits. */
const OLD = "scripts/old.sh";
/** A script that turns shellcheck off once. */
const LOOSE = "#!/usr/bin/env bash\n# shellcheck disable=SC2086\necho $1\n";
/** The suppression list holding `lines`, under its comment. */
const suppressionList = (...lines: string[]): string =>
	["# Waiting.", ...lines, ""].join("\n");
/**
 * Each case's gate starts vitest, which takes seconds on a loaded machine,
 * so a case has longer than vitest's five-second default.
 */
const GATE_TIMEOUT_MS = 60_000;
/** The lines past which a code file must say why it's long. */
const LONG_FILE_LINES = 800;

/** The Biome version this harness pins. */
const PINNED = biomePin(readFileSync(join(ROOT, "package.json"), "utf8"));
/** A config judging as the harness does: tabs, and the recommended rules. */
const CONFIG = `{ "formatter": { "indentStyle": "tab" } }\n`;

const made: string[] = [];
afterEach(() => removeAll(made));

/** The Biome version a package.json pins. */
function biomePin(text: string): string {
	const parsed: unknown = JSON.parse(text);
	if (!isRecord(parsed) || !isRecord(parsed.devDependencies)) return "";
	const pin = parsed.devDependencies["@biomejs/biome"];
	return typeof pin === "string" ? pin : "";
}

/** A package.json pinning Biome at `version`. */
function packageJson(version: string): string {
	return `${JSON.stringify(
		{ name: "h", devDependencies: { "@biomejs/biome": version } },
		null,
		"\t",
	)}\n`;
}

/**
 * A harness clone whose main holds a Biome config and pin and the count
 * rules with nothing waiting, Biome and vitest installed.
 */
async function harness(): Promise<string> {
	const origin = await bareOrigin(made);
	const checkout = await cloneAt(origin, join(folder(made, "clone"), "h"));
	const files: Record<string, string> = {
		"biome.jsonc": CONFIG,
		"package.json": packageJson(PINNED),
		".gitignore": "node_modules\n",
		[LONG_LIST]: "# Nothing waits.\n",
		[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`),
		[NAMES_LIST]: "# Nothing waits.\n",
		[OLD]: LOOSE,
	};
	for (const rule of COUNT_RULES) {
		files[`${CODE_RULES}/${rule}`] = readFileSync(
			join(ROOT, CODE_RULES, rule),
			"utf8",
		);
	}
	for (const [file, text] of Object.entries(files)) {
		mkdirSync(dirname(join(checkout, file)), { recursive: true });
		writeFileSync(join(checkout, file), text);
		await git(checkout, "add", file);
	}
	await git(checkout, "commit", "-q", "-m", "biome");
	await git(checkout, "push", "-q", "origin", "HEAD:main");
	const bin = join(checkout, "node_modules", ".bin");
	mkdirSync(bin, { recursive: true });
	symlinkSync(BIOME, join(bin, "biome"));
	symlinkSync(VITEST, join(bin, "vitest"));
	symlinkSync(
		join(ROOT, "node_modules", "vitest"),
		join(checkout, "node_modules", "vitest"),
	);
	return checkout;
}

/** An attributes line that merges every list as a union. */
const UNION = "*.txt merge=union\n";
/** A merge driver that keeps both sides' lines, as a union would. */
const CONCATENATE = "cat %B >> %A";

/** A global config file that merges every file as a union. */
function unionConfig(): string {
	const file = join(folder(made, "config"), "gitconfig");
	writeFileSync(file, "[merge]\n\tdefault = union\n");
	return file;
}

/**
 * A head listing a new suppression beside OLD's line, which main then takes
 * off, answering the head. Merged as a union, both lines would stand, and
 * the gate would judge a list neither side wrote rather than refuse the
 * conflict.
 */
async function listedBesideOneMainTookOff(checkout: string): Promise<string> {
	const sha = await change(checkout, {
		"scripts/new.sh": LOOSE,
		[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/new.sh 1"),
	});
	await git(checkout, "checkout", "-q", "-B", "fixed", "origin/main");
	await git(checkout, "rm", "-q", OLD);
	writeFileSync(join(checkout, SUPPRESSION_LIST), suppressionList());
	await git(checkout, "commit", "-q", "-a", "-m", "old goes");
	await git(checkout, "push", "-q", "origin", "HEAD:main");
	return sha;
}

/** Lands `files` on main, as a change merged before the head's cut. */
async function landed(
	checkout: string,
	files: Record<string, string>,
): Promise<void> {
	await change(checkout, files);
	await git(checkout, "push", "-q", "origin", "HEAD:main");
	await git(checkout, "fetch", "-q", "origin");
}

/** A GritQL plugin that faults every call to `name`, saying `message`. */
function plugin(name: string, message: string): string {
	return `language js\n\n\`${name}($_)\` as $call where {\n\tregister_diagnostic(span=$call, message="${message}")\n}\n`;
}

/** Commits `files` on a branch of their own, answering the commit. */
async function change(
	checkout: string,
	files: Record<string, string>,
): Promise<string> {
	await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
	for (const [file, text] of Object.entries(files)) {
		const path = join(checkout, file);
		mkdirSync(dirname(path), { recursive: true });
		writeFileSync(path, text);
		await git(checkout, "add", "--", file);
	}
	await git(checkout, "commit", "-q", "-m", "change");
	return git(checkout, "rev-parse", "HEAD");
}

/**
 * A path whose git says `version` when asked, and hands everything else
 * to the git past it on the path.
 */
function gitSaying(version: string): NodeJS.ProcessEnv {
	const standIn = folder(made, "git");
	writeFileSync(
		join(standIn, "git"),
		`#!/bin/sh\nif [ "$1" = --version ]; then echo "${version}"; exit 0; fi\nPATH="\${PATH#*:}" exec git "$@"\n`,
		{ mode: 0o755 },
	);
	return { PATH: `${standIn}:${process.env.PATH ?? ""}` };
}

/**
 * A path whose git writes each fetch it's asked for to `log`, a line
 * each, and hands every command to the git past it on the path.
 */
function fetchesLogged(log: string): NodeJS.ProcessEnv {
	const standIn = folder(made, "git");
	writeFileSync(
		join(standIn, "git"),
		`#!/bin/sh\ncase " $* " in *" fetch "*) echo "$*" >> "${log}" ;; esac\nPATH="\${PATH#*:}" exec git "$@"\n`,
		{ mode: 0o755 },
	);
	return { PATH: `${standIn}:${process.env.PATH ?? ""}` };
}

/**
 * The fetches a run under `fetchesLogged(log)` asked for, split into
 * those asked of `origin` and the rest. A log that isn't there throws,
 * since every gate run fetches its head, so a run that wrote none never
 * reached the stand-in, and an empty list from it would prove nothing.
 */
function fetchesIn(
	log: string,
	origin: string,
): { fromOrigin: string[]; elsewhere: string[] } {
	if (!existsSync(log))
		throw new Error(`the stand-in git logged nothing to ${log}`);
	const lines = readFileSync(log, "utf8").split("\n").filter(Boolean);
	return {
		fromOrigin: lines.filter((line) => line.includes(origin)),
		elsewhere: lines.filter((line) => !line.includes(origin)),
	};
}

/**
 * A path whose git init of the gate's store makes it and then fails,
 * saying it couldn't lock the config, as an init that lost the race to
 * another gate's does, and hands every other command, the judging copy's
 * init included, to the git past it.
 */
function initLosingTheRace(): NodeJS.ProcessEnv {
	const standIn = folder(made, "git");
	writeFileSync(
		join(standIn, "git"),
		`#!/bin/sh\nPATH="\${PATH#*:}"\ncase " $* " in *" init "*"/objects.git "*) git "$@"; echo "error: could not lock config file: File exists" >&2; exit 1 ;; esac\nexec git "$@"\n`,
		{ mode: 0o755 },
	);
	return { PATH: `${standIn}:${process.env.PATH ?? ""}` };
}

/**
 * The folders Biome reads no nested config under, wherever on a path they
 * sit, as merge-gate.sh's probe names them.
 */
const UNREAD_UNDER = [".git", ".cache", ".turbo"];

/** Whether Biome reads nested configs in a copy under `path`. */
function readsNestedUnder(path: string): boolean {
	return !path.split(sep).some((part) => UNREAD_UNDER.includes(part));
}

/** Whether `at` is `home` or a folder holding it. */
function homeOrAbove(at: string, home: string): boolean {
	return home === at || home.startsWith(at.endsWith(sep) ? at : at + sep);
}

/**
 * Where a state folder may go, nearest first: the temp folder, then each
 * folder holding it below the home folder, so none litters the home, then
 * the runtime folder and /tmp, as a pi session's temp folder is under
 * ~/.cache, where Biome reads no nested config.
 */
function statePlaces(): string[] {
	const home = realpathSync(homedir());
	const temp = realpathSync(tmpdir());
	const places = [temp];
	for (let at = dirname(temp); !homeOrAbove(at, home); at = dirname(at)) {
		places.push(at);
	}
	const runtime = process.env.XDG_RUNTIME_DIR;
	if (runtime) places.push(runtime);
	places.push("/tmp");
	return places;
}

/**
 * A state folder for the gate, which makes its copies there, in the first
 * place whose real path passes through no folder Biome reads no nested
 * config under, as ~/.local/state passes on a machine. Where none passes
 * or none can be written, it throws, naming every place it tried, rather
 * than have the gate refuse every case for its folder.
 */
function stateHome(): string {
	const tried: string[] = [];
	for (const place of statePlaces()) {
		tried.push(place);
		try {
			if (!readsNestedUnder(realpathSync(place))) continue;
			const dir = realpathSync(mkdtempSync(join(place, "merge-gate-state-")));
			made.push(dir);
			return dir;
		} catch {
			// A place that isn't there or can't be written gives way to the next.
		}
	}
	const places = tried.join(", ");
	throw new Error(
		`No state folder Biome reads nested configs under goes in ${places}.`,
	);
}

/** Where the gate makes its copies, under the state folder `state`. */
function roomOf(state: string): string {
	return join(state, "pi", "agentic-harness.pi", "merge-gate", "scratch");
}

/**
 * The room under `state`, made and then kept from being written, so the
 * gate finds it there but can make no folder in it, as on a full disk.
 */
function unwritableRoom(state: string): string {
	const room = roomOf(state);
	mkdirSync(room, { recursive: true });
	chmodSync(room, 0o555);
	return room;
}

/** The gate's copies left in `room`, which a run should take with it. */
function copiesIn(room: string): string[] {
	return readdirSync(room).filter((name) => name.startsWith("merge-gate."));
}

/** The characters in `text` a terminal would act on rather than show. */
function controlsIn(text: string): string[] {
	return [...text].filter((character) => {
		const code = character.charCodeAt(0);
		return (code < 32 && code !== 9 && code !== 10) || code === 127;
	});
}

/**
 * A stand-in nix-offload whose keeper holds a passing lent check of every
 * commit against each of its forebears, beside this file.
 */
const KEEPS_EVERY_CHECK = join(
	import.meta.dirname,
	"merge-gate-nix-offload.sh",
);

/**
 * The folders a gate's run reads a keeper that passed every check from,
 * and a profile whose bash the check's words name.
 */
function everyCheckKept(): { keeper: string; profile: string } {
	const keeper = folder(made, "keeper");
	copyFileSync(KEEPS_EVERY_CHECK, join(keeper, "nix-offload"));
	chmodSync(join(keeper, "nix-offload"), 0o755);
	// A cloud room, where the gate judges a commit itself, whatever
	// machine runs this: on any other it has a room judge it
	// (gate-there.test.ts).
	writeFileSync(
		join(keeper, "hostname"),
		"#!/bin/sh\necho v2s-gcp-provider-pur3w9-1796380160\n",
	);
	chmodSync(join(keeper, "hostname"), 0o755);
	const shell = join(folder(made, "store"), "0000-bash", "bin");
	mkdirSync(shell, { recursive: true });
	writeFileSync(join(shell, "bash"), "");
	chmodSync(join(shell, "bash"), 0o755);
	const profile = folder(made, "profile");
	symlinkSync(join(shell, "bash"), join(profile, "bash"));
	return { keeper, profile };
}

/**
 * What the gate answers for `sha` in `checkout`, with a proven runtime
 * host-gate.sh can resolve, as on a machine that runs hosts, and a keeper
 * holding a passing lent check of the commit.
 */
async function gate(
	checkout: string,
	sha: string,
	given: NodeJS.ProcessEnv = {},
): Promise<{ code: number; said: string }> {
	const { keeper, profile } = everyCheckKept();
	// A stand-in git given first takes the rest of PATH as the real one, so
	// the keeper goes second there, where git isn't found in it.
	const path = given.PATH
		? given.PATH.replace(":", `:${keeper}:`)
		: `${keeper}:${process.env.PATH ?? ""}`;
	const env = {
		...process.env,
		PI_HOST_RUNTIME: folder(made, "runtime"),
		XDG_STATE_HOME: stateHome(),
		HOST_TEST_PROFILES: profile,
		LENT_CHECK_WORDS: join(ROOT, "scripts", "lent-check-words.sh"),
		...given,
		PATH: path,
	};
	try {
		const { stdout, stderr } = await run("bash", [GATE, sha], {
			cwd: checkout,
			env,
		});
		return { code: 0, said: stdout + stderr };
	} catch (error) {
		if (!isRecord(error)) throw error;
		const { code, stdout, stderr } = error;
		return {
			code: typeof code === "number" ? code : -1,
			said: `${typeof stdout === "string" ? stdout : ""}${typeof stderr === "string" ? stderr : ""}`,
		};
	}
}

/**
 * A harness checkout whose state's store holds main, left by one gate
 * run that passed a tidy change.
 */
async function heldOnce(): Promise<{
	checkout: string;
	state: string;
	origin: string;
}> {
	const checkout = await harness();
	const state = stateHome();
	const origin = await git(checkout, "remote", "get-url", "origin");
	const tidy = await change(checkout, {
		"lib/tidy.ts": "export const tidy = 1;\n",
	});
	const first = await gate(checkout, tidy, { XDG_STATE_HOME: state });
	expect(first.code, first.said).toBe(0);
	return { checkout, state, origin };
}

/**
 * Open every pack of the store at `store` out into loose files. Each
 * pack is moved aside first, since git unpacks nothing it finds held.
 */
function unpacked(store: string): void {
	const packs = join(store, "objects", "pack");
	const aside = join(store, "packs-aside");
	mkdirSync(aside);
	for (const name of readdirSync(packs)) {
		renameSync(join(packs, name), join(aside, name));
	}
	for (const name of readdirSync(aside)) {
		if (!name.endsWith(".pack")) continue;
		execFileSync("git", ["--git-dir", store, "unpack-objects", "-q"], {
			input: readFileSync(join(aside, name)),
		});
	}
}

/**
 * Take main's config out of the state's store, as a disk could lose it,
 * wherever the store keeps it. The gate fetches main under the machine's
 * own git config, which says whether a fetch is left loose or as a pack:
 * on a machine that packs every fetch no loose file stood to remove, so
 * a store that holds the file only in a pack is opened out first.
 */
async function loseMainsConfig(checkout: string, state: string): Promise<void> {
	const store = join(
		state,
		"pi",
		"agentic-harness.pi",
		"merge-gate",
		"objects.git",
	);
	const blob = await git(checkout, "rev-parse", "origin/main:biome.jsonc");
	const loose = join(store, "objects", blob.slice(0, 2), blob.slice(2));
	if (!existsSync(loose)) unpacked(store);
	expect(existsSync(loose), `main's config, loose in ${store}`).toBe(true);
	rmSync(loose);
}

/** Gate a second change in the same state, logging the fetches it makes. */
async function gateAgainLogged(
	checkout: string,
	state: string,
): Promise<{ answered: { code: number; said: string }; log: string }> {
	const other = await change(checkout, {
		"lib/other.ts": "export const other = 1;\n",
	});
	const log = join(folder(made, "fetches"), "log");
	const answered = await gate(checkout, other, {
		...fetchesLogged(log),
		XDG_STATE_HOME: state,
	});
	return { answered, log };
}

describe("merge-gate.sh", { timeout: GATE_TIMEOUT_MS }, () => {
	it("lets a tidy change through to host-gate", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered).toMatchObject({
			code: 0,
			said: expect.stringContaining("touches nothing pi hosts run"),
		});
	});

	it("hands a tidy change to lent-check-gate, which wants its check", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const none = folder(made, "none");
		writeFileSync(join(none, "nix-offload"), "#!/bin/sh\nexit 0\n");
		chmodSync(join(none, "nix-offload"), 0o755);

		const answered = await gate(checkout, sha, {
			PATH: `${none}:${process.env.PATH ?? ""}`,
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain(`nothing checked it at ${sha}`);
		expect(answered.said).not.toContain("host-gate:");
	});

	it("refuses a change Biome would format, naming the file and the fix", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
		expect(answered.said).toContain("pnpm lint:fix");
		expect(answered.said).not.toContain("host-gate:");
	});

	it("refuses a change Biome would format, whatever the person's graft file says", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});
		await git(checkout, "checkout", "-q", "-B", "moved", "origin/main");
		await git(checkout, "commit", "-q", "--allow-empty", "-m", "main moves");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		// One making the head the parent of main's newest commit would make
		// the head the base, so the change would seem to touch no file for
		// Biome to read.
		const main = await git(checkout, "rev-parse", "origin/main");
		const grafts = join(folder(made, "grafts"), "grafts");
		writeFileSync(grafts, `${main} ${sha}\n`);

		const answered = await gate(checkout, sha, { GIT_GRAFT_FILE: grafts });

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
	});

	it("refuses a change Biome would format, whatever the checkout's commit-graph says", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});
		await git(checkout, "checkout", "-q", "-B", "moved", "origin/main");
		await git(checkout, "commit", "-q", "--allow-empty", "-m", "main moves");
		const behind = await git(checkout, "rev-parse", "HEAD");
		await git(checkout, "commit", "-q", "--allow-empty", "-m", "main moves on");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		// The gate's own repository borrows the checkout's objects, and its
		// graph with them, so one naming the head as a parent of main's
		// commit before its newest would make the head the base there too.
		const main = await git(checkout, "rev-parse", "origin/main");
		await plantParentByGraph(checkout, behind, sha);
		const planted = await git(checkout, "merge-base", `${main}^{commit}`, sha);
		expect(planted, "the graph names the head as merged").toBe(sha);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
	});

	it("judges the head origin holds, though the checkout forges it as merged", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});
		await git(checkout, "push", "-q", "origin", "HEAD:work");
		// Read from the checkout, the head would hold main's tree and name
		// main as its parent, and so change nothing.
		const main = await git(checkout, "rev-parse", "origin/main");
		await forgeAsMerged(checkout, sha, main);
		const forged = await git(checkout, "diff", "--name-only", main, sha);
		expect(forged, "the forged head reads as no change").toBe("");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
	});

	it("judges the head an origin named by URL holds, though the checkout forges it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});
		await git(checkout, "push", "-q", "origin", "HEAD:work");
		// A URL, as every real origin is, so origin's own upload-pack sends
		// what the gate asks for, not one the gate names.
		const origin = await git(checkout, "remote", "get-url", "origin");
		await git(checkout, "remote", "set-url", "origin", `file://${origin}`);
		const main = await git(checkout, "rev-parse", "origin/main");
		await forgeAsMerged(checkout, sha, main);
		const forged = await git(checkout, "diff", "--name-only", main, sha);
		expect(forged, "the forged head reads as no change").toBe("");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
	});

	it("takes origin's main though another ref's name ends in it", async () => {
		const checkout = await harness();
		// ls-remote lists every ref whose name ends in refs/heads/main. This
		// one adds the head's file otherwise, so a gate that took it as main
		// would refuse the head as not merging cleanly.
		await change(checkout, { "lib/tidy.ts": "export const tidy = 2;\n" });
		const tail = "refs/heads/x/refs/heads/main";
		await git(checkout, "push", "-q", "origin", `HEAD:${tail}`);
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
	});

	it("refuses a head the checkout forges and origin doesn't hold", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});
		const main = await git(checkout, "rev-parse", "origin/main");
		await forgeAsMerged(checkout, sha, main);

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the forgery refused").toContain(
			`${sha} couldn't be fetched whole, from this checkout or from origin`,
		);
		expect(answered.said, "judged as no change").not.toContain("host-gate:");
	});

	it.each(["GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES"])(
		"refuses a forged head, though %s names the checkout's objects",
		async (variable) => {
			const checkout = await harness();
			const sha = await change(checkout, {
				"lib/untidy.ts": "export const untidy   =   1\n",
			});
			const main = await git(checkout, "rev-parse", "origin/main");
			await forgeAsMerged(checkout, sha, main);
			const common = await git(
				checkout,
				"rev-parse",
				"--path-format=absolute",
				"--git-common-dir",
			);

			// Were it to reach the store, the store would read the checkout's
			// objects as its own, the forged commit among them.
			const answered = await gate(checkout, sha, {
				[variable]: join(common, "objects"),
			});

			expect(answered.code, answered.said).toBe(1);
			expect(answered.said, "the forgery refused").toContain(
				`${sha} couldn't be fetched whole, from this checkout or from origin`,
			);
			expect(answered.said, "judged as no change").not.toContain("host-gate:");
		},
	);

	it("refuses where the store can't be made, naming the fence", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		// A file where the store's folder goes, which git can't make a
		// repository of, beside a room the copies can still go in.
		const state = stateHome();
		const gateHome = join(state, "pi", "agentic-harness.pi", "merge-gate");
		mkdirSync(gateHome, { recursive: true });
		writeFileSync(join(gateHome, "objects.git"), "");

		const answered = await gate(checkout, sha, { XDG_STATE_HOME: state });

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the store refused").toContain(
			`can't keep the objects it judges in ${gateHome}`,
		);
		expect(answered.said, "the fence named").toContain(
			"outside the agent fence",
		);
	});

	it("refuses where origin names no main", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const empty = join(folder(made, "empty"), "empty.git");
		await git(dirname(empty), "init", "-q", "--bare", empty);
		await git(checkout, "remote", "set-url", "origin", empty);

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the origin refused").toContain(
			`origin (${empty}) didn't name its main`,
		);
	});

	it("refuses where origin's main can't be fetched whole", async () => {
		const checkout = await harness();
		// A blob only main's newest commit holds, lost from origin, which
		// still names that commit as main but can't send it.
		await landed(checkout, {
			"lost.txt": "only main's newest commit holds this\n",
		});
		const origin = await git(checkout, "remote", "get-url", "origin");
		const blob = await git(checkout, "rev-parse", "origin/main:lost.txt");
		const loose = join(origin, "objects", blob.slice(0, 2), blob.slice(2));
		expect(existsSync(loose), "the blob is loose in origin").toBe(true);
		rmSync(loose, { force: true });
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const main = await git(checkout, "rev-parse", "origin/main");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the fetch of main refused").toContain(
			`main's ${main} couldn't be fetched whole from origin`,
		);
	});

	it("judges two changes at once in one new store, each rightly", async () => {
		const checkout = await harness();
		const state = stateHome();
		const tidy = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const untidy = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});

		// Both make the store, and fetch the same main into it, at once.
		const [passed, refused] = await Promise.all([
			gate(checkout, tidy, { XDG_STATE_HOME: state }),
			gate(checkout, untidy, { XDG_STATE_HOME: state }),
		]);

		expect(passed.code, passed.said).toBe(0);
		expect(refused.code, refused.said).toBe(1);
		expect(refused.said).toContain("lib/untidy.ts");
	});

	it("asks origin for no main a first run left whole in the store", async () => {
		const { checkout, state, origin } = await heldOnce();

		const { answered, log } = await gateAgainLogged(checkout, state);

		expect(answered.code, answered.said).toBe(0);
		const { fromOrigin, elsewhere } = fetchesIn(log, origin);
		expect(elsewhere.length, "the head, fetched from the checkout").toBe(1);
		expect(fromOrigin, "fetches asked of origin").toEqual([]);
	});

	it("fetches main again once it has moved, and judges the head against it", async () => {
		const { checkout, state, origin } = await heldOnce();
		await landed(checkout, { "lib/landed.ts": "export const landed = 1;\n" });

		const { answered, log } = await gateAgainLogged(checkout, state);

		expect(answered.code, answered.said).toBe(0);
		const { fromOrigin } = fetchesIn(log, origin);
		expect(fromOrigin.length, "main, asked of origin again").toBe(1);
		// Against the main it was cut from, the head adds only lib/other.ts;
		// against the first run's main, lib/landed.ts would be judged too.
		expect(answered.said, "judged against the main that moved").toContain(
			"Biome passes the 1 file(s)",
		);
	});

	it("fetches a held main again when the store has lost a file under it", async () => {
		const { checkout, state, origin } = await heldOnce();
		await loseMainsConfig(checkout, state);

		const { answered, log } = await gateAgainLogged(checkout, state);

		expect(answered.code, answered.said).toBe(0);
		const { fromOrigin } = fetchesIn(log, origin);
		expect(fromOrigin.length, "main, asked of origin again").toBe(1);
	});

	// A new main is fetched against the commits the store names, so a file
	// the old main lost and the new one shares isn't sent by that fetch.
	it("mends a lost file a main that moved shares with the one held", async () => {
		const { checkout, state, origin } = await heldOnce();
		await loseMainsConfig(checkout, state);
		await landed(checkout, { "lib/landed.ts": "export const landed = 1;\n" });

		const { answered, log } = await gateAgainLogged(checkout, state);

		expect(answered.code, answered.said).toBe(0);
		const { fromOrigin } = fetchesIn(log, origin);
		expect(fromOrigin.length, "the new main, then all of it again").toBe(2);
	});

	it("prints nothing of an init that lost the race, when the store is there after", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha, initLosingTheRace());

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "the losing init's words").not.toContain(
			"could not lock",
		);
	});

	it("judges the commit a branch name names, and hands host-gate that commit", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, "work");

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "host-gate reads the commit judged").toContain(
			`host-gate: ${sha} touches nothing pi hosts run`,
		);
	});

	it("judges a second change in the store a first run left, by refs of its own", async () => {
		const checkout = await harness();
		const state = stateHome();
		const tidy = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const first = await gate(checkout, tidy, { XDG_STATE_HOME: state });
		expect(first.code, first.said).toBe(0);
		const untidy = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});

		const answered = await gate(checkout, untidy, { XDG_STATE_HOME: state });

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("lib/untidy.ts");
		const store = join(state, "pi/agentic-harness.pi/merge-gate/objects.git");
		const refs = await git(store, "for-each-ref", "--format=%(refname)");
		const kept = "the refs that keep what was fetched whole";
		expect(refs.split("\n"), kept).toEqual(
			expect.arrayContaining([
				`refs/gate/commits/${await git(checkout, "rev-parse", "origin/main")}`,
				`refs/gate/commits/${tidy}`,
				`refs/gate/commits/${untidy}`,
			]),
		);
	});

	it("refuses a change Biome's linter faults", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/faulty.ts":
				"export function faulty(a: number): boolean {\n\treturn a == 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/faulty.ts");
	});

	it("judges only what the change touches, not a fault already on main", async () => {
		const checkout = await harness();
		writeFileSync(join(checkout, "old.ts"), "export const old   =   1\n");
		await git(checkout, "add", "old.ts");
		await git(checkout, "commit", "-q", "-m", "old");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		await git(checkout, "fetch", "-q", "origin");
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(0);
	});

	it("judges a change to Biome's own config by the config it makes", async () => {
		const checkout = await harness();
		// The config is the one file the gate checks out whatever changed, so
		// a change to it must still be checked out once, and read as the head has it.
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "space" } }\n`,
			"lib/spaced.ts": "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered, "the head's config judges the head").toMatchObject({
			code: 0,
		});
	});

	it("refuses a file the head's own config faults, though main's would pass it", async () => {
		const checkout = await harness();
		// Main indents with tabs, so only the head's config faults this file.
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "space" } }\n`,
			"lib/tabbed.ts": "export function tabbed(): number {\n\treturn 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("lib/tabbed.ts");
	});

	it("names the files a change to the config lets through that main's would fault", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "space" } }\n`,
			"lib/spaced.ts": "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said).toContain("lib/spaced.ts");
	});

	it("says nothing of loosening when the config changes and the files pass both", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "tab", "lineWidth": 100 } }\n`,
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("loosens a rule");
		expect(answered.said, "a file it judges changed too").not.toContain(
			"no file the gate judges",
		);
	});

	it("lets a change to the config alone through", async () => {
		const checkout = await harness();
		// No other file changes, so the list of others the gate builds is empty.
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "tab", "lineWidth": 100 } }\n`,
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain("Biome passes the 1 file(s)");
		expect(answered.said).not.toContain("main's config");
		expect(answered.said, "the config it changes, named").toMatch(
			/changes Biome's config or plugins, which load, and no file the gate judges.*\n {2}biome\.jsonc\n/,
		);
	});

	it("names a plugin a change edits alone, though no file it judges changes", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		const sha = await change(checkout, {
			[grit]: plugin("confirm", "no confirm"),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "the plugin it changes, named").toMatch(
			/changes Biome's config or plugins, which load, and no file the gate judges.*\n {2}lib\/no-alert\.grit\n/,
		);
	});

	// printf %q escapes control characters but leaves bidi ones in a UTF-8
	// locale, so the names go through shown too. The case runs in one, since
	// in the C locale printf escapes their bytes and the name reads otherwise.
	it("names a plugin a change adds alone with no bidi character its name holds", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/\u202e\u200fnote.grit": plugin("alert", "no alert"),
		});

		const answered = await gate(checkout, sha, { LC_ALL: "C.UTF-8" });

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "the plugin it adds, named").toMatch(
			/changes Biome's config or plugins, which load, and no file the gate judges.*\n {2}lib\/note\.grit\n/,
		);
		for (const character of ["\u202e", "\u200f"]) {
			expect(
				answered.said.includes(character),
				`U+${character.charCodeAt(0).toString(16)} reaches the terminal`,
			).toBe(false);
		}
	});

	// A plugin is no file Biome judges, so a change to one alone ran no
	// Biome at all, and a plugin that won't compile merged, failing every
	// lint on main after it (27 November round, F21).
	it("refuses a plugin a change edits alone that won't compile", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		const sha = await change(checkout, { [grit]: "this is ( not grit\n" });

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "Biome's own words on the plugin").toContain(
			"Failed to compile the Grit plugin",
		);
		expect(answered.said, "the plugin's to fix, not lint:fix's").toContain(
			"couldn't judge",
		);
		expect(answered.said, "lint:fix can't mend a plugin").not.toContain(
			"pnpm lint:fix",
		);
	});

	it("refuses a config a change only misformats, sending it to lint:fix", async () => {
		const checkout = await harness();
		// It loads, and only Biome's formatter faults it, which lint:fix mends.
		const sha = await change(checkout, {
			"biome.jsonc": `{"formatter":{"indentStyle":"tab"}}\n`,
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "a fault lint:fix mends").toContain("pnpm lint:fix");
		expect(answered.said, "the config loads").not.toContain("couldn't judge");
	});

	it("says a head's config that won't load is the config's to fix, not lint:fix's", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "sideways" } }\n`,
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("couldn't judge the 2 file(s)");
		expect(answered.said).not.toContain("pnpm lint:fix");
	});

	it("names what a change lets through by main's root biome.json, as by a biome.jsonc", async () => {
		const checkout = await harness();
		await git(checkout, "mv", "biome.jsonc", "biome.json");
		await git(checkout, "commit", "-q", "-m", "plain json");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"biome.json": `{ "formatter": { "indentStyle": "space" } }\n`,
			"lib/spaced.ts": "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's run never fired").toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said).toContain("lib/spaced.ts");
	});

	it("names what a nested config the head adds lets through, judged by main's alone", async () => {
		const checkout = await harness();
		// The nested config rules lib/ alone, so only it lets these spaces
		// through; main's run must leave it out to fault them.
		const sha = await change(checkout, {
			"lib/biome.jsonc": `{ "root": false, "formatter": { "indentStyle": "space" } }\n`,
			"lib/spaced.ts": "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's run never fired").toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said, "the file it lets through").toContain(
			"lib/spaced.ts",
		);
	});

	it("names what removing a nested config of main's lets through", async () => {
		const checkout = await harness();
		await landed(checkout, {
			"lib/biome.jsonc": `{ "root": false, "formatter": { "indentStyle": "space" } }\n`,
		});
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		await git(checkout, "rm", "-q", "lib/biome.jsonc");
		const tabbed = "export function tabbed(): number {\n\treturn 1;\n}\n";
		// git rm took lib/ with its one file, so it's made again.
		mkdirSync(join(checkout, "lib"), { recursive: true });
		writeFileSync(join(checkout, "lib", "tabbed.ts"), tabbed);
		await git(checkout, "add", "lib/tabbed.ts");
		await git(checkout, "commit", "-q", "-m", "no nested config");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's run never fired").toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said, "the file it lets through").toContain(
			"lib/tabbed.ts",
		);
	});

	it("judges by the head's nested config, though the change leaves it be", async () => {
		const checkout = await harness();
		await landed(checkout, {
			"lib/biome.jsonc": `{ "root": false, "formatter": { "indentStyle": "space" } }\n`,
		});
		// Tabs pass the root's config, so only lib/'s own faults them.
		const sha = await change(checkout, {
			"lib/tabbed.ts": "export function tabbed(): number {\n\treturn 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the file lib/'s config faults").toContain(
			"lib/tabbed.ts",
		);
	});

	it.each([
		["named like an option", "--spaced.ts"],
		["whose name git would quote", "lib/odd é.ts"],
	])("names a file %s on main's run", async (_, name) => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "space" } }\n`,
			[name]: "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's run judged the file").toContain(
			"main's config faults what it lets through",
		);
		expect(
			answered.said,
			"Biome couldn't judge by main's config",
		).not.toContain("couldn't judge");
	});

	it("judges main's run by main's plugin, not the head's edit of it", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		// The head's plugin, at the same path, faults another call, so only
		// main's faults alert; the config changes beside it, as an edit
		// to both would.
		const sha = await change(checkout, {
			[grit]: plugin("confirm", "no confirm"),
			"biome.jsonc": `{ "plugins": ["./${grit}"], "files": { "maxSize": 2097152 } }\n`,
			"lib/loud.ts": 'alert("hi");\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's plugin faulted nothing").toContain(
			"lib/loud.ts:1:1",
		);
		expect(answered.said, "main's plugin's words").toContain("no alert");
	});

	it("loads the plugins the head's config names, though the change leaves them be", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		const sha = await change(checkout, {
			"biome.jsonc": `{ "plugins": ["./${grit}"], "files": { "maxSize": 2097152 } }\n`,
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("Cannot read file");
		expect(answered.said).not.toContain("main's config");
	});

	it("faults the head's files by the head's own plugin, though the change leaves it be", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		const sha = await change(checkout, {
			"lib/loud.ts": 'alert("hi");\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("no alert");
	});

	it("names a file main's own plugin faults, once the head's config stops loading it", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		// Main's plugin faults the file on a path:line:col line, so it counts
		// only if main's plugin went out beside main's config.
		const sha = await change(checkout, {
			"biome.jsonc": "{}\n",
			"lib/loud.ts": 'alert("hi");\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said).toContain("lib/loud.ts:1:1");
	});

	it("names what an edit to a plugin alone lets through, by main's plugin", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		// No config changes, so only the plugin's edit can fire main's run.
		const sha = await change(checkout, {
			[grit]: plugin("confirm", "no confirm"),
			"lib/loud.ts": 'alert("hi");\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "main's run never fired").toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said, "main's plugin's words").toContain("no alert");
	});

	it("loads plugins a root .biome.jsonc names, as Biome reads one", async () => {
		const checkout = await harness();
		const grit = "lib/no-alert.grit";
		const files = {
			[grit]: plugin("alert", "no alert"),
			".biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
			"lib/loud.ts": 'alert("hi");\n',
		};
		// Biome reads the dotted name only where no plain one is.
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		await git(checkout, "rm", "-q", "biome.jsonc");
		for (const [file, text] of Object.entries(files)) {
			mkdirSync(dirname(join(checkout, file)), { recursive: true });
			writeFileSync(join(checkout, file), text);
			await git(checkout, "add", "--", file);
		}
		await git(checkout, "commit", "-q", "-m", "dotted config");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the head's dotted config went unread").toContain(
			"no alert",
		);
	});

	it("refuses where pi's state folder is under a .cache folder, naming XDG_STATE_HOME", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		// The real Biome reads no nested config in a copy under a .cache
		// folder, where the gate makes its copies when pi's state folder is
		// there.
		const cached = join(folder(made, "home"), ".cache", "state");
		mkdirSync(cached, { recursive: true });

		const answered = await gate(checkout, sha, { XDG_STATE_HOME: cached });

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the probe's refusal").toContain(
			"judges no file by its nested config",
		);
		expect(answered.said, "what clears it").toContain("Set XDG_STATE_HOME");
	});

	it("refuses where no copy reads a nested config, naming XDG_STATE_HOME", async () => {
		const checkout = await harness();
		// A Biome that reads only the root's config in the probe's copy, as
		// one under a .cache folder does, wherever the copy is made.
		const stand = join(checkout, "node_modules", ".bin", "biome");
		rmSync(stand);
		writeFileSync(
			stand,
			`#!/bin/sh\ncase $PWD in */probe) rm -f lib/biome.jsonc;; esac\nexec "${BIOME}" "$@"\n`,
			{ mode: 0o755 },
		);
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("judges no file by its nested config");
		expect(answered.said).toContain("Set XDG_STATE_HOME");
	});

	it("refuses where Biome fails in the probe without faulting its files", async () => {
		const checkout = await harness();
		// A Biome that processes nothing in the probe's copy, as one ignoring
		// every file there would, and judges the real copy as it should.
		const stand = join(checkout, "node_modules", ".bin", "biome");
		rmSync(stand);
		writeFileSync(
			stand,
			`#!/bin/sh\ncase $PWD in */probe) echo "No files were processed."; exit 1;; esac\nexec "${BIOME}" "$@"\n`,
			{ mode: 0o755 },
		);
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the probe took a failing run for a fault").toContain(
			"faulted not even a file it should",
		);
		expect(answered.said, "blamed on the folder").not.toContain(
			"Set XDG_STATE_HOME",
		);
	});

	it("makes its copies in pi's state folder, never under TMPDIR", async () => {
		const checkout = await harness();
		// A Biome that says where each check runs, as the copies it judges
		// are, which a fenced session on the quest could write under TMPDIR.
		// Asking its version judges nothing, so it runs in the checkout.
		const ran = join(folder(made, "ran"), "ran");
		const stand = join(checkout, "node_modules", ".bin", "biome");
		rmSync(stand);
		writeFileSync(
			stand,
			`#!/bin/sh\n[ "$1" = check ] && echo "$PWD" >> "${ran}"\nexec "${BIOME}" "$@"\n`,
			{ mode: 0o755 },
		);
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const temp = folder(made, "tmp");
		const state = stateHome();

		const answered = await gate(checkout, sha, {
			TMPDIR: temp,
			XDG_STATE_HOME: state,
		});

		expect(answered.code, answered.said).toBe(0);
		const places = readFileSync(ran, "utf8").trim().split("\n");
		expect(places.length, "the probe's runs and the change's").toBeGreaterThan(
			1,
		);
		for (const place of places) {
			expect(place, "a copy beside the gate's store").toContain(roomOf(state));
		}
	});

	it("leaves no copy in its room after a run, passed or refused", async () => {
		const checkout = await harness();
		const state = stateHome();
		const tidy = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const passed = await gate(checkout, tidy, { XDG_STATE_HOME: state });

		expect(passed.code, passed.said).toBe(0);
		expect(copiesIn(roomOf(state)), "the copies of a run that passed").toEqual(
			[],
		);
		const untidy = await change(checkout, {
			"lib/untidy.ts": "export const untidy   =   1\n",
		});

		const refused = await gate(checkout, untidy, { XDG_STATE_HOME: state });

		expect(refused.code, refused.said).toBe(1);
		expect(copiesIn(roomOf(state)), "the copies of a run refused").toEqual([]);
	});

	it("refuses where pi's state folder can't be written, naming the fence", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		// As inside the agent fence, which keeps pi's state folder read-only.
		const state = stateHome();
		chmodSync(state, 0o555);

		const answered = await gate(checkout, sha, { XDG_STATE_HOME: state });
		chmodSync(state, 0o755);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the room refused").toContain(
			`no folder could be made under ${roomOf(state)}`,
		);
		expect(answered.said, "the fence named").toContain(
			"outside the agent fence",
		);
	});

	it("refuses where its room is there but takes no folder, naming the room", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		const state = stateHome();
		const room = unwritableRoom(state);

		const answered = await gate(checkout, sha, { XDG_STATE_HOME: state });
		chmodSync(room, 0o755);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the room mktemp failed in").toContain(
			`no folder could be made under ${room}`,
		);
	});

	it("says what mktemp said with the refusal, off the terminal's controls", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		// A state folder whose name retitles the window, which the refusal
		// names twice: in mktemp's words, and in its own.
		const state = join(stateHome(), "\u001b]0;owned\u0007");
		const room = unwritableRoom(state);

		const answered = await gate(checkout, sha, { XDG_STATE_HOME: state });
		chmodSync(room, 0o755);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "mktemp's own words, as a full disk's").toContain(
			"mktemp:",
		);
		expect(controlsIn(answered.said), "no escape reaches the terminal").toEqual(
			[],
		);
	});

	it("loads a plugin whose name git would quote", async () => {
		const checkout = await harness();
		const grit = "lib/no alert é.grit";
		await landed(checkout, {
			[grit]: plugin("alert", "no alert"),
			"biome.jsonc": `{ "plugins": ["./${grit}"] }\n`,
		});
		const sha = await change(checkout, {
			"biome.jsonc": "{}\n",
			"lib/loud.ts": 'alert("hi");\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("Cannot read file");
		expect(answered.said).toContain("lib/loud.ts:1:1");
	});

	it("judges a changed file whose name git would quote", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/odd é.ts": "export const odd = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said, "the file wasn't judged").toContain(
			"Biome passes the 1 file(s)",
		);
	});

	it("keeps control characters a head's file name holds off the terminal", async () => {
		const checkout = await harness();
		// An escape that retitles the window, in a script's name the count then
		// prints as the head lists it. Biome escapes what it prints itself.
		const owned = "scripts/\u001b]0;owned\u0007.sh";
		const sha = await change(checkout, {
			[owned]: LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, `${owned} 1`),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the count named it").toContain("]0;owned");
		expect(controlsIn(answered.said), "no escape reaches the terminal").toEqual(
			[],
		);
	});

	it("keeps bidi and C1 characters a head's file name holds off the terminal", async () => {
		const checkout = await harness();
		// A right-to-left override, which shows the rest of the name reversed,
		// a C1 escape and a bidi isolate, in a script's name the count then
		// prints as the head lists it.
		const owned = "scripts/\u202e\u009b\u2066hs.sh";
		const sha = await change(checkout, {
			[owned]: LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, `${owned} 1`),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the count named it, past what went").toContain(
			"scripts/hs.sh 1",
		);
		for (const character of ["\u202e", "\u009b", "\u2066"]) {
			expect(
				answered.said.includes(character),
				`U+${character.charCodeAt(0).toString(16)} reaches the terminal`,
			).toBe(false);
		}
	});

	it("refuses a changed file whose name holds a newline, quoting it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/two\nlines.ts": "export const two = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the refusal").toContain(
			"whose name holds a newline",
		);
		expect(answered.said, "the name as printf quotes it").toContain(
			"$'lib/two\\nlines.ts'",
		);
	});

	it("runs none of the checkout's hooks", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		// Each hook a fetch, a ref's move or an index could run, which a strict
		// session could write to move a ref the gate then reads.
		const ran = join(folder(made, "hooks"), "ran");
		const hooks = join(checkout, ".git", "hooks");
		mkdirSync(hooks, { recursive: true });
		for (const hook of [
			"reference-transaction",
			"post-index-change",
			"post-checkout",
			"post-merge",
		]) {
			writeFileSync(
				join(hooks, hook),
				`#!/bin/sh\necho ${hook} >> "${ran}"\n`,
				{
					mode: 0o755,
				},
			);
		}

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(existsSync(ran), "a hook of the checkout's ran").toBe(false);
	});

	it("reads a changed file named like an option as a file", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"--write.ts": "export const written=2\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "Biome didn't fault the file").toContain(
			"Formatter would have printed the following content",
		);
	});

	it("names a file by main's config as it is now, not as it was at the cut", async () => {
		const checkout = await harness();
		// A config of several lines, so main's edit at the top and the head's
		// at the bottom merge cleanly, as edits to a real config do.
		const config = (indent: string, size: number) =>
			`{\n\t"formatter": {\n\t\t"indentStyle": "${indent}"\n\t},\n\t"linter": {\n\t\t"enabled": true\n\t},\n\t"files": {\n\t\t"maxSize": ${size}\n\t}\n}\n`;
		writeFileSync(join(checkout, "biome.jsonc"), config("tab", 1048576));
		await git(checkout, "commit", "-q", "-a", "-m", "long config");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"biome.jsonc": config("tab", 2097152),
			"lib/tabbed.ts": "export function tabbed(): number {\n\treturn 1;\n}\n",
		});
		// Main moves to spaces after the cut, so only its config as it is now
		// faults the head's tabs; the merge-base's still indents with tabs.
		await git(checkout, "checkout", "-q", "-B", "spaced", "origin/main");
		writeFileSync(join(checkout, "biome.jsonc"), config("space", 1048576));
		await git(checkout, "commit", "-q", "-a", "-m", "spaces");
		await git(checkout, "push", "-q", "origin", "HEAD:main");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			"main's config faults what it lets through",
		);
		expect(answered.said).toContain("main tightened one since the cut");
		expect(answered.said).toContain("lib/tabbed.ts");
	});

	it("says nothing of loosening when main has no config to compare", async () => {
		const checkout = await harness();
		await git(checkout, "rm", "-q", "biome.jsonc");
		await git(checkout, "commit", "-q", "-m", "no config");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"biome.jsonc": `{ "formatter": { "indentStyle": "space" } }\n`,
			"lib/spaced.ts": "export function spaced(): number {\n  return 1;\n}\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).not.toContain("main's config");
	});

	it("says it couldn't judge, not that a rule loosened, when main's config won't load", async () => {
		const checkout = await harness();
		writeFileSync(
			join(checkout, "biome.jsonc"),
			`{ "formatter": { "indentStyle": "sideways" } }\n`,
		);
		await git(checkout, "commit", "-q", "-a", "-m", "broken config");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"biome.jsonc": CONFIG,
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain(
			"couldn't judge its files by main's config",
		);
		expect(answered.said).not.toContain("loosens a rule");
	});

	it("doesn't take a changed path quoted in main's config error for a fault", async () => {
		const checkout = await harness();
		// The bad value sits on the line that names the file, so Biome's frame
		// around the config error quotes the path, indented, as text.
		await landed(checkout, {
			"biome.jsonc": `{ "files": { "includes": ["lib/tidy.ts"], "maxSize": "big" } }\n`,
		});
		const sha = await change(checkout, {
			"biome.jsonc": CONFIG,
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(0);
		expect(answered.said).toContain("lib/tidy.ts");
		expect(answered.said).toContain(
			"couldn't judge its files by main's config",
		);
		expect(answered.said).not.toContain("loosens a rule");
	});

	it("lets a change that only deletes a file through", async () => {
		const checkout = await harness();
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		await git(checkout, "rm", "-q", ".gitignore");
		await git(checkout, "commit", "-q", "-m", "drop");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(0);
	});

	it("refuses when the checkout has no Biome installed, naming the install", async () => {
		const checkout = await harness();
		rmSync(join(checkout, "node_modules"), { recursive: true });
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("pnpm install --frozen-lockfile");
	});

	it("refuses when the installed Biome isn't the one the head pins", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"package.json": packageJson("0.0.1"),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("0.0.1");
		expect(answered.said).toContain(PINNED);
	});

	// A pin is compared as the head wrote it, and shown only when printed,
	// so one differing only by a character shown takes out is another pin.
	it("refuses a pin that differs from the installed Biome only by a bidi character", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"package.json": packageJson(`${PINNED}\u202e`),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the pin, past what went").toContain(
			`pins ${PINNED}.`,
		);
		expect(
			answered.said.includes("\u202e"),
			"U+202e reaches the terminal",
		).toBe(false);
	});

	it("refuses a change that turns a linter off, naming the file", async () => {
		const checkout = await harness();
		const sha = await change(checkout, { "scripts/loose.sh": LOOSE });

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
		expect(answered.said).toContain("main's count rules refuse");
		expect(answered.said).not.toContain("host-gate:");
	});

	it("refuses a change that lists its own new suppression", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh 1, main has 0");
		expect(answered.said).toContain("raises a list that only shrinks");
	});

	it("judges by main's own list, whatever the checkout replaces it with", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});
		const mains = await git(
			checkout,
			"rev-parse",
			`origin/main:${SUPPRESSION_LIST}`,
		);
		const heads = await git(
			checkout,
			"rev-parse",
			`${sha}:${SUPPRESSION_LIST}`,
		);
		await git(checkout, "replace", mains, heads);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("raises a list that only shrinks");
	});

	// A tag or a local branch outranks a remote's branch of the same short
	// name, so main would be the head itself, and its list the head's.
	it.each([
		["tag", "refs/tags/origin/main"],
		["local branch", "refs/heads/origin/main"],
	])(
		"judges against origin's main, whatever %s the checkout names origin/main",
		async (_, ref) => {
			const checkout = await harness();
			const sha = await change(checkout, {
				"scripts/loose.sh": LOOSE,
				[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
			});
			await git(checkout, "update-ref", ref, sha);

			const answered = await gate(checkout, sha);

			expect(answered.code).toBe(1);
			expect(answered.said).toContain("scripts/loose.sh 1, main has 0");
		},
	);

	it("judges against main as origin has it, whatever the checkout's refspec fetches", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});
		// Fetching main by the checkout's refspec then leaves its origin/main
		// where it was, here the head itself, whose list would judge its own.
		await git(
			checkout,
			"config",
			"remote.origin.fetch",
			"+refs/heads/none:refs/remotes/origin/none",
		);
		await git(checkout, "update-ref", "refs/remotes/origin/main", sha);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh 1, main has 0");
	});

	it("judges against origin's main, though the checkout's origin/main moves after each fetch", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});
		// A git that, as a session racing the gate could, sets the checkout's
		// origin/main at the head once any fetch lands, so main read back
		// from it would be the head, whose list would judge its own.
		const standIn = folder(made, "git");
		writeFileSync(
			join(standIn, "git"),
			`#!/bin/sh\nreal="\${PATH#*:}"\nPATH="$real" git "$@"\nsaid=$?\nfor word in "$@"; do\n  if [ "$word" = fetch ]; then PATH="$real" git -C "${checkout}" update-ref refs/remotes/origin/main ${sha}; fi\ndone\nexit $said\n`,
			{ mode: 0o755 },
		);

		const answered = await gate(checkout, sha, {
			PATH: `${standIn}:${process.env.PATH ?? ""}`,
		});

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh 1, main has 0");
	});

	it("refuses a list whose count won't read as a number", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			[SUPPRESSION_LIST]: suppressionList(`${OLD} many`),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(
			`"${OLD} many" is not a path and a count above 0`,
		);
	});

	it("refuses a change that lists its own new long file", async () => {
		const checkout = await harness();
		const lines = Array.from(
			{ length: LONG_FILE_LINES + 1 },
			(_, n) => `export const line${n} = ${n};\n`,
		);
		const sha = await change(checkout, {
			"lib/long.ts": lines.join(""),
			[LONG_LIST]: "# Waiting.\nlib/long.ts\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/long.ts 1, main has 0");
	});

	it("reads a long-files line whole, as its rule reads it", async () => {
		// Split on spaces, "lib/my long.ts" would be a path and a count of
		// "long.ts", read as 0, and a new long file would slip through.
		const checkout = await harness();
		const lines = Array.from(
			{ length: LONG_FILE_LINES + 1 },
			(_, n) => `export const line${n} = ${n};\n`,
		);
		const sha = await change(checkout, {
			"lib/my long.ts": lines.join(""),
			[LONG_LIST]: "# Waiting.\nlib/my long.ts\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/my long.ts 1, main has 0");
	});

	it("skips an indented comment in a list, as its rule skips it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			[SUPPRESSION_LIST]: suppressionList(
				"  # Old waits on its owner.",
				`${OLD} 1`,
			),
		});

		const answered = await gate(checkout, sha);

		expect(answered).toMatchObject({
			code: 0,
			said: expect.stringContaining("touches nothing pi hosts run"),
		});
	});

	it("refuses a suppression line with no count, as its rule refuses it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			[SUPPRESSION_LIST]: suppressionList(OLD),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(
			`"${OLD}" is not a path and a count above 0`,
		);
	});

	it("lets a head through whose base listed a line main has since taken off", async () => {
		// On 24 November #2114 took a line off a list that only shrinks, and
		// the gate refused four heads cut before it that still carried the
		// line. Here main takes OLD's line off the suppression list.
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});
		await git(checkout, "checkout", "-q", "-B", "fixed", "origin/main");
		await git(checkout, "rm", "-q", OLD);
		writeFileSync(join(checkout, SUPPRESSION_LIST), suppressionList());
		await git(checkout, "commit", "-q", "-a", "-m", "old goes");
		await git(checkout, "push", "-q", "origin", "HEAD:main");

		const answered = await gate(checkout, sha);

		expect(answered).toMatchObject({
			code: 0,
			said: expect.stringContaining("touches nothing pi hosts run"),
		});
	});

	it("refuses a head that doesn't merge cleanly with main, naming the rebase", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			[OLD]: `${LOOSE}echo again\n`,
		});
		await git(checkout, "checkout", "-q", "-B", "fixed", "origin/main");
		await git(checkout, "rm", "-q", OLD);
		writeFileSync(join(checkout, SUPPRESSION_LIST), suppressionList());
		await git(checkout, "commit", "-q", "-a", "-m", "old goes");
		await git(checkout, "push", "-q", "origin", "HEAD:main");

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
		expect(answered.said).toContain("Rebase the branch on origin/main");
		expect(answered.said.split("\n")).toContain(OLD);
	});

	it("merges a list as git does by default, whatever the checkout's attributes say", async () => {
		const checkout = await harness();
		const sha = await listedBesideOneMainTookOff(checkout);
		writeFileSync(join(checkout, ".gitattributes"), UNION);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
		expect(answered.said).toContain(SUPPRESSION_LIST);
	});

	it("merges a list as git does by default, whatever the person's attributes file says", async () => {
		const checkout = await harness();
		const sha = await listedBesideOneMainTookOff(checkout);
		// Where git reads a person's attributes when no config names a file.
		const home = folder(made, "config");
		mkdirSync(join(home, "git"));
		writeFileSync(join(home, "git", "attributes"), UNION);

		const answered = await gate(checkout, sha, { XDG_CONFIG_HOME: home });

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
	});

	it("merges a list as git does by default, whatever the checkout's merge.default says", async () => {
		const checkout = await harness();
		const sha = await listedBesideOneMainTookOff(checkout);
		await git(checkout, "config", "merge.default", "union");

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
	});

	it("merges a list as git does by default, whatever driver the checkout's config sets", async () => {
		const checkout = await harness();
		const sha = await listedBesideOneMainTookOff(checkout);
		await git(checkout, "config", "merge.both.driver", CONCATENATE);
		await git(checkout, "config", "merge.default", "both");

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
	});

	it.each<
		[string, (checkout: string, sha: string) => Promise<Record<string, string>>]
	>([
		[
			"named global config file",
			async () => ({ GIT_CONFIG_GLOBAL: unionConfig() }),
		],
		[
			// Where git reads a person's config when nothing names a file.
			"global config file",
			async () => {
				const home = folder(made, "home");
				writeFileSync(join(home, ".gitconfig"), "[merge]\n\tdefault = union\n");
				return { HOME: home };
			},
		],
		[
			"config in the environment",
			async () => ({
				GIT_CONFIG_COUNT: "1",
				GIT_CONFIG_KEY_0: "merge.default",
				GIT_CONFIG_VALUE_0: "union",
			}),
		],
		[
			// A graft making main the head's parent would leave nothing to
			// merge, so the head's list would land whole.
			"graft file",
			async (checkout, sha) => {
				const main = await git(checkout, "rev-parse", "origin/main");
				const grafts = join(folder(made, "grafts"), "grafts");
				writeFileSync(grafts, `${sha} ${main}\n`);
				return { GIT_GRAFT_FILE: grafts };
			},
		],
	])(
		"merges a list as git does by default, whatever the person's %s says",
		async (_, given) => {
			const checkout = await harness();
			const sha = await listedBesideOneMainTookOff(checkout);

			const answered = await gate(checkout, sha, await given(checkout, sha));

			expect(answered.code).toBe(1);
			expect(answered.said).toContain("doesn't merge cleanly with main");
		},
	);

	it("merges a list as git does by default, whatever the checkout's own attributes file says", async () => {
		const checkout = await harness();
		const sha = await listedBesideOneMainTookOff(checkout);
		const info = join(checkout, ".git", "info", "attributes");
		mkdirSync(dirname(info), { recursive: true });
		writeFileSync(info, UNION);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("doesn't merge cleanly with main");
	});

	it.each([
		["git version 2.41.0", "which needs git 2.42"],
		["git version 1.99.0", "which needs git 2.42"],
		["git version 2.4a.1", "which needs git 2.42"],
		["git version foo.bar", "can't read which git this is"],
	])("refuses to judge with a git that says %s", async (version, why) => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha, gitSaying(version));

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(why);
		expect(answered.said).toContain(version);
	});

	it.each(["git version 2.42.0", "git version 3.0.0"])(
		"judges with a git that says %s",
		async (version) => {
			const checkout = await harness();
			const sha = await change(checkout, {
				"lib/tidy.ts": "export const tidy = 1;\n",
			});

			const answered = await gate(checkout, sha, gitSaying(version));

			expect(answered.said).toContain("touches nothing pi hosts run");
			expect(answered.code).toBe(0);
		},
	);

	it("takes a list main lacks as an empty one, once main has its rule", async () => {
		const checkout = await harness();
		await git(checkout, "rm", "-q", SUPPRESSION_LIST);
		await git(checkout, "commit", "-q", "-m", "no list");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh 1, main has 0");
	});

	it("takes the head's rule and list where main has neither yet", async () => {
		const checkout = await harness();
		const rule = `${CODE_RULES}/linters-stay-on.test.ts`;
		await git(checkout, "rm", "-q", rule, SUPPRESSION_LIST);
		await git(checkout, "commit", "-q", "-m", "no rule");
		await git(checkout, "push", "-q", "origin", "HEAD:main");
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[rule]: readFileSync(join(ROOT, rule), "utf8"),
			[SUPPRESSION_LIST]: suppressionList(`${OLD} 1`, "scripts/loose.sh 1"),
		});

		const answered = await gate(checkout, sha);

		expect(answered).toMatchObject({
			code: 0,
			said: expect.stringContaining("no count that only falls has risen"),
		});
	});

	it("judges by main's file lister, not one the head emptied", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[`${CODE_RULES}/package-files.ts`]: [
				"/** Nothing, so nothing is counted. */",
				"export function packageFiles(): string[] {",
				"\treturn [];",
				"}",
				"",
				"/** Nothing is code. */",
				"export function isCode(): boolean {",
				"\treturn false;",
				"}",
				"",
				"/** No extension. */",
				"export function extensionOf(): string {",
				'\treturn "";',
				"}",
				"",
			].join("\n"),
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("counts a suppression under a dot folder, as code-health does", async () => {
		const checkout = await harness();
		const sha = await change(checkout, { ".tools/loose.sh": LOOSE });

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(".tools/loose.sh: 1, listed 0");
	});

	it("reads a file as its blob, whatever encoding the head's attributes ask", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			".gitattributes": "*.sh working-tree-encoding=UTF-16LE\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("writes main's rules inside its copy, not where a head's link points", async () => {
		// A link at a rule's own path is refused by Biome first, as the file
		// holding its target that the gate writes for it; one at the rules'
		// folder reaches the step that writes main's rules in.
		const checkout = await harness();
		const outside = folder(made, "outside");
		const rule = join(outside, "linters-stay-on.test.ts");
		writeFileSync(rule, "outside\n");
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		await git(checkout, "rm", "-q", "-r", CODE_RULES);
		mkdirSync(dirname(join(checkout, CODE_RULES)), { recursive: true });
		symlinkSync(outside, join(checkout, CODE_RULES));
		await git(checkout, "add", CODE_RULES);
		await git(checkout, "commit", "-q", "-m", "link");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(readFileSync(rule, "utf8")).toBe("outside\n");
		expect(answered.code).toBe(1);
		// Main's rules ran in the copy, and refuse a tree with no lists.
		expect(answered.said).toContain("main's count rules refuse");
		expect(answered.said).not.toContain("host-gate:");
	});

	it("refuses a head that tracks packages of its own, in any case", async () => {
		// A Mac's disk takes Node_Modules for node_modules.
		const checkout = await harness();
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		const own = join(checkout, "tests", "Node_Modules", "vitest", "index.js");
		mkdirSync(dirname(own), { recursive: true });
		writeFileSync(own, "export const it = () => {};\n");
		await git(checkout, "add", "-f", own);
		await git(checkout, "commit", "-q", "-m", "own");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("tracks files under a node_modules folder");
	});

	it("refuses packages of its own at the root, whose name git would quote", async () => {
		const checkout = await harness();
		await git(checkout, "checkout", "-q", "-B", "work", "origin/main");
		// Not a file Biome reads, so only the sweep can see it.
		const own = join(checkout, "node_modules", "é", "README.md");
		mkdirSync(dirname(own), { recursive: true });
		writeFileSync(own, "# Mine\n");
		await git(checkout, "add", "-f", own);
		await git(checkout, "commit", "-q", "-m", "own");
		const sha = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, sha);

		expect(answered.code, answered.said).toBe(1);
		expect(answered.said, "the packages weren't seen").toContain(
			"tracks files under a node_modules folder",
		);
	});

	it("judges by main's rule, not one the head loosened", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[`${CODE_RULES}/linters-stay-on.test.ts`]:
				'import { it } from "vitest";\n\nit("passes", () => {});\n',
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("counts every file the head holds, whatever git folder the gate is given", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			".gitignore": "node_modules/\nscripts/loose.sh\n",
		});
		// The checkout's index is main's, so only the head's .gitignore would
		// speak for its new file, were the rules' git given this folder.
		await git(checkout, "checkout", "-q", "--detach", "origin/main");

		const answered = await gate(checkout, sha, {
			GIT_DIR: join(checkout, ".git"),
		});

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh");
	});

	it("judges by main's rule, whatever the checkout replaces it with", async () => {
		const checkout = await harness();
		const rule = `${CODE_RULES}/linters-stay-on.test.ts`;
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			[rule]: 'import { it } from "vitest";\n\nit("passes", () => {});\n',
		});
		const mains = await git(checkout, "rev-parse", `origin/main:${rule}`);
		const heads = await git(checkout, "rev-parse", `${sha}:${rule}`);
		await git(checkout, "replace", mains, heads);

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("sees a file the head's export-ignore would hide", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			"scripts/loose.sh": LOOSE,
			".gitattributes": "scripts/loose.sh export-ignore\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("refuses a suppression fixed away while its list still waits on it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, { [OLD]: "echo fixed\n" });

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain(`${OLD} 0 (listed 1)`);
	});

	it("lets a suppression fixed away through once its line is off the list", async () => {
		const checkout = await harness();
		const sha = await change(checkout, {
			[OLD]: "echo fixed\n",
			[SUPPRESSION_LIST]: suppressionList(),
		});

		const answered = await gate(checkout, sha);

		expect(answered).toMatchObject({
			code: 0,
			said: expect.stringContaining("no count that only falls has risen"),
		});
	});

	it("refuses a long file that doesn't say why", async () => {
		const checkout = await harness();
		const lines = Array.from(
			{ length: LONG_FILE_LINES + 1 },
			(_, n) => `export const line${n} = ${n};\n`,
		);
		const sha = await change(checkout, { "lib/long.ts": lines.join("") });

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("lib/long.ts");
		expect(answered.said).toContain("main's count rules refuse");
	});

	it("judges by main's rule a head that dropped it", async () => {
		const checkout = await harness();
		const sha = await change(checkout, { "scripts/loose.sh": LOOSE });
		await git(checkout, "rm", "-q", `${CODE_RULES}/linters-stay-on.test.ts`);
		await git(checkout, "commit", "-q", "-m", "drop");
		const dropped = await git(checkout, "rev-parse", "HEAD");

		const answered = await gate(checkout, dropped);

		expect(sha).not.toBe(dropped);
		expect(answered.code).toBe(1);
		expect(answered.said).toContain("scripts/loose.sh: 1, listed 0");
	});

	it("refuses when the checkout has no vitest installed, naming the install", async () => {
		const checkout = await harness();
		rmSync(join(checkout, "node_modules", ".bin", "vitest"));
		const sha = await change(checkout, {
			"lib/tidy.ts": "export const tidy = 1;\n",
		});

		const answered = await gate(checkout, sha);

		expect(answered.code).toBe(1);
		expect(answered.said).toContain("no vitest installed");
		expect(answered.said).toContain("pnpm install --frozen-lockfile");
	});

	// A rule the gate's list leaves out runs only under a whole pnpm test,
	// as the first two did until 23 November.
	it("names each count rule this fixture holds in its own list", () => {
		const script = readFileSync(join(ROOT, "scripts/merge-gate.sh"), "utf8");
		for (const rule of COUNT_RULES.filter((file) =>
			file.endsWith(".test.ts"),
		)) {
			expect(script, `the gate's rules should name ${rule}`).toContain(
				`"$code/${rule} `,
			);
		}
	});

	// A test's own limit wins over the config's, so a rule setting a shorter
	// one than the gate's fails the gate on a loaded machine, whatever the
	// gate allows.
	it("gives each count rule no shorter a limit than the gate's own", () => {
		const script = readFileSync(join(ROOT, "scripts/merge-gate.sh"), "utf8");
		const gates = Number(/testTimeout: (\d+)/.exec(script)?.[1]);
		expect(gates, "the gate should set a test limit").toBeGreaterThan(0);
		for (const rule of COUNT_RULES.filter((file) =>
			file.endsWith(".test.ts"),
		)) {
			const text = readFileSync(join(ROOT, CODE_RULES, rule), "utf8");
			const own = /timeout: ([\d_]+)/.exec(text)?.[1]?.replaceAll("_", "");
			expect(
				Number(own),
				`${rule}'s own limit should be at least the gate's ${gates} ms`,
			).toBeGreaterThanOrEqual(gates);
		}
	});
});

describe("how the gates make their store", () => {
	// made_by_another as gate-objects.sh defines it, on `store`, answering
	// what it returned and how long it took.
	const waited = async (
		store: string,
		making: string,
	): Promise<{ made: boolean; ms: number }> => {
		const started = Date.now();
		const { stdout } = await run("bash", [
			"-c",
			'source "$1"; gate_store=$2; eval "$3"; made_by_another && echo made || echo not; wait',
			"waited",
			OBJECTS,
			store,
			making,
		]);
		return { made: stdout.trim() === "made", ms: Date.now() - started };
	};

	it("waits for a store another gate's init has begun making", async () => {
		const store = join(folder(made, "home"), "objects.git");
		// The folder is there, as another init makes it first, and the
		// repository follows half a second later.
		const making = `mkdir "$gate_store"; { sleep 0.5; git init -q --bare "$gate_store"; } &`;

		const answered = await waited(store, making);

		expect(answered.made, "the store, made by the other init").toBe(true);
	});

	it("refuses at once where no init made the store's folder", async () => {
		const store = join(folder(made, "home"), "objects.git");

		const answered = await waited(store, ":");

		expect(answered.made, "a store nothing makes").toBe(false);
		expect(answered.ms, "milliseconds before refusing").toBeLessThan(1000);
	});
});

describe("what the gates print of a head's text", () => {
	// Bytes a file name can hold but a JavaScript string can't write, so
	// shown is run on them as merge-gate.sh sources it.
	const shown = async (bytes: string): Promise<Buffer> => {
		const { stdout } = await run(
			"bash",
			["-c", 'source "$1"; printf "$2" | shown', "shown", OBJECTS, bytes],
			{ encoding: "buffer" },
		);
		return stdout;
	};

	it("takes out the implicit bidi marks, U+200E, U+200F and U+061C", async () => {
		const said = await shown("a\\342\\200\\216b\\342\\200\\217c\\330\\234d\\n");

		expect([...said], "only the letters and the newline are left").toEqual([
			...Buffer.from("abcd\n"),
		]);
	});

	it("withholds a line nesting more than eight passes take out, quickly", async () => {
		// Each U+0080 taken out joins the \302 before it to the next \200, so
		// a line of these nests as deep as it's long. It's written by bash,
		// since an argument this long is past what one may be.
		const nesting =
			'source "$1"; { for ((i = 0; i < 20000; i++)); do printf "\\302"; done; ' +
			'for ((i = 0; i < 20000; i++)); do printf "\\200\\233"; done; ' +
			'printf "\\nnext\\n"; } | shown';
		const started = Date.now();

		const { stdout: said } = await run(
			"bash",
			["-c", nesting, "nested", OBJECTS],
			{
				encoding: "buffer",
			},
		);

		expect(Date.now() - started, "milliseconds to show it").toBeLessThan(3000);
		expect(said.toString("utf8"), "the line withheld, the next shown").toBe(
			"(a line nesting control or bidi characters too deep to show)\nnext\n",
		);
	});

	it("leaves no C1 or bidi character that taking another out rejoins", async () => {
		// \302 then U+0080 then \233: taking U+0080 out leaves \302\233, U+009B.
		// \342 then U+202E then \200\256: taking U+202E out leaves U+202E.
		const said = await shown(
			"\\302\\302\\200\\233x\\342\\342\\200\\256\\200\\256y\\n",
		);

		expect([...said], "only the letters and the newline are left").toEqual([
			...Buffer.from("xy\n"),
		]);
	});
});
