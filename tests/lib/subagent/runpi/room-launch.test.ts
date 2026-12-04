/**
 * The words a reviewer starts on a room with, held to what the room's
 * reviewer entry takes: each rewrite it makes, and each reviewer it
 * leaves here rather than have the entry refuse it.
 */

import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import {
	MAX_ROOM_BRIEF_BYTES,
	MAX_THROUGH_COMMAND_BYTES,
	ROOM_BRIEF_CHUNK,
	type RoomPlace,
	roomLaunch,
} from "../../../../lib/subagent/runpi/room-launch.ts";

const place: RoomPlace = {
	mycelium: "mycelium",
	realm: "work",
	machine: "room-1",
	harnessRoot: "/pkg",
	entryLoads: ["/pkg/extensions/sandbox-file-interceptor/index.ts"],
};
const code = { repo: "agentic-harness.pi", commit: "a".repeat(40) };

/** A reviewer's words as composeArgs makes them, around one brief. */
const reviewer = (...more: string[]) => [
	"--mode",
	"json",
	"--no-session",
	"-p",
	"--model",
	"anthropic/claude-opus-5",
	"--no-extensions",
	"--extension",
	"/pkg/packs/review-journal/index.ts",
	"--extension",
	"/pkg/extensions/sandbox-file-interceptor/index.ts",
	"--skill",
	"/pkg/skills/review-contract/SKILL.md",
	...more,
	"@/tmp/brief.md",
];

describe("a reviewer started on a room", () => {
	it("asks the node to run the room's reviewer entry on the change's commit", () => {
		const launch = roomLaunch(place, code, reviewer(), "the brief");

		expect(launch).toEqual({
			binary: "mycelium",
			args: [
				"--realm=work",
				"run",
				"--need",
				"machine=room-1",
				"--",
				"pi",
				"--review",
				"--repo",
				"agentic-harness.pi",
				"--commit",
				code.commit,
				"--no-session",
				"--brief-b64",
				Buffer.from("the brief").toString("base64"),
				"--mode",
				"json",
				"-p",
				"--model",
				"anthropic/claude-opus-5",
				"--no-extensions",
				"--extension",
				"packs/review-journal/index.ts",
				"--skill",
				"skills/review-contract/SKILL.md",
			],
		});
	});

	it("sends a long brief in pieces that each decode alone", () => {
		const brief = "x".repeat(ROOM_BRIEF_CHUNK * 2);
		const launch = roomLaunch(place, code, reviewer(), brief);
		if (!("args" in launch)) throw new Error(launch.stays);

		const pieces = launch.args.flatMap((word, at) =>
			launch.args[at - 1] === "--brief-b64" ? [word] : [],
		);
		expect(pieces.length).toBeGreaterThan(1);
		for (const piece of pieces) {
			expect(piece.length).toBeLessThanOrEqual(ROOM_BRIEF_CHUNK);
			expect(piece.length % 4, "each piece decodes alone").toBe(0);
		}
		expect(Buffer.from(pieces.join(""), "base64").toString("utf8")).toBe(brief);
	});

	it("leaves out a session it could resume, which a room's home doesn't keep", () => {
		const launch = roomLaunch(
			place,
			code,
			["--session-dir", "/state/s", ...reviewer()],
			"b",
		);
		if (!("args" in launch)) throw new Error(launch.stays);

		expect(launch.args).not.toContain("--session-dir");
		expect(launch.args).not.toContain("/state/s");
	});

	it("leaves out this machine's own defaults from outside the harness, as a room reaches its model itself", () => {
		const proxy = "/home/p/.pi/agent/extensions/proxy/index.ts";
		const guide = "/home/p/.pi/agent/skills/proxy/SKILL.md";
		const launch = roomLaunch(
			{ ...place, hereOnly: [proxy, guide] },
			code,
			["--extension", proxy, "--skill", guide, ...reviewer()],
			"b",
		);
		if (!("args" in launch)) throw new Error(launch.stays);

		expect(launch.args, "the extension left out").not.toContain(proxy);
		expect(launch.args, "the skill left out").not.toContain(guide);
		expect(launch.args, "the harness's own still go").toContain(
			"packs/review-journal/index.ts",
		);
	});
});

describe("a reviewer that stays here", () => {
	const stays = (
		args: readonly string[],
		brief: string | undefined = "b",
		at = code,
	) => {
		const launch = roomLaunch(place, at, args, brief);
		return "stays" in launch ? launch.stays : undefined;
	};

	it("stays for a repository the room keeps no checkout of", () => {
		expect(stays(reviewer(), "b", { ...code, repo: "world" })).toMatch(
			/no checkout of world/,
		);
	});

	it("stays for a commit the entry can't check out", () => {
		expect(stays(reviewer(), "b", { ...code, commit: "abc123" })).toMatch(
			/not a whole commit/,
		);
	});

	it("stays for an extension outside the harness", () => {
		expect(
			stays([...reviewer(), "--extension", "/elsewhere/index.ts"]),
		).toMatch(/not in the harness/);
	});

	it("stays for a brief past the cap, or an empty one", () => {
		expect(stays(reviewer(), "x".repeat(MAX_ROOM_BRIEF_BYTES + 1))).toMatch(
			/past/,
		);
		expect(stays(reviewer(), "")).toMatch(/empty/);
	});

	it("stays for more than one file to read", () => {
		expect(stays([...reviewer(), "@/tmp/other.md"])).toMatch(
			/more than one file/,
		);
	});

	it("stays for a system prompt the entry would read as an option", () => {
		expect(stays([...reviewer(), "--system-prompt", "-starts"])).toMatch(
			/--system-prompt/,
		);
	});
});

// On 4 December the Mac's node listed itself and optimus, so a room
// asked for by name was "nowhere" and its round's reviewers ran on the
// Mac. Optimus's node holds the links to the rooms.
describe("a reviewer started on a room through another machine", () => {
	const through: RoomPlace = {
		...place,
		through: { ssh: "/usr/bin/ssh", host: "optimus" },
	};

	/** The words a shell reads `command` as, read by a real one. */
	const readByAShell = (command: string): string[] =>
		execFileSync(
			"sh",
			["-c", `for word in ${command}; do printf '%s\\0' "$word"; done`],
			{ encoding: "utf8" },
		)
			.split("\0")
			.slice(0, -1);

	it("asks that machine's node by ssh, never prompting, in one command", () => {
		const launch = roomLaunch(through, code, reviewer(), "the brief");

		if (!("args" in launch)) throw new Error(launch.stays);
		expect(launch.binary).toBe("/usr/bin/ssh");
		expect(launch.args.slice(0, -1)).toEqual([
			"-o",
			"BatchMode=yes",
			"-o",
			"ConnectTimeout=20",
			"optimus",
		]);
		expect(launch.args.at(-1)).toMatch(
			/^'mycelium' '--realm=work' 'run' '--need' 'machine=room-1' '--' 'pi' '--review' /,
		);
	});

	it("carries the words the direct road would, each as the far shell reads it", () => {
		const hard = [
			"--system-prompt",
			"It's a `test` of $HOME; two\nlines & \"quotes\" 'here' \\ end",
		];
		const direct = roomLaunch(place, code, reviewer(...hard), "the brief");
		const launch = roomLaunch(through, code, reviewer(...hard), "the brief");
		if (!("args" in launch && "args" in direct)) throw new Error("it stayed");

		expect(readByAShell(launch.args.at(-1) ?? "")).toEqual([
			"mycelium",
			...direct.args,
		]);
	});

	it.each(["-oProxyCommand=id", "optimus rm", "joel@optimus", "", "a;b"])(
		"stays for a host ssh could read as something else: %j",
		(host) => {
			const launch = roomLaunch(
				{ ...place, through: { ssh: "/usr/bin/ssh", host } },
				code,
				reviewer(),
				"the brief",
			);
			expect("stays" in launch && launch.stays).toMatch(
				/is no host ssh can be given$/,
			);
		},
	);

	it("stays for a start past what one ssh command carries, and goes under it", () => {
		// Base64 takes four bytes for three, so this brief alone passes it.
		const large = "x".repeat(MAX_THROUGH_COMMAND_BYTES);
		const launch = roomLaunch(through, code, reviewer(), large);
		expect("stays" in launch && launch.stays).toMatch(
			/^its start is \d+ bytes, past the 204800 one ssh command carries to optimus$/,
		);
		expect(
			roomLaunch(place, code, reviewer(), large),
			"the direct road still takes it",
		).toHaveProperty("binary", "mycelium");
		const under = roomLaunch(through, code, reviewer(), "x".repeat(124_000));
		expect(under, "the largest brief of the last sixty").toHaveProperty(
			"binary",
			"/usr/bin/ssh",
		);
	});
});
