/**
 * Making and changing pull requests on GitHub.
 *
 * Every write goes through the REST API with a JSON body on disk,
 * rather than through `gh pr create` and its siblings. The porcelain
 * commands are friendlier to type and worse to call: they infer the
 * base from the current checkout, they read a title out of the last
 * commit when one is not given, and their flags have defaults that
 * change what an omitted argument means. A caller here has already
 * decided all of that, and inference at this layer would quietly
 * overrule it.
 *
 * The body goes through a file for the same reason a commit message
 * does. A pull request body is prose with newlines, quotes and
 * backticks in it, and putting that on a command line is a quoting bug
 * waiting for the first person who writes a shell snippet in a
 * description.
 */

import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isRecord } from "../../../../internal/record.ts";
import { type Exec, run } from "../../../exec/index.ts";
import type { Change, ChangeRef, RepoLocator } from "../../change.ts";
import type { RerunOutcome } from "../../checks.ts";
import type {
	AuthoringFacet,
	ChangeDraft,
	ChangeEdit,
	MergeOutcome,
	MergeRequest,
	SetEdit,
} from "../../provider.ts";
import { githubChange, ownerRepoFromKey } from "./claims.ts";
import { labelsAndAssignees } from "./fields.ts";
import {
	type Listed,
	listedByRequest,
	listedNow,
	type ReviewerRequest,
	reviewerRequest,
	reviewersMissing,
	reviewersRefused,
} from "./reviewers.ts";

/** `owner/name`, as every GitHub route wants it. */
function slugOf(repo: RepoLocator): string {
	const owned = ownerRepoFromKey(repo.key);
	if (!owned) throw new Error(`${repo.key} is not a GitHub repo key`);
	return `${owned.owner}/${owned.repo}`;
}

/** Build the authoring facet. */
export function githubAuthoring(exec: Exec): AuthoringFacet {
	/**
	 * One API call carrying a JSON body.
	 *
	 * The temp file is cleaned up in a finally, and a failure to clean
	 * it up is swallowed: a leftover file is harmless, and letting it
	 * fail would turn a successful write into a reported error.
	 */
	async function send(
		method: "POST" | "PATCH" | "PUT" | "DELETE",
		route: string,
		payload: Record<string, unknown>,
		what: string,
	): Promise<string> {
		const file = join(
			tmpdir(),
			`pi-review-authoring-${Date.now()}-${Math.random()}.json`,
		);
		try {
			await writeFile(file, JSON.stringify(payload), "utf8");
			return await run(
				exec,
				"gh",
				["api", "--method", method, route, "--input", file],
				what,
			);
		} finally {
			try {
				await unlink(file);
			} catch {
				// A leftover temp file is harmless, and failing to remove
				// one must not fail the write that already succeeded.
			}
		}
	}

	/**
	 * The merge method to ask for when the caller named none, from the
	 * repo's own settings.
	 *
	 * Leaving the method out is not neutral: GitHub reads that as a merge
	 * commit, which a repo that forbids them refuses. So a repo that takes
	 * merge commits is sent none, as it always was, and one that does not
	 * gets the first way it does take, squash before rebase. Undefined
	 * when the settings can't be read, which sends none and lets GitHub's
	 * refusal say why.
	 */
	async function allowedMethod(
		repo: RepoLocator,
	): Promise<"squash" | "rebase" | undefined> {
		let settings: Record<string, unknown>;
		try {
			settings = JSON.parse(
				await run(
					exec,
					"gh",
					["api", `repos/${slugOf(repo)}`],
					`reading ${slugOf(repo)}'s merge settings`,
				),
			);
		} catch {
			return undefined;
		}
		if (settings.allow_merge_commit !== false) return undefined;
		if (settings.allow_squash_merge === true) return "squash";
		if (settings.allow_rebase_merge === true) return "rebase";
		return undefined;
	}

	/** A GitHub answer read as an object, or an empty one when it can't be. */
	async function readObject(
		path: string,
		what: string,
	): Promise<Record<string, unknown>> {
		try {
			const read: unknown = JSON.parse(
				await run(exec, "gh", ["api", path], what),
			);
			return isRecord(read) ? read : {};
		} catch {
			// Unread, the message falls back to the trailer alone, which still
			// says who wrote it; the merge itself must not fail for a read.
			return {};
		}
	}

	/**
	 * The message of the commit GitHub writes, ending in the caller's
	 * trailer, or none where GitHub's own keeps it already.
	 *
	 * A merge commit's message is what the repo's setting says, the pull's
	 * title by default, its body, or nothing, kept above the trailer. A
	 * squash's default message is the branch's commits' own, which carry
	 * their trailers, so it is sent none; a repo that squashes to the
	 * pull's body or to nothing gets that with the trailer. A rebase writes
	 * no commit of its own.
	 */
	async function mergeMessage(
		ref: ChangeRef,
		method: string | undefined,
		trailer: string | undefined,
	): Promise<string | undefined> {
		if (trailer === undefined || method === "rebase") return undefined;
		const squash = method === "squash";
		const settings = await readObject(
			`repos/${slugOf(ref.repo)}`,
			`reading ${slugOf(ref.repo)}'s merge messages`,
		);
		const setting = squash
			? settings.squash_merge_commit_message
			: settings.merge_commit_message;
		if (squash && setting !== "PR_BODY" && setting !== "BLANK") {
			return undefined;
		}
		if (setting === "BLANK") return trailer;
		const pull = await readObject(
			`repos/${slugOf(ref.repo)}/pulls/${ref.id}`,
			`reading pull request ${ref.id}'s title and body`,
		);
		const kept = setting === "PR_BODY" ? pull.body : pull.title;
		return typeof kept === "string" && kept.trim() !== ""
			? `${kept}\n\n${trailer}`
			: trailer;
	}

	/**
	 * Put a pull request in GitHub's merge queue, guarded on the head the
	 * caller expected, the same guard the merge endpoint takes.
	 */
	async function enqueue(
		ref: ChangeRef,
		expectedHead: string | undefined,
	): Promise<MergeOutcome> {
		const pull = JSON.parse(
			await run(
				exec,
				"gh",
				["api", `repos/${slugOf(ref.repo)}/pulls/${ref.id}`],
				`reading pull request ${ref.id}`,
			),
		) as { node_id?: unknown };
		if (typeof pull.node_id !== "string") {
			throw new Error(
				`pull request ${ref.id} must go through the merge queue, and GitHub did not say its id`,
			);
		}
		const guarded = expectedHead !== undefined;
		await run(
			exec,
			"gh",
			[
				"api",
				"graphql",
				"-f",
				`query=mutation($id: ID!${guarded ? ", $head: GitObjectID" : ""}) { enqueuePullRequest(input: { pullRequestId: $id${guarded ? ", expectedHeadOid: $head" : ""} }) { mergeQueueEntry { id } } }`,
				// Raw strings, since -F would read an all-digit prefix as a number.
				"-f",
				`id=${pull.node_id}`,
				...(guarded ? ["-f", `head=${expectedHead}`] : []),
			],
			`adding pull request ${ref.id} to the merge queue`,
		);
		return { kind: "enqueued", detail: "added to the merge queue" };
	}

	/** A GraphQL mutation, for the two things REST will not do. */
	async function mutate(
		query: string,
		id: string,
		what: string,
	): Promise<void> {
		await run(
			exec,
			"gh",
			["api", "graphql", "-f", `query=${query}`, "-F", `id=${id}`],
			what,
		);
	}

	/** One API call with no body, for the routes that take none. */
	async function call(
		method: "DELETE" | "GET",
		route: string,
		what: string,
	): Promise<void> {
		await run(exec, "gh", ["api", "--method", method, route], what);
	}

	/**
	 * Apply a set edit to labels or assignees.
	 *
	 * Both live on the issue rather than the pull request. GitHub models a
	 * pull request as an issue with a branch attached, so `PATCH
	 * /pulls/{n}` takes a title, a body and a base and knows nothing about
	 * labels; the `/issues/{n}` routes own those. The pull request
	 * representation does report them on the way out, which is why reading
	 * costs nothing extra and writing costs a separate call.
	 *
	 * `add` and `remove` are native here, and that is the point of
	 * {@link SetEdit}: doing either through a wholesale replace means
	 * reading the current list and writing it back, which drops whatever
	 * anybody else changed in between.
	 */
	async function applySetEdit(
		ref: ChangeRef,
		field: "labels" | "assignees",
		edit: SetEdit<string>,
	): Promise<void> {
		const issue = `repos/${slugOf(ref.repo)}/issues/${ref.id}`;
		const what = `changing the ${field} of pull request ${ref.id}`;

		if (edit.action === "clear") {
			await send("PATCH", issue, { [field]: [] }, what);
			return;
		}
		if (edit.action === "set") {
			await send("PATCH", issue, { [field]: edit.value }, what);
			return;
		}
		if (edit.value.length === 0) return;
		if (edit.action === "add") {
			await send("POST", `${issue}/${field}`, { [field]: edit.value }, what);
			return;
		}
		// Removing differs between the two, which is GitHub's asymmetry
		// rather than a choice here: a label is named in the path, one call
		// each, and assignees come off together in a body.
		if (field === "assignees") {
			await send(
				"DELETE",
				`${issue}/assignees`,
				{ assignees: edit.value },
				what,
			);
			return;
		}
		for (const label of edit.value) {
			await call(
				"DELETE",
				`${issue}/labels/${encodeURIComponent(label)}`,
				what,
			);
		}
	}

	/** The node id GitHub's GraphQL wants, which REST does not carry. */
	async function nodeId(ref: ChangeRef): Promise<string> {
		const stdout = await run(
			exec,
			"gh",
			["api", `repos/${slugOf(ref.repo)}/pulls/${ref.id}`, "--jq", ".node_id"],
			`reading the id of pull request ${ref.id}`,
		);
		return stdout.trim();
	}

	return {
		async propose(draft: ChangeDraft): Promise<Change> {
			const create = () =>
				send(
					"POST",
					`repos/${slugOf(draft.repo)}/pulls`,
					{
						base: draft.base,
						head: draft.head,
						title: draft.title,
						body: draft.body,
						// Always sent, never omitted. This backend defaults to
						// ready and another defaults to draft, so an absent flag
						// means two different things and the same call would
						// produce a different change depending on where it landed.
						draft: draft.draft,
					},
					`proposing ${draft.head} onto ${draft.base}`,
				);
			const raw = await create();
			const proposed = proposalFrom(
				draft.repo,
				raw.trim() === "" ? await afterNoAnswer(draft, create) : raw,
			);

			// A second call, because the create route does not take them: a
			// pull request is an issue with a branch, and labels belong to
			// the issue half. Sent after the change exists rather than not
			// at all, since a caller who asked for a label and silently did
			// not get one has no way to tell.
			if (draft.labels?.length) {
				await applySetEdit(proposed.ref, "labels", {
					action: "add",
					value: draft.labels,
				});
			}
			if (draft.assignees?.length) {
				await applySetEdit(proposed.ref, "assignees", {
					action: "add",
					value: draft.assignees,
				});
			}
			return proposed;
		},

		async edit(ref: ChangeRef, edit: ChangeEdit): Promise<Change> {
			const payload: Record<string, unknown> = {};
			if (edit.title) {
				payload.title = edit.title.action === "clear" ? "" : edit.title.value;
			}
			if (edit.body) {
				payload.body = edit.body.action === "clear" ? "" : edit.body.value;
			}
			if (edit.base) {
				if (edit.base.action === "clear") {
					// A change with no base is not a change. Sending an empty
					// string here would be accepted as a branch named "" and
					// rejected far from the call that caused it.
					throw new Error(
						"A change has to target something, so its base cannot be cleared. Set it to another branch instead.",
					);
				}
				payload.base = edit.base.value;
			}

			if (edit.labels) await applySetEdit(ref, "labels", edit.labels);
			if (edit.assignees) await applySetEdit(ref, "assignees", edit.assignees);

			// Read the change back rather than PATCHing nothing, for an edit
			// that only touched labels. Sending an empty body here is
			// accepted and returns the change unchanged, so this is about
			// saying what happened rather than about correctness.
			const route = `repos/${slugOf(ref.repo)}/pulls/${ref.id}`;
			const raw =
				Object.keys(payload).length === 0
					? await run(
							exec,
							"gh",
							["api", route],
							`reading pull request ${ref.id} back`,
						)
					: await send(
							"PATCH",
							route,
							payload,
							`editing pull request ${ref.id}`,
						);
			return proposalFrom(ref.repo, raw);
		},

		async setDraft(ref: ChangeRef, draft: boolean): Promise<void> {
			// Not a field on the pull request. GitHub moves a change
			// between draft and ready only through these two mutations,
			// which is why this is its own method rather than part of edit.
			const id = await nodeId(ref);
			await mutate(
				draft ? CONVERT_TO_DRAFT : MARK_READY,
				id,
				`${draft ? "returning" : "readying"} pull request ${ref.id}`,
			);
		},

		async close(ref: ChangeRef, comment?: string): Promise<void> {
			// The comment goes first. A close that fails afterwards still
			// leaves the reason behind, where the other order leaves a
			// silently shut change nobody can account for.
			if (comment !== undefined && comment.trim() !== "") {
				await send(
					"POST",
					`repos/${slugOf(ref.repo)}/issues/${ref.id}/comments`,
					{ body: comment },
					`saying why pull request ${ref.id} is being closed`,
				);
			}
			await send(
				"PATCH",
				`repos/${slugOf(ref.repo)}/pulls/${ref.id}`,
				{ state: "closed" },
				`closing pull request ${ref.id}`,
			);
		},

		async reopen(ref: ChangeRef): Promise<void> {
			await send(
				"PATCH",
				`repos/${slugOf(ref.repo)}/pulls/${ref.id}`,
				{ state: "open" },
				`reopening pull request ${ref.id}`,
			);
		},

		keptHead(ref: ChangeRef): string | undefined {
			// GitHub keeps every pull request's head under a ref of the
			// pull request's own, whatever becomes of its branch.
			return /^[1-9]\d*$/.test(ref.id) ? `refs/pull/${ref.id}/head` : undefined;
		},

		async merge(ref: ChangeRef, request: MergeRequest): Promise<MergeOutcome> {
			const method = request.method ?? (await allowedMethod(ref.repo));
			const message = await mergeMessage(ref, method, request.trailer);
			let answered: string;
			try {
				answered = await send(
					"PUT",
					`repos/${slugOf(ref.repo)}/pulls/${ref.id}/merge`,
					{
						...(method === undefined ? {} : { merge_method: method }),
						...(message === undefined ? {} : { commit_message: message }),
						...(request.expectedHead === undefined
							? {}
							: { sha: request.expectedHead }),
					},
					`merging pull request ${ref.id}`,
				);
			} catch (error) {
				// A branch behind GitHub's merge queue refuses this endpoint, and
				// says so in words; agents met it five times in a week and found
				// the queue by hand. Joining it is what merging means there.
				const said = error instanceof Error ? error.message : String(error);
				if (/is in the merge queue/i.test(said)) {
					return { kind: "enqueued", detail: "already in the merge queue" };
				}
				if (/through the merge queue/i.test(said)) {
					return enqueue(ref, request.expectedHead);
				}
				throw error;
			}
			// This endpoint lands the change then and there, so `merged` is the
			// honest word for it. A queued branch never gets here: it is
			// refused above and joins the queue instead.
			//
			// The sha is passed on when the answer carries one and left out when
			// it does not, rather than being defaulted to the head we sent: absent
			// means unreported, and a commit is the one field a caller might go
			// and look up.
			const commit = shaFrom(answered);
			return { kind: "merged", ...(commit === undefined ? {} : { commit }) };
		},

		async rerun(ref: ChangeRef, which?: string): Promise<RerunOutcome> {
			// Actions reruns are keyed by run and a change is not a run, so
			// the head commit is the join between them. Read back rather
			// than taken on trust: a rerun aimed at a commit that has been
			// pushed past spends CI on code nobody is looking at.
			const head = await run(
				exec,
				"gh",
				[
					"pr",
					"view",
					ref.id,
					"--repo",
					slugOf(ref.repo),
					"--json",
					"headRefOid",
					"--jq",
					".headRefOid",
				],
				`reading the head of pull request ${ref.id}`,
			);
			const sha = head.trim();
			if (sha === "") {
				return {
					kind: "declined",
					reason: "its head commit could not be read",
				};
			}

			const listed = await run(
				exec,
				"gh",
				[
					"api",
					`/repos/${slugOf(ref.repo)}/actions/runs?head_sha=${sha}&per_page=20`,
					"--jq",
					".workflow_runs[] | [.id, .name] | @tsv",
				],
				`listing workflow runs for ${sha.slice(0, 7)}`,
			);
			const runs = listed
				.split("\n")
				.map((line) => line.split("\t"))
				.flatMap(([id, name]) =>
					id && name && (which === undefined || name === which)
						? [{ id, name }]
						: [],
				);

			// Declined rather than a start nobody made. A repo can report
			// checks this cannot rerun, because a check can come from any
			// app and only Actions has runs, and a silent no-op here reads
			// as "CI is going again" while nothing is.
			if (runs.length === 0) {
				return {
					kind: "declined",
					reason:
						which === undefined
							? `no GitHub Actions run exists for ${sha.slice(0, 7)}, so whatever reports these checks is not Actions and has to be rerun where it lives`
							: `no GitHub Actions run named ${which} exists for ${sha.slice(0, 7)}`,
				};
			}

			for (const { id } of runs) {
				await send(
					"POST",
					`repos/${slugOf(ref.repo)}/actions/runs/${id}/rerun`,
					{},
					`rerunning workflow run ${id}`,
				);
			}
			return { kind: "started", ...(which ? { which } : {}) };
		},

		async requestReviewers(ref: ChangeRef, actors: string[]): Promise<void> {
			// GitHub accepts an empty request and does nothing with it,
			// which would leave a caller believing it asked somebody.
			if (actors.length === 0) return;
			const slug = slugOf(ref.repo);
			const route = `repos/${slug}/pulls/${ref.id}/requested_reviewers`;
			const request = reviewerRequest(actors, slug.split("/")[0] ?? "");
			const listed =
				request.askedAs.size > 0
					? await askFor(route, request, ref)
					: undefined;
			const missing = listed ? reviewersMissing(request, listed) : [];
			if (missing.length > 0 || request.elsewhere.length > 0) {
				throw new Error(reviewersRefused(request, missing, slug, listed));
			}
		},
	};

	/**
	 * Send the request, and say whom GitHub lists as asked.
	 *
	 * GitHub has answered a request it didn't carry out as if it had, so
	 * success is read from the pull request it answers with, or, where it
	 * answers with nothing of that shape, from the list read again.
	 */
	async function askFor(
		route: string,
		request: ReviewerRequest,
		ref: ChangeRef,
	): Promise<Listed> {
		const answer = await send(
			"POST",
			route,
			{
				...(request.users.length > 0 ? { reviewers: request.users } : {}),
				...(request.teams.length > 0 ? { team_reviewers: request.teams } : {}),
			},
			`requesting reviewers on pull request ${ref.id}`,
		);
		const listed = listedByRequest(answer);
		if (listed !== undefined) return listed;
		try {
			return listedNow(
				await run(
					exec,
					"gh",
					["api", route],
					`reading the reviewers requested on pull request ${ref.id}`,
				),
			);
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error);
			throw new Error(
				`GitHub took the request for ${[...request.askedAs.values()].join(", ")} without saying whom it reached, and reading the pull request's list failed, so whether they were asked isn't known: ${reason}`,
			);
		}
	}

	/**
	 * The change a create made, when the create answered with nothing.
	 *
	 * On 6 November `gh api` twice ended a create cleanly with nothing on
	 * its output and made no pull request, while the same call from a shell
	 * made one at once. An empty answer says neither whether the change
	 * exists nor what it is, so the open pull request from the head is
	 * looked up; when there is none, nothing was made, and creating again
	 * can't make a second.
	 */
	async function afterNoAnswer(
		draft: ChangeDraft,
		create: () => Promise<string>,
	): Promise<string> {
		const open = await openFrom(draft);
		if (open !== undefined) return open;
		const again = await create();
		if (again.trim() !== "") return again;
		throw new Error(
			`GitHub answered proposing ${draft.head} onto ${draft.base} with nothing, twice, and no pull request from ${draft.head} is open.`,
		);
	}

	/** The one open pull request from the draft's head, as the API gives it. */
	async function openFrom(draft: ChangeDraft): Promise<string | undefined> {
		const slug = slugOf(draft.repo);
		const owner = slug.split("/")[0] ?? "";
		const listed: unknown = JSON.parse(
			(await run(
				exec,
				"gh",
				[
					"api",
					`repos/${slug}/pulls?head=${encodeURIComponent(`${owner}:${draft.head}`)}&base=${encodeURIComponent(draft.base)}&state=open`,
				],
				`looking for the pull request from ${draft.head}`,
			)) || "[]",
		);
		if (!Array.isArray(listed) || listed.length !== 1) return undefined;
		return JSON.stringify(listed[0]);
	}

	/** The change the API handed back, read the way a fetch reads one. */
	function proposalFrom(repo: RepoLocator, stdout: string): Change {
		const raw: unknown = JSON.parse(stdout);
		if (typeof raw !== "object" || raw === null) {
			throw new Error("GitHub answered with something that is not a change.");
		}
		return restProposal(repo, raw as Record<string, unknown>);
	}
}

/** Move a ready change back to draft. */
const CONVERT_TO_DRAFT =
	"mutation($id: ID!) { convertPullRequestToDraft(input: {pullRequestId: $id}) { pullRequest { id } } }";

/** Move a draft change to ready. */
const MARK_READY =
	"mutation($id: ID!) { markPullRequestReadyForReview(input: {pullRequestId: $id}) { pullRequest { id } } }";

/** A string, or nothing. */
function str(value: unknown): string | undefined {
	return typeof value === "string" && value !== "" ? value : undefined;
}

/** The commit a merge answer names, when it names one and the text parses. */
function shaFrom(answered: string): string | undefined {
	try {
		const body: unknown = JSON.parse(answered);
		if (typeof body !== "object" || body === null) return undefined;
		return str((body as Record<string, unknown>).sha);
	} catch {
		// The merge went through; only the sha is unreadable. Failing the call
		// over that would turn a landed change into a reported error, which is
		// the one outcome worse than not naming the commit.
		return undefined;
	}
}

/** A nested object, or an empty one. */
function nested(value: Record<string, unknown>, key: string) {
	const held = value[key];
	return typeof held === "object" && held !== null
		? (held as Record<string, unknown>)
		: {};
}

/**
 * One pull request as REST spells it.
 *
 * A local copy rather than the proposals facet's, because that one is
 * private to its module and exporting it would widen a surface only to
 * save a dozen lines. If a third caller appears, that is the moment to
 * move it.
 */
function restProposal(repo: RepoLocator, raw: Record<string, unknown>): Change {
	const id = String(raw.number ?? "");
	const state = raw.merged_at
		? "merged"
		: str(raw.state) === "closed"
			? "closed"
			: "open";
	return {
		ref: githubChange(repo, id),
		title: str(raw.title) ?? "",
		body: str(raw.body) ?? "",
		state,
		draft: raw.draft === true,
		author: { id: str(nested(raw, "user").login) ?? "" },
		base: str(nested(raw, "base").ref) ?? "",
		head: str(nested(raw, "head").ref) ?? "",
		...(str(nested(raw, "head").sha)
			? { headCommit: str(nested(raw, "head").sha) }
			: {}),
		...(str(raw.created_at) ? { createdAt: str(raw.created_at) } : {}),
		...(str(raw.updated_at) ? { updatedAt: str(raw.updated_at) } : {}),
		...(str(raw.html_url) ? { url: str(raw.html_url) } : {}),
		...labelsAndAssignees(raw),
	};
}
