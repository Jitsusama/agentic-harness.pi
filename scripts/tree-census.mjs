// A count of every work tree folder on this machine by state, read
// only: it writes nothing but its answer to stdout. The records are
// read through the harness's own code, over a copy of them in a
// temporary folder, so what it calls held, ended or claimed is what a
// sweep here would. It judges no tree: the verdict beside each is the
// one the sweep itself last remembered.
//
//   node census.mjs HARNESS [MORE_ROOT ...] > census.txt
//
// HARNESS is the folder of the harness the sweeper runs from, the one
// holding scripts/pi-sweep.ts. MORE_ROOT names any other folder whose
// children are trees, where the records name none there.
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const [harness, ...moreRoots] = process.argv.slice(2);
if (!harness || !existsSync(join(harness, "scripts", "pi-sweep.ts"))) {
	process.stderr.write(
		"census: name the harness folder holding scripts/pi-sweep.ts\n",
	);
	process.exit(2);
}
const from = (path) => import(pathToFileURL(join(harness, path)).href);
const { liveQuestClaims, whyQuestsUnread } = await from(
	"extensions/quest-workflow/claims.ts",
);
const { questsRootNow } = await from("extensions/quest-workflow/config.ts");
const { createTreeMemory } = await from("lib/core/work/memory.ts");
const { treeRecordDir, cutTreeDir } = await from(
	"lib/internal/work-records.ts",
);
const { discoverQuests } = await from(
	"lib/internal/quest/discovery/discovery.ts",
);
const { everyRealmsDir, stateDir } = await from("lib/internal/paths.ts");
const { isSealedStatus } = await from("lib/internal/quest/status.ts");
const { removeTree } = await from("lib/internal/files/remove-tree.ts");
const { seesEveryProcess, listsFirstProcess } = await from(
	"extensions/work-integration/sweep.ts",
);
const { sessionRegistryDir } = await from(
	"lib/internal/quest/sessions/loaded.ts",
);
const { parseSessionRecord } = await from(
	"lib/internal/quest/sessions/session-registry.ts",
);

// Trees cut since this moment are counted apart: by default Wednesday
// 9 December 2026 at 18:50 UTC, or the moment CENSUS_SINCE names.
const SINCE = Date.parse(process.env.CENSUS_SINCE ?? "2026-12-09T18:50:00Z");
if (Number.isNaN(SINCE)) {
	process.stderr.write("census: CENSUS_SINCE is no moment\n");
	process.exit(2);
}
const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

const out = (line) => process.stdout.write(`${line}\n`);
const iso = (ms) =>
	typeof ms === "number" ? `${new Date(ms).toISOString().slice(0, 19)}Z` : "-";
const json = (path) => {
	try {
		return JSON.parse(readFileSync(path, "utf8"));
	} catch {
		return undefined;
	}
};

// The records, through a copy: a reading of the real ones drops the
// record of a tree whose folder went, which is a write.
const records = treeRecordDir();
const copy = mkdtempSync(join(tmpdir(), "census-"));
let recalled = [];
let heldNow = new Set();
let nobody = new Set();
try {
	cpSync(records, join(copy, "cut"), { recursive: true });
	const memory = createTreeMemory(join(copy, "cut"));
	recalled = [...memory.recall()];
	heldNow = new Set((await memory.heldNow()).map((tree) => tree.path));
	nobody = new Set(memory.unattributed().map((tree) => tree.path));
} finally {
	removeTree(copy);
}

// The quests, live and sealed, in every realm.
let questsRoot;
let questsUnread;
try {
	questsRoot = await questsRootNow();
	questsUnread = whyQuestsUnread(questsRoot);
} catch (error) {
	questsUnread = String(error?.message ?? error);
}
const live = new Map();
const sealed = new Map();
// Every quest's front matter by its id, the live root's first.
const fronts = new Map();
if (questsRoot !== undefined) {
	for (const [path, ids] of liveQuestClaims(questsRoot).claimedBy)
		live.set(path, ids);
	const stores = [
		...new Set([
			questsRoot,
			...everyRealmsDir("data", "quest-workflow").map((dir) =>
				join(dir, "quests"),
			),
		]),
	];
	for (const store of stores) {
		let walk;
		try {
			walk = discoverQuests(store);
		} catch {
			continue;
		}
		for (const entry of walk.index.quests.values()) {
			const front = entry.doc.frontMatter;
			if (!fronts.has(front.id)) fronts.set(front.id, front);
			if (!isSealedStatus(front.status)) continue;
			for (const tree of front.trees ?? []) {
				sealed.set(tree.path, [
					...(sealed.get(tree.path) ?? []),
					`${front.id}(${front.status})`,
				]);
			}
		}
	}
}

// When a session of each quest, and each session itself, was last
// live: open now where its record has no close, else its close, or
// the moment it left the quest for another. A record of a session
// that crashed and was never repaired reads as open.
const questLive = new Map();
const sessionLive = new Map();
let sessionRecords = 0;
const later = (map, key, at) => {
	if (key === undefined || Number.isNaN(at)) return;
	if (at > (map.get(key) ?? -1)) map.set(key, at);
};
try {
	const dir = sessionRegistryDir();
	for (const name of readdirSync(dir)) {
		if (!name.endsWith(".json")) continue;
		const record = parseSessionRecord(json(join(dir, name)));
		if (record === undefined) continue;
		sessionRecords += 1;
		const closed =
			record.closedAt === undefined
				? Number.POSITIVE_INFINITY
				: Date.parse(record.closedAt);
		later(sessionLive, record.sessionId, closed);
		later(questLive, record.quest, closed);
		for (const [quest, left] of Object.entries(record.previousQuests ?? {}))
			later(questLive, quest, Date.parse(left));
	}
} catch {
	// No registry is a machine where no session has loaded a quest.
}
const ago = (at) => {
	if (at === undefined) return undefined;
	if (at === Number.POSITIVE_INFINITY) return "a session open now";
	const days = (NOW - at) / DAY;
	if (days < 1) return "live under a day ago";
	if (days < 3) return "live 1 to 3 days ago";
	if (days < 7) return "live 3 to 7 days ago";
	return "live over 7 days ago";
};

// A World tree's record names the checkout inside its folder.
const folderOf = (path) => (basename(path) === "src" ? dirname(path) : path);
const cut = cutTreeDir();
const roots = new Set([cut, ...moreRoots]);
for (const tree of recalled) roots.add(dirname(folderOf(tree.path)));
for (const path of [...live.keys(), ...sealed.keys()]) {
	if (existsSync(path)) roots.add(dirname(folderOf(path)));
}
const folders = new Map();
const note = (folder) => {
	if (!folders.has(folder))
		folders.set(folder, { records: [], live: [], sealed: [] });
	return folders.get(folder);
};
for (const root of roots) {
	let names = [];
	try {
		names = readdirSync(root, { withFileTypes: true })
			.filter((entry) => entry.isDirectory())
			.map((entry) => entry.name);
	} catch {
		continue;
	}
	for (const name of names) note(join(root, name));
}
for (const tree of recalled) note(folderOf(tree.path)).records.push(tree);
const within = (path, folder) =>
	path === folder || path.startsWith(`${folder}/`);
for (const [folder, row] of folders) {
	for (const [path, ids] of live)
		if (within(path, folder)) row.live.push(...ids);
	for (const [path, ids] of sealed)
		if (within(path, folder)) row.sealed.push(...ids);
}

// What the sweep remembered of each, beside its lock.
const work = stateDir("work");
const kept = ["ended-kept.json", "idle-kept.json", "provided-kept.json"].map(
	(name) => [name, json(join(work, name)) ?? {}],
);
const judged = ["ended-judged.json", "others-judged.json"].map((name) => [
	name,
	json(join(work, name)) ?? {},
]);
const verdictOf = (paths) => {
	for (const [name, verdicts] of kept) {
		for (const path of paths) {
			const verdict = verdicts[path];
			if (verdict !== undefined) {
				return `kept ${iso(verdict.at)} (${name}): ${verdict.why ?? "for what it holds; the reason is not remembered there"}`;
			}
		}
	}
	for (const [name, turns] of judged) {
		for (const path of paths) {
			if (turns[path] !== undefined) {
				const at =
					typeof turns[path] === "number" ? turns[path] : turns[path]?.at;
				return `judged ${iso(at)} (${name}), kept, no reason remembered`;
			}
		}
	}
	return "no verdict remembered: not yet judged, or judged with nothing kept of it";
};

const stateOf = (row) => {
	if (row.records.length === 0) return "no record";
	if (row.records.some((tree) => tree.going !== undefined))
		return "a sweep's removal, begun";
	if (
		row.records.some((tree) => heldNow.has(tree.path) && !nobody.has(tree.path))
	)
		return "a live session holds it";
	if (row.records.some((tree) => nobody.has(tree.path)))
		return "its record names nobody (counted held)";
	return "recorded, every session ended";
};
const questOf = (row) =>
	row.live.length > 0
		? "a live quest lists it"
		: row.sealed.length > 0
			? "only a sealed quest lists it"
			: "no quest lists it";
// Who last worked in a tree, by the quests that list it, else by the
// sessions its record names. Several take the freshest, and the
// priority is that quest's.
const lastLiveOf = (row) => {
	let best;
	for (const id of new Set(row.live)) {
		const at = questLive.get(id);
		if (best === undefined || (at ?? -1) > (best.at ?? -1))
			best = { at, priority: fronts.get(id)?.priority ?? "unread", id };
	}
	if (best !== undefined) {
		const updated = fronts.get(best.id)?.updated;
		return {
			priority: best.priority,
			since:
				ago(best.at) ??
				`no session of its quest on record (README updated ${
					ago(Date.parse(String(updated)))?.replace("live ", "") ?? "unread"
				})`,
		};
	}
	const priority = row.sealed.length > 0 ? "sealed" : "no quest";
	let at;
	for (const tree of row.records) {
		for (const session of Array.isArray(tree.sessions) ? tree.sessions : []) {
			const one = sessionLive.get(session);
			if (one !== undefined && one > (at ?? -1)) at = one;
		}
	}
	return { priority, since: ago(at) ?? "no session of it on record" };
};
// Which tool cut it, as far as its name tells: no record keeps a maker.
const makerOf = (folder, row) => {
	const name = basename(folder);
	if (
		/^s-[0-9a-f]{6,}/.test(name) ||
		row?.records.some((tree) => tree.identity?.shareable === true)
	)
		return "a snapshot (s-)";
	if (/^(w-)?qest-/i.test(name)) return "a quest's tree (qest-)";
	if (/^w-/.test(name)) return "a work tree (w-)";
	return "maker not recorded";
};
const worldOf = (folder, row) =>
	row?.records.some((tree) => basename(tree.path) === "src") ||
	existsSync(join(folder, "src", ".git"))
		? "World"
		: "other";
const kindOf = (folder, row) => {
	const provider = row.records[0]?.providerId;
	if (provider !== undefined) return provider;
	return dirname(folder) === cut
		? "in pi's cut folder"
		: `in ${dirname(folder)}`;
};

const lines = [];
const table = new Map();
const reasons = new Map();
const byAge = new Map();
const cutSince = new Map();
let bornUnread = 0;
for (const [folder, row] of [...folders].sort(([a], [b]) =>
	a.localeCompare(b),
)) {
	const state = stateOf(row);
	const quest = questOf(row);
	const kind = kindOf(folder, row);
	const key = `${kind}\t${state}\t${quest}`;
	table.set(key, (table.get(key) ?? 0) + 1);
	const used = Math.max(0, ...row.records.map((tree) => tree.usedAt ?? 0));
	let seen = "-";
	let born;
	try {
		const stat = statSync(folder);
		seen = iso(stat.mtimeMs);
		born = stat.birthtimeMs > 0 ? stat.birthtimeMs : undefined;
	} catch {
		seen = "gone";
	}
	if (born === undefined) bornUnread += 1;
	const { priority, since } = lastLiveOf(row);
	const aged = `${state}\t${priority}\t${since}`;
	byAge.set(aged, (byAge.get(aged) ?? 0) + 1);
	if (born !== undefined && born >= SINCE) {
		const made = `${makerOf(folder, row)}\t${worldOf(folder, row)}\t${state}`;
		cutSince.set(made, (cutSince.get(made) ?? 0) + 1);
	}
	const verdict =
		state === "a live session holds it"
			? "-"
			: verdictOf([
					folder,
					join(folder, "src"),
					...row.records.map((tree) => tree.path),
				]);
	if (verdict !== "-") {
		const why = verdict.replace(/^(kept|judged) \S+ /, "");
		reasons.set(why, (reasons.get(why) ?? 0) + 1);
	}
	const sessions = new Set(
		row.records.flatMap((tree) =>
			Array.isArray(tree.sessions) ? tree.sessions : [],
		),
	);
	lines.push(
		[
			folder,
			kind,
			state,
			quest,
			[...new Set([...row.live, ...row.sealed])].join(",") || "-",
			`sessions:${sessions.size}`,
			`used:${used > 0 ? iso(used) : "-"}`,
			`folder:${seen}`,
			`born:${iso(born)}`,
			priority,
			since,
			verdict,
		].join("\t"),
	);
}

out(`census of work trees, read ${iso(Date.now())}, by ${harness}`);
out(
	`records read: ${recalled.length} in ${records}; folders counted: ${folders.size}`,
);
out(`roots: ${[...roots].join(" ")}`);
if (questsUnread !== undefined) out(`QUESTS NOT WHOLLY READ: ${questsUnread}`);
if (!(await seesEveryProcess()) || !(await listsFirstProcess())) {
	out(
		"THIS READER SEES ONLY A SHARE OF THE MACHINE'S PROCESSES (a sandbox or a container): a session running outside that share reads here as ended, so run it where the sweeper runs before trusting which are live.",
	);
}
out("");
out("COUNT\tKIND\tSTATE\tQUEST");
for (const [key, count] of [...table].sort(([, a], [, b]) => b - a))
	out(`${count}\t${key}`);
out("");
out(
	`BY STATE, PRIORITY AND WHEN LAST LIVE (${sessionRecords} session records read; a tree several quests list takes the freshest)`,
);
out("COUNT\tSTATE\tPRIORITY\tLAST LIVE");
for (const [key, count] of [...byAge].sort(([, a], [, b]) => b - a))
	out(`${count}\t${key}`);
out("");
out(
	`STANDING NOW AND CUT SINCE ${iso(SINCE)}, by the folder's birth time (${bornUnread} folders tell no birth time)`,
);
out("COUNT\tMAKER\tKIND\tSTATE");
for (const [key, count] of [...cutSince].sort(([, a], [, b]) => b - a))
	out(`${count}\t${key}`);
out("");
out("THE SWEEP'S LAST WORD ON THOSE NO LIVE SESSION HOLDS");
for (const [why, count] of [...reasons].sort(([, a], [, b]) => b - a))
	out(`${count}\t${why}`);
out("");
const log = join(work, "sweep.log");
try {
	const said = readFileSync(log, "utf8").trimEnd().split("\n");
	// What sweeps took since then. A taken tree's cut time is kept
	// nowhere, so some of these were cut before it; and a tree its own
	// tool released leaves no line here, so those are not counted.
	const took = new Map();
	let runs = 0;
	for (const text of said) {
		let line;
		try {
			line = JSON.parse(text);
		} catch {
			continue;
		}
		if (!(Date.parse(line?.at) >= SINCE) || !Array.isArray(line.taken))
			continue;
		runs += 1;
		for (const tree of line.taken) {
			const path = typeof tree === "string" ? tree : tree?.path;
			if (typeof path !== "string") continue;
			const folder = folderOf(path);
			const world = basename(path) === "src" ? "World" : "other";
			const key = `${makerOf(folder)}\t${world}`;
			took.set(key, (took.get(key) ?? 0) + 1);
		}
	}
	out(
		`TAKEN BY A SWEEP SINCE ${iso(SINCE)} (${runs} runs' lines read; when each was cut is kept nowhere; a tree its own tool released leaves no line)`,
	);
	out("COUNT\tMAKER\tKIND");
	for (const [key, count] of [...took].sort(([, a], [, b]) => b - a))
		out(`${count}\t${key}`);
	out("");
	const last = said.slice(-2);
	out("THE SWEEP LOG'S LAST TWO LINES");
	for (const line of last) out(line.slice(0, 4000));
} catch {
	out(`no sweep log at ${log}`);
}
out("");
out(
	"FOLDER\tKIND\tSTATE\tQUEST\tQUESTS\tSESSIONS\tLAST ASKED\tFOLDER CHANGED\tFOLDER BORN\tPRIORITY\tLAST LIVE\tTHE SWEEP'S LAST WORD",
);
for (const line of lines) out(line);
