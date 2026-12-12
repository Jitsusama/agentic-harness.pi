/**
 * A need put to what it is about, rather than to an orchestrator.
 *
 * A session that needs something and doesn't know who holds it used to
 * ask its orchestrator, which made every orchestrator a funnel: on 16
 * November the busiest five cells carried 48% of the mesh's messages.
 * So a need now goes by its words. Each word is looked for: where the
 * node names a hub for its subject, the hub names the fit; where it
 * names none, the need passes along the node's ties, strongest first,
 * to the nearest cell working on it, at most `MOST_HOPS` away. Of what
 * each word found, the cell working on most of the need takes it, and
 * among those as good, a hub's before a walk's and then the rarest
 * word's. Nothing falls back to a leader: a need nothing can take is
 * counted lost, so the measure sees it, and its asker is told to name
 * the peers it is for. Nor does it go to a cell sharing less of what
 * the asker lacks than an ended cell it would have gone to were that
 * cell alone back: that cell owned it, so the need is lost and its
 * asker told who ended and who fell short. Only a cell that sent on a
 * tie in the last day, which was heard along within `OWNER_TIE_AGE_MS`,
 * counts, so a record the node keeps after its session crashed stops
 * owning needs six hours after a tie's last message, and however much
 * others send to it, a day after its own. Ended means only that no
 * presence here lists it, so a cell still sending with none, as one on
 * a machine whose presence never reached this one, owns needs for as
 * long as it keeps sending and that long after. The realm's cells are
 * trusted to say their words honestly: one declaring broad subjects
 * could always draw needs, and, so ended, holds them back for as long.
 *
 * Each need is kept as one line in the day's file, in the shape the
 * scale run's judge reads (`judge.py needs`): who asked, its words,
 * every cell it passed after the asker with the fit last, and the
 * realm's size. Its id is the asker's address, a stamp and a random
 * tail, so no two needs share one and it never changes as it goes.
 * Only words some cell works on are kept when they were read from a
 * message's text, at most `MOST_WORDS` of them, so a token pasted into
 * the text never lands in the file. The files go with the week the
 * mesh keeps its messages (retention.ts).
 *
 * The path is the chain the fit was found along, read from the node's
 * own ties and hubs. Only the fit is written to: the cells on the way
 * are not asked in turn, since the node already holds what each would
 * answer. A fit is chosen by the words of its own title, its repository
 * and the subjects it declares, which the cell and its forage set, so a
 * cell can draw needs by what it says it works on. A subject counts by
 * its narrowest part alone, after its last colon, dot or slash, a
 * service unit's `.service` left out first: `mycelium:easing` gives
 * `easing`, never `mycelium`, since declaring a narrow subject claims
 * nothing of the broader one, and `unstamped:agents.service` gives
 * `agents`. At most `MOST_SUBJECTS` are read from a cell and
 * `MOST_SUBJECT_WORDS` words taken from them, and a need keeps the
 * words that route it rarest first, so a cell declaring many can't
 * crowd out its rarer words, nor its asker's own. A cell declaring many
 * broad words still wins a need sharing more of them than a nearer cell
 * holding its rarest, the price of going by coverage. That routes a
 * message and grants nothing: a need finds who works on something, and
 * a yes, a ruling or a grant still comes only from the owner named by
 * address.
 */

import { createHash, randomBytes } from "node:crypto";
import { readdirSync, rmSync } from "node:fs";
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { isRecord } from "../internal/record.ts";
import { isAddress } from "./address.ts";
import { listAt, TIE_HALF_LIFE_MS } from "./node.ts";
import { MOST_SUBJECTS } from "./subjects.ts";

/** A cell and the words of what it works on. */
export interface Forager {
	readonly address: string;
	readonly words: readonly string[];
}

/** A subject's hub, as the node names it from its own tie counts. */
export interface Hub {
	/** A word, or one narrowed by colons, such as `mycelium:carry`. */
	readonly subject: string;
	/** The cell the subject's needs are put to. */
	readonly hub: string;
	/** The cells it names as working on the subject, best first. */
	readonly fits: readonly string[];
}

/**
 * Each cell's ties, strongest first, each with when a message last went
 * along it, either way, and whether this cell sent one on it in the
 * last day, where the node says.
 */
export type TieGraph = ReadonlyMap<
	string,
	readonly {
		readonly other: string;
		readonly strength: number;
		readonly heard?: number;
		readonly spoke?: boolean;
	}[]
>;

/** A need as its asker puts it. */
export interface NeedAsked {
	/** `<asker>/<stamp>.<random tail>`, the same wherever the need goes. */
	readonly need: string;
	readonly asker: string;
	readonly words: readonly string[];
	/** When it was asked, in milliseconds. */
	readonly at: number;
	/**
	 * Whether its words were read from the message's text rather than
	 * said as what it is about, which a refusal says; never kept.
	 */
	readonly fromText?: boolean;
	/**
	 * The asker's other addresses, one peer under each, so none is taken
	 * as the fit and the walk sets out from all of them; never kept.
	 */
	readonly selves?: readonly string[];
}

/** A need with where it went, as the scale run's judge reads it. */
export interface NeedRecord extends Omit<NeedAsked, "fromText" | "selves"> {
	/** Every cell after the asker, the fit last; empty when already held. */
	readonly path: readonly string[];
	/** The cell that works on it, or nothing for a need counted lost. */
	readonly fit: string | null;
	/** How many cells the realm had, so one file can hold every size. */
	readonly cells: number;
	/**
	 * Cells that work on it but were passed over because they have ended,
	 * so the asker is told rather than left to wonder; left out when none.
	 */
	readonly ended?: readonly string[];
	/**
	 * The live cell found for a need counted lost because a cell named in
	 * `ended` worked on more of it, so the asker can still name it; left
	 * out otherwise.
	 */
	readonly fellShort?: string;
	/**
	 * Cells that work on a need counted lost but stopped its asker, so
	 * the asker is told why rather than that no cell works on it; left out
	 * when none, or when the need was found.
	 */
	readonly stopped?: readonly string[];
	/**
	 * Words kept that no cell there works on, only ended ones, so the
	 * asker hears of them however long ago those cells were heard from;
	 * said for a need found or owned, left out when none.
	 */
	readonly unheld?: readonly string[];
	/**
	 * The words kept that the live cell found works on, as the need reads
	 * them: those it was routed by, or for a need owned by an ended cell,
	 * those `fellShort` was found by. Never a word only the asker, a
	 * cell that stopped it or one not reached holds; left out when the
	 * need was lost with no live cell found, or held by its asker.
	 */
	readonly by?: readonly string[];
	/**
	 * `worker` where it was routed at the door a worker machine's node
	 * serves its sessions, which lists the realm's cells and hubs whole
	 * and only the ties its own machine's messages make: a need lost
	 * there may be lost for want of a far tie. Left out at a node's own
	 * socket.
	 */
	readonly door?: "worker";
	/**
	 * Set where a worker machine's need was never looked for, neither
	 * its door nor its node's own socket listing cells and ties: kept so
	 * the measure sees it, and told apart from one looked for and lost.
	 * Such a line keeps none of its asker's words, since a need keeps
	 * only those some cell works on and no cell was listed.
	 */
	readonly unlisted?: true;
	/**
	 * Set on an `unlisted` line where the door answered and held no list
	 * of cells or ties, as a node from before those lists does. Left out
	 * where nothing answered, so a door that is down or slow is told
	 * from a node yet to be upgraded.
	 */
	readonly refused?: true;
}

/** What a need is routed over. */
export interface Reach {
	readonly foragers: readonly Forager[];
	readonly ties: TieGraph;
	readonly hubs: readonly Hub[];
	/**
	 * Whether a cell is there to take a need or be found through. Always
	 * said, so a caller that forgets it reaches no cell rather than every
	 * one.
	 */
	readonly live: (address: string) => boolean;
	/**
	 * Whether a cell has stopped the asker. It is never taken and never
	 * named as ended, since it is there: it only won't hear this asker, so
	 * a lost need names it in `stopped`. It may still be found through, as
	 * a hub or along ties, since a need goes to its fit alone. Left out, no
	 * cell has.
	 */
	readonly stopped?: (address: string) => boolean;
}

/** The most ties a need passes along before it counts as lost. */
export const MOST_HOPS = 3;

/**
 * How long after the last message along any of its ties an ended cell
 * may still own a need: six hours, the age a tie may reach and still
 * make a hub (hub-from-use.ts). It is an age, not a faded strength, so
 * a crashed cell's busy tie to its orchestrator holds it no longer than
 * a quiet one. Ties never fade to nothing, so without it a cell that
 * crashed a week ago would own its words for as long as the node kept
 * its record.
 */
export const OWNER_TIE_AGE_MS = 6 * 60 * 60 * 1000;

/**
 * The most ended cells a need is routed again for, best first, to find
 * one that owns it, so a send costs at most this many routes past its
 * own however many cells crash at once. Any past them are taken as
 * owning nothing, so the need goes to its fit: the cap fails toward
 * delivering, as a cell's being out of reach does.
 */
export const MOST_OWNER_TRIES = 3;

/** The most words a need is routed and kept by. */
export const MOST_WORDS = 12;

/** The longest word a need keeps: longer is a token, not a word of work. */
export const LONGEST_WORD = 32;

/**
 * Random bytes in a need's id, so two in one moment differ without a
 * count kept process-wide, which a host's conversations would share.
 */
const ID_TAIL_BYTES = 6;

/** A new need's id: its asker's address, then a stamp and a random tail. */
export function needId(asker: string, at: number): string {
	const tail = randomBytes(ID_TAIL_BYTES).toString("hex");
	return `${asker}/${at.toString(36)}.${tail}`;
}

/** How long the node has to list a kind: a realm's every cell or tie. */
const LIST_PATIENCE_MS = 2000;

/** Words too short to tell one cell's work from another's. */
const SHORTEST_WORD = 3;

/**
 * Words that say nothing about any work: English's prepositions,
 * pronouns, determiners, conjunctions, helping verbs and the adverbs
 * any sentence has, with the stubs a contraction splits into (don, isn).
 * Routing takes the rarest word a need shares with a cell, so a plain
 * word one title happens to hold routes a need as surely as a word of
 * work: on 24 November one went to a cell by "under" alone and another
 * by "across", and each cell answered that the work wasn't its own.
 * Left out of a need's words and a title's alike; kept inside an id,
 * hand-over, which names its work whole.
 */
const COMMON = new Set(
	[
		// Determiners and pronouns.
		"a all an another any anyone anything both each either every everyone",
		"everything few her hers herself him himself his its itself many mine",
		"more most much myself neither nobody none nothing one other others our",
		"ours ourselves own same several she some someone something such that",
		"the their theirs them themselves these they this those what whatever",
		"which who whom whose you your yours yourself",
		// Prepositions.
		"about above across after against along among around before behind",
		"below beneath beside besides between beyond during except for from",
		"inside into near off onto out outside over past per since than",
		"through throughout till toward towards under underneath until unto",
		"upon via with within without",
		// Conjunctions.
		"although and because but how however nor once though unless when",
		"whenever where whereas wherever whether while why yet",
		// Helping verbs, and a contraction's stubs.
		"are aren been being can cannot could couldn did didn does doesn doing",
		"don had hadn has hasn have haven having isn may might must mustn",
		"shall should shouldn was wasn were weren will won would wouldn",
		// Adverbs any sentence has.
		"again already also always even ever here instead just maybe never not",
		"now often only perhaps please quite rather really soon still then",
		"there too very",
		// Those of two letters, which only a number after them is read
		// beside: "on 24" names no work, where "PR 42" and "v 2" do. Not i,
		// which names a spirit property (I-5), nor go, the language.
		"am as at be by do he if in is it me my no of on or so to up us we",
	]
		.join(" ")
		.split(" "),
);

/**
 * An id written as letters or digits joined by hyphens or underscores,
 * as one project's spec writes what a cell holds as its resident need: a
 * spirit property (I-5, XIII-2), a leg (leg-26), a seam's folder
 * (node_kubelet_cri) or a zone (cert-request), IKQ63G's forms of 21
 * November. Split into words, I-5 gives none and a seam gives words
 * half the realm holds, so each is also kept whole. One starts only
 * where a run of letters or digits does, so a long run with no hyphen
 * is tried once, not from each of its letters.
 */
const JOINED_ID = /(?<![\p{L}\p{N}])[\p{L}\p{N}]+(?:[-_][\p{L}\p{N}]+)+/gu;

/**
 * A word and the number after it in prose, "leg 26" or "postgres 15",
 * which is the id leg-26 or postgres-15: split into words the number is
 * lost, being short, or said apart from anything it may belong to. Not
 * a word already inside a joined id, whose number would join the id's
 * last part alone, nor a contraction's stub, whose "it's 5" names no
 * s-5, though a word after an opening quote, as 'PR 42', is read.
 * Read after `APOSTROPHE_LIKE` is folded, so a plain one stands for all.
 */
const NUMBER_IN_PROSE =
	/(?<![\p{L}\p{N}_-]|\p{L}')(\p{L}[\p{L}\p{N}]*)\s+(\p{N}+)(?![\p{L}\p{N}])/gu;

/**
 * What prose writes for an apostrophe besides the plain one: the curly
 * right and left single quotes, the modifier letter, which a split
 * would keep inside its word as a letter, and the acute accent.
 */
const APOSTROPHE_LIKE = /[\u2018\u2019\u02BC\u00B4]/gu;

/** The particles a word before them makes a phrase of, as hand over. */
const PARTICLES = ["over", "off", "out", "up", "down", "back", "away"];

/**
 * A word and the particle after it in prose, "hand over" or "roll
 * back", which is the id hand-over or roll-back: over and off are
 * common words, left out alone, so without the phrase "hand over" says
 * only hand, and a hub of hand-off takes it as surely as one of
 * hand-over (#2204's judge, F37). An id no cell holds costs nothing,
 * since a need keeps only the words some cell works on. The particle
 * is looked ahead at, not taken, so it may head a phrase of its own:
 * "please back up" is back-up (#2220's fifth council, F6).
 */
const PARTICLE_IN_PROSE = new RegExp(
	`(?<![\\p{L}\\p{N}_-])(\\p{L}[\\p{L}\\p{N}]*)(?=\\s+(${PARTICLES.join("|")})(?![\\p{L}\\p{N}_-]))`,
	"gu",
);

/** A phrase's id, hand-over, read back into its first word. */
const PHRASE_ID = new RegExp(
	`^(\\p{L}[\\p{L}\\p{N}]*)-(?:${PARTICLES.join("|")})$`,
	"u",
);

/**
 * The first word of a phrase's id, hand of hand-over, or nothing for a
 * word that is no phrase's. A subject's joined id of the same shape,
 * x:roll-back, reads the same, since it names the same work.
 */
function phraseHead(word: string): string | undefined {
	return PHRASE_ID.exec(word)?.[1];
}

/** Whether a word in prose may name work: long enough, and not common. */
function isWorkWord(word: string | undefined): word is string {
	return (
		word !== undefined && word.length >= SHORTEST_WORD && !COMMON.has(word)
	);
}

/**
 * The words a need or a cell's work is matched by: lowercased, once
 * each, leaving out the short and the common, then each joined id whole
 * (`JOINED_ID`) no longer than `LONGEST_WORD`, which no route keeps
 * past, then each word with a number after it as their id
 * (`NUMBER_IN_PROSE`), a common word's left out, and each word kept
 * with a particle after it as theirs (`PARTICLE_IN_PROSE`).
 */
export function wordsOf(text: string): string[] {
	return wordsAndIdsOf(text, (id) => id.length <= LONGEST_WORD);
}

/**
 * The words of a cell's title and repository: as `wordsOf` reads them,
 * but with no phrase. A title is free prose, where a particle is most
 * often a preposition, so "Sync over SSH" names no sync-over work and
 * must not outweigh a cell on sync for a need saying sync over wifi
 * (#2220's round 7b, F79). A cell doing hand-over work says so in a
 * subject, which keeps its phrase.
 */
function titleWordsOf(text: string): string[] {
	return wordsAndIdsOf(text, (id) => id.length <= LONGEST_WORD, false);
}

/**
 * The words `wordsOf` reads, keeping of the ids only those `keep`
 * holds to: `wordsOf` keeps none past `LONGEST_WORD`, and a subject's
 * words keep every one, so a subject saying one is seen to say it.
 * Without `phrases`, a word and its particle make no id.
 */
function wordsAndIdsOf(
	text: string,
	keep: (id: string) => boolean,
	phrases = true,
): string[] {
	const lower = text.toLowerCase().replace(APOSTROPHE_LIKE, "'");
	const words = lower.split(/[^\p{L}\p{N}]+/u).filter(isWorkWord);
	const ids = [...lower.matchAll(JOINED_ID)].map(([id]) => id).filter(keep);
	// A plain word's number is no id: "under 15" or "on 24" names no
	// work. A short word's is, so PR 42 and v 2 keep their ids.
	const numbered = [...lower.matchAll(NUMBER_IN_PROSE)]
		.filter(([, word]) => word !== undefined && !COMMON.has(word))
		.map(([, word, n]) => `${word}-${n}`)
		.filter(keep);
	const phrased = phrases
		? [...lower.matchAll(PARTICLE_IN_PROSE)]
				.filter(([, word]) => isWorkWord(word))
				.map(([, word, particle]) => `${word}-${particle}`)
				.filter(keep)
		: [];
	return [...new Set([...words, ...ids, ...numbered, ...phrased])];
}

/** What a cell says it works on, as the node lists each one. */
const CELL_FIELDS = ["title", "repo", "subjects"];

/**
 * What a subject's hub record names: its one hub and fits, or several
 * listed under `hubs`. The node leaves out a field a record lacks.
 * The one hub and fits are still asked for because a record may hold
 * only those, as a node from before `hubs` writes it; where a record
 * holds a readable list as well, the list is read in their place.
 */
const HUB_FIELDS = ["hub", "fits", "hubs"];

/**
 * The most words one cell's declared subjects give it, all together,
 * and apart from them the most joined ids, so an id a subject's words
 * already route never pushes a later subject's words out.
 */
export const MOST_SUBJECT_WORDS = 12;

/**
 * What a declared subject breaks at: colons and dots, as keys do, and
 * slashes, as a repository's scope does.
 */
const SUBJECT_BREAK = /[:./]/;

/**
 * The `.service` ending a subject that names a service unit whole, as
 * owner prefixes such as `unstamped:agents.service` do, read only after
 * a name and never as a part of its own. It says what kind of unit the
 * subject names, never what it works on. Only the service type is read
 * so, since it is the only one owner prefixes name, and the other types'
 * words (`scope`, `target`, `path`) are as often a subject itself. A
 * subject ending in a break, as `health.service.` does, names a
 * namespace rather than a unit, so its `service` is its subject. Read in
 * any case, since the node lowercases a hub's subject and a cell's
 * subjects come as declared.
 */
const SERVICE_UNIT = /(?<=[^:./])\.service$/i;

/** A subject's parts, broadest first, leaving out a service unit's type. */
function subjectParts(subject: string): string[] {
	return subject
		.replace(SERVICE_UNIT, "")
		.split(SUBJECT_BREAK)
		.filter((part) => part !== "");
}

/**
 * The words of a subject's narrowest part, the one after its last colon,
 * dot or slash: `mycelium:easing` gives `easing`, `health.asks.` gives
 * `asks`, and `unstamped:agents.service` gives `agents`, since a
 * service unit's type is left out. A narrowest part with no word long
 * enough gives none, rather than a broader part's. A word or a joined
 * id past `LONGEST_WORD` is kept, since a hub is matched by every word
 * of its subject, and no need says that one: left out, the hub would
 * take a need saying only the subject's shorter words, and a hub of
 * x:...-leg-26 one for leg 27 (#2220's sixth council, F57).
 */
export function subjectWords(subject: string): string[] {
	return wordsAndIdsOf(subjectParts(subject).at(-1) ?? "", () => true);
}

/**
 * The words of a subject (`subjectWords`) a need can be routed by:
 * none past `LONGEST_WORD`, which no need keeps. A subject giving none
 * routes no need, and a word past the cap takes no cell's word slot.
 */
export function routingWords(subject: string): string[] {
	return subjectWords(subject).filter((word) => word.length <= LONGEST_WORD);
}

/**
 * The words of a subject (`subjectWords`) past `LONGEST_WORD` that no
 * need can say: a hub of it takes a need only when the need says every
 * one, and no need keeps these, so with any its hub takes nothing. A
 * joined id is among them only where a part is a number, since one
 * without is said by its parts (`saysWord`), and one with is said only
 * whole or inside a longer id, neither of which a need keeps.
 */
export function overLongWords(subject: string): string[] {
	return subjectWords(subject).filter(
		(word) =>
			word.length > LONGEST_WORD && (!isJoined(word) || isNumbered(word)),
	);
}

/**
 * Whether a subject's hub takes no need: its narrowest part holds no
 * word routing reads (`routingWords`), or one past `LONGEST_WORD`
 * (`overLongWords`), which no need says. Config refuses such a subject,
 * its report names one already declared, and none is led.
 */
export function hubTakesNone(subject: string): boolean {
	return (
		routingWords(subject).length === 0 || overLongWords(subject).length > 0
	);
}

/**
 * The cells in a node's list of its `cell` kind, each with the words of
 * its title, repository and declared subjects; none for an answer that
 * lists no records. A node that doesn't know subjects yet lists none.
 */
export function foragersFrom(line: string): Forager[] {
	return recordsOf(line).flatMap((record): Forager[] => {
		const { key, title, repo, subjects } = record;
		if (typeof key !== "string" || !key.startsWith("cell:")) return [];
		// An asker is told who ended and who fell short by address, in
		// guidance it acts on, so a key that is no address, or is the
		// person's or the machine's name, never reaches a reply.
		if (!isAddress(key.slice("cell:".length))) return [];
		const declared = firstSubjects(subjects);
		const said = [title, repo].filter((one) => typeof one === "string");
		const titled = titleWordsOf(said.join(" "));
		return [
			{
				address: key.slice("cell:".length),
				words: [...titled, ...wordsBeyond(titled, declared)],
			},
		];
	});
}

/**
 * The first `MOST_SUBJECTS` strings a record's `subjects` declares,
 * reading no further; none when it isn't a list.
 */
function firstSubjects(subjects: unknown): string[] {
	const first: string[] = [];
	if (!Array.isArray(subjects)) return first;
	for (const one of subjects) {
		if (typeof one !== "string") continue;
		first.push(one);
		if (first.length === MOST_SUBJECTS) break;
	}
	return first;
}

/**
 * The words `subjects` give beyond those `titled` already says, in the
 * order declared, stopping at `MOST_SUBJECT_WORDS`, so a record past the
 * caps is read no further than they reach.
 */
function wordsBeyond(
	titled: readonly string[],
	subjects: readonly string[],
): string[] {
	const seen = new Set(titled);
	const beyond: string[] = [];
	const taken = { words: 0, ids: 0 };
	for (const subject of subjects) {
		for (const word of routingWords(subject)) {
			const kind = isJoined(word) ? "ids" : "words";
			if (seen.has(word) || taken[kind] === MOST_SUBJECT_WORDS) continue;
			seen.add(word);
			beyond.push(word);
			taken[kind]++;
			if (taken.words + taken.ids === 2 * MOST_SUBJECT_WORDS) return beyond;
		}
	}
	return beyond;
}

/**
 * Every cell's ties in a node's list of its `tie` kind, joined at both
 * ends, each faded to `now` by 2^-((now - heard) / 2 h), strongest first.
 * A cell's own talk, `tie:<A>`, names no other end and is left out. Each
 * end has spoken on it when its side of the tie's `today`, counted in
 * the order its key names them, holds a message.
 */
export function tieGraphFrom(line: string, now: number): TieGraph {
	const graph = new Map<
		string,
		{ other: string; strength: number; heard: number; spoke: boolean }[]
	>();
	const tieTo = (
		one: string,
		other: string,
		strength: number,
		heard: number,
		spoke: boolean,
	) => {
		const tie = { other, strength, heard, spoke };
		const ties = graph.get(one);
		if (ties === undefined) graph.set(one, [tie]);
		else ties.push(tie);
	};
	for (const record of recordsOf(line)) {
		const { key, strength, heard, today } = record;
		if (typeof key !== "string" || !key.startsWith("tie:")) continue;
		if (typeof strength !== "number" || typeof heard !== "number") continue;
		const [one, other, ...more] = key.slice("tie:".length).split("~");
		if (one === undefined || other === undefined || more.length > 0) continue;
		const faded = strength * 2 ** (-(now - heard) / TIE_HALF_LIFE_MS);
		// A side the node gave no count for never spoke, as far as is known.
		const said = (side: 0 | 1) => {
			const count: unknown = Array.isArray(today) ? today[side] : undefined;
			return typeof count === "number" && count > 0;
		};
		tieTo(one, other, faded, heard, said(0));
		tieTo(other, one, faded, heard, said(1));
	}
	for (const ties of graph.values()) {
		ties.sort((a, b) => b.strength - a.strength);
	}
	return graph;
}

/**
 * The hubs in a node's list of its `hub` kind; none for a node that
 * holds no hubs yet, which refuses the kind. A subject's record names
 * one hub and its fits, or lists several under `hubs`, since a record's
 * key is its subject and a subject may have more than one hub. A list
 * naming none it can read leaves the single hub standing.
 */
export function hubsFrom(line: string): Hub[] {
	return recordsOf(line).flatMap((record): Hub[] => {
		const { key, hubs } = record;
		if (typeof key !== "string" || !key.startsWith("hub:")) return [];
		const subject = key.slice("hub:".length);
		const listed = (Array.isArray(hubs) ? hubs.filter(isRecord) : []).flatMap(
			(one) => hubOf(subject, one),
		);
		return listed.length > 0 ? listed : hubOf(subject, record);
	});
}

/** The hub a record or one of its listed hubs names, if it names one. */
function hubOf(subject: string, named: Record<string, unknown>): Hub[] {
	const { hub, fits } = named;
	if (typeof hub !== "string" || !Array.isArray(fits)) return [];
	return [
		{ subject, hub, fits: fits.filter((fit) => typeof fit === "string") },
	];
}

/**
 * Where a need goes: already held when its asker works on every word;
 * else to the cell found for one of the words it doesn't work on that
 * works on most of what the asker lacks, then most of the need, found
 * through a word's narrowest hub naming a fit that is there or along
 * ties to the nearest cell working on it. Among cells working on as
 * many, a hub's find before any walk's, and among those the rarest
 * word's, rarest counting ended holders too.
 * Taken by its rarest word alone, 15 of 84 needs kept on 23 and 24
 * November, replayed over the node's cells of the 24th, went to cells on
 * "checks" or "gate" sharing no other word.
 *
 * Lost, with no path, when none is within `MOST_HOPS`, or when it has
 * an owner that has ended: routed again with one ended cell heard from
 * lately (`heardWithin`) counted as there, as a hub too, though never
 * walked through, it goes to that cell, which works on more of what the
 * asker lacks than the fit found. Each such cell is tried alone, best
 * first by what it works on, at most `MOST_OWNER_TRIES` of them, and the
 * first that routing would send it to owns it; the fit is then named in
 * `fellShort`. Past that many, an owner ranked lower is never tried, and
 * the need goes to the fit found, as delivery would rather. So an
 * ended cell owns a need only where routing would send it there were it
 * alone back, by the same hubs and walks, and an ended cell never sends
 * a need anywhere routing wouldn't. Only a cell the node still lists
 * counts, and the node drops a cell whose session ended cleanly, so an
 * owner gone that way is never seen. Coverage is counted as a fit is
 * found, so a leg-26 cell never counts the leg of a need for leg-27.
 *
 * A cell that works on it but has ended is never taken, and is named in
 * `ended`: for a found need, when passed over for the word its fit was
 * found by, or when heard from lately and working on a word no live cell
 * does; for a lost one, every such cell, or the owner alone when an
 * owner made it lost. One that stopped the asker is named in `stopped`
 * when the need is lost. Only a cell `live` says is there is taken.
 */
export function routeNeed(said: NeedAsked, reach: Reach): NeedRecord {
	return routeAs(said, reach, undefined);
}

/**
 * A need routed as `routeNeed` says, or, given `back`, as if that one
 * ended cell alone were there to take it, which is how its owner is
 * found: as a resend would go were that cell alone back.
 */
function routeAs(
	said: NeedAsked,
	reach: Reach,
	back: string | undefined,
): NeedRecord {
	const selves = new Set([said.asker, ...(said.selves ?? [])]);
	const { live } = reach;
	const stopper = reach.stopped ?? (() => false);
	const stops = (address: string) => !selves.has(address) && stopper(address);
	const present = (address: string) => live(address) || address === back;
	const takes = (address: string) =>
		!selves.has(address) && present(address) && !stops(address);
	const ended = (address: string) =>
		!selves.has(address) && !present(address) && !stops(address);
	// A need goes to its fit alone, so a cell it is found through never
	// hears it: one that stopped the asker may still be walked through.
	const through = (address: string) => !selves.has(address) && live(address);
	const wordsHeld = new Map(
		reach.foragers.map((cell) => [cell.address, new Set(cell.words)]),
	);
	const holds = (address: string, word: string) =>
		wordsHeld.get(address)?.has(word) ?? false;
	// A word past the cap is a token, not work, which no need keeps, so
	// no hub is taken by it, even said whole: a subject holding one is
	// refused by config and led by nobody (#2220's fifth council, F1/F5).
	const saying = new Set(
		said.words.filter((word) => word.length <= LONGEST_WORD),
	);
	// A need naming one numbered id, leg 27, says nothing of another,
	// leg-26, whose words it shares: a cell holding leg-26 takes it on
	// the word leg only when the need says leg-26 as well. A longer id
	// holding the one said, leg-27-follow-up, is work on leg 27 itself,
	// but only for that id's own words: leg-26-pass-3 is no work on the
	// leg of a need for leg 27 and pass 3. One id the need says, or one
	// holding it, vouches for the word however many others a cell holds.
	const numberedSaid = said.words.filter(isNumbered);
	const numberedParts = new Set(
		numberedSaid.flatMap((id) => id.split(/[-_]/u)),
	);
	const vouches = (held: string, word: string) =>
		saysWord(held, saying) ||
		numberedSaid.some(
			(id) =>
				id.split(/[-_]/u).includes(word) && bounded(held).includes(bounded(id)),
		);
	const holdsOtherNumber = (address: string, word: string) => {
		if (!numberedParts.has(word)) return false;
		const carrying = [...(wordsHeld.get(address) ?? [])].filter(
			(held) => isNumbered(held) && held.split(/[-_]/u).includes(word),
		);
		return carrying.length > 0 && !carrying.some((held) => vouches(held, word));
	};
	// Whether a cell works on a word as the need reads it: the one test
	// every finding, naming and ranking below reads a word by, the
	// asker's own included, so none of them takes a leg-26 cell's leg for
	// work on leg 27.
	const worksOnWord = (address: string, word: string) =>
		holds(address, word) && !holdsOtherNumber(address, word);
	const asked = {
		...said,
		words: keptWords(said, reach.foragers, {
			standing: (address) => takes(address) || ended(address),
			self: (address) => selves.has(address),
			otherNumber: holdsOtherNumber,
		}),
	};
	// By the word each was passed over for: every word's finds are looked
	// at before one is taken, and a found need names only the cells passed
	// over for the word its fit was found by.
	const passed = new Map<string, Set<string>>();
	const refusing = new Set<string>();
	const everyPassed = () =>
		new Set([...passed.values()].flatMap((one) => [...one]));
	const record = (
		path: readonly string[],
		fit: string | null,
		named: ReadonlySet<string> = everyPassed(),
	): NeedRecord => ({
		need: asked.need,
		asker: asked.asker,
		words: asked.words,
		path,
		fit,
		at: asked.at,
		cells: reach.foragers.length,
		...(named.size > 0 ? { ended: [...named] } : {}),
		...(refusing.size > 0 ? { stopped: [...refusing] } : {}),
	});
	const ownWord = (word: string) =>
		[...selves].some((self) => worksOnWord(self, word));
	if (asked.words.length > 0 && asked.words.every(ownWord)) {
		return record([], asked.asker);
	}
	const holders = (word: string) =>
		reach.foragers.filter(
			(cell) => takes(cell.address) && worksOnWord(cell.address, word),
		);
	/** Whether a cell would take it but has ended, noting it when so. */
	const endedHolder = (address: string, word: string) => {
		const gone = ended(address) && worksOnWord(address, word);
		if (gone) passed.set(word, (passed.get(word) ?? new Set()).add(address));
		return gone;
	};
	// Narrowest by every cell that holds it, ended ones too, so a word
	// many ended cells held never goes before one a single live cell
	// does; then by those there to take it; then by the word.
	const everyHolder = (word: string) =>
		reach.foragers.filter(
			({ address }) =>
				(takes(address) || ended(address)) && worksOnWord(address, word),
		).length;
	const rarest = asked.words
		.filter((word) => !ownWord(word))
		.map((word) => ({
			word,
			count: holders(word).length,
			all: everyHolder(word),
		}))
		.sort(
			(a, b) =>
				a.all - b.all || a.count - b.count || a.word.localeCompare(b.word),
		);
	/** Lost, naming every cell that works on it but has ended or stopped it. */
	const lost = () => {
		for (const { word } of rarest) {
			for (const { address } of reach.foragers) {
				endedHolder(address, word);
				if (stops(address) && worksOnWord(address, word)) refusing.add(address);
			}
		}
		return record([], null);
	};
	const within = rarest.filter(({ count }) => count > 0);
	if (within.length === 0) return lost();
	const lacking = rarest.map(({ word }) => word);

	const fitsOn = (address: string, word: string) =>
		takes(address) && worksOnWord(address, word);
	// How many of `words` a cell works on, read as fitsOn reads a word,
	// so a leg-26 cell never counts the leg of a need for leg-27. A
	// phrase's id counts only where its first word isn't counted too,
	// being among `words` and worked on, since it says that word again:
	// a cell whose title says find out never outweighs one holding the
	// need's subject. Where the asker holds the first word, the phrase is
	// all of it the cell can count.
	const covers = (address: string, words: readonly string[]) =>
		words.filter((word) => {
			if (!worksOnWord(address, word)) return false;
			const head = phraseHead(word);
			return (
				head === undefined ||
				!words.includes(head) ||
				!worksOnWord(address, head)
			);
		}).length;
	// How much of the need a cell works on.
	const most = (address: string) => covers(address, asked.words);
	// How much of what the asker lacks a cell works on: the words its
	// owner is judged by, since a word the asker holds routes nowhere and
	// an ended sibling holding it owns nothing the live fit can't take.
	const needed = (address: string) => covers(address, lacking);
	// How a lot of cells weigh as fits, each by one key, so whichever
	// order they are found in the same one wins and none beats another
	// that beats it (#2220's round 7b, F78): what the asker lacks first,
	// since a word it holds routes nowhere; then the phrases it lacks
	// that tell the cell from one of the lot on the same first word
	// lacking them, as hand-over tells the hand-over cell from the
	// hand-off one, each covering hand over by hand alone; then the
	// whole need, so of cells as useful the one nearer the asker's own
	// work. A phrase counts only against a cell of the lot on its first
	// word that lacks it: against a cell not on find, find out says
	// nothing it lacks (#2220's seventh round, F61), and against one
	// holding the phrase too, nothing either (round 7b, F81). Positive
	// where `one` is the better.
	const weighedAmong = (lot: readonly string[]) => {
		const phrases = (address: string) =>
			lacking.filter((word) => {
				const head = phraseHead(word);
				return (
					head !== undefined &&
					worksOnWord(address, word) &&
					lot.some(
						(other) => worksOnWord(other, head) && !worksOnWord(other, word),
					)
				);
			}).length;
		const keys = new Map<string, readonly number[]>();
		const key = (address: string) => {
			const known = keys.get(address);
			if (known !== undefined) return known;
			const made = [needed(address), phrases(address), most(address)];
			keys.set(address, made);
			return made;
		};
		return (one: string, than: string, depth = 3) => {
			const [mine, theirs] = [key(one), key(than)];
			for (let at = 0; at < depth; at++) {
				const by = (mine[at] ?? 0) - (theirs[at] ?? 0);
				if (by !== 0) return by;
			}
			return 0;
		};
	};
	// Whether a cell works on more of what the asker lacks, or as much
	// and more of its phrases the other lacks: what an ended owner must
	// outdo the fit by, the whole need left out.
	const outranks = (one: string, than: string) =>
		weighedAmong([one, than])(one, than, 2) > 0;
	// The first of a lot that none after it outweighs.
	const best = (lot: readonly string[]) => {
		const weigh = weighedAmong(lot);
		return lot.reduce<string | undefined>(
			(chosen, one) =>
				chosen === undefined || weigh(one, chosen) > 0 ? one : chosen,
			undefined,
		);
	};
	const finds: {
		readonly word: string;
		readonly path: string[];
		readonly fit: string;
	}[] = [];
	for (const { word } of within) {
		// Among hubs that rank the same, the one whose fit weighs most;
		// among those, the first the lot drew.
		const level: { ranked: RankedHub; fit: string }[] = [];
		for (const ranked of hubsFor(word, saying, reach.hubs, asked.need)) {
			const first = level[0];
			if (first !== undefined && !rankSame(first.ranked, ranked)) break;
			const { hub } = ranked;
			// A cell counted back may be a hub, as it is once really back:
			// one naming a cell sharing less for a narrower subject leaves
			// it owning nothing, since a resend would go there.
			if (!present(hub.hub)) continue;
			const fit = best(
				hub.fits.filter((one) => !endedHolder(one, word) && fitsOn(one, word)),
			);
			if (fit === undefined) continue;
			level.push({ ranked, fit });
		}
		const bestFit = best(level.map(({ fit }) => fit));
		const chosen = level.find(({ fit }) => fit === bestFit);
		if (chosen !== undefined) {
			const { ranked, fit } = chosen;
			const direct = ranked.hub.hub === fit || selves.has(ranked.hub.hub);
			finds.push({ word, path: direct ? [fit] : [ranked.hub.hub, fit], fit });
		}
	}
	for (const { word } of within) {
		const path = walkTo(word);
		const fit = path?.at(-1);
		if (path !== undefined && fit !== undefined)
			finds.push({ word, path, fit });
	}
	// Hubs' finds first, then walks', each rarest word first, so of fits
	// working on as much of the need the first found wins, as before.
	const foundFit = best(finds.map(({ fit }) => fit));
	const found = finds.find(({ fit }) => fit === foundFit);
	if (found === undefined) return lost();
	if (back !== undefined) return record(found.path, found.fit, new Set());
	// Routed again as if each cell heard from lately that works on more of
	// what the asker lacks than the fit found were back, one at a time,
	// since one counted there may hide another from a walk or a hub.
	// Where that sends it to that cell, it owned it, and sending it to a
	// cell sharing less is a misroute. Being routing itself, it finds an
	// owner only where a live cell there would be found, by the same hubs
	// and walks, so a resend once it is back reaches it, or a cell covering
	// as much or more that it leads to: walked through, it may reach one
	// found first or found by a word it lacks.
	// Tried best first, stopping at the first that owns it, and at most
	// MOST_OWNER_TRIES of them, so many cells crashing at once, none of
	// them owning it, costs no more than that many routes.
	const outranking = reach.foragers
		.map(({ address }) => address)
		.filter(
			(address) =>
				ended(address) &&
				outranks(address, found.fit) &&
				heardWithin(reach.ties, address, said.at),
		);
	const weighOwners = weighedAmong([...outranking, found.fit]);
	const owner = outranking
		.sort((one, other) => weighOwners(other, one))
		.slice(0, MOST_OWNER_TRIES)
		.find((address) => routeAs(said, reach, address).fit === address);
	// Words only ended cells work on are said, whenever those were heard
	// from, else the asker hears nothing of them, as a need about dates
	// delivery going by delivery alone once did. Read as fitsOn reads a
	// word, but of any cell there, so one that stopped the asker holds it.
	// A word no cell works on as this need reads it, a leg-26 cell's leg
	// for a need for leg-27, is no ended cell's either, so goes unsaid.
	const worksOn = (address: string, word: string) =>
		!selves.has(address) && worksOnWord(address, word);
	const unheld = lacking.filter((word) => {
		const workers = reach.foragers.filter(({ address }) =>
			worksOn(address, word),
		);
		return (
			workers.some(({ address }) => ended(address)) &&
			!workers.some(({ address }) => present(address))
		);
	});
	const saidUnheld = unheld.length > 0 ? { unheld } : {};
	const by = asked.words.filter((word) => worksOnWord(found.fit, word));
	if (owner !== undefined) {
		return {
			...record([], null, new Set([owner])),
			fellShort: found.fit,
			...saidUnheld,
			by,
		};
	}
	// An ended cell heard from lately working on such a word is named.
	const named = new Set(passed.get(found.word));
	for (const { address } of reach.foragers) {
		if (
			ended(address) &&
			heardWithin(reach.ties, address, said.at) &&
			unheld.some((word) => worksOnWord(address, word))
		) {
			named.add(address);
		}
	}
	return { ...record(found.path, found.fit, named), ...saidUnheld, by };

	/**
	 * The chain along ties, strongest first, from the asker to the
	 * nearest cell there to take it working on `word`, or nothing within
	 * reach. A cell heard from lately but not present, routed as if there,
	 * may be found but is never walked through, since it can't pass a
	 * need on.
	 */
	function walkTo(word: string): string[] | undefined {
		const parent = new Map<string, string>();
		let frontier = [...selves];
		for (let hop = 1; hop <= MOST_HOPS && frontier.length > 0; hop++) {
			const next: string[] = [];
			const reached: string[] = [];
			for (const cell of frontier) {
				for (const { other } of reach.ties.get(cell) ?? []) {
					if (selves.has(other) || parent.has(other)) continue;
					if (endedHolder(other, word)) continue;
					if (through(other)) next.push(other);
					else if (!fitsOn(other, word)) continue;
					parent.set(other, cell);
					reached.push(other);
				}
			}
			const fit = best(reached.filter((one) => fitsOn(one, word)));
			if (fit !== undefined) return chainTo(fit, selves, parent);
			frontier = next;
		}
		return undefined;
	}
}

/**
 * Whether a cell was heard from lately: a tie it sent on in the last
 * day was heard along within `OWNER_TIE_AGE_MS` of `at`, by the node's
 * word on when. Its own sending is asked, since others asking after a
 * crashed cell may keep its ties fresh. A tie the node gave no time for
 * never counts, nor one heard further ahead of `at` than that, as a
 * clock stepped back says; a time no number weighs, NaN or Infinity,
 * compares false, so no bad stamp makes a record own needs for good.
 */
function heardWithin(ties: TieGraph, address: string, at: number): boolean {
	return (ties.get(address) ?? []).some(
		({ heard, spoke }) =>
			spoke === true &&
			heard !== undefined &&
			Math.abs(at - heard) <= OWNER_TIE_AGE_MS,
	);
}

/**
 * The words a need is routed and kept by: only those some cell works
 * on, none past `LONGEST_WORD` and at most `MOST_WORDS`, so a token in
 * what was said, in its text or its `about`, never reaches the file. A
 * cell holding a word only as part of another numbered id than the need
 * says, as a leg-26 cell holds leg for a need for leg 27, works on none
 * of it, so that word is kept only if another cell holds it.
 * Past `MOST_WORDS`, those that route it or name its ended owner are
 * kept rarest first, counted over the cells there to take it or ended;
 * then those only cells that stopped the asker hold, which say why the
 * need is lost; then those the asker holds, which route nowhere; among
 * words as rare, the first said. They stay in the order said.
 */
function keptWords(
	asked: NeedAsked,
	foragers: readonly Forager[],
	cells: {
		readonly standing: (address: string) => boolean;
		readonly self: (address: string) => boolean;
		readonly otherNumber: (address: string, word: string) => boolean;
	},
): string[] {
	const takers = new Map<string, number>();
	const ownHold = new Set<string>();
	for (const { address, words } of foragers) {
		const taking = cells.standing(address) ? 1 : 0;
		const own = cells.self(address);
		for (const word of words) {
			if (cells.otherNumber(address, word)) continue;
			takers.set(word, (takers.get(word) ?? 0) + taking);
			if (own) ownHold.add(word);
		}
	}
	const held = asked.words.filter(
		(word) => word.length <= LONGEST_WORD && takers.has(word),
	);
	if (held.length <= MOST_WORDS) return held;
	const rarity = (word: string) => {
		if (ownHold.has(word)) return Number.POSITIVE_INFINITY;
		const count = takers.get(word) ?? 0;
		// A cell not the asker's takes it, has ended or stopped the asker,
		// so a held word none of the first two hold is a stopper's alone.
		return count > 0 ? count : UNTAKEN_ONLY;
	};
	const rarest = new Set(
		[...held].sort((a, b) => rarity(a) - rarity(b)).slice(0, MOST_WORDS),
	);
	return held.filter((word) => rarest.has(word));
}

/**
 * How rare a word held only by cells that stopped the asker ranks: past
 * every word a cell there or ended holds, and before those the asker
 * holds.
 */
const UNTAKEN_ONLY = Number.MAX_SAFE_INTEGER;

/**
 * The hubs whose subject's narrowest part says `word`, and says nothing
 * the need didn't, so a hub of `pallet-lines` is never a need's that
 * says lines alone. Those saying more of the need come first, since a
 * need saying easing and lines is narrower than easing alone; then the
 * deepest subject, by its parts, since each part narrows it. Hubs that
 * rank the same are shared out among needs by `need`, one need id
 * always to the same hub, never by the order the node listed them: a
 * node names a hub for every ten holders of a subject, and taking the
 * first listed sent every one of its needs to that hub's fits (the
 * scale run of 18 November: one fit took 34 of 1,000 needs at 10,000
 * cells). A subject's length never ranks.
 */
function hubsFor(
	word: string,
	saying: ReadonlySet<string>,
	hubs: readonly Hub[],
	need: string,
): RankedHub[] {
	const lot = (hub: Hub) =>
		createHash("sha256")
			.update(`${need}\u0000${hub.subject}\u0000${hub.hub}`)
			.digest("hex");
	const ranked = hubs.flatMap((hub) => {
		const words = subjectWords(hub.subject);
		if (!words.includes(word)) return [];
		if (!words.every((one) => saysWord(one, saying))) return [];
		// Said whole or inside a longer id, so leg-26-follow-up says more of
		// leg-26's hub than of a hub for leg alone; said part by part, no
		// more than its parts, so host says pi-host no more than host.
		const says = words.filter(
			(one) => saying.has(one) || saidInside(one, saying),
		).length;
		const depth = subjectParts(hub.subject).length;
		return [{ hub, says, depth, lot: lot(hub) }];
	});
	return ranked.sort(
		(a, b) => b.says - a.says || b.depth - a.depth || byLot(a.lot, b.lot),
	);
}

/**
 * Whether a need `saying` these words says `word` of a subject: said
 * whole, or, for a joined id, said part by part, so `easing lines`
 * says easing-lines and `host` says pi-host, whose pi is too short to
 * be a word; or inside a longer id said, so leg-26-follow-up says
 * leg-26. An id with a part all digits is said only whole or inside
 * another, since its number said apart may belong to anything, so
 * neither `leg 27` nor `leg 27 in 100 runs` says leg-26 or leg-100.
 * The need tool reads an about's words by it too, so it never tells an
 * asker that no cell works on a word routing took as said.
 */
export function saysWord(word: string, saying: ReadonlySet<string>): boolean {
	if (saying.has(word)) return true;
	if (!isJoined(word)) return false;
	if (saidInside(word, saying)) return true;
	if (isNumbered(word)) return false;
	const needed = word
		.split(/[-_]/u)
		.filter((part) => part.length >= SHORTEST_WORD && !COMMON.has(part));
	return needed.length > 0 && needed.every((part) => saying.has(part));
}

/**
 * Whether `word` is a part of a numbered id among `saying`, as leg is of
 * leg-27: the need tool says that id of the need, not its parts, since
 * a cell holding leg as another number's works on none of it.
 */
export function partOfNumbered(
	word: string,
	saying: ReadonlySet<string>,
): boolean {
	for (const said of saying) {
		if (said !== word && isNumbered(said) && said.split(/[-_]/u).includes(word))
			return true;
	}
	return false;
}

/**
 * A need's `words`, read from `text`, as its asker wrote them, for the
 * need tool to say. A phrase's id read from prose, roll-back of roll
 * back, is said as the prose put it, and goes unsaid where its first
 * word is said beside it, since roll says it and the asker never wrote
 * roll-back (#2220's seventh round, F69). That holds of each list a
 * reply says, whichever cell holds the first word (round 7b, F72, F75
 * and F80). An id typed joined, check-out, is the asker's own, so it is
 * said as typed (F83).
 */
export function saidAs(words: readonly string[], text: string): string[] {
	const lower = text.toLowerCase().replace(APOSTROPHE_LIKE, "'");
	const typed = new Set([...lower.matchAll(JOINED_ID)].map(([id]) => id));
	const listed = new Set(words);
	return words.flatMap((word) => {
		const head = phraseHead(word);
		if (head === undefined || typed.has(word)) return [word];
		return listed.has(head) ? [] : [word.replace("-", " ")];
	});
}

/** Whether joined id `word` is said inside a longer id the need says. */
function saidInside(word: string, saying: ReadonlySet<string>): boolean {
	if (!isJoined(word)) return false;
	const inside = bounded(word);
	for (const said of saying) {
		if (said !== word && isJoined(said) && bounded(said).includes(inside))
			return true;
	}
	return false;
}

/** Whether `word` is a joined id with a part all digits, as leg-26 is. */
function isNumbered(word: string): boolean {
	return (
		isJoined(word) && word.split(/[-_]/u).some((part) => /^\p{N}+$/u.test(part))
	);
}

/** Whether `word` is a joined id rather than a plain word. */
function isJoined(word: string): boolean {
	return /[-_]/u.test(word);
}

/** `id` with its joins alike and a hyphen at each end, to find it inside another. */
function bounded(id: string): string {
	return `-${id.replaceAll("_", "-")}-`;
}

/** A hub a need may be put to, with what ranks it. */
interface RankedHub {
	readonly hub: Hub;
	/** How many words of the need its subject's narrowest part says. */
	readonly says: number;
	/** How many parts its subject has. */
	readonly depth: number;
	/** The need's draw among hubs that rank the same. */
	readonly lot: string;
}

/** Whether two hubs say as much of a need and are as deep. */
function rankSame(a: RankedHub, b: RankedHub): boolean {
	return a.says === b.says && a.depth === b.depth;
}

/** Two draws in byte order, the same on every machine. */
function byLot(a: string, b: string): number {
	if (a === b) return 0;
	return a < b ? -1 : 1;
}

/** The cells from the asker's first tie to `fit`, as the walk found them. */
function chainTo(
	fit: string,
	selves: ReadonlySet<string>,
	parent: ReadonlyMap<string, string>,
): string[] {
	const chain = [fit];
	for (
		let at = parent.get(fit);
		at !== undefined && !selves.has(at);
		at = parent.get(at)
	) {
		chain.unshift(at);
	}
	return chain;
}

/**
 * Lets go of the needs files in `dir` whose whole UTC day ended before
 * `before`, leaving anything else in the folder.
 */
export function forgetNeeds(dir: string, before: number): void {
	const folder = join(dir, "needs");
	let files: string[];
	try {
		files = readdirSync(folder);
	} catch {
		// No needs kept yet: nothing to let go of.
		return;
	}
	for (const file of files) {
		const day = /^(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(file)?.[1];
		if (day === undefined) continue;
		if (Date.parse(`${day}T00:00:00Z`) + DAY_MS <= before) {
			rmSync(join(folder, file), { force: true });
		}
	}
}

/** A UTC day, which a needs file holds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The day's needs file in `dir`, by the UTC day of `at`. */
export function needsFile(dir: string, at: number): string {
	return join(dir, "needs", `${new Date(at).toISOString().slice(0, 10)}.jsonl`);
}

/**
 * Adds a need to its day's file, one line each. A line is far under
 * what one append writes whole, so sessions keeping needs at once never
 * interleave.
 */
export async function keepNeed(dir: string, record: NeedRecord): Promise<void> {
	const file = needsFile(dir, record.at);
	await mkdir(join(dir, "needs"), { recursive: true });
	await appendFile(file, `${JSON.stringify(record)}\n`);
}

/**
 * How long a need asked again, by the same asker in the same words and
 * routed to the same fit, counts as the one already kept: a send refused
 * for how it was worded, or for anything else, is most often sent again
 * within minutes, reworded as the refusal asks, and the ask is still one.
 * So another text on the same subject from the same asker within it is
 * counted as that one too: by its words alone it can't be told from a
 * reworded resend, and keeping the text, or a digest of it, would keep
 * what a need file is meant to leave out. The words are what `about`
 * gives, so this holds for a need sent with one; a need without it is
 * matched on its text's words, and a rewording that changes them counts
 * as a second ask.
 */
export const NEED_AGAIN_MS = 10 * 60 * 1000;

/**
 * Routes a need over what the node serving `socket` keeps, its cells,
 * ties and hubs, and keeps it in `keep`, found or lost, once an ask
 * (`keepNeedOnce`). Nothing, and nothing kept, when
 * no node lists its cells and ties there, since a need routed over half
 * of them would read as lost when it was never looked for. On a worker
 * machine, whose node's own socket is not a session's to open, the door
 * its node serves its sessions (`how.worker`) is asked first, and the
 * line kept says so: that door lists only the ties its own machine's
 * messages make, so a need lost there may want a far tie. A need asked
 * there that neither lists is still nothing to its asker, and keeps a
 * line marked `unlisted`, since a machine whose needs all go nowhere
 * must show in the measure; that line keeps no word of the ask, none
 * being one a cell works on, so each such ask is kept, and says
 * `refused` where the door answered that it holds no such list. The
 * door goes first where both list, as the one its node means a session
 * there to ask. Who stopped
 * the asker is always said here, since it alone keeps such a cell from
 * being taken: `live` names it too, as one a need may be found through.
 * A record the folder won't take is left unkept rather than refusing the send: the
 * measure misses one line, and the asker still reaches its cell.
 */
export async function needAt(
	socket: string | undefined,
	asked: NeedAsked,
	how: Required<Pick<Reach, "live" | "stopped">> & {
		readonly keep: string;
		/** A worker machine's door for its sessions, asked first. */
		readonly worker?: string | undefined;
	},
): Promise<NeedRecord | undefined> {
	const keep = (record: NeedRecord) =>
		keepNeedOnce(how.keep, record).catch(() => {
			// A full or unwritable folder costs the measure this one line;
			// the send it routes still goes, as the doc above says.
		});
	const doors: [string | undefined, boolean][] = [
		[how.worker, true],
		[socket, false],
	];
	let refused = false;
	for (const [door, workers] of doors) {
		if (door === undefined) continue;
		const [cells, ties, hubs] = await Promise.all([
			listAt(door, "cell", CELL_FIELDS, LIST_PATIENCE_MS),
			listAt(door, "tie", ["strength", "heard", "today"], LIST_PATIENCE_MS),
			listAt(door, "hub", HUB_FIELDS, LIST_PATIENCE_MS),
		]);
		if (!lists(cells) || !lists(ties)) {
			if (workers) refused = cells !== undefined || ties !== undefined;
			continue;
		}
		const routed = routeNeed(asked, {
			foragers: foragersFrom(cells),
			ties: tieGraphFrom(ties, asked.at),
			hubs: hubs === undefined ? [] : hubsFrom(hubs),
			live: how.live,
			stopped: how.stopped,
		});
		const record: NeedRecord = workers ? { ...routed, door: "worker" } : routed;
		await keep(record);
		return record;
	}
	if (how.worker !== undefined) {
		await keep({
			need: asked.need,
			asker: asked.asker,
			words: [],
			at: asked.at,
			path: [],
			fit: null,
			cells: 0,
			door: "worker",
			unlisted: true,
			...(refused ? { refused: true as const } : {}),
		});
	}
	return undefined;
}

/**
 * Keeps a need as `keepNeed` does, unless its day's file holds one from
 * the same asker, in the same words and routed to the same fit, asked
 * within `NEED_AGAIN_MS` before it: that is the same ask sent again, so
 * neither found nor lost counts it twice. Kept on the file rather than
 * in memory, so a reload between the two changes nothing; the day before's
 * file is read too when the window reaches back past UTC midnight. A need
 * with no words any cell works on is kept each time, since nothing tells
 * one such ask from another. Two sends of one ask at the same moment may
 * both be kept, since the read and the append aren't one step: that costs
 * the measure a line.
 */
export async function keepNeedOnce(
	dir: string,
	record: NeedRecord,
): Promise<void> {
	const files = new Set([
		needsFile(dir, record.at - NEED_AGAIN_MS),
		needsFile(dir, record.at),
	]);
	for (const file of files) {
		if (await keptAlready(file, record)) return;
	}
	await keepNeed(dir, record);
}

/** Whether `file` holds `record`'s ask, kept within `NEED_AGAIN_MS`. */
async function keptAlready(file: string, record: NeedRecord): Promise<boolean> {
	let lines: string[];
	try {
		lines = (await readFile(file, "utf8")).split("\n");
	} catch {
		// No file yet for the day: nothing kept to match.
		return false;
	}
	if (record.words.length === 0) return false;
	const words = record.words.join(" ");
	return lines.some((line) => {
		const kept = keptLine(line);
		return (
			kept !== undefined &&
			kept.asker === record.asker &&
			kept.fit === record.fit &&
			kept.words.join(" ") === words &&
			record.at - kept.at >= 0 &&
			record.at - kept.at < NEED_AGAIN_MS
		);
	});
}

/** A kept line's ask, or nothing for a line this reader can't use. */
function keptLine(
	line: string,
): Pick<NeedRecord, "asker" | "fit" | "words" | "at"> | undefined {
	if (line.trim() === "") return undefined;
	try {
		const kept: unknown = JSON.parse(line);
		if (!isRecord(kept)) return undefined;
		const { asker, fit, words, at } = kept;
		if (typeof asker !== "string" || typeof at !== "number") return undefined;
		if (fit !== null && typeof fit !== "string") return undefined;
		if (!Array.isArray(words)) return undefined;
		return { asker, fit, at, words: words.map(String) };
	} catch {
		// A torn or foreign line matches no ask.
		return undefined;
	}
}

/** Whether a node answered a list with its records, if none. */
function lists(line: string | undefined): line is string {
	if (line === undefined) return false;
	try {
		const answer: unknown = JSON.parse(line);
		return isRecord(answer) && Array.isArray(answer.records);
	} catch {
		// Not an answer this reader knows: it listed nothing.
		return false;
	}
}

/** The records a node's list answers with, or none. */
function recordsOf(line: string): Record<string, unknown>[] {
	let answer: unknown;
	try {
		answer = JSON.parse(line);
	} catch {
		// Not a list this reader knows: it lists nothing.
		return [];
	}
	if (!isRecord(answer) || !Array.isArray(answer.records)) return [];
	return answer.records.filter(isRecord);
}
