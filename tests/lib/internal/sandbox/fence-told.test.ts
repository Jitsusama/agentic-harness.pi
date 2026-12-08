/**
 * A hosted session's tools tell its host the fence they hold it to, a
 * refused sandbox as strict since no command runs under it; a tell the
 * host could neither write nor clear from its record reads false, so
 * the tool refuses what it would run, and nothing else throws into a
 * tool's load or call.
 */

import { describe, expect, it } from "vitest";
import type { FenceTeller, Host } from "../../../../lib/core/session/host.ts";
import {
	FENCE_UNSAID,
	fenceOf,
	tellHostFence,
	tellHostLeft,
} from "../../../../lib/internal/sandbox/fence-told.ts";
import type { Sandbox } from "../../../../lib/internal/sandbox/sandbox.ts";
import type { FenceKind } from "../../../../lib/mesh/presence.ts";

const none = { kind: "none" } as Sandbox;
const strict = { kind: "strict" } as Sandbox;
const fence = { kind: "fence" } as Sandbox;
const refused = { kind: "refused", reason: "no landrun" } as Sandbox;

type Told = [string, FenceKind | "left", FenceTeller?][];

function host(told: Told, answer: "written" | "unwritten" | "gone"): Host {
	return {
		fenced: (session: string, kind: FenceKind, by: FenceTeller) => {
			if (answer === "gone") throw new Error(`not held: ${session}`);
			told.push([session, kind, by]);
			return answer === "written";
		},
		left: (session: string) => {
			if (answer === "gone") throw new Error(`not held: ${session}`);
			told.push([session, "left"]);
		},
	} as unknown as Host;
}

describe("fenceOf", () => {
	it("names each sandbox's fence, a refused one as strict", () => {
		expect([none, strict, fence, refused].map(fenceOf)).toEqual([
			"none",
			"strict",
			"fence",
			"strict",
		]);
	});

	it("names the fence a Mac's session asked for where its commands run as they are, so the node never reads it as unfenced", () => {
		expect(
			(
				[
					{ kind: "none", asked: "strict", note: "as they are" },
					{ kind: "none", asked: "fence", note: "as they are" },
				] as const
			).map(fenceOf),
		).toEqual(["strict", "fence"]);
	});

	it("names the fence a bare Mac pi lays around each command, which is what runs", () => {
		expect(
			(
				[
					{ kind: "seatbelt", asked: "strict", sandboxExec: "/x" },
					{ kind: "seatbelt", asked: "fence", sandboxExec: "/x" },
				] as const
			).map(fenceOf),
		).toEqual(["strict", "fence"]);
	});
});

describe("the refusal where a host could neither write nor clear its record", () => {
	it("says what it gives and what ends it", () => {
		expect(FENCE_UNSAID).toContain("What this gives:");
		expect(FENCE_UNSAID).toContain("It ends once");
	});

	it("says the record could be neither written nor cleared", () => {
		expect(FENCE_UNSAID).toContain("nor clear");
	});

	it("names where the cause is said, not a full disk, which mostly clears", () => {
		expect(FENCE_UNSAID).toContain("the host's journal");
		expect(FENCE_UNSAID).not.toContain("frees room");
	});
});

describe("tellHostFence", () => {
	it("tells the host the fence, and who holds it there, of the session its tool runs in", () => {
		const told: Told = [];
		expect(
			tellHostFence(
				"fence",
				"shell",
				{ PI_SESSION_ID: "a" },
				host(told, "written"),
			),
			"a written tell read as unwritten",
		).toBe(true);
		expect(told).toEqual([["a", "fence", "shell"]]);
	});

	it("tells nothing without a session, or outside a host, and lets the tool run", () => {
		const told: Told = [];
		expect(
			tellHostFence("fence", "files", {}, host(told, "written")),
			"refused without a session",
		).toBe(true);
		expect(told).toEqual([]);
		expect(
			tellHostFence("fence", "files", { PI_SESSION_ID: "a" }, undefined),
			"refused outside a host",
		).toBe(true);
	});

	it("says a tell the host could neither write nor clear, so the tool refuses", () => {
		expect(
			tellHostFence(
				"fence",
				"files",
				{ PI_SESSION_ID: "a" },
				host([], "unwritten"),
			),
			"an unwritten tell let the tool run",
		).toBe(false);
	});

	it("lets a tool run in a host that holds no such session, whose record names it nowhere", () => {
		expect(
			tellHostFence("fence", "files", { PI_SESSION_ID: "a" }, host([], "gone")),
			"refused where the record names no such session",
		).toBe(true);
	});
});

describe("tellHostLeft", () => {
	it("tells the host a guard of the session's runner left, and never throws", () => {
		const told: Told = [];
		tellHostLeft("a", host(told, "written"));
		tellHostLeft(undefined, host(told, "written"));
		expect(told, "a runner that heard no session told one").toEqual([
			["a", "left"],
		]);
		expect(() => tellHostLeft("a", host([], "gone"))).not.toThrow();
	});
});
