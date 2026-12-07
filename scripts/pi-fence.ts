/**
 * pi-fence: runs one command in pi's fence for a caller outside pi, such
 * as the mycelium node starting an agent's `mycelium run` through its
 * declared `runs` prefix (lib/internal/fence/fence-run.ts says the whole
 * of it):
 *
 *   node scripts/pi-fence.ts --kind fence|strict [--folder DIR] -- PROGRAM [ARGUMENT...]
 *   node scripts/pi-fence.ts census [--stage] [--proc DIR]
 *   node scripts/pi-fence.ts nest -- PROGRAM [ARGUMENT...]
 *
 * `nest`, inside a strict fence that lays its nest, runs tec or a test
 * partition's runner outside the fence's Landlock, as Nix built it
 * (lib/internal/fence/fence-nest.ts); `nest-serve` is the runner the
 * fence starts for it, never asked by hand.
 *
 * The folder is the working directory unless named. The command's own
 * output and input pass straight through, and pi-fence exits with its
 * status, 128 and the signal's number when a signal ended it. It exits
 * 126, saying why on stderr, when it refuses to run, and 2 when it was
 * asked wrongly. A run that asked for a room's door to Nix and took none
 * goes on, with one line of pi-fence's on stderr ahead of its own. `--help` says how to ask it, on stdout.
 *
 * The census judges every live session on the machine, in every realm,
 * by its commands' processes (lib/internal/fence/fence-census.ts), says so on
 * stdout, and exits 1 unless each was seen fenced: when one runs
 * unfenced, when a claimed one wasn't seen fenced in the last day, when
 * there is none, or when /proc can't be read. When it saw each session
 * fenced is kept in its state folder for the next census.
 *
 * With --stage it judges, and exits on, only the sessions the fence's
 * first stage takes or whose environment asks a fence of its own, and
 * counts the rest by why in one line, left unjudged: the stage by design
 * takes no terminal's pi or the attended host's, where Joel sits, so
 * the whole census can't judge it. One left out as neither is named,
 * by pid and command, and exits 1, since the stage should have taken it.
 * It exits 1 too when the stage takes no live session. It reads the
 * stage as it stands now, so after a step is rolled back a pi started
 * under it reads as that step's, though it keeps its first fence.
 */

import { homedir } from "node:os";
import { endAs, runForwarding } from "../lib/internal/fence/fence-child.ts";
import { nestAsked } from "../lib/internal/fence/fence-nest.ts";
import { askNest } from "../lib/internal/fence/fence-nest-ask.ts";
import { serveNest } from "../lib/internal/fence/fence-nest-serve.ts";
import {
	FENCE_RUN_HELP,
	fenceRunAsked,
	fenceRunText,
} from "../lib/internal/fence/fence-run.ts";

/** The status a refusal exits with, as a shell's for a command it can't run. */
const REFUSED = 126;

/** The status a wrong asking exits with. */
const ASKED_WRONGLY = 2;

const nesting = nestAsked(process.argv.slice(2));
if (nesting && "wrong" in nesting) {
	process.stderr.write(`pi-fence: ${nesting.wrong}\n`);
	process.exit(ASKED_WRONGLY);
}
if (nesting && "nest" in nesting) {
	endAs(await askNest(nesting.nest, process.cwd(), process.env));
}
if (nesting && "serve" in nesting) await serveNest(nesting.serve);
const asked = fenceRunAsked(process.argv.slice(2), process.cwd());
if ("help" in asked) {
	process.stdout.write(FENCE_RUN_HELP);
	process.exit(0);
}
if ("wrong" in asked) {
	process.stderr.write(`pi-fence: ${asked.wrong}\n`);
	process.exit(ASKED_WRONGLY);
}
if ("census" in asked) {
	// Loaded only here: the census reaches packages, and core runs the
	// fence's run path with no node_modules (tests/scripts/pi-fence.test.ts).
	// A census that can't load is refused, never read as an unfenced session.
	const loaded = await import(
		"../lib/internal/fence/fence-census-here.ts"
	).catch((error: unknown) => {
		const why = error instanceof Error ? error.message : String(error);
		process.stderr.write(`pi-fence: the census couldn't load: ${why}\n`);
		return process.exit(REFUSED);
	});
	process.exit(
		loaded.censusHere({ proc: asked.census, stage: asked.stage }, (text) =>
			process.stdout.write(text),
		),
	);
}
const made = fenceRunText(asked, { env: process.env, home: homedir() });
if ("refused" in made) {
	process.stderr.write(`pi-fence: ${made.refused}\n`);
	process.exit(REFUSED);
}
if (made.note !== undefined) process.stderr.write(`pi-fence: ${made.note}\n`);
// What ends pi-fence ends the command too (lib/internal/fence/fence-child.ts).
endAs(await runForwarding(made.text, made.folder));
