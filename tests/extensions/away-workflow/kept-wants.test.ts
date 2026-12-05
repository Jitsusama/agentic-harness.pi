/**
 * A session's question and its `Blocked:` kept on disk, and taken up
 * again by the session's next start.
 */

import {
	existsSync,
	mkdtempSync,
	readdirSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	KEPT_FOR_MS,
	type KeptWant,
	keptWants,
	readKept,
	sweepKept,
	writeKept,
} from "../../../extensions/away-workflow/kept-wants.ts";
import type {
	OwnWants,
	WantKind,
} from "../../../lib/internal/session/wants.ts";

const AT = new Date("2026-12-05T05:07:00.000Z");
const since = AT.toISOString();

let dir: string;
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "kept-wants-"));
});
afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

/** Wants that list each say and settle, kept in this test's folder. */
function kept(session = "sess-1") {
	const said: unknown[][] = [];
	let saves = 0;
	const inner: OwnWants = {
		say: (kind, line, now, asked) =>
			said.push([kind, line, now?.toISOString(), asked]),
		settle: (kind) => said.push([kind, null]),
	};
	const wants = keptWants(inner, {
		load: () => readKept(session, dir),
		save: (all) => {
			saves += 1;
			writeKept(session, all, dir);
		},
	});
	return {
		wants,
		said,
		saves: () => saves,
		onDisk: () => readKept(session, dir),
	};
}

describe("a question and a Blocked: kept on disk", () => {
	it("writes each as it is first said and as it changes, not as it is said again", () => {
		const { wants, saves, onDisk } = kept();
		const whole = "The plan.\n\nDeploy tonight?";

		wants.say("question", "Deploy tonight?", AT, whole);
		wants.say("question", "Deploy tonight?", new Date(), whole);
		expect(saves(), "said again").toBe(1);
		expect(onDisk()).toEqual([
			{ kind: "question", said: "Deploy tonight?", asked: whole, since },
		]);

		wants.say("question", "Or tomorrow?", new Date(), undefined);
		expect(onDisk(), "kept from when it first stood").toEqual([
			{ kind: "question", said: "Or tomorrow?", since },
		]);
	});

	it("removes its file once nothing stands, and keeps none for another kind", () => {
		const { wants, said, saves, onDisk } = kept();

		wants.settle("question");
		wants.say("approval", "2 calls held", AT);
		wants.settle("approval");
		expect(saves(), "nothing kept").toBe(0);
		expect(
			said.map((one) => one[0]),
			"all passed on",
		).toEqual(["question", "approval", "approval"]);

		wants.say("blocked", "needs a token", AT);
		expect(onDisk()).toEqual([
			{ kind: "blocked", said: "needs a token", since },
		]);
		wants.settle("blocked");
		wants.settle("blocked");
		expect(saves(), "one write for its end").toBe(2);
		expect(readdirSync(dir).filter((name) => name.endsWith(".json"))).toEqual(
			[],
		);
	});

	it("marks a reply that answered its person unseen", () => {
		const { wants, onDisk } = kept();

		wants.sayAnswered("Answered you: the build is green.", "All of it.");

		expect(onDisk()).toMatchObject([
			{ said: "Answered you: the build is green.", answered: true },
		]);
		wants.say("question", "Deploy?", AT);
		expect(wants.standing("question")?.answered, "a real question since").toBe(
			undefined,
		);
	});

	it("leaves the want standing where its file can't be written", () => {
		const said: unknown[] = [];
		const wants = keptWants(
			{ say: (kind) => said.push(kind), settle: () => undefined },
			{
				load: () => [],
				save: () => {
					throw new Error("read-only");
				},
			},
		);

		wants.say("question", "Deploy?", AT);

		expect(said).toEqual(["question"]);
	});
});

describe("a session starting on what it kept", () => {
	const standing: KeptWant[] = [
		{ kind: "question", said: "Deploy?", asked: "Whole.", since },
		{ kind: "blocked", said: "needs a token", since },
	];

	it("says again what stood, dated from when it first did, but for what the session holds", () => {
		writeKept("sess-1", standing, dir);
		const { wants, said } = kept();
		const stands = (kind: WantKind) => kind === "blocked";

		wants.restore(stands);

		expect(said, "the one the session doesn't hold").toEqual([
			["question", "Deploy?", since, "Whole."],
		]);
		wants.settle("blocked");
		expect(readKept("sess-1", dir), "one it took up, ended").toEqual([
			standing[0],
		]);
	});

	it("takes what it holds to the file of its new name, once it rolls onto a fresh log", () => {
		let session = "before";
		const wants = keptWants(
			{ say: () => undefined, settle: () => undefined },
			{
				load: () => readKept(session, dir),
				save: (all) => writeKept(session, all, dir),
			},
		);
		wants.say("question", "Deploy?", AT);

		session = "after";
		wants.restore(() => true);

		expect(readKept("after", dir)).toEqual([
			{ kind: "question", said: "Deploy?", since },
		]);
	});

	it("reads nothing from a file that isn't one, and only what it knows from one that is", () => {
		expect(readKept("none", dir), "no file").toEqual([]);
		writeFileSync(join(dir, "cut.json"), '{"v":1,"wants":[{"kind":"quest');
		expect(readKept("cut", dir), "cut short").toEqual([]);
		writeFileSync(
			join(dir, "odd.json"),
			JSON.stringify({
				wants: [
					{ kind: "approval", said: "held", since },
					{ kind: "question", said: "Deploy?", since: "no time" },
					{ kind: "question", said: 3, since },
					null,
					standing[1],
				],
			}),
		);
		expect(readKept("odd", dir)).toEqual([standing[1]]);
	});

	it("names its file by the session's id alone, whatever the id holds", () => {
		writeKept("../../elsewhere", standing, dir);

		expect(readdirSync(dir).filter((name) => name.endsWith(".json"))).toEqual([
			".._.._elsewhere.json",
		]);
	});

	it("sweeps a file nothing wrote to in thirty days", () => {
		writeKept("old", standing, dir);
		writeKept("new", standing, dir);
		const now = Date.now();
		const then = (now - KEPT_FOR_MS) / 1000;
		utimesSync(join(dir, "old.json"), then, then);

		sweepKept(now, dir);
		sweepKept(now, join(dir, "no-such-folder"));

		expect(existsSync(join(dir, "old.json")), "old").toBe(false);
		expect(existsSync(join(dir, "new.json")), "new").toBe(true);
	});
});
