import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { readCloudAmbient } from "../../../../lib/core/internal/guardian/cloud-ambient.ts";

let home = "";

/** A home folder holding gcloud's and kubectl's files as given. */
function homeWith(files: Record<string, string>): string {
	home = mkdtempSync(join(tmpdir(), "cloud-ambient-"));
	for (const [path, text] of Object.entries(files)) {
		const at = join(home, path);
		mkdirSync(join(at, ".."), { recursive: true });
		writeFileSync(at, text);
	}
	return home;
}

afterEach(() => {
	if (home) rmSync(home, { recursive: true, force: true });
	home = "";
});

describe("where gcloud and kubectl point", () => {
	it("reads the active configuration's project and the current context", () => {
		const at = homeWith({
			".config/gcloud/active_config": "work\n",
			".config/gcloud/configurations/config_work":
				"[compute]\nzone = z\n[core]\naccount = a@b\nproject = acme-prod\n",
			".kube/config": "apiVersion: v1\ncurrent-context: gke_acme-prod_us_c\n",
		});
		expect(readCloudAmbient({}, at)).toEqual({
			gcloudProject: "acme-prod",
			kubeContext: "gke_acme-prod_us_c",
		});
	});

	it("takes the environment's project and configuration over the files", () => {
		const at = homeWith({
			".config/gcloud/configurations/config_other":
				"[core]\nproject = acme-other\n",
		});
		expect(
			readCloudAmbient({ CLOUDSDK_ACTIVE_CONFIG_NAME: "other" }, at)
				.gcloudProject,
		).toBe("acme-other");
		expect(
			readCloudAmbient({ CLOUDSDK_CORE_PROJECT: "acme-env" }, at).gcloudProject,
		).toBe("acme-env");
	});

	it("reads kubectl's context from the first file KUBECONFIG names", () => {
		const at = homeWith({ "k/one": 'current-context: "kind-one"\n' });
		expect(
			readCloudAmbient({ KUBECONFIG: `${join(at, "k/one")}:/nowhere` }, at)
				.kubeContext,
		).toBe("kind-one");
	});

	it("points nowhere with no files and an empty context", () => {
		const at = homeWith({ ".kube/config": 'current-context: ""\n' });
		expect(readCloudAmbient({}, at)).toEqual({});
	});
});
