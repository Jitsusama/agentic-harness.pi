import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";

const fs = vi.hoisted(() => ({
	opened: [] as string[],
	looksLikeFile: false,
}));

vi.mock("node:fs", async (original) => {
	const real = await original<typeof import("node:fs")>();
	return {
		...real,
		openSync: (...given: Parameters<typeof real.openSync>) => {
			fs.opened.push(String(given[0]));
			return real.openSync(...given);
		},
		statSync: (path: string) =>
			fs.looksLikeFile ? { isFile: () => true } : real.statSync(path),
	};
});

const { scriptReader } = await import(
	"../../../extensions/production-cloud-guardian/scripts.ts"
);

const folder = mkdtempSync(join(tmpdir(), "pi-cloud-open-"));
writeFileSync(join(folder, "list.sh"), "gcloud projects list\n");

afterEach(() => {
	fs.opened.length = 0;
	fs.looksLikeFile = false;
});

afterAll(() => rmSync(folder, { recursive: true, force: true }));

describe("what the reader of script files opens", () => {
	it("opens a file to read it", () => {
		expect(scriptReader(folder)("list.sh")).toBe("gcloud projects list\n");
		expect(fs.opened).toEqual([join(folder, "list.sh")]);
	});

	it("opens nothing that isn't a file, since an open is seen at a pipe's far end", () => {
		expect(scriptReader(folder)("/dev/null")).toBeUndefined();
		expect(fs.opened).toEqual([]);
	});

	it("reads nothing put in a file's place between the look and the open", () => {
		fs.looksLikeFile = true;

		expect(scriptReader(folder)("/dev/null")).toBeUndefined();
		expect(fs.opened).toEqual(["/dev/null"]);
	});
});
