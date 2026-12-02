/** The session a spawn's own command resumes, in every form a command may name it. */
import { describe, expect, it } from "vitest";
import { sessionResumedBy } from "../../../../extensions/quest-workflow/verbs/spawn-launcher.ts";

const SESSION = "019a0000-0000-7000-8000-000000000003";
/** Another session's id, in a folder above the log. */
const FOLDER = "019a0000-0000-7000-8000-0000000000ff";

describe("the session a command resumes", () => {
	it.each([
		["by its id", `pi --session ${SESSION}`],
		["beside other flags", `pi --thinking high --session ${SESSION} --x`],
		["with an equals sign", `pi --session=${SESSION}`],
		["after env", `env A=1 pi --session ${SESSION}`],
		[
			"by its log's path",
			`pi --session /logs/2026-12-01T10-00-00-000Z_${SESSION}.jsonl`,
		],
		[
			"by a log under a folder named for another session",
			`pi --session /logs/${FOLDER}/2026-12-01T10-00-00-000Z_${SESSION}.jsonl`,
		],
		[
			"by a quoted path with a space in it",
			`pi --session "/my logs/2026-12-01T10-00-00-000Z_${SESSION}.jsonl"`,
		],
		[
			"by --session-id, as park-workflow reads it",
			`pi --session-id ${SESSION}`,
		],
		["by --session-id=", `pi --session-id=${SESSION} --thinking high`],
		[
			"by a single-quoted path with a space in it",
			`pi --session '/my logs/${FOLDER}/x_${SESSION}.jsonl'`,
		],
	])("reads it %s", (_form, command) => {
		expect(sessionResumedBy(command)).toBe(SESSION);
	});

	it("reads none from a command that resumes nothing", () => {
		expect(sessionResumedBy("pi --thinking high")).toBeUndefined();
	});

	it("answers a named session with no id as it was named", () => {
		expect(sessionResumedBy("pi --session 'work notes'")).toBe("work notes");
	});
});
