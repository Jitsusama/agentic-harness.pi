/**
 * The soak at ten turns a conversation, which takes every kind of turn (a
 * steer, an abort and a compaction among them) through a planned restart
 * mid-run, carrying the turn it cut off to its answer.
 */
import { describe, expect, it } from "vitest";
import { isRecord } from "../../../lib/internal/record.ts";
import { SOAK_CASE, soaked, soakOut, soakPackageDir } from "./soaked.ts";

const packageDir = soakPackageDir();
const out = soakOut("mid");

describe.skipIf(!packageDir)(
	"the soak, restarted mid-run (needs a pi with the host's patches: pnpm test:host)",
	() => {
		it(
			"steers, aborts and compacts on both sides, and carries a turn the restart cut off to its answer",
			SOAK_CASE,
			async () => {
				const { said, report } = await soaked(
					out,
					["--restart-mid"],
					["10,10", "2"],
				);
				expect(report, said).toMatchObject({ turns: 20, faults: [] });
				expect(
					isRecord(report) ? report.kinds : undefined,
					"every kind of turn, counted",
				).toEqual({
					echo: 10,
					read: 1,
					bash: 1,
					steer: 2,
					job: 2,
					abort: 2,
					long: 1,
					compact: 1,
				});
				// At the first checkpoint's turn, c0-t5 is a steer, which the person
				// drives and nothing carries; c1-t5 is an echo, held as it's asked.
				expect(
					isRecord(report) ? report.restartMid : undefined,
					"a planned restart while a turn was asked, carried on to its answer",
				).toMatchObject({
					stopMs: expect.any(Number),
					toSocketMs: expect.any(Number),
					cut: ["c1-t5"],
					answered: [{ tag: "c1-t5", ms: expect.any(Number) }],
				});
				expect(said, "a line says the restart").toMatch(
					/restart mid-run: stopped in \d+ ms, socket in \d+ ms/,
				);
				expect(
					isRecord(report) ? report.latency : undefined,
					"each side's latency past the compaction, which asks nothing, and the turn cut off",
				).toMatchObject({
					hosted: { count: 18 },
					plain: { count: 18 },
					paired: { count: 18, unpaired: 0 },
				});
				expect(
					isRecord(report) && Array.isArray(report.parity)
						? report.parity.map((one) =>
								isRecord(one) ? one.unexpected : undefined,
							)
						: undefined,
					`each conversation's record matches plain pi's past what differs on every run: ${JSON.stringify(isRecord(report) ? report.parity : undefined)}`,
				).toEqual([0, 0]);
				// A hosted viewer types its steer, so the harness records it and
				// puts the word to answer it first behind it; plain pi's client
				// sends its own, which gets neither (job-workflow's answer-first.ts).
				expect(
					isRecord(report) && Array.isArray(report.parity)
						? report.parity.map((one) =>
								isRecord(one) ? one.typedLines : undefined,
							)
						: undefined,
					"each hosted steer recorded as typed, and neither of plain pi's",
				).toEqual([
					{ hosted: 1, plain: 0 },
					{ hosted: 1, plain: 0 },
				]);
				// Each checkpoint parks both, and one woken says so as it starts
				// again (park-workflow's woke.ts). The mesh wakes the second at the
				// first and its next key is left to wake it at the last, so it says
				// one; a window wakes the first, then the mesh as the run ends, whose
				// word the soak waits on before it reads the logs, so it says two.
				// Plain pi never parks. A fresh host that gave a starved child up
				// rests it as parked, and its next wake could say one more: such a
				// run fails here, as one on a machine too loaded to carry the turn
				// fails above, and the label says what the restart held and what the
				// host said, to tell it from a wake said twice.
				expect(
					isRecord(report) && Array.isArray(report.parity)
						? report.parity.map((one) =>
								isRecord(one) ? one.wakesSaid : undefined,
							)
						: undefined,
					`each hosted wake said is counted, and neither of plain pi's says one; the restart held ${JSON.stringify(isRecord(report) ? report.restartMid : undefined)} and the host said ${JSON.stringify(isRecord(report) ? report.hostErrors : undefined)}`,
				).toMatchObject([
					{ hosted: 2, plain: 0 },
					{ hosted: 1, plain: 0 },
				]);
				expect(
					isRecord(report) ? report.toldToAnswerFirst : undefined,
					"each hosted steer reached the model with that word behind it",
				).toBe(2);
				expect(
					isRecord(report) && Array.isArray(report.parity)
						? report.parity.map((one) =>
								isRecord(one) ? one.customsLeftOut : undefined,
							)
						: undefined,
					"only the conversation the restart cut leaves the host's own records out",
				).toEqual([undefined, true]);
			},
		);
	},
);
