/**
 * Who a pull request's review request names, as GitHub takes it and as
 * it answers.
 *
 * On 1 December a request for the team `Shopify/acheloians` went out as a
 * user login, GitHub added nobody, and the tool said it had asked; two
 * pull requests sat a day with no reviewer. So a team goes as a team, and
 * the request is believed only for the names GitHub's answer lists.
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

/** The logins and team slugs an answer lists as requested, lowercased. */
export interface Listed {
	users: Set<string>;
	teams: Set<string>;
}

/**
 * Split what the caller named into users and teams.
 *
 * A name with a slash is a team, `org/slug`, and GitHub takes only the
 * slug, and only of the repo's own organization. A leading `@` is how
 * people write either, so it is dropped. A name given twice, in any
 * case, is asked once.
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
			const key = `user:${name.toLowerCase()}`;
			if (request.askedAs.has(key)) continue;
			request.users.push(name);
			request.askedAs.set(key, actor);
			continue;
		}
		const org = name.slice(0, slash);
		const slug = name.slice(slash + 1);
		if (org.toLowerCase() !== owner.toLowerCase()) {
			if (!request.elsewhere.includes(actor)) request.elsewhere.push(actor);
			continue;
		}
		const key = `team:${slug.toLowerCase()}`;
		if (request.askedAs.has(key)) continue;
		request.teams.push(slug);
		request.askedAs.set(key, actor);
	}
	return request;
}

/**
 * Whom the request's own answer lists, when it is the pull request GitHub
 * documents it as answering with.
 *
 * This is the evidence read first, since it is the request's own result:
 * a team that assigns its reviews to members may swap itself for them,
 * before this answer or after it, and a later read is likelier to miss
 * it (council 000016, A). An answer of another
 * shape, or none, says nothing, and the list is read again instead.
 */
export function listedByRequest(answer: string): Listed | undefined {
	const pull = parsed(answer);
	if (pull === undefined) return undefined;
	return listedUnder(pull, "requested_reviewers", "requested_teams");
}

/**
 * Whom the pull request's `requested_reviewers` route lists. An answer
 * not of the shape GitHub documents lists nobody, so every name asked
 * for reads as missing rather than as asked.
 */
export function listedNow(answer: string): Listed {
	const list = parsed(answer);
	return (
		(list === undefined ? undefined : listedUnder(list, "users", "teams")) ?? {
			users: new Set(),
			teams: new Set(),
		}
	);
}

/** Which of the request isn't listed, compared without case as GitHub does. */
export function reviewersMissing(
	request: ReviewerRequest,
	listed: Listed,
): string[] {
	return [...request.askedAs]
		.filter(([key]) => {
			const [kind, name] = [key.slice(0, 5), key.slice(5)];
			return kind === "user:"
				? !listed.users.has(name)
				: !listed.teams.has(name);
		})
		.map(([, actor]) => actor);
}

/**
 * What to tell the caller when some of the request didn't take, naming
 * who was asked and who wasn't, and the likely way it went wrong.
 *
 * A team that assigns its reviews to members may swap itself for them
 * before GitHub answers (council 000112, A), so where `listed` names
 * people this request didn't, a missing team is said to read as one
 * handed to them may, beside the access it may lack. Those people may
 * have been asked before, and which team went to whom can't be told
 * from the list, so neither is claimed (council 000006, A and B).
 */
export function reviewersRefused(
	request: ReviewerRequest,
	missing: string[],
	repo: string,
	listed?: Listed,
): string {
	const took = [...request.askedAs.values()].filter(
		(actor) => !missing.includes(actor),
	);
	const asked = new Set(request.users.map((user) => user.toLowerCase()));
	const standIns = [...(listed?.users ?? [])].filter(
		(user) => !asked.has(user),
	);
	const handed =
		standIns.length > 0 ? missing.filter((actor) => actor.includes("/")) : [];
	const refused = missing.filter((actor) => !handed.includes(actor));
	const { elsewhere } = request;
	const parts = [
		took.length > 0 ? `asked ${took.join(", ")}` : "asked nobody",
		...(handed.length > 0
			? [
					`${repo} lists ${standIns.join(", ")}, whom this request didn't name, and not ${handed.join(", ")}: a team that assigns its reviews to members reads so once it has, and a team without access to the repository reads so too`,
				]
			: []),
		...(refused.length > 0
			? [
					`${repo} doesn't list ${refused.join(", ")} as requested, so GitHub didn't add them: a reviewer must be a collaborator, and a team must have access to the repository`,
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

/** JSON's value, or undefined where the text isn't JSON. */
function parsed(text: string): unknown {
	if (text.trim() === "") return undefined;
	try {
		return JSON.parse(text);
	} catch {
		// Text that isn't JSON lists nobody, which the caller says.
		return undefined;
	}
}

/**
 * The lowercased logins under `users` and slugs under `teams`, when both
 * are lists; undefined otherwise.
 */
function listedUnder(
	answer: unknown,
	users: string,
	teams: string,
): Listed | undefined {
	if (typeof answer !== "object" || answer === null) return undefined;
	const people: unknown = Reflect.get(answer, users);
	const groups: unknown = Reflect.get(answer, teams);
	if (!(Array.isArray(people) && Array.isArray(groups))) return undefined;
	return {
		users: new Set(namesIn(people, "login")),
		teams: new Set(namesIn(groups, "slug")),
	};
}

/** The lowercased `field` of each entry, where there is one. */
function namesIn(entries: unknown[], field: string): string[] {
	return entries.flatMap((entry: unknown) => {
		if (typeof entry !== "object" || entry === null) return [];
		const name: unknown = Reflect.get(entry, field);
		return typeof name === "string" ? [name.toLowerCase()] : [];
	});
}
