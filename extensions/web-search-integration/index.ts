/**
 * Web Search Integration Extension
 *
 * Two tools for the LLM:
 *   - web_search: search the web via headless Chrome
 *   - web_read: fetch and extract readable content from a URL
 *
 * Uses puppeteer-core (existing Chrome install), defuddle and jsdom.
 * web_read returns a bundle of representations (article, inner text, DOM,
 * screenshot tiles) written to disk, plus a pointer manifest so the model
 * opens only what it needs. Custom renderCall/renderResult keep TUI output
 * compact.
 */

import type {
	AgentToolResult,
	ExtensionAPI,
} from "@earendil-works/pi-coding-agent";
import { Type } from "@sinclair/typebox";
import {
	claimArtifactDirectory,
	prepareArtifactOwnership,
} from "../../lib/core/internal/artifacts/ownership.ts";
import { hosted, sessionKeyOf } from "../../lib/core/session/index.ts";
import { heldSessionStatus } from "../../lib/core/session/roster.ts";
import { closeBrowser, killBrowserSync } from "../../lib/core/web/browser.ts";
import {
	hasCachedKey,
	KeyringSetupNeeded,
	StaleKeyError,
	setupChromeKey,
} from "../../lib/core/web/cookies/index.ts";
import { sessionDir } from "../../lib/core/web/envelope/sink.ts";
import {
	AuthSetupNeeded,
	cleanupSessionBundles,
	readPage,
	reapAbandonedBundles,
} from "../../lib/core/web/reader.ts";
import { webSearch as doSearch } from "../../lib/core/web/search.ts";
import { processGlobal } from "../../lib/internal/process/process-global.ts";
import { endsWithItsPrompts, runOrHandOff } from "../../lib/jobs/hand-off.ts";
import { count } from "../../lib/ui/count.ts";
import { asText, drawInto, renderToolCall } from "../../lib/ui/tool-call.ts";
import { formatManifest } from "./manifest.ts";

/** Details returned by web_read on success. */
interface ReaderDetails {
	title?: string;
	url?: string;
	excerpt?: string;
	dir?: string;
	tiles?: number;
	truncated?: boolean;
}

/** Type guard for successful web_read details. */
function isReaderDetails(details: unknown): details is ReaderDetails {
	return (
		typeof details === "object" && details !== null && !("error" in details)
	);
}

/** The most a background read's label holds, as a command's does. */
const LABEL_CHARS = 60;

/**
 * A background read named in one line of at most LABEL_CHARS, as a
 * job's label is (council 000029, E): a URL carries no line break but
 * may run to thousands of characters.
 */
function readLabel(url: string): string {
	const line = `read ${url.replace(/\s+/g, " ").trim()}`;
	return line.length <= LABEL_CHARS
		? line
		: `${line.slice(0, LABEL_CHARS - 3)}...`;
}

/** Check whether tool details indicate an error. */
function hasErrorDetails(details: unknown): boolean {
	return (
		typeof details === "object" &&
		details !== null &&
		"error" in details &&
		Boolean((details as Record<string, unknown>).error)
	);
}

/**
 * How many reads are under way, so a session ending under one leaves it
 * its browser and its bundles. The count is the process's, not this
 * load's, since the job host carries a read through a reload into the
 * next load, which must still see it (council 000019, A).
 */
function readsUnderWay(): { running: number } {
	return processGlobal("pi:web-reads-under-way", () => ({ running: 0 }));
}

/**
 * Kill Chrome when the process exits before a quit closes it; a signal
 * that ends the process is the shared browser's own handlers' to answer
 * (`lib/core/web/browser/shared.ts`). The guard is the process's, laid once by
 * the first plain-pi load and never taken back, since a session's end
 * leaves the browser to the loads after it (council 000041, A).
 */
function guardExit(): void {
	const guard = processGlobal("pi:web-exit-guard", () => ({ laid: false }));
	if (guard.laid) return;
	guard.laid = true;
	process.on("exit", killBrowserSync);
}

/**
 * The error a stopped call ends with. Pi marks a result as an error only
 * when execute throws, and its own tools throw on abort, so a stop is
 * thrown rather than answered: an answer would tell the model it has a
 * result when nobody let the work finish. The wording is pi's own.
 */
function stopped(cause: unknown): Error {
	return new Error("Operation aborted", { cause });
}

/**
 * Read `url` into a bundle and answer with its manifest, or with why it
 * couldn't be read; a read stopped under `signal` fails, as pi's own
 * tools do, rather than reading as an answer. The conversation is named
 * by its key, read as the call began, since a read handed to a job
 * may outlive the call's context, which a reload makes stale (council
 * 000196, D). A read that failed says so as an error, so a background
 * read's job is told it failed rather than finished (council 000196, B).
 */
async function readAnswer(
	url: string,
	signal: AbortSignal,
	session: string,
): Promise<AgentToolResult<unknown>> {
	const reads = readsUnderWay();
	reads.running += 1;
	try {
		const bundle = await readPage(url, signal, session);
		return {
			content: [{ type: "text", text: formatManifest(bundle) }],
			details: {
				title: bundle.title,
				url: bundle.url,
				excerpt: bundle.excerpt,
				dir: bundle.dir,
				tiles: bundle.screenshotPaths.length,
				truncated: bundle.truncated,
			},
		};
	} catch (err: unknown) {
		if (signal.aborted) throw stopped(err);
		if (
			err instanceof AuthSetupNeeded ||
			err instanceof StaleKeyError ||
			err instanceof KeyringSetupNeeded
		) {
			return {
				content: [{ type: "text", text: err.message }],
				details: { error: true, authSetupNeeded: true },
				isError: true,
			};
		}
		const msg = err instanceof Error ? err.message : String(err);
		return {
			content: [{ type: "text", text: `Failed to read page: ${msg}` }],
			details: { error: true },
			isError: true,
		};
	} finally {
		reads.running -= 1;
	}
}

export default function webSearch(pi: ExtensionAPI) {
	pi.registerTool({
		name: "web_search",
		label: "Web Search",
		description:
			"Search the web and return a list of results with titles, URLs and snippets.",
		promptSnippet:
			"Search the web for information. Returns titles, URLs and snippets.",
		promptGuidelines: [
			"Search with specific, targeted queries, then web_read the promising results for their full content.",
		],
		parameters: Type.Object({
			query: Type.String({ description: "Search query" }),
			num_results: Type.Optional(
				Type.Number({
					description: "Number of results (default 10, max 20)",
				}),
			),
		}),

		renderCall(args, theme, context) {
			const label = theme.fg("toolTitle", theme.bold("web_search "));
			const query = theme.fg("dim", `"${args.query}"`);
			return drawInto(context?.lastComponent, label + query);
		},

		renderResult(result, { expanded }, theme, context) {
			const first = result.content?.[0];
			const text = first?.type === "text" ? first.text : "";
			if (
				context?.isError ||
				hasErrorDetails(result.details) ||
				text.startsWith("Search failed")
			) {
				return drawInto(context?.lastComponent, theme.fg("error", text));
			}
			// We count how many numbered results came back.
			const count = (text.match(/^\d+\./gm) || []).length;
			const summary = theme.fg("success", `✓ ${count} results`);
			if (!expanded) {
				// Compact view shows just the titles.
				const titles = text
					.split("\n\n")
					.map((block) => {
						const match = block.match(/^\d+\.\s+\*\*(.+?)\*\*/);
						return match?.[1];
					})
					.filter((t): t is string => !!t)
					.map((t) => `  ${theme.fg("dim", t)}`)
					.join("\n");
				return drawInto(context?.lastComponent, `${summary}\n${titles}`);
			}
			return drawInto(context?.lastComponent, `${summary}\n${text}`);
		},

		async execute(_toolCallId, params, signal) {
			try {
				const num = Math.min(params.num_results || 10, 20);
				const results = await doSearch(params.query, num, signal);

				if (results.length === 0) {
					return {
						content: [
							{
								type: "text",
								text: "No results found.",
							},
						],
						details: { count: 0 },
					};
				}

				const text = results
					.map(
						(r, i) => `${i + 1}. **${r.title}**\n   ${r.url}\n   ${r.snippet}`,
					)
					.join("\n\n");

				return {
					content: [{ type: "text", text }],
					details: { count: results.length },
				};
			} catch (err: unknown) {
				if (signal?.aborted) throw stopped(err);
				const msg = err instanceof Error ? err.message : String(err);
				return {
					content: [
						{
							type: "text",
							text: `Search failed: ${msg}`,
						},
					],
					details: { error: true },
				};
			}
		},
	});

	pi.registerTool({
		name: "web_read",
		label: "Web Read",
		description:
			"Fetch a URL and extract its readable text content. Use after web_search to read full pages.",
		promptSnippet:
			"Fetch a URL and extract readable content (article text, docs, etc.).",
		promptGuidelines: [
			"web_read captures the page as a bundle on disk (article markdown, inner text, DOM and screenshot tiles) and returns a manifest of file paths. Open the representation you need with the read tool: read the article or inner text for prose, grep the DOM for structure, or view a screenshot tile as an image. You do not have to open all of them.",
		],
		parameters: Type.Object({
			url: Type.String({ description: "URL to fetch and read" }),
		}),

		renderCall(args, theme, context) {
			// Just the domain and path; the shared line clips what's left.
			let display = args.url;
			try {
				const u = new URL(args.url);
				display = u.hostname + u.pathname;
			} catch {
				// We use the raw URL as-is.
			}
			return renderToolCall(
				{ tool: "web_read", subject: display },
				theme,
				asText(context?.lastComponent),
			);
		},

		renderResult(result, { expanded }, theme, context) {
			const first = result.content?.[0];
			const text = first?.type === "text" ? first.text : "";
			if (
				context?.isError ||
				hasErrorDetails(result.details) ||
				text.startsWith("Failed to read page")
			) {
				return drawInto(context?.lastComponent, theme.fg("error", text));
			}
			// A read moved to a job answers with its notice, no page yet, which
			// is no failure (council 000020, B).
			if (!isReaderDetails(result.details)) {
				return drawInto(context?.lastComponent, theme.fg("muted", text));
			}

			const { title, excerpt, dir, tiles, truncated } = result.details;
			const displayTitle = title || "Page loaded";

			const tileNote =
				tiles && tiles > 0
					? ` (${count(tiles, "tile")}${truncated ? ", truncated" : ""})`
					: "";
			let summary =
				theme.fg("success", "✓ ") +
				theme.fg("dim", displayTitle) +
				theme.fg("muted", tileNote);
			if (dir) {
				summary += theme.fg("muted", ` → ${dir}`);
			}
			if (excerpt) {
				summary += `\n  ${theme.fg("dim", excerpt)}`;
			}

			if (!expanded) {
				return drawInto(context?.lastComponent, summary);
			}
			const preview = text.slice(0, 2000) + (text.length > 2000 ? "\n..." : "");
			return drawInto(context?.lastComponent, `${summary}\n${preview}`);
		},

		async execute(toolCallId, params, signal, onUpdate, ctx) {
			// A slow page, a login wall or a hung browser can hold a read for
			// minutes, and while a call runs it holds the turn, deaf to the
			// person and the mesh, so one still going after a minute moves to
			// a job, as a long command does.
			const session = sessionKeyOf(ctx);
			return await runOrHandOff<unknown>({
				kind: "web",
				label: readLabel(params.url),
				noun: "background read",
				filePrefix: "pi-web",
				stopping: (jobId) =>
					`To stop it, call the jobs tool's stop with ${jobId} (load it with tool_search), which closes the page it was reading. The person can stop it with /jobs.`,
				toolCallId,
				session,
				// A codemode script's call, whose id carries its script's, waits
				// for the manifest as a script's bash does (council 000196, C).
				nested: toolCallId.includes("/") || endsWithItsPrompts(ctx.mode),
				signal,
				onUpdate,
				bus: pi.events,
				run: (owned) => readAnswer(params.url, owned, session),
			});
		},
	});

	pi.registerCommand("setup-chrome-cookies", {
		description:
			"Enable web_read access to authenticated pages by caching " +
			"Chrome's cookie decryption key. Reads it once from the macOS " +
			"Keychain, or from the Linux keyring with secret-tool.",
		handler: async (args, ctx) => {
			const force = args?.trim() === "--force";
			const mac = process.platform === "darwin";
			if (hasCachedKey() && !force) {
				ctx.ui.notify(
					"Chrome cookie key is already set up. " +
						"Run /setup-chrome-cookies --force to regenerate.",
					"info",
				);
				return;
			}

			ctx.ui.notify(
				(force ? "Regenerating" : "Requesting") +
					(mac
						? " Chrome Safe Storage key from macOS Keychain.\n" +
							'Click "Always Allow" on the system dialog to avoid future prompts.'
						: " Chrome Safe Storage key from the desktop keyring.\n" +
							"Unlock the keyring if it asks."),
				"info",
			);

			const success = setupChromeKey();
			if (success) {
				ctx.ui.notify(
					"✓ Chrome cookie key cached. web_read can now access authenticated pages.",
					"info",
				);
			} else {
				ctx.ui.notify(
					mac
						? "Failed to set up Chrome cookie key. Was the Keychain prompt denied?"
						: "Failed to set up Chrome cookie key. Is secret-tool (from " +
								"libsecret) installed, and does the keyring hold Chrome Safe Storage?",
					"warning",
				);
			}
		},
	});

	// Reclaim page bundles left by sessions that are no longer running, and
	// by hosted conversations no host holds for resume, so authenticated
	// captures don't linger.
	pi.on("session_start", async (_event, ctx) => {
		try {
			await prepareArtifactOwnership(ctx);
			claimArtifactDirectory(sessionDir(ctx), ctx);
			await reapAbandonedBundles({
				heldSessionStatus: (id, hostKey) =>
					heldSessionStatus(id, hostKey === undefined ? {} : { hostKey }),
			});
		} catch {
			// Reaping is best-effort housekeeping; never block session start.
		}
	});

	// We clean up the browser and this session's page bundles only when
	// pi quits with none of its reads under way. A reload, a switch, a
	// fork or a rollover carries a conversation on in this process, or
	// one that may come back, and the manifests it was given name these
	// bundles; the job host may carry a read on into it too. So the
	// bundles stay, for the reaper to take once this process is gone,
	// and the browser, the process's own, closes itself when idle or at
	// exit (council 000020, C; 000017, A to C; 000019, A and B).
	pi.on("session_shutdown", async (event, ctx) => {
		if (hosted()) return;
		if (event.reason !== "quit" || readsUnderWay().running > 0) return;
		cleanupSessionBundles(sessionKeyOf(ctx));
		await closeBrowser();
	});

	if (!hosted()) guardExit();
}
