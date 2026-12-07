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

import { execFileSync } from "node:child_process";
import {
	mkdir,
	readdir,
	readFile,
	realpath,
	writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect } from "vitest";
import { stashRefusal } from "../../../lib/internal/shell/shell-habits.ts";
import {
	onHostPi,
	ROUND_TRIP_MS,
	toolAnswer,
	turnEnded,
	untilAnswered,
} from "./support/hosted-case.ts";
import { itOnlyOn, SCRIPT_REFUSES_A_SOCKET } from "./support/only-on.mts";
import { SCRIPTED, STASH, STASHING } from "./support/scripted-model.ts";
import { type Seal, seal } from "./support/seal.ts";
import {
	START_MS,
	startTerminalPi,
	type TerminalPi,
} from "./support/terminal-pi.ts";

/** This harness, which the plain pi loads as its one package. */
const HARNESS = resolve(import.meta.dirname, "../../..");

/**
 * How long the case may take: the pi's start and its harness's, then
 * the prompt taken, the turn, the tally's row and the panel's two
 * sights, each within a wait of its own. The sum, so a step that is
 * stuck fails first and says what the screen showed.
 */
const CASE_MS = START_MS * 2 + ROUND_TRIP_MS * 5;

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
	// A repository of its own, so a stash the guard let through would
	// find nothing to save and never look above the seal.
	execFileSync("git", ["init", "--quiet", cwd], { stdio: "ignore" });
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

/** Every row of the seal's guard tally, or nothing before one is written. */
async function tallyRows(): Promise<string> {
	const folder = join(
		sealed.env.XDG_STATE_HOME ?? "",
		"pi",
		"agentic-harness.pi",
		"guard-policy-workflow",
		"tally",
	);
	try {
		const days = await readdir(folder);
		const rows = await Promise.all(
			days.map((day) => readFile(join(folder, day), "utf8")),
		);
		return rows.join("");
	} catch {
		// Not written yet: the poll asks again.
		return "";
	}
}

/** The stash guard's words for what the model runs. */
function refusal(): string {
	const why = stashRefusal(STASHING);
	if (why === undefined)
		throw new Error(`the stash guard refuses "${STASHING}" no more`);
	return why;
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
				// Read from bash's own answer: the log holds the guard's
				// report too, which a call let through would also leave.
				expect(toolAnswer(started.file(), "bash")).toContain(refusal());
				// The sink never waits on the tally's write, and the panel
				// reads the tally once, so the row lands before it opens.
				await untilAnswered("the refusal's row lands in the tally", async () =>
					(await tallyRows()).includes('"guard":"stash"'),
				);
				started.type("/guards");

				// Between the lines: their indent and the panel's scroll bar.
				await started.shows(
					/Every guard, in every session on this machine\W+24 h: 1 refused\W+7 d: 1 refused/,
					ROUND_TRIP_MS,
				);
				await started.shows("Most reports in 7 d: stash 1", ROUND_TRIP_MS);
			},
		);
	},
	CASE_MS,
);
