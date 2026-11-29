/** Persistent screens: one per conversation, quitting closes only its own, viewers come and go. */
import { describe, expect, it, vi } from "vitest";
import type { EngineScreens } from "../../../host/engine/index.ts";
import type {
	HostedMode,
	HostedModeOptions,
} from "../../../host/screen/hosted-mode.ts";
import { type HostedView, hostScreens } from "../../../host/screen/screens.ts";
import type { StartupAsker } from "../../../host/screen/startup-ask.ts";
import {
	ambientSession,
	withSession,
} from "../../../lib/core/session/index.ts";
import type { ViewerTerminal } from "../../../lib/core/viewer/terminal.ts";
import { DOCK_NAME } from "../../../lib/ui/gate/screen-gates.ts";
import { keepOnScreen } from "../../../lib/ui/screen-slot.ts";

/** A stand-in for pi's hosted InteractiveMode: it starts, then runs until it quits. */
class FakeMode implements HostedMode {
	readonly ui = { requestRender: vi.fn() };
	/** Set to hold startup until a test lets it finish, or fail it. */
	static startup: Promise<void> = Promise.resolve();
	startedIn: string | undefined;
	ranIn: string | undefined;
	private finish: (() => void) | undefined;
	private fail: ((error: unknown) => void) | undefined;

	readonly runtime: unknown;
	readonly options: HostedModeOptions;

	constructor(runtime: unknown, options: HostedModeOptions) {
		this.runtime = runtime;
		this.options = options;
	}

	init(): Promise<void> {
		this.startedIn = ambientSession();
		return FakeMode.startup;
	}

	run(): Promise<void> {
		this.ranIn = ambientSession();
		return new Promise((resolve, reject) => {
			this.finish = resolve;
			this.fail = reject;
		});
	}

	/** What pi's quit does in a hosted screen: stop, tell the host, end run. */
	readonly shutdown = vi.fn(async () => {
		await this.options.hosted.onExit(0);
		this.finish?.();
	});

	crash(error: unknown): void {
		this.fail?.(error);
	}

	/** The sessions pi's /reload ran under, one for each reload. */
	readonly reloadedIn: (string | undefined)[] = [];
	async handleReloadCommand(): Promise<void> {
		this.reloadedIn.push(ambientSession());
	}

	/** What pi's screen showed as errors, and the session each was shown under. */
	readonly errors: { message: string; in: string | undefined }[] = [];
	showError(message: string): void {
		this.errors.push({ message, in: ambientSession() });
	}
}

/** A stand-in for pi's startup selector: each question waits until the test answers it. */
function asker() {
	const asked: {
		readonly terminal: ViewerTerminal;
		readonly title: string;
		readonly labels: readonly string[];
		readonly pick: (label: string | undefined) => void;
		readonly repaint: ReturnType<typeof vi.fn>;
		readonly cancel: ReturnType<typeof vi.fn>;
	}[] = [];
	const ask: StartupAsker = (terminal, title, labels) => {
		let pick: (label: string | undefined) => void = () => undefined;
		const answer = new Promise<string | undefined>((done) => {
			pick = done;
		});
		const repaint = vi.fn();
		const cancel = vi.fn(() => pick(undefined));
		asked.push({ terminal, title, labels, pick, repaint, cancel });
		return { answer, repaint, cancel };
	};
	return { ask, asked };
}

function host(
	ask?: StartupAsker,
	closed?: (sessionId: string, closed: boolean) => void,
) {
	const modes = new Map<unknown, FakeMode>();
	const report = vi.fn();
	const screens = hostScreens({
		...(closed ? { closed } : {}),
		create: (runtime, options) => {
			const mode = new FakeMode(runtime, options);
			modes.set(runtime, mode);
			return mode;
		},
		report,
		...(ask ? { ask } : {}),
	});
	const closes: [string, string][] = [];
	function view(
		sessionId: string,
		runtime: unknown = { sessionId },
	): HostedView {
		return {
			sessionId,
			runtime,
			close: async (why) => {
				closes.push([sessionId, why]);
				await screens.screens.closed(sessionId);
			},
		};
	}
	function mode(runtime: unknown): FakeMode {
		const found = modes.get(runtime);
		if (!found) throw new Error("no screen was built over that runtime");
		return found;
	}
	return { ...screens, report, closes, view, mode };
}

function sink() {
	return {
		write: vi.fn(),
		disconnect: vi.fn(),
		edit: vi.fn(),
		suspend: vi.fn(),
	};
}

function attach(sessionId: string, rows = 40, columns = 120) {
	return { v: 1, id: "r1", op: "attach", sessionId, rows, columns } as const;
}

describe("hosted screens", () => {
	it("runs a screen in its conversation before anyone watches, and viewers join it", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);
		const mode = screens.mode(a.runtime);
		expect(mode.startedIn, "the screen starts under its own session").toBe("a");
		expect(mode.ranIn, "the screen runs under its own session").toBe("a");
		const one = sink();
		screens.viewer.attach(attach("a"), one);
		expect(mode.ui.requestRender).toHaveBeenCalledWith(true);
		mode.options.terminal.write("hello");
		expect(one.write).toHaveBeenCalledWith("hello");
	});

	it("says what each screen's start took, having started it under its own session", async () => {
		const said: string[] = [];
		const modes: FakeMode[] = [];
		const screens = hostScreens({
			create: (runtime, options) => {
				const made = new FakeMode(runtime, options);
				modes.push(made);
				return made;
			},
			report: vi.fn(),
			said: (line) => said.push(line),
		});
		await screens.screens.opened({
			sessionId: "a",
			runtime: {},
			close: async () => undefined,
		});
		expect(modes[0]?.startedIn).toBe("a");
		expect(said).toEqual([
			expect.stringMatching(/^Screen started in \d+\.\d s \(colours /),
		]);
	});

	it("says a start's profile after its start line, the profile running the start", async () => {
		const PROFILED = "Screen start profiled: the thread's time went to pi";
		const said: string[] = [];
		const modes: FakeMode[] = [];
		const inside: (string | undefined)[] = [];
		let profiled = 0;
		const screens = hostScreens({
			create: (runtime, options) => {
				const made = new FakeMode(runtime, options);
				modes.push(made);
				return made;
			},
			report: vi.fn(),
			said: (line) => said.push(line),
			profile: async (start, sayProfile) => {
				profiled += 1;
				await start();
				// What the start did, read before the profile's start returns.
				inside.push(modes.at(-1)?.startedIn, said.at(-1));
				if (profiled === 1) sayProfile(PROFILED);
				return { done: Promise.resolve() };
			},
		});
		const open = (sessionId: string) =>
			screens.screens.opened({
				sessionId,
				runtime: {},
				close: async () => undefined,
			});
		await open("a");
		await open("b");
		expect(modes.map((mode) => mode.startedIn)).toEqual(["a", "b"]);
		expect(inside).toEqual([
			"a",
			expect.stringMatching(/^Screen started in /),
			"b",
			expect.stringMatching(/^Screen started in /),
		]);
		expect(said).toEqual([
			expect.stringMatching(/^Screen started in /),
			PROFILED,
			expect.stringMatching(/^Screen started in /),
		]);
	});

	it("starts a screen whose start line can't be said, reporting why", async () => {
		const report = vi.fn();
		const screens = hostScreens({
			create: (runtime, options) => new FakeMode(runtime, options),
			report,
			said: () => {
				throw new Error("the journal is gone");
			},
		});
		await screens.screens.opened({
			sessionId: "a",
			runtime: {},
			close: async () => undefined,
		});
		expect(report).toHaveBeenCalledWith(new Error("the journal is gone"));
		expect(screens.viewed("a"), "the screen is not viewed").toBe(false);
		expect(screens.viewer.attach(attach("a"), sink())).toBeDefined();
	});

	it("says a conversation is viewed only while a viewer is on its screen", async () => {
		const screens = host();
		await screens.screens.opened(screens.view("a"));
		await screens.screens.opened(screens.view("b"));
		expect(screens.viewed("a"), "before anyone joins").toBe(false);
		const joined = screens.viewer.attach(attach("a"), sink());
		expect(screens.viewed("a"), "with a viewer on it").toBe(true);
		expect(screens.viewed("b"), "its sibling, unwatched").toBe(false);
		expect(screens.viewed("none"), "a conversation with no screen").toBe(false);
		joined.detach();
		expect(screens.viewed("a"), "once its viewer has left").toBe(false);
	});

	it("hands the screen what pi said as the conversation started, as pi's CLI does", async () => {
		const screens = host();
		const failed = {
			type: "error",
			message: 'Failed to load extension "/x/index.ts": boom',
		} as const;
		const said = screens.view("a", {
			diagnostics: [failed, { type: "loud" }, "noise"],
		});
		const quiet = screens.view("b");
		await screens.screens.opened(said);
		await screens.screens.opened(quiet);
		expect(screens.mode(said.runtime).options.startupDiagnostics).toEqual([
			failed,
		]);
		expect(screens.mode(quiet.runtime).options.startupDiagnostics).toEqual([]);
	});

	// A window that follows a rolled conversation onto its fresh child
	// redraws the whole screen as it joins, wiping the line the old child
	// sent before it went; a notice in the chat is drawn again for it.
	it("shows a conversation's notice in its chat, still drawn for a window that joins after", async () => {
		const notice = "Moved onto new host code, aaa to bbb.";
		let shown: HostedModeOptions | undefined;
		const screens = hostScreens({
			create: (runtime, options) => {
				shown = options;
				const mode = new FakeMode(runtime, options);
				// As pi's chat: what it was told as it started, drawn whole at each repaint.
				Object.assign(mode.ui, {
					repaintForNewTerminal: () =>
						options.terminal.write(
							`\x1b[2J${options.startupDiagnostics.map(({ message }) => message).join("\r\n")}`,
						),
				});
				return mode;
			},
			report: vi.fn(),
		});
		await screens.screens.opened({
			sessionId: "a",
			runtime: {},
			notice,
			close: async () => undefined,
		});
		expect(shown?.startupDiagnostics).toEqual([
			{ type: "info", message: notice },
		]);
		const rejoined = sink();
		screens.viewer.attach(attach("a"), rejoined);
		const drawn: string[] = rejoined.write.mock.calls.map(([data]) =>
			String(data),
		);
		const cleared = drawn
			.map((data) => data.includes("\x1b[2J"))
			.lastIndexOf(true);
		expect(cleared, "the join's redraw").toBeGreaterThanOrEqual(0);
		expect(
			drawn[cleared],
			"the notice, drawn after the redraw clears",
		).toContain(notice);
	});

	it("sends a viewer that joins the screen's images, where pi's renderer can", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);
		const mode = screens.mode(a.runtime);
		const repaintForNewTerminal = vi.fn();
		Object.assign(mode.ui, { repaintForNewTerminal });

		screens.viewer.attach(attach("a"), sink());

		expect(repaintForNewTerminal).toHaveBeenCalledOnce();
		expect(
			mode.ui.requestRender,
			"a forced render alone would place images the viewer never got",
		).not.toHaveBeenCalled();
	});

	it("hands pi's Ctrl+G and Ctrl+Z to the viewer that pressed them", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);
		const { options } = screens.mode(a.runtime);
		options.terminal.start(
			() => {},
			() => {},
		);
		const pressing = sink();
		const attached = screens.viewer.attach(
			{ ...attach("a"), features: ["edit", "suspend"] },
			pressing,
		);
		attached.input("g");

		const edit = options.hosted.editText("draft");
		expect(pressing.edit).toHaveBeenCalledWith("1", "draft");
		attached.edited?.("1", "edited\n");
		await expect(edit).resolves.toEqual({
			status: "complete",
			content: "edited",
		});
		attached.input("z");

		expect(
			options.hosted.suspend(),
			"a viewer that can suspend takes pi's Ctrl+Z",
		).toBe(true);
		expect(pressing.suspend).toHaveBeenCalledOnce();
	});

	it("has started its screen before the engine sends the first words", async () => {
		const screens = host();
		let started: () => void = () => undefined;
		FakeMode.startup = new Promise((done) => {
			started = done;
		});
		try {
			let opened = false;
			const opening = Promise.resolve(
				screens.screens.opened(screens.view("a")),
			).then(() => {
				opened = true;
			});
			await Promise.resolve();
			expect(opened, "opened waits for the screen's startup").toBe(false);
			started();
			await opening;
			expect(opened, "opened settles once the screen has started").toBe(true);
		} finally {
			FakeMode.startup = Promise.resolve();
		}
	});

	it("tells the engine when pi says something waits on the person, even as the screen starts", async () => {
		const screens = host();
		let started: () => void = () => undefined;
		FakeMode.startup = new Promise((done) => {
			started = done;
		});
		try {
			const asking = vi.fn();
			const a = screens.view("a");
			const opening = screens.screens.opened(a, { asking });
			const { terminal } = screens.mode(a.runtime).options;

			terminal.setProgramStatus({ state: "working" });
			expect(asking, "working waits on nobody").not.toHaveBeenCalled();
			terminal.setProgramStatus({
				state: "blocked",
				kind: "question",
				message: "Go on?",
			});
			expect(asking).toHaveBeenCalledOnce();

			started();
			await opening;
			terminal.setProgramStatus({
				state: "blocked",
				kind: "auth",
				message: "Log in",
			});
			expect(asking, "each dialog says so").toHaveBeenCalledTimes(2);
		} finally {
			FakeMode.startup = Promise.resolve();
		}
	});

	it("shows what failed after an early answer on its screen, under its conversation", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);

		screens.screens.failed("a", "No model selected");
		screens.screens.failed("gone", "nobody to show");

		expect(screens.mode(a.runtime).errors).toEqual([
			{ message: "No model selected", in: "a" },
		]);
	});

	it("a screen that fails to start fails the open and keeps no screen", async () => {
		const screens = host();
		const failure = new Error("no theme");
		FakeMode.startup = Promise.reject(failure);
		try {
			await expect(
				Promise.resolve(screens.screens.opened(screens.view("a"))),
			).rejects.toBe(failure);
			expect(screens.ids()).toEqual([]);
			expect(screens.closes, "the engine fails the open itself").toEqual([]);
		} finally {
			FakeMode.startup = Promise.resolve();
		}
	});

	it("quitting one screen closes only its conversation and lets its viewers go", async () => {
		const screens = host();
		const a = screens.view("a");
		const b = screens.view("b");
		await screens.screens.opened(a);
		await screens.screens.opened(b);
		const watching = sink();
		const sibling = sink();
		screens.viewer.attach(attach("a"), watching);
		screens.viewer.attach(attach("b"), sibling);
		await screens.mode(a.runtime).shutdown();
		expect(screens.closes).toEqual([["a", "quit"]]);
		expect(screens.ids()).toEqual(["b"]);
		expect(watching.disconnect).toHaveBeenCalledWith("Conversation closed");
		expect(sibling.disconnect).not.toHaveBeenCalled();
		expect(screens.mode(a.runtime).shutdown).toHaveBeenCalledTimes(1);
	});

	it("tells its viewers a release apart from a close, so a window starts plain pi only on a release", async () => {
		const screens = host();
		await screens.screens.opened(screens.view("a"));
		await screens.screens.opened(screens.view("b"));
		const released = sink();
		const closed = sink();
		screens.viewer.attach(attach("a"), released);
		screens.viewer.attach(attach("b"), closed);

		await screens.screens.closed("a", "released, asked by the cutover");
		await screens.screens.closed("b", "closed, asked by the launcher");

		expect(released.disconnect).toHaveBeenCalledWith("Conversation released");
		expect(closed.disconnect).toHaveBeenCalledWith("Conversation closed");
	});

	it("a conversation closed from elsewhere stops its screen without closing it again", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);
		await screens.screens.closed("a");
		expect(screens.mode(a.runtime).shutdown).toHaveBeenCalledTimes(1);
		expect(screens.closes).toEqual([]);
		expect(() => screens.viewer.attach(attach("a"), sink())).toThrow(
			"Conversation has no screen: a",
		);
	});

	it("a screen that fails closes its conversation and says why", async () => {
		const screens = host();
		const a = screens.view("a");
		await screens.screens.opened(a);
		const failure = new Error("renderer broke");
		screens.mode(a.runtime).crash(failure);
		await vi.waitFor(() => expect(screens.closes).toHaveLength(1));
		expect(screens.closes).toEqual([["a", "screen ended with 1"]]);
		expect(screens.report).toHaveBeenCalledWith(failure);
	});

	it("follows a rebound conversation to its new id, keeping its viewers", async () => {
		const screens = host();
		const runtime = { shared: true };
		await screens.screens.opened(screens.view("a", runtime));
		const watching = sink();
		screens.viewer.attach(attach("a"), watching);
		await screens.screens.rebound(screens.view("c", runtime), "a");
		expect(screens.ids()).toEqual(["c"]);
		expect(screens.mode(runtime).options.terminal.sessionId).toBe("c");
		expect(() => screens.viewer.attach(attach("a"), sink())).toThrow(
			"Conversation has no screen: a",
		);
		screens.viewer.attach(attach("c"), sink());
		expect(watching.disconnect).not.toHaveBeenCalled();
		await screens.mode(runtime).shutdown();
		expect(screens.closes).toEqual([["c", "quit"]]);
	});

	it("says a conversation's last window was closed by its id, through the viewers' own bridge", async () => {
		const closed = vi.fn();
		const screens = host(undefined, closed);
		const runtime = { shared: true };
		await screens.screens.opened(screens.view("a", runtime));
		const one = screens.viewer.attach(attach("a"), sink());
		one.leave?.("closed");
		one.detach();
		expect(closed.mock.calls).toEqual([
			["a", false],
			["a", true],
		]);
		await screens.screens.rebound(screens.view("c", runtime), "a");
		screens.viewer.attach(attach("c"), sink());
		expect(closed.mock.calls.at(-1), "under the id it now has").toEqual([
			"c",
			false,
		]);
	});

	it("asks whether to trust a folder on the conversation's terminal, which viewers join and its screen keeps", async () => {
		const { ask, asked } = asker();
		const screens = host(ask);
		const answer = screens.screens.askProjectTrust?.(
			"a",
			"/project",
			"Trust project folder?",
			["Trust", "Don't trust"],
		);
		const [question] = asked;
		expect(question?.title).toBe("Trust project folder?");
		expect(question?.labels).toEqual(["Trust", "Don't trust"]);
		const watching = sink();
		screens.viewer.attach(attach("a"), watching);
		expect(
			question?.repaint,
			"a viewer joining sees the question",
		).toHaveBeenCalled();

		question?.pick("Trust");
		await expect(answer).resolves.toBe("Trust");
		const a = screens.view("a");
		await screens.screens.opened(a);

		const mode = screens.mode(a.runtime);
		expect(mode.options.terminal).toBe(question?.terminal);
		expect(
			watching.disconnect,
			"its viewer stays for the screen",
		).not.toHaveBeenCalled();
		screens.viewer.attach(attach("a"), sink());
		expect(mode.ui.requestRender).toHaveBeenCalledWith(true);
	});

	it("a conversation closed while it asks settles the question unanswered and lets its viewers go", async () => {
		const { ask, asked } = asker();
		const screens = host(ask);
		const answer = screens.screens.askProjectTrust?.("a", "/p", "Trust?", [
			"Trust",
		]);
		const watching = sink();
		screens.viewer.attach(attach("a"), watching);

		await screens.screens.closed("a");

		await expect(answer).resolves.toBeUndefined();
		expect(asked[0]?.cancel).toHaveBeenCalledOnce();
		expect(watching.disconnect).toHaveBeenCalledWith("Conversation closed");
		expect(() => screens.viewer.attach(attach("a"), sink())).toThrow(
			"Conversation has no screen: a",
		);
	});

	it("asks nothing without an asker, and one question at a time on the same terminal", async () => {
		expect(host().screens.askProjectTrust).toBeUndefined();
		const { ask, asked } = asker();
		const screens = host(ask);
		const first = screens.screens.askProjectTrust?.("a", "/p", "Trust?", [
			"Trust",
		]);
		await expect(
			screens.screens.askProjectTrust?.("a", "/p", "Sure?", ["Yes", "No"]),
		).rejects.toThrow("Conversation is already asking: a");

		asked[0]?.pick("Trust");
		await first;
		const second = screens.screens.askProjectTrust?.("a", "/p", "Sure?", [
			"Yes",
			"No",
		]);
		expect(asked[1]?.terminal, "the next question shares the terminal").toBe(
			asked[0]?.terminal,
		);
		asked[1]?.pick("Yes");
		await expect(second).resolves.toBe("Yes");

		await screens.screens.opened(screens.view("a"));
		await expect(
			screens.screens.askProjectTrust?.("a", "/p", "Trust?", ["Trust"]),
		).rejects.toThrow("Conversation already has a screen: a");
	});

	it("refuses a rebind onto another runtime and a second screen for one id", async () => {
		const screens = host();
		await screens.screens.opened(screens.view("a"));
		expect(() => screens.screens.rebound(screens.view("c"), "a")).toThrow(
			"Conversation a was rebound onto another runtime",
		);
		await expect(
			Promise.resolve(screens.screens.opened(screens.view("a"))),
		).rejects.toThrow("Conversation already has a screen: a");
		expect(screens.ids()).toEqual(["a"]);
	});

	it("reloads a conversation through its own screen's /reload, under its session", async () => {
		const screens = host();
		const a = screens.view("a");
		const b = screens.view("b");
		await screens.screens.opened(a);
		await screens.screens.opened(b);

		await screens.screens.reload("a");

		expect(
			screens.mode(a.runtime).reloadedIn,
			"A's pi reloads once, as A",
		).toEqual(["a"]);
		expect(screens.mode(b.runtime).reloadedIn, "B is left alone").toEqual([]);
		await expect(
			screens.screens.reload("z"),
			"a conversation with no screen is refused",
		).rejects.toThrow("Conversation has no screen: z");
	});
});

describe("the host's pi screen", () => {
	it("is what the engine takes as its screens", () => {
		// Typechecked: the engine's own contract, so the two can't drift apart
		// before the host wires one into the other.
		const screens: EngineScreens = host().screens;
		expect(screens.opened, "the screens answer the engine's opened").toBeTypeOf(
			"function",
		);
	});
});

describe("resting screens", () => {
	// A screen as pi has it at rest: its empty editor focused, nothing over
	// it and nothing running; each case then changes one thing.
	async function resting() {
		const screens = host();
		const session = {
			isStreaming: false,
			isCompacting: false,
			isBashRunning: false,
			pendingMessageCount: 0,
		};
		const view = screens.view("a", { sessionId: "a", session });
		await screens.screens.opened(view);
		const mode = screens.mode(view.runtime);
		const editor = { text: "", getText: () => editor.text };
		const ui: { focused: unknown; overlay: boolean } = {
			focused: editor,
			overlay: false,
		};
		// The screen's own renderer answers from `ui`, which each case changes.
		Object.assign(mode.ui, {
			getFocusedComponent: () => ui.focused,
			hasOverlay: () => ui.overlay,
		});
		Reflect.set(mode, "editor", editor);
		return { screens, session, editor, ui, mode };
	}

	it("rests with pi's empty editor focused and nothing running", async () => {
		const { screens } = await resting();
		expect(screens.resting(), "an empty, focused editor").toBe(true);
		expect(screens.rests("a"), "its own screen").toBe(true);
		expect(screens.rests("none"), "a conversation with no screen").toBe(true);
	});

	it.each([
		[
			"words are typed",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.editor.text = "half a thought";
			},
		],
		[
			"a panel or dialog has focus",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.ui.focused = {};
			},
		],
		[
			"an overlay is open",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.ui.overlay = true;
			},
		],
		[
			"pi answers",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.session.isStreaming = true;
			},
		],
		[
			"a command runs",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.session.isBashRunning = true;
			},
		],
		[
			"a message waits",
			(at: Awaited<ReturnType<typeof resting>>) => {
				at.session.pendingMessageCount = 1;
			},
		],
	])("is in use while %s", async (_why, change) => {
		const at = await resting();
		change(at);
		expect(at.screens.resting(), "a screen in use").toBe(false);
		expect(at.screens.rests("a"), "its own screen in use").toBe(false);
	});

	it("is in use while a viewer edits in its own editor", async () => {
		const { screens, mode } = await resting();
		mode.options.terminal.start(
			() => {},
			() => {},
		);
		const editing = sink();
		screens.viewer
			.attach({ ...attach("a"), features: ["edit"] }, editing)
			.input("g");
		void mode.options.hosted.editText("draft");
		expect(screens.resting(), "a draft out in a viewer's editor").toBe(false);
		expect(screens.rests("a"), "its draft out, it doesn't roll").toBe(false);
	});

	it("is in use while a gate the person hopped away from waits in the dock", async () => {
		const { screens } = await resting();
		// The dock as every copy keeps it: the gate stays, focus went back.
		withSession("a", () =>
			keepOnScreen(DOCK_NAME, { version: 1, entries: [{ gate: true }] }),
		);
		try {
			expect(screens.resting(), "a docked gate, unfocused").toBe(false);
			expect(screens.rests("a"), "its docked gate").toBe(false);
		} finally {
			withSession("a", () => keepOnScreen(DOCK_NAME, undefined));
		}
		expect(screens.resting(), "once the gate is gone").toBe(true);
	});

	it("counts a screen it can't read as in use", async () => {
		const screens = host();
		await screens.screens.opened(screens.view("a"));
		expect(screens.resting(), "a pi whose parts are named otherwise").toBe(
			false,
		);
	});
});
