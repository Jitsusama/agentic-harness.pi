import { describe, expect, it } from "vitest";
import { handsOverSignIn } from "../../../../lib/core/internal/guardian/cloud-sign-in.ts";

const refused = (call: string) => handsOverSignIn(call.split(" "));

describe("gcloud calls that hand the sign-in over", () => {
	it.each([
		"gcloud auth print-access-token",
		"gcloud auth print-identity-token",
		"gcloud auth application-default print-access-token",
		"gcloud auth login",
		"gcloud auth activate-service-account --key-file k.json",
		"gcloud auth",
		"gcloud beta auth print-access-token",
		"gcloud config config-helper --format json",
	])("refuses %s", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("finds the group behind flags, whether they take a value or not", () => {
		expect(refused("gcloud --quiet auth print-access-token")).toBeDefined();
		expect(refused("gcloud --project x auth print-access-token")).toBeDefined();
		expect(
			refused("gcloud --project x --account y auth print-access-token"),
		).toBeDefined();
		expect(
			refused("gcloud --verbosity=debug auth print-access-token"),
		).toBeDefined();
		expect(refused("gcloud auth --quiet print-access-token")).toBeDefined();
		expect(refused("gcloud -- auth print-access-token")).toBeDefined();
	});

	it("passes the one read of the group", () => {
		expect(refused("gcloud auth list")).toBeUndefined();
		expect(refused("gcloud --format json auth list")).toBeUndefined();
	});

	it("passes a resource or a filter that is named like a group", () => {
		expect(refused("gcloud compute instances describe auth")).toBeUndefined();
		expect(refused("gcloud compute ssh meta")).toBeUndefined();
		expect(
			refused("gcloud compute instances list --filter=auth"),
		).toBeUndefined();
		expect(
			refused("gcloud compute ssh h -- auth print-access-token"),
		).toBeUndefined();
	});

	it("refuses a flag's value that reads as a group, until it is written with its flag", () => {
		expect(refused("gcloud --project auth compute instances list")).toMatch(
			/gcloud auth/,
		);
		expect(
			refused("gcloud --project=auth compute instances list"),
		).toBeUndefined();
	});
});

describe("gcloud settings", () => {
	it("pass when read, or when they change where calls point", () => {
		for (const call of [
			"gcloud config",
			"gcloud config list",
			"gcloud config get project",
			"gcloud config get-value compute/zone",
			"gcloud config set project acme",
			"gcloud config set core/project acme",
			"gcloud config set compute/zone us-central1-a",
			"gcloud config unset compute/region",
			"gcloud config configurations list",
			"gcloud config configurations describe default",
		]) {
			expect(refused(call), call).toBeUndefined();
		}
	});

	it("are refused when they could send the token elsewhere or swap the settings", () => {
		for (const call of [
			"gcloud config set proxy/address 10.0.0.1",
			"gcloud config set core/custom_ca_certs_file /tmp/ca.pem",
			"gcloud config set api_endpoint_overrides/compute https://example.com/",
			"gcloud config set auth/impersonate_service_account a@b.iam.gserviceaccount.com",
			"gcloud config set core/log_http_redact_token false",
			"gcloud config set --installation proxy/address 10.0.0.1",
			"gcloud config -- set proxy/address 10.0.0.1",
			"gcloud config set",
			"gcloud config unset core/log_http_redact_token",
			"gcloud config configurations activate other",
			"gcloud config configurations create other",
			"gcloud config import x",
		]) {
			expect(refused(call), call).toBeDefined();
		}
	});
});

describe("gcloud groups that start something on this machine", () => {
	it.each([
		"gcloud meta debug",
		"gcloud alpha interactive",
		"gcloud beta interactive",
		"gcloud components update",
		"gcloud components install kubectl",
		"gcloud init",
		"gcloud feedback",
		"gcloud survey",
		"gcloud emulators pubsub start",
		"gcloud docker -- push x",
		"gcloud source repos clone r",
		"gcloud sql connect db --user root",
		"gcloud beta sql connect db",
	])("refuses %s", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("passes their reads and their neighbours", () => {
		expect(refused("gcloud components list")).toBeUndefined();
		expect(refused("gcloud source repos list")).toBeUndefined();
		expect(refused("gcloud sql instances list")).toBeUndefined();
		expect(refused("gcloud compute instances list")).toBeUndefined();
	});
});

describe("kubectl", () => {
	it("is refused an edit, wherever flags put the verb", () => {
		expect(refused("kubectl edit deploy x")).toBeDefined();
		expect(refused("kubectl -n x edit deploy y")).toBeDefined();
		expect(
			refused("kubectl --match-server-version edit deploy y"),
		).toBeDefined();
		expect(refused("kubectl -- edit deploy y")).toBeDefined();
	});

	it("passes what is only named edit", () => {
		expect(refused("kubectl get clusterrole edit")).toBeUndefined();
		expect(refused("kubectl -n=edit get pods")).toBeUndefined();
		expect(refused("kubectl exec pod -- edit x")).toBeUndefined();
	});
});

describe("other programs", () => {
	it("are passed, since nothing known here hands a sign-in over through them", () => {
		expect(refused("bq show x")).toBeUndefined();
		expect(refused("python3 auth print-access-token")).toBeUndefined();
		expect(handsOverSignIn([])).toBeUndefined();
	});

	it("are found by the path they are run by", () => {
		expect(
			refused("/nix/store/x-sdk/bin/gcloud auth print-access-token"),
		).toBeDefined();
	});
});
