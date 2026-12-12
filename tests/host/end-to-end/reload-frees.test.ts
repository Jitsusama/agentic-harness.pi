/**
 * A hosted conversation that reloads onto its install's new version lets
 * the old version's code go. On 15 November the background host's heap
 * grew by hundreds of MB over evenings of install moves, and an old copy
 * kept alive by each reload would have explained it: every hosted
 * conversation reloads between runs when the install moves, and a copy is
 * about 15 MB. These cases showed it doesn't, and hold it there.
 *
 * The first reloads one conversation onto three new versions, reading the
 * host's heap through its inspector after a forced collection each time,
 * and holds the heap after the third within a bound of the first: well
 * under one copy's worth. The third reading, at or over that bound, is
 * made again, since the old runtime's teardown may still be running and
 * only a copy kept stays over it (support/falls-under.ts). So a copy is
 * kept, to this case, where it is still held half a minute after its
 * reload landed, not three seconds after: one let go inside that time
 * passes, and the run says every reading it made, so a pass that needed
 * more than one is on the record. Failing, it names every reading and
 * what holds the scripts each replaced version left, one chain for the
 * first and up to four for each later one, from a heap snapshot of the
 * sealed host. The second holds that
 * each old runtime's session_shutdown ends what mesh-workflow leaves
 * running process-wide: its teller in priority's awaited registry and
 * the clock of its minute's look, either of which would keep its copy's
 * whole module graph.
 *
 * Runs on the host's pi, as support/host-pi.ts finds it, skipped saying
 * why without one.
 */

import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { afterEach, beforeEach, expect, it } from "vitest";
import { sessionAddress } from "../../../lib/mesh/address.ts";
import { grewBy, readAfterEach } from "./support/falls-under.ts";
import { type HostProcess, startHost } from "./support/host-process.ts";
import {
	onHostPi,
	ROUND_TRIP_MS,
	steerInbox,
	textOf,
	untilAnswered,
} from "./support/hosted-case.ts";
import {
	INSPECT_LOCALLY,
	type Inspector,
	inspect,
} from "./support/inspector.ts";
import { moveTo, version } from "./support/install.ts";
import { retainersOf } from "./support/retainers.ts";
import { SCRIPTED } from "./support/scripted-model.ts";
import { type Seal, seal } from "./support/seal.ts";

const PI_ENGINE = resolve(import.meta.dirname, "support/pi-engine.ts");

/** Where lib/internal/priority/awaited.ts keeps who tells it who waits. */
const AWAITED_TELLERS = "agentic-harness.priority.awaited.tellers";

/** What the reloaded runtime says, as lifecycle.ts's landedText puts it. */
const FOLLOWED = "Reloaded between runs, because the install moved";

/** The install's versions, in the order the conversation moves onto them. */
const VERSIONS = ["one", "two", "three", "four"];

const MB = 1024 * 1024;

/**
 * How much the heap may grow over two more reloads once one has landed:
 * what a reload's own records add, well under the 20 MB a copy held.
 */
const GROWTH_BOUND = 8 * MB;

/** How long a reload's teardown is given to finish before the heap is read. */
const SETTLE_MS = 3_000;

/**
 * How many times the last reload's heap, at or over the bound, is read,
 * a settle apart, which gives a teardown still running on a loaded
 * machine half a minute to end. A case that fails after them names every
 * reading, so whether the heap was falling is on the record.
 */
const MOST_READINGS = 10;

/**
 * How long the readings made again may add to the first case, so a run
 * that fails says what it read rather than timing out: twice their
 * settles. With the bound set under zero on 9 December, a run that read
 * ten times and then named what held the first version took 134 s here,
 * where a passing one took 80.
 */
const READ_AGAIN_MS = MOST_READINGS * SETTLE_MS * 2;

let sealed: Seal;
let host: HostProcess | undefined;
let inspector: Inspector | undefined;
beforeEach(async () => {
	sealed = await seal();
	host = undefined;
	inspector = undefined;
});
afterEach(async () => {
	inspector?.close();
	await host?.kill();
	await sealed.dispose();
});

function said(): string {
	return `The host wrote:\n${host?.errors()}`;
}

/** How many times a conversation's log says it reloaded for the install. */
function reloadsIn(file: string | undefined): number {
	return textOf(file).split(FOLLOWED).length - 1;
}

/** One conversation opened on a host whose install is on version one. */
async function openedOnOne(pi: string) {
	const install = join(sealed.home, "install");
	for (const name of VERSIONS) version(install, name);
	moveTo(install, "one");
	host = await startHost({
		seal: sealed,
		engine: PI_ENGINE,
		env: {
			PI_HOST_PACKAGE_DIR: pi,
			PI_HOST_TEST_HARNESS: join(install, "current"),
		},
		nodeArgs: [INSPECT_LOCALLY],
	});
	const started = host;
	const inspecting = await inspect(() => started.errors());
	inspector = inspecting;
	const folder = join(sealed.home, "work");
	mkdirSync(folder, { recursive: true });
	const conversation = await host.open(folder, { model: SCRIPTED });
	return { install, conversation, inspecting };
}

/**
 * Move the install onto `name` and steer the conversation into a run, so
 * it reloads between runs as a live one does; then give the old runtime's
 * teardown, which runs on after the new one says it landed, time to end.
 */
async function reloadOnto(
	install: string,
	conversation: { sessionId: string; file?: string },
	name: string,
	before: number,
): Promise<void> {
	moveTo(install, name);
	await steerInbox(
		sealed,
		sessionAddress(conversation.sessionId),
		`steered-${randomUUID()}`,
	);
	await untilAnswered(
		`the reload onto ${name}`,
		async () => reloadsIn(conversation.file) > before,
	);
	// The old runtime's teardown runs on after the new one says it landed,
	// with nothing to wait on from outside, and only what it has let go can
	// be collected or counted.
	await pause(SETTLE_MS);
}

/** What each loaded copy of mesh-workflow leaves running in the host. */
async function meshLeft(inspecting: Inspector): Promise<string> {
	const tellers = await inspecting.evaluate(
		`globalThis[Symbol.for("${AWAITED_TELLERS}")]?.size ?? 0`,
	);
	const looks = await inspecting.timersCalling("lookOnTheClock");
	return `${String(tellers)} awaited tellers, ${looks} look clocks`;
}

it(
	"a hosted conversation reloaded onto three new versions lets the old ones go",
	async ({ skip }) => {
		await onHostPi(skip, said, async (pi) => {
			const { install, conversation, inspecting } = await openedOnOne(pi);
			const readings = await readAfterEach(
				VERSIONS.slice(1).map(
					(name, moved) => () => reloadOnto(install, conversation, name, moved),
				),
				() => inspecting.heapAfterCollect(),
				GROWTH_BOUND,
				{
					most: MOST_READINGS,
					// A teardown ends by nothing a test can wait on: read again
					// a settle on, as the first reading waits one.
					rest: () => pause(SETTLE_MS),
				},
			);
			const read = readings.map(
				(after) =>
					`${after.map((bytes) => (bytes / MB).toFixed(1)).join(" then ")} MB`,
			);
			// Said on a pass too: a run that passed only by reading again is
			// the one thing that shows a copy let go late.
			process.stdout.write(`reload frees proof: ${read.join(", ")}\n`);
			const grew = grewBy(readings);
			// What holds each version a reload replaced. The first keeps the
			// jobs' own code for good, by one chain, so one is named; a later
			// one holding as many is a copy kept at a reload, and its holders
			// are what a failing run is read for. On 12 December a run that
			// failed named five chains of the first and none of the third,
			// whose 207 scripts were the growth.
			const heap = grew < GROWTH_BOUND ? "" : await inspecting.snapshot();
			const held = VERSIONS.slice(0, heap === "" ? 0 : -1).flatMap((name, at) =>
				retainersOf(heap, `/versions/${name}/`, at === 0 ? 1 : 4),
			);
			expect(
				grew,
				`the heap after each reload read ${read.join(", ")}; ${held.join("\n")}`,
			).toBeLessThan(GROWTH_BOUND);
		});
	},
	ROUND_TRIP_MS * 4 + READ_AGAIN_MS,
);

it(
	"a hosted conversation reloaded onto new versions leaves one copy of mesh-workflow running",
	async ({ skip }) => {
		await onHostPi(skip, said, async (pi) => {
			const { install, conversation, inspecting } = await openedOnOne(pi);
			const opened = await meshLeft(inspecting);
			const ONE = "1 awaited tellers, 1 look clocks";
			expect(opened, "one conversation, one copy running").toBe(ONE);
			const left: string[] = [];
			for (const [moved, name] of VERSIONS.slice(1, 3).entries()) {
				await reloadOnto(install, conversation, name, moved);
				left.push(`onto ${name}: ${await meshLeft(inspecting)}`);
			}
			expect(
				left,
				"each old runtime's session_shutdown ended its copy's teller and timer",
			).toEqual([`onto two: ${ONE}`, `onto three: ${ONE}`]);
		});
	},
	// An open and two reloads, as long as the case above's open and three
	// reloads: at three round trips it took 255 to 259 s of its 270 s on
	// passing runs, and timed out at 272 s on a lent builder 12% slower.
	ROUND_TRIP_MS * 4,
);
