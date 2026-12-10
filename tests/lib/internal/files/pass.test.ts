/**
 * What a pass over a store may take before it stops, when the next
 * may begin, and the stamp and the one pass under way that say so.
 */

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	lastPass,
	onePass,
	PASS_MOST,
	passFull,
	passHeldOff,
	stampPass,
	TAKEN_UP_AFTER_MS,
	treeWeight,
} from "../../../../lib/internal/files/pass.ts";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let folder = "";

beforeEach(() => {
	folder = fs.mkdtempSync(path.join(os.tmpdir(), "pass-"));
});

afterEach(() => {
	fs.rmSync(folder, { recursive: true, force: true });
});

describe("the most a pass takes", () => {
	it("is twenty thousand entries or 256 MiB, taken up an hour on", () => {
		expect(PASS_MOST).toEqual({ entries: 20_000, bytes: 268_435_456 });
		expect(TAKEN_UP_AFTER_MS).toBe(HOUR);
	});

	it("is reached by either count, and not before", () => {
		const most = { entries: 3, bytes: 100 };

		expect(passFull({ entries: 2, bytes: 99 }, most), "under both").toBe(false);
		expect(passFull({ entries: 3, bytes: 0 }, most), "at the entries").toBe(
			true,
		);
		expect(passFull({ entries: 0, bytes: 100 }, most), "at the bytes").toBe(
			true,
		);
	});
});

describe("passHeldOff", () => {
	const now = 1_000 * DAY;

	it("holds for the store's interval after a pass that ended", () => {
		const last = { began: now - 2 * HOUR, ended: now - 2 * HOUR + 5 };

		expect(passHeldOff(last, now, DAY), "two hours on, of a day").toBe(true);
		expect(passHeldOff(last, now + DAY, DAY), "past the day").toBe(false);
	});

	it("holds an hour after a pass that stopped full", () => {
		const last = { began: now, ended: now + 5, full: true };

		expect(passHeldOff(last, now + HOUR - 1, DAY), "within the hour").toBe(
			true,
		);
		expect(passHeldOff(last, now + HOUR, DAY), "an hour on").toBe(false);
	});

	it("holds an hour after a pass that never said it ended", () => {
		const last = { began: now };

		expect(passHeldOff(last, now + HOUR - 1, DAY), "within the hour").toBe(
			true,
		);
		expect(passHeldOff(last, now + HOUR, DAY), "an hour on").toBe(false);
	});

	it("never holds longer than the store's own interval", () => {
		const last = { began: now, ended: now + 5, full: true };

		expect(passHeldOff(last, now + 60_000, 30_000), "past a short one").toBe(
			false,
		);
	});

	it("holds nothing with no stamp, or one from the future", () => {
		expect(passHeldOff(undefined, now, DAY), "no pass known").toBe(false);
		expect(passHeldOff({ began: now + 400 * DAY }, now, DAY), "ahead").toBe(
			false,
		);
	});
});

describe("a pass's stamp", () => {
	it("is read back as it was put, full said only where it was", async () => {
		const stamp = path.join(folder, ".aged.json");

		await stampPass(stamp, { began: 5, ended: 9, full: true, more: "x" });

		expect(await lastPass(stamp)).toEqual({ began: 5, ended: 9, full: true });
		expect(
			fs.statSync(stamp).mode & 0o777,
			"the stamp is its owner's alone",
		).toBe(0o600);

		await stampPass(stamp, { began: 7, full: "yes" });

		expect(await lastPass(stamp), "a pass begun, nothing more").toEqual({
			began: 7,
		});
		expect(fs.readdirSync(folder), "nothing is left beside the stamp").toEqual([
			".aged.json",
		]);
	});

	it("says no pass for no stamp, a torn one, or one of another shape", async () => {
		const stamp = path.join(folder, ".aged.json");

		expect(await lastPass(stamp), "no stamp").toBe(undefined);
		fs.writeFileSync(stamp, '{"beg');
		expect(await lastPass(stamp), "a torn stamp").toBe(undefined);
		fs.writeFileSync(stamp, JSON.stringify({ began: "now" }));
		expect(await lastPass(stamp), "began is no number").toBe(undefined);
		fs.writeFileSync(stamp, "7");
		expect(await lastPass(stamp), "no object").toBe(undefined);
	});

	it("says no pass for a stamp longer than a pass writes, or a pipe at its name", async () => {
		const stamp = path.join(folder, ".aged.json");
		fs.writeFileSync(
			stamp,
			JSON.stringify({ began: 3, pad: "x".repeat(5_000) }),
		);
		expect(await lastPass(stamp), "a stamp past the most read").toBe(undefined);

		fs.rmSync(stamp);
		execFileSync("mkfifo", [stamp]);
		expect(await lastPass(stamp), "a pipe nobody writes to").toBe(undefined);
	});

	it("is neither read nor written through a link laid at its name", async () => {
		const elsewhere = path.join(folder, "elsewhere.json");
		const stamp = path.join(folder, ".aged.json");
		fs.writeFileSync(elsewhere, JSON.stringify({ began: 3 }));
		fs.symlinkSync(elsewhere, stamp);

		expect(await lastPass(stamp), "a link is no stamp").toBe(undefined);

		await stampPass(stamp, { began: 11 });

		expect(
			fs.readFileSync(elsewhere, "utf-8"),
			"what the link pointed at is as it was",
		).toBe(JSON.stringify({ began: 3 }));
		expect(
			fs.lstatSync(stamp).isFile(),
			"the stamp stands in the link's place",
		).toBe(true);
	});

	it("leaves no part behind where it can't be put", async () => {
		const stamp = path.join(folder, ".aged.json");
		fs.mkdirSync(stamp);
		fs.writeFileSync(path.join(stamp, "in-the-way"), "");

		const put = await stampPass(stamp, { began: 1 }).then(
			() => "put",
			() => "refused",
		);

		expect(put).toBe("refused");
		expect(fs.readdirSync(folder), "only what stood there").toEqual([
			".aged.json",
		]);
	});
});

describe("onePass", () => {
	it("answers starts that come together with the one pass", async () => {
		let runs = 0;
		let release: (said: string) => void = () => undefined;
		const pass = () => {
			runs += 1;
			return new Promise<string>((resolve) => {
				release = resolve;
			});
		};

		const first = onePass(folder, pass);
		const second = onePass(folder, pass);
		const other = onePass(`${folder}/other`, async () => "other");

		expect(second, "the pass under way is the one answered").toBe(first);
		expect(await other, "another folder's pass is its own").toBe("other");
		release("done");
		expect(await second).toBe("done");
		expect(runs, "the pass ran once").toBe(1);

		const after = onePass(folder, async () => "again");

		expect(await after, "once it ended, a start runs its own").toBe("again");
	});

	it("forgets a pass that failed, so the next start runs", async () => {
		const failed = await onePass(folder, async () => {
			throw new Error("no");
		}).catch(() => "failed");

		expect(failed).toBe("failed");
		expect(await onePass(folder, async () => "next")).toBe("next");
	});
});

describe("treeWeight", () => {
	it("counts a folder, what is under it and the bytes its files hold", async () => {
		const run = path.join(folder, "run");
		fs.mkdirSync(path.join(run, "reviewers", "one"), { recursive: true });
		fs.writeFileSync(path.join(run, "run.json"), "x".repeat(10));
		fs.writeFileSync(
			path.join(run, "reviewers", "one", "t.jsonl"),
			"y".repeat(90),
		);

		expect(await treeWeight(run)).toEqual({ entries: 5, bytes: 100 });
	});

	it("weighs a link as itself, never what it points at", async () => {
		const big = path.join(folder, "big");
		const run = path.join(folder, "run");
		fs.mkdirSync(run);
		fs.mkdirSync(big);
		fs.writeFileSync(path.join(big, "file"), "z".repeat(5_000));
		fs.symlinkSync(big, path.join(run, "out"));

		const weight = await treeWeight(run);

		expect(weight.entries, "the folder and the link").toBe(2);
		expect(weight.bytes < 5_000, "not what the link leads to").toBe(true);
	});

	it("weighs what is gone as the folder alone", async () => {
		expect(await treeWeight(path.join(folder, "never-made"))).toEqual({
			entries: 1,
			bytes: 0,
		});
	});
});
