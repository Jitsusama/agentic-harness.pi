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
	productionNames,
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
		projects: ["prod-project", "123456789012"],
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
	it("is read as its five fields and nothing more", () => {
		expect(roomAskOf(body({ tree: "/home/joel", from: "optimus" }))).toEqual({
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
	])("is no ask when it is %s", (_what, sent, why) => {
		expect(roomAskOf(sent)).toEqual({ refused: why });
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
	const projects = ["prod-project", "123456789012"];

	it.each([
		[["gcloud", "compute", "instances", "list"], "gcloud"],
		[["/run/current-system/sw/bin/kubectl", "get", "pods"], "kubectl"],
		[["bash", "-c", "cd /tmp && terraform apply"], "terraform"],
		[["env", "X=1", "GSUTIL", "ls"], "gsutil"],
	])(
		"is refused for the tool %j names, wherever the name sits",
		(argv, tool) => {
			expect(reachesProduction(argv, projects)).toBe(
				`its command names ${tool}, which changes a cloud`,
			);
		},
	);

	it("is refused for an image tool beside a push or a copy, and not for a pull", () => {
		expect(reachesProduction(["docker", "push", "example/image"], [])).toBe(
			"its command names docker and push, which send an image",
		);
		expect(reachesProduction(["sh", "-c", "skopeo copy a b"], [])).toBe(
			"its command names skopeo and copy, which send an image",
		);
		expect(reachesProduction(["docker", "pull", "example/image"], [])).toBe(
			undefined,
		);
	});

	it("is refused for a production project's id or number anywhere in a word", () => {
		expect(
			reachesProduction(
				["curl", "https://example.com/v1/projects/prod-project/things"],
				projects,
			),
		).toBe("its command names a production project");
		expect(reachesProduction(["curl", "x?p=123456789012"], projects)).toBe(
			"its command names a production project",
		);
	});

	it("is let through when its words name none of it, an empty project's name matching nothing", () => {
		expect(
			reachesProduction(["curl", "https://example.com/list"], ["", "prod"]),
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
						],
					},
				},
			}),
		);

		expect(productionNames(path)).toEqual([
			"prod-project",
			"123456789012",
			"other",
		]);
	});

	it("are none where the file or its section is missing", () => {
		expect(productionNames(join(runtime, "absent.json"))).toEqual([]);
		expect(productionNames(settings(JSON.stringify({ sections: {} })))).toEqual(
			[],
		);
	});

	it.each([
		["half-saved", '{"sections": {'],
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
			expect(productionNames(settings(text))).toBeUndefined();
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
			"a command naming a cloud tool",
			body({ argv: ["gcloud", "auth", "print-access-token"] }),
			{},
			"its command names gcloud, which changes a cloud, and nothing that may reach production is asked for from another machine",
		],
		[
			"a command naming a production project",
			body({ argv: ["curl", "https://example.com/prod-project"] }),
			{},
			"its command names a production project, and nothing that may reach production is asked for from another machine",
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

	it("takes the ask back when it is stopped before Joel answers", async () => {
		const stop = new AbortController();
		const ended = fileRoomAsk(body(), filing({ signal: stop.signal }));
		await until("the ask is filed", () => filed().length === 1);
		stop.abort();

		expect(await ended).toEqual({
			state: "stopped",
			why: "taken back before Joel answered",
		});
		expect(filed(), "the ask was left behind").toEqual([]);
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
