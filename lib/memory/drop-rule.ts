/**
 * Which remembered facts never leave the machine that holds them, or
 * reach this one from another: a fact drawn from a tool that reads
 * other people's data, from one that answers a credential, or from
 * Talent, and a fact whose words carry a credential, a support case or
 * a person's id, whatever tool it came from (ISXEG8's memory term, 2
 * December). The words are read for every fact, since most carry no
 * origin, and the lists of tools are the gateway owner's to hand over. Rooms read other people's data under the
 * parity grant, so their facts are judged before Joel's machines keep
 * them, and his before a room does.
 *
 * The rule answers why a fact is held, never its text, so whoever logs
 * a hold can log the reason and the fact's origin and nothing it said.
 */

import { type KnownSecret, scrubSecrets } from "../internal/secrets/secrets.ts";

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
	| "person-id"
	| "unreadable-origin";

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

/**
 * A link that signs its holder in: a token, code or signature in its
 * query or its fragment, long enough to be one. One under a name not
 * listed here is read only by its shape.
 */
const SIGN_IN_LINK =
	/[?&#](?:token|access_token|refresh_token|code|sig|signature|key|auth|otp)=[\w.~%-]{16,}/i;

/** A support case or ticket, named as one or by its number. */
const SUPPORT_CASE = [
	/\b(?:support|zendesk|helpdesk|gorgias|salesforce|sf)\s+(?:case|ticket)s?\b/i,
	/\b(?:case|ticket)\s*(?:#|no\.?|number|id)\s*[:=]?\s*\d{4,}\b/i,
	/\b(?:case|ticket)\s+\d{5,}\b/i,
];

/**
 * A person's id given: a user, subject, employee, customer or staff id
 * in any spelling (user_id, userId, "user-id": or user #), within a
 * longer name too (shop_user_id, ownerUserId; an account id only as
 * itself, since gsa_account_id names a service), a uid or subject claim
 * but for a system account's short number (uid=1000), or a person's
 * global id.
 */
const PERSON_ID = [
	/(?:user|subject|employee|customer|staff|buyer|merchant|\baccount)[ _-]?id\b["']?\s*[:=#]?\s*["']?[\w-]*\d[\w-]*/i,
	/\b(?:user|employee|customer|staff|buyer|merchant)\s*(?:#|no\.?|number)\s*\d{3,}/i,
	/\b(?:uid|sub)["']?\s*[:=]\s*["']?(?!\d{1,5}\b)[\w-]*\d[\w-]*/i,
	/\bgid:\/\/shopify\/(?:Customer|StaffMember|User|Employee|CompanyContact)\/\d+/i,
];

/**
 * Why `fact` is held back, or undefined when it may be kept: its origin
 * is judged first (a tool `tools` says reads others' data or answers a
 * credential, then Talent's), then its words, which every fact passes
 * through, since most facts carry no origin: a credential (any shape
 * the harness's scrubber knows, a value in `known`, or a sign-in link),
 * then a support case, then a person's id. The caller gives `known`, so
 * the rule reads no environment itself.
 */
export function heldFact(
	fact: JudgedFact,
	tools: ToolClasses,
	known: readonly KnownSecret[] = [],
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
	if (words.some((said) => carriesCredential(said, known))) {
		return { reason: "credential" };
	}
	if (anyMatch(words, SUPPORT_CASE)) return { reason: "support-case" };
	if (anyMatch(words, PERSON_ID)) return { reason: "person-id" };
	return undefined;
}

/**
 * Whether `said` holds a credential: a shape the scrubber knows (a key,
 * a token, a password set), one of the `known` values, or a sign-in link.
 */
function carriesCredential(
	said: string,
	known: readonly KnownSecret[],
): boolean {
	return SIGN_IN_LINK.test(said) || scrubSecrets(said, known).kinds.length > 0;
}

/** Whether any of `words` matches any of `patterns`. */
function anyMatch(
	words: readonly string[],
	patterns: readonly RegExp[],
): boolean {
	return words.some((said) => patterns.some((pattern) => pattern.test(said)));
}
