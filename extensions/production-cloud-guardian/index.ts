/**
 * Production Cloud Guardian Extension
 *
 * One pinned guard, `production-cloud`: a shell command that reaches
 * a production cloud project, one the person's settings name, and
 * deletes there or changes access or keys asks the person first, is held
 * while they are away, and is refused with no screen. Any other change
 * there goes ahead, shown in the session and recorded.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { readCloudAmbient } from "../../lib/core/internal/guardian/cloud-ambient.ts";
import { registerGuardian } from "../../lib/guardian/register.ts";
import { GUARDS } from "../../lib/internal/guardian/guards.ts";
import { productionProjectsNow } from "./config.ts";
import { createProductionCloudGuardian } from "./review.ts";

export default function productionCloudGuardianExtension(pi: ExtensionAPI) {
	// A refusal needs nobody to read a panel, so a headless run or a
	// subagent is refused rather than let through. The project is most
	// often named in a quoted flag, so detect reads the command whole.
	// The projects and where gcloud and kubectl point are read at each
	// command, so a project added or a context switched holds at once.
	const guardian = createProductionCloudGuardian(() => ({
		projects: productionProjectsNow(),
		ambient: readCloudAmbient(),
	}));
	registerGuardian(pi, guardian, {
		declaration: GUARDS.productionCloud,
		enforceWithoutUI: true,
		detectsData: true,
	});
}
