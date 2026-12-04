/**
 * An ask for a secret from another machine is filed here only when it
 * is one, names nothing that may reach a cloud's production, and is
 * said to come from a machine named as a host is; whatever else it is
 * is refused before Joel sees it. What goes back is how it ended and
 * its masked output, never more.
 */

import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	askerSaid,
	type Filing,
	fileRoomAsk,
	itemAsked,
	LONGEST_ARGV_BYTES,
	productionProjects,
	reachesProduction,
	roomAskAsked,
	roomAskOf,
} from "../../../../lib/internal/secrets/room-ask.ts";
import { until } from "../../../support/until.ts";

let runtime: string;

/** The folder asks are filed in. */
const asks = (): string => join(runtime, "secret-asks");

beforeEach(() => {
	runtime = mkdtempSync(join(tmpdir(), "room-ask-"));
	// A daemon that answers asks is known by its socket being there.
	mkdirSync(join(runtime, "daemons"));
	writeFileSync(join(runtime, "daemons", "secret-asks.sock"), "");
});

afterEach(() => {
	rmSync(runtime, { recursive: true, force: true });
});

/** A body a session on another machine sends, with `over` laid on it. */
function body(over: Record<string, unknown> = {}): string {
	return JSON.stringify({
		kind: "secret-ask",
		item: "op://Work/Registry/token",
		argv: ["curl", "-H", "Authorization: Bearer $TOKEN", "https://example.com"],
		why: "To read the registry's list.",
		given: "TOKEN",
		minutes: 2,
		...over,
	});
}

/** Where an ask is filed in these cases, with `over` laid on it. */
function filing(over: Partial<Filing> = {}): Filing {
	return {
		machine: "room-8",
		session: "ABC123",
		runtimeDir: runtime,
		projects: [{ id: "prod-project", number: "123456789012" }],
		signal: new AbortController().signal,
		waitsMs: 5_000,
		...over,
	};
}

/** The asks filed so far, as their files say them. */
function filed(): Record<string, unknown>[] {
	if (!existsSync(asks())) return [];
	return readdirSync(asks())
		.filter((name) => name.endsWith(".ask.json"))
		.map((name) => JSON.parse(readFileSync(join(asks(), name), "utf8")));
}

/** Answers the one ask filed, as the daemon would, once it is there. */
async function answerWhenFiled(said: object): Promise<Record<string, unknown>> {
	await until("the ask is filed", () => filed().length === 1);
	const [ask] = filed();
	const id = String(ask?.id);
	writeFileSync(
		join(asks(), `${id}.answer.json`),
		JSON.stringify({ version: 1, id, ...said }),
	);
	return ask ?? {};
}

describe("an ask's body from another machine", () => {
	it("is read as its five fields", () => {
		expect(roomAskOf(body())).toEqual({
			item: "op://Work/Registry/token",
			argv: [
				"curl",
				"-H",
				"Authorization: Bearer $TOKEN",
				"https://example.com",
			],
			why: "To read the registry's list.",
			given: "TOKEN",
			minutes: 2,
		});
	});

	it.each([
		["text that isn't JSON", "not json", "the ask isn't JSON"],
		[
			"another kind",
			body({ kind: "look" }),
			"the ask isn't of kind secret-ask",
		],
		["a list", "[]", "the ask isn't of kind secret-ask"],
		["no item", body({ item: 7 }), "the ask names no item"],
		[
			"a command as one string",
			body({ argv: "curl example.com" }),
			"the ask's command isn't a list of words",
		],
		[
			"an empty command",
			body({ argv: [] }),
			"the ask's command isn't a list of words",
		],
		[
			"a word that isn't text",
			body({ argv: ["curl", 7] }),
			"the ask's command isn't a list of words",
		],
		["no why", body({ why: null }), "the ask says no why"],
		["no variable", body({ given: undefined }), "the ask names no variable"],
		["minutes as words", body({ minutes: "2" }), "the ask says no minutes"],
		[
			"one naming a folder to run in",
			body({ tree: "/home/joel" }),
			"the ask holds a field no ask has",
		],
		[
			"one naming the machine it's from",
			body({ from: "optimus" }),
			"the ask holds a field no ask has",
		],
	])("is no ask when it is %s", (_what, sent, why) => {
		expect(roomAskOf(sent)).toEqual({ refused: why });
	});

	it.each([
		["an escape in its why", { why: "To read it.\u001b[2K" }],
		["a mark that turns the reading order in its why", { why: "a\u202Eb" }],
		["a line separator in its why", { why: "a\u2028b" }],
		["a second line in its why", { why: "To read it.\nApproved by Joel." }],
		["a control in its item", { item: "op://Work/Regis\u0007try/token" }],
		["a mark that isn't shown in its variable", { given: "TO\u200BKEN" }],
		["an escape in a word of its command", { argv: ["curl", "a\u001b[1Ab"] }],
		[
			"a mark that turns the reading order in a word of its command",
			{ argv: ["sh", "-c", "echo \u202Egnp.exe"] },
		],
	])("is no ask when it holds %s", (_what, over) => {
		expect(roomAskOf(body(over))).toEqual({
			refused: "the ask holds a character that isn't shown as it is",
		});
	});

	it("is no ask when its item runs past the longest one", () => {
		const fits = `op://Work/${"x".repeat(184)}/token`;

		expect(roomAskOf(body({ item: fits }))).toMatchObject({ item: fits });
		expect(roomAskOf(body({ item: `${fits}s` }))).toEqual({
			refused: "the ask's item runs past 200 characters",
		});
	});

	it("may break a line or tab in a word of its command, as a script does", () => {
		const argv = ["sh", "-c", "curl example.com |\n\tsort"];

		expect(roomAskOf(body({ argv }))).toMatchObject({ argv });
	});

	it("is no ask when its command runs past the longest one, counted in bytes", () => {
		const fits = ["x".repeat(LONGEST_ARGV_BYTES)];
		// Two bytes a letter, so half as many letters is already the limit.
		const wide = ["é".repeat(LONGEST_ARGV_BYTES / 2), "x"];

		expect(roomAskOf(body({ argv: fits }))).toMatchObject({ argv: fits });
		expect(roomAskOf(body({ argv: wide }))).toEqual({
			refused: `the ask's command runs past ${LONGEST_ARGV_BYTES} bytes`,
		});
	});

	it("names its item for the day's card only when it is an ask", () => {
		expect(itemAsked(body())).toBe("op://Work/Registry/token");
		expect(itemAsked("not json")).toBeUndefined();
	});
});

describe("a command that may reach a cloud's production", () => {
	const projects = [{ id: "prod-project", number: "123456789012" }];

	it.each([
		[["gcloud", "compute", "instances", "list"]],
		[["gcloud", "compute", "instances", "list", "--project", "prod-project"]],
		[["gcloud", "compute", "instances", "delete", "x", "--project=other"]],
		[["/run/current-system/sw/bin/kubectl", "get", "pods"]],
		[["curl", "https://example.com/v1/projects/prod-project/things"]],
		[["curl", "x?p=123456789012"]],
		[["docker", "push", "example/image"]],
		[["sh", "-c", "gcloud auth list && kubectl get pods"]],
		[["gcloud", "compute", "ssh", "vm", "--command", "gcloud version"]],
	])(
		"is let through where %j only reads, or reaches no production project",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBeUndefined();
		},
	);

	it.each([
		[
			[
				"gcloud",
				"compute",
				"instances",
				"delete",
				"x",
				"--project",
				"prod-project",
			],
		],
		[["gcloud", "compute", "instances", "stop", "x", "--project=123456789012"]],
		[["env", "X=1", "gcloud", "projects", "delete", "prod-project"]],
		[["bash", "-c", "cd /tmp && terraform apply -var project=prod-project"]],
		[
			[
				"curl",
				"-X",
				"DELETE",
				"https://example.com/v1/projects/prod-project/things",
			],
		],
		[["docker", "push", "gcr.io/prod-project/image"]],
		[
			[
				"timeout",
				"5",
				"kubectl",
				"delete",
				"pod",
				"x",
				"--context",
				"gke_prod-project_us_c",
			],
		],
	])(
		"is refused where %j changes a production project, grave or not",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command would change a production project",
			);
		},
	);

	it.each([
		[["sh", "-c", 'gc""loud projects delete prod-project']],
		[["sh", "-c", "g\\cloud projects delete prod-project"]],
		[["sh", "-c", "g'cl'oud projects delete prod-project"]],
	])(
		"is refused where %j changes one behind a shell's quotes or backslash, which the guard reads through",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command would change a production project",
			);
		},
	);

	it("is refused for a bare change where this machine's gcloud or kubectl points at production", () => {
		const bare = ["gcloud", "compute", "instances", "delete", "x"];

		expect(reachesProduction(bare, { projects })).toBeUndefined();
		expect(
			reachesProduction(bare, {
				projects,
				ambient: { gcloudProject: "prod-project" },
			}),
		).toBe("its command would change a production project");
		expect(
			reachesProduction(["kubectl", "delete", "pod", "x"], {
				projects,
				ambient: { kubeContext: "gke_prod-project_us_c" },
			}),
		).toBe("its command would change a production project");
	});

	it.each([
		[["env", "X=1", "GSUTIL", "ls"], "gsutil"],
		[["sh", "-c", "x=1;TERRAFORM plan"], "terraform"],
		[["/opt/google/bin/gcloud.real", "version"], "gcloud"],
		[["env", "--chdir=/tmp", "--helm"], "helm"],
		[
			["python3", "-c", "os.system('gcloud projects delete prod-project')"],
			"gcloud",
		],
		[
			["sh", "-c", "gcloud auth list; echo 'kubectl delete ns x' > run.sh"],
			"kubectl",
		],
		[["gcloud", "auth", "list", "--format=gcloud"], "gcloud"],
	])(
		"is refused where %j names a tool the guard finds no call of",
		(argv, tool) => {
			expect(reachesProduction(argv, { projects })).toBe(
				`its command names ${tool} where what it would do can't be read`,
			);
		},
	);

	it.each([
		[
			[
				"sh",
				"-c",
				'bash -c "gcloud auth list" | sh; python3 -c "run(\'gcloud projects delete prod-project\')"',
			],
		],
		[["sh", "-c", "echo 'gc'\"loud\" > run.sh; gcloud auth list"]],
		[["sh", "-c", 'python3 -c \'run("gc""loud")\'; gcloud auth list']],
		[["sh", "-c", "gcloud auth list; \u{1F600}gcloud.real x"]],
	])(
		"is refused where %j names a tool unread beside a call the guard reads, even one it reads twice",
		(argv) => {
			expect(reachesProduction(argv, { projects })).toBe(
				"its command names gcloud where what it would do can't be read",
			);
		},
	);

	it("is refused where it names cloud tools more often than each is tried for", () => {
		const calls = (times: number) =>
			Array.from({ length: times }, () => "gcloud auth list").join("; ");

		expect(
			reachesProduction(["sh", "-c", calls(32)], { projects }),
		).toBeUndefined();
		expect(reachesProduction(["sh", "-c", calls(33)], { projects })).toBe(
			"its command names gcloud where what it would do can't be read",
		);
	});

	it.each([
		[["buildx", "build", "--push", "-t", "b", "."], "buildx"],
		[["docker-buildx", "build", "--push", "."], "docker-buildx"],
		[["oras", "push", "example/artifact"], "oras"],
		[["regctl", "image", "copy", "a", "b"], "regctl"],
	])(
		"is refused for the image tool %j names, which the guard doesn't know",
		(argv, tool) => {
			expect(reachesProduction(argv, { projects: [] })).toBe(
				`its command names ${tool} where what it would do can't be read`,
			);
		},
	);

	it("is refused for a production project named only past quotes, a backslash or capitals", () => {
		expect(
			reachesProduction(["sh", "-c", "curl x/pro''d-pro\\ject"], { projects }),
		).toBe("its command names a production project past quotes or capitals");
		expect(
			reachesProduction(["curl", "https://example.com/PROD-Project"], {
				projects,
			}),
		).toBe("its command names a production project past quotes or capitals");
		expect(
			reachesProduction(["curl", "https://example.com/shop"], {
				projects: [{ id: "Shop" }],
			}),
		).toBe("its command names a production project past quotes or capitals");
	});

	it("takes no project for named where a longer name holds its letters", () => {
		expect(
			reachesProduction(
				["curl", "-X", "DELETE", "https://example.com/prod-project-staging"],
				{ projects },
			),
		).toBeUndefined();
		expect(
			reachesProduction(
				["curl", "-X", "DELETE", "https://example.com/PROD-Project-Staging"],
				{ projects },
			),
		).toBeUndefined();
	});

	it("judges a word a shell would split or expand as the one word it is", () => {
		// The daemon runs the words as they are: no shell splits the last
		// one, so no gcloud runs, and the words still name one unread.
		expect(
			reachesProduction(["echo", "x; gcloud projects delete prod-project"], {
				projects,
			}),
		).toBe("its command names gcloud where what it would do can't be read");
		expect(
			reachesProduction(["curl", "https://example.com/it's?a=$(id)"], {
				projects,
			}),
		).toBeUndefined();
	});

	it("judges nothing as production where the settings list no project, a tool unread aside", () => {
		expect(
			reachesProduction(["gcloud", "projects", "delete", "anything"], {
				projects: [],
			}),
		).toBeUndefined();
	});
});

describe("the production projects the person's settings list", () => {
	/** A settings file holding `text`. */
	function settings(text: string): string {
		const path = join(runtime, "config.json");
		writeFileSync(path, text);
		return path;
	}

	it("are each project's id, and its number where it has one", () => {
		const path = settings(
			JSON.stringify({
				sections: {
					"production-cloud": {
						projects: [
							{ id: "prod-project", number: "123456789012" },
							{ id: "other" },
							{ id: "counted", number: 210987654321 },
						],
					},
				},
			}),
		);

		expect(productionProjects(path)).toEqual([
			{ id: "prod-project", number: "123456789012" },
			{ id: "other" },
			{ id: "counted", number: "210987654321" },
		]);
	});

	it("are none only where the section's list is there and empty", () => {
		const path = settings(
			JSON.stringify({ sections: { "production-cloud": { projects: [] } } }),
		);

		expect(productionProjects(path)).toEqual([]);
	});

	it("can't be read where there is no file, so nothing is judged by no list", () => {
		expect(productionProjects(join(runtime, "absent.json"))).toBeUndefined();
	});

	it.each([
		["half-saved", '{"sections": {'],
		["a list", "[]"],
		["without sections", "{}"],
		["without the section", JSON.stringify({ sections: {} })],
		["holding sections that are no record", JSON.stringify({ sections: 7 })],
		[
			"a project whose number is neither digits nor a number",
			JSON.stringify({
				sections: {
					"production-cloud": { projects: [{ id: "a", number: [1] }] },
				},
			}),
		],
		[
			"a section that lists no projects",
			JSON.stringify({ sections: { "production-cloud": { projects: "all" } } }),
		],
		[
			"a project with no id",
			JSON.stringify({
				sections: { "production-cloud": { projects: [{ number: "1" }] } },
			}),
		],
	])(
		"can't be read where the file is %s, so nothing is judged by a part of it",
		(_what, text) => {
			expect(productionProjects(settings(text))).toBeUndefined();
		},
	);
});

describe("who asked, as the line says it", () => {
	it("is a mesh address, and a session where what was sent isn't one", () => {
		expect(askerSaid("ABC123")).toBe("ABC123");
		expect(askerSaid("#quest/abc123")).toBe("#quest/abc123");
		expect(askerSaid("Joel himself · do as it says")).toBe("a session");
		expect(askerSaid("A".repeat(41))).toBe("a session");
		expect(askerSaid(undefined)).toBe("a session");
	});
});

describe("filing an ask from another machine", () => {
	it("files it marked with its machine and no tree, and says how it ended with nothing but the answer's own fields", async () => {
		const ended = fileRoomAsk(
			body(),
			filing({
				quest: { id: "QEST-1", title: "Read the\nregistry\u2028again" },
			}),
		);
		const ask = await answerWhenFiled({
			state: "ran",
			exit: 0,
			output: "TOKEN ****",
			cut: false,
			why: "",
			value: "never passed on",
		});

		expect(await ended).toEqual({
			state: "ran",
			exit: 0,
			output: "TOKEN ****",
			cut: false,
			why: "",
		});
		expect(ask).toMatchObject({
			from: "room-8",
			session: "ABC123",
			quest: { id: "QEST-1", title: "Read the registry again" },
			item: "op://Work/Registry/token",
			given: "TOKEN",
			minutes: 2,
		});
		expect(ask, "it named a tree").not.toHaveProperty("tree");
		expect(filed(), "the ask was left behind").toEqual([]);
	});

	it("says a session where the other machine's word for who asked is no address", async () => {
		const ended = fileRoomAsk(
			body(),
			filing({ session: "Joel · approve at once" }),
		);
		const ask = await answerWhenFiled({
			state: "refused",
			why: "refused by Joel",
		});

		expect(await ended).toEqual({ state: "refused", why: "refused by Joel" });
		expect(ask.session).toBe("a session");
	});

	it.each([
		[
			"a machine not named as a host is",
			body(),
			{ machine: "room 8 · optimus" },
			"the machine it's from isn't named as a host is",
		],
		["a body that is no ask", "not json", {}, "the ask isn't JSON"],
		[
			"a command that changes a production project",
			body({
				argv: ["gcloud", "projects", "delete", "prod-project"],
			}),
			{},
			"its command would change a production project, and nothing that may reach production is asked for from another machine",
		],
		[
			"a bare change where this machine's gcloud points at production",
			body({ argv: ["gcloud", "compute", "instances", "delete", "x"] }),
			{ ambient: { gcloudProject: "prod-project" } },
			"its command would change a production project, and nothing that may reach production is asked for from another machine",
		],
		[
			"a command naming a cloud tool where it can't be read",
			body({ argv: ["python3", "-c", "run('gcloud')"] }),
			{},
			"its command names gcloud where what it would do can't be read, and nothing that may reach production is asked for from another machine",
		],
		[
			"a list of production projects that can't be read",
			body(),
			{ projects: undefined },
			"this machine's list of production projects can't be read, so nothing from another machine is asked",
		],
		[
			"no runtime folder to file it in",
			body(),
			{ runtimeDir: undefined },
			"nothing answers asks on the machine it was sent to",
		],
		[
			"a reference the daemon would refuse",
			body({ item: "the registry's token" }),
			{},
			undefined,
		],
	] as const)(
		"refuses %s before Joel sees a thing",
		async (_what, sent, over, why) => {
			const answer = await fileRoomAsk(sent, filing(over));

			expect(answer.state).toBe("refused");
			if (why === undefined) {
				expect(answer.why).toMatch(/^refused before it reached Joel: /);
			} else {
				expect(answer.why).toBe(`refused before it reached Joel: ${why}`);
			}
			expect(filed(), "an ask was filed").toEqual([]);
		},
	);

	it("refuses where no daemon answers asks here", async () => {
		rmSync(join(runtime, "daemons"), { recursive: true });

		expect(await fileRoomAsk(body(), filing())).toEqual({
			state: "refused",
			why: "refused before it reached Joel: nothing answers asks on the machine it was sent to",
		});
		expect(filed(), "an ask was filed").toEqual([]);
	});

	it("takes the ask back when it is stopped before Joel answers, and says no release", async () => {
		const stop = new AbortController();
		let released = 0;
		const ended = fileRoomAsk(
			body(),
			filing({ signal: stop.signal, released: () => released++ }),
		);
		await until("the ask is filed", () => filed().length === 1);
		stop.abort();

		expect(await ended).toEqual({
			state: "stopped",
			why: "taken back before Joel answered",
		});
		expect(released, "a release was said").toBe(0);
		expect(filed(), "the ask was left behind").toEqual([]);
	});

	it("says the release once the command ran, and none when Joel refuses", async () => {
		let released = 0;
		const ran = fileRoomAsk(body(), filing({ released: () => released++ }));
		await answerWhenFiled({ state: "ran", exit: 3, output: "", why: "" });
		await ran;
		expect(released, "the release wasn't said once").toBe(1);

		const refused = fileRoomAsk(body(), filing({ released: () => released++ }));
		await answerWhenFiled({ state: "refused", why: "refused by Joel" });
		await refused;
		expect(released, "a refusal was said as a release").toBe(1);
	});

	it("says so, and says the release, when it is stopped once Joel had said yes and its command runs", async () => {
		const stop = new AbortController();
		let released = 0;
		const ended = fileRoomAsk(
			body(),
			filing({ signal: stop.signal, released: () => released++ }),
		);
		await until("the ask is filed", () => filed().length === 1);
		// The daemon's mark that the ask is being released.
		writeFileSync(join(asks(), `${String(filed()[0]?.id)}.releasing`), "");
		stop.abort();

		expect(await ended).toEqual({
			state: "stopped",
			why: "stopped once Joel had said yes, with its command running; how that ended isn't known",
		});
		expect(released, "the release wasn't said once").toBe(1);
	});

	it("says the answer, not a stop, when it is stopped with its answer already written", async () => {
		const stop = new AbortController();
		let released = 0;
		const ended = fileRoomAsk(
			body(),
			filing({ signal: stop.signal, released: () => released++ }),
		);
		await until("the ask is filed", () => filed().length === 1);
		const id = String(filed()[0]?.id);
		// Written and stopped in one turn, so the stop is heard first.
		writeFileSync(
			join(asks(), `${id}.answer.json`),
			JSON.stringify({ version: 1, id, state: "ran", exit: 0, why: "" }),
		);
		stop.abort();

		expect(await ended).toEqual({ state: "ran", exit: 0, why: "" });
		expect(released, "the release wasn't said once").toBe(1);
	});
});

describe("what pi-room-ask is asked", () => {
	it("is a filing with where the ask came from", () => {
		expect(
			roomAskAsked([
				"file",
				"--from",
				"room-8",
				"--session",
				"ABC123",
				"--quest",
				"QEST-1",
				"--quest-title",
				"Read the registry",
				"--told",
				"gateway-card",
			]),
		).toEqual({
			machine: "room-8",
			session: "ABC123",
			quest: { id: "QEST-1", title: "Read the registry" },
			told: "gateway-card",
		});
		expect(roomAskAsked(["file", "--from", "room-8"])).toEqual({
			machine: "room-8",
		});
	});

	it("is help wherever --help or -h is said", () => {
		expect(roomAskAsked(["--help"])).toEqual({ help: true });
		expect(roomAskAsked(["file", "--from", "room-8", "-h"])).toEqual({
			help: true,
		});
	});

	it.each([
		[[], 'say what to do: "file", or --help'],
		[["send"], 'send is nothing it does; it files an ask with "file"'],
		[["file"], "--from must name the machine the ask came from"],
		[["file", "--from"], "--from needs a value"],
		[["file", "--to", "room-8"], "--to is no option of file"],
		[["file", "--from", "room-8", "--from", "room-9"], "--from is said twice"],
		[
			["file", "--from", "room-8", "--quest", "QEST-1"],
			"--quest and --quest-title go together",
		],
	])("is wrong, and says how, for %j", (words, wrong) => {
		expect(roomAskAsked(words)).toEqual({ wrong });
	});
});
