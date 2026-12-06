/**
 * kubectl's words, as the production cloud gate reads them: its flags
 * that take no value, what a resource word names, the words a flag
 * may hide, and whether a call changes gravely.
 */

/** kubectl's flags that take no value: the word after one is its own. */
export const KUBE_BARE: ReadonlySet<string> = new Set(
	"--insecure-skip-tls-verify --warnings-as-errors -A --all-namespaces -w --watch -i -t -it".split(
		" ",
	),
);

/**
 * A kubectl resource word as its types read: in lower case, since
 * kubectl takes `ClusterRoleBinding` for `clusterrolebindings`, and
 * with no API group after a dot, as in
 * `clusterrolebindings.rbac.authorization.k8s.io`. Each part's group
 * is found from its end, so a long word is read once.
 */
export function kubeResource(word: string): string {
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
export function kubeHidden(words: readonly string[]): {
	before: string[];
	after: string[];
} {
	const hidden = { before: [] as string[], after: [] as string[] };
	let side = hidden.before;
	for (let i = 0; i < words.length && words[i] !== "--"; i++) {
		const word = words[i] ?? "";
		const flag = words[i - 1] ?? "";
		if (word.startsWith("-")) continue;
		if (!flag.startsWith("-") || flag.includes("=") || KUBE_BARE.has(flag))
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
export function isKubeGrave(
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
