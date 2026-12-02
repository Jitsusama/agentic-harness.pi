/**
 * Which remembered facts never leave the machine that holds them, or
 * reach this one from another: a fact drawn from a tool that reads
 * other people's data, from one that answers a credential, or from
 * Talent, and a fact whose words carry a
 * support case or a person's id, whatever tool it came from (ISXEG8's
 * memory term, 2 December). Rooms read other people's data under the
 * parity grant, so their facts are judged before Joel's machines keep
 * them, and his before a room does.
 *
 * The rule answers why a fact is held, never its text, so whoever logs
 * a hold can log the reason and the fact's origin and nothing it said.
 */

/** Where a fact was drawn from: the tool whose answer it came from. */
export interface FactOrigin {
	readonly tool: string;
	/** The tool call's id, when it was kept. */
	readonly call?: string;
}

/** A fact as the rule reads it. */
export interface JudgedFact {
	readonly text: string;
	readonly tags: readonly string[];
	readonly source?: string;
	readonly origin?: FactOrigin;
}

/** Why a fact is held back. */
export type HeldReason =
	| "reads-others"
	| "credential"
	| "talent"
	| "support-case"
	| "person-id";

/** A hold: the reason alone, never the fact's text. */
export interface Held {
	readonly reason: HeldReason;
}

/**
 * What the gateway's owner says of a tool by its name: whether it reads
 * other people's data, and whether its answer is a credential (a token
 * or a sign-in link), each from that owner's own list.
 */
export interface ToolClasses {
	readonly readsOthers: (tool: string) => boolean;
	readonly answersCredential: (tool: string) => boolean;
}

/** Talent's tools, each named for it. */
const TALENT_TOOL = /^talent_/;

/** A support case or ticket, named as one or by its number. */
const SUPPORT_CASE = [
	/\b(?:support|zendesk|helpdesk|gorgias)\s+(?:case|ticket)s?\b/i,
	/\b(?:case|ticket)\s*(?:#|no\.?|number)\s*\d{4,}\b/i,
];

/** A person's id: a user, subject, employee, customer or staff id, given. */
const PERSON_ID = [
	/\b(?:user|subject|employee|customer|staff|buyer|merchant)[ _-]?id\b\s*[:=#]?\s*[\w-]*\d[\w-]*/i,
	/\bgid:\/\/shopify\/(?:Customer|StaffMember|User|Employee|CompanyContact)\/\d+/i,
];

/**
 * Why `fact` is held back, or undefined when it may be kept: its origin
 * is judged first (a tool `tools` says reads others' data or answers a
 * credential, then Talent's), then its words, which every fact passes
 * through, since most facts carry no origin.
 */
export function heldFact(
	fact: JudgedFact,
	tools: ToolClasses,
): Held | undefined {
	const tool = fact.origin?.tool;
	if (tool !== undefined && tools.readsOthers(tool)) {
		return { reason: "reads-others" };
	}
	if (tool !== undefined && tools.answersCredential(tool)) {
		return { reason: "credential" };
	}
	if (tool !== undefined && TALENT_TOOL.test(tool)) return { reason: "talent" };
	const words = [fact.text, ...fact.tags, fact.source ?? ""];
	if (anyMatch(words, SUPPORT_CASE)) return { reason: "support-case" };
	if (anyMatch(words, PERSON_ID)) return { reason: "person-id" };
	return undefined;
}

/** Whether any of `words` matches any of `patterns`. */
function anyMatch(
	words: readonly string[],
	patterns: readonly RegExp[],
): boolean {
	return words.some((said) => patterns.some((pattern) => pattern.test(said)));
}
