/**
 * Handing a pi's window to what its holder starts next: who may, how the
 * holder is told, and how the pi goes quiet so its last frame stays.
 */
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	utimesSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	goQuiet,
	handingOf,
	nameRestart,
	restartAfterUnaskedQuit,
	tellHolder,
	untellHolder,
	whyWriting,
} from "../../../../lib/internal/session/hand-over.ts";
import { PARKED_EXIT } from "../../../../lib/internal/session/park.ts";

const dirs: string[] = [];

afterEach(() => {
	for (const dir of dirs.splice(0))
		rmSync(dir, { recursive: true, force: true });
	vi.restoreAllMocks();
});

/** A holder running the pi `pid` itself, and its files' variables. */
function holderFor(pid: number) {
	const dir = mkdtempSync(join(tmpdir(), "hand-over-"));
	dirs.push(dir);
	writeFileSync(join(dir, "s.json"), JSON.stringify({ pid }));
	const wake = join(dir, "s.wake");
	const again = join(dir, "s.again");
	return {
		files: { wake, again },
		env: { MYCELIUM_WAKE: wake, MYCELIUM_AGAIN: again },
	};
}

const log = "/home/someone/.pi/sessions/s.jsonl";

describe("whether a pi may hand its window over", () => {
	it("may, run by its holder itself with a log, naming where it tells it", () => {
		const holder = holderFor(4242);

		expect(
			handingOf({
				env: holder.env,
				pid: 4242,
				args: ["--session", log],
				sessionFile: log,
			}),
		).toEqual({ files: holder.files, sessionFile: log });
	});

	it("names where it says the run parked, when its holder names a file", () => {
		const holder = holderFor(4242);
		const parked = join(dirname(holder.files.wake), "s.parked");

		expect(
			handingOf({
				env: { ...holder.env, MYCELIUM_PARKED: parked },
				pid: 4242,
				args: [],
				sessionFile: log,
			})?.files,
		).toEqual({ ...holder.files, parked });
	});

	it("may not when its holder runs some other process", () => {
		const holder = holderFor(4242);

		expect(
			handingOf({ env: holder.env, pid: 4243, args: [], sessionFile: log }),
		).toBeUndefined();
	});

	it("may not with no holder's files to tell", () => {
		expect(
			handingOf({ env: {}, pid: 4242, args: [], sessionFile: log }),
		).toBeUndefined();
	});

	it("may not before it has a log", () => {
		const holder = holderFor(4242);

		expect(
			handingOf({
				env: holder.env,
				pid: 4242,
				args: [],
				sessionFile: undefined,
			}),
		).toBeUndefined();
	});

	it("may not with a flag plain pi would drop falling back", () => {
		const holder = holderFor(4242);

		expect(
			handingOf({
				env: holder.env,
				pid: 4242,
				args: ["--offline"],
				sessionFile: log,
			}),
		).toBeUndefined();
	});
});

describe("telling the holder what starts next", () => {
	it("names the command and writes the wake", () => {
		const { files } = holderFor(4242);

		expect(
			tellHolder(files, ["pi", "--session", log], { view: true }),
			"the holder is told",
		).toEqual({ told: true });

		expect(JSON.parse(readFileSync(files.again, "utf8"))).toEqual([
			"pi",
			"--session",
			log,
		]);
		expect(JSON.parse(readFileSync(files.wake, "utf8"))).toEqual({
			view: true,
		});
	});

	it("leaves no wake when the command can't be written", () => {
		const { files } = holderFor(4242);
		mkdirSync(files.again);

		expect(
			tellHolder(files, ["pi"], { view: true }),
			"a command it couldn't write tells nothing, saying why",
		).toEqual({
			told: false,
			why: expect.stringMatching(/EISDIR.*s\.again/),
		});

		expect(existsSync(files.wake), "no wake").toBe(false);
	});

	it("takes the command back when the wake can't be written", () => {
		const { files } = holderFor(4242);
		mkdirSync(files.wake);

		expect(
			tellHolder(files, ["pi"], { view: true }),
			"a wake it couldn't write tells nothing, saying why",
		).toEqual({
			told: false,
			why: expect.stringMatching(/EISDIR.*s\.wake/),
		});

		expect(existsSync(files.again), "the command it wrote is gone").toBe(false);
	});

	it("takes back what it told, leaving its holder nothing to start", () => {
		const { files } = holderFor(4242);
		expect(tellHolder(files, ["pi"], { view: true })).toEqual({ told: true });
		expect(existsSync(files.again), "told first").toBe(true);

		untellHolder(files);

		expect(existsSync(files.again), "no command").toBe(false);
		expect(existsSync(files.wake), "no wake").toBe(false);
	});

	it("says the run parked once its holder is told, and takes it back with the rest", () => {
		const { files } = holderFor(4242);
		const parked = join(dirname(files.wake), "s.parked");
		const naming = { ...files, parked };

		expect(tellHolder(naming, ["pi"], { view: true })).toEqual({ told: true });
		expect(readFileSync(parked, "utf8"), "told, it parked").toBe("");

		untellHolder(naming);

		expect(existsSync(parked), "called off, it hasn't parked").toBe(false);
	});

	it("says nothing parked when the wake can't be written, taking back a mark left from before", () => {
		const { files } = holderFor(4242);
		const parked = join(dirname(files.wake), "s.parked");
		writeFileSync(parked, "");
		mkdirSync(files.wake);

		expect(tellHolder({ ...files, parked }, ["pi"], { view: true })).toEqual({
			told: false,
			why: expect.stringMatching(/EISDIR/),
		});
		expect(existsSync(parked), "untold, it hasn't parked").toBe(false);
	});

	it("takes back what it can when one file won't go", () => {
		const { files } = holderFor(4242);
		mkdirSync(files.again);
		writeFileSync(files.wake, "{}");

		expect(() => untellHolder(files), "a folder it can't remove").not.toThrow();
		expect(existsSync(files.wake), "the wake still goes").toBe(false);
	});
});

describe("naming the restart of a pi that quit unasked", () => {
	it("names the command alone: no wake, and no park", () => {
		const { files } = holderFor(4242);
		const parked = join(dirname(files.wake), "s.parked");

		expect(
			nameRestart({ ...files, parked }, ["pi", "--session", log]),
			"the holder is told",
		).toEqual({ told: true });

		expect(
			JSON.parse(readFileSync(files.again, "utf8")),
			"the session's own command",
		).toEqual(["pi", "--session", log]);
		expect(existsSync(files.wake), "no wake").toBe(false);
		expect(existsSync(parked), "no park").toBe(false);
	});

	it("says why when the command can't be written", () => {
		const { files } = holderFor(4242);
		mkdirSync(files.again);

		expect(
			nameRestart(files, ["pi"]),
			"a command it couldn't write tells nothing, saying why",
		).toEqual({
			told: false,
			why: expect.stringMatching(/EISDIR.*s\.again/),
		});
	});
});

describe("bringing back a pi that quit unasked", () => {
	/** A holder's files and a log on disk, for a pi started `startedAtMs`. */
	function quitting(args: readonly string[] = []) {
		const { files } = holderFor(4242);
		const written = join(dirname(files.again), "s.jsonl");
		writeFileSync(written, "");
		return {
			files,
			quit: {
				args,
				session: "s",
				sessionFile: written,
				env: {},
				startedAtMs: Date.now(),
			},
		};
	}

	/** Dates `path` an hour back, as a file left from before this pi. */
	function leftFromBefore(path: string): void {
		const hourAgo = new Date(Date.now() - 3_600_000);
		utimesSync(path, hourAgo, hourAgo);
	}

	it("names its own session's command once its log is written", () => {
		const { files, quit } = quitting();
		writeFileSync(files.again, JSON.stringify(["pi", "--old"]));
		leftFromBefore(files.again);

		expect(restartAfterUnaskedQuit(files, quit)).toBeUndefined();

		expect(JSON.parse(readFileSync(files.again, "utf8"))).toEqual(
			expect.arrayContaining([quit.sessionFile]),
		);
	});

	it("refuses flags the restart would drop, taking an older command away", () => {
		const { files, quit } = quitting(["--offline"]);
		writeFileSync(files.again, JSON.stringify(["pi", "--old"]));
		leftFromBefore(files.again);

		expect(restartAfterUnaskedQuit(files, quit)).toMatch(/--offline/);

		expect(existsSync(files.again), "no older command").toBe(false);
	});

	it("refuses a log not yet written, naming nothing", () => {
		const { files, quit } = quitting();
		rmSync(quit.sessionFile);

		expect(restartAfterUnaskedQuit(files, quit)).toMatch(/log isn't written/);

		expect(existsSync(files.again), "nothing named").toBe(false);
	});

	it("refuses with no log at all", () => {
		const { files, quit } = quitting();

		expect(
			restartAfterUnaskedQuit(files, { ...quit, sessionFile: undefined }),
		).toMatch(/no log/);
	});

	it("leaves a command another path wrote since this pi started", () => {
		const { files, quit } = quitting(["--offline"]);
		// Started a second back, a margin over the file system's clock.
		const startedAtMs = Date.now() - 1000;
		const handedOver = JSON.stringify(["pi-view", "--join"]);
		writeFileSync(files.again, handedOver);

		expect(
			restartAfterUnaskedQuit(files, { ...quit, startedAtMs }),
		).toBeUndefined();

		expect(readFileSync(files.again, "utf8"), "its word stands").toBe(
			handedOver,
		);
	});
});

describe("writing a holder's file", () => {
	it("names the file when the error doesn't", () => {
		expect(
			whyWriting(
				"/run/held/s.again",
				new Error("ENOSPC: no space left on device, write"),
			),
		).toBe("ENOSPC: no space left on device, write, to /run/held/s.again");
		expect(
			whyWriting(
				"/run/held/s.again",
				new Error("EISDIR: open '/run/held/s.again'"),
			),
			"one that names it already is left as it is",
		).toBe("EISDIR: open '/run/held/s.again'");
		expect(
			whyWriting(
				"/run/held/s.again",
				new Error("/run/held/.writing is a link or no folder."),
			),
			"a sentence's full stop goes before the file is named",
		).toBe("/run/held/.writing is a link or no folder, to /run/held/s.again");
	});

	it("never ends in a full stop, so its caller ends the sentence once", () => {
		expect(
			whyWriting(
				"/run/held/s.wake",
				new Error("/run/held/s.wake is a link or no file."),
			),
			"a sentence that names the file loses its full stop too",
		).toBe("/run/held/s.wake is a link or no file");
		expect(
			whyWriting("/run/held/s.wake", "the disk is full"),
			"a thrown string ends bare after the file",
		).toBe("the disk is full, to /run/held/s.wake");
	});
});

describe("going quiet", () => {
	it("writes nothing, reads no keys, keeps the terminal raw and ends as a park", async () => {
		const out = process.stdout.write;
		const err = process.stderr.write;
		const raw = process.stdin.setRawMode;
		const tty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
		const code = process.exitCode;
		const before = process.listeners("exit");
		const drawn = vi.fn(() => true);
		const cooked = vi.fn(() => process.stdin);
		const pause = vi
			.spyOn(process.stdin, "pause")
			.mockReturnValue(process.stdin);
		// Stand-ins for the terminal pi draws on, so what reaches it shows.
		process.stdout.write = drawn;
		process.stderr.write = drawn;
		Object.defineProperty(process.stdin, "isTTY", {
			value: true,
			configurable: true,
		});
		process.stdin.setRawMode = cooked;
		try {
			goQuiet();
			const flushed = new Promise<void>((resolve) => {
				process.stdout.write("a frame", () => resolve());
			});
			process.stderr.write("a resume hint");
			process.stdin.setRawMode(false);

			expect(drawn, "nothing reaches the terminal").not.toHaveBeenCalled();
			await expect(flushed, "a write's callback still runs").resolves.toBe(
				undefined,
			);
			expect(cooked, "the terminal stays raw").not.toHaveBeenCalled();
			expect(pause, "no key is read").toHaveBeenCalledOnce();
			const added = process
				.listeners("exit")
				.filter((one) => !before.includes(one));
			expect(added, "one exit listener sets the code").toHaveLength(1);
			(added[0] as () => void)();
			expect(process.exitCode, "it ends as a park").toBe(PARKED_EXIT);
		} finally {
			for (const one of process.listeners("exit"))
				if (!before.includes(one)) process.off("exit", one);
			process.stdout.write = out;
			process.stderr.write = err;
			process.stdin.setRawMode = raw;
			if (tty === undefined) Reflect.deleteProperty(process.stdin, "isTTY");
			else Object.defineProperty(process.stdin, "isTTY", tty);
			process.exitCode = code;
		}
	});

	it("draws and reads again once undone, for a close that failed after it", () => {
		const code = process.exitCode;
		const out = process.stdout.write;
		const err = process.stderr.write;
		const raw = process.stdin.setRawMode;
		const tty = Object.getOwnPropertyDescriptor(process.stdin, "isTTY");
		const before = process.listeners("exit");
		const drawn = vi.fn(() => true);
		const cooked = vi.fn(() => process.stdin);
		vi.spyOn(process.stdin, "pause").mockReturnValue(process.stdin);
		const resume = vi
			.spyOn(process.stdin, "resume")
			.mockReturnValue(process.stdin);
		process.stdout.write = drawn;
		process.stderr.write = drawn;
		Object.defineProperty(process.stdin, "isTTY", {
			value: true,
			configurable: true,
		});
		process.stdin.setRawMode = cooked;
		try {
			goQuiet()();
			process.stdout.write("a frame");
			process.stderr.write("a notice");
			process.stdin.setRawMode(false);

			expect(drawn, "both reach the terminal").toHaveBeenCalledTimes(2);
			expect(cooked, "the terminal is pi's to set again").toHaveBeenCalled();
			expect(resume, "keys are read again").toHaveBeenCalledOnce();
			expect(
				process.listeners("exit").filter((one) => !before.includes(one)),
				"it no longer ends as a park",
			).toEqual([]);
		} finally {
			vi.restoreAllMocks();
			for (const one of process.listeners("exit"))
				if (!before.includes(one)) process.off("exit", one);
			process.stdout.write = out;
			process.stderr.write = err;
			process.stdin.setRawMode = raw;
			if (tty === undefined) Reflect.deleteProperty(process.stdin, "isTTY");
			else Object.defineProperty(process.stdin, "isTTY", tty);
			process.exitCode = code;
		}
	});
});
