import {
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type {
	ExtensionCommandContext,
	Theme,
} from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it, vi } from "vitest";
import guardPolicyWorkflow from "../../../extensions/guard-policy-workflow/index.ts";
import {
	declareGuard,
	restoreSessionModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import {
	reportGuard,
	setGuardReportSink,
} from "../../../lib/guardian/report.ts";
import { tallied } from "../../../lib/guardian/tally.ts";
import { stateDir } from "../../../lib/internal/paths.ts";
import { plainTheme } from "../../lib/ui/fake-theme.ts";
import { fakePi } from "../../support/fake-pi.ts";

type Factory = (
	tui: unknown,
	theme: Theme,
	keybindings: unknown,
	done: (result: unknown) => void,
) =>
	| { render(width: number): string[] }
	| Promise<{ render(width: number): string[] }>;

const SESSION = "01a1af3c-26bc-7b80-990f-37848859ff67";
const folder = () => join(stateDir("guard-policy-workflow"), "tally");

/** A session's context, and the panel a command last asked pi to show. */
function seated() {
	let shown: Factory | undefined;
	const ctx = {
		cwd: process.cwd(),
		hasUI: true,
		sessionManager: {
			getSessionId: () => SESSION,
			getBranch: () => [],
			getEntries: () => [],
		},
		ui: {
			notify: vi.fn(),
			setStatus: vi.fn(),
			theme: plainTheme(),
			custom: async (given: Factory) => {
				shown = given;
				return null;
			},
		},
	} as unknown as ExtensionCommandContext;
	/** The lines of the panel shown, at a width nothing is cut at. */
	const drawn = async () => {
		if (!shown) throw new Error("the command asked pi for no panel");
		const tui = { requestRender() {}, terminal: { rows: 200, columns: 200 } };
		const panel = await shown(tui, plainTheme(), undefined, () => {});
		return panel.render(200);
	};
	return { ctx, drawn };
}

/** The guard policy started in one session, with one guard declared. */
async function started() {
	const pi = fakePi({ registerEntryRenderer() {} });
	guardPolicyWorkflow(pi);
	declareGuard({
		name: "tallied",
		class: "form",
		description: "What the tallied guard holds a call to.",
		defaultMode: "redirect",
	});
	const seat = seated();
	for (const handler of pi.recorded.handlers.get("session_start") ?? []) {
		await handler({}, seat.ctx);
	}
	const guards = pi.recorded.commands.get("guards");
	if (!guards) throw new Error("the guards command is missing");
	return { pi, guards, ...seat };
}

afterEach(() => {
	setGuardReportSink(undefined);
	restoreSessionModes({});
	// The state folder is one for the file, so each case clears its tally.
	rmSync(folder(), { recursive: true, force: true });
});

describe("what each guard did, counted for /guards", () => {
	it("adds each report to the machine's tally, with its mode and session", async () => {
		const { pi, ctx } = await started();
		setSessionMode("tallied", "block", ctx);

		reportGuard({ guard: "tallied", kind: "refused", title: "A commit" });

		await vi.waitFor(async () =>
			expect(await tallied(folder(), Date.now())).toHaveLength(1),
		);
		const rows = await tallied(folder(), Date.now());
		const [day = ""] = readdirSync(folder());
		expect(
			readFileSync(join(folder(), day), "utf8"),
			"nothing of the call itself",
		).not.toContain("A commit");
		expect(rows).toEqual([
			{
				at: expect.any(String),
				guard: "tallied",
				kind: "refused",
				mode: "block",
				session: SESSION,
			},
		]);
		expect(pi.recorded.entries, "still in the session's log").toContainEqual({
			customType: "guard-report",
			data: { guard: "tallied", kind: "refused", title: "A commit" },
		});
	});

	it("shows under a guard what it did, and every guard's sum", async () => {
		const { guards, ctx, drawn } = await started();
		reportGuard({ guard: "tallied", kind: "refused", title: "A commit" });
		reportGuard({ guard: "tallied", kind: "refused", title: "Another" });
		reportGuard({ guard: "tallied", kind: "fixed", title: "Its subject" });
		reportGuard({ guard: "of-another-package", kind: "waved", title: "It" });
		await vi.waitFor(async () =>
			expect(await tallied(folder(), Date.now())).toHaveLength(4),
		);

		await guards.handler("", ctx);

		const lines = (await drawn()).map((line) => line.trim());
		const at = lines.findIndex((line) => line.startsWith("tallied"));
		expect(lines.slice(at + 2, at + 4)).toEqual([
			"24 h: 2 refused, 1 fixed",
			"7 d: 2 refused, 1 fixed",
		]);
		const sum = lines.indexOf("Every guard, in every session on this machine");
		expect(lines.slice(sum + 1, sum + 4)).toEqual([
			"24 h: 2 refused, 1 fixed, 1 let through",
			"7 d: 2 refused, 1 fixed, 1 let through",
			`Counted since ${new Date().toISOString().slice(0, 10)} (UTC).`,
		]);
	});

	it("takes a report and says so in /guards where no tally can be kept", async () => {
		const { pi, guards, ctx, drawn } = await started();
		mkdirSync(join(folder(), ".."), { recursive: true });
		writeFileSync(folder(), "a file where the tally's folder would be");

		reportGuard({ guard: "tallied", kind: "refused", title: "A commit" });
		await guards.handler("", ctx);

		expect(pi.recorded.entries).toContainEqual({
			customType: "guard-report",
			data: { guard: "tallied", kind: "refused", title: "A commit" },
		});
		const lines = (await drawn()).map((line) => line.trim());
		expect(lines).toContainEqual(
			expect.stringMatching(
				/^The tally can't be written here \(E[A-Z]+\), so what this session's guards do is not counted\.$/,
			),
		);
	});

	it("drops a day of the tally long past, as a session starts", async () => {
		mkdirSync(folder(), { recursive: true });
		writeFileSync(join(folder(), "2020-01-01.jsonl"), "");

		await started();

		await vi.waitFor(() => expect(readdirSync(folder())).toEqual([]));
	});

	it("shows no count where no guard reported", async () => {
		const { guards, ctx, drawn } = await started();

		await guards.handler("", ctx);

		const text = (await drawn()).join("\n");
		expect(text).toContain("tallied");
		expect(text).not.toContain("24 h");
		expect(text).not.toContain("Every guard");
	});
});
