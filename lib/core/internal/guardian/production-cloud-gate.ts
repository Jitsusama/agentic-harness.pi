/**
 * What the production cloud guard judges: whether a shell command
 * reaches a production cloud project with anything but a read, and
 * whether what it does there is grave: a delete, or a change to who may
 * reach the project or to its keys.
 *
 * Agents that run outside the fence hold the person's own cloud sign-in,
 * which may be able to change or delete production projects. This
 * catches the mistake: a command that names one of the person's
 * production projects, or runs a cloud program that the active gcloud
 * configuration or kubectl context points at one. A grave call asks
 * them first; any other change, a login or an update, is recorded and
 * goes ahead, since the person said agents shouldn't wait on them to do
 * their work.
 *
 * The projects come from the person's own config, never from this code,
 * since which projects are production is theirs to say. A project is
 * looked for in the whole command, quoted text and heredoc bodies
 * included, since it is most often named in a quoted flag or a manifest.
 * A cloud call is looked for only where a command runs
 * (`cloud-shell.ts`), so a message or a file that mentions one runs
 * nothing. What it can't see, a script that names the project inside a
 * file, or a program it doesn't know, it doesn't claim to.
 */

import { aside } from "./cloud-budget.ts";
import { type HeldCalls, withHeldPrograms } from "./cloud-held.ts";
import {
	isCurlRead,
	isHttpGrave,
	isHttpieRead,
	isWgetRead,
} from "./cloud-http.ts";
import {
	lengthOf,
	positionals,
	programName,
	type ReadBudget,
	type ShellCommand,
	type ShellWord,
	shellReadings,
	spend,
} from "./cloud-shell.ts";
import { unsaid } from "./cloud-shell-beside.ts";
import { isGraveSql } from "./cloud-sql.ts";

/** A production project, by the two names a command may call it. */
export interface ProductionProject {
	readonly id: string;
	readonly number?: string;
}

/**
 * Where a cloud program points when the command doesn't say: the
 * project of gcloud's active configuration, and kubectl's current
 * context, as they read on disk when the command is judged.
 */
export interface CloudAmbient {
	readonly gcloudProject?: string;
	readonly kubeContext?: string;
}

/** What a judgement is made against. */
export interface CloudJudgement {
	readonly projects: readonly ProductionProject[];
	readonly ambient?: CloudAmbient;
	/**
	 * How much reading the command's words may cost, where they are a
	 * stranger's (`cloud-shell.ts`); a session's guard gives none.
	 */
	readonly budget?: ReadBudget;
}

/**
 * Programs that reach the cloud, by the name a command calls them.
 * `gcp-provider` is the mycelium's door to the cloud's machines; the
 * image tools push to a project's registry; `cloud-sql-proxy` opens a
 * project's database.
 */
const CLOUD_PROGRAMS = new Set([
	"gcloud",
	"gsutil",
	"bq",
	"terraform",
	"tofu",
	"pulumi",
	"kubectl",
	"helm",
	"curl",
	"wget",
	"xh",
	"http",
	"https",
	"gcp-provider",
	"cloud-sql-proxy",
	"cloud_sql_proxy",
	"docker",
	"podman",
	"buildah",
	"nerdctl",
	"crane",
	"skopeo",
]);

/** Programs whose project, unless named, is gcloud's active one. */
const GCLOUD_PROJECT_PROGRAMS = new Set(["gcloud", "gsutil", "bq"]);

/** Programs whose cluster, unless named, is kubectl's current context. */
const KUBE_PROGRAMS = new Set(["kubectl", "helm"]);

/**
 * gcloud's verbs that only read: `compute instances list`, `projects
 * get-iam-policy`, `logging read`, `compute instances
 * get-serial-port-output`, `config get`.
 */
const GCLOUD_READ =
	/^(list|list-.+|describe|get|get-.+|test-iam-permissions|read|tail|search-.+|analyze-.+|print-.+|ls|cat|du|hash|info|version|help)$/;

/**
 * gcloud's verbs that change something, or log in to it, which outrank
 * a read anywhere in the call. `get-credentials` points kubectl at the
 * cluster, so every later bare kubectl write reaches it.
 */
const GCLOUD_WRITE =
	/^(set|set-.+|create|create-.+|delete|update|update-.+|add|add-.+|remove|remove-.+|replace|write|drain|unlink|deprecate|bulk-.+|ssh|scp|connect|proxy|start-iap-tunnel|tunnel|deploy|apply|start|stop|reset|resume|suspend|import|export|cp|mv|rm|rsync|patch|enable|disable|undelete|restore|resize|attach-.+|detach-.+|move|rollback|execute|submit|run|call|invoke|publish|ack|pull|seek|purge|send|sign-.+|reboot|access|clone|copy|promote|failover|upgrade|rotate|revoke|grant|approve|cancel|retry|trigger|login|init|install|get-credentials)$/;

/**
 * gcloud's verbs that delete, or change who may reach a project:
 * `instances delete`, `projects add-iam-policy-binding`,
 * `service-accounts sign-blob`.
 */
const GCLOUD_GRAVE =
	/^(delete|delete-.+|bulk-delete|remove|remove-.+|destroy|purge|rm|unlink|set-iam-policy|add-iam-policy-binding|set-service-account|set-password|reset-windows-password|grant|revoke|sign-.+)$/;

/**
 * gcloud's words that put a change among identities and keys, where any
 * change is an access change: `iam service-accounts create`, `kms keys
 * versions disable`, `compute os-login ssh-keys add`.
 */
const GCLOUD_ACCESS =
	/^(iam|keys|ssh-keys|keyrings|kms|service-accounts|roles|os-login|api-keys|hmac|users)$/;

/** gcloud's release tracks, which come before a product's name. */
export const GCLOUD_TRACK = /^(alpha|beta|preview)$/;

/**
 * How many words past the product a gcloud command's own verb may be:
 * `iam service-accounts keys list` is the deepest read in common use.
 */
const GCLOUD_DEPTH = 4;

/** The first word of a read, by program, where the first word decides. */
const READS: Readonly<Record<string, RegExp>> = {
	gsutil: /^(ls|cat|stat|du|hash|version|help)$/,
	bq: /^(ls|show|head|version|help)$/,
	terraform:
		/^(plan|show|output|validate|fmt|version|providers|graph|state|init|workspace|console)$/,
	tofu: /^(plan|show|output|validate|fmt|version|providers|graph|state|init|workspace|console)$/,
	pulumi: /^(preview|whoami|version|about|logs|stack)$/,
	kubectl:
		/^(get|describe|logs|top|explain|api-resources|api-versions|version|config|auth|cluster-info|diff)$/,
	helm: /^(list|ls|status|get|history|show|template|version|search|env)$/,
	crane:
		/^(ls|manifest|config|digest|export|pull|catalog|blob|validate|version)$/,
	skopeo: /^(inspect|list-tags|version|help)$/,
};

/** A read's second word, where the first alone doesn't decide. */
const SECOND_READS: Readonly<Record<string, Readonly<Record<string, RegExp>>>> =
	{
		terraform: {
			state: /^(list|show|pull)$/,
			workspace: /^(list|show|select)$/,
		},
		tofu: { state: /^(list|show|pull)$/, workspace: /^(list|show|select)$/ },
		pulumi: { stack: /^(ls|output|history|select|export|graph)$/ },
		kubectl: {
			config: /^(view|get-contexts|get-clusters|get-users|current-context)$/,
			auth: /^(can-i|whoami)$/,
		},
		helm: { get: /^(notes|metadata|hooks)$/ },
	};

/**
 * Flags that take no value, by program, so the word after one is still
 * the command's own. Any other flag written without `=` is taken to hold
 * the next word, which errs toward asking.
 */
const BARE_FLAGS: Readonly<Record<string, ReadonlySet<string>>> = {
	gcloud: new Set(
		"-q --quiet --log-http --no-user-output-enabled --user-output-enabled".split(
			" ",
		),
	),
	gsutil: new Set(["-m", "-q", "-D", "-DD", "-d"]),
	bq: new Set(["-q", "--quiet", "--headless", "--sync", "--nosync"]),
	kubectl: new Set(
		"--insecure-skip-tls-verify --warnings-as-errors -A --all-namespaces -w --watch -i -t -it".split(
			" ",
		),
	),
	helm: new Set(["--debug", "-A", "--all-namespaces"]),
	docker: new Set(["-q", "--quiet", "-a", "--all", "--push", "--load"]),
	podman: new Set(["-q", "--quiet", "-a", "--all"]),
};

/**
 * Whether `flag` is one this gate knows `program` to take no value
 * with, so a caller can tell an option whose next word is its own from
 * one that may take it (lib/internal/secrets).
 */
export function takesNoValue(program: string, flag: string): boolean {
	return BARE_FLAGS[program]?.has(flag) ?? false;
}

/** What the gate found in a command that reaches production. */
export interface ProductionFindings {
	/** The command as it was given. */
	readonly command: string;
	/** The production projects it reaches, by id. */
	readonly projects: readonly string[];
	/**
	 * Those it reaches only because gcloud's active configuration or
	 * kubectl's current context points there.
	 */
	readonly pointed: readonly string[];
	/** Each cloud call in it that isn't a read, as its words read. */
	readonly writes: readonly string[];
	/**
	 * Those of the writes that delete, or change who may reach the project
	 * or its keys, which the person is asked about; the rest are recorded.
	 */
	readonly grave: readonly string[];
}

/** The production projects `text` names, by id, each once. */
export function namedProjects(
	text: string,
	projects: readonly ProductionProject[],
): string[] {
	const named: string[] = [];
	for (const project of projects) {
		const byNumber =
			project.number !== undefined && namesWord(text, project.number, "\\d");
		const byName = namesWord(text, project.id) || namesRunOn(text, project.id);
		if (byName || byNumber) named.push(project.id);
	}
	return named;
}

/**
 * Whether `word` stands on its own in `text`: no letter, digit or dash
 * beside it, so `acme-prod` is not found in `acme-prod-staging`. A dot,
 * slash, quote, `=` or underscore may touch it, as in a resource path
 * or a GKE context. A number is told `beside` is a digit alone: its
 * commonest place is `<number>-compute@developer...`.
 */
function namesWord(text: string, word: string, beside = "[A-Za-z0-9-]") {
	if (word === "") return false;
	const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(?<!${beside})${escaped}(?!${beside})`).test(text);
}

/**
 * Whether `text` names `id` run on with gsutil's `-p`, the flag and
 * its value in one word. A bucket `gs://<id>-backups` isn't taken for
 * the project's: a second project's id begins the same way.
 */
function namesRunOn(text: string, id: string): boolean {
	if (id === "") return false;
	const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(^|[\\s'"])-p${escaped}(?![A-Za-z0-9-])`).test(text);
}

/**
 * What a command does to production: null when it reaches no production
 * project or only reads; else the projects and every cloud call that
 * isn't a read. Every call counts once a project is named, since `gcloud
 * config set project` in one command points a bare delete in the next at
 * it. `beside` holds the projects named in text read with the command,
 * as a script file it runs, which count as named in it.
 */
export function judgeProductionCloud(
	command: string,
	judgement: CloudJudgement,
	beside: readonly string[] = [],
): ProductionFindings | null {
	if (judgement.projects.length === 0) return null;
	const calls = cloudCalls(command, judgement.budget);
	if (calls.length === 0) return null;
	const named = [
		...new Set([...beside, ...namedProjects(command, judgement.projects)]),
	];
	const pointedText = calls.flatMap((call) =>
		pointedAt(call, judgement.ambient),
	);
	const pointed = namedProjects(
		pointedText.join("\n"),
		judgement.projects,
	).filter((id) => !named.includes(id));
	const projects = [...named, ...pointed];
	if (projects.length === 0) return null;
	const changes = calls.filter((call) => !isRead(call));
	if (changes.length === 0) return null;
	const writes = changes.map((call) => call.text);
	const grave = changes
		.filter((call) => isGrave(call, judgement.budget))
		.map((call) => call.text);
	return { command, projects, pointed, writes, grave };
}

/** A call this gate finds in a command, for a caller that reads its words. */
export interface CloudCallFound {
	readonly program: string;
	/** The word that named the program, as the command wrote it. */
	readonly named: string;
	/** The words after the program's. */
	readonly words: readonly string[];
	/**
	 * Whether its program is the word its command starts with, past any
	 * `NAME=value`: the one word a shell is sure to run. A program named
	 * later is read as a call so that what it would do is judged, though
	 * the command's first word may hand it on as no more than a word.
	 */
	readonly starts: boolean;
}

/**
 * Each call this gate finds in `command`, in the order found. The same
 * caller tells by these a production project named among the words a
 * program that runs is given from one named where nothing that runs is
 * known to read it, which this gate's silence says nothing of.
 */
export function cloudCallsFound(command: string): CloudCallFound[] {
	return cloudCalls(command).map((call) => ({
		program: call.program,
		named: call.named,
		words: call.words,
		starts: call.starts,
	}));
}

/**
 * Each call this gate finds in `command`, in the order found, by its
 * program and whether it only reads, whatever project it reaches. A
 * door that judges a change by what it names asks this first, since a
 * read needs to name nothing.
 */
export function cloudCallReads(
	command: string,
	budget?: ReadBudget,
): { program: string; read: boolean }[] {
	return cloudCalls(command, budget).map((call) => ({
		program: call.program,
		read: isRead(call),
	}));
}

/**
 * Whether a call this gate finds in `command` is a grave change,
 * whatever project it reaches. A reader of a program's script asks it
 * of the calls the script writes. Apart from `cloudCallReads`, since
 * reading a call for what it deletes costs a door's budget more.
 */
export function hasGraveCloudCall(
	command: string,
	budget?: ReadBudget,
): boolean {
	return cloudCalls(command, budget).some(
		(call) => !isRead(call) && isGrave(call, budget),
	);
}

/** One cloud program's call: its program, its words after, as written. */
interface CloudCall {
	readonly program: string;
	readonly named: string;
	readonly words: readonly string[];
	readonly starts: boolean;
	readonly piped: boolean;
	readonly text: string;
}

/**
 * Every cloud program's call in a command. A program run through `sudo`,
 * `env`, `timeout`, `nix shell -c` or a `bin` folder is found by its name
 * wherever it stands among the command's unquoted words, and each one
 * found is a call of its own, so `kubectl exec pod -- gcloud ... delete`
 * and `docker run image gcloud ... delete` are judged for the gcloud
 * inside too. The word that starts the command, past any `NAME=value`,
 * runs however it is quoted or wherever its path leads, since
 * `"gcloud"`, `\gcloud` and `./bin/gcloud` run gcloud too. A variable
 * an earlier `NAME=value` set to a cloud program's call stands for
 * that call's words, as `$KUBECTL delete ns x` does, and a command
 * that uses one set more than once is read once for each. Where a
 * reading holds commands read beside the text's own, as what a
 * heredoc's writer runs, the text's own are judged alone as well,
 * and each call of theirs the whole doesn't say is kept: one read
 * beside may set a variable no shell sets, which takes the place of
 * one the text did set.
 */
function cloudCalls(command: string, budget?: ReadBudget): CloudCall[] {
	return shellReadings(command, budget).flatMap(({ all, own, again }) => {
		const idle = again ? new WeakSet<ShellCommand>() : undefined;
		if (own === all) return callsIn(all, idle, budget);
		// The text's own calls cost what they did; the whole's are paid
		// for apart, and left out where that sum runs out.
		const kept = callsIn(own, idle, budget);
		const { found } = aside(budget, (sum) => callsIn(all, idle, sum));
		return found ? found.concat(unsaid(kept, found, sameCall)) : kept;
	});
}

/**
 * Whether two calls are worded alike word by word, a pipe feeding
 * both or neither. A call is judged by its words, and words that
 * join alike may be cut otherwise: `http 'DELETE URL'` gets a page
 * where `http DELETE URL` deletes.
 */
const sameCall = (one: CloudCall, other: CloudCall) =>
	one.text === other.text &&
	one.piped === other.piped &&
	one.words.every((word, at) => word === other.words[at]);

/**
 * The calls in one reading's `commands`, in order. A text said again
 * is said by the same commands, so where one was, a command that
 * holds no call, uses no variable and sets none is kept in `idle`
 * and looked through once.
 */
function callsIn(
	commands: readonly ShellCommand[],
	idle?: WeakSet<ShellCommand>,
	budget?: ReadBudget,
): CloudCall[] {
	// What a variable holds is held for one reading of the command.
	const held: HeldCalls = new Map();
	return commands.flatMap((found) => {
		if (idle?.has(found)) return [];
		const calls = withHeldPrograms(
			found.words,
			held,
			CLOUD_PROGRAMS,
			budget,
		).flatMap((words) => callsAmong(words, found.piped, budget));
		const plain = !found.words.some((word) => /[$=]/.test(word.text));
		if (plain && calls.length === 0) idle?.add(found);
		return calls;
	});
}

/** Each cloud program's call among one command's `words`. */
function callsAmong(
	words: readonly ShellWord[],
	piped: boolean,
	budget?: ReadBudget,
): CloudCall[] {
	const calls: CloudCall[] = [];
	const first = words.findIndex((w) => !/^[A-Za-z_]\w*=/.test(w.text));
	let whole = true;
	for (const [at, word] of words.entries()) {
		const runs =
			at === first
				? CLOUD_PROGRAMS.has(programName(word.text))
				: isCloudProgram(word);
		if (!runs) continue;
		// The first call keeps the command's words whole, as `sudo gcloud
		// ...` reads; one inside another's words starts at its own name.
		const from = whole ? 0 : at;
		whole = false;
		// By its characters: a read walks each word's every one.
		spend(budget, lengthOf(words.slice(from)));
		calls.push({
			program: programName(word.text),
			named: word.text,
			starts: at === first,
			words: words.slice(at + 1).map((w) => w.text),
			piped,
			text: words
				.slice(from)
				.map((w) => w.text)
				.join(" "),
		});
	}
	return calls;
}

/**
 * An argument that runs a cloud program: its name bare, or at the end
 * of a `bin` folder's path, so `cd infra/terraform` names a folder, not
 * a call.
 */
function isCloudProgram(word: ShellWord): boolean {
	if (word.quoted || !CLOUD_PROGRAMS.has(programName(word.text))) return false;
	return !word.text.includes("/") || /(^|\/)bin\/[^/]+$/.test(word.text);
}

/**
 * Where a call points without naming it, from the ambient config. A
 * call names where it goes only by a flag that holds something: one
 * with an empty value, or standing past a `--` where it is a word of
 * the command's own, leaves the tool on what it points at, so the call
 * is judged by that as well. Of a flag said twice a program takes the
 * last, so the last is the one read.
 */
function pointedAt(
	call: CloudCall,
	ambient: CloudAmbient | undefined,
): string[] {
	const pointed: string[] = [];
	const end = call.words.indexOf("--");
	const own = end < 0 ? call.words : call.words.slice(0, end);
	const names = (flag: RegExp) => {
		const said = own.flatMap((word, at) => {
			const [name, ...value] = word.split("=");
			if (!flag.test(name ?? "")) return [];
			return [value.length > 0 ? value.join("=") : (own[at + 1] ?? "")];
		});
		const held = said.at(-1) ?? "";
		return held !== "" && !held.startsWith("-");
	};
	if (
		GCLOUD_PROJECT_PROGRAMS.has(call.program) &&
		ambient?.gcloudProject &&
		!names(/^(--project|--project_id|-p)$/)
	) {
		pointed.push(ambient.gcloudProject);
	}
	if (
		KUBE_PROGRAMS.has(call.program) &&
		ambient?.kubeContext &&
		!names(/^(--context|--kube-context)$/)
	) {
		pointed.push(ambient.kubeContext);
	}
	return pointed;
}

/** Whether a cloud call only reads. */
function isRead(call: CloudCall): boolean {
	const path = positionals(call.words, BARE_FLAGS[call.program]);
	switch (call.program) {
		case "gcloud":
			return isGcloudRead(path);
		case "curl":
			return isCurlRead(call.words);
		case "wget":
			return isWgetRead(call.words);
		case "xh":
		case "http":
		case "https":
			return isHttpieRead(call.words, call.piped);
		case "docker":
		case "podman":
		case "buildah":
		case "nerdctl":
			return isImageToolRead(call.words, path);
		case "gcp-provider":
		case "cloud-sql-proxy":
		case "cloud_sql_proxy":
			return false;
		default:
			return isToolRead(call.program, call.words, path);
	}
}

/**
 * Whether a call that isn't a read deletes, or changes who may reach a
 * project or its keys. Where a tool can't say what a change holds, as
 * `terraform apply` or `pulumi up`, it counts, since either may delete
 * or grant; what a file or a login's own commands do isn't seen.
 */
function isGrave(call: CloudCall, budget?: ReadBudget): boolean {
	const path = positionals(call.words, BARE_FLAGS[call.program]);
	const verb = path[0] ?? "";
	switch (call.program) {
		case "gcloud":
			return isGcloudGrave(path, call.words) || isGraveSql(call.text, budget);
		case "gsutil":
			return (
				/^(rm|rb)$/.test(verb) ||
				(verb === "rsync" && call.words.some((w) => /^-[A-Za-z]*d/.test(w))) ||
				(/^(iam|acl|defacl)$/.test(verb) && path[1] !== "get") ||
				(verb === "hmac" && !/^(list|get)$/.test(path[1] ?? "")) ||
				(verb === "kms" && path[1] === "authorize")
			);
		case "bq":
			return (
				/^(rm|set-iam-policy|add-iam-policy-binding|remove-iam-policy-binding)$/.test(
					verb,
				) || isGraveSql(call.text, budget)
			);
		case "terraform":
		case "tofu":
			return /^(apply|destroy)$/.test(verb);
		case "pulumi":
			return /^(up|update|destroy)$/.test(verb);
		case "kubectl":
			return isKubeGrave(path, call.words);
		case "helm":
			return /^(uninstall|delete|del|un)$/.test(verb);
		case "crane":
		case "skopeo":
			return verb === "delete";
		case "curl":
		case "wget":
		case "xh":
		case "http":
		case "https":
			return isHttpGrave(call.words);
		case "gcp-provider":
			return path.some((w) => /^(delete|destroy|rm|remove)$/.test(w));
		default:
			return false;
	}
}

/**
 * A grave gcloud call: a delete or an IAM change anywhere past the
 * product, any change among identities and keys, a secret's change
 * other than reading it, a sync that deletes what the source lacks, or
 * metadata that sets the SSH keys that may log in.
 */
function isGcloudGrave(
	path: readonly string[],
	words: readonly string[],
): boolean {
	const verbs = path.filter((w) => !GCLOUD_TRACK.test(w));
	return (
		verbs.some((w) => GCLOUD_GRAVE.test(w)) ||
		verbs.some((w) => GCLOUD_ACCESS.test(w)) ||
		(verbs[0] === "secrets" && !verbs.includes("access")) ||
		words.some((w) => /^--delete-unmatched-destination-objects\b/.test(w)) ||
		words.some((w) => /^--allow-unauthenticated\b/.test(w)) ||
		words.some((w) => /ssh-keys|block-project-ssh-keys|enable-oslogin/.test(w))
	);
}

/**
 * A kubectl resource word as its types read: in lower case, since
 * kubectl takes `ClusterRoleBinding` for `clusterrolebindings`, and
 * with no API group after a dot, as in
 * `clusterrolebindings.rbac.authorization.k8s.io`. Each part's group
 * is found from its end, so a long word is read once.
 */
function kubeResource(word: string): string {
	const cut = (part: string) => {
		let run = part.length;
		while (run > 0 && /[a-z0-9.-]/.test(part[run - 1] ?? "")) run--;
		const dot = part.indexOf(".", run);
		return dot < 0 ? part : part.slice(0, dot);
	};
	return word
		.toLowerCase()
		.split(/(?=[,/])/)
		.map(cut)
		.join("");
}

/** kubectl's commonest flags that hold the next word, so it is no verb or kind. */
const KUBE_HOLDS = new Set(
	"-n --namespace --context --cluster --user --kubeconfig -s --server --as -l --selector -o --output -f --filename -k --kustomize --from-file --patch-file -c --container -p --patch --type --tail --since --replicas --timeout --for --image --field-selector --field-manager".split(
		" ",
	),
);

/**
 * The words a kubectl flag that may stand alone was read as holding,
 * before the verb as read and after it, up to `--`: any of them may
 * be the call's own word, which that reading hid. One pass.
 */
function kubeHidden(words: readonly string[]): {
	before: string[];
	after: string[];
} {
	const bare = BARE_FLAGS.kubectl;
	const hidden = { before: [] as string[], after: [] as string[] };
	let side = hidden.before;
	for (let i = 0; i < words.length && words[i] !== "--"; i++) {
		const word = words[i] ?? "";
		const flag = words[i - 1] ?? "";
		if (word.startsWith("-")) continue;
		if (!flag.startsWith("-") || flag.includes("=") || bare?.has(flag))
			side = hidden.after;
		else if (!KUBE_HOLDS.has(flag)) side.push(word);
	}
	return hidden;
}

/** A kubectl kind whose change is grave: a role, a binding, a service account or a secret. */
const KUBE_GRAVE_KIND =
	/(^|[,/])(cluster)?role(binding)?s?($|[,/])|(^|[,/])(serviceaccounts?|sa|secrets?)($|[,/])/;

const isKubeGraveKind = (word: string) =>
	KUBE_GRAVE_KIND.test(kubeResource(word));

/** A kubectl verb that is grave with the word after it: `auth reconcile`, `create token`. */
const KUBE_GRAVE_SECOND: Readonly<Record<string, string>> = {
	auth: "reconcile",
	create: "token",
};

/** Whether a kubectl verb, and the word after it, are grave by themselves. */
function isKubeVerbGrave(verb: string, second: string | undefined): boolean {
	if (/^(delete|drain)$/.test(verb)) return true;
	if (verb === "certificate") return second !== "deny";
	return second !== undefined && KUBE_GRAVE_SECOND[verb] === second;
}

/**
 * A grave kubectl call: a delete, a drain, a prune, an RBAC reconcile,
 * a certificate's approval, a service account's token, or a change to
 * roles, bindings, service accounts or secrets. A flag that stands
 * alone, read as holding a word, would hide the verb before it or the
 * kind after it, so each word such a flag may hold is tried as what it
 * could be: before the verb as read, the verb; after it, a kind or the
 * verb's second word.
 */
function isKubeGrave(
	path: readonly string[],
	words: readonly string[],
): boolean {
	if (words.some((w) => /^--prune\b/.test(w))) return true;
	const verb = path[0] ?? "";
	if (isKubeVerbGrave(verb, path[1])) return true;
	if (path.slice(1).some(isKubeGraveKind)) return true;
	const hidden = kubeHidden(words);
	// A held word may be the verb, and its second word the verb as read
	// or any word held after it, a flag's own value standing between.
	const later = new Set<string>();
	for (const held of [...hidden.before].reverse()) {
		if (isKubeVerbGrave(held, verb)) return true;
		const second = KUBE_GRAVE_SECOND[held];
		if (second !== undefined && later.has(second)) return true;
		later.add(held);
	}
	// With a held word as the verb, the verb as read is a kind, and so
	// is any word held after it.
	if (hidden.before.length > 0 && isKubeGraveKind(verb)) return true;
	if (hidden.before.slice(1).some(isKubeGraveKind)) return true;
	return hidden.after.some(
		(held) => isKubeGraveKind(held) || KUBE_GRAVE_SECOND[verb] === held,
	);
}

/**
 * A gcloud read: its own verb, within a few words past the product, is
 * a read, and no word up to it is a write or a grave one, so
 * `instance-groups managed delete-instances search-api` isn't a read
 * for its group's name, and `functions describe delete-account` is
 * one. Flag values are left out first, so `--message read` makes
 * nothing a read.
 */
function isGcloudRead(path: readonly string[]): boolean {
	const verbs = path.filter((w) => !GCLOUD_TRACK.test(w)).slice(1);
	const changes = (w: string) => GCLOUD_WRITE.test(w) || GCLOUD_GRAVE.test(w);
	const read = verbs.findIndex((w) => GCLOUD_READ.test(w));
	const near = read >= 0 && read < GCLOUD_DEPTH;
	return near && !verbs.slice(0, read + 1).some(changes);
}

/** A gsutil, bq, terraform, pulumi, kubectl, helm, crane or skopeo read. */
function isToolRead(
	program: string,
	words: readonly string[],
	path: readonly string[],
): boolean {
	const verb = path[0] ?? "";
	if (!READS[program]?.test(verb)) return false;
	const second = SECOND_READS[program]?.[verb];
	if (second && !second.test(path[1] ?? "")) return false;
	if ((program === "terraform" || program === "tofu") && verb === "init")
		return !words.some((w) => /^-(migrate-state|force-copy)\b/.test(w));
	// A secret's value is read as gcloud's `secrets versions access` is,
	// as more than a read.
	if (program === "kubectl" && (verb === "get" || verb === "describe"))
		return ![...path.slice(1), ...kubeHidden(words).after].some((w) =>
			/(^|[,/])secrets?($|[,/])/.test(kubeResource(w)),
		);
	return true;
}

/** docker, podman, buildah or nerdctl: only a push writes a registry. */
function isImageToolRead(
	words: readonly string[],
	path: readonly string[],
): boolean {
	if (path.slice(0, 3).includes("push")) return false;
	return !words.includes("--push");
}

/** What a read of the same thing would look like, to say in a refusal. */
export const READ_EXAMPLE =
	"a read such as `gcloud compute instances list --project <id>`, `describe`, `get-iam-policy`, `test-iam-permissions` or `logging read`";
