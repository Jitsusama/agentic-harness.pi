/**
 * Who a pull request's review request names, as GitHub takes it and as
 * it reads back.
 *
 * On 1 December a request for the team `Shopify/acheloians` went out as a
 * user login, GitHub added nobody, and the tool said it had asked; two
 * pull requests sat a day with no reviewer. So a team goes as a team, and
 * the request is believed only once the pull request lists it.
 */

/** A request split the way GitHub's route wants it. */
export interface ReviewerRequest {
	/** Logins, sent as `reviewers`. */
	users: string[];
	/** Team slugs in the repo's own organization, sent as `team_reviewers`. */
	teams: string[];
	/** What was asked for, by each slug or login it went as. */
	askedAs: Map<string, string>;
	/** Teams of another organization, which no pull request here can ask. */
	elsewhere: string[];
}

/**
 * Split what the caller named into users and teams.
 *
 * A name with a slash is a team, `org/slug`, and GitHub takes only the
 * slug, and only of the repo's own organization. A leading `@` is how
 * people write either, so it is dropped.
 */
export function reviewerRequest(
	actors: string[],
	owner: string,
): ReviewerRequest {
	const request: ReviewerRequest = {
		users: [],
		teams: [],
		askedAs: new Map(),
		elsewhere: [],
	};
	for (const actor of actors) {
		const name = actor.trim().replace(/^@/, "");
		const slash = name.indexOf("/");
		if (slash === -1) {
			request.users.push(name);
			request.askedAs.set(`user:${name.toLowerCase()}`, actor);
			continue;
		}
		const org = name.slice(0, slash);
		const slug = name.slice(slash + 1);
		if (org.toLowerCase() !== owner.toLowerCase()) {
			request.elsewhere.push(actor);
			continue;
		}
		request.teams.push(slug);
		request.askedAs.set(`team:${slug.toLowerCase()}`, actor);
	}
	return request;
}

/**
 * Which of the request the pull request doesn't list, from the answer to
 * its `requested_reviewers` route.
 *
 * Logins and slugs are compared without case, as GitHub compares them.
 * An answer that isn't the shape GitHub documents lists nobody, so every
 * name asked for reads as missing rather than as asked.
 */
export function reviewersMissing(
	request: ReviewerRequest,
	answer: unknown,
): string[] {
	const listed = new Set([
		...namesIn(answer, "users", "login").map((login) => `user:${login}`),
		...namesIn(answer, "teams", "slug").map((slug) => `team:${slug}`),
	]);
	return [...request.askedAs]
		.filter(([key]) => !listed.has(key))
		.map(([, actor]) => actor);
}

/** The lowercased `field` of each entry under `list`, where there is one. */
function namesIn(answer: unknown, list: string, field: string): string[] {
	if (typeof answer !== "object" || answer === null) return [];
	const entries: unknown = Reflect.get(answer, list);
	if (!Array.isArray(entries)) return [];
	return entries.flatMap((entry: unknown) => {
		if (typeof entry !== "object" || entry === null) return [];
		const name: unknown = Reflect.get(entry, field);
		return typeof name === "string" ? [name.toLowerCase()] : [];
	});
}

/**
 * What to tell the caller when some of the request didn't take, naming
 * who was asked and who wasn't, and the likely way it went wrong.
 */
export function reviewersRefused(
	asked: string[],
	missing: string[],
	elsewhere: string[],
	repo: string,
): string {
	const took = asked.filter(
		(actor) => !missing.includes(actor) && !elsewhere.includes(actor),
	);
	const parts = [
		took.length > 0 ? `asked ${took.join(", ")}` : "asked nobody",
		...(missing.length > 0
			? [
					`${repo} doesn't list ${missing.join(", ")} as requested after the request, so GitHub didn't add them: a reviewer must be a collaborator, and a team must have access to the repository`,
				]
			: []),
		...(elsewhere.length > 0
			? [
					`${elsewhere.join(", ")} ${elsewhere.length === 1 ? "is a team" : "are teams"} of another organization, which a pull request in ${repo} can't ask`,
				]
			: []),
	];
	return `${parts.join("; ")}.`;
}
