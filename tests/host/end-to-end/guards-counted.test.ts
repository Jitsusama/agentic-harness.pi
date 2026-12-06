/**
 * E33: a guard that refuses a call is counted where the person reads
 * it. A plain pi in a terminal is told to stash, the harness's stash
 * guard refuses the command, and /guards, typed in the same window,
 * opens on that refusal: in every guard's sum, and beside the guard's
 * name as the one that reported most.
 *
 * Nothing seeds the tally. The count on the screen crossed the guard,
 * its report, the day file under the seal's state folder and the panel,
 * which is the whole road from a guard firing to the person seeing it.
 *
 * Runs on the host's pi, as support/host-pi.ts finds it, skipped saying
 * why without one.
 */

import { mkdir, realpath, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach } from "vitest";
import {
	onHostPi,
	ROUND_TRIP_MS,
	turnEnded,
	untilAnswered,
} from "./support/hosted-case.ts";
import { itOnlyOn, SCRIPT_REFUSES_A_SOCKET } from "./support/only-on.mts";
import { SCRIPTED, STASH } from "./support/scripted-model.ts";
import { type Seal, seal } from "./support/seal.ts";
import { startTerminalPi, type TerminalPi } from "./support/terminal-pi.ts";

/** This harness, which the plain pi loads as its one package. */
const HARNESS = resolve(import.meta.dirname, "../../..");

let sealed: Seal;
let plain: TerminalPi | undefined;
beforeEach(async () => {
	sealed = await seal();
	plain = undefined;
});
afterEach(async () => {
	await plain?.stop();
	await sealed.dispose();
});

/**
 * Make the seal's home a place a plain pi loads this harness in, and
 * answer the trusted folder it starts in. No host runs here to write
 * the settings, so the case writes what a host's engine would.
 */
async function trustedFolder(): Promise<string> {
	const agent = join(sealed.home, ".pi", "agent");
	const cwd = join(sealed.home, "w");
	await mkdir(cwd, { recursive: true });
	await mkdir(agent, { recursive: true });
	await writeFile(
		join(agent, "trust.json"),
		JSON.stringify({ [await realpath(sealed.home)]: true }),
	);
	await writeFile(
		join(agent, "settings.json"),
		JSON.stringify({
			defaultProvider: SCRIPTED.provider,
			defaultModel: SCRIPTED.id,
			packages: [HARNESS],
			extensions: ["-builtin:codemode"],
			retry: { enabled: false },
			compaction: { enabled: false },
		}),
	);
	return cwd;
}

/** Cases a Mac can't yet run, as BSD script there refuses its input. */
const onLinux = itOnlyOn("linux", SCRIPT_REFUSES_A_SOCKET);

onLinux(
	"E33: a call a guard refused is counted on the first screen of /guards",
	async ({ skip }) => {
		await onHostPi(
			skip,
			() => plain?.errors() ?? "",
			async (pi) => {
				const started = await startTerminalPi({
					seal: sealed,
					packageDir: pi,
					cwd: await trustedFolder(),
				});
				plain = started;

				await started.prompt(STASH);
				await untilAnswered("the turn the guard refused in ends", async () =>
					turnEnded(started.file()),
				);
				started.type("/guards");

				// Between the lines: their indent and the panel's scroll bar.
				await started.shows(
					/Every guard, in every session on this machine\W+24 h: 1 refused\W+7 d: 1 refused/,
					ROUND_TRIP_MS,
				);
				await started.shows("Most reports in 7 d: stash 1");
			},
		);
		// any time: a pi's start in its terminal, a turn and a panel, each
		// within its own wait.
	},
	200_000,
);
