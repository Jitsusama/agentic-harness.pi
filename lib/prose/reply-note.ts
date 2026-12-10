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
 * message that opened a turn headed off 30 in 100 of his complaints,
 * guidance in the system prompt 17, and nothing 7.
 *
 * The note is said as a message when a run starts and is never taken
 * back. A note that rode at the end of each request and was gone from
 * the next was tried first and cost the model its thinking: each
 * thinking block is bound to everything sent before it, the note was
 * part of that when the block was written and absent afterwards, and
 * the API dropped the block as a mismatch, at every step of a turn.
 *
 * Its first sentence says it is no signal to stop. A note without it,
 * read at the end of a request mid-turn, ended the turn early at 6 of
 * 40 points where the model had gone on to call a tool.
 */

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
		"means for them; and what you need from them, put as a question",
		"they can answer on the spot, or that nothing needs them.",
		"Keep it under 100 words, in plain connected sentences, with no id,",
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

/**
 * A name the note may speak of its reader by: letters, then letters,
 * spaces, apostrophes, full stops and hyphens, 40 characters at most.
 * The name becomes words the model reads as the harness's own, so a
 * line that says anything else is no name.
 */
const NAME = /^\p{L}[\p{L}\p{M}' .-]{0,39}$/u;

/**
 * The reader `switchText` names for `session`, or nothing when it
 * names none. Each line is a session's id, or `all`, then the reader's
 * name; a session's own line is taken before `all`, and a line that
 * doesn't read that way is passed over.
 */
export function noteReader(
	switchText: string,
	session: string,
): string | undefined {
	let everyone: string | undefined;
	for (const line of switchText.split("\n")) {
		const [whom, ...rest] = line.trim().split(/\s+/);
		const name = rest.join(" ");
		if (!NAME.test(name)) continue;
		if (whom === session) return name;
		if (whom === EVERY_SESSION) everyone ??= name;
	}
	return everyone;
}
