/**
 * The options a session on another machine may write for each program
 * it may ask to run with a secret (room-ask-programs.ts), and how a
 * call's words are read by them.
 *
 * Until this, a listed program's options were open: a row refused the
 * ones known to hand a credential back, name another server or run a
 * program, and any other was let by. The round on #2758 found a dozen
 * no row named, and what an option does is the program's to say, so
 * the door opens the other way here too (HBZALA's ruling on that
 * round). A room writes only an option listed here, by its whole name;
 * any other is refused, and a refusal says where one is added.
 *
 * An option is left off for one of four reasons, and each program's
 * table says which of its own are: it shows a credential the program
 * keeps for Joel (curl's `--netrc`, gsutil's `-D`), names the server,
 * daemon or proxy the program speaks to or how it finds one (kubectl's
 * `--server`, curl's `--resolve`), stops it checking who it speaks to
 * (`--insecure`), or has it read its settings, a program or its
 * credentials from a file (`--kubeconfig`, `--config`).
 *
 * A short option is listed only where every command of the program
 * that a room may ask for takes it the same way, with a value or with
 * none. Where two differ (`kubectl logs -f` and `kubectl apply -f x`)
 * the letter is listed by the call's first word, or left off, and the
 * option is written by its long name.
 *
 * To let rooms write another option, add its name to the program's
 * `bare` (it takes no value) or `valued` (it takes one): a word in a
 * list, and no rule to write. A program with no list here takes no
 * option.
 */

/** The options of a program that a room may write. */
export interface Options {
	/** Long options that take no value, or one only after `=`. */
	readonly bare: readonly string[];
	/** Long options that take a value, after `=` or as the next word. */
	readonly valued: readonly string[];
	/** Short options that take no value, a letter each. */
	readonly shortBare?: string;
	/** Short options that take a value, against them or as the next word. */
	readonly shortValued?: string;
	/**
	 * Short options that one command takes with a value and another with
	 * none, by the call's first word. A letter here is read only once
	 * that word has been.
	 */
	readonly shortBy?: Readonly<
		Record<string, { readonly bare?: string; readonly valued?: string }>
	>;
	/** Whether a value is only ever the next word, never after `=`, as curl's is. */
	readonly apart?: boolean;
	/**
	 * The options, as written (`--form`, `-F`), whose value names files
	 * in ways of the program's own: after `<`, a quote, a comma or a
	 * brace.
	 */
	readonly files?: readonly string[];
	/**
	 * The options, as written, whose value the program fetches where it
	 * is an address (`kubectl apply -f https://…`), one or several
	 * with commas between.
	 */
	readonly fetched?: readonly string[];
	/** Whether a word of the call's own is fetched where it is an address, as helm's chart is. */
	readonly fetchesWords?: boolean;
	/**
	 * The options, as written, whose value names the server the program
	 * speaks to: a `host` whole, or a `repo` that may begin with one
	 * (gh's `-R HOST/OWNER/REPO`).
	 */
	readonly speaksTo?: Readonly<Record<string, "host" | "repo">>;
	/**
	 * The only hosts an address or a server of the program's may name,
	 * where it follows a redirect wherever it leads and hands what is
	 * answered there back: hosts that send no redirect of a writer's
	 * choosing. A name written `*.` stands for every name under it.
	 */
	readonly hosts?: readonly string[];
	/**
	 * The options, as written, whose value may hold no address: what
	 * the program fetches for them it hands back whole.
	 */
	readonly unfetched?: readonly string[];
}

/** A list of names written as words. */
function of(names: string): readonly string[] {
	return names.split(/\s+/).filter((name) => name !== "");
}

/**
 * curl. Left off: `--netrc*` and `-n` (shown by `-v`), `--insecure`,
 * every option that names a proxy, a socket, a resolver or another
 * host to connect to, `--proto-redir`, `--proto-default` and
 * `--location-trusted`, the options that read a file of options, a
 * key or a certificate, and `--next`. `--proto` is listed for
 * `--proto =https` alone, which a call that follows redirects must
 * carry (room-ask-programs.ts).
 */
const CURL: Options = {
	apart: true,
	bare: of(`silent show-error fail fail-with-body location include head get
		compressed verbose no-progress-meter progress-bar globoff http1.1 http2
		ipv4 ipv6 remote-name remote-name-all create-dirs no-buffer raw
		path-as-is no-clobber remove-on-error fail-early disable basic`),
	valued: of(`request header data data-raw data-binary data-urlencode
		data-ascii json form form-string user oauth2-bearer output write-out
		max-time connect-timeout retry retry-delay retry-max-time user-agent
		referer cookie range url upload-file max-redirs limit-rate output-dir
		dump-header aws-sigv4 proto`),
	shortBare: "sSfLiIGv#OgqN46",
	shortValued: "XHdFuowmAebrTD",
	files: ["--form", "-F", "--upload-file", "-T", "--write-out", "-w"],
};

/**
 * wget. Left off: `-e`, `--use-askpass`, `--config` and `-i` (main
 * refuses the first three already), `--no-check-certificate`, the
 * cookie and certificate files, `--bind-address`, the recursive
 * fetches and `--background`, and `-n`, which takes the letter after
 * it for a word of its own.
 */
const WGET: Options = {
	bare: of(`quiet verbose no-verbose server-response spider continue
		timestamping no-clobber https-only no-cookies no-cache content-on-error
		show-progress no-netrc inet4-only inet6-only`),
	valued: of(`output-document header method body-data post-data body-file
		post-file user password http-user http-password timeout tries wait
		user-agent referer directory-prefix output-file max-redirect`),
	shortBare: "qvScN46",
	shortValued: "OTtUPo",
};

/**
 * httpie and xh. Left off: `--session*` (a session kept at home holds
 * what Joel signed in with), `--proxy`, `--verify`, `--cert*`,
 * `--resolve`, `--interface`, `--unix-socket` and `--default-scheme`,
 * and `--follow`, `-F` and `--max-redirects`: neither program can
 * be kept to https where a redirect leads. `--ignore-netrc` is asked
 * for of every call (room-ask-programs.ts).
 */
const HTTPIE: Options = {
	bare: of(`json form multipart headers body verbose all stream
		check-status ignore-stdin download continue quiet offline https compress
		ignore-netrc chunked`),
	valued: of(`print auth auth-type output timeout pretty style
		format-options response-charset response-mime boundary raw bearer`),
	shortBare: "jfhbvSIdcqx",
	shortValued: "paAos",
};

/**
 * gh. Left off: `--web` and `-w` (a browser), `--editor` and `-e`
 * (Joel's editor, which no command shows), `--verbose`, and
 * `--comment`, which one command takes with a value and another with
 * none. Most of gh's short options differ from command to command, so
 * only those that never do are listed. It speaks only to GitHub's own
 * hosts: it follows a redirect wherever it leads and prints what is
 * answered there (the round on #2766, J).
 */
const GH: Options = {
	bare: of(`paginate slurp include silent generate-notes draft prerelease
		latest clobber log log-failed exit-status yes comments no-store archived
		name-only patch verify-tag delete-branch merge squash rebase auto admin
		approve request-changes failed debug cleanup-tag force notes-from-tag`),
	valued: of(`repo hostname jq json template method header field raw-field
		input cache preview limit state label assignee author base head search
		title body body-file notes notes-file target dir name pattern event
		branch workflow user status commit job interval ref env org app
		visibility repos env-file add-label remove-label add-assignee
		remove-assignee add-reviewer remove-reviewer milestone reason subject
		match-head-commit color order sort owner language match created updated
		notes-start-tag discussion-category attempt archive output exclude
		description`),
	shortBare: "y",
	shortValued: "RqtXHFfLlBSbnDjo",
	shortBy: { label: { bare: "f", valued: "dc" } },
	fetchesWords: true,
	speaksTo: { "--hostname": "host", "--repo": "repo", "-R": "repo" },
	// Each of GitHub's names gh needs, not every name under github.com:
	// one a writer was given there once may still redirect to a
	// domain of the writer's own (the round on #2771, C).
	hosts: of(`github.com api.github.com uploads.github.com gist.github.com
		codeload.github.com *.githubusercontent.com *.ghe.com`),
};

/**
 * gcloud. Left off: `--ssh-flag` and `--scp-flag` (handed to the ssh it
 * runs), `--log-http`, `--flags-file`, `--access-token-file` and
 * `--trace-token`. gcloud has an option for every field of every
 * product; these are the ones common to most, and one more is a word
 * added here.
 */
const GCLOUD: Options = {
	bare: of(`quiet async force all uri recursive no-user-output-enabled
		allow-unauthenticated no-allow-unauthenticated no-traffic no-promote
		promote global dry-run tunnel-through-iap internal-ip preemptible
		show-bindings`),
	valued: of(`project format filter limit page-size sort-by flatten zone
		region location account configuration impersonate-service-account
		billing-project verbosity cluster instance image tag service revision
		member role condition secret version data-file display-name description
		labels update-labels remove-labels set-env-vars update-env-vars
		remove-env-vars set-secrets update-secrets service-account command
		machine-type network subnet tags metadata scopes source repository
		package bucket topic subscription message attribute keyring key
		plaintext-file ciphertext-file database port timeout memory cpu
		min-instances max-instances concurrency platform ingress args freshness
		order schedule time-zone http-method headers message-body
		iam-account`),
	shortBare: "q",
};

/**
 * gsutil. Left off: `-D`, and `-d` before a command (either prints
 * the headers gsutil signs with, Joel's token among them: the round
 * on #2766, A), `-o` (it sets the host they are sent to), `-i`, and
 * every letter one of its commands takes with a value and another
 * with none (`-a`, `-e`, `-h`, `-L`, `-p`, `-s`, `-u`). `-d` is
 * listed after `ls` and `rsync` alone, where it is theirs: gsutil
 * reads its own options only before its command's name.
 */
const GSUTIL: Options = {
	bare: [],
	valued: [],
	shortBare: "mqrRlncUZ",
	shortValued: "zjx",
	shortBy: { ls: { bare: "d" }, rsync: { bare: "d" } },
};

/**
 * bq. Left off: `--apilog` and `--httplib2_debuglevel` (they print the
 * call's headers), `--api` and `--api_version`, `--bigqueryrc`,
 * `--flagfile`, the credential files and `--disable_ssl_validation`.
 */
const BQ: Options = {
	bare: of(`quiet headless dry_run use_legacy_sql nouse_legacy_sql force
		recursive all datasets jobs models routines schema view sync nosync
		replace noreplace append_table autodetect table dataset`),
	valued: of(`project_id dataset_id location format max_rows start_row
		selected_fields job_id destination_table label parameter description
		expiration source_format field_delimiter skip_leading_rows
		time_partitioning_field clustering_fields maximum_bytes_billed
		destination_format compression max_results filter`),
	shortBare: "qfrtdja",
	shortValued: "n",
};

/** The commands of kubectl's that take `-f` as a file's name. */
const TAKES_A_FILE = { valued: "f" } as const;

/**
 * kubectl. Left off: `--server` and `-s`, `--kubeconfig`, `--token`,
 * `--insecure-skip-tls-verify`, `--proxy-url` and the certificate
 * files; `--raw` and `--flatten` (they print a kubeconfig's secrets);
 * `--edit` (an editor), `-k` and `--kustomize` (it fetches with git),
 * `--address` (it opens a port to the network), `-v` and the options
 * that read a file of literals. `-f` and `-p` are a file and a patch
 * to some commands and "follow" and "previous" to `logs`. A file by
 * its address is fetched only from a host listed: kubectl follows a
 * redirect wherever it leads, and prints an answer that is no
 * manifest in its error (HBZALA's ruling on the round on #2766, J).
 */
const KUBECTL: Options = {
	bare: of(`all-namespaces all watch watch-only show-labels no-headers force
		wait ignore-not-found follow previous timestamps all-containers prefix
		recursive server-side dry-run stdin tty quiet overwrite local cascade
		now show-managed-fields minify current validate prune rm attach
		leave-stdin-open disable-eviction delete-emptydir-data ignore-daemonsets
		force-conflicts save-config command list share-processes
		show-events`),
	valued: of(`filename selector field-selector output namespace container
		context cluster user as as-group request-timeout timeout tail since
		since-time limit-bytes max-log-requests replicas image port type patch
		grace-period field-manager subresource chunk-size sort-by restart
		labels annotations env overrides from-literal pod-running-timeout
		target copy-to profile duration for label-columns resource-version
		to-revision revision current-replicas min max cpu-percent name
		target-port protocol`),
	shortBare: "AwRitq",
	shortValued: "nolcL",
	shortBy: {
		logs: { bare: "fp" },
		patch: { valued: "fp" },
		get: TAKES_A_FILE,
		describe: TAKES_A_FILE,
		apply: TAKES_A_FILE,
		create: TAKES_A_FILE,
		delete: TAKES_A_FILE,
		replace: TAKES_A_FILE,
		diff: TAKES_A_FILE,
		wait: TAKES_A_FILE,
		scale: TAKES_A_FILE,
		annotate: TAKES_A_FILE,
		label: TAKES_A_FILE,
		expose: TAKES_A_FILE,
		autoscale: TAKES_A_FILE,
	},
	fetched: ["--filename", "-f"],
	hosts: of(`raw.githubusercontent.com gist.githubusercontent.com github.com
		storage.googleapis.com`),
};

/**
 * helm. Left off: `--post-renderer*` (a program), `--kube-apiserver`,
 * `--kube-token`, `--kubeconfig`, the registry and repository
 * settings files, `--insecure-skip-tls-verify`, `--plain-http`,
 * `--pass-credentials`, `--debug`, `--dependency-update` (it fetches
 * whatever the chart's own file names), and `-a`, `-d`, `-l` and `-s`,
 * which one command takes with a value and another with none. Values
 * are given no address: what helm fetches for them lands in the
 * release, where `helm get values` reads it back, and helm follows a
 * redirect wherever it leads (the same ruling). A chart by its
 * address, `--repo` and `oci://` stay: what comes back of those is
 * a chart or an error.
 */
const HELM: Options = {
	bare: of(`all-namespaces all short dry-run install atomic wait wait-for-jobs
		force reuse-values reset-values create-namespace devel no-hooks
		skip-crds include-crds keep-history versions untar
		generate-name cleanup-on-fail hide-notes release-name reverse date
		deployed failed pending superseded uninstalled uninstalling
		reset-then-reuse-values`),
	valued: of(`namespace kube-context output set set-string set-json set-file
		values version timeout max filter revision description repo username
		password destination history-max time-format offset api-versions
		kube-version name-template show-only output-dir selector burst-limit
		qps`),
	shortBare: "Aqigr",
	shortValued: "nofm",
	files: ["--values", "-f", "--set-file"],
	fetched: ["--repo"],
	unfetched: ["--values", "-f", "--set-file"],
	fetchesWords: true,
};

/**
 * crane. Left off: `--insecure` and `-v`.
 */
const CRANE: Options = {
	bare: of("full-ref omit-digest-tags allow-nondistributable-artifacts"),
	valued: of("platform format tag"),
	shortValued: "t",
};

/**
 * skopeo. Left off: the `--*authfile` and `--*cert-dir` files, the
 * `--*tls-verify` switches, `--*daemon-host`, `--sign-by` (Joel's
 * key), `--registries.d`, `--policy`, `--tmpdir` and `--debug`.
 */
const SKOPEO: Options = {
	bare: of(`raw config all no-tags preserve-digests remove-signatures quiet
		insecure-policy`),
	valued: of(`format override-arch override-os override-variant creds
		src-creds dest-creds username password registry-token
		src-registry-token dest-registry-token retry-times multi-arch
		command-timeout`),
	shortBare: "anq",
	shortValued: "f",
};

/**
 * An image tool. Left off: `--host`, `-H`, `--url`, `--connection` and
 * `--address` (the daemon it speaks to is sent the registry's
 * credential), `--config`, `--authfile`, `--cert-dir`, `--tls-verify`,
 * `--insecure`, the signing and encryption keys, and `-s`.
 */
const IMAGES: Options = {
	bare: of(`all-tags quiet all no-trunc digests disable-content-trust
		verbose`),
	valued: of(`platform format filter limit context type arch os variant creds
		retry retry-delay`),
	shortBare: "aq",
	shortValued: "f",
};

/** What a room may write for a program none are listed for: no option. */
const NONE: Options = { bare: [], valued: [] };

/**
 * The options a room may write for `program`: those listed for it,
 * and none for a program that has no list yet (the round on #2766, D:
 * one added to the programs with no row here had every option open).
 */
export function optionsOf(program: string): Options {
	return (
		(Object.hasOwn(OPTIONS, program) ? OPTIONS[program] : undefined) ?? NONE
	);
}

/** The options a room may write, by program. */
export const OPTIONS: Readonly<Record<string, Options>> = {
	curl: CURL,
	wget: WGET,
	xh: HTTPIE,
	http: HTTPIE,
	https: HTTPIE,
	gh: GH,
	gcloud: GCLOUD,
	gsutil: GSUTIL,
	bq: BQ,
	kubectl: KUBECTL,
	helm: HELM,
	crane: CRANE,
	skopeo: SKOPEO,
	docker: IMAGES,
	podman: IMAGES,
	nerdctl: IMAGES,
	buildah: IMAGES,
};

/** An option a call gives, as written, with the value it took. */
export interface Given {
	/** `--name`, or `-n` for a short one. */
	readonly name: string;
	readonly value?: string;
}

/** A call's words as its program's options read them. */
export interface Call {
	/** The words that are no option and no option's value, in order. */
	readonly words: readonly string[];
	readonly given: readonly Given[];
	/** How many of `words`, its last, stood past the `--` that ended its options. */
	readonly past: number;
}

/** Why a call's words don't read by its program's options. */
export interface Unread {
	/** The option on no list, as written: `--name`, or `-n`. */
	readonly unknown?: string;
	/** The word it stood in, where that was more than the option. */
	readonly within?: string;
	/** The option that wants a value and was given none. */
	readonly lacks?: string;
	/** The word that joins a value to its option with `=`, where the program takes none so. */
	readonly joined?: string;
}

/**
 * `words` read by `options`: each option a listed one, a valued one
 * taking what follows `=`, what is written against its letter, or the
 * next word; every word past `--` the call's own. A long option's name
 * is its whole name, never one cut short.
 */
export function readCall(
	words: readonly string[],
	options: Options,
): Call | Unread {
	const own: string[] = [];
	const given: Given[] = [];
	let past = 0;
	for (let at = 0; at < words.length; at += 1) {
		const word = words[at] ?? "";
		if (word === "--") {
			past = words.length - at - 1;
			own.push(...words.slice(at + 1));
			break;
		}
		if (word.startsWith("--")) {
			const cut = word.indexOf("=");
			const name = word.slice(2, cut === -1 ? undefined : cut);
			const against = cut === -1 ? undefined : word.slice(cut + 1);
			const bare = options.bare.includes(name);
			if (!(bare || options.valued.includes(name))) {
				return { unknown: `--${name}` };
			}
			if (against !== undefined && options.apart) {
				return { joined: word };
			}
			if (bare || against !== undefined) {
				given.push({
					name: `--${name}`,
					...(against === undefined ? {} : { value: against }),
				});
				continue;
			}
			const next = words[at + 1];
			if (next === undefined) return { lacks: `--${name}` };
			given.push({ name: `--${name}`, value: next });
			at += 1;
			continue;
		}
		if (!word.startsWith("-") || word === "-") {
			own.push(word);
			continue;
		}
		const by = options.shortBy?.[own[0] ?? ""];
		for (let letter = 1; letter < word.length; letter += 1) {
			const short = word[letter] ?? "";
			const name = `-${short}`;
			// What the call's first word says of a letter stands before
			// what the program says of it.
			const its = by?.bare?.includes(short)
				? "bare"
				: by?.valued?.includes(short)
					? "valued"
					: options.shortBare?.includes(short)
						? "bare"
						: options.shortValued?.includes(short)
							? "valued"
							: undefined;
			if (its === "bare") {
				given.push({ name });
				continue;
			}
			if (its === undefined) {
				return { unknown: name, ...(word === name ? {} : { within: word }) };
			}
			const against = word.slice(letter + 1);
			if (against !== "") {
				given.push({ name, value: against });
			} else {
				const next = words[at + 1];
				if (next === undefined) return { lacks: name };
				given.push({ name, value: next });
				at += 1;
			}
			break;
		}
	}
	return { words: own, given, past };
}

/** The most of a word of the room's that a refusal says back. */
const SAID_MOST = 60;

/** A word of the room's as a refusal says it: its start, and that it was cut. */
export function said(word: string): string {
	return word.length > SAID_MOST ? `${word.slice(0, SAID_MOST)}…` : word;
}

/** Why `words` don't read by `program`'s options, in a refusal's words. */
export function unreadSays(program: string, unread: Unread): string {
	if (unread.lacks !== undefined) {
		return `its command gives ${program} ${unread.lacks} with no value after it`;
	}
	if (unread.joined !== undefined) {
		return `its command gives ${program} ${said(unread.joined)}, and ${program} takes an option's value only as its next word`;
	}
	const within =
		unread.within === undefined ? "" : ` (in ${said(unread.within)})`;
	return `its command gives ${program} ${said(unread.unknown ?? "")}${within}, which isn't among the options a room may write for ${program}; one is written by its whole name, a short one by its long name where it isn't listed, and one is added by a word in lib/internal/secrets/room-ask-options.ts`;
}
