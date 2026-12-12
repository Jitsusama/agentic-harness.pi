/**
 * The host gate's reporter, on the cases a run ended with: it names each
 * that skipped, with its note, and nothing that passed or failed, letting
 * by only a case whose meta names Linux as its own, on a Mac.
 */

import {
	afterEach,
	describe,
	expect,
	it,
	onTestFinished,
	type TestContext,
	vi,
} from "vitest";
import type { TestModule } from "vitest/node";
import EveryCaseRan, { skipsIn, twiceIn } from "./every-case-ran.mts";
import { onlyOnBody, onlyOnNote } from "./only-on.mts";

/** A case as a file ended it: its name, its state, and its note and meta if any. */
interface Case {
	readonly name: string;
	readonly state: string;
	readonly note?: string;
	readonly onlyOn?: string;
	/** Whether it failed once and passed when asked again. */
	readonly twice?: boolean;
}

/** A file whose cases ended as given. */
function file(moduleId: string, cases: readonly Case[]) {
	return {
		moduleId,
		children: {
			*allTests() {
				for (const { name, state, note, onlyOn, twice } of cases)
					yield {
						fullName: name,
						result: () => (note === undefined ? { state } : { state, note }),
						meta: () => (onlyOn === undefined ? {} : { onlyOn }),
						// vitest says nothing of a case that never ran.
						diagnostic: () =>
							state === "skipped" ? undefined : { flaky: twice === true },
					};
			},
		},
	};
}

/** A case only `platform` runs, as it ended skipped on another. */
function onlyOn(name: string, platform: NodeJS.Platform): Case {
	return {
		name,
		state: "skipped",
		note: onlyOnNote(platform, "it reads /proc"),
		onlyOn: platform,
	};
}

describe("skipsIn", () => {
	it("names each skipped case with its file and its note", () => {
		expect(
			skipsIn([
				file("engine.test.ts", [
					{ name: "opens", state: "passed" },
					{ name: "resumes", state: "skipped", note: "No pi built" },
				]),
				file("screens.test.ts", [{ name: "hands off", state: "skipped" }]),
			]).refused,
		).toEqual([
			"engine.test.ts: resumes: No pi built",
			"screens.test.ts: hands off: skipped, saying nothing of why",
		]);
	});

	it("names a file from the root it is given", () => {
		expect(
			skipsIn(
				[
					file("/repo/tests/host/parity/parity.test.ts", [
						{ name: "tool", state: "skipped", note: "No pi built" },
					]),
				],
				"/repo",
			).refused,
		).toEqual(["tests/host/parity/parity.test.ts: tool: No pi built"]);
	});

	it("finds nothing when every case ran", () => {
		expect(
			skipsIn([
				file("parity.test.ts", [
					{ name: "tool", state: "passed" },
					{ name: "abort", state: "failed" },
				]),
			]),
		).toEqual({ refused: [], elsewhere: [] });
	});

	it("lets by a case only Linux runs on a Mac, and refuses it on Linux itself", () => {
		const ran = [file("engine.test.ts", [onlyOn("holds a log", "linux")])];
		const line = `engine.test.ts: holds a log: ${onlyOnNote("linux", "it reads /proc")}`;
		expect(skipsIn(ran, "", "darwin"), "on the Mac").toEqual({
			refused: [],
			elsewhere: [line],
		});
		expect(skipsIn(ran, "", "linux"), "on Linux itself").toEqual({
			refused: [line],
			elsewhere: [],
		});
	});

	it("refuses on Linux a case only another platform runs, since every case must run there", () => {
		const mac = [file("engine.test.ts", [onlyOn("holds a log", "darwin")])];
		expect(skipsIn(mac, "", "linux"), "a Mac's case").toEqual({
			refused: [
				`engine.test.ts: holds a log: ${onlyOnNote("darwin", "it reads /proc")}`,
			],
			elsewhere: [],
		});
		const windows = [file("engine.test.ts", [onlyOn("holds a log", "win32")])];
		expect(skipsIn(windows, "", "linux").elsewhere, "Windows's").toEqual([]);
	});

	it("lets by on a Mac only a case Linux runs, not another platform's", () => {
		const windows = [file("engine.test.ts", [onlyOn("holds a log", "win32")])];
		expect(skipsIn(windows, "", "darwin")).toEqual({
			refused: [
				`engine.test.ts: holds a log: ${onlyOnNote("win32", "it reads /proc")}`,
			],
			elsewhere: [],
		});
	});

	it("refuses a note naming another platform when the meta names none", () => {
		const note = onlyOnNote("linux", "it reads /proc");
		const ran = [
			file("engine.test.ts", [{ name: "resumes", state: "skipped", note }]),
		];
		expect(skipsIn(ran, "", "darwin")).toEqual({
			refused: [`engine.test.ts: resumes: ${note}`],
			elsewhere: [],
		});
	});

	it("refuses a meta naming a platform Node doesn't know", () => {
		const note = "only on never: it can't run anywhere";
		const ran = [
			file("engine.test.ts", [
				{ name: "resumes", state: "skipped", note, onlyOn: "never" },
			]),
		];
		expect(skipsIn(ran, "", "linux")).toEqual({
			refused: [`engine.test.ts: resumes: ${note}`],
			elsewhere: [],
		});
	});
});

// 12 December 2026: one timing case of 248 failed off its head and the
// whole gate ran again, 25 minutes, with three heads standing behind it.
describe("twiceIn", () => {
	it("names each case that passed only when asked again, from the root", () => {
		expect(
			twiceIn(
				[
					file("/repo/tests/host/end-to-end/early-attach.test.ts", [
						{ name: "answers once the screen exists", state: "passed" },
						{ name: "draws a window", state: "passed", twice: true },
					]),
					file("/repo/tests/host/engine/engine.test.ts", [
						{ name: "opens", state: "passed", twice: true },
					]),
				],
				"/repo",
			),
		).toEqual([
			"tests/host/end-to-end/early-attach.test.ts: draws a window",
			"tests/host/engine/engine.test.ts: opens",
		]);
	});

	it("names none where each case passed at its first asking, failed or skipped", () => {
		expect(
			twiceIn([
				file("engine.test.ts", [
					{ name: "opens", state: "passed" },
					{ name: "aborts", state: "failed" },
					{ name: "resumes", state: "skipped", note: "No pi built" },
				]),
			]),
		).toEqual([]);
	});
});

describe("the reporter", () => {
	const exitCode = process.exitCode;
	afterEach(() => {
		process.exitCode = exitCode;
		vi.restoreAllMocks();
	});

	/** The exit code and what it said, after a run on `platform` that ended with `ran`. */
	function report(
		ran: readonly ReturnType<typeof file>[],
		platform: NodeJS.Platform,
	) {
		const said: string[] = [];
		const real = Object.getOwnPropertyDescriptor(process, "platform");
		Object.defineProperty(process, "platform", { value: platform });
		onTestFinished(() => {
			if (real) Object.defineProperty(process, "platform", real);
		});
		vi.spyOn(console, "info").mockImplementation((line: string) =>
			said.push(line),
		);
		vi.spyOn(console, "error").mockImplementation((line: string) =>
			said.push(line),
		);
		process.exitCode = 0;
		new EveryCaseRan().onTestRunEnd(ran as unknown as readonly TestModule[]);
		return { exitCode: process.exitCode, said: said.join("\n") };
	}

	it("fails a run any case skipped in, naming it", () => {
		const { exitCode, said } = report(
			[
				file("engine.test.ts", [
					{ name: "resumes", state: "skipped", note: "No pi built" },
				]),
			],
			"linux",
		);
		expect(exitCode).toBe(1);
		expect(said).toContain("engine.test.ts: resumes: No pi built");
	});

	it("passes a run a case was asked twice in, and says which in one block", () => {
		const { exitCode, said } = report(
			[
				file("early-attach.test.ts", [
					{ name: "draws a window", state: "passed", twice: true },
					{ name: "answers", state: "passed" },
				]),
			],
			"linux",
		);
		expect(exitCode).toBe(0);
		expect(said).toBe(
			"pnpm test:host asked 1 case(s) twice, each passing the second time:\n  early-attach.test.ts: draws a window",
		);
	});

	/** How often the process lane asks a failed case again, with the variable as given. */
	async function retries(required: string | undefined) {
		vi.stubEnv("PI_HOST_REQUIRED", required);
		vi.resetModules();
		onTestFinished(() => {
			vi.unstubAllEnvs();
			vi.resetModules();
		});
		const { default: config } = await import("../../../../vitest.config.ts");
		for (const project of config.test?.projects ?? []) {
			if (typeof project !== "object" || !("test" in project)) continue;
			if (project.test?.name === "process") return project.test.retry;
		}
		return undefined;
	}

	it("is given a second asking to name: where host cases must run, a failed one is asked once more", async () => {
		expect(await retries("1")).toBe(1);
	});

	it("has none to name in an ordinary run, which asks each case once", async () => {
		expect(await retries(undefined)).toBe(0);
	});

	it("says nothing of asking twice where no case was", () => {
		const { said } = report(
			[file("engine.test.ts", [{ name: "opens", state: "passed" }])],
			"linux",
		);
		expect(said).toBe("");
	});

	it("passes a Mac's run whose only skips are Linux's, naming them", () => {
		const { exitCode, said } = report(
			[file("held-logs.test.ts", [onlyOn("holds a log once", "linux")])],
			"darwin",
		);
		expect(exitCode).toBe(0);
		expect(said).toContain("let by 1 only Linux runs");
		expect(said).toContain("held-logs.test.ts: holds a log once");
	});

	it("fails a Linux run whose cases skipped as only a Mac's or a made-up platform's, naming each", () => {
		const made = "only on never: it can't run anywhere";
		const { exitCode, said } = report(
			[
				file("held-logs.test.ts", [
					onlyOn("holds a log once", "darwin"),
					{ name: "resumes", state: "skipped", note: made, onlyOn: "never" },
				]),
			],
			"linux",
		);
		expect(exitCode).toBe(1);
		expect(said).not.toContain("let by");
		expect(said).toContain(
			`2 skipped:\n  held-logs.test.ts: holds a log once: ${onlyOnNote("darwin", "it reads /proc")}\n  held-logs.test.ts: resumes: ${made}`,
		);
	});

	it("fails a run that let one skip by and refused another, naming each", () => {
		const { exitCode, said } = report(
			[
				file("engine.test.ts", [
					onlyOn("holds a log once", "linux"),
					{ name: "resumes", state: "skipped", note: "No pi built" },
				]),
			],
			"darwin",
		);
		expect(exitCode).toBe(1);
		expect(said).toContain("let by 1 only Linux runs");
		expect(said).toContain(
			"1 skipped:\n  engine.test.ts: resumes: No pi built",
		);
	});
});

describe("a case only one platform runs", () => {
	/** What vitest's skip throws to end a case, as the fake's does. */
	class Skipped extends Error {}

	/** What a body did when run: whether `fn` ran, the note it skipped with, and its meta. */
	function ran(body: ReturnType<typeof onlyOnBody>) {
		const meta: Record<string, unknown> = {};
		let skipped: string | undefined;
		const context = {
			task: { meta },
			// vitest's skip throws, so nothing after it in the body runs.
			skip: (note?: string) => {
				skipped = note;
				throw new Skipped(note);
			},
		};
		try {
			body(context as unknown as TestContext);
		} catch (error) {
			if (!(error instanceof Skipped)) throw error;
		}
		return { skipped, meta };
	}

	it("runs its own body on its platform", () => {
		const fn = vi.fn();
		ran(onlyOnBody("linux", "it reads /proc", fn, "linux"));
		expect(fn).toHaveBeenCalledOnce();
	});

	it("skips elsewhere, naming its platform in its note and its meta", () => {
		const fn = vi.fn();
		const { skipped, meta } = ran(
			onlyOnBody("linux", "it reads /proc", fn, "darwin"),
		);
		expect(fn).not.toHaveBeenCalled();
		expect(skipped).toBe("only on linux: it reads /proc");
		expect(meta).toEqual({ onlyOn: "linux", skippedOn: "darwin" });
	});
});
