/**
 * What the `away` tool and the `/away` command say of themselves: the
 * words the model reads to know when to call it, and its arguments.
 * They change when the contract with the model does, which is never a
 * reason for the events in `index.ts` to change.
 */

import { Type } from "@sinclair/typebox";

/** What `/away` says it does, in the command list. */
export const AWAY_COMMAND_DESCRIPTION =
	"Away mode: hold blocking approvals, take ask's recommendations and keep the run going until it says Done, Blocked or Waiting. Run again, or /away off, to end it everywhere; typing ends it in that session alone.";

/**
 * The `away` tool as the model sees it, but for its name, which stays
 * where it is registered for the package's tool gates to read, and for
 * what it does.
 */
export const AWAY_TOOL = {
	description:
		"Switch on away mode when the user says they are leaving or asks you to work unattended. Until they are back, blocking approvals are held instead of waiting on them (nothing is sent), ask takes your recommendation, and a run that does not end with a `Done:`, `Blocked:` or `Waiting:` line is sent back to work. It covers interactive pi sessions and hosted conversations on the machine, so call it once. A line the user types ends it in that session alone; when they say they are back, call it with back set to end it everywhere.",
	promptSnippet:
		"Switch on away mode when the user says they are leaving now or wants unattended work.",
	promptGuidelines: [
		"Call away when the user says, of themselves and now, that they are leaving, going to sleep or want you to work unattended; pass their goal in their words. Not when a pasted or quoted text mentions being away.",
		"While away, a held call is not a blocker: carry on with other work, and do not look for another way round the gate.",
		"While away, end a run only with a last line starting `Done:` (goal met), `Blocked:` (everything left needs the user) or `Waiting:` (everything left waits on a named peer, job or time, and nothing on the user).",
		"When the user is not away and a reply needs their go, choice or answer, end it with a last line starting `Needs you:` that says what: in a session of theirs that line is what lists it as needing them, and an ask left in the prose may never reach them.",
		"With the user not away, an ask so listed, or a question a reply ended on, stands until they answer it, through every reply that ends unmarked: a reply to a peer while it stands ends unmarked. Only once that ask no longer needs them, as when a peer answered it, end a reply with the last line `Needs you: nothing`, which takes it back; its reason may follow a comma on that line. A reply with no ask standing needs no such line, and never write it while an ask of yours still waits on them. It ends no `Blocked:`, which stands until they write or a run ends `Done:` or `Waiting:`.",
		"A message saved as a draft for the user to send (a Slack draft, a mail draft or any other tool's; not a review's draft, which waits on their word to post) is theirs to send when they like, away or not: carry on by a road of your own, and say once, in the reply that ends the run, where it is and that nothing was sent. Never ask later whether it was sent; work that needs its answer stays undone, and the reply says so: while away, on a `Done:` line that names what is left. It is never a `Needs you:` line, a `Blocked:` line or a closing question.",
		"A push of a branch to the remote its checkout fetches from needs nobody's word, away or not: push it, and say what went where. Never keep one back for the user by your own judgement, and never end on a `Needs you:` line, a `Blocked:` line or a closing question over one, or lay an ask, a wait or a look for one. A push that a tool or the remote refuses is done as its refusal says. A push that replaces what the remote holds, and a push to trunk, are not this; nor is a merge, a post in the user's name or a go to production, which are as they were.",
		"Call away with back set only when the user says, of themselves and now, that they are back at the machine; a line they type ends away in its own session alone.",
	],
	parameters: Type.Object({
		goal: Type.Optional(
			Type.String({
				description:
					"What the user asked to have done while they are away, in their words, e.g. 'work through the remaining subquests'.",
			}),
		),
		withdraw: Type.Optional(
			Type.Number({
				description:
					"The number of a call held for the user (the 2 of 'Held as #2') that is no longer wanted: it stops waiting on them. Nothing else changes, and the call is not made.",
			}),
		),
		back: Type.Optional(
			Type.Boolean({
				description:
					"true when the user says they are back: away mode ends on every session, and goal is left out.",
			}),
		),
	}),
};
