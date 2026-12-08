/**
 * What the user gets to decide about provider selection.
 *
 * Two knobs, both of which exist because guessing is worse
 * than asking. A repo mapping pins a repo to a provider with
 * ordered fallbacks, which is what a migration needs: while
 * one repo lives on two backends at once, the person doing
 * the work is the only one who knows which of them is the
 * real one today. A reference mapping teaches the substrate
 * a URL or short form no provider recognizes, so an internal
 * link shape can be adopted without shipping code.
 */

import { isRecord } from "../../internal/record.ts";
import type { ListedAuthor } from "./posting/posting.ts";

/** Pins a repo to providers, first registered one winning. */
export interface RepoMapping {
	/**
	 * Matched as a substring against the checkout path and
	 * each of its remote URLs. Substring rather than a
	 * pattern because the thing people have to hand is a repo
	 * name, and `Shopify/world` should just work.
	 */
	match: string;
	/**
	 * Provider ids in preference order. Ids that are not
	 * registered are skipped, which is what makes this safe
	 * to write before the provider ships.
	 */
	providers: string[];
	/**
	 * Where this repo is checked out, for reading it.
	 *
	 * Without it, the only repo reviewable from a session is
	 * the one the session is sitting in: a round elsewhere
	 * either reads the wrong project or, since that was
	 * stopped, refuses. Nothing else can supply this, because
	 * which directory holds a repo is a fact about this
	 * machine and no provider knows it.
	 */
	path?: string;
}

/** Teaches the substrate a reference shape. */
export interface ReferenceMapping {
	/**
	 * Regular expression matched against the whole reference.
	 * Named groups `repo` and `id` are read when present.
	 */
	pattern: string;
	/** Provider to hand the match to. */
	provider: string;
	/** Repo key to use when the pattern names no `repo`. */
	repo?: string;
}

/**
 * A repository that is the person's own, or the part of one that is:
 * with `paths`, only a change whose every touched file lies under
 * them, as a corner of a repository an organisation holds.
 */
export interface OwnRepository {
	/** As `owner/name`, or the key a provider gives it. */
	repo: string;
	paths?: string[];
}

/** The `review` section of the package config. */
export interface ReviewConfig {
	repos?: RepoMapping[];
	references?: ReferenceMapping[];
	/**
	 * The authors whose changes are posted on in the person's name
	 * (posting.ts); nobody's but their own where left out.
	 */
	posting?: ListedAuthor[];
	/**
	 * The accounts beyond the signed-in one that are the person's own
	 * (`review.posting.own`): a change one of them wrote is the
	 * person's, for a post and for an act alike (posting.ts).
	 */
	ownAccounts?: string[];
	/**
	 * The repositories that are the person's own beyond those their
	 * account owns, where a change asks nobody else's review.
	 */
	own?: OwnRepository[];
}

/** What parsing the section produced, and anything wrong with it. */
export interface LoadedReviewConfig {
	config: ReviewConfig;
	/** Complaints about the section, for the user to see. */
	problems: string[];
}

function stringList(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((entry): entry is string => typeof entry === "string")
		: [];
}

function readRepoMappings(value: unknown, problems: string[]): RepoMapping[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) {
		problems.push("review.repos should be a list of mappings.");
		return [];
	}
	const mappings: RepoMapping[] = [];
	for (const [index, entry] of value.entries()) {
		if (
			!isRecord(entry) ||
			typeof entry.match !== "string" ||
			entry.match.trim().length === 0
		) {
			// Non-empty, because matching is a substring test and every
			// string contains the empty one: an empty match claims every
			// repo there is, which for a mapping carrying a path means
			// every round in every repo reads one directory.
			problems.push(`review.repos[${index}] needs a non-empty "match" string.`);
			continue;
		}
		const providers = stringList(entry.providers);
		// Absolute and non-empty. A relative path is resolved against
		// whatever directory the session happens to be in, which is the
		// thing this field exists to stop mattering, and `~` is the
		// shell's expansion rather than one node does. Both fail far from
		// here and read as "that is not a checkout".
		const said = typeof entry.path === "string" ? entry.path.trim() : "";
		if (said.length > 0 && !said.startsWith("/")) {
			problems.push(
				`review.repos[${index}].path must be an absolute path; "${said}" is relative${said.startsWith("~") ? ", and a leading ~ is the shell's expansion rather than one node performs" : ""}.`,
			);
			continue;
		}
		const path = said.length > 0 ? said : undefined;
		// One or the other. A mapping used to be a way to pin a provider
		// and nothing else, so an empty list meant an entry that did
		// nothing; now it can also be the only place that says where a
		// repo lives, and saying that is a whole job.
		if (providers.length === 0 && path === undefined) {
			problems.push(
				`review.repos[${index}] needs at least one provider id, or a "path" saying where the repo is checked out.`,
			);
			continue;
		}
		mappings.push({
			match: entry.match,
			providers,
			...(path === undefined ? {} : { path }),
		});
	}
	return mappings;
}

function readReferenceMappings(
	value: unknown,
	problems: string[],
): ReferenceMapping[] {
	if (value === undefined) return [];
	if (!Array.isArray(value)) {
		problems.push("review.references should be a list of mappings.");
		return [];
	}
	const mappings: ReferenceMapping[] = [];
	for (const [index, entry] of value.entries()) {
		if (
			!isRecord(entry) ||
			typeof entry.pattern !== "string" ||
			typeof entry.provider !== "string"
		) {
			problems.push(
				`review.references[${index}] needs a "pattern" and a "provider".`,
			);
			continue;
		}
		try {
			// biome-ignore lint/correctness/noUnusedInstantiation: compiled only to see whether it throws.
			new RegExp(entry.pattern);
		} catch (error) {
			problems.push(
				`review.references[${index}] has an unusable pattern: ${
					error instanceof Error ? error.message : String(error)
				}`,
			);
			continue;
		}
		mappings.push({
			pattern: entry.pattern,
			provider: entry.provider,
			...(typeof entry.repo === "string" ? { repo: entry.repo } : {}),
		});
	}
	return mappings;
}

/**
 * A scope of an entry, read strictly: a list of non-empty strings, or
 * nothing where the entry names none. Anything else answers `false`,
 * since a scope that doesn't read must never widen its entry.
 */
function readScope(value: unknown): string[] | undefined | false {
	if (value === undefined) return undefined;
	if (!Array.isArray(value) || value.length === 0) return false;
	const scope: string[] = [];
	for (const one of value) {
		if (typeof one !== "string" || one.trim().length === 0) return false;
		scope.push(one.trim());
	}
	return scope;
}

/** One entry of the list of the person's own repositories, or nothing where it doesn't read. */
function readOwnEntry(entry: unknown): OwnRepository | undefined {
	if (typeof entry === "string") {
		return entry.trim() === "" ? undefined : { repo: entry.trim() };
	}
	if (!isRecord(entry) || typeof entry.repo !== "string") return undefined;
	// Kept to paths or said as a name: an entry with a key misspelt, or
	// with no paths, must not read as the whole repository.
	if (Object.keys(entry).some((key) => key !== "repo" && key !== "paths")) {
		return undefined;
	}
	const paths = readScope(entry.paths);
	if (entry.repo.trim() === "" || paths === false || paths === undefined) {
		return undefined;
	}
	return { repo: entry.repo.trim(), paths };
}

/**
 * The repositories the person lists as their own, read whole or not
 * at all: one entry that doesn't read leaves none, since a list half
 * read would lift a rule from a repository nobody can see was meant.
 */
function readOwn(value: unknown, problems: string[]): OwnRepository[] {
	if (value === undefined) return [];
	const read = Array.isArray(value) ? value.map(readOwnEntry) : [undefined];
	const own = read.filter((entry) => entry !== undefined);
	if (own.length < read.length) {
		problems.push(
			'review.own should be a list of repositories, each a name or { "repo", "paths" } with paths to keep it to.',
		);
		return [];
	}
	return own;
}

/** The list of authors whose changes are posted on, as the section says it. */
/** The keys an entry of the posting list takes. */
const ENTRY_KEYS = ["author", "repos", "paths"];

function readPosting(value: unknown, problems: string[]): ListedAuthor[] {
	if (value === undefined) return [];
	if (!isRecord(value)) {
		problems.push(
			"review.posting should be an object holding an authors list.",
		);
		return [];
	}
	if (value.authors === undefined) return [];
	if (!Array.isArray(value.authors)) {
		problems.push("review.posting.authors should be a list of entries.");
		return [];
	}
	const listed: ListedAuthor[] = [];
	for (const [index, entry] of value.authors.entries()) {
		const at = `review.posting.authors[${index}]`;
		if (
			!isRecord(entry) ||
			typeof entry.author !== "string" ||
			entry.author.trim().length === 0
		) {
			problems.push(`${at} needs a non-empty "author" string.`);
			continue;
		}
		// A scope misspelt is a scope meant: `repo` for `repos` must not
		// leave the entry holding everywhere.
		const stray = Object.keys(entry).find((key) => !ENTRY_KEYS.includes(key));
		if (stray !== undefined) {
			problems.push(
				`${at} has "${stray}", which is no key an entry takes (${ENTRY_KEYS.join(", ")}), so the entry is dropped rather than read without it.`,
			);
			continue;
		}
		const repos = readScope(entry.repos);
		const paths = readScope(entry.paths);
		if (repos === false || paths === false) {
			const [field, any] =
				repos === false ? ["repos", "repository"] : ["paths", "path"];
			problems.push(
				`${at} has "${field}" that is not a list of non-empty strings, so the entry is dropped rather than read as any ${any}.`,
			);
			continue;
		}
		listed.push({
			author: entry.author.trim(),
			...(repos === undefined ? {} : { repos }),
			...(paths === undefined ? {} : { paths }),
		});
	}
	return listed;
}

/**
 * The accounts the person calls their own, as `review.posting.own`
 * says them: read whole or not at all, since a name dropped from it
 * is refused work the person asked for, heard of nowhere else.
 */
function readOwnAccounts(value: unknown, problems: string[]): string[] {
	if (!isRecord(value) || value.own === undefined) return [];
	const own = value.own;
	if (
		!Array.isArray(own) ||
		!own.every((one) => typeof one === "string" && one.trim().length > 0)
	) {
		problems.push(
			"review.posting.own should be a list of account names, each a non-empty string, so none of it is read.",
		);
		return [];
	}
	return own.map((one: string) => one.trim());
}

/**
 * Parse the `review` section of the package config, reporting
 * anything malformed.
 *
 * Pure: the section is handed in already read, so this has no
 * opinion about where the package config file lives or how it is
 * loaded from disk: that is a host adapter's job.
 */
export function parseReviewSection(section: unknown): LoadedReviewConfig {
	if (section === undefined) return { config: {}, problems: [] };
	if (!isRecord(section)) {
		return {
			config: {},
			problems: ["The review config section should be an object."],
		};
	}
	const problems: string[] = [];
	const repos = readRepoMappings(section.repos, problems);
	const references = readReferenceMappings(section.references, problems);
	const posting = readPosting(section.posting, problems);
	const ownAccounts = readOwnAccounts(section.posting, problems);
	const own = readOwn(section.own, problems);
	return {
		config: {
			...(repos.length > 0 ? { repos } : {}),
			...(references.length > 0 ? { references } : {}),
			...(posting.length > 0 ? { posting } : {}),
			...(ownAccounts.length > 0 ? { ownAccounts } : {}),
			...(own.length > 0 ? { own } : {}),
		},
		problems,
	};
}
