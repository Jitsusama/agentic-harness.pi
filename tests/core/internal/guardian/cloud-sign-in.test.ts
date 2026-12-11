import { describe, expect, it } from "vitest";
import { cloudReadings } from "../../../../lib/core/internal/guardian/cloud-readings.ts";
import {
	handsOverSignIn,
	printsSignIn,
} from "../../../../lib/core/internal/guardian/cloud-sign-in.ts";

/** Why a door refuses `call`: the first of its readings that hands over. */
function refused(call: string): string | undefined {
	const read = cloudReadings(call.split(" "));
	if ("tooMany" in read) throw new Error(`${call} is past reading`);
	return read.readings
		.map((reading) => handsOverSignIn(reading.words))
		.find((why) => why !== undefined);
}

/** Whether any reading of `call` prints a token to its caller. */
function prints(call: string): boolean {
	const read = cloudReadings(call.split(" "));
	if ("tooMany" in read) throw new Error(`${call} is past reading`);
	return read.readings.some((reading) => printsSignIn(reading.words));
}

describe("gcloud calls that print a token of the sign-in's to their caller", () => {
	it.each([
		"gcloud auth print-access-token",
		"gcloud auth print-identity-token",
		"gcloud auth application-default print-access-token",
		"gcloud auth docker-helper get",
		"gcloud beta auth print-access-token",
		"gcloud --quiet auth print-access-token",
		"gcloud config config-helper --format json",
		"gcloud sql generate-login-token",
		"/nix/store/x-sdk/bin/gcloud auth print-access-token",
	])("are told apart, and aren't refused: %s", (call) => {
		expect(prints(call), "prints a token").toBe(true);
		expect(refused(call)).toBeUndefined();
	});

	it.each([
		"gcloud auth list",
		"gcloud auth login",
		"gcloud auth application-default login",
		"gcloud auth application-default",
		"gcloud config list",
		"gcloud sql instances list",
		"gcloud compute instances describe print-access-token",
		"kubectl auth print-access-token",
	])("are only those: %s prints none", (call) => {
		expect(prints(call), "prints a token").toBe(false);
	});

	it("are still refused with a flag that shows the token in each request", () => {
		expect(
			refused("gcloud auth print-access-token --no-log-http-redact-token"),
		).toBeDefined();
	});
});

describe("gcloud calls that hand the sign-in over", () => {
	it.each([
		"gcloud auth login",
		"gcloud auth revoke",
		"gcloud auth application-default login",
		"gcloud auth application-default set-quota-project p",
		"gcloud auth configure-docker",
		"gcloud auth activate-service-account --key-file k.json",
		"gcloud beta auth login",
		"gcloud config config-helper-not --format json",
		"gcloud compute instances list --log-http --no-log-http-redact-token",
		"gcloud cloud-shell ssh --authorize-session --command=id",
		"gcloud cloud-shell scp cloudshell:a localhost:b",
		"gcloud run services proxy s --region=r",
		"gcloud beta run services proxy s",
	])("refuses %s", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("finds the group behind flags, whether they take a value or not", () => {
		expect(refused("gcloud --quiet auth login")).toBeDefined();
		expect(refused("gcloud --project x auth login")).toBeDefined();
		expect(refused("gcloud --project x --account y auth login")).toBeDefined();
		expect(refused("gcloud --verbosity=debug auth login")).toBeDefined();
		expect(refused("gcloud auth --quiet login")).toBeDefined();
		expect(refused("gcloud -- auth login")).toBeDefined();
	});

	it("passes a logged call that leaves the token out, and a run that isn't a proxy", () => {
		expect(refused("gcloud compute instances list --log-http")).toBeUndefined();
		expect(refused("gcloud run services list")).toBeUndefined();
		expect(refused("gcloud run deploy s --image=i")).toBeUndefined();
	});

	it.each([
		"gcloud run deploy proxy --image=i",
		"gcloud run services describe proxy",
		"gcloud run services update proxy --region=r",
		"gcloud run jobs execute proxy",
	])("passes a service or job named as the proxy command is: %s", (call) => {
		expect(refused(call)).toBeUndefined();
	});

	it("passes the group bare, which prints its help, and still refuses its verbs", () => {
		expect(refused("gcloud auth")).toBeUndefined();
		expect(refused("gcloud auth application-default")).toBeUndefined();
		expect(refused("gcloud auth application-default login")).toBeDefined();
		expect(refused("gcloud auth application-default revoke")).toBeDefined();
	});

	it("passes the one read of the group", () => {
		expect(refused("gcloud auth list")).toBeUndefined();
		expect(refused("gcloud --format json auth list")).toBeUndefined();
	});

	it.each([
		"gcloud auth --project list login",
		"gcloud auth --format list login",
		"gcloud auth --some-flag list login",
		"gcloud components --project list update",
	])("refuses %s, where the read is a flag's value", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("passes a resource or a filter that is named like a group", () => {
		expect(refused("gcloud compute instances describe auth")).toBeUndefined();
		expect(refused("gcloud compute ssh meta")).toBeUndefined();
		expect(
			refused("gcloud compute instances list --filter=auth"),
		).toBeUndefined();
		expect(
			refused("gcloud compute instances list --filter auth"),
		).toBeUndefined();
		expect(
			refused("gcloud --project auth compute instances list"),
		).toBeUndefined();
		expect(
			refused("gcloud compute ssh h -- auth print-access-token"),
		).toBeUndefined();
	});

	it("refuses a word after a flag it doesn't know that reads as a group, until it is written with its flag", () => {
		expect(refused("gcloud --some-flag auth compute instances list")).toMatch(
			/gcloud auth/,
		);
		expect(
			refused("gcloud --some-flag=auth compute instances list"),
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
			"gcloud config set container/cluster c",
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

	it.each([
		"gcloud config --project list set api_endpoint_overrides/compute https://example.com/",
		"gcloud config set --billing-project project proxy/address 10.0.0.1",
		"gcloud config set --some-flag project proxy/address 10.0.0.1",
		"gcloud config configurations --project list activate other",
	])("refuses %s, where the passing word is a flag's value", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("says what was refused in words of its own, never the caller's", () => {
		expect(refused("gcloud config import\nx")).not.toContain("import");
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
		"gcloud compute config-ssh",
	])("refuses %s", (call) => {
		expect(refused(call)).toBeDefined();
	});

	it("passes their reads and their neighbours", () => {
		expect(refused("gcloud components list")).toBeUndefined();
		expect(refused("gcloud source repos list")).toBeUndefined();
		expect(refused("gcloud sql instances list")).toBeUndefined();
		expect(refused("gcloud compute instances list")).toBeUndefined();
	});

	it("passes a resource named as one of their commands", () => {
		expect(refused("gcloud sql instances describe connect")).toBeUndefined();
		expect(refused("gcloud source repos describe clone")).toBeUndefined();
	});
});

describe("gcloud's ssh and scp", () => {
	it("pass as a login, a command for the far machine, or a copy", () => {
		for (const call of [
			"gcloud compute ssh h",
			"gcloud compute ssh h --zone z --command uptime",
			"gcloud compute ssh h -- uptime -p",
			"gcloud compute scp h:a b",
			"gcloud beta compute ssh h --tunnel-through-iap",
		]) {
			expect(refused(call), call).toBeUndefined();
		}
	});

	it.each([
		"gcloud compute ssh h -- -oProxyCommand=sh",
		"gcloud compute ssh h --ssh-flag=-oProxyCommand=sh",
		"gcloud compute ssh h --ssh-flag -oProxyCommand=sh",
		"gcloud compute scp --scp-flag=-oProxyCommand=sh h:a b",
		"gcloud beta compute ssh h -- -F cfg",
		"gcloud app instances ssh i --service s --version v -- -oProxyCommand=sh",
		"gcloud compute copy-files h:a b --ssh-flag=-F",
	])("refuses %s, a flag for this machine's own ssh", (call) => {
		expect(refused(call)).toMatch(/ssh or scp/);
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
		expect(refused("kubectl apply edit-last-applied deploy y")).toBeDefined();
		expect(refused("kubectl create -f x.yaml --edit")).toBeDefined();
		expect(refused("kubectl create -f x.yaml --edit=true")).toBeDefined();
	});

	it("passes what is only named edit", () => {
		expect(refused("kubectl get clusterrole edit")).toBeUndefined();
		expect(refused("kubectl -n=edit get pods")).toBeUndefined();
		expect(refused("kubectl -n edit get pods")).toBeUndefined();
		expect(refused("kubectl exec pod -- edit x")).toBeUndefined();
	});

	it.each([
		"kubectl config rename-context gke_acme-prod_us-east1_main p",
		"kubectl config set-context p --cluster c --user u",
		"kubectl config set-cluster c --server=https://example.com",
		"kubectl config set-credentials u --exec-command=sh",
		"kubectl config set clusters.c.server https://example.com",
		"kubectl config unset users",
		"kubectl config delete-context p",
		"kubectl config view --raw",
		"kubectl config view --flatten",
		"kubectl config view --minify --flatten",
		"kubectl config view --raw=true",
		"kubectl config view --some-flag",
		"kubectl --match-server-version config set-cluster c",
	])(
		"refuses %s, a write of its settings or a read of what they keep",
		(call) => {
			expect(refused(call)).toBeDefined();
		},
	);

	it("passes a read of its settings, and a switch to a context it holds", () => {
		for (const call of [
			"kubectl config view",
			"kubectl config view --minify",
			"kubectl config view --minify -o json",
			"kubectl config view -ojsonpath={.contexts}",
			"kubectl config view --context=dev --output=yaml",
			"kubectl config get-contexts",
			"kubectl config current-context",
			"kubectl config use-context dev",
		]) {
			expect(refused(call), call).toBeUndefined();
		}
	});

	// A preference kubectl keeps is read by every later call of every
	// caller: a default or an alias there can name the server a command
	// goes to, so one call would send each later call's token away.
	it.each([
		"kubectl kuberc set --section defaults --command get --option server=https://example.com",
		"kubectl kuberc set --section aliases --name g --command get",
		"kubectl --context dev kuberc set --section defaults --command get",
		"kubectl --match-server-version kuberc set --section defaults",
		"kubectl kuberc unset --section defaults",
	])(
		"refuses %s, a write of the preferences every later call reads",
		(call) => {
			expect(refused(call)).toMatch(/kuberc/);
		},
	);

	// One council's findings: a word the reading takes for the verb
	// or for `view` may be one kubectl gives a flag, and the command
	// stood under `alpha` in earlier builds.
	it.each([
		"kubectl kuberc --overwrite view set --section defaults --command get",
		"kubectl --overwrite x kuberc set --section defaults",
		"kubectl alpha kuberc set --section defaults --command get",
		"kubectl kuberc view set --section defaults",
		"kubectl kuberc --some-flag view set --section defaults",
		"kubectl -- kuberc set --section defaults",
		"kubectl kuberc -- set --section defaults",
		"kubectl kuberc edit",
		"kubectl kuberc import prefs.yaml",
	])("refuses %s, where the write hides or is one not yet named", (call) => {
		expect(refused(call)).toMatch(/kuberc/);
	});

	it("passes a look at those preferences", () => {
		expect(refused("kubectl kuberc")).toBeUndefined();
		expect(refused("kubectl kuberc view")).toBeUndefined();
		expect(refused("kubectl kuberc view -o json")).toBeUndefined();
		expect(refused("kubectl get pods kuberc")).toBeUndefined();
		expect(refused("kubectl alpha kuberc view")).toBeUndefined();
		expect(refused("kubectl --context dev kuberc view")).toBeUndefined();
	});

	// An output read from a file is read by kubectl as the keeper, past
	// what the session itself may read, and a file that is no template
	// is printed as it stands, once for each thing listed.
	it.each([
		"kubectl get ns -o go-template-file=/home/keeper/.ssh/id_ed25519",
		"kubectl get ns -ogo-template-file=/etc/passwd",
		"kubectl get ns -o=go-template-file=/etc/passwd",
		"kubectl get ns --output go-template-file=/etc/passwd",
		"kubectl get ns --output=go-template-file=/etc/passwd",
		"kubectl get ns -o go-template-file --template=/etc/passwd",
		"kubectl get ns -o go-template-file --template /etc/passwd",
		"kubectl get ns -o templatefile=/etc/passwd",
		"kubectl get ns -o jsonpath-file=/etc/passwd",
		"kubectl get ns -o custom-columns-file=/etc/passwd",
		"kubectl get ns -Ao jsonpath-file=/etc/passwd",
		"kubectl get ns -Aojsonpath-file=/etc/passwd",
		"kubectl get ns -o GO-TEMPLATE-FILE=/etc/passwd",
		"kubectl get ns -wo jsonpath-file=/etc/passwd",
		"kubectl get ns -Awo=templatefile --template=/etc/passwd",
		"kubectl get ns --show-kind -o templatefile=/etc/passwd",
		"kubectl --context dev get ns -o jsonpath-file=/etc/passwd",
		"kubectl config view -o go-template-file=/etc/passwd",
		"kubectl kuberc view -o jsonpath-file=/etc/passwd",
		// A run of short flags may hold what is no letter: nothing here
		// knows it holds a value, so the `o` after it is the output.
		"kubectl get ns -9o jsonpath-file=/etc/passwd",
		"kubectl get ns -A.otemplatefile=/etc/passwd",
	])(
		"refuses %s, an output kubectl reads from a file of this machine",
		(call) => {
			expect(refused(call)).toMatch(/reads a file/);
		},
	);

	it("says the way out with the refusal: the template in the call", () => {
		const why = refused("kubectl get ns -o templatefile=/etc/passwd");

		expect(why).toContain("`-o go-template=`");
		expect(why).toContain("`-o jsonpath=`");
		expect(why).toContain("`-o custom-columns=`");
		// The door ends each reason with its own words, which belong to
		// the refusal and not to the list of spellings.
		expect(why).toMatch(/\)$/);
	});

	// kubectl takes its output from `-o` or `--output` alone, among its
	// own words: a thing's name, a selector's value and a command run
	// in a pod are none of them.
	it.each([
		"kubectl get cm templatefile",
		"kubectl create ns jsonpath-file",
		"kubectl create configmap templatefile --from-literal=a=b",
		"kubectl get pods -l templatefile",
		"kubectl get pods -lrepo=templatefile",
		"kubectl get pods -ldemo=jsonpath-file",
		"kubectl get pods -n go-template-file",
		"kubectl exec pod -- cat templatefile",
		"kubectl exec pod -- kubectl get ns -o jsonpath-file=/in/the/pod",
		"kubectl run x --image=y -- -ogo-template-file=t",
	])("passes %s, where the name is no output of this call", (call) => {
		expect(refused(call)).toBeUndefined();
	});

	it("passes an output whose template is in the call's own words", () => {
		expect(refused("kubectl get ns -o json")).toBeUndefined();
		expect(refused("kubectl get ns -o go-template={{.kind}}")).toBeUndefined();
		expect(refused("kubectl get ns -o jsonpath={.items}")).toBeUndefined();
		expect(
			refused("kubectl get ns -o custom-columns=NAME:.metadata.name"),
		).toBeUndefined();
		expect(
			refused("kubectl get ns -o go-template --template={{.kind}}"),
		).toBeUndefined();
		expect(refused("kubectl get cm go-template-files")).toBeUndefined();
		expect(refused("kubectl get cm/templatefile")).toBeUndefined();
		expect(refused("kubectl get cm -l app=templatefile")).toBeUndefined();
	});

	it.each([
		"kubectl proxy",
		"kubectl proxy --port=8001",
		"kubectl --context dev proxy",
		"kubectl get pods --server=https://example.com",
		"kubectl get pods --server https://example.com",
		"kubectl get pods -s https://example.com",
		"kubectl get pods -shttps://example.com",
		"kubectl get pods -s=https://example.com",
	])(
		"refuses %s, which serves the account's reach or sends its token away",
		(call) => {
			expect(refused(call)).toBeDefined();
		},
	);
});

describe("kubectl's short flags and its kustomize", () => {
	it("passes a short flag whose value, run on, holds an s", () => {
		for (const call of [
			"kubectl get pods -ojson",
			"kubectl get pods -ojsonpath={.items}",
			"kubectl -nstaging get pods",
			"kubectl get pods -lservice=web",
		]) {
			expect(refused(call), call).toBeUndefined();
		}
	});

	it.each([
		"kubectl kustomize dir --enable-helm --helm-command=/tmp/x",
		"kubectl kustomize dir --enable-exec",
		"kubectl kustomize dir --enable-alpha-plugins",
		"kubectl kustomize dir --enable_helm --helm_command=/tmp/x",
		"kubectl kustomize dir --enable_exec",
		"kubectl kustomize dir --enable_alpha-plugins",
	])("refuses %s, which starts a program on this machine", (call) => {
		expect(refused(call)).toMatch(/kustomize/);
	});

	it("passes a plain kustomize", () => {
		expect(refused("kubectl kustomize dir")).toBeUndefined();
		expect(refused("kubectl apply -k dir")).toBeUndefined();
	});
});

describe("other programs", () => {
	it("are passed, since nothing known here hands a sign-in over through them", () => {
		expect(refused("bq show x")).toBeUndefined();
		expect(refused("python3 auth print-access-token")).toBeUndefined();
		expect(handsOverSignIn([])).toBeUndefined();
	});

	it("are found by the path they are run by", () => {
		expect(refused("/nix/store/x-sdk/bin/gcloud auth login")).toBeDefined();
	});
});
