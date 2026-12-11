/**
 * An approval gate in a session started with no person refuses its
 * call and holds nothing for a return nobody will make.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approvalUnder } from "../../../lib/guardian/apply.ts";
import {
	declareGuard,
	restoreSessionModes,
	setConfiguredModes,
	setSessionMode,
} from "../../../lib/guardian/policy.ts";
import { setGuardReportSink } from "../../../lib/guardian/report.ts";
import {
	goAway,
	heldCalls,
	resetAway,
} from "../../../lib/internal/away/state.ts";
import {
	forgetNoPerson,
	learnNoPerson,
	noPersonGate,
} from "../../../lib/internal/session/no-person.ts";

const GUARD = "t-send-alone";

beforeEach(async () => {
	vi.stubEnv("MYCELIUM_WORKER_SOCKET", undefined);
	restoreSessionModes({});
	setConfiguredModes({});
	resetAway();
	setGuardReportSink(() => undefined);
	declareGuard({
		name: GUARD,
		class: "approval",
		description: "",
		defaultMode: "block",
	});
	forgetNoPerson();
	await learnNoPerson(
		{ MYCELIUM_WORKER_SOCKET: "/run/mycelium/worker.sock" },
		async () => true,
	);
});

afterEach(() => {
	forgetNoPerson();
	resetAway();
	vi.unstubAllEnvs();
});

describe("an approval gate in a session started with no person", () => {
	it("refuses instead of asking, saying nobody is there and what to do", () => {
		const approval = approvalUnder(GUARD, "Send", () => "hi");

		expect(approval.kind).toBe("held");
		const reason = approval.kind === "held" ? approval.reason : "";
		expect(reason).toBe(noPersonGate("Send"));
		// The gated call is not the session's to decide, by any road.
		expect(reason).not.toContain("decide from what you have");
		expect(reason).toContain("no other way of doing it");
	});

	it("holds nothing for a return, here or away", () => {
		approvalUnder(GUARD, "Send", () => "hi");
		goAway();
		const away = approvalUnder(GUARD, "Send", () => "hi");

		expect(away.kind === "held" ? away.reason : "").toBe(noPersonGate("Send"));
		expect(heldCalls()).toEqual([]);
	});

	it("still goes ahead where its guard asks nobody", () => {
		setSessionMode(GUARD, "redirect");

		expect(approvalUnder(GUARD, "Send", () => "hi").kind).toBe("go");
	});
});
