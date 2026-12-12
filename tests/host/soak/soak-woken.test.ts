/**
 * The soak with a compaction typed straight after a wake: one
 * conversation of 28 turns and two checkpoints, whose fifteenth turn,
 * c0-t14, the first key after a window wakes it, is its compaction.
 * The hosted conversation holds what it said as it woke and plain pi
 * holds nothing, so pi's own compaction counts more on the hosted side,
 * and this holds what the parity allows for it to what pi does.
 */
import { describe, expect, it } from "vitest";
import { isRecord } from "../../../lib/internal/record.ts";
import { SOAK_CASE, soaked, soakOut, soakPackageDir } from "./soaked.ts";

const packageDir = soakPackageDir();
const out = soakOut("woken");

describe.skipIf(!packageDir)(
	"the soak, compacted straight after a wake (needs a pi with the host's patches: pnpm test:host)",
	() => {
		it(
			"counts what the wake said in the compaction, and nothing else differs in substance",
			SOAK_CASE,
			async () => {
				const { said, report } = await soaked(out, [], ["28", "2"]);
				expect(report, said).toMatchObject({
					turns: 28,
					faults: [],
					kinds: { compact: 1 },
				});
				// The script's own shape, which the rest stands on: the first
				// checkpoint falls before the compaction's turn, and a window is
				// what wakes the conversation from it.
				expect(
					isRecord(report) ? report.checkpoints : undefined,
					"a window wakes it with fourteen turns done, the compaction next",
				).toMatchObject([
					{ turnsDone: 14, windowWakes: [{ conversation: 0 }] },
					{ turnsDone: 28 },
				]);
				const [parity] =
					isRecord(report) && Array.isArray(report.parity) ? report.parity : [];
				// A window wakes it at the first checkpoint and the mesh as the run
				// ends, whose word the soak waits on before it reads the logs.
				expect(
					isRecord(parity) ? parity.wakesSaid : undefined,
					"both wakes said, and neither by plain pi",
				).toEqual({ hosted: 2, plain: 0 });
				// The compaction's own counts differ, so the wake reached it: a
				// run whose wake never reached the context would differ nowhere
				// here and pass the line below for the wrong reason.
				expect(
					isRecord(parity) ? parity.where : undefined,
					`the compaction counted the wake's tokens and the answer it dropped: ${JSON.stringify(parity)}`,
				).toMatchObject({
					"events[:compaction].tokensBefore": 1,
					"events[:compaction].details.contributions.selection.untagged": 1,
				});
				expect(
					isRecord(parity) ? parity.unexpected : undefined,
					`each is just what the wake adds: ${JSON.stringify(parity)}`,
				).toBe(0);
			},
		);
	},
);
