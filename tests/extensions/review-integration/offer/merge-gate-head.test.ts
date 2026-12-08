import { execFileSync } from "node:child_process";
import {
	mkdirSync,
	mkdtempSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	DEFAULT_GATE_MINUTES,
	type GateRun,
	gateRefusal,
	gateRunner,
	type RunGate,
} from "../../../../extensions/review-integration/merge-gate.ts";
import { disposeRepo, freshRepo, git } from "../../../support/git-fixture.ts";

const HEAD = "4dca0632e1f0a6b3c9d27f4e5a8b1c0d2e3f4a5b";
const GATE = { command: "merge-net ready", minutes: DEFAULT_GATE_MINUTES };

/** A gate that refuses as one that fetches nothing does, exit 66. */
const absent = {
	...GATE,
	command: `sh -c 'echo "no such commit here: $0" >&2; exit 66'`,
};

/** The gate run by a real shell, as review_offer runs it. */
const shell: RunGate = gateRunner();

/** What a gate or a look answered, where a case names only what matters. */
function answered(part: Partial<GateRun>): GateRun {
	return { code: 0, stdout: "", stderr: "", killed: false, ...part };
}

/** A runner whose gate answers `gate` and whose look after it answers `look`. */
function runs(
	gate: Partial<GateRun>,
	look: Partial<GateRun>,
): { run: RunGate; asked: string[]; given: number[] } {
	const asked: string[] = [];
	const given: number[] = [];
	return {
		asked,
		given,
		run: async (line, _cwd, timeoutMs) => {
			asked.push(line);
			given.push(timeoutMs);
			return answered(asked.length === 1 ? gate : look);
		},
	};
}

let repo: string;
let dir: string;
beforeEach(async () => {
	repo = await freshRepo("gate-repo");
	dir = mkdtempSync(join(tmpdir(), "gate-head-"));
	// A folder made here is to be no checkout wherever the run's
	// temporary folder sits: git climbs no higher than it, and reads no
	// repository a hook named.
	vi.stubEnv("GIT_CEILING_DIRECTORIES", realpathSync(tmpdir()));
	vi.stubEnv("GIT_DIR", undefined);
	vi.stubEnv("GIT_WORK_TREE", undefined);
});
afterEach(() => {
	vi.unstubAllEnvs();
	disposeRepo(repo);
	rmSync(dir, { recursive: true, force: true });
});

describe("a gate's refusal of a head its checkout doesn't hold", () => {
	it("says the head isn't in the checkout, before what the gate said", async () => {
		const said = await gateRefusal(absent, HEAD, repo, shell);

		expect(said?.split("\n")[0]).toContain(
			`${HEAD.slice(0, 12)} isn't a commit in the checkout at ${repo}`,
		);
		expect(said, "the gate's own words follow").toContain(
			`no such commit here: ${HEAD}`,
		);
		expect(said?.split("\n")[0], "the gate's exit is kept").toContain(
			"(exit 66)",
		);
	});

	it("says what the refusal means for a gate that reads this checkout alone and for one that doesn't, clearing no change", async () => {
		const failing = {
			...GATE,
			command: `sh -c 'echo "a case failed at $0" >&2; exit 1'`,
		};

		const said = await gateRefusal(failing, HEAD, repo, shell);

		expect(said).toContain(
			"If the gate reads the head from this checkout alone, it had nothing to read",
		);
		expect(said).toContain(
			"If the gate reads the head elsewhere, what it said below is its judgement",
		);
		expect(said, "the gate's judgement is kept").toContain(
			`a case failed at ${HEAD}`,
		);
		expect(said).not.toContain("nothing here says the change is at fault");
	});

	it("sends the merge to a machine that holds the head, warns a person's machine off fetching it, and names `repo` for a folder of another repo", async () => {
		const said = await gateRefusal(absent, HEAD, repo, shell);

		expect(said).toContain("a machine whose checkout already holds the head");
		expect(said).toContain("On a person's machine, don't fetch the head here");
		expect(said).toContain("name one with `repo`");
	});

	it("says a refusal as the gate's own where the checkout holds the head", async () => {
		const head = await git(repo, "rev-parse", "HEAD");

		const said = await gateRefusal(absent, head, repo, shell);

		expect(said).toContain(
			`refused ${head.slice(0, 12)} (exit 66), so it was not merged.`,
		);
		expect(said).not.toContain("isn't a commit in the checkout");
	});

	it("says it as the gate's own in a folder that is no checkout", async () => {
		const said = await gateRefusal(absent, HEAD, dir, shell);

		expect(said).toContain(
			`refused ${HEAD.slice(0, 12)} (exit 66), so it was not merged.`,
		);
		expect(said).not.toContain("isn't a commit in the checkout");
	});

	it.each([
		["tree", "HEAD^{tree}"],
		["blob", "HEAD:README.md"],
	])("reads a %s of that name as no commit", async (_kind, name) => {
		const other = await git(repo, "rev-parse", name);

		const said = await gateRefusal(absent, other, repo, shell);

		expect(said).toContain("isn't a commit in the checkout");
	});

	it("asks git for nothing where the gate lets the head through", async () => {
		const { run, asked } = runs({ code: 0 }, { stdout: "absent\n" });

		await gateRefusal(GATE, HEAD, repo, run);

		expect(asked).toEqual([`merge-net ready '${HEAD}'`]);
	});

	it("fetches nothing to learn it, from a clone that would fetch the head for the asking", async () => {
		await git(repo, "config", "uploadpack.allowFilter", "true");
		await git(repo, "config", "uploadpack.allowAnySHA1InWant", "true");
		const clone = join(dir, "clone");
		await git(
			dir,
			"clone",
			"-q",
			"--filter=blob:none",
			`file://${repo}`,
			clone,
		);
		await git(repo, "commit", "-q", "--allow-empty", "-m", "later");
		const later = await git(repo, "rev-parse", "HEAD");

		const said = await gateRefusal(absent, later, clone, shell);
		const stillAbsent = await git(
			clone,
			"--no-lazy-fetch",
			"cat-file",
			"-e",
			`${later}^{commit}`,
		).then(
			() => false,
			() => true,
		);
		// What the look must not do, done here to show the clone could.
		await git(clone, "cat-file", "-e", `${later}^{commit}`);

		expect(said).toContain("isn't a commit in the checkout");
		expect(stillAbsent, "the look brought the head in").toBe(true);
	});

	it("says nothing of the head where git is too old to be told to fetch nothing", async () => {
		const real = execFileSync("sh", ["-c", "command -v git"], {
			encoding: "utf8",
		}).trim();
		const bin = join(dir, "bin");
		mkdirSync(bin);
		writeFileSync(
			join(bin, "git"),
			[
				"#!/bin/sh",
				'case "$1" in',
				'--no-lazy-fetch) echo "unknown option: $1" >&2; exit 129 ;;',
				"esac",
				`exec ${real} "$@"`,
				"",
			].join("\n"),
			{ mode: 0o755 },
		);
		vi.stubEnv("PATH", `${bin}:${process.env.PATH}`);

		const said = await gateRefusal(absent, HEAD, repo, shell);

		expect(said).toContain(
			`refused ${HEAD.slice(0, 12)} (exit 66), so it was not merged.`,
		);
		expect(said).not.toContain("isn't a commit in the checkout");
	});

	it.each([
		["was stopped", { stdout: "absent\n", aborted: true }],
		["ran out its time", { stdout: "absent\n", killed: true }],
		["couldn't start", { code: 1 }],
		["failed for a reason of git's own", { code: 128 }],
		["found the head", { code: 0 }],
		["said a word that isn't its own", { code: 0, stdout: "absent-ish\n" }],
	])(
		"keeps the refusal the gate's own where the look %s",
		async (_how, look) => {
			const { run } = runs({ code: 1, stderr: "a case failed" }, look);

			const said = await gateRefusal(GATE, HEAD, repo, run);

			expect(said).toContain(
				`refused ${HEAD.slice(0, 12)} (exit 1), so it was not merged.`,
			);
			expect(said).not.toContain("isn't a commit in the checkout");
		},
	);

	it("takes the look's own word, and nothing else, as the head being absent", async () => {
		const { run, asked } = runs({ code: 1 }, { stdout: "absent\n" });

		const said = await gateRefusal(GATE, HEAD, repo, run);

		expect(said).toContain("isn't a commit in the checkout");
		expect(asked).toHaveLength(2);
	});

	it("gives the look half a minute, whatever time the gate has", async () => {
		const { run, given } = runs({ code: 1 }, { stdout: "absent\n" });

		await gateRefusal({ ...GATE, minutes: 30 }, HEAD, repo, run);

		expect(given).toEqual([30 * 60_000, 30_000]);
	});

	it.each([
		["isn't on the machine", { code: 127 }],
		["ran past its time", { code: 1, killed: true }],
		["was stopped", { code: 1, aborted: true }],
	])("never looks for the head where the gate %s", async (_how, gate) => {
		const { run, asked } = runs(gate, { stdout: "absent\n" });

		const said = await gateRefusal(GATE, HEAD, repo, run);

		expect(asked).toHaveLength(1);
		expect(said).not.toContain("isn't a commit in the checkout");
	});
});
