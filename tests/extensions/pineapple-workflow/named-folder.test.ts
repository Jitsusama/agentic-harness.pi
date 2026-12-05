/**
 * The safe word as a session runs it where what started pi named the
 * stops' folder: the whole extension over a stand-in pi, since a room
 * seat's stops are only as safe as the folder it truly reads.
 */

import {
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
	STOPS_FOLDER_VARIABLE,
	unreadWords,
} from "../../../lib/internal/pineapple/stops.ts";
import { type FakePi, fakePi } from "../../support/fake-pi.ts";

describe("the safe word where pi is told the stops' folder", () => {
	let root: string;
	let told: string;
	let pi: FakePi;
	const notified: string[] = [];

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
		writeFileSync(
			join(told, "one.json"),
			JSON.stringify({
				id: "one",
				shadow: false,
				reaches: ["everything"],
				resumed: null,
			}),
		);

		expect(
			await call("bash", { command: "git push origin main" }),
		).toMatchObject({ block: true });
	});

	// A seat can't write the folder it is told, so what a shadow stop
	// would have refused is written where it can.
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

	it("says nothing of a folder it reads", async () => {
		await fire("session_start");

		expect(pi.recorded.entries).toEqual([]);
		expect(notified).toEqual([]);
	});
});
