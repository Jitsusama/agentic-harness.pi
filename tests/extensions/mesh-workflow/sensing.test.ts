/**
 * The session's sense watcher as the extension announces it: a watch
 * another extension runs says its sense in this session's presence,
 * and lets it go through the peer the session's newest load holds.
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

it("lets a watch's sense go through the peer a later load of the session made", async () => {
	standInMycelium("exit 0");
	const first = await startSession();
	const stop = findSenseWatcher({ emit: first.emit })?.watch(
		SAID,
		listener().heard,
	);
	if (typeof stop !== "function") throw new Error(`not watched: ${stop}`);
	await until("the sense to stand in its presence", () =>
		wanted().includes(SAID),
	);

	// A reload: the load that began the watch ends, and another starts
	// the same session with a peer of its own.
	await first.fire("session_shutdown");
	await startSession();
	await until("the new load to say the sense it found", () =>
		wanted().includes(SAID),
	);
	stop();

	await until("the sense to be lowered", () => wanted().length === 0);
});
