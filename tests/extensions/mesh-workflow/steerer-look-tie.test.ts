/**
 * An answer from away that names a look, on a machine where the look
 * also stands as a want (look-want.ts): the look's record takes the
 * answer, and its want must go with it, with the session's looks said
 * at once and not at the clock's next tick. Until 12 December the want
 * stood on, a row he could answer twice.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventBus } from "@earendil-works/pi-coding-agent";
import { afterEach, describe, expect, it } from "vitest";
import { raiseLook } from "../../../extensions/mesh-workflow/look-want.ts";
import type { MeshState } from "../../../extensions/mesh-workflow/peer/mesh.ts";
import { createSteerer } from "../../../extensions/mesh-workflow/peer/steerer.ts";
import { type Host, installHost } from "../../../lib/core/session/host.ts";
import { withSession } from "../../../lib/core/session/index.ts";
import {
	forgetWants,
	type GivenAnswer,
	onWants,
	SEEN,
	sessionWants,
	type WantEvent,
} from "../../../lib/internal/session/wants.ts";
import {
	clearLook,
	type Look,
	looksIn,
	type Pointing,
	pointAt,
} from "../../../lib/mesh/looks/looks.ts";
import { inboxOf } from "../../../lib/mesh/steer.ts";

const ADDRESS = "A1B2C3";
const SESSION = "s-look-tie";

let roots: string[] = [];
afterEach(() => {
	withSession(SESSION, () => forgetWants());
	for (const root of roots) rmSync(root, { recursive: true, force: true });
	roots = [];
});

/** A folder of this case's own, gone when it ends. */
function folder(): string {
	const made = mkdtempSync(join(tmpdir(), "steerer-look-tie-"));
	roots.push(made);
	return made;
}

const page: Pointing = {
	kind: "page",
	target: "https://example.test/tie",
	title: "The tie",
	why: "The list is live.",
	ask: "Nothing, just to see.",
};
const asking: Pointing = {
	...page,
	ask: "Keep it?",
	choices: ["Keep It", "Roll It Back"],
};

/** An idle session whose looks lie in `looks`, and what reached it. */
function sessionHolding(looks: string) {
	const sent: string[] = [];
	const said: string[][] = [];
	const state = {
		peer: {
			addresses: [ADDRESS],
			session: SESSION,
			setLooks: (held: readonly Look[]) => {
				said.push(held.map((look) => `${look.title}: ${look.state}`));
			},
		},
		paths: { looks },
		pausing: {
			act: () => undefined,
			talked: () => undefined,
			ahead: () => undefined,
			paused: false,
		},
		ordering: { order: () => undefined },
		moving: { cancel: () => undefined },
		talks: { opened: () => undefined, turned: () => undefined },
		ctx: { isIdle: () => true, hasUI: false },
		pi: {
			sendUserMessage: (text: string) => sent.push(text),
			on: () => undefined,
			events: { emit: () => undefined, on: () => () => undefined },
		},
		steering: undefined,
		steerRoot: undefined,
	};
	// The steerer is wired against the whole peer state; these are the
	// parts an answer to a look reaches.
	const m = state as unknown as MeshState;
	return { m, sent, said };
}

/** Raise `look` as the session's want, answering what its wants then say. */
function raisedAsWant(look: Look): WantEvent[] {
	const bus = createEventBus();
	const heard: WantEvent[] = [];
	onWants(bus, (want) => heard.push(want));
	withSession(SESSION, () => {
		sessionWants().bind(bus);
		raiseLook(look, () => undefined);
	});
	return heard;
}

/** Hand the session his answer to `look` from away, as its inbox does. */
function answered(
	one: ReturnType<typeof sessionHolding>,
	look: Look,
	given: GivenAnswer,
	raised = look.raised,
): void {
	createSteerer(one.m).answerFromAway(
		{
			text: "",
			act: "answer",
			from: "joel",
			look: look.id,
			given,
			...(raised === undefined ? {} : { raised }),
			file: "f",
			id: "a1",
		},
		inboxOf(folder(), ADDRESS),
	);
}

describe("an answer from away that names a look also said as a want", () => {
	it("lowers the look's want and says the session's looks at once", () => {
		const looks = folder();
		const look = pointAt(looks, asking, { session: SESSION });
		const heard = raisedAsWant(look);
		const one = sessionHolding(looks);
		expect(heard.at(-1)).toMatchObject({ said: "Look: The tie" });

		answered(one, look, { value: "Keep It" });

		expect(looksIn(looks).map((held) => held.how)).toEqual([
			"answered: Keep It",
		]);
		expect(one.sent, "the agent hears the pick once").toHaveLength(1);
		expect(heard.at(-1), "the want of a look he answered").toEqual({
			kind: "approval",
			said: null,
		});
		expect(one.said.at(-1)).toEqual(["The tie: resolved"]);
	});

	it("takes a look he saw off his list then, its want with it", () => {
		const looks = folder();
		const look = pointAt(looks, page, { session: SESSION });
		const heard = raisedAsWant(look);
		const one = sessionHolding(looks);

		answered(one, look, { value: SEEN });

		expect(looksIn(looks).map((held) => held.how)).toEqual(["seen"]);
		expect(heard.at(-1), "the want of a look he saw").toEqual({
			kind: "approval",
			said: null,
		});
		expect(one.said.at(-1)).toEqual(["The tie: resolved"]);
	});

	it("lowers the want of a look gone before an answer that nothing took", () => {
		const looks = folder();
		const look = pointAt(looks, asking, { session: SESSION });
		const heard = raisedAsWant(look);
		const one = sessionHolding(looks);
		clearLook(looks, look.id);

		answered(one, look, { value: "Keep It" }, 7);

		expect(one.sent, "an answer to another showing").toEqual([]);
		expect(heard.at(-1), "the want of a look already gone").toEqual({
			kind: "approval",
			said: null,
		});
		expect(one.said.at(-1)).toEqual(["The tie: cleared"]);
	});

	// A shared host runs many sessions, and an answer is taken off a
	// watcher that stands in none of them.
	it("lowers the want in the session's own state where a host runs it", () => {
		const looks = folder();
		const look = pointAt(looks, asking, { session: SESSION });
		const uninstall = installHost({ kind: "pi-durable" } as unknown as Host);

		try {
			const heard = raisedAsWant(look);
			answered(sessionHolding(looks), look, { value: "Keep It" });

			expect(heard.at(-1), "the want of a look he answered").toEqual({
				kind: "approval",
				said: null,
			});
		} finally {
			withSession(SESSION, () => forgetWants());
			uninstall();
		}
	});

	// A parked question folds into a terminal look's place and raises no
	// want: the record's ending is then not the ending of the first look.
	it("leaves the want of a look whose record ended as another showing", () => {
		const looks = folder();
		const look = pointAt(looks, asking, { session: SESSION });
		const heard = raisedAsWant(look);
		const one = sessionHolding(looks);
		const again = pointAt(
			looks,
			{ ...asking, title: "Pointed at again" },
			{ session: SESSION },
		);
		clearLook(looks, again.id);

		answered(one, look, { value: "Keep It" }, 7);

		expect(again.id, "one record, shown twice").toBe(look.id);
		expect(again.raised, "another showing").not.toBe(look.raised);
		expect(heard.at(-1), "the want of the first showing").toMatchObject({
			said: "Look: The tie",
		});
	});

	it("leaves the want of a look whose answer nothing took", () => {
		const looks = folder();
		const look = pointAt(looks, asking, { session: SESSION });
		const heard = raisedAsWant(look);
		const one = sessionHolding(looks);

		answered(one, look, { value: "Keep It" }, 7);

		expect(looksIn(looks).map((held) => held.state)).toEqual(["waiting"]);
		expect(heard.at(-1)).toMatchObject({ said: "Look: The tie" });
	});
});
