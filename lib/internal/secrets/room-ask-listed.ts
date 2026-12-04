/**
 * What a listed program may be asked for: the shape of a line of
 * room-ask-programs.ts's table.
 */

import type { Held } from "./room-ask-held.ts";
import type { Reach } from "./room-ask-reaches.ts";

/**
 * What a program keeps that a room may make or remove and the program
 * never prints for it: the cluster's secrets, for kubectl. What a
 * program the room starts in the cluster reads is not this rule's: a
 * pod may mount a secret and print it, by the cluster's own access
 * rules (the round on #2777). A token made as a secret
 * and read back is one of Joel's rights that doesn't expire, and any
 * secret read is a credential handed to the room (the round on
 * #2771, D, and HBZALA's ruling on it). `get` with no output option
 * stays: its table is a name, a type, a count and an age, and whether
 * a secret is there is what a room most often needs. `describe` is
 * held: it prints a service account's token whole. An order by a
 * field is held with the output options: beside secrets a room wrote,
 * the order tells a value a letter at a time.
 */
export interface Keeps {
	/** How a word of the call's own names it: alone, in a list, by a name or by its group. */
	readonly names: RegExp;
	/** What it is, as a refusal says it. */
	readonly what: string;
	/** The only first words that may stand in a call that names it. */
	readonly but: readonly string[];
	/** First words that speak of its kind and read none of them. */
	readonly about: readonly string[];
	/** The first word that lists it and shows no value, given none of `shown`. */
	readonly lists: string;
	/** The options, as written, that have `lists` show more than its table. */
	readonly shown: readonly string[];
	/** The options that name what a call works on in a file. */
	readonly unsaid: readonly string[];
	/** The options that have a call print what it worked on, and the one value that prints its name alone. */
	readonly printed: readonly string[];
	readonly plain: string;
	/** The first words that hand the words past `--` to a program in the cluster. */
	readonly handsOn: readonly string[];
}

/** What a listed program may be asked for. */
export interface Listed extends Reach {
	/** The first words its call may have, where it is held to some. */
	readonly verbs?: readonly string[];
	readonly held?: readonly Held[];
	readonly keeps?: Keeps;
}
