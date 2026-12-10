/**
 * Every guard this package declares, in one place.
 *
 * Each extension declares the guards it fires on load, so a guard's
 * default holds whether or not the policy workflow is installed: a name
 * nobody declared resolves to block. Keeping the declarations here means
 * two extensions sharing a guard (the prose gate, say) declare the same
 * thing, and `/guards` lists one entry for it.
 *
 * Defaults follow one rule: a guard blocks where a mistake reaches other
 * people, cannot be undone, or has one right form, and redirects
 * everywhere else. So an approval that only lands on this machine or on
 * a change the owner controls redirects, going ahead and showing the
 * person what it would have asked; one that reaches other people
 * directly (Slack, mail, calendar) blocks. A form guard blocks, since a
 * PR, issue or commit is read by others and its refusal says exactly how
 * to retry. A safety guard blocks only what cannot be brought back.
 *
 * The rest redirect: the agent hears the refusal and its remedy in its
 * own tool result, and a call made again unchanged goes through as an
 * override, so a guard that is wrong about a write cannot corner it.
 * That is where the quest's write gates sit, since most of what they
 * refused since June was work that was fine.
 */

import { declareGuard, type GuardDeclaration } from "../../guardian/policy.ts";

const declare = (d: GuardDeclaration) => d;

/** The package's guards, by name. */
export const GUARDS = {
	commit: declare({
		name: "commit",
		class: "approval",
		description: "Shows a commit message before git commit runs",
		defaultMode: "redirect",
		groups: ["git"],
	}),
	commitVerification: declare({
		name: "commit-verification",
		class: "form",
		description: "Names on a commit's result the errors verification reports",
		// The commit is made: the errors it names are sometimes stale,
		// and the person asks for commits of work in progress. One sent
		// with a push in the same command is published before the errors
		// are heard, which a commit after it mends. Block refuses it
		// while the errors stand.
		defaultMode: "redirect",
		groups: ["git"],
	}),
	history: declare({
		name: "history",
		class: "safety",
		description: "Shows a rebase, stash drop or leased force push",
		defaultMode: "redirect",
		groups: ["git"],
	}),
	historyDestructive: declare({
		name: "history-destructive",
		class: "safety",
		description:
			"Sets aside what reset --hard, checkout -- ., branch -D and clean -f throw away, then lets them run, and what a restore or a forced switch does; leases a bare force push",
		defaultMode: "redirect",
		groups: ["git"],
	}),
	commitShape: declare({
		name: "commit-shape",
		class: "form",
		description: "Refuses an unquoted commit heredoc, naming the form to retry",
		defaultMode: "block",
		groups: ["git"],
	}),
	gitCli: declare({
		name: "git-cli",
		class: "form",
		description:
			"Splits a chained commit, gh pr or gh issue so each panel shows one",
		defaultMode: "block",
		groups: ["git"],
		follows: ["commit", "pr", "issue"],
	}),
	worldPushHooks: declare({
		name: "world-push-hooks",
		class: "form",
		description:
			"Refuses a push of World with --no-verify, which skips dev's pre-push checks",
		// A push reaches everyone on World, and there is one right form:
		// the same push without the flag.
		defaultMode: "block",
		groups: ["git"],
	}),
	roadPush: declare({
		name: "road-push",
		class: "form",
		description:
			"Refuses once a git push typed as a command in a checkout the machine names a push road for, naming the work tool; the same call made again runs",
		// What it is worth: where a road is named, git's own push is
		// refused by the remote or costs what the road was named to
		// spare, and a held tree's branch goes by `work push`, named in
		// the refusal. It is said once: `work push` carries no delete,
		// tag, other name or remote, nor a checkout no tree holds, and
		// the reading errs toward this checkout, so the same call made
		// again runs. A fenced session, which takes no road, is never
		// refused.
		defaultMode: "redirect",
		groups: ["git"],
	}),
	homeSearch: declare({
		name: "home-search",
		class: "form",
		description:
			"Says on the result of a find, rg, recursive grep or fd of the whole home folder, the disk, or pi's installed packages or session logs what it took in, naming a narrower folder",
		// A search reaches nobody else and a search of everything is
		// sometimes the point, so it runs. Block refuses it.
		defaultMode: "redirect",
		groups: ["shell"],
	}),
	worldBuildHere: declare({
		name: "world-build-here",
		class: "form",
		description:
			"Refuses a tec build, install or test, a Nix build or check, or a zone's dev environment (dev up, nix develop or shell) of World, on optimus, naming a lent builder or a cloud room",
		// The machine is the person's, and a word that builds go elsewhere
		// failed three times on 3 December, so a repeat never goes ahead;
		// the person can turn it off.
		defaultMode: "block",
		groups: ["shell"],
	}),
	elsewhereHere: declare({
		name: "elsewhere-here",
		class: "form",
		description:
			"Refuses an elsewhere run that would run on optimus (told --here, on no quest, or placed here), naming a cloud room",
		// The machine is the person's, and a word that it checks nothing
		// didn't hold on 5 December, so a repeat never goes ahead; the
		// person can turn it off.
		defaultMode: "block",
		groups: ["shell"],
	}),
	stash: declare({
		name: "stash",
		class: "form",
		description:
			"Says on a stash's result that nothing else sees it, and how to bring it back",
		// It runs: a stash is undone by popping it, and the person asks
		// for one. Block refuses it, pointing at a branch instead.
		defaultMode: "redirect",
		groups: ["git", "shell"],
	}),
	shellEdit: declare({
		name: "shell-edit",
		class: "form",
		description:
			"Says on a shell rewrite's result which tracked files it wrote, pointing at edit and write",
		// It runs: a generated file is sometimes tracked, and rewriting
		// it whole from the shell is then the point. Block refuses it.
		defaultMode: "redirect",
		groups: ["shell"],
	}),
	sleep: declare({
		name: "sleep",
		class: "form",
		description:
			"Sends a call that sleeps ten seconds or more to the background, and refuses a pause that spins a core",
		defaultMode: "redirect",
		groups: ["shell"],
	}),
	mixedTurn: declare({
		name: "mixed-turn",
		class: "form",
		description:
			"Refuses VM work chained after a build in one call, which holds a VM slot through the build, printing the split",
		defaultMode: "redirect",
		groups: ["shell"],
	}),
	pr: declare({
		name: "pr",
		class: "approval",
		description: "Shows a pull request's title and body before gh pr runs",
		defaultMode: "redirect",
		groups: ["github"],
	}),
	issue: declare({
		name: "issue",
		class: "approval",
		description: "Shows an issue's title and body before gh issue runs",
		defaultMode: "redirect",
		groups: ["github"],
	}),
	host: declare({
		name: "host",
		class: "form",
		description: "Sends a change on a host gh cannot see to the review tools",
		defaultMode: "block",
		groups: ["github"],
	}),
	councilFirst: declare({
		name: "council-first",
		class: "form",
		description:
			"Sends a shell gh pr that asks people to look to review_offer, which waits for our own council",
		// It reaches other people, and review_offer makes the same move
		// once a council has read the change, so there is one right form.
		defaultMode: "block",
		groups: ["github"],
	}),
	githubCli: declare({
		name: "github-cli",
		class: "form",
		description: "Holds gh bodies to the shapes the guardians can read",
		defaultMode: "block",
		groups: ["github"],
	}),
	attribution: declare({
		name: "attribution",
		class: "form",
		description:
			"Says on a gh command's result what went up without the footer",
		// An issue for each of several things the person asked for is
		// their work, and a later edit in a simple form puts the footer
		// on. Block refuses the command instead. A body file that can't
		// be read is refused in either, since no content gate read it.
		defaultMode: "redirect",
		groups: ["github"],
	}),
	prose: declare({
		name: "prose",
		class: "form",
		description: "Refuses authored text that breaks the prose standard",
		defaultMode: "block",
		groups: ["format"],
	}),
	sections: declare({
		name: "sections",
		class: "form",
		description:
			"Refuses a PR or issue body without its sections, or a PR section out of its shape",
		defaultMode: "block",
		groups: ["format"],
	}),
	titles: declare({
		name: "titles",
		class: "form",
		description: "Refuses a PR or issue title out of its convention",
		defaultMode: "block",
		groups: ["format"],
	}),
	reviewOffer: declare({
		name: "review-offer",
		class: "approval",
		description: "Shows what review_offer is about to do to a change",
		defaultMode: "redirect",
		groups: ["review"],
	}),
	reviewSay: declare({
		name: "review-say",
		class: "approval",
		description: "Shows a reply, comment or resolution before it posts",
		defaultMode: "redirect",
		groups: ["review"],
	}),
	reviewPublish: declare({
		name: "review-publish",
		class: "approval",
		description: "Shows a drafted review before it publishes",
		defaultMode: "redirect",
		groups: ["review"],
	}),
	slack: declare({
		name: "slack",
		class: "approval",
		description: "Asks before anything is sent to Slack",
		defaultMode: "block",
		groups: ["send"],
		// A message there goes out in Joel's name, so each one needs his yes
		// at the screen, and no setting turns that off (item 234).
		pinned: true,
	}),
	google: declare({
		name: "google",
		class: "approval",
		description: "Asks before mail is sent or the calendar changes",
		defaultMode: "block",
		groups: ["send"],
	}),
	// Agents outside the fence hold the person's own cloud sign-in, which
	// may change or delete production projects, so a delete or an access
	// or key change that reaches one asks them at their screen, waits
	// while they are away, and is refused with no screen. Other changes
	// go ahead, shown and recorded. No setting turns it off: only their
	// yes lets a grave one through.
	productionCloud: declare({
		name: "production-cloud",
		class: "safety",
		description:
			"Asks before a shell command deletes, or changes access or keys, in a production cloud project",
		defaultMode: "block",
		groups: ["shell"],
		pinned: true,
	}),
	// Only a hold's sender may otherwise end it, so this one asks: the
	// agent says it has the person's word, and only the person can say so.
	meshEndHold: declare({
		name: "mesh-end-hold",
		class: "approval",
		description: "Asks before ending another session's hold on your word",
		defaultMode: "block",
		groups: ["send"],
	}),
	questRecord: declare({
		name: "quest-record",
		class: "form",
		description: "Keeps quest folders to their record's shape",
		defaultMode: "block",
		groups: ["quest"],
	}),
	questOwnedFields: declare({
		name: "quest-owned-fields",
		class: "form",
		description:
			"Sends hand edits of a quest's stage, status, id or kind to the verb that owns them",
		defaultMode: "block",
		groups: ["quest"],
	}),
	questDocumentRead: declare({
		name: "quest-document-read",
		class: "form",
		description:
			"Sends a shell search or whole read of a quest document to quest show",
		// A repeat goes ahead: a session that needs the raw file, to check
		// what the quest tool wrote, says so by asking again.
		defaultMode: "redirect",
		groups: ["quest"],
	}),
	questTemp: declare({
		name: "quest-temp",
		class: "form",
		description: "Sends system temp writes to the quest's workspace",
		defaultMode: "redirect",
		groups: ["quest"],
	}),
	questPlanStage: declare({
		name: "quest-plan-stage",
		class: "form",
		description:
			"Defers edits to tracked code while a plan is in think or draft",
		defaultMode: "block",
		groups: ["quest"],
	}),
	questUntrackedTree: declare({
		name: "quest-untracked-tree",
		class: "form",
		description:
			"Adopts a git tree a quest in build writes into; block refuses instead",
		defaultMode: "redirect",
		groups: ["quest"],
	}),
	questHomeless: declare({
		name: "quest-homeless",
		class: "form",
		description:
			"Notes a build write outside every git tree; block refuses instead",
		defaultMode: "redirect",
		groups: ["quest"],
	}),
	// A VM here only slows this machine, and the refusal says how to send
	// it, so a run that truly needs this machine goes ahead when made again.
	// Blocks by default, unlike the other safety guards: someone asked for
	// these agents to stop, and a refusal a retry could talk past would
	// make the safe word a suggestion. It refuses only while a live stop
	// stands, and only the writes that stop reaches.
	pineapple: declare({
		name: "pineapple",
		class: "safety",
		description:
			"Refuses the pushes, pull-request writes and switches a standing safe-word stop reaches",
		defaultMode: "block",
		groups: ["git", "github", "review"],
	}),
	// A credential a mark replaced in a file git doesn't track, as a
	// `.env`, can't be brought back, so this blocks; a person who must
	// have a mark written sets it off.
	secretMarks: declare({
		name: "secret-marks",
		class: "safety",
		description:
			"Refuses a write or edit that would put a secret scrub's mark where a credential was",
		defaultMode: "block",
		groups: ["files"],
	}),
	// A write over a file the conversation never read loses what it held
	// unseen (25 November: a state file of asks), but the agent may know a
	// file a command it ran made, which no stamp records, so this
	// redirects: the agent hears why, and a write sent again over the file
	// as it then was goes through. A file that changes after is refused
	// anew.
	unreadWrite: declare({
		name: "unread-write",
		class: "safety",
		description:
			"Keeps aside what a file held before a write replaces it unread, or changed since it was read; refuses once where nothing can be kept or the file tools may not touch the file",
		defaultMode: "redirect",
		groups: ["files"],
	}),
	// A log-out, reboot or switch of users ends every session on the
	// machine, and a run ended mid-way can't be brought back, so this
	// blocks: on 18 November one ask for a log-out on equilibrius ended
	// five. It refuses only while the node says others are there, and
	// the refusal says where the ask goes instead; where a node can't
	// say and none that was read names anyone, the ask goes and is said
	// to have gone uncounted, and a check a wait runs is still refused.
	noSessionEndingAskWhileLive: declare({
		name: "no-session-ending-ask-while-live",
		class: "safety",
		description:
			"Refuses an ask, look or wait asking the person to log out, reboot, restart, shut down or switch users on a machine while other sessions are live there, and, once one went through past sessions it spared, a later ask, look or wait in the same run naming a listed command word, or running a check that names one or hides what it runs behind the shell; a reply is never withheld",
		defaultMode: "block",
		groups: ["send"],
	}),
	vmHere: declare({
		name: "vm-here",
		class: "form",
		description:
			"Refuses a public repo's VM check or test the builder could take but the interceptor can't send",
		defaultMode: "redirect",
		groups: ["shell"],
	}),
} as const;

/** Declare the named guards, as an extension does on load. */
export function declareGuards(...guards: GuardDeclaration[]): void {
	for (const guard of guards) declareGuard(guard);
}
