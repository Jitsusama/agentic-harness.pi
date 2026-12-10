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
	existsSync,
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
	configuredPushRoads,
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
 * that can't be read, and `""` one that was read and holds no `topic`.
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
			: {
					code: 0,
					stdout: read === "" ? "" : `${read}\trefs/heads/topic\n`,
					stderr: "",
				};
	};
	return { exec, calls: faked.calls };
}

/** Whether `calls` hold a read of the remote. */
function remoteAsked(calls: { args: string[] }[]): boolean {
	return calls.some((call) => call.args.includes("ls-remote"));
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
	return async (gitDir: string) =>
		gitDir === GIT_DIR && road !== undefined ? { road } : undefined;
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
			road: { run: "/opt/carry", seconds: 300 },
		});
		expect(await configuredPushRoad("/repos/other/.git", config)).toBe(
			undefined,
		);
	});

	it("reads none from a config that isn't there", async () => {
		expect(await configuredPushRoad(place, config)).toBe(undefined);
	});

	// A road written wrong was dropped with no word, so git pushed
	// itself: what the road was named to stop, with nothing said.
	it("says which entry is written wrong, where none is read for the folder", async () => {
		writeFileSync(
			config,
			JSON.stringify({
				sections: {
					work: { pushRoads: { [place]: { run: "/opt/carry", seconds: "5" } } },
				},
			}),
		);

		expect(await configuredPushRoad(place, config)).toEqual({
			unread: `work.pushRoads.${place}: seconds is not a whole number of seconds above 0.`,
		});
	});

	it("says that a config can't be read", async () => {
		writeFileSync(config, "{");

		const named = await configuredPushRoad(place, config);

		expect(named).toMatchObject({
			unread: expect.stringContaining("Could not parse package config"),
		});
	});

	it("reads every road by its folder, less an entry written wrong", async () => {
		writeFileSync(
			config,
			JSON.stringify({
				sections: {
					work: {
						pushRoads: {
							[place]: { run: "/opt/carry" },
							"/repos/other/.git": { run: "/opt/other", seconds: 60 },
							"/repos/wrong/.git": { seconds: 60 },
						},
					},
				},
			}),
		);

		expect(await configuredPushRoads(config)).toEqual({
			[place]: { run: "/opt/carry", seconds: 300 },
			"/repos/other/.git": { run: "/opt/other", seconds: 60 },
		});
	});

	it("reads no road at all from a config that isn't there or can't be read", async () => {
		expect(await configuredPushRoads(config)).toEqual({});

		writeFileSync(config, "{");

		expect(await configuredPushRoads(config)).toEqual({});
	});

	it("reads the folder's road though another entry is written wrong", async () => {
		writeFileSync(
			config,
			JSON.stringify({
				sections: {
					work: {
						pushRoads: {
							[place]: { run: "/opt/carry" },
							"/repos/other/.git": { seconds: 60 },
						},
					},
				},
			}),
		);

		expect(await configuredPushRoad(place, config)).toEqual({
			road: { run: "/opt/carry", seconds: 300 },
		});
	});
});

describe("a push on its checkout's road", () => {
	it("answers nothing where the checkout names no road, and runs none", async () => {
		const { exec, calls } = remoteReading(OLD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(undefined), runRoad });

		expect(await road(pushOf())).toBe(undefined);

		expect(ran).toEqual([]);
		expect(remoteAsked(calls), "the remote was asked").toBe(false);
	});

	it("asks the remote for the one ref, by protocol 2, on a bounded link", async () => {
		// Asked so, a remote with a great many refs answers with the one
		// line, where an older protocol sends every ref it has.
		const { exec, calls } = remoteReading(OLD, HEAD);
		const { runRoad } = roadEnding({});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		await road(pushOf({ remote: "fork" }));

		const asked = calls.filter((call) => call.args.includes("ls-remote"));
		expect(asked.map((call) => call.args)).toEqual(
			[1, 2].map(() => [
				"-C",
				TREE,
				"-c",
				"protocol.version=2",
				"-c",
				"http.lowSpeedLimit=1024",
				"-c",
				"http.lowSpeedTime=30",
				"ls-remote",
				"--",
				"fork",
				"refs/heads/topic",
			]),
		);
	});

	it("reads the branch's own line where the remote answers with more", async () => {
		// A remote matches the tail of a ref's name, so another ref can
		// answer to the same words.
		const faked = fakeExec([
			{ when: ["--git-common-dir"], stdout: `${GIT_DIR}\n` },
			{
				when: ["ls-remote"],
				stdout: `${HEAD}\trefs/heads/x/refs/heads/topic\n${OLD}\trefs/heads/topic\n`,
			},
		]);
		const { ran, runRoad } = roadEnding({ code: 9 });
		const road = createPushRoad({
			exec: faked.exec,
			roads: roadsOf(ROAD),
			runRoad,
		});

		const fared = await road(pushOf());

		expect(
			ran,
			"the road ran, the branch not being at the commit",
		).toHaveLength(1);
		expect(fared?.kind).toBe("failed");
	});

	it("has failed, saying why, where the config's roads can't be read", async () => {
		const { exec, calls } = remoteReading(OLD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({
			exec,
			roads: async () => ({
				unread: "work.pushRoads./w/.git: run is not shell text.",
			}),
			runRoad,
		});

		expect(await road(pushOf())).toEqual({
			kind: "failed",
			why: "no push road could be read for its checkout: work.pushRoads./w/.git: run is not shell text.",
		});
		expect(ran).toEqual([]);
		expect(remoteAsked(calls), "the remote was asked").toBe(false);
	});

	it("is not taken where it is withheld, and runs nothing", async () => {
		const { exec, calls } = remoteReading(OLD);
		const { ran, runRoad } = roadEnding({});
		const road = createPushRoad({
			exec,
			roads: roadsOf(ROAD),
			runRoad,
			withheld: "this session is fenced",
		});

		expect(await road(pushOf())).toEqual({
			kind: "failed",
			why: "its push road (/opt/rooms/push-from-room) was not taken: this session is fenced.",
		});
		expect(ran).toEqual([]);
		expect(remoteAsked(calls), "the remote was asked").toBe(false);
	});

	it("withholds nothing from a checkout that names no road", async () => {
		const { exec } = remoteReading(OLD);
		const road = createPushRoad({
			exec,
			roads: roadsOf(undefined),
			withheld: "this session is fenced",
		});

		expect(await road(pushOf())).toBe(undefined);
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

	// A carrier's own tools exit 10 for faults of theirs, and a refusal
	// ends the push: unread, it is a failure, and git tries.
	it("has failed where the road says refused and the remote can't be read back", async () => {
		const { exec } = remoteReading(OLD, undefined);
		const { runRoad } = roadEnding({ code: 10, stderr: "carrier: no route\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		expect(fared?.kind).toBe("failed");
		const why = fared?.kind === "failed" ? fared.why : "";
		expect(why).toContain("exited 10");
		expect(why).toContain("origin could not be read");
		expect(why).toContain("carrier: no route");
	});

	it("keeps the remote's words first where such a refusal went unread", async () => {
		// The road puts the remote's words on stdout: ten lines of its
		// own account on stderr must not crowd them out.
		const { exec } = remoteReading(OLD, undefined);
		const { runRoad } = roadEnding({
			code: 10,
			stdout: " ! [rejected]        topic -> topic (non-fast-forward)\n",
			stderr: Array.from({ length: 12 }, (_, at) => `carrying ${at}`).join(
				"\n",
			),
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		const why = fared?.kind === "failed" ? fared.why : "";
		expect(why).toContain("its word that origin refused the push");
		expect(why).toContain(
			" ! [rejected]        topic -> topic (non-fast-forward)",
		);
	});

	it("has failed where the road says refused and git could say no commit", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({ code: 10, stdout: "rejected\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf({ pushing: undefined }));

		expect(fared?.kind).toBe("failed");
		const why = fared?.kind === "failed" ? fared.why : "";
		// Nobody asked the remote, so it isn't said to be unreadable.
		expect(why).not.toContain("could not be read");
		expect(why).toContain("git could name no commit to ask origin for");
	});

	it("is refused where the road says so of a remote read to hold no such branch", async () => {
		const { exec } = remoteReading("");
		const { runRoad } = roadEnding({
			code: 10,
			stdout: " ! [remote rejected] topic -> topic (protected)\n",
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect((await road(pushOf()))?.kind).toBe("refused");
	});

	it("is sent where the road says refused yet the remote holds the commit", async () => {
		// A carrier's own tools exit 10 for faults of theirs, so the
		// remote's word is read before a road's refusal is believed.
		const { exec } = remoteReading(OLD, HEAD);
		const { runRoad } = roadEnding({ code: 10, stdout: "socket error\n" });
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		expect(await road(pushOf())).toEqual({ kind: "sent", road: ROAD.run });
	});

	it("says what a refusing road said on stderr, where it said nothing on stdout", async () => {
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({
			code: 10,
			stderr: " ! [remote rejected] topic -> topic (protected)\n",
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		expect(fared?.kind === "refused" ? fared.reason : "").toContain(
			" ! [remote rejected] topic -> topic (protected)",
		);
	});

	it("says a failed road's errors before its account of the carrying", async () => {
		const steps = Array.from({ length: 12 }, (_, at) => `step ${at + 1}`);
		const { exec } = remoteReading(OLD);
		const { runRoad } = roadEnding({
			code: 255,
			stdout: `${steps.join("\n")}\n`,
			stderr: "ssh: connect to host refused\n",
		});
		const road = createPushRoad({ exec, roads: roadsOf(ROAD), runRoad });

		const fared = await road(pushOf());

		const why = fared?.kind === "failed" ? fared.why : "";
		expect(why).toContain(
			`Its last lines:\n\nssh: connect to host refused\n${steps.slice(3).join("\n")}`,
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
		delete process.env.PI_PUSH_COMMIT;
		delete process.env.PI_PUSH_REMOTE;
		rmSync(place, { recursive: true, force: true });
	});

	/** What the recording road wrote down, a line each. */
	const handed = () => readFileSync(join(place, "handed"), "utf8").split("\n");

	/** A road that writes down what it was handed, then ends well. */
	function recordingRoad(): PushRoad {
		const script = join(place, "road with a space.sh");
		writeFileSync(
			script,
			[
				"#!/usr/bin/env bash",
				`printf '%s\\n' "$#" "$1" "$2" "\${PI_PUSH_OLD-unset}" "\${PI_PUSH_COMMIT-unset}" "\${PI_PUSH_REMOTE-unset}" "$PWD" > '${join(place, "handed")}'`,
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

		const fared = await road(
			pushOf({ treePath: place, branch: "a b", remote: "fork" }),
		);

		expect(fared?.kind).toBe("sent");
		// The commit and the remote the push is for, so a road can end
		// rather than carry a head moved since or to another remote.
		expect(handed()).toEqual([
			"2",
			place,
			"a b",
			"unset",
			HEAD,
			"fork",
			place,
			"",
		]);
	});

	it("is handed no commit where git could say none, whatever is set", async () => {
		process.env.PI_PUSH_COMMIT = OLD;
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, pushing: undefined }));

		expect(handed()[4]).toBe("unset");
	});

	it("is handed no lease by a replace that knows none", async () => {
		process.env.PI_PUSH_OLD = OLD;
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, replace: true }));

		expect(handed()[3]).toBe("unset");
	});

	it("is handed no lease by a push that replaces nothing, though one is read", async () => {
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, lease: OLD }));

		expect(handed()[3]).toBe("unset");
	});

	it("takes a branch's name as a word, whatever it holds", async () => {
		// Git lets a branch's name hold what a shell would run.
		const marks = [join(place, "one"), join(place, "two")];
		const branch = `x$(touch '${marks[0]}')";touch '${marks[1]}';"`;
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, branch }));

		expect(handed()[2]).toBe(branch);
		expect(marks.map((mark) => existsSync(mark))).toEqual([false, false]);
	});

	it("hands its words to a run written with a line's end after it", async () => {
		const named = recordingRoad();
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf({ ...named, run: `${named.run}\n` }),
		});

		const fared = await road(pushOf({ treePath: place }));

		expect(fared?.kind).toBe("sent");
		expect(handed().slice(0, 3)).toEqual(["2", place, "topic"]);
	});

	it("is stopped past its seconds", async () => {
		const { exec } = remoteReading(OLD);
		const road = createPushRoad({
			exec,
			roads: roadsOf({ run: "sleep 30 #", seconds: 1 }),
		});

		const fared = await road(pushOf({ treePath: place }));

		expect(fared?.kind === "failed" ? fared.why : "").toContain(
			"ran past its 1 seconds and was stopped",
		);
	});

	it("is handed the lease of a replace", async () => {
		const road = createPushRoad({
			exec: gitAt(),
			roads: roadsOf(recordingRoad()),
		});

		await road(pushOf({ treePath: place, replace: true, lease: OLD }));

		expect(handed()[3]).toBe(OLD);
	});
});
