import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { withSession } from "../../../lib/core/session/index.ts";
import {
	clearSubagentDefaults,
	getSubagentDefaults,
	type RunPi,
	registerSubagentDefaultExtension,
	registerSubagentDefaultSkill,
	runReviewer,
} from "../../../lib/subagent/index.ts";
import { at } from "../../support/at.ts";
import { installTestHost } from "../../support/session-host.ts";

// The registry is process-global on purpose so a
// workplace's credentials extension can register once
// at activation and have every later subagent run pick
// the path up. The tests below pin that promise: the
// registry round-trips, dedupes, hands a deterministic
// snapshot back, and `runReviewer` injects the registered
// paths into its `--extension` / `--skill` argv even when
// the per-call options pass nothing of their own.

function recordingRunPi(): {
	runPi: RunPi;
	calls: Array<{ args: readonly string[] }>;
} {
	const calls: Array<{ args: readonly string[] }> = [];
	const runPi: RunPi = async ({ args }) => {
		calls.push({ args });
		return {
			exitCode: 0,
			lines: [],
			finalAssistantText: "ok",
			stderr: "",
			warnings: [],
		};
	};
	return { runPi, calls };
}

describe("subagent defaults registry", () => {
	afterEach(() => {
		clearSubagentDefaults();
	});

	it("round-trips registered extensions and skills", () => {
		// The snapshot returned by getSubagentDefaults must
		// reflect what was registered, in insertion order.
		// Insertion order matters because composeArgs emits
		// `--extension a --extension b` in that sequence;
		// pi's load order is observable to callers.
		registerSubagentDefaultExtension("/abs/a.ts");
		registerSubagentDefaultExtension("/abs/b.ts");
		registerSubagentDefaultSkill("/abs/x.md");
		const snapshot = getSubagentDefaults();
		expect(snapshot.extensions).toEqual(["/abs/a.ts", "/abs/b.ts"]);
		expect(snapshot.skills).toEqual(["/abs/x.md"]);
	});

	it("deduplicates repeated registrations", () => {
		// The same extension path registered twice (e.g. two
		// pi extensions both pointing at the same shared
		// credentials helper) collapses to a single load,
		// pi would otherwise be told to load it twice.
		registerSubagentDefaultExtension("/abs/auth.ts");
		registerSubagentDefaultExtension("/abs/auth.ts");
		registerSubagentDefaultSkill("/abs/conv.md");
		registerSubagentDefaultSkill("/abs/conv.md");
		const snapshot = getSubagentDefaults();
		expect(snapshot.extensions).toEqual(["/abs/auth.ts"]);
		expect(snapshot.skills).toEqual(["/abs/conv.md"]);
	});

	describe("the same file from several roots", () => {
		const roots: string[] = [];
		afterEach(() => {
			for (const root of roots.splice(0))
				rmSync(root, { recursive: true, force: true });
		});

		/** A package root, as an install, a version or a worktree is one. */
		function packageRoot(name: string): string {
			const root = mkdtempSync(join(tmpdir(), "defaults-root-"));
			roots.push(root);
			writeFileSync(join(root, "package.json"), JSON.stringify({ name }));
			mkdirSync(join(root, "extensions", "mesh-workflow"), { recursive: true });
			return root;
		}

		it("holds one copy, the latest registered, as a reload onto a tree and back registers it", () => {
			// What mesh-workflow's hands did: the install's, then each
			// worktree's, then the install's again, and pi refused the
			// subagent once a tree was released.
			const install = packageRoot("agentic-harness.pi");
			const tree = packageRoot("agentic-harness.pi");
			const hands = (root: string) =>
				join(root, "extensions", "mesh-workflow", "hand.ts");

			registerSubagentDefaultExtension(hands(install));
			registerSubagentDefaultExtension(hands(tree));
			registerSubagentDefaultExtension(hands(install));

			expect(getSubagentDefaults().extensions).toEqual([hands(install)]);
		});

		it("keeps two packages' files of the same name apart", () => {
			const ours = packageRoot("agentic-harness.pi");
			const theirs = packageRoot("dana.okafor.pi");
			const index = (root: string) =>
				join(root, "extensions", "mesh-workflow", "index.ts");

			registerSubagentDefaultExtension(index(ours));
			registerSubagentDefaultExtension(index(theirs));

			expect(getSubagentDefaults().extensions).toEqual([
				index(ours),
				index(theirs),
			]);
		});
	});

	it("clearSubagentDefaults empties the registry", () => {
		registerSubagentDefaultExtension("/abs/a.ts");
		registerSubagentDefaultSkill("/abs/x.md");
		clearSubagentDefaults();
		expect(getSubagentDefaults()).toEqual({ extensions: [], skills: [] });
	});
});

describe("subagent defaults in a host of two conversations", () => {
	let installed: ReturnType<typeof installTestHost> | undefined;
	afterEach(() => {
		installed?.dispose();
		installed = undefined;
	});

	it("gives each conversation's subagents only its own defaults", async () => {
		// Each conversation loads its own project's extensions, so a
		// default one registers must not ride into the other's subagents.
		installed = installTestHost();
		withSession("a", () => {
			registerSubagentDefaultExtension("/abs/a-auth.ts");
			registerSubagentDefaultSkill("/abs/a-conv.md");
		});
		withSession("b", () => registerSubagentDefaultExtension("/abs/b-auth.ts"));

		const { runPi, calls } = recordingRunPi();
		await withSession("b", () =>
			runReviewer({ reviewer: { id: "r" }, prompt: "hi", cwd: "/tmp", runPi }),
		);
		const args = calls.at(0)?.args.join(" ") ?? "";
		expect(args).toContain("--extension /abs/b-auth.ts");
		expect(args).not.toContain("a-auth");
		expect(args).not.toContain("a-conv");
		expect(withSession("a", getSubagentDefaults)).toEqual({
			extensions: ["/abs/a-auth.ts"],
			skills: ["/abs/a-conv.md"],
		});
	});

	it("clears one conversation's defaults without touching the other's", () => {
		installed = installTestHost();
		withSession("a", () => registerSubagentDefaultExtension("/abs/a.ts"));
		withSession("b", () => registerSubagentDefaultExtension("/abs/b.ts"));
		withSession("a", clearSubagentDefaults);
		expect(withSession("a", getSubagentDefaults).extensions).toEqual([]);
		expect(withSession("b", getSubagentDefaults).extensions).toEqual([
			"/abs/b.ts",
		]);
	});
});

describe("runReviewer + defaults integration", () => {
	afterEach(() => {
		clearSubagentDefaults();
	});

	it("injects registered defaults into --extension / --skill argv", async () => {
		// The whole point of the registry: a subagent
		// spawned without any per-call `extraExtensions` /
		// `extraSkills` must still receive the registered
		// defaults via pi's flags. This is what lets a
		// workplace's credentials extension survive an
		// `isolated: true` run.
		registerSubagentDefaultExtension("/abs/auth.ts");
		registerSubagentDefaultSkill("/abs/conv.md");
		const { runPi, calls } = recordingRunPi();
		await runReviewer({
			reviewer: { id: "r" },
			prompt: "hi",
			cwd: "/tmp",
			runPi,
		});
		const args = at(calls, 0).args.join(" ");
		expect(args).toContain("--extension /abs/auth.ts");
		expect(args).toContain("--skill /abs/conv.md");
	});

	it("merges defaults with per-call extras without duplicating shared paths", async () => {
		// If a caller passes a path that's also registered
		// as a default, the engine emits one `--extension`
		// for it, not two. Pi loading the same extension
		// twice would either fail or double-register tools.
		registerSubagentDefaultExtension("/abs/auth.ts");
		registerSubagentDefaultExtension("/abs/telemetry.ts");
		const { runPi, calls } = recordingRunPi();
		await runReviewer({
			reviewer: { id: "r" },
			prompt: "hi",
			cwd: "/tmp",
			runPi,
			extraExtensions: ["/abs/auth.ts", "/abs/verify.ts"],
		});
		const args = at(calls, 0).args;
		const extensions = args.filter(
			(_, i) => i > 0 && args[i - 1] === "--extension",
		);
		expect(extensions).toEqual([
			"/abs/auth.ts",
			"/abs/telemetry.ts",
			"/abs/verify.ts",
			expect.stringMatching(/packs\/budget-entry\/index\.ts$/),
		]);
	});

	it("preserves defaults even when the caller passes no extras", async () => {
		// Without an explicit `extraExtensions` array, the
		// merge still has to fire and emit the registered
		// defaults. Catches the easy regression where the
		// merge is gated on `options.extraExtensions` being
		// truthy.
		registerSubagentDefaultExtension("/abs/auth.ts");
		const { runPi, calls } = recordingRunPi();
		await runReviewer({
			reviewer: { id: "r" },
			prompt: "hi",
			cwd: "/tmp",
			runPi,
		});
		expect(at(calls, 0).args.join(" ")).toContain("--extension /abs/auth.ts");
	});

	it("emits only the budget pack, and no --skill, when nothing is registered or passed", async () => {
		// With an empty registry and no per-call extras pi
		// should see a clean argv, with no spurious flag pairs
		// that would force pi to consume the next token as
		// a path. The budget pack goes to every subagent, so
		// its log says the budget it spends on.
		const { runPi, calls } = recordingRunPi();
		await runReviewer({
			reviewer: { id: "r" },
			prompt: "hi",
			cwd: "/tmp",
			runPi,
		});
		const args = at(calls, 0).args;
		const extensions = args.filter(
			(_, i) => i > 0 && args[i - 1] === "--extension",
		);
		expect(extensions).toEqual([
			expect.stringMatching(/packs\/budget-entry\/index\.ts$/),
		]);
		expect(args.filter((arg) => arg === "--extension")).toHaveLength(1);
		expect(args).not.toContain("--skill");
	});

	it("defaults survive --no-extensions / --no-skills under isolated", async () => {
		// `isolated: true` strips ambient inheritance via
		// the three --no-* flags, but pi still honours
		// explicit `--extension` / `--skill` injections
		// AFTER those flags. The registry's whole purpose is
		// to exploit that: registered paths must show up in
		// argv alongside the --no-* flags.
		registerSubagentDefaultExtension("/abs/auth.ts");
		const { runPi, calls } = recordingRunPi();
		await runReviewer({
			reviewer: { id: "r" },
			prompt: "hi",
			cwd: "/tmp",
			isolated: true,
			runPi,
		});
		const args = at(calls, 0).args.join(" ");
		expect(args).toContain("--no-extensions");
		expect(args).toContain("--no-skills");
		expect(args).toContain("--extension /abs/auth.ts");
	});
});
