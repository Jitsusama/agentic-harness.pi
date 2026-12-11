/**
 * A steered session's carry names what the session waits on its person
 * for in its done file, as its kept file holds it, so the machine it
 * lands on says it again. Through real git.
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { carryThisSession } from "../../../extensions/mesh-workflow/carrying.ts";
import { closeLanded } from "../../../lib/internal/carry/under-way.ts";
import {
	folder,
	removeAll,
} from "../../lib/internal/carry/support/machines.ts";
import { holdingTree, session } from "./support/carrying.ts";

const QUEST = "QEST-20261211-WAITS0";
const IDS = ["s-waits", "s-waits-on-nothing", "s-cut-short", "s-odd-list"];

const QUESTION = {
	kind: "question",
	said: "Should the old bar come back tonight?",
	since: "2026-12-11T05:06:55.000Z",
};

const made: string[] = [];
afterEach(() => {
	// A carried hold stays until its session's close lands, so each
	// test's lets go here rather than lingering in this process.
	for (const id of IDS) closeLanded(id);
	removeAll(made);
});

/** What the done file at `done` says the session waits on. */
const waitsIn = (done: string): unknown =>
	JSON.parse(readFileSync(done, "utf8")).wants;

/** Carries the session `id` of a fresh home, its wants kept under `dir`. */
async function carriedFrom(id: string, dir: string): Promise<string> {
	const home = folder(made, "home");
	const { tree, file } = await holdingTree(made, QUEST, id, home);
	const places = {
		home,
		notes: async () => [],
		loose: async () => 0,
		wantsFrom: dir,
	};
	return carryThisSession(session(id, tree, file), "penelope", places);
}

describe("what a session's carry says it waits on its person for", () => {
	it("is what its kept file says stands", async () => {
		const dir = join(folder(made, "state"), "wants");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "s-waits.json"),
			`${JSON.stringify({ wants: [QUESTION] })}\n`,
		);

		const done = await carriedFrom("s-waits", dir);

		expect(waitsIn(done)).toEqual([QUESTION]);
	});

	it("is none where it kept no file, having said no want on this machine", async () => {
		const dir = join(folder(made, "state"), "wants");

		const done = await carriedFrom("s-waits-on-nothing", dir);

		expect(
			waitsIn(done),
			"so what an earlier stay where it lands kept is written over",
		).toEqual([]);
	});

	it("is left unsaid where its kept file was cut short, since a want may stand in it", async () => {
		const dir = join(folder(made, "state"), "wants");
		mkdirSync(dir, { recursive: true });
		writeFileSync(join(dir, "s-cut-short.json"), '{"wants":[{"kind":"quest');

		const done = await carriedFrom("s-cut-short", dir);

		expect(Object.keys(JSON.parse(readFileSync(done, "utf8")))).not.toContain(
			"wants",
		);
	});

	it("is left unsaid where its kept file names a list in which nothing reads as a want", async () => {
		const dir = join(folder(made, "state"), "wants");
		mkdirSync(dir, { recursive: true });
		writeFileSync(
			join(dir, "s-odd-list.json"),
			'{"wants":[{"kind":"question","said":7}]}',
		);

		const done = await carriedFrom("s-odd-list", dir);

		expect(Object.keys(JSON.parse(readFileSync(done, "utf8")))).not.toContain(
			"wants",
		);
	});
});
