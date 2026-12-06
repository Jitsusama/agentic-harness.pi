/**
 * Talks followed: each steer that carries an id, from the moment this
 * session takes it to its reply, written to its talk file as it goes
 * (lib/mesh/talk.ts has the shape).
 *
 * A talk opens when its steer is delivered, and is taken when the
 * steer's message reaches the conversation: a busy session hands it to
 * pi to read after its current tool, and a run in its last turn can
 * end before pi does, so pi starts a new run for it. Only a taken talk
 * hears the run's steps and reply. One taken into a run already
 * working closes at the first text written after it, since the person
 * asked to be answered first and what follows is the run's own work.
 * One that starts its run is replied by its first text too, at once,
 * and closes when that run settles: replied again with the last text
 * written since when the run went on past its first reply, or failed
 * when the run was stopped or wrote nothing. A reader takes a talk's
 * last reply. What concludes within
 * CAME_MS of the reply, before the next talk, is added as what came
 * of it; that is loose, since a conclusion in that hour need not be
 * the one the talk asked for.
 *
 * A replied talk is over once the session moves on from it: when a
 * newer talk to its address is replied, even after a reload or a
 * rollover, since the files say which are replied, or when the session
 * ends for good (endsForGood).
 * Its own work carrying on is not moving on, or the desktop's sign of
 * an unread answer would go as soon as it came.
 */

import type { EventBus } from "@earendil-works/pi-coding-agent";
import { onReplyWithheld } from "../../lib/internal/session/withheld.ts";
import type { Steer } from "../../lib/mesh/steer.ts";
import {
	overTalks,
	pruneTalks,
	sayTalk,
	type TalkEvent,
} from "../../lib/mesh/talk.ts";

/** How often a talk says which step it is on, at most. */
export const READING_MS = 30_000;
/** How often a talk says its reply so far, at most. */
export const REPLYING_MS = 1_000;
/** How long after its reply a talk hears what came of it. */
export const CAME_MS = 60 * 60 * 1000;

/** Why a replied talk is over once a newer one is replied. */
const NEWER = "a newer talk was answered";
/**
 * Why a talk handed to a session its person holds gets no reply. It
 * says the words are kept, or a sender reading `failed` sends them
 * again.
 */
const HELD =
	"its person paused this session, so it starts no run; the words are kept and read once they resume it, so they need no sending again";
/** Why a replied talk is over once its session ends for good. */
const ENDED = "the session ended";

/** What following talks needs from its session. */
export interface TalksHost {
	/** The session answering, as it stands when a talk opens. */
	readonly session: () => string;
	/** The clock, in milliseconds; the system's unless a test sets one. */
	readonly now?: () => number;
	/** The inboxes the session answers from, for its talks when it ends. */
	readonly inboxes?: () => readonly string[];
	/**
	 * A talk's line could not be written, said once for each run of
	 * failed lines: whoever sent it may read nothing back, and until now
	 * nothing on the session said so, which left an empty talk on a room
	 * with no sign of its cause.
	 */
	readonly unwritten?: (id: string, inbox: string, why: string) => void;
}

/** The talks one session follows. */
export interface Talks {
	/**
	 * A steer was delivered as this message: open its talk, when it
	 * carries an id.
	 */
	opened(steer: Steer, inbox: string, message: string): void;
	/**
	 * The talk just opened under this id was handed to a session its
	 * person holds: it starts no run, so no reply is coming, and its
	 * file says so rather than standing at delivered for good.
	 */
	held(id: string | undefined): void;
	/** The person's message reached the conversation, with its text. */
	heard(text: string): void;
	/** The run began a step, such as a tool. */
	step(step: string): void;
	/** The reply as it stands while it is written. */
	writing(text: string): void;
	/** A message the session finished writing, with its text. */
	wrote(text: string): void;
	/**
	 * A message the session wrote was withheld once finished, with what
	 * stands in its place: a talk it replied is replied by that instead,
	 * and one it closed opens again, so what the run writes next replies
	 * it, unless a newer talk has opened since.
	 */
	withheld(was: string, instead: string): void;
	/** The run settled, stopped or not. */
	settled(aborted: boolean): void;
	/**
	 * Something came of the talks answered since the last one opened,
	 * within CAME_MS, such as a plan concluded: one answered early in a
	 * run and those its run's end closed alike.
	 */
	came(what: string, ref?: string): void;
	/** The session ended for good: its replied talks are over. */
	ended(): void;
}

interface Open {
	readonly inbox: string;
	readonly id: string;
	readonly since: number;
	/** The message it was delivered as, to know it when it is taken. */
	readonly message: string;
	taken: boolean;
	/** Taken into a run already working, so its first text replies. */
	intoWork: boolean;
	reply: string;
	/** Its last line failed to be written, which was said. */
	unwritten?: boolean;
	/** The last stage said of it, and the last reply, so none is said twice. */
	last?: TalkEvent["stage"];
	replied?: string;
	/** The reply so far last said, so the same text is said once. */
	said?: string;
	reading?: number;
	replying?: number;
}

/** How many talks replied last a withheld reply is matched against. */
const RECENT = 8;

interface Answered {
	readonly talk: Open;
	readonly at: number;
}

/** Following talks, starting with none. */
export function createTalks(host: TalksHost): Talks {
	const now = host.now ?? Date.now;
	let open: Open[] = [];
	let answered: Answered[] = [];
	/**
	 * The talks the run under way replied, newest last, kept apart from
	 * `answered`, which a new talk empties, so a reply withheld after a
	 * talk had it still finds that talk. A run's end empties it, so a
	 * later run's reply never rewrites an earlier one's talk.
	 */
	let recent: Open[] = [];
	/**
	 * What stands in the run's withheld replies, so the run's text
	 * written as one, when pi hands the mesh the stand-in rather than
	 * the reply, leaves a talk open for the text the run writes next.
	 */
	const standIns = new Set<string>();
	/** The run is over: what it replied and withheld is no longer matched. */
	const runOver = () => {
		recent = [];
		standIns.clear();
	};
	/** Whether the run under way has stepped or written yet. */
	let working = false;
	const taken = () => open.filter((talk) => talk.taken);

	/** The inboxes talks were delivered from, here or before a reload. */
	const inboxes = new Set<string>();

	const close = (closing: readonly Open[]) => {
		const at = now();
		answered = [...answered, ...closing.map((talk) => ({ talk, at }))];
		open = open.filter((talk) => !closing.includes(talk));
	};

	/** Reply to a talk, which ends the talks its session replied before. */
	const reply = (talk: Open, text: string) => {
		say(talk, { stage: "replied", text });
		try {
			overTalks(talk.inbox, NEWER, talk.id, new Date(now()));
		} catch {
			// An earlier talk left as replied is the desktop's sign kept a while
			// longer; the next reply or the session's end tries again.
		}
	};

	/**
	 * Close the talks a run already answered as they stand, since what it
	 * writes once a newer talk is taken answers that one.
	 */
	const settleAnswered = (talks: readonly Open[]) => {
		const answeredHere = talks.filter((talk) => talk.reply);
		for (const talk of answeredHere) {
			if (talk.last !== "replied" || talk.replied !== talk.reply) {
				reply(talk, talk.reply);
			}
		}
		close(answeredHere);
	};

	const say = (talk: Open, event: TalkEvent) => {
		talk.last = event.stage;
		if (event.stage === "replied") {
			talk.replied = event.text;
			recent = [...recent.filter((one) => one !== talk), talk].slice(-RECENT);
		}
		try {
			sayTalk(talk.inbox, talk.id, event, new Date(now()));
			// Written again, so a later failure is a loss of its own to say.
			talk.unwritten = false;
		} catch (error) {
			// The session answers all the same; only the sender reads nothing,
			// which is said once a run of failed lines rather than at each.
			if (talk.unwritten) return;
			talk.unwritten = true;
			host.unwritten?.(
				talk.id,
				talk.inbox,
				error instanceof Error ? error.message : String(error),
			);
		}
	};

	return {
		opened(steer, inbox, message) {
			if (!steer.id) return;
			try {
				pruneTalks(inbox, now());
			} catch {
				// Pruning waits for the next talk opened here.
			}
			const talk: Open = {
				inbox,
				id: steer.id,
				since: now(),
				message: message.trim(),
				taken: false,
				intoWork: false,
				reply: "",
			};
			open = [...open.filter((one) => one.id !== talk.id), talk];
			answered = [];
			inboxes.add(inbox);
			say(talk, {
				stage: "delivered",
				session: host.session(),
				text: steer.text,
				...(steer.from ? { from: steer.from } : {}),
				...(steer.at ? { sentAt: steer.at } : {}),
				...(steer.re ? { re: steer.re } : {}),
			});
		},
		held(id) {
			const talk = open.find((one) => one.id === id && !one.taken);
			if (talk === undefined) return;
			say(talk, { stage: "failed", why: HELD });
			open = open.filter((one) => one !== talk);
		},
		heard(text) {
			const said = text.trim();
			if (said === "") return;
			const before = taken();
			let came = false;
			for (const talk of open) {
				if (talk.taken || !said.includes(talk.message)) continue;
				talk.taken = true;
				talk.intoWork = working;
				came = true;
			}
			if (came) settleAnswered(before);
		},
		step(step) {
			working = true;
			const moment = now();
			for (const talk of taken()) {
				if (talk.reading !== undefined && moment - talk.reading < READING_MS) {
					continue;
				}
				talk.reading = moment;
				say(talk, {
					stage: "reading",
					after: `${step}, ${howLong(moment - talk.since)}`,
				});
			}
		},
		writing(text) {
			if (text.trim() === "") return;
			working = true;
			const moment = now();
			for (const talk of taken()) {
				if (
					talk.said === text ||
					(talk.replying !== undefined && moment - talk.replying < REPLYING_MS)
				) {
					continue;
				}
				talk.replying = moment;
				talk.said = text;
				say(talk, { stage: "replying", text });
			}
		},
		wrote(text) {
			const said = text.trim();
			if (said === "") return;
			working = true;
			const first = taken().filter((talk) => talk.intoWork);
			for (const talk of first) reply(talk, said);
			// A stand-in answers for now; what the run writes next replies.
			if (first.length > 0 && !standIns.has(said)) close(first);
			for (const talk of taken()) {
				if (!talk.reply && !first.includes(talk)) reply(talk, said);
				talk.reply = said;
			}
		},
		withheld(was, instead) {
			const text = was.trim();
			const now = instead.trim();
			if (text === "" || now === "") return;
			standIns.add(now);
			for (const talk of new Set([...open, ...recent])) {
				if (talk.said === text) talk.said = now;
				if (talk.reply === text) talk.reply = now;
				if (talk.replied !== text) continue;
				// Said again as it stands, never ending a newer talk as a reply does.
				say(talk, { stage: "replied", text: now });
				// Closed on the withheld text with no newer talk since, it opens
				// again, so what the run writes instead replies it.
				if (answered.some((one) => one.talk === talk)) {
					answered = answered.filter((one) => one.talk !== talk);
					talk.reply = now;
					open = [...open, talk];
				}
			}
		},
		settled(aborted) {
			working = false;
			const closing = taken();
			// A talk its run never took waits for the run pi starts for it.
			if (closing.length === 0) {
				runOver();
				return;
			}
			for (const talk of closing) {
				if (aborted) say(talk, { stage: "failed", why: "stopped" });
				else if (talk.reply) {
					if (talk.last !== "replied" || talk.replied !== talk.reply) {
						reply(talk, talk.reply);
					}
				} else say(talk, { stage: "failed", why: "the run wrote no reply" });
			}
			close(closing);
			runOver();
		},
		came(what, ref) {
			const moment = now();
			const recent = answered
				.filter(({ at }) => moment - at < CAME_MS)
				.map(({ talk }) => talk);
			for (const talk of [...taken(), ...recent]) {
				say(talk, { stage: "came", what, ...(ref ? { ref } : {}) });
			}
		},
		ended() {
			const at = new Date(now());
			for (const inbox of new Set([...inboxes, ...(host.inboxes?.() ?? [])])) {
				try {
					overTalks(inbox, ENDED, undefined, at);
				} catch {
					// An inbox that can't be read keeps its sign; nothing here can
					// try again, and the launcher still reads the talk as replied.
				}
			}
		},
	};
}

/** What else is happening to a session as it shuts down. */
export interface ShuttingDown {
	/** It parked, for its holder to wake. */
	readonly parked: boolean;
	/** Its holder starts it again at once, as a restart in place does. */
	readonly restarting: boolean;
}

/**
 * Whether a shutdown ends the session for good: pi quitting, with no
 * park or restart in place to bring it back. A reload, and a rollover
 * (`new` or `resume`, which carries the conversation on in a fresh
 * log), don't.
 */
export function endsForGood(event: unknown, how: ShuttingDown): boolean {
	const quit =
		typeof event === "object" &&
		event !== null &&
		"reason" in event &&
		event.reason === "quit";
	return quit && !how.parked && !how.restarting;
}

/**
 * Talks that hear each reply another extension withholds once written,
 * as the session-ending guard says it on the bus. Returns a disposer.
 */
export function followWithheld(
	bus: EventBus | undefined,
	talks: Talks,
): () => void {
	return onReplyWithheld(bus, ({ was, now }) => {
		talks.withheld(assistantText(was), assistantText(now));
	});
}

/** The text a message carries, when it is the assistant's. */
export function assistantText(message: unknown): string {
	return textAs(message, "assistant");
}

/** The text a message carries, when it is the person's. */
export function userText(message: unknown): string {
	return textAs(message, "user");
}

function textAs(message: unknown, role: string): string {
	if (typeof message !== "object" || message === null) return "";
	if (!("role" in message) || message.role !== role) return "";
	const content = "content" in message ? message.content : undefined;
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part: unknown) =>
			typeof part === "object" &&
			part !== null &&
			"type" in part &&
			part.type === "text" &&
			"text" in part &&
			typeof part.text === "string"
				? part.text
				: "",
		)
		.join("");
}

const KINDS: Record<string, string> = {
	QEST: "quest",
	PLAN: "plan",
	RSCH: "research",
	BRIF: "brief",
	RPRT: "report",
};

/** What the session's screen says of a talk whose lines can't be written. */
export function talkUnwritten(id: string, inbox: string, why: string): string {
	return `Talk: ${id} was heard, but a line of it couldn't be written back to ${inbox} (${why}), so whoever sent it may not read how it went.`;
}

/** What ending a quest or document reads as in a talk: "plan concluded". */
export function ended(id: string, how: string): string {
	const kind = KINDS[id.split("-")[0] ?? ""];
	return kind ? `${kind} ${how}` : how;
}

/** How long, as the desktop says it: seconds under a minute, then minutes. */
function howLong(ms: number): string {
	const seconds = Math.max(0, Math.round(ms / 1000));
	return seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
}
