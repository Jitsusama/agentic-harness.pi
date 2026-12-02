import { describe, expect, it } from "vitest";
import { endTarget, selfEndTarget } from "../../../lib/mesh/end.ts";

const owner = { pid: 4242, startedAt: 1, startTicks: 99 };
const builder = {
	addresses: ["BUILDR"],
	session: "builder-session",
	orchestratedBy: "ORCHST",
	owner,
};
const outsider = {
	addresses: ["OTHERS"],
	session: "other-session",
	orchestratedBy: "ELSEWH",
	owner,
};
const elsewhere = {
	addresses: ["AWAYSS"],
	session: "away-session",
	orchestratedBy: "ORCHST",
	machine: "a-mac",
};
const orchestrator = {
	addresses: ["ORCHST"],
	session: "orchestrator-session",
	owner,
};
const present = [builder, outsider, elsewhere, orchestrator];

const refusal = (address: string, orchestrates?: string) => {
	const target = endTarget(
		orchestrates,
		"orchestrator-session",
		address,
		present,
	);
	return "refused" in target ? target.refused : undefined;
};

describe("ending a session by address", () => {
	it("names the process of a session in this orchestration", () => {
		expect(
			endTarget("ORCHST", "orchestrator-session", "BUILDR", present),
		).toEqual({ address: "BUILDR", session: "builder-session", owner });
	});

	it("is refused to a session playing no orchestrator's role", () => {
		expect(refusal("BUILDR")).toMatch(/only an orchestrator/);
	});

	it("is refused for a session outside it, elsewhere, unknown, or itself", () => {
		expect(refusal("OTHERS", "ORCHST")).toMatch(/not in this orchestration/);
		expect(refusal("AWAYSS", "ORCHST")).toMatch(/runs on a-mac/);
		expect(refusal("NOBODY", "ORCHST")).toMatch(/no session/);
		expect(refusal("ORCHST", "ORCHST")).toMatch(/this session/);
	});
});

describe("a session ending its own conversation", () => {
	const inHost = {
		addresses: ["HOSTED"],
		session: "hosted-session",
		owner,
		hosted: { host: "work-background", conversation: "hosted-session" },
	};

	it("names its host and conversation, needing no orchestrator", () => {
		expect(selfEndTarget("hosted-session", "HOSTED", [inHost])).toEqual({
			address: "HOSTED",
			session: "hosted-session",
			owner: { ...owner, host: "work-background", session: "hosted-session" },
		});
	});

	it("is refused to a pi of its own, and to a host it names no process of", () => {
		const refused = (present: Parameters<typeof selfEndTarget>[2]) => {
			const target = selfEndTarget("hosted-session", "HOSTED", present);
			return "refused" in target ? target.refused : undefined;
		};
		const { hosted: _held, ...plain } = inHost;
		const { owner: _owner, ...unowned } = inHost;

		expect(refused([plain])).toMatch(/a pi of its own/);
		expect(refused([unowned])).toMatch(/names no host process/);
		expect(refused([]), "no presence of its own").toMatch(/a pi of its own/);
	});
});
