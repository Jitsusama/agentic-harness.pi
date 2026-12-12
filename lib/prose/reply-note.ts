/**
 * A standing note on how to write to the person a session works for,
 * and the switch that says which sessions are given it.
 *
 * Replies fail their reader mostly by where they start: from the
 * session's last step, its edits and its labels, rather than from what
 * the reader asked and already knows. Guidance in the system prompt
 * helps a little; the same guidance said where the turn opens helps
 * more. On 10 December, over 40 replies a person had rejected,
 * replayed from logs no wording was tuned on, the note after every
 * message that opened a turn headed off 33 in 100 of his complaints
 * by two of three auditors from different model families, guidance in
 * the system prompt 20, and nothing 10.
 *
 * The note is said as a message when a run starts and is never taken
 * back. A note that rode at the end of each request and was gone from
 * the next was tried first and cost the model its thinking: each
 * thinking block is bound to everything sent before it, the note was
 * part of that when the block was written and absent afterwards, and
 * the API dropped the block as a mismatch, at every step of a turn.
 *
 * It opens by saying it is no signal to stop. A note without that,
 * read at the end of a request mid-turn, ended the turn early at 6 of
 * 40 points where the model had gone on to call a tool. The opening's
 * words are the ones first measured and are kept as they were: "rides
 * on every step"
 * was written for a note at the end of each request and still holds,
 * since the message stays in every request of its run.
 *
 * The words on asking were changed on 12 December. The first words
 * asked for "what you need from them, put as a question", and replies
 * took that as a call to ask: over 20 replies the person had simply
 * acted on, the replayed reply opened on a question 14 times with the
 * note and once with nothing, mostly leave for the next plain step.
 * The words now say which choices are the session's and which are the
 * reader's, and to ask before acting on the reader's.
 *
 * They were measured by one auditor, beside the same guidance in the
 * system prompt, on the same replays. The two together opened on a
 * question 5 times in the 20 and headed off 25 in 100 of the
 * complaints, where the guidance alone headed off 23 and nothing 7:
 * beside that guidance the note was not shown to add anything. Over
 * 24 replies that had put to the person a choice that was his, the
 * replayed reply still put it to him at 20 with both and at 21 with
 * nothing. At 40 mid-turn points one model called a tool at 40 and a
 * second at 39, where they did at 40 and 38 with no note. The figures
 * in the second paragraph are for the first words.
 */

/** What the note is kept as in a session's log. */
export const REPLY_NOTE_TYPE = "reply-note";

/** The note, for a reader called `reader`. */
export function replyNote(reader: string): string {
	return [
		`[Standing note from the harness, not typed by ${reader}.`,
		"It rides on every step of your work and is no signal to stop:",
		"while the work of this turn is unfinished, carry on with it and",
		"call your tools exactly as you would have, and do not pause to",
		"report or to ask because of this note.",
		`It applies only when you do write to ${reader}, who reads it once,`,
		"without your session in mind, so write as if they have forgotten",
		"everything before their last message.",
		"The first paragraph is the whole message and stands alone: what",
		"this is about, named so they would recognise it cold; the answer",
		"to what they asked or where the whole effort now stands; what that",
		"means for them; and whether anything needs them.",
		"A choice of method, wording, order or look that the evidence and",
		"what they themselves have told you can settle is yours: settle it",
		"and say what you chose.",
		"Where a choice changes an outcome they care about or cannot be",
		"undone, or where they or your instructions say to ask, it is",
		"theirs: ask before you act, saying what you would choose and then",
		"putting it as one question they can answer on the spot.",
		"Where nothing is theirs, say in that paragraph that nothing needs",
		"them.",
		"Keep that paragraph under 100 words, in plain connected sentences,",
		"with no id,",
		"path, code name or label of yours in it, and never point back at",
		'something ("the review", "the two proposals", "the gap I flagged",',
		'"item 1") without saying in a few words what it is.',
		"Below it, give only the detail they need in order to decide, or",
		"that they asked for, calling things by what they are; leave out",
		"your process.]",
	].join(" ");
}

/** Every session, on a switch's line. */
const EVERY_SESSION = "all";

/** In place of a name on a session's own line: leave this one out. */
const LEFT_OUT = "-";

/**
 * A name the note may speak of its reader by: three words at most,
 * each of letters, apostrophes and hyphens, 20 characters at most.
 * The name becomes words the model reads as the harness's own, so it
 * is held too short to carry a sentence.
 */
const NAME =
	/^\p{L}[\p{L}\p{M}'\u2019-]{0,19}(?: \p{L}[\p{L}\p{M}'\u2019-]{0,19}){0,2}$/u;

/** What a switch says of one session. */
export interface NoteSwitch {
	/** The reader the note names, where the session is given it. */
	readonly reader?: string;
	/** A line about this session whose name didn't read as one. */
	readonly unread?: string;
}

/**
 * What `switchText` says of the session known by `sessions`: its
 * current id, then any it had before its log rolled over. Each line
 * is a session's id, or `all`, then the reader's name. A session's own
 * line is taken before `all`, the first of several wins, and a `-` for
 * its name leaves the session out. A line that doesn't read that way
 * is passed over and said back as `unread`.
 */
export function noteSwitch(
	switchText: string,
	sessions: readonly string[],
): NoteSwitch {
	let own: string | undefined;
	let everyone: string | undefined;
	let unread: string | undefined;
	for (const line of switchText.split("\n")) {
		const [whom = "", ...rest] = line.trim().split(/\s+/);
		const mine = sessions.includes(whom);
		if (!mine && whom !== EVERY_SESSION) continue;
		const name = rest.join(" ");
		if (mine && name === LEFT_OUT) own ??= LEFT_OUT;
		else if (!NAME.test(name)) unread ??= line.trim();
		else if (mine) own ??= name;
		else everyone ??= name;
	}
	const reader = own === LEFT_OUT ? undefined : (own ?? everyone);
	return { reader, unread };
}
