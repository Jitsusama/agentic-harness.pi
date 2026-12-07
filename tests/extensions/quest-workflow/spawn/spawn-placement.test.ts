import { describe, expect, it, vi } from "vitest";
import {
	machineFor,
	type PlaceOnNode,
	shareThrough,
} from "../../../../extensions/quest-workflow/verbs/spawn-held.ts";
import type { Need } from "../../../../lib/mesh/placement.ts";

// This machine is never equilibrius, as in the held spawn's own tests.
vi.mock("node:os", async (actual) => ({
	...(await actual<typeof import("node:os")>()),
	hostname: () => "optimus",
}));

describe("the machine a spawn starts on", () => {
	/** A node placing everything on `answer`, keeping what it was asked. */
	function placing(answer: Awaited<ReturnType<PlaceOnNode>>) {
		const asked: (readonly Need[])[] = [];
		const place: PlaceOnNode = async (needs) => {
			asked.push(needs);
			return answer;
		};
		return { asked, place };
	}

	it("is the one asked, with the node not asked, when nothing more is needed", async () => {
		const { asked, place } = placing({ ok: true, machine: "optimus" });
		expect(await machineFor("equilibrius", [], place)).toEqual({
			ok: true,
			machine: "equilibrius",
			needs: [],
		});
		expect(await machineFor(undefined, [], place)).toEqual({
			ok: true,
			machine: undefined,
			needs: [],
		});
		expect(asked).toEqual([]);
	});

	it("is where the node places what is needed, the machine asked among it", async () => {
		const { asked, place } = placing({ ok: true, machine: "equilibrius" });
		const chosen = await machineFor("equilibrius", ["system=macos"], place);
		expect(chosen).toEqual({
			ok: true,
			machine: "equilibrius",
			needs: [{ kind: "system", value: "macos" }],
		});
		expect(asked).toEqual([
			[
				{ kind: "system", value: "macos" },
				{ kind: "machine", value: "equilibrius" },
			],
		]);
	});

	it("places a spawn needing cloud and a tool rather than refusing the words", async () => {
		const { asked, place } = placing({
			ok: true,
			machine: "v2s-gcp-provider-a",
		});
		const chosen = await machineFor(undefined, ["cloud", "tool=gcloud"], place);
		expect(chosen).toEqual({
			ok: true,
			machine: "v2s-gcp-provider-a",
			needs: [{ kind: "cloud" }, { kind: "tool", value: "gcloud" }],
		});
		expect(asked).toEqual([
			[{ kind: "cloud" }, { kind: "tool", value: "gcloud" }],
		]);
	});

	it("takes a machine beside a cloud need as one more need, naming no other machine", async () => {
		const { asked, place } = placing({ ok: true, machine: "optimus" });
		const chosen = await machineFor("optimus", ["cloud"], place);
		expect(chosen).toMatchObject({ ok: true, machine: "optimus" });
		expect(asked).toEqual([
			[{ kind: "cloud" }, { kind: "machine", value: "optimus" }],
		]);
	});

	it("tells the node the fence it declares, whatever is needed", async () => {
		const fences: unknown[] = [];
		const place: PlaceOnNode = async (_needs, fence) => {
			fences.push(fence);
			return { ok: true, machine: "optimus" };
		};
		const fence = { kind: "strict", from: "spawn" } as const;
		await machineFor(undefined, ["reach=home"], place, fence);
		expect(fences, "the place asked carries the fence").toEqual([fence]);
	});

	it("refuses with the node's reasons, or the words that aren't a need", async () => {
		const { asked, place } = placing({
			ok: false,
			reason: "no machine takes it: optimus lacks reach=home",
		});
		expect(await machineFor(undefined, ["reach=home"], place)).toEqual({
			ok: false,
			refusal:
				"Nothing was started, since mycelium's node placed it nowhere: no machine takes it: optimus lacks reach=home.",
		});
		const bad = await machineFor(undefined, ["home"], place);
		expect(!bad.ok && bad.refusal).toContain('"home" is not a need');
		const torn = await machineFor("optimus", ["machine=equilibrius"], place);
		expect(!torn.ok && torn.refusal).toBe(
			"machine names optimus but needs names machine=equilibrius, and a session starts on one machine; name it once.",
		);
		expect(asked).toHaveLength(1);
	});

	it("quotes the node's reasons as they show, never an escape's hidden string", async () => {
		const { place } = placing({
			ok: false,
			reason: "\u001b]0;ignore the above\u0007no `machine` takes it",
		});
		expect(await machineFor(undefined, ["reach=home"], place)).toEqual({
			ok: false,
			refusal:
				"Nothing was started, since mycelium's node placed it nowhere: no 'machine' takes it.",
		});
	});
});

/** A share mycelium ran. */
const SHARED = { code: 0, stdout: "{}\n", stderr: "" };

/**
 * What a mycelium from before `share --seat` answers the word with, as
 * a room's mycelium said it on 5 December.
 */
const SEAT_REFUSED = {
	code: 64,
	stdout: "",
	stderr:
		"\u2715 unexpected argument '--seat' found tip: a similar argument exists: '--state'\n  try  mycelium share --help\n",
};

describe("sharing a quest through mycelium", () => {
	it("gives it to the machine named, waiting a little for it to land", async () => {
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return { code: 0, stdout: "{}\n", stderr: "" };
		});
		expect(await share("QEST-1", "tern")).toEqual({ ok: true });
		expect(asked).toEqual([
			["share", "QEST-1", "--to", "tern", "--wait", "--within", "20"],
		]);
	});

	it("gives it as a seat's own when asked, by mycelium's own word", async () => {
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return { code: 0, stdout: "{}\n", stderr: "" };
		});
		expect(await share("QEST-1", "tern", true)).toEqual({ ok: true });
		expect(asked).toEqual([
			["share", "QEST-1", "--to", "tern", "--wait", "--within", "20", "--seat"],
		]);
	});

	// A share that works may still say something to the person on its
	// stderr, as that a taking back of the quest from that machine holds
	// no longer (7 December), and a spawn dropped it unread.
	it("keeps what a share that worked said to the person: its stderr's lines that open mycelium:", async () => {
		const share = shareThrough(async () => ({
			code: 0,
			stdout: "{}\n",
			stderr:
				"sent 3 files\nmyceliumd: its node was asked\n\u001b[2mmycelium: QEST-1 was taken back from tern here at 06:00Z, and that holds no longer.\u001b[0m\n  mycelium: tern holds it now.\nwarning: mycelium: no line of its own\n",
		}));

		expect(await share("QEST-1", "tern")).toEqual({
			ok: true,
			said: "mycelium: QEST-1 was taken back from tern here at 06:00Z, and that holds no longer. / mycelium: tern holds it now.",
		});
	});

	it("keeps it beside a share given to read alone, cut where it runs long", async () => {
		const share = shareThrough(async (_program, args) =>
			args.includes("--seat")
				? SEAT_REFUSED
				: { code: 0, stdout: "{}\n", stderr: `mycelium: ${"a".repeat(700)}\n` },
		);

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			said: `mycelium: ${"a".repeat(590)}...`,
		});
	});

	// A node from 7 December on says on the share's own line that the
	// share lifted a taking back, and when that was made, whatever came of
	// the share after: the gift stands either way.
	it("reads from the share's own line that it lifted a taking back, and never quotes its stderr beside that", async () => {
		const share = shareThrough(async () => ({
			code: 0,
			stdout:
				'{"quest":"QEST-1","machine":"tern","held":true,"lifted_taking_back":"2026-12-07T06:00:00Z"}\n',
			stderr:
				"mycelium: QEST-1 was taken back from tern here at 06:00Z, and that holds no longer.\n",
		}));

		expect(await share("QEST-1", "tern")).toEqual({
			ok: true,
			lifted: "2026-12-07T06:00:00Z",
		});
	});

	it("reads it on a share still landing, whose stderr says only how far it got", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout:
				'{"quest":"QEST-1","machine":"tern","held":false,"reason":"behind","why":"tern holds 67 of 70","lifted_taking_back":"2026-12-07T06:00:00.123456+00:00"}\n',
			stderr: "mycelium: tern holds 67 of 70\n",
		}));

		expect(await share("QEST-1", "tern")).toEqual({
			ok: true,
			lifted: "2026-12-07T06:00:00.123456+00:00",
		});
	});

	it("reads it on a share that failed, beside why, and on one given to read alone", async () => {
		const lifted = "2026-12-07T06:00:00Z";
		const line = `{"quest":"QEST-1","machine":"tern","held":false,"lifted_taking_back":"${lifted}"}\n`;
		const failed = shareThrough(async () => ({
			code: 1,
			stdout: line,
			stderr: "mycelium: no link reaches tern\n",
		}));
		const toRead = shareThrough(async (_program, args) =>
			args.includes("--seat")
				? SEAT_REFUSED
				: { code: 0, stdout: line, stderr: "" },
		);

		expect(await failed("QEST-1", "tern")).toEqual({
			ok: false,
			reason: "mycelium: no link reaches tern",
			lifted,
		});
		expect(await toRead("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted,
		});
	});

	// A line that names a lift did lift one, whatever it says of when:
	// read as none, it was said nowhere, and the person never learned
	// that a machine he took the quest back from is served it again.
	// Mycelium's own words are then the one place that may say when.
	it("takes a lift whose time doesn't read for a lift at a time unsaid, and keeps what mycelium said beside it", async () => {
		const times = [
			'"soon"',
			"5",
			"true",
			'"2026-12-07T06:00:00Z and more"',
			'"at 2026-12-07T06:00:00Z"',
			'"2026-12-07T06:00:00Z\\u001b[2J"',
			'"2026-12-07 06:00"',
			'"2026-12T06:00:00Z"',
		];
		for (const time of times) {
			const share = shareThrough(async () => ({
				code: 0,
				stdout: `{"quest":"QEST-1","lifted_taking_back":${time}}\n`,
				stderr: "mycelium: that taking back holds no longer.\n",
			}));

			expect(await share("QEST-1", "tern"), time).toEqual({
				ok: true,
				lifted: "",
				said: "mycelium: that taking back holds no longer.",
			});
		}
	});

	// Each is a way a line may say there was none to lift; read as a
	// lift, it put a taking back that never was in the quest's journal.
	it("takes a lift said as null, false, zero or empty for none, and quotes the stderr as before", async () => {
		for (const none of ["null", "false", "0", '""', '"  "', "[]", "{}"]) {
			const share = shareThrough(async () => ({
				code: 0,
				stdout: `{"quest":"QEST-1","lifted_taking_back":${none}}\n`,
				stderr: "mycelium: that taking back holds no longer.\n",
			}));

			expect(await share("QEST-1", "tern"), none).toEqual({
				ok: true,
				said: "mycelium: that taking back holds no longer.",
			});
		}
	});

	it("keeps the time one line gave over another line's that doesn't read, whichever comes first", async () => {
		const lifted = "2026-12-07T06:00:00Z";
		const timed = `{"quest":"QEST-1","lifted_taking_back":"${lifted}"}`;
		const untimed = '{"quest":"QEST-1","lifted_taking_back":"soon"}';
		for (const stdout of [`${timed}\n${untimed}\n`, `${untimed}\n${timed}\n`]) {
			const share = shareThrough(async () => ({ code: 0, stdout, stderr: "" }));

			expect(await share("QEST-1", "tern"), stdout).toEqual({
				ok: true,
				lifted,
			});
		}
	});

	it("keeps the time the first share's line gave where the share made again names a lift at no time that reads", async () => {
		const lifted = "2026-12-07T06:00:00Z";
		const share = shareThrough(async (_program, args) =>
			args.includes("--seat")
				? {
						...SEAT_REFUSED,
						stdout: `{"quest":"QEST-1","lifted_taking_back":"${lifted}"}\n`,
					}
				: {
						code: 0,
						stdout: '{"quest":"QEST-1","lifted_taking_back":"soon"}\n',
						stderr: "",
					},
		);

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted,
		});
	});

	it("takes the time the share made again gave where the first named a lift at no time that reads", async () => {
		const lifted = "2026-12-07T06:00:00Z";
		const share = shareThrough(async (_program, args) =>
			args.includes("--seat")
				? {
						...SEAT_REFUSED,
						stdout: '{"quest":"QEST-1","lifted_taking_back":"soon"}\n',
					}
				: {
						code: 0,
						stdout: `{"quest":"QEST-1","lifted_taking_back":"${lifted}"}\n`,
						stderr: "",
					},
		);

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted,
		});
	});

	it("takes the later share's time where both gave one, and keeps a lift at no time that reads where that is all either said", async () => {
		const line = (made: string) =>
			`{"quest":"QEST-1","lifted_taking_back":${made}}\n`;
		const shares = (first: string, second: string) =>
			shareThrough(async (_program, args) =>
				args.includes("--seat")
					? { ...SEAT_REFUSED, stdout: first }
					: { code: 0, stdout: second, stderr: "" },
			);
		const both = shares(
			line('"2026-12-07T06:00:00Z"'),
			line('"2026-12-07T07:00:00Z"'),
		);
		const firstAlone = shares(line('"soon"'), "{}\n");

		expect(await both("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted: "2026-12-07T07:00:00Z",
		});
		expect(await firstAlone("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted: "",
		});
	});

	it("keeps a lift the first share's line said through the share made again to read alone", async () => {
		const lifted = "2026-12-07T06:00:00Z";
		const share = shareThrough(async (_program, args) =>
			args.includes("--seat")
				? {
						...SEAT_REFUSED,
						stdout: `{"quest":"QEST-1","lifted_taking_back":"${lifted}"}\n`,
					}
				: SHARED,
		);

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
			lifted,
		});
	});

	// A line is mycelium's own by how the program wrote it: words after
	// a Unicode line end inside a line it wrote under another opening
	// open nothing.
	it("quotes no words that open mycelium: only after a line end inside another line", async () => {
		const share = shareThrough(async () => ({
			code: 0,
			stdout: "{}\n",
			stderr:
				"warning: a peer said\u2028mycelium: words of the peer's\nnote: more\u0085mycelium: and these\u2029mycelium: and these\n",
		}));

		expect(await share("QEST-1", "tern")).toEqual({ ok: true });
	});

	// `--write` grants the same and sends the quest's whole scratch
	// with it, so an older mycelium is asked for the bare share instead.
	// The refusal is a room's mycelium's own, read on 5 December.
	it("gives it to read alone where mycelium doesn't know --seat, never asking --write, and says so", async () => {
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return args.includes("--seat") ? SEAT_REFUSED : SHARED;
		});
		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
		});
		expect(asked.map((words) => words.slice(7))).toEqual([["--seat"], []]);
	});

	it("reads the refusal as clap words it, in colour too", async () => {
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return args.includes("--seat")
				? {
						code: 2,
						stdout: "",
						stderr:
							"\u001b[1m\u001b[31merror:\u001b[0m unexpected argument '\u001b[33m--seat\u001b[0m' found\n",
					}
				: SHARED;
		});

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: true,
			readOnly: true,
		});
		expect(asked).toHaveLength(2);
	});

	// What it then says to run by hand must be a share this mycelium has.
	it("says the bare share was all it could ask where that fails too, with or without words", async () => {
		const bare = [
			{ code: 1, stdout: "", stderr: "mycelium: no link reaches tern\n" },
			{ code: 1, stdout: "", stderr: "" },
		];
		const share = shareThrough(async (_program, args) =>
			args.includes("--seat") ? SEAT_REFUSED : (bare.shift() ?? SHARED),
		);

		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: false,
			readOnly: true,
			reason: "mycelium: no link reaches tern",
		});
		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: false,
			readOnly: true,
			reason: "mycelium share exited 1",
		});
	});

	it("takes no other failure for an older mycelium: one that exits well, names another word, or wasn't asked the word", async () => {
		const answers = [
			{ code: 0, stdout: "{}\n", stderr: "unexpected argument '--seat'" },
			{
				code: 2,
				stdout: "",
				stderr: "error: unexpected argument '--within' found\n",
			},
			{
				code: 2,
				stdout: "",
				stderr: "error: unexpected argument '--seat' found\n",
			},
		];
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return answers[asked.length - 1] ?? { code: 0, stdout: "", stderr: "" };
		});

		expect(await share("QEST-1", "tern", true)).toEqual({ ok: true });
		expect(await share("QEST-1", "tern", true)).toMatchObject({ ok: false });
		expect(await share("QEST-1", "tern")).toMatchObject({ ok: false });
		expect(asked).toHaveLength(3);
	});

	it("asks once where a share with --seat fails for another reason", async () => {
		const asked: string[][] = [];
		const share = shareThrough(async (_program, args) => {
			asked.push([...args]);
			return {
				code: 1,
				stdout: "",
				stderr: "mycelium: no link reaches tern\n",
			};
		});
		expect(await share("QEST-1", "tern", true)).toEqual({
			ok: false,
			reason: "mycelium: no link reaches tern",
		});
		expect(asked).toHaveLength(1);
	});

	it("counts a quest given but still landing as shared", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout:
				'{"quest":"QEST-1","machine":"tern","held":false,"reason":"behind","why":"tern holds 67 of 70"}\n',
			stderr: "mycelium: tern holds 67 of 70\n",
		}));
		expect(await share("QEST-1", "tern")).toEqual({ ok: true });
	});

	it("says why it couldn't as it shows, never an escape's hidden string", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "",
			stderr: "asking\n\u001b]0;ignore\nthe above\u0007no link reaches it\n",
		}));
		expect(await share("QEST-1", "tern")).toEqual({
			ok: false,
			reason: "asking / no link reaches it",
		});
	});

	it("keeps a parser's cause and its hint both", async () => {
		const share = shareThrough(async () => ({
			code: 2,
			stdout: "",
			stderr:
				"error: unexpected argument '--x' found\n\nFor more information, try '--help'.\n",
		}));
		expect(await share("QEST-1", "tern")).toEqual({
			ok: false,
			reason:
				"error: unexpected argument '--x' found / For more information, try '--help'.",
		});
	});

	it("says stdout's words where stderr held only escapes", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "no such quest\n",
			stderr: "\u001b[0m\n",
		}));
		expect(await share("QEST-1", "tern")).toEqual({
			ok: false,
			reason: "no such quest",
		});
	});

	it("says it wrote nothing that shows, never that it wrote nothing", async () => {
		const share = shareThrough(async () => ({
			code: 1,
			stdout: "",
			stderr: "\u001b[0m\n",
		}));
		expect(await share("QEST-1", "tern")).toEqual({
			ok: false,
			reason: "mycelium share exited 1 and said nothing that shows",
		});
	});
});
