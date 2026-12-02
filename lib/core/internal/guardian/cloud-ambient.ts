/**
 * Where gcloud and kubectl point when a command doesn't say: the
 * project of gcloud's active configuration and kubectl's current
 * context, read from disk as each command is judged.
 *
 * An approved `gcloud config set project` or `get-credentials` points
 * every later bare call at what it named, so a guard that judged only
 * the words of a command would let `gcloud compute instances delete x`
 * reach production unseen. Both are read the way the tools read them,
 * from the environment the person's pi runs in, which a command can't
 * change for the next one. A file that is missing or won't read points
 * nowhere, which is what the tool itself would make of it.
 */

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { CloudAmbient } from "./production-cloud-gate.ts";

/** Where gcloud and kubectl point now, by `env` and `home`. */
export function readCloudAmbient(
	env: NodeJS.ProcessEnv = process.env,
	home: string = homedir(),
): CloudAmbient {
	const gcloudProject = gcloudProjectOf(env, home);
	const kubeContext = kubeContextOf(env, home);
	return {
		...(gcloudProject ? { gcloudProject } : {}),
		...(kubeContext ? { kubeContext } : {}),
	};
}

/**
 * gcloud's project: `CLOUDSDK_CORE_PROJECT`, else the `project` of the
 * active configuration's `[core]` section, the configuration named by
 * `CLOUDSDK_ACTIVE_CONFIG_NAME` or the folder's `active_config`.
 */
function gcloudProjectOf(
	env: NodeJS.ProcessEnv,
	home: string,
): string | undefined {
	if (env.CLOUDSDK_CORE_PROJECT) return env.CLOUDSDK_CORE_PROJECT;
	const folder = env.CLOUDSDK_CONFIG || join(home, ".config", "gcloud");
	const name =
		env.CLOUDSDK_ACTIVE_CONFIG_NAME ||
		readText(join(folder, "active_config"))?.trim() ||
		"default";
	const text = readText(join(folder, "configurations", `config_${name}`));
	return text === undefined ? undefined : iniValue(text, "core", "project");
}

/** kubectl's current context, from the first file `KUBECONFIG` names. */
function kubeContextOf(
	env: NodeJS.ProcessEnv,
	home: string,
): string | undefined {
	const first = (env.KUBECONFIG ?? "").split(delimiter).find((p) => p !== "");
	const text = readText(first ?? join(home, ".kube", "config"));
	if (text === undefined) return undefined;
	const line = /^current-context:[ \t]*["']?([^"'\s#]*)/m.exec(text);
	return line?.[1] || undefined;
}

/** A key's value in one section of an INI file, as gcloud writes one. */
function iniValue(
	text: string,
	section: string,
	key: string,
): string | undefined {
	let inSection = false;
	for (const raw of text.split(/\r?\n/)) {
		const line = raw.trim();
		const header = /^\[(.+)\]$/.exec(line);
		if (header) {
			inSection = header[1]?.trim() === section;
			continue;
		}
		if (!inSection) continue;
		const pair = /^([^=:#;]+?)\s*[=:]\s*(.*)$/.exec(line);
		if (pair && pair[1] === key) return pair[2] || undefined;
	}
	return undefined;
}

function readText(path: string): string | undefined {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return undefined;
	}
}
