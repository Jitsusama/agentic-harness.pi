/**
 * Steering that leaves what lies in its inboxes where it lies, for as
 * long as its session says so: a seat quitting to start again watches
 * its inboxes until it has quit, and what it took then would end with
 * it rather than reach the start that follows.
 */

import {
	mkdirSync,
	mkdtempSync,
	readdirSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createSteering } from "../../../extensions/mesh-workflow/steer.ts";
import { inboxOf, type Steer } from "../../../lib/mesh/steer.ts";
import { quietFor } from "../../support/until.ts";

const ADDRESS = "P9R1KI";

let root: string;
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Steering for one address that leaves its inbox while `leaving.now`. */
function steering() {
	root = mkdtempSync(join(tmpdir(), "steer-leaves-"));
	const inbox = inboxOf(root, ADDRESS);
	mkdirSync(inbox, { recursive: true });
	const delivered: string[] = [];
	const leaving = { now: false };
	const host = {
		root,
		addresses: () => [ADDRESS],
		deliver: (steer: Steer) => {
			delivered.push(steer.text);
		},
		setAside: () => undefined,
		leaves: () => leaving.now,
	};
	/** As the launcher writes: a temporary name, renamed in. */
	const steered = (file: string, text: string) => {
		const name = join(inbox, file);
		writeFileSync(`${name}.tmp`, JSON.stringify({ text }));
		renameSync(`${name}.tmp`, name);
	};
	const waiting = () =>
		readdirSync(inbox).filter((name) => name.endsWith(".json"));
	return { one: createSteering(host), delivered, leaving, steered, waiting };
}

describe("steering whose session leaves its inboxes as they lie", () => {
	it("takes nothing that comes meanwhile, by its watcher or at a look", async () => {
		const { one, delivered, leaving, steered, waiting } = steering();
		await one.look();
		leaving.now = true;

		steered("1-a.json", "for the start");
		// Its watcher hears a steer within milliseconds: 300 ms go by.
		await quietFor(60);
		await one.look();
		one.stop();

		expect(delivered, "none taken").toEqual([]);
		expect(waiting(), "it lies there still").toEqual(["1-a.json"]);
	});

	it("claims nothing a take already reading found, once it is said", async () => {
		const { one, delivered, leaving, steered, waiting } = steering();
		steered("1-a.json", "for the start");

		const first = one.look();
		leaving.now = true;
		await first;
		one.stop();

		expect(delivered, "none taken").toEqual([]);
		expect(waiting(), "it lies there still").toEqual(["1-a.json"]);
	});

	it("takes what lay there at the next look once it is no longer said", async () => {
		const { one, delivered, leaving, steered, waiting } = steering();
		await one.look();
		leaving.now = true;
		steered("1-a.json", "kept");
		await one.look();

		leaving.now = false;
		await one.look();
		one.stop();

		expect(delivered).toEqual(["kept"]);
		expect(waiting()).toEqual([]);
	});
});
