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
	try {
		seen = iso(statSync(folder).mtimeMs);
	} catch {
		seen = "gone";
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
out("THE SWEEP'S LAST WORD ON THOSE NO LIVE SESSION HOLDS");
for (const [why, count] of [...reasons].sort(([, a], [, b]) => b - a))
	out(`${count}\t${why}`);
out("");
const log = join(work, "sweep.log");
try {
	const last = readFileSync(log, "utf8").trimEnd().split("\n").slice(-2);
	out("THE SWEEP LOG'S LAST TWO LINES");
	for (const line of last) out(line.slice(0, 4000));
} catch {
	out(`no sweep log at ${log}`);
}
out("");
out(
	"FOLDER\tKIND\tSTATE\tQUEST\tQUESTS\tSESSIONS\tLAST ASKED\tFOLDER CHANGED\tTHE SWEEP'S LAST WORD",
);
for (const line of lines) out(line);
