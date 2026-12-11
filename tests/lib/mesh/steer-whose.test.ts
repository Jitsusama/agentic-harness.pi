/**
 * Whose words a session is given: a steer the machine, a peer agent or
 * a program wrote reaches it as the person's lines do, and is told
 * from theirs by its frame and by how its words open.
 */
import { describe, expect, it } from "vitest";
import { isOthersSteerText } from "../../../lib/mesh/steer-whose.ts";

describe("whether words a session is given are a steer someone else wrote", () => {
	it("names the machine's and a peer agent's", () => {
		expect(
			isOthersSteerText(
				"[Said by this machine's mycelium node, not by the person, through this session's steer inbox.]\n\nhi",
			),
			"the machine's",
		).toBe(true);
		expect(
			isOthersSteerText(
				"[Ospht4 is asking from outside this window: answer first.]\n\nhi",
			),
			"a peer agent's",
		).toBe(true);
	});

	it("names them under the harness's header, as they are framed now", () => {
		expect(
			isOthersSteerText(
				"[Automated message, no human input: asked by abc123, not by the person, through this session's steer inbox.] Please answer first.\n\nhi",
			),
			"a peer agent's",
		).toBe(true);
		expect(
			isOthersSteerText(
				"[Automated message, no human input: said by this machine's mycelium node, not by the person, through this session's steer inbox.]\n\nhi",
			),
			"the machine's",
		).toBe(true);
		expect(
			isOthersSteerText(
				"[Automated message, no human input: background jobs are reporting.] not by the person, through this session's steer inbox",
			),
			"another automated turn whose body holds the words",
		).toBe(false);
	});

	it("names what a program sent under the person's name: words that open with the harness's header", () => {
		// A launcher's own act, as reopening every session after a
		// restart, puts the same words to each: no person typed them.
		for (const asker of ["The person", "Joel"])
			expect(
				isOthersSteerText(
					`[${asker} is asking from outside this window: answer first, in a line or two, then do what is asked.]\n\n[Automated message, no human input: the machine restarted, and the launcher reopened this session.] Carry on.`,
				),
				asker,
			).toBe(true);
		expect(
			isOthersSteerText(
				"[Joel is asking from outside this window while this session works: answer first, or carry on if nothing is.]\n\n  [Automated message, no human input: a timer fired.] Look.",
			),
			"while it works, and after white space",
		).toBe(true);
		expect(
			isOthersSteerText(
				"[Joel is asking from outside this window: answer first.]\n\nwhy did it say [Automated message, no human input: a job ended.] twice?",
			),
			"the person quoting the header within their own words",
		).toBe(false);
	});

	it("takes the header's opening alone, as words under no frame are read", () => {
		expect(
			isOthersSteerText(
				"[Joel is asking from outside this window: answer first.]\n\n[Automated message, no human input: reopened] carry on",
			),
			"a header its program didn't close with a full stop",
		).toBe(true);
		// Known and kept: nothing tells a header the person pasted first
		// from one a program wrote, so such a line reads as a program's.
		expect(
			isOthersSteerText(
				"[Joel is asking from outside this window: answer first.]\n\n[Automated message, no human input: a job ended.] why three times?",
			),
			"the person's words that open with a pasted header",
		).toBe(true);
	});

	it("names none of the person's, nor words merely mentioning the phrase", () => {
		for (const asker of ["The person", "Joel", "JOEL", "Person"])
			expect(
				isOthersSteerText(
					`[${asker} is asking from outside this window: answer first.]\n\nhi`,
				),
				asker,
			).toBe(false);
		expect(
			isOthersSteerText("[note] someone is asking from outside this window"),
			"the phrase after a closed bracket",
		).toBe(false);
		expect(isOthersSteerText("are you back?"), "plain words").toBe(false);
	});
});
