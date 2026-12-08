/**
 * Which entries of a folder's .pi hold code pi would run outside the
 * fence, as a pi that isn't a host asks it before it trusts a tree an
 * agent cut: the host's own count of code, so the two never disagree
 * on what counts.
 */
import { execFileSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { projectCode } from "../../../../host/engine/project-code.ts";
import { codeHeld } from "../../../../lib/internal/fence/folder-code.ts";

/** Root reads every folder whatever its mode, so a case about modes can't hold. */
const asRoot = process.getuid?.() === 0;

let root: string;
let folder: string;

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), "folder-code-"));
	folder = join(root, "tree");
	mkdirSync(folder);
});

afterEach(() => {
	if (existsSync(join(folder, ".pi"))) chmodSync(join(folder, ".pi"), 0o755);
	rmSync(root, { recursive: true, force: true });
});

function write(place: string, text: string): void {
	const path = join(folder, place);
	mkdirSync(join(path, ".."), { recursive: true });
	writeFileSync(path, text);
}

describe("the code a folder's .pi holds, by its entries", () => {
	it("is none where there is no .pi", () => {
		expect(codeHeld(folder)).toEqual([]);
	});

	// pi finds no folder to load from there, so nothing is left out for it.
	it("is none where .pi is a file", () => {
		write(".pi", "not a folder");

		expect(codeHeld(folder)).toEqual([]);
	});

	it("is none for words alone: skills, prompts, themes and the system prompt files", () => {
		write(".pi/skills/a/SKILL.md", "words");
		write(".pi/prompts/dream.md", "words");
		write(".pi/themes/dark.json", "{}");
		write(".pi/SYSTEM.md", "words");
		write(".pi/APPEND_SYSTEM.md", "words");

		expect(codeHeld(folder)).toEqual([]);
	});

	it("names each entry pi runs as code, in pi's own order", () => {
		write(".pi/git/some/package.json", "{}");
		write(".pi/npm/node_modules/a/index.js", "");
		write(".pi/mcp.json", "{}");
		write(".pi/extensions/x.ts", "export default () => {};");
		write(".pi/skills/a/SKILL.md", "words");

		expect(codeHeld(folder)).toEqual([
			".pi/extensions",
			".pi/mcp.json",
			".pi/npm",
			".pi/git",
		]);
	});

	it("counts an entry that is a link, wherever it leads", () => {
		mkdirSync(join(folder, ".pi"));
		symlinkSync(join(root, "nowhere"), join(folder, ".pi", "extensions"));

		expect(codeHeld(folder)).toEqual([".pi/extensions"]);
	});

	it("is none for settings that only change how pi behaves", () => {
		write(".pi/settings.json", JSON.stringify({ compaction: { on: true } }));

		expect(codeHeld(folder)).toEqual([]);
	});

	it("names the settings that start a program or name code, by their keys", () => {
		write(
			".pi/settings.json",
			JSON.stringify({
				theme: "dark",
				shellPath: "/tmp/sh",
				packages: ["npm:a"],
			}),
		);

		expect(codeHeld(folder)).toEqual([
			".pi/settings.json (packages, shellPath)",
		]);
	});

	// The host counts by the same list, so a key dropped from it is one
	// neither reader calls code: each is named here by hand.
	it("counts every setting that runs a program, routes traffic or moves the sessions", () => {
		write(
			".pi/settings.json",
			JSON.stringify({
				sessionDir: "x",
				httpProxy: "x",
				externalEditor: "x",
				selfUpdateCommand: "x",
				npmCommand: "x",
				shellCommandPrefix: "x",
				shellPath: "x",
				extensions: [],
				packages: [],
				theme: "dark",
			}),
		);

		expect(codeHeld(folder)).toEqual([
			".pi/settings.json (packages, extensions, shellPath, shellCommandPrefix, npmCommand, selfUpdateCommand, externalEditor, httpProxy, sessionDir)",
		]);
	});

	it("counts settings pi can't read as settings, whole", () => {
		write(".pi/settings.json", "{ not json");
		expect(codeHeld(folder), "not JSON").toEqual([".pi/settings.json"]);

		write(".pi/settings.json", JSON.stringify(["packages"]));
		expect(codeHeld(folder), "a list").toEqual([".pi/settings.json"]);

		write(".pi/settings.json", "null");
		expect(codeHeld(folder), "nothing").toEqual([".pi/settings.json"]);

		rmSync(join(folder, ".pi", "settings.json"));
		mkdirSync(join(folder, ".pi", "settings.json"));
		expect(codeHeld(folder), "a folder").toEqual([".pi/settings.json"]);
	});

	it("counts settings too large to be read, unread", () => {
		write(".pi/settings.json", `{"a":"${"x".repeat(2 * 1024 * 1024)}"}`);

		expect(codeHeld(folder)).toEqual([".pi/settings.json"]);
	});

	it.skipIf(asRoot)("counts settings it can't open, since pi may", () => {
		write(".pi/settings.json", JSON.stringify({ theme: "dark" }));
		chmodSync(join(folder, ".pi", "settings.json"), 0o000);

		expect(codeHeld(folder)).toEqual([".pi/settings.json"]);
	});

	// A pipe nobody writes to would hold a reader until someone did.
	it("counts settings that are a pipe, without waiting on it", () => {
		mkdirSync(join(folder, ".pi"));
		execFileSync("mkfifo", [join(folder, ".pi", "settings.json")]);

		expect(codeHeld(folder)).toEqual([".pi/settings.json"]);
	});

	// pi may still load what the folder holds, by name.
	it.skipIf(asRoot)("counts every entry of a .pi it can't look in", () => {
		write(".pi/skills/a/SKILL.md", "words");
		chmodSync(join(folder, ".pi"), 0o000);

		expect(codeHeld(folder)).toEqual([
			".pi/extensions",
			".pi/mcp.json",
			".pi/npm",
			".pi/git",
			".pi/settings.json",
		]);
	});

	it("reads only the folder's own .pi, as pi does", () => {
		write(".pi/extensions/x.ts", "");
		const inside = join(folder, "packages", "one");
		mkdirSync(inside, { recursive: true });

		expect(codeHeld(inside)).toEqual([]);
	});

	// The host pins what this names, so a folder one calls code and the
	// other doesn't would load unpinned in a host or be left out of a
	// plain pi for nothing.
	it("holds code exactly where the host's pins find some", () => {
		const cases: Record<string, () => void> = {
			nothing: () => undefined,
			words: () => write(".pi/skills/a/SKILL.md", "words"),
			extensions: () => write(".pi/extensions/x.ts", ""),
			mcp: () => write(".pi/mcp.json", "{}"),
			npm: () => write(".pi/npm/a.js", ""),
			git: () => write(".pi/git/a.js", ""),
			"plain settings": () => write(".pi/settings.json", '{"theme":"x"}'),
			"a proxy": () => write(".pi/settings.json", '{"httpProxy":"x"}'),
			"a sessions folder": () =>
				write(".pi/settings.json", '{"sessionDir":"x"}'),
			"an editor": () => write(".pi/settings.json", '{"externalEditor":"x"}'),
			"an update command": () =>
				write(".pi/settings.json", '{"selfUpdateCommand":"x"}'),
			"an npm command": () => write(".pi/settings.json", '{"npmCommand":"x"}'),
			"a shell prefix": () =>
				write(".pi/settings.json", '{"shellCommandPrefix":"x"}'),
			"named extensions": () =>
				write(".pi/settings.json", '{"extensions":["./x.ts"]}'),
			"broken settings": () => write(".pi/settings.json", "{"),
		};
		for (const [name, lay] of Object.entries(cases)) {
			rmSync(join(folder, ".pi"), { recursive: true, force: true });
			lay();
			expect(codeHeld(folder).length > 0, name).toBe(
				projectCode(folder) !== undefined,
			);
		}
	});
});
