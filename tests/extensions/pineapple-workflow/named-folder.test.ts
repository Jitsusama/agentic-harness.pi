/**
 * The safe word as a session runs it where what started pi named the
 * stops' folder: the whole extension over a stand-in pi, since a room
 * seat's stops are only as safe as the folder it truly reads.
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import pineappleWorkflow from "../../../extensions/pineapple-workflow/index.ts";
import {
	readAgainWords,
	STOPS_FOLDER_VARIABLE,
	unreadWords,
} from "../../../lib/internal/pineapple/stops.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";
import { until } from "../../support/until.ts";

describe("the safe word where pi is told the stops' folder", () => {
	let root: string;
	let told: string;
	let pi: FakePi;
	const notified: string[] = [];

	/** A stop on everything that is enforced. */
	const live = {
		id: "one",
		shadow: false,
		reaches: ["everything"],
		resumed: null,
	};

	const ctx = () => ({
		cwd: root,
		hasUI: true,
		ui: { notify: (text: string) => notified.push(text) },
		sessionManager: { getSessionId: () => "session-1" },
		isIdle: () => true,
	});

	const fire = async (event: string, data: object = {}) => {
		let last: unknown;
		for (const handler of pi.recorded.handlers.get(event) ?? []) {
			last = await handler({ type: event, ...data }, ctx());
		}
		return last;
	};

	const call = (toolName: string, input: object) =>
		fire("tool_call", { toolName, input });

	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), "pineapple-told-"));
		told = join(root, "told");
		mkdirSync(told);
		vi.stubEnv(STOPS_FOLDER_VARIABLE, told);
		vi.stubEnv("XDG_STATE_HOME", join(root, "state"));
		notified.length = 0;
		pi = fakePi();
		pineappleWorkflow(pi);
	});

	afterEach(async () => {
		await fire("session_shutdown");
		vi.unstubAllEnvs();
	});

	it("refuses a write into the folder it was told", async () => {
		expect(await call("write", { path: join(told, "a.json") })).toMatchObject({
			block: true,
		});
	});

	it("still refuses a write among the records under the state folder", async () => {
		expect(
			await call("write", {
				path: join(root, "state", "pineapple", "stops", "a.json"),
			}),
		).toMatchObject({ block: true });
	});

	it("holds a push by a stop in the folder it was told", async () => {
		writeFileSync(join(told, "one.json"), JSON.stringify(live));

		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });
	});

	// The folder pi is told is the reader's to write, not pi's, so what
	// a shadow stop would have refused is written among pi's own records.
	it("writes what a shadow stop there would have refused under the state folder", async () => {
		writeFileSync(
			join(told, "one.json"),
			JSON.stringify({ id: "one", shadow: true, reaches: ["everything"] }),
		);

		expect(
			await call("bash", { command: "git push origin main" }),
		).toBeUndefined();

		expect(
			readFileSync(
				join(root, "state", "pineapple", "would-refuse.jsonl"),
				"utf8",
			),
		).toContain('"one"');
		expect(readdirSync(told)).toEqual(["one.json"]);
	});

	it("writes the hold a shadow stop there would have sent under the state folder", async () => {
		writeFileSync(
			join(told, "one.json"),
			JSON.stringify({ id: "one", shadow: true, reaches: ["everything"] }),
		);
		const log = join(root, "state", "pineapple", "would-hold.jsonl");

		await fire("session_start");

		await until("the would-be hold to be written", () => existsSync(log));
		expect(readFileSync(log, "utf8")).toContain('"stop":"one"');
		expect(readdirSync(told)).toEqual(["one.json"]);
	});

	it("lets a push go where the folder it was told holds no stop, whatever lies under the state folder", async () => {
		const under = join(root, "state", "pineapple", "stops");
		mkdirSync(under, { recursive: true });
		writeFileSync(
			join(under, "one.json"),
			JSON.stringify({ id: "one", shadow: false, reaches: ["everything"] }),
		);

		expect(
			await call("bash", { command: "git push origin main" }),
		).toBeUndefined();
	});

	it("says once, in its log and on its screen, that the folder can't be read", async () => {
		rmSync(told, { recursive: true });

		await fire("session_start");
		await fire("session_start");

		expect(
			pi.recorded.entries.filter(
				(entry) => entry.customType === "pineapple-stops-unread",
			),
		).toEqual([
			{ customType: "pineapple-stops-unread", data: { folder: told } },
		]);
		expect(notified).toEqual([unreadWords(told)]);
	});

	it("says once that the folder reads again, and holds by what stands there from then", async () => {
		rmSync(told, { recursive: true });
		await fire("session_start");
		mkdirSync(told);

		await fire("session_start");
		await fire("session_start");

		expect(notified).toEqual([unreadWords(told), readAgainWords(told)]);
		expect(pi.recorded.entries.map((entry) => entry.data)).toEqual([
			{ folder: told },
			{ folder: told, readAgain: true },
		]);
		writeFileSync(join(told, "one.json"), JSON.stringify(live));
		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });
	});

	// HBZALA's third condition (72c7eccd): a stop put before the folder
	// went still holds while it can't be listed.
	it("still holds a push by the stop it last read once the folder can't be listed", async () => {
		writeFileSync(join(told, "one.json"), JSON.stringify(live));
		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });

		rmSync(told, { recursive: true });

		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });
	});

	// Its fourth: the folder is the one pi was started with, whatever
	// its environment is made to say later.
	it("goes on reading the folder it was started with when the variable changes later", async () => {
		writeFileSync(join(told, "one.json"), JSON.stringify(live));
		const other = join(root, "other");
		mkdirSync(other);

		vi.stubEnv(STOPS_FOLDER_VARIABLE, other);

		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });
		expect(await call("write", { path: join(told, "a.json") })).toMatchObject({
			block: true,
		});
	});

	it("still says on its screen that the folder can't be read where its log takes no entry", async () => {
		pi = fakePi({
			appendEntry: () => {
				throw new Error("This extension ctx is stale");
			},
		});
		pineappleWorkflow(pi);
		rmSync(told, { recursive: true });

		await fire("session_start");

		expect(notified).toEqual([unreadWords(told)]);
	});

	it("says nothing of a folder it reads", async () => {
		await fire("session_start");

		expect(pi.recorded.entries).toEqual([]);
		expect(notified).toEqual([]);
	});
});
