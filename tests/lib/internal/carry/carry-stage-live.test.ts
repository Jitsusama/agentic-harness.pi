/**
 * A carry still running in this process is spared by every copy of the
 * staging code it holds, and no carry is staged through a link.
 */

import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	renameSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { hostname, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const STAGE = "../../../../lib/internal/carry/stage.ts";
const HANDOVER = "../../../../lib/internal/carry/handover.ts";

type StageModule = typeof import("../../../../lib/internal/carry/stage.ts");

const made: string[] = [];

afterEach(() => {
	for (const path of made.splice(0)) {
		rmSync(path, { recursive: true, force: true });
	}
});

/** A quest's handover in a fresh folder of quest scratches. */
function handover(): string {
	const workspaces = mkdtempSync(join(tmpdir(), "carry-live-"));
	made.push(workspaces);
	const into = join(workspaces, "QEST-1", "handover", "kestrel");
	mkdirSync(into, { recursive: true });
	return into;
}

/** A fresh copy of the staging code, as another extension or a reload loads it. */
async function copyOfStage(): Promise<StageModule> {
	vi.resetModules();
	return (await import(STAGE)) as StageModule;
}

describe("staging a carry", () => {
	it("spares a carry still running in this process through another copy of its code", async () => {
		const into = handover();
		const first = await copyOfStage();
		const second = await copyOfStage();
		expect(second, "two copies, as pi's loader gives").not.toBe(first);
		let placed = (): void => {};
		let finish = (): void => {};
		const placing = new Promise<void>((resolve) => {
			placed = resolve;
		});
		const running = first.staged(into, "s-a", async (stage) => {
			writeFileSync(join(stage.folder, "a.bundle"), "carried\n");
			stage.place(["a.bundle"]);
			placed();
			await new Promise<void>((resolve) => {
				finish = resolve;
			});
		});
		await placing;

		await second.staged(into, "s-b", async () => {});

		expect(
			existsSync(join(into, "a.bundle")),
			"the running carry's file stays while it runs",
		).toBe(true);
		finish();
		await running;
		expect(readdirSync(into)).toEqual(["a.bundle"]);
	});

	it("writes no done file through a handover swapped for a link after it placed", async () => {
		const into = handover();
		const stage = await copyOfStage();
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-elsewhere-"));
		made.push(elsewhere);

		await expect(
			stage.staged(into, "s-d", async (staging) => {
				writeFileSync(join(staging.folder, "d.bundle"), "carried\n");
				staging.place(["d.bundle"]);
				// A fenced command may write the handover, so may swap it.
				renameSync(into, `${into}.moved`);
				symlinkSync(elsewhere, into);
				staging.placeLast((folder) => {
					const file = join(folder, "s-d.done.json");
					writeFileSync(file, "{}\n");
					return file;
				});
			}),
		).rejects.toThrow(/is a link or no folder/);

		expect(readdirSync(elsewhere), "nothing was written where it led").toEqual(
			[],
		);
	});

	it("writes its done file through no writing folder planted in the handover", async () => {
		const into = handover();
		const stage = await copyOfStage();
		const { writeHandover } = await import(HANDOVER);
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-elsewhere-"));
		made.push(elsewhere);
		symlinkSync(elsewhere, join(into, ".writing"));

		const file = await stage.staged(into, "s-e", async (staging) =>
			staging.placeLast((folder) =>
				writeHandover(folder, {
					session: "s-e",
					quest: "QEST-1",
					cwd: "~",
					trees: [],
				}),
			),
		);

		expect(file).toBe(join(into, "s-e.done.json"));
		expect(existsSync(file), `the done file is written: ${file}`).toBe(true);
		expect(readdirSync(elsewhere), "nothing was written where it led").toEqual(
			[],
		);
	});

	it("puts nothing back through a handover swapped for a link before it failed", async () => {
		const into = handover();
		const stage = await copyOfStage();
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-elsewhere-"));
		made.push(elsewhere);
		writeFileSync(join(into, "f.bundle"), "the earlier carry's\n");
		writeFileSync(join(elsewhere, "f.bundle"), "someone else's\n");

		await expect(
			stage.staged(into, "s-f", async (staging) => {
				writeFileSync(join(staging.folder, "f.bundle"), "carried\n");
				staging.place(["f.bundle"]);
				renameSync(into, `${into}.moved`);
				symlinkSync(elsewhere, into);
				throw new Error("the carry failed");
			}),
		).rejects.toThrow(/^the carry failed; f\.bundle couldn't be taken out/);

		expect(readdirSync(elsewhere)).toEqual(["f.bundle"]);
		expect(
			readFileSync(join(elsewhere, "f.bundle"), "utf8"),
			"the file where it led is untouched",
		).toBe("someone else's\n");
	});

	it.each([
		[
			"the folder of staging folders",
			(into: string, stage: StageModule) => dirname(stage.stagingOf(into)),
		],
		[
			"the quest's staging folder",
			(into: string, stage: StageModule) => stage.stagingOf(into),
		],
	])("stages nothing where %s is a link", async (_, linked) => {
		const into = handover();
		const stage = await copyOfStage();
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-elsewhere-"));
		made.push(elsewhere);
		const at = linked(into, stage);
		mkdirSync(dirname(at), { recursive: true });
		symlinkSync(elsewhere, at);
		let ran = false;

		await expect(
			stage.staged(into, "s-c", async () => {
				ran = true;
			}),
		).rejects.toThrow(
			/is a link or no folder, so no carry is staged through it\.$/,
		);

		expect(ran, "its work never ran").toBe(false);
		expect(readdirSync(elsewhere), "nothing was made where it led").toEqual([]);
	});
});

// A start about to take a done file's name away asks this first: a
// staging folder is judged by whether its owner's done file stands.
describe("finishing the carries staged for a handover, with no carry of its own", () => {
	/** A staging folder a carry of `owner` whose process is gone left, holding an earlier done file. */
	const leftBy = (stage: StageModule, into: string, owner: string) => {
		const left = join(stage.stagingOf(into), "carrying-left");
		mkdirSync(join(left, ".before"), { recursive: true });
		writeFileSync(join(left, ".before", `${owner}.done.json`), "earlier\n");
		writeFileSync(
			join(left, ".carry.json"),
			JSON.stringify({
				into,
				owner,
				machine: hostname(),
				pid: spawnSync(process.execPath, ["-e", ""]).pid,
				placed: [`${owner}.done.json`, "g.bundle"],
			}),
		);
		return left;
	};

	it("makes nothing where no carry ever staged for it", async () => {
		const into = handover();
		const stage = await copyOfStage();

		stage.finishStaged(into);

		expect(readdirSync(dirname(dirname(dirname(into))))).toEqual(["QEST-1"]);
	});

	it("drops the folder of a carry whose done file stands, keeping what it placed", async () => {
		const into = handover();
		const stage = await copyOfStage();
		writeFileSync(join(into, "s-g.done.json"), "later\n");
		writeFileSync(join(into, "g.bundle"), "carried\n");
		leftBy(stage, into, "s-g");

		stage.finishStaged(into);

		expect(readdirSync(stage.stagingOf(into)), "staged still").toEqual([]);
		expect(readFileSync(join(into, "s-g.done.json"), "utf8")).toBe("later\n");
		expect(readdirSync(into).sort()).toEqual(["g.bundle", "s-g.done.json"]);
	});

	it("puts back what a carry that never wrote its done file replaced", async () => {
		const into = handover();
		const stage = await copyOfStage();
		writeFileSync(join(into, "g.bundle"), "carried\n");
		leftBy(stage, into, "s-g");

		stage.finishStaged(into);

		expect(readdirSync(stage.stagingOf(into)), "staged still").toEqual([]);
		expect(readdirSync(into)).toEqual(["s-g.done.json"]);
		expect(readFileSync(join(into, "s-g.done.json"), "utf8")).toBe("earlier\n");
	});

	it("reads nothing through a staging folder that is a link", async () => {
		const into = handover();
		const stage = await copyOfStage();
		const elsewhere = mkdtempSync(join(tmpdir(), "carry-elsewhere-"));
		made.push(elsewhere);
		writeFileSync(join(into, "g.bundle"), "carried\n");
		mkdirSync(dirname(stage.stagingOf(into)), { recursive: true });
		symlinkSync(elsewhere, stage.stagingOf(into));
		leftBy(stage, into, "s-g");

		stage.finishStaged(into);

		expect(readdirSync(elsewhere), "what it led to").toEqual(["carrying-left"]);
		expect(readdirSync(into), "nothing was taken out").toEqual(["g.bundle"]);
	});

	it("throws, finishing nothing, where the handover is a link", async () => {
		const into = handover();
		const stage = await copyOfStage();
		leftBy(stage, into, "s-g");
		renameSync(into, `${into}.moved`);
		symlinkSync(`${into}.moved`, into);

		expect(() => stage.finishStaged(into)).toThrow(/is a link or no folder/);

		expect(readdirSync(stage.stagingOf(into))).toEqual(["carrying-left"]);
	});
});
