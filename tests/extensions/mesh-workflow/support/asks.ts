/**
 * What the tests of a session's asks held true share: a session with
 * somewhere to keep looks and to-dos and its looks clock in the test's
 * hands, a look and a to-do to raise, and the steward above it.
 */

import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, vi } from "vitest";
import { askOpened, asOmni } from "../../../../lib/mesh/ask.ts";
import {
	askOfLook,
	type KeptAsk,
	keepAsk,
	lookOfAsk,
	toDoOfAsk,
} from "../../../../lib/mesh/asks-kept.ts";
import {
	type Look,
	looksIn,
	pointAt,
} from "../../../../lib/mesh/looks/looks.ts";
import type { Message } from "../../../../lib/mesh/message.ts";
import { createPresences } from "../../../../lib/mesh/presence.ts";
import { folderTransport } from "../../../../lib/mesh/transport.ts";
import {
	fixture,
	fromElsewhere,
	noNode,
	session,
	startSession,
} from "./mesh.ts";
import { passes } from "./passes.ts";

/** Hand the clock back and forget the passes begun, after each case. */
export function useAsksClock(): void {
	afterEach(() => {
		vi.useRealTimers();
		passes.length = 0;
	});
}

export const MARK = "7M6JKG, said by the mesh: ";
export const QUEST = "QEST-20261021-7M6JKG";
export const POINTER = { session, quest: QUEST };

export const PAGE = {
	kind: "page",
	target: "https://example.com/status-bar",
	title: "The status bar at narrow widths",
	happened: "Your status bar keeps the model at 76 columns.",
	matters: "It showed only the folder there",
	act: "Try the Bar",
	choices: ["Keep It", "Roll It Back"],
	follows: ["It stays as it is.", "I put the old bar back tonight."],
};

export const TO_DO = {
	id: "eero-login",
	title: "Log in to eero",
	why: "Only Joel has the account",
	minutes: 2,
	doneWhen: { by: "person" },
	steps: ["Open the app", "Sign in"],
};

export const looks = () => join(fixture.root, "looks");
export const waiting = () => join(fixture.root, "waiting");

/** Every message kept in the fixture's folder, oldest first. */
export function kept(): Message[] {
	const transport = folderTransport(join(fixture.paths.mesh, "messages"));
	return transport.ids().flatMap((id) => transport.read(id) ?? []);
}

/** The files of the asks kept until closed. */
export function asksKept(): string[] {
	try {
		return readdirSync(join(fixture.paths.mesh, "asks")).filter((name) =>
			name.endsWith(".json"),
		);
	} catch {
		return [];
	}
}

/**
 * A session with somewhere to keep looks and to-dos, its two tools,
 * and its looks clock in the test's hands: `pass` is a minute gone.
 */
export async function telling() {
	fixture.paths = { ...fixture.paths, looks: looks(), waiting: waiting() };
	vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
	const { tools } = await startSession(noNode());
	const call = (tool: string) => async (params: Record<string, unknown>) => {
		const answer = await tools.get(tool)?.execute("call-1", params);
		return answer?.content[0]?.text ?? "";
	};
	return {
		show: call("show_person"),
		raise: call("mesh_wait"),
		/**
		 * A minute gone and the pass it began over, with `lines` messages
		 * kept in all by then.
		 */
		pass: async (lines: number) => {
			await vi.advanceTimersByTimeAsync(60_000);
			expect(passes, "the pass began").toHaveLength(1);
			await Promise.all(passes.splice(0));
			expect(kept()).toHaveLength(lines);
		},
	};
}

/** Rewrite the one look on the list as having left it some way. */
export function left(over: Partial<Look>): void {
	const [look] = looksIn(looks());
	writeFileSync(
		join(looks(), `${look?.id}.json`),
		JSON.stringify({ ...look, ...over }),
	);
}

/** Another look's title and target, for one that stands beside the page's. */
export const OTHER = [
	"The gate's widget",
	"https://example.com/gate-widget",
] as const;

/**
 * A look that stood ten minutes before the session was told of any.
 * A pass opens asks last, after every close and once it has chosen
 * which to open, so this one's line having come says the pass judged
 * everything else: a case that wants nothing said of something else
 * waits for it.
 */
export const longStanding = (title = PAGE.title, target = PAGE.target) =>
	pointAt(
		looks(),
		{
			kind: "page",
			target,
			title,
			why: "It showed only the folder there.",
			ask: "Try the bar.",
		},
		POINTER,
		new Date(Date.now() - 10 * 60_000),
	);

/**
 * The ask of the look or to-do `of` names, which is nowhere to be
 * read now, as `from` opened and kept it before this session began:
 * the line that opened it, its record on it, and the file kept for
 * it, `over` what that file says.
 */
export function keptBefore(
	from: string,
	over: Partial<KeptAsk> = {},
	of = askOfLook("gone-look"),
): Message {
	const toDo = toDoOfAsk(of);
	const record = askOpened(
		toDo
			? {
					kind: "unblock",
					from: { cell: from, hypha: toDo.quest },
					title: TO_DO.title,
					matters: TO_DO.why,
					steps: TO_DO.steps,
					thread: toDo.id,
				}
			: {
					kind: "look",
					from: { cell: from },
					title: "The old bar",
					thread: lookOfAsk(of) ?? "",
				},
	);
	const opened = fromElsewhere({
		from,
		to: ["@5GV2AH"],
		text: "For the person, a look: The old bar",
		omni: asOmni(record),
	});
	keepAsk(join(fixture.paths.mesh, "asks"), {
		of,
		ask: record.id,
		message: opened.id,
		from,
		at: new Date().toISOString(),
		said: "0".repeat(32),
		...over,
	});
	return opened;
}

/** The steward, having stopped the session, or stopping it no longer. */
export function steward(stops: boolean): void {
	createPresences(join(fixture.paths.mesh, "presence")).publish({
		session: "session-s",
		addresses: ["5GV2AH"],
		groups: [],
		worksOn: "",
		owns: [],
		busy: false,
		...(stops
			? { stops: [{ address: "7M6JKG", at: new Date().toISOString() }] }
			: {}),
		at: new Date().toISOString(),
	});
}
