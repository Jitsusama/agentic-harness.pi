/**
 * What merge-gate.sh judges a change against, as its tests land it on a
 * main: a Biome config, the package.json pinning Biome, and the
 * package's count rules with one script waiting on its suppression, so
 * only a change's own files are judged; this checkout's Biome and
 * vitest, linked where the gate looks for a package's installed tools;
 * and a state folder the gate's Biome reads nested configs under.
 */

import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	symlinkSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { isRecord } from "../../../lib/internal/record.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..");
/** Biome's own launcher, as this checkout installed it. */
export const BIOME = realpathSync(
	join(ROOT, "node_modules", "@biomejs", "biome", "bin", "biome"),
);
/** vitest's own launcher, as this checkout installed it. */
const VITEST = realpathSync(join(ROOT, "node_modules", "vitest", "vitest.mjs"));
/** Where the package rules on code live, here and in the fixture. */
export const CODE_RULES = "tests/package/code";
/** The package rules whose counts only fall, which the gate runs, and what they import. */
export const COUNT_RULES = [
	"every-long-file-says-why.test.ts",
	"linters-stay-on.test.ts",
	"names-stay-out.test.ts",
	"package-files.ts",
];
/** The long-file rule's list on main: nothing waits. */
export const LONG_LIST = `${CODE_RULES}/long-files-waiting.txt`;
/** The suppression rule's list, whose one line on main is OLD's. */
export const SUPPRESSION_LIST = `${CODE_RULES}/suppressions-waiting.txt`;
/** The names rule's list on main: nothing waits. */
const NAMES_LIST = `${CODE_RULES}/names-waiting.txt`;
/** A script on main that turns shellcheck off once, and waits. */
export const OLD = "scripts/old.sh";
/** A script that turns shellcheck off once. */
export const LOOSE =
	"#!/usr/bin/env bash\n# shellcheck disable=SC2086\necho $1\n";
/** The suppression list holding `lines`, under its comment. */
export const suppressionList = (...lines: string[]): string =>
	["# Waiting.", ...lines, ""].join("\n");

/** The Biome version this harness pins. */
export const PINNED = biomePin(
	readFileSync(join(ROOT, "package.json"), "utf8"),
);
/** A config judging as the harness does: tabs, and the recommended rules. */
export const CONFIG = `{ "formatter": { "indentStyle": "tab" } }\n`;

/** The Biome version a package.json pins. */
function biomePin(text: string): string {
	const parsed: unknown = JSON.parse(text);
	if (!isRecord(parsed) || !isRecord(parsed.devDependencies)) return "";
	const pin = parsed.devDependencies["@biomejs/biome"];
	return typeof pin === "string" ? pin : "";
}

/** A package.json pinning Biome at `version`. */
export function packageJson(version: string): string {
	return `${JSON.stringify(
		{ name: "h", devDependencies: { "@biomejs/biome": version } },
		null,
		"\t",
	)}\n`;
}

/**
 * The files of a package's top on main, each with its text: a Biome
 * config and pin, and the count rules with nothing waiting but OLD's
 * suppression.
 */
export function judgedOnMain(): Record<string, string> {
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
	return files;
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
 * config under, as ~/.local/state passes on a machine. It goes with what
 * `made` holds. Where none passes or none can be written, it throws,
 * naming every place it tried, rather than have the gate refuse every
 * case for its folder.
 */
export function gateState(made: string[]): string {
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

/** Links this checkout's Biome and vitest as installed in the package at `top`. */
export function tooled(top: string): void {
	const bin = join(top, "node_modules", ".bin");
	mkdirSync(bin, { recursive: true });
	symlinkSync(BIOME, join(bin, "biome"));
	symlinkSync(VITEST, join(bin, "vitest"));
	symlinkSync(
		join(ROOT, "node_modules", "vitest"),
		join(top, "node_modules", "vitest"),
	);
}
