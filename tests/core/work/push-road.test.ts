/**
 * The push road a checkout names, and how a push fares on it.
 *
 * A road carries a push where git's own can't reach the remote. These
 * are about what the `work` section gives, what the road is run with,
 * and what each way of ending is read as, with git faked as
 * `publish.test.ts` fakes it and the road faked beside it. The last
 * case runs a real road, since what it is handed is the whole of its
 * contract.
 */

import {
	chmodSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	EXIT_TIMED_OUT,
	type ExecResult,
} from "../../../lib/core/exec/index.ts";
import {
	configuredPushRoad,
	createPushRoad,
	type PushRoad,
	parseWorkPushRoads,
	type RoadPush,
} from "../../../lib/core/work/push-road.ts";
import { fakeExec, type Reply } from "../../support/fake-exec.ts";

const TREE = "/trees/topic";

const GIT_DIR = "/repos/world/.git";

const HEAD = "1111111111111111111111111111111111111111";

const OLD = "2222222222222222222222222222222222222222";

const ROAD: PushRoad = { run: "/opt/rooms/push-from-room", seconds: 300 };

/** A push of `topic` at `HEAD`, replacing nothing unless said. */
function pushOf(over: Partial<RoadPush> = {}): RoadPush {
	return {
		treePath: TREE,
		remote: "origin",
		branch: "topic",
		pushing: HEAD,
		replace: false,
		lease: undefined,
		...over,
	};
}

/**
 * Git as a tree answers it, whose remote says `topic` is at each of
 * `reads` in turn, the last one from then on; `undefined` is a remote
 * that can't be read.
 */
function remoteReading(...reads: (string | undefined)[]) {
	let asked = 0;
	const replies: Reply[] = [
		{ when: ["--git-common-dir"], stdout: `${GIT_DIR}\n` },
	];
	const faked = fakeExec(replies);
	const exec: typeof faked.exec = async (command, args) => {
		if (!args.includes("ls-remote")) return faked.exec(command, args);
		faked.calls.push({ command, args });
		const read = reads[Math.min(asked, reads.length - 1)];
		asked += 1;
		return read === undefined
			? { code: 128, stdout: "", stderr: "fatal: unable to access\n" }
			: { code: 0, stdout: `${read}\trefs/heads/topic\n`, stderr: "" };
	};
	return { exec, calls: faked.calls };
}

/** A road that ends as `ended`, recording each push it was run for. */
function roadEnding(ended: Partial<ExecResult>) {
	const ran: RoadPush[] = [];
	return {
		ran,
		runRoad: async (push: RoadPush): Promise<ExecResult> => {
			ran.push(push);
			return { code: 0, stdout: "", stderr: "", ...ended };
		},
	};
}

/** Roads naming `road` for the one git folder. */
function roadsOf(road: PushRoad | undefined) {
	return async (gitDir: string) => (gitDir === GIT_DIR ? road : undefined);
}

describe("the push roads a work section names", () => {
	it("takes a road by its git folder, with its seconds", () => {
		const parsed = parseWorkPushRoads({
			pushRoads: { "/w/.git/": { run: "/opt/carry", seconds: 240 } },
		});

		expect(parsed).toEqual({
			roads: { "/w/.git": { run: "/opt/carry", seconds: 240 } },
			problems: [],
		});
	});

	it("gives a road that names no seconds the default", () => {
		const parsed = parseWorkPushRoads({
			pushRoads: { "/w/.git": { run: "/opt/carry" } },
		});

		expect(parsed.roads["/w/.git"]).toEqual({
			run: "/opt/carry",
			seconds: 300,
		});
	});

	it("leaves out an entry that isn't a road, saying which", () => {
		const parsed = parseWorkPushRoads({
			pushRoads: {
				"/a/.git": { seconds: 60 },
				"b/.git": { run: "/opt/carry" },
				"/c/.git": { run: "/opt/carry", seconds: 0 },
			},
		});

		expect(parsed.roads).toEqual({});
		expect(parsed.problems).toEqual([
			"work.pushRoads./a/.git: run is not shell text.",
			"work.pushRoads.b/.git: not an absolute git folder.",
			"work.pushRoads./c/.git: seconds is not a whole number of seconds above 0.",
		]);
	});

	it("names none for a section with none, and reports one written wrong", () => {
		expect(parseWorkPushRoads(undefined)).toEqual({ roads: {}, problems: [] });
		expect(parseWorkPushRoads({ pushChecks: {} })).toEqual({
			roads: {},
			problems: [],
		});
		expect(parseWorkPushRoads({ pushRoads: [] }).problems).toEqual([
			"work.pushRoads: not an object of git folders.",
		]);
	});
});

describe("the push road a checkout is read with", () => {
	let place: string;
	let config: string;

	beforeEach(() => {
		place = realpathSync(mkdtempSync(join(tmpdir(), "push-road-")));
		config = join(place, "config.json");
	});

	afterEach(() => {
		rmSync(place, { recursive: true, force: true });
	});

	it("reads the road named for the git folder, and none for another", async () => {
		writeFileSync(
			config,
			JSON.stringify({
				version: 1,
				sections: { work: { pushRoads: { [place]: { run: "/opt/carry" } } } },
			}),
		);

		expect(await configuredPushRoad(`${place}/`, config)).toEqual({
			run: "/opt/carry",
			seconds: 300,
		});
		expect(await configuredPushRoad("/repos/other/.git", config)).toBe(
			undefined,
		);
	});

	it("reads none from a config that isn't there", async () => {
		expect(await configuredPushRoad(place, config)).toBe(undefined);
	});
});

describe("a push on its checkout's road", () => {
	it("answers nothing where the checkout names no road, and runs none", async () => {
		const { exec, calls } = remoteReading(OLD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(undefined), runRoad });

		expect(await road(pushOf())).toBe(undefined);

		expect(ran).toEqual([]);
		expect(
			calls.some((call) => call.args.includes("ls-remote")),
			"the remote was asked",
		).toBe(false);
	});

	it("is sent once the road ends well and the remote holds the commit", async () => {
		const { exec } = remoteReading(OLD, HEAD);
		const { ran, runRoad } = roadEnding({ stdout: "pushed\nrc=0\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "sent", road: ROAD.run });

		expect(ran).toEqual([pushOf()]);
	});

	it("is held, and runs no road, where the remote already holds the commit", async () => {
		const { exec } = remoteReading(HEAD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "held" });

		expect(ran).toEqual([]);
	});

	it("runs the road where the remote can't be read first", async () => {
		const { exec } = remoteReading(undefined, HEAD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "sent", road: ROAD.run });

		expect(ran).toHaveLength(1);
	});

	it("takes the road's word where the remote can't be read back", async () => {
		// The road reads the remote back itself before it ends well.
		const { exec } = remoteReading(OLD, undefined);
		const { runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "sent", road: ROAD.run });
	});

	it("hands the road the lease a replace was read with", async () => {
		const { exec } = remoteReading(OLD, HEAD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		await road(pushOf({ replace: true, lease: OLD }));

		expect(ran[0]?.lease).toBe(OLD);
	});

	it("is refused, with what the remote said, where the road says the remote refused", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({
			code: 10,
			stdout: " ! [rejected]        topic -> topic (non-fast-forward)\nrc=10\n",
			stderr: "carried in 4 s\n",
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		expect(fared?.kind).toBe("refused");
		const reason = fared?.kind === "refused" ? fared.reason : "";
		expect(reason).toContain(
			"topic was not pushed: origin refused it, as its push road says.",
		);
		expect(reason).toContain(
			" ! [rejected]        topic -> topic (non-fast-forward)",
		);
		expect(reason).toContain(
			"If this branch was rebased, push again with replace",
		);
		expect(reason, "the road's own chatter is left out").not.toContain(
			"carried in 4 s",
		);
	});

	it("says a refused replace had no lease to give, where the tree knew none", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({ code: 10, stdout: "rejected\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf({ replace: true }));

		const reason = fared?.kind === "refused" ? fared.reason : "";
		expect(reason).toContain(
			"This tree holds no record of what origin has of topic, so the road was given no lease and replaced nothing. Fetch, then push again with replace.",
		);
		expect(reason).not.toContain("If this branch was rebased");
	});

	it("has failed where the road ends another way and the remote lacks the commit", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({
			code: 9,
			stdout: "no answer from the carrier\nrc=9\n",
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({
			kind: "failed",
			why: "its push road (/opt/rooms/push-from-room) exited 9, and origin does not hold the commit. Its last lines:\n\nno answer from the carrier\nrc=9",
		});
	});

	it("is sent where the road ends badly yet the remote holds the commit", async () => {
		// A road cut off after the remote answered leaves the push made.
		const { exec } = remoteReading(OLD, HEAD);
		const { runRoad } = roadEnding({ code: 11, stdout: "cut at 200 s\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "sent", road: ROAD.run });
	});

	it("has failed where the road ends well and the remote reads another commit", async () => {
		const { exec } = remoteReading(OLD, OLD);
		const { runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({
			kind: "failed",
			why: `its push road (/opt/rooms/push-from-room) said the push was made, yet origin reads topic at ${OLD}. It said nothing.`,
		});
	});

	it("has failed, saying so, where the road ran past its time", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({ code: EXIT_TIMED_OUT });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		expect(fared).toEqual({
			kind: "failed",
			why: "its push road (/opt/rooms/push-from-room) ran past its 300 seconds and was stopped, and origin does not hold the commit. It said nothing.",
		});
	});
});

describe("a road as it is really run", () => {
	let place: string;

	beforeEach(() => {
		place = realpathSync(mkdtempSync(join(tmpdir(), "push-road-run-")));
	});

	afterEach(() => {
		delete process.env.PI_PUSH_OLD;
		rmSync(place, { recursive: true, force: true });
	});

	/** A road that writes down what it was handed, then ends well. */
	function recordingRoad(): PushRoad {
		const script = join(place, "road with a space.sh");
		writeFileSync(
			script,
			[
				"#!/usr/bin/env bash",
				`printf '%s\\n' "$#" "$1" "$2" "\${PI_PUSH_OLD-unset}" "$PWD" > '${join(place, "handed")}'`,
				"",
			].join("\n"),
		);
		chmodSync(script, 0o755);
		return { run: `'${script}'`, seconds: 30 };
	}

	/** Git for a tree at `place`, whose remote can't be read. */
	function gitAt() {
		const { exec } = remoteReading(undefined);
		return exec;
	}

	it("is handed the tree and the branch, in the tree, with no lease", async () => {
		// A lease left in this process's environment is no lease of this
		// push's, and a road handed it would replace what nobody asked.
		process.env.PI_PUSH_OLD = OLD;
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		const fared = await road(pushOf({ treePath: place, branch: "a b" }));

		expect(fared?.kind).toBe("sent");
		expect(readFileSync(join(place, "handed"), "utf8").split("\n")).toEqual([
			"2",
			place,
			"a b",
			"unset",
			place,
			"",
		]);
	});

	it("is handed the lease of a replace", async () => {
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, replace: true, lease: OLD }));

		expect(readFileSync(join(place, "handed"), "utf8").split("\n")[3]).toBe(
			OLD,
		);
	});
});
