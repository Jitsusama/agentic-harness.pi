/**
 * The session's sense watcher as the extension announces it: a watch
 * another extension runs says its sense in this session's presence,
 * and the watcher ends with its load, lowering what it said.
 */

import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { sensesIn } from "../../../lib/mesh/sense.ts";
import { findSenseWatcher, type Heard } from "../../../lib/mesh/sense-watch.ts";
import { until } from "../../support/until.ts";
import { fixture, ownPresence, startSession } from "./support/mesh.ts";

afterEach(() => {
	vi.unstubAllEnvs();
});

const SAID = "changes/github.com/shop/app/7 on=checks,state,queue";

/** A `mycelium` first on PATH that answers every ask by running `script`. */
function standInMycelium(script: string): void {
	const bin = join(fixture.root, "bin");
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, "mycelium"), `#!/bin/sh\n${script}\n`);
	chmodSync(join(bin, "mycelium"), 0o755);
	vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
}

/** What this session's presence says it wants word of. */
const wanted = () =>
	sensesIn(ownPresence()?.wanting).map((sense) => sense.said);

/** A watch that keeps why it was lost. */
function listener() {
	const lost: string[] = [];
	const heard: Heard = { word: () => {}, lost: (why) => lost.push(why) };
	return { heard, lost };
}

it("answers no watcher until the session has a peer", async () => {
	let before: unknown = "not asked";
	const started = await startSession(
		{},
		{},
		[],
		undefined,
		undefined,
		(emit) => {
			before = findSenseWatcher({ emit });
		},
	);

	expect(before).toBeUndefined();
	expect(findSenseWatcher({ emit: started.emit })).toBeDefined();
});

it("says a watch's sense in the session's presence, and lowers it when the watch stops", async () => {
	// A tray that holds nothing, and whose waits end at once.
	standInMycelium("exit 0");
	const started = await startSession();
	const { heard, lost } = listener();

	const stop = findSenseWatcher({ emit: started.emit })?.watch(SAID, heard);
	if (typeof stop !== "function") throw new Error(`not watched: ${stop}`);
	await until("the sense to stand in its presence", () =>
		wanted().includes(SAID),
	);
	stop();

	await until("the sense to be lowered", () => wanted().length === 0);
	expect(lost).toEqual([]);
});

it("tells a watch it is lost, and lowers its sense, where no node keeps a tray", async () => {
	standInMycelium("echo 'no node answers here' >&2; exit 69");
	const started = await startSession();
	const { heard, lost } = listener();

	findSenseWatcher({ emit: started.emit })?.watch(SAID, heard);

	await until("the watch to be lost", () => lost.length === 1);
	await until("the sense to be lowered", () => wanted().length === 0);
});

// A checks watch outlives a reload. Its watcher kept with it held a
// second wait on the tray beside the new load's, one more a reload.
it("ends its watcher as the session's load ends: each watch is lost and its sense lowered", async () => {
	standInMycelium("exit 0");
	const first = await startSession();
	const { heard, lost } = listener();
	const watcher = findSenseWatcher({ emit: first.emit });
	const stop = watcher?.watch(SAID, heard);
	if (typeof stop !== "function") throw new Error(`not watched: ${stop}`);
	await until("the sense to stand in its presence", () =>
		wanted().includes(SAID),
	);

	await first.fire("session_shutdown");

	expect(lost).toEqual(["the load of the session that watched it ended"]);
	expect(wanted(), "lowered while its peer stood").toEqual([]);
	expect(
		findSenseWatcher({ emit: first.emit }),
		"the ended load answers no watcher",
	).toBeUndefined();
	expect(watcher?.watch(SAID, heard), "and its watcher watches no more").toBe(
		"the load of the session that watched it ended",
	);
	stop();
});

it("lowers, as the session starts, a sense a watch said and a killed process left standing, and keeps the conversation's own", async () => {
	standInMycelium("exit 0");
	const first = await startSession();
	const own = "changes/github.com/shop/app/9 on=review";
	await first.tools
		.get("mesh_sense")
		?.execute("call-1", { action: "want", said: own });
	findSenseWatcher({ emit: first.emit })?.watch(SAID, listener().heard);
	await until("both to stand in its presence", () => wanted().length === 2);

	// Killed: nothing shut the load down, and its presence still says both.
	await startSession();

	await until("the watch's sense to be lowered", () => wanted().length === 1);
	expect(wanted()).toEqual([own]);
});
