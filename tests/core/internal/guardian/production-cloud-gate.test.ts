import { describe, expect, it } from "vitest";
import {
	type CloudAmbient,
	cloudCallReads,
	judgeProductionCloud,
	namedProjects,
} from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const PROJECTS = [
	{ id: "acme-prod", number: "111122223333" },
	{ id: "acme-payments", number: "444455556666" },
];

const judge = (command: string, ambient?: CloudAmbient) =>
	judgeProductionCloud(command, {
		projects: PROJECTS,
		...(ambient ? { ambient } : {}),
	});
const writes = (command: string, ambient?: CloudAmbient) =>
	judge(command, ambient)?.writes;
const grave = (command: string, ambient?: CloudAmbient) =>
	judge(command, ambient)?.grave;

// The round on #2759: a program held in a variable ran unread.
describe("a cloud program held in a variable", () => {
	it.each([
		[
			'K="kubectl --context acme-prod"; $K delete ns x',
			"its call, flags and all",
		],
		['K="kubectl --context acme-prod"; ${K} delete ns x', "in braces"],
		['K="kubectl --context acme-prod"; "$K" delete ns x', "in quotes"],
		["export K='kubectl --context acme-prod'; $K delete ns x", "exported"],
		[
			"KUBECTL=kubectl; $KUBECTL --context acme-prod delete ns x",
			"its name alone",
		],
	])("is read as the call it stands for: `%s`, %s", (command) => {
		expect(grave(command)).toEqual(["kubectl --context acme-prod delete ns x"]);
	});

	it("is read by its path where it is set to one", () => {
		expect(
			grave("K=/usr/bin/kubectl; $K --context acme-prod delete ns x"),
		).toEqual(["/usr/bin/kubectl --context acme-prod delete ns x"]);
	});

	it("finds nothing where what it stands for only reads", () => {
		const command = "K='kubectl --context acme-prod' && $K get ns";

		expect(judge(command)).toBeNull();
		expect(cloudCallReads(command)).toEqual([
			{ program: "kubectl", read: true },
		]);
	});

	it("is read where the program stands past another word of what it holds", () => {
		expect(
			grave('K="sudo kubectl --context acme-prod"; $K delete ns x'),
		).toEqual(["sudo kubectl --context acme-prod delete ns x"]);
	});

	it.each([
		["the first", 'K="kubectl --context acme-prod"; [ -n "$N" ] && K=curl'],
		["a later one", 'K=curl; [ -n "$N" ] && K="kubectl --context acme-prod"'],
	])("is read as each call it was set to, %s among them", (_which, sets) => {
		expect(grave(`${sets}; $K delete ns x`)).toEqual([
			"kubectl --context acme-prod delete ns x",
		]);
	});

	it("is read as no more than thirty-two calls: the first thirty-one and the newest", () => {
		const first = Array.from({ length: 31 }, (_, at) => at + 1);
		const sets = [...first, 32, 33, 3]
			.map((at) => `K="kubectl --context a${at}"`)
			.join("; ");

		expect(grave(`${sets}; $K --context acme-prod delete ns x`)).toEqual(
			[...first, 33].map(
				(at) => `kubectl --context a${at} --context acme-prod delete ns x`,
			),
		);
	});

	// Stated limits: set after its use in the text, or from outside.
	it("isn't followed where it is set after it is used, or nowhere", () => {
		expect(judge('$K delete ns x; K="kubectl --context acme-prod"')).toBeNull();
		expect(judge("$KUBECTL --context acme-prod delete ns x")).toBeNull();
	});

	it("is read beside another that was set to fewer calls", () => {
		const sets = 'K="kubectl --context acme-prod"; P=gcloud; P=kubectl';

		expect(grave(`${sets}; $K delete ns $P`)).toEqual([
			"kubectl --context acme-prod delete ns gcloud",
			"kubectl --context acme-prod delete ns kubectl",
		]);
	});

	it("is kept for no more than sixty-four names", () => {
		const set = (count: number) =>
			Array.from(
				{ length: count },
				(_, at) => `V${at}="kubectl --context acme-prod"`,
			).join("; ");

		expect(grave(`${set(64)}; $V63 delete ns x`)).toHaveLength(1);
		expect(judge(`${set(65)}; $V64 delete ns x`)).toBeNull();
		expect(
			grave(
				`${set(64)}; V0="kubectl --context acme-payments"; $V0 delete ns x`,
			),
			"a name kept before is set again",
		).toHaveLength(2);
	});
});

describe("naming a production project", () => {
	it("finds a project by its id or its number", () => {
		expect(namedProjects("--project acme-prod", PROJECTS)).toEqual([
			"acme-prod",
		]);
		expect(namedProjects("projects/111122223333/zones", PROJECTS)).toEqual([
			"acme-prod",
		]);
	});

	it("finds a number with a dash beside it, as a project's own accounts hold it", () => {
		for (const text of [
			"gcloud iam service-accounts delete 111122223333-compute@developer.gserviceaccount.com",
			"--member=serviceAccount:service-111122223333@gcp-sa-x.iam.gserviceaccount.com",
		]) {
			expect(namedProjects(text, PROJECTS), text).toEqual(["acme-prod"]);
		}
		expect(namedProjects("projects/1111222233334", PROJECTS)).toEqual([]);
		expect(namedProjects("projects/9111122223333", PROJECTS)).toEqual([]);
	});

	it("doesn't take a longer name for a production one", () => {
		expect(namedProjects("--project acme-prod-staging", PROJECTS)).toEqual([]);
		expect(namedProjects("--project=acme-prod2", PROJECTS)).toEqual([]);
	});

	it("finds one in an address, a quoted flag or a GKE context", () => {
		expect(
			namedProjects("x@acme-prod.iam.gserviceaccount.com", PROJECTS),
		).toEqual(["acme-prod"]);
		expect(namedProjects('--project="acme-payments"', PROJECTS)).toEqual([
			"acme-payments",
		]);
		expect(namedProjects("gke_acme-prod_us-east1_main", PROJECTS)).toEqual([
			"acme-prod",
		]);
	});
});

describe("judging a command that names production", () => {
	it("judges nothing with no projects named in the settings", () => {
		expect(
			judgeProductionCloud(
				"gcloud compute instances delete a --project acme-prod",
				{ projects: [] },
			),
		).toBeNull();
	});

	it("finds a change in a delete, an ssh, a tunnel, metadata and a secret", () => {
		for (const command of [
			"gcloud compute instances delete cp-1 --project acme-prod",
			"gcloud compute ssh vm-1 --project=acme-prod --tunnel-through-iap",
			"gcloud compute start-iap-tunnel vm-1 22 --project acme-prod",
			"gcloud compute instances add-metadata vm --project acme-payments --metadata a=b",
			"gcloud run services update api --project acme-payments --image x",
			"gcloud secrets versions add tok --project acme-payments --data-file=-",
			"gcloud secrets versions access latest --secret tok --project acme-payments",
			"gcloud container clusters get-credentials main --project acme-prod",
			"gcloud auth login --project acme-prod",
		]) {
			expect(writes(command), command).toEqual([command]);
		}
	});

	it("lets a read through", () => {
		for (const command of [
			"gcloud compute instances list --project acme-prod",
			"gcloud compute instances describe cp-1 --project acme-prod --zone us-east1-b",
			"gcloud projects get-iam-policy acme-prod --format=json",
			"gcloud logging read 'resource.type=gce_instance' --project acme-prod --limit 10",
			"gcloud compute instances get-serial-port-output cp-1 --project acme-prod",
			"gcloud run services describe api --project acme-payments",
			"gcloud beta run worker-pools list --project acme-payments",
			"gcloud deploy releases list --project acme-payments",
			"gcloud asset analyze-iam-policy --project acme-payments",
			"gcloud -q compute instances list --project acme-prod",
			"gsutil ls gs://bucket --project acme-prod",
			"kubectl --context gke_acme-prod_us_c get pods",
			"kubectl --context gke_acme-prod_us_c -A get pods",
			"kubectl --context gke_acme-prod_us_c auth can-i delete pods",
			"kubectl --context gke_acme-prod_us_c cluster-info",
			"helm --kube-context gke_acme-prod_us_c get notes app",
			"terraform plan -var project=acme-prod",
			"terraform init -var project=acme-prod",
			"terraform workspace select acme-prod",
			"gcloud compute instances list --project acme-prod 2>&1 > run",
		]) {
			expect(judge(command), command).toBeNull();
		}
	});

	it("judges a flag's value as no verb of the command", () => {
		expect(
			writes(
				"gcloud pubsub topics publish t --message read --project acme-prod",
			),
		).toHaveLength(1);
	});

	it("asks for a kubectl secret, an auth change and a helm values read", () => {
		for (const command of [
			"kubectl --context gke_acme-prod_us_c get secret db -o yaml",
			"kubectl --context gke_acme-prod_us_c auth reconcile -f rbac.yaml",
			"kubectl --context gke_acme-prod_us_c delete pod a",
			"helm --kube-context gke_acme-prod_us_c get values app",
			"terraform init -migrate-state -var project=acme-prod",
		]) {
			expect(writes(command), command).toHaveLength(1);
		}
	});

	it("asks for a terraform apply and a state rm, not a state list", () => {
		expect(writes("terraform apply -var project=acme-prod")).toHaveLength(1);
		expect(writes("terraform state rm x -var project=acme-prod")).toHaveLength(
			1,
		);
		expect(judge("terraform state list -var project=acme-prod")).toBeNull();
	});

	it("asks for an image push to a production registry, not a build", () => {
		const image = "us-docker.pkg.dev/acme-prod/app/api:1";
		expect(writes(`docker push ${image}`)).toHaveLength(1);
		expect(writes(`docker buildx build --push -t ${image} .`)).toHaveLength(1);
		expect(judge(`docker build -t ${image} .`)).toBeNull();
		expect(writes(`crane copy a ${image}`)).toHaveLength(1);
		expect(judge(`crane manifest ${image}`)).toBeNull();
	});

	it("counts every call once a project is named", () => {
		expect(
			writes(
				"gcloud config set project acme-prod && gcloud compute instances delete cp-1",
			),
		).toEqual([
			"gcloud config set project acme-prod",
			"gcloud compute instances delete cp-1",
		]);
	});

	it("asks for the mycelium's door to the cloud named at production", () => {
		expect(
			writes("GCP_PROVIDER_PROJECT=acme-prod gcp-provider run node -- bash -s"),
		).toHaveLength(1);
	});

	it("leaves alone a write to a project not named production", () => {
		expect(
			judge("gcloud compute instances delete r1 --project acme-experiments"),
		).toBeNull();
	});
});

describe("which changes are grave", () => {
	const base = "https://compute.googleapis.com/compute/v1/projects/acme-prod";

	it("asks for a delete, an access change and a key change", () => {
		for (const command of [
			"gcloud compute instances delete cp-1 --project acme-prod",
			"gcloud beta run services delete api --project acme-prod",
			"gcloud projects add-iam-policy-binding acme-prod --member user:a --role roles/owner",
			"gcloud projects remove-iam-policy-binding acme-prod --member user:a --role roles/owner",
			"gcloud secrets set-iam-policy tok p.json --project acme-prod",
			"gcloud iam service-accounts keys create k.json --iam-account a@acme-prod.iam.gserviceaccount.com",
			"gcloud iam service-accounts create bot --project acme-prod",
			"gcloud kms keys versions disable 1 --key k --keyring r --location global --project acme-prod",
			"gcloud compute os-login ssh-keys add --key-file k.pub --project acme-prod",
			"gcloud compute instances add-metadata vm --project acme-prod --metadata ssh-keys=a:b",
			"gcloud secrets versions destroy 3 --secret tok --project acme-prod",
			"gsutil rm gs://acme-prod/a",
			"gsutil iam ch user:a:admin gs://acme-prod",
			"bq rm -f acme-prod:ds.t",
			"terraform apply -var project=acme-prod",
			"terraform destroy -var project=acme-prod",
			"kubectl --context gke_acme-prod_us_c delete pod a",
			"kubectl --context gke_acme-prod_us_c create rolebinding a --clusterrole admin --user b",
			"kubectl --context gke_acme-prod_us_c apply --prune -l app=a -f k8s/",
			"helm --kube-context gke_acme-prod_us_c uninstall app",
			`curl -XDELETE ${base}/zones/z/instances/a`,
			`http DELETE ${base}/zones/z/instances/a`,
			"curl -X POST -d @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy",
			"GCP_PROVIDER_PROJECT=acme-prod gcp-provider delete node-1",
			`curl -sSXDELETE ${base}/zones/z/instances/a`,
			"kubectl --context gke_acme-prod_us_c auth reconcile -f rbac.yaml",
			"gsutil -m rsync -r -d . gs://acme-prod",
			"gcloud storage rsync . gs://acme-prod --delete-unmatched-destination-objects",
			"bq query --project_id acme-prod 'DROP TABLE ds.t'",
			"gcloud secrets versions add tok --project acme-prod --data-file=-",
			"gcloud compute instances set-service-account vm --project acme-prod --scopes cloud-platform",
			"gcloud compute instances delete-access-config vm --project acme-prod",
			"gcloud services api-keys create --project acme-prod",
			"gcloud storage hmac create a@acme-prod.iam.gserviceaccount.com",
			"gcloud sql users set-password u --instance i --project acme-prod",
			"gcloud run deploy api --allow-unauthenticated --project acme-prod",
			`http delete ${base}/zones/z/instances/a`,
			`http --check-status DELETE ${base}/zones/z/instances/a`,
			`xh --follow delete ${base}/zones/z/instances/a`,
			"kubectl --match-server-version delete pod a --context gke_acme-prod_us_c",
			"bq -q rm -f acme-prod:ds.t",
			"kubectl --insecure-skip-tls-verify --context gke_acme-prod_us_c delete pod a",
			"bq query --project_id acme-prod 'DELETE ds.t WHERE true'",
			"bq query --project_id acme-prod 'ALTER TABLE ds.t DROP COLUMN c'",
			"bq query --project_id acme-prod 'CREATE OR REPLACE TABLE ds.t AS SELECT 1'",
		]) {
			// One call each: the gate names a call without a leading
			// NAME=value, so the count is what's judged.
			expect(grave(command), command).toHaveLength(1);
		}
	});

	it("records a login, an update, a deploy and a push without asking", () => {
		const image = "us-docker.pkg.dev/acme-prod/app/api:1";
		for (const command of [
			"gcloud compute ssh vm-1 --project=acme-prod --tunnel-through-iap",
			"gcloud compute start-iap-tunnel vm-1 22 --project acme-prod",
			"gcloud run services update api --project acme-payments --image x",
			"gcloud beta run worker-pools update w --project acme-payments --image x",
			"gcloud compute instances add-metadata vm --project acme-payments --metadata a=b",
			"gcloud secrets versions access latest --secret tok --project acme-payments",
			"gcloud container clusters get-credentials main --project acme-prod",
			"gcloud config set project acme-prod",
			"kubectl --context gke_acme-prod_us_c apply -f k8s/",
			"kubectl --context gke_acme-prod_us_c rollout restart deploy/api",
			`docker push ${image}`,
			`curl -sSX POST ${base}/zones/z/instances/a/reset`,
			"gsutil -m rsync -r . gs://acme-prod",
			"bq query --project_id acme-prod 'INSERT INTO ds.t VALUES (1)'",
		]) {
			expect(writes(command), command).toHaveLength(1);
			expect(grave(command), command).toEqual([]);
		}
	});

	it("finds a grave call beside a recorded one", () => {
		const ssh = "gcloud compute ssh vm-1 --project acme-prod";
		const del = "gcloud compute instances delete vm-1 --project acme-prod";
		expect(grave(`${ssh}; ${del}`)).toEqual([del]);
	});

	it("asks for a bare delete where the active project is production", () => {
		expect(
			grave("gcloud compute instances delete a", {
				gcloudProject: "acme-prod",
			}),
		).toEqual(["gcloud compute instances delete a"]);
	});
});

describe("calls over HTTP", () => {
	const base = "https://compute.googleapis.com/compute/v1/projects/acme-prod";

	it("lets a GET, a HEAD and a read RPC through", () => {
		for (const command of [
			`curl -sS ${base}/zones`,
			`curl -I ${base}/zones`,
			`curl -G -d filter=x ${base}/zones`,
			"curl -sS -X POST --data @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions",
			`wget -qO- ${base}/zones`,
			`http ${base}/zones`,
			`xh GET ${base}/zones name==a`,
			`http --check-status GET ${base}/zones`,
			`http --follow ${base}/zones`,
			`http --follow --timeout=3 ${base}/zones name==a`,
			// A URL with no scheme, whose query is no data item.
			"https compute.googleapis.com/compute/v1/projects/acme-prod/zones?maxResults=5",
			// What a flag holds is no item or method, whatever it looks like.
			`http -a alice@example.com:pw ${base}/zones`,
			`http -A bearer -a abc= ${base}/zones`,
			`xh --session delete -o put ${base}/zones`,
			// What a flag holds is no URL, so the read RPC stays one.
			"curl -sS -X POST -o build.out/perms.json --data @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions",
			"curl -sS -X POST --cacert certs.d/ca.pem -A my.agent/1.0 -d @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions",
			"curl -sS -X POST -d '{}' --url https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:getIamPolicy",
			"http -o out.d/perms.json POST https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions permissions:=@p.json",
			// A written GET is the method, whatever the URL after it looks like.
			"https --follow GET compute.googleapis.com/compute/v1/projects/acme-prod/zones?maxResults=5",
			"https -b GET iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/deployer@acme-prod.iam.gserviceaccount.com",
			"xh --bearer tok123 compute.googleapis.com/compute/v1/projects/acme-prod/zones?maxResults=5",
		]) {
			expect(judge(command), command).toBeNull();
		}
	});

	it("asks for any other method or a body", () => {
		for (const command of [
			`curl -XDELETE ${base}/zones/z/instances/a`,
			`curl -sSX POST ${base}/zones/z/instances`,
			`curl -d@body.json ${base}/zones/z/instances`,
			`curl --json '{}' ${base}/zones/z/instances`,
			"curl -X POST --data @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy",
			`wget --post-data=x ${base}/zones/z/instances`,
			`wget --method=DELETE ${base}/zones/z/instances/a`,
			`http DELETE ${base}/zones/z/instances/a`,
			`http --offline PUT ${base}/zones/z/instances/a`,
			`xh --follow POST ${base}/zones/z/instances/a/stop`,
			`http --check-status --download patch ${base}/zones/z/instances/a`,
			`http ${base}/zones/z/instances name=a`,
			`xh ${base}/zones/z/instances config:='{}'`,
			`echo '{}' | http ${base}/zones/z/instances`,
			`http --follow ${base}/zones/z/instances name=a`,
			`xh --follow ${base}/zones/z/instances config:='{}'`,
			// A body given as a file's name alone.
			`http ${base}/zones/z/instances @body.json`,
			`http -a alice@example.com:pw ${base}/zones/z/instances name=a`,
			"http --session post DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions",
			// Of two methods the one that changes more, whichever comes first.
			"xh --bearer POST DELETE https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions",
			// An item past the URL, its key holding what a URL does.
			`http ${base}/zones/z/instances labels/env=prod`,
			`http ${base}/zones/z/instances a?b:=1`,
			"http compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances labels/env=prod",
			// A URL after the call's own goes as a header, so is no read RPC.
			"https cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete https://x.example/y:testIamPermissions p:=1",
			// Every URL of a curl call must be a read RPC, however spelled.
			"curl -X POST -d @p.json https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:testIamPermissions https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
			"curl -X POST -d @p.json https:/cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete -A https://x.example/y:getIamPolicy",
			"curl -X POST -d @p.json --zzz https://x.example/y:getIamPolicy HTTPS://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
			"curl -X POST -d @p.json --url https://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
			'curl -X POST -d @p.json https://x.example/y:getIamPolicy "$CRM/v1/projects/acme-prod:undelete"',
			// A flag unknown here may hold the word taken for httpie's URL.
			"http --zzz https://x.example/y:testIamPermissions POST HTTPS://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
			"http --zzz https://x.example/y:testIamPermissions POST alice@cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
			"http --zzz https://x.example/y:testIamPermissions POST ://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:undelete",
		]) {
			expect(writes(command), command).toHaveLength(1);
		}
	});

	it("asks first for an IAM or key RPC however its URL is spelled", () => {
		for (const command of [
			"curl -X POST -d @p.json HTTPS://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy -A https://x.example/y:getIamPolicy",
			"http POST HTTPS://cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy https://x.example/y:getIamPolicy policy:=@p.json",
			'curl -X POST -d @p.json "$CRM/v1/projects/acme-prod:setIamPolicy"',
			"curl -X POST -d @k.json alice@iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/x/keys",
			"curl -X POST -d @k.json https:/iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/x/keys",
			"curl -X POST -d @k.json https://iam.googleapis.com/v1/projects/acme-prod/serviceAccounts/x/keys/k1:disable",
			"https cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy policy:=@p.json",
			"https cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy https://x.example/y:getIamPolicy policy:=@p.json",
			"curl -X POST --data @p.json cloudresourcemanager.googleapis.com/v1/projects/acme-prod:setIamPolicy",
		]) {
			expect(grave(command), command).toHaveLength(1);
		}
	});
});

describe("finding where a command runs", () => {
	const DELETE = "gcloud compute instances delete a --project acme-prod";

	it("finds a write however the shell runs it", () => {
		for (const command of [
			`echo $(${DELETE})`,
			`echo \`${DELETE}\``,
			`(${DELETE})`,
			`sleep 1 & ${DELETE}`,
			"gcloud compute instances \\\n  delete a --project acme-prod",
			`bash -c '${DELETE}'`,
			`eval "${DELETE}"`,
			`watch -n 5 '${DELETE}'`,
			`ssh host '${DELETE}'`,
			`timeout 40 /nix/store/x-sdk/bin/${DELETE}`,
			`"gcloud" compute instances delete a --project acme-prod`,
			`bash <<< '${DELETE}'`,
		]) {
			expect(writes(command), command).toHaveLength(1);
		}
	});

	it("asks for a cloud call run inside another program's words", () => {
		for (const command of [
			`kubectl --context kind-local exec pod -- ${DELETE}`,
			`docker run --rm sdk-image ${DELETE}`,
		]) {
			expect(grave(command), command).toEqual([DELETE]);
		}
	});

	it("asks for a script piped into a shell or sent by gcloud ssh", () => {
		for (const command of [
			`cat <<'EOF' | bash\n${DELETE}\nEOF`,
			`echo '${DELETE}' | sh`,
			`cat <<< '${DELETE}' | bash -s`,
			`gcloud compute ssh vm --project acme-experiments --command '${DELETE}'`,
			`gcloud compute ssh vm --project acme-experiments --command="${DELETE}"`,
		]) {
			expect(grave(command), command).toEqual([DELETE]);
		}
	});

	it("takes a folder named for a cloud program as no call", () => {
		expect(
			judge(
				"cd infra/terraform && gcloud compute instances list --project acme-prod",
			),
		).toBeNull();
	});

	it("finds a write in a script fed to bash -s, not in one fed to cat", () => {
		const script = `<<'EOF'\n${DELETE}\nEOF`;
		expect(writes(`bash -s ${script}`)).toEqual([DELETE]);
		expect(judge(`cat > notes.md ${script}`)).toBeNull();
	});

	it("leaves alone a command that only mentions a cloud program", () => {
		for (const command of [
			"rg acme-prod docs/",
			"echo 'delete acme-prod' >> notes.txt",
			`git commit -m "${DELETE}"`,
			`gh pr create --body '${DELETE}'`,
			`# ${DELETE}`,
		]) {
			expect(judge(command), command).toBeNull();
		}
	});
});

describe("where gcloud and kubectl point unsaid", () => {
	it("asks for a bare write when the active project is production", () => {
		const found = judge("gcloud compute instances delete a", {
			gcloudProject: "acme-prod",
		});
		expect(found?.projects).toEqual(["acme-prod"]);
		expect(found?.pointed).toEqual(["acme-prod"]);
	});

	it("asks for a bare kubectl write when the context is production", () => {
		expect(
			writes("kubectl delete pod a", { kubeContext: "gke_acme-prod_us_c" }),
		).toHaveLength(1);
	});

	it("judges by a project or context the command names over the ambient one", () => {
		expect(
			judge("gcloud compute instances delete a --project acme-experiments", {
				gcloudProject: "acme-prod",
			}),
		).toBeNull();
		expect(
			judge("kubectl --context kind-local delete pod a", {
				kubeContext: "gke_acme-prod_us_c",
			}),
		).toBeNull();
	});

	it("lets a bare read through", () => {
		expect(
			judge("gcloud compute instances list", { gcloudProject: "acme-prod" }),
		).toBeNull();
	});

	it.each([
		"kubectl --context= delete pod a",
		"kubectl --context '' delete pod a",
		"kubectl delete pod a --context --force",
		"kubectl delete pod a -- --context=kind-local",
		"kubectl --context=kind-local --context= delete pod a",
		"kubectl --context kind-local --context '' delete pod a",
	])(
		"judges by the ambient one where the flag names nothing: %s",
		(command) => {
			expect(
				grave(command, { kubeContext: "gke_acme-prod_us_c" }),
				command,
			).toHaveLength(1);
		},
	);

	it("judges by the last of a flag said twice", () => {
		expect(
			judge("kubectl --context= --context=kind-local delete pod a", {
				kubeContext: "gke_acme-prod_us_c",
			}),
		).toBeNull();
		expect(
			judge("gcloud compute instances delete a --project= --project x", {
				gcloudProject: "acme-prod",
			}),
		).toBeNull();
	});
});

describe("a project named run on with something else", () => {
	it("is found in a bucket named for it with an underscore or a dot", () => {
		for (const text of [
			"gsutil rm -r gs://acme-prod",
			"gcloud storage rm gs://acme-prod_tfstate/x",
			"gsutil ls gs://acme-prod.appspot.com",
		]) {
			expect(namedProjects(text, PROJECTS), text).toEqual(["acme-prod"]);
		}
	});

	it("is found in gsutil's project flag written with its value", () => {
		expect(namedProjects("gsutil mb -pacme-prod gs://x", PROJECTS)).toEqual([
			"acme-prod",
		]);
		expect(namedProjects("gsutil mb '-pacme-prod' gs://x", PROJECTS)).toEqual([
			"acme-prod",
		]);
	});

	it("isn't found in a longer bucket or flag, or a name that only ends alike", () => {
		for (const text of [
			// A second project's id begins as this bucket's name does.
			"gsutil rm -r gs://acme-prod-backups",
			"gsutil ls gs://acme-production/x",
			"gsutil ls gs://my-acme-prod-backups",
			"gsutil mb -pacme-prod-staging gs://x",
			"kubectl get pods -lapp=x-pacme-prod",
		]) {
			expect(namedProjects(text, PROJECTS), text).toEqual([]);
		}
	});
});

describe("grave changes spelled another way", () => {
	const P = "--project acme-prod";
	const K = "kubectl --context gke_acme-prod_us_c";

	it.each([
		`gcloud firestore bulk-delete --collection-ids=users ${P}`,
		"gcloud billing projects unlink acme-prod",
		`${K} patch ClusterRoleBinding cluster-admin --type=json`,
		`${K} patch clusterrolebindings.rbac.authorization.k8s.io x`,
		`${K} edit Role.rbac.authorization.k8s.io/x`,
		`${K} get secrets.v1.core,pods -o yaml`,
		`${K} create token deployer`,
		`${K} certificate approve csr-1`,
		"gsutil hmac create -p acme-prod sa@acme-prod.iam.gserviceaccount.com",
		"gsutil hmac delete -p acme-prod KEY",
		"gsutil kms authorize -p acme-prod -k projects/acme-prod/locations/us/keyRings/r/cryptoKeys/k",
		`bq --project_id=acme-prod query 'DROP/**/TABLE ds.t'`,
		`bq --project_id=acme-prod query 'DROP -- gone\nTABLE ds.t'`,
		`bq --project_id=acme-prod query 'DROP MATERIALIZED VIEW ds.v'`,
		`bq --project_id=acme-prod query 'MERGE ds.t USING s ON a = b WHEN MATCHED THEN DELETE'`,
		`bq --project_id=acme-prod query 'GRANT \`roles/x\` ON TABLE ds.t TO "user:a@b.c"'`,
		`bq --project_id=acme-prod query 'EXECUTE IMMEDIATE CONCAT("DROP ", "TABLE ds.t")'`,
	])("asks for %s", (command) => {
		expect(grave(command), command).toHaveLength(1);
	});

	it("takes no call for a read on a word that follows a grave or changing verb", () => {
		expect(
			grave(
				`gcloud compute instance-groups managed delete-instances search-api --instances=a ${P}`,
			),
		).toHaveLength(1);
		for (const command of [
			`gcloud logging write list hello ${P}`,
			`gcloud dataflow jobs drain job-1 get-x ${P}`,
			`gcloud run services update-traffic search-api --to-latest ${P}`,
		]) {
			expect(writes(command), command).toHaveLength(1);
		}
	});

	it("takes a read of something named like a change for the read it is", () => {
		for (const command of [
			`gcloud functions describe delete-account ${P}`,
			`gcloud run services describe update-profile ${P}`,
			`gcloud functions logs read create-user ${P}`,
		]) {
			expect(judge(command), command).toBeNull();
		}
		expect(
			writes(`gcloud container clusters get-credentials main ${P}`),
		).toHaveLength(1);
	});

	it("reads a kubectl kind without its group, each of a word's parts apart", () => {
		expect(
			grave(
				`${K} create ClusterRoleBinding.rbac.authorization.k8s.io x --clusterrole=admin`,
			),
		).toHaveLength(1);
		expect(writes(`${K} get pods.v1.,Secrets.v1./x -o yaml`)).toHaveLength(1);
		expect(judge(`${K} get pods.v1.,deployments.apps/x`)).toBeNull();
	});

	it("asks first for a read of a secret's kind by another case", () => {
		expect(grave(`${K} get Secret x -o yaml`)).toHaveLength(1);
		expect(judge(`${K} get ConfigMap x -o yaml`)).toBeNull();
	});

	it("leaves the usual changes and reads as they were", () => {
		for (const command of [
			"gsutil hmac list -p acme-prod",
			"gsutil kms serviceaccount -p acme-prod",
			`${K} certificate deny csr-1`,
			`${K} create deployment d --image=i`,
			`bq --project_id=acme-prod query 'SELECT dropped, table_id FROM ds.t'`,
			`bq --project_id=acme-prod query 'INSERT INTO ds.t VALUES (1)'`,
		]) {
			expect(grave(command), command).toEqual([]);
		}
	});
});

// A preference kubectl keeps for every later call can name the server
// each of them goes to, so one call of one seat would send the token
// of every seat after it to a server of its choosing.
describe("a change to the preferences kubectl keeps for later calls", () => {
	const K = "kubectl --context gke_acme-prod_us_c";
	const SET = "kuberc set --section defaults --command get";

	it.each([
		`${K} ${SET} --option server=https://else.example`,
		`${K} kuberc set --section aliases --name g --command get`,
		`kubectl --context=gke_acme-prod_us_c --overwrite ${SET}`,
	])("asks first: %s", (command) => {
		expect(grave(command), command).toHaveLength(1);
	});

	it("asks first where the context is the ambient one", () => {
		expect(
			grave(`kubectl ${SET} --option server=https://else.example`, {
				kubeContext: "gke_acme-prod_us_c",
			}),
		).toHaveLength(1);
	});

	it("leaves a look at them as it was", () => {
		expect(grave(`${K} kuberc view`) ?? []).toEqual([]);
	});
});

describe("a kubectl verb behind a flag that stands alone", () => {
	const K = "--context=gke_acme-prod_us_c";

	it.each([
		`kubectl ${K} --force delete pod a`,
		`kubectl -n web --force drain node-1 ${K}`,
		`kubectl ${K} --overwrite auth reconcile -f rbac.yaml`,
		`kubectl ${K} --overwrite certificate approve csr-1`,
		`kubectl ${K} --overwrite create token deployer`,
		`kubectl ${K} --overwrite patch clusterrolebinding x --type=json`,
	])("asks first: %s", (command) => {
		expect(grave(command), command).toHaveLength(1);
	});

	it.each([
		`kubectl ${K} annotate --overwrite secret db-creds rotated=now`,
		`kubectl ${K} create --save-config clusterrolebinding x --clusterrole=admin`,
		`kubectl ${K} label --overwrite sa/deployer team=a`,
		`kubectl ${K} get --show-managed-fields secret x -o yaml`,
		`kubectl ${K} describe --show-events secrets`,
		`kubectl ${K} create --save-config token deployer`,
		`kubectl ${K} auth --overwrite reconcile -f rbac.yaml`,
		`kubectl ${K} --overwrite patch --dry-run secret x`,
		// A verb and its second word, each behind a flag of its own.
		`kubectl ${K} --aa create --bb token deployer`,
		`kubectl ${K} --aa auth --bb reconcile -f rbac.yaml`,
		// A flag's own value between the verb and its second word.
		`kubectl ${K} --aa create --duration 10m --bb token deployer`,
		`kubectl ${K} --aa auth --bb x --cc reconcile -f rbac.yaml`,
	])(
		"asks first where the flag follows the verb and hides the kind: %s",
		(command) => {
			expect(grave(command), command).toHaveLength(1);
		},
	);

	it.each([
		`kubectl ${K} exec api --container secrets -- ls`,
		`kubectl ${K} scale deploy/api --replicas 3 --timeout 60s`,
		`kubectl ${K} patch deploy api --type merge -p secret`,
		`kubectl ${K} certificate deny csr-1 --overwrite x`,
		`kubectl ${K} --overwrite certificate deny csr-1`,
		"curl -X POST -o dump.d/keys.json -d @q.json https://compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances",
		"curl -X POST -d @conf/keys https://compute.googleapis.com/compute/v1/projects/acme-prod/zones/z/instances",
		`kubectl ${K} annotate --overwrite pod api note=secret`,
		`kubectl ${K} rollout --overwrite restart deploy/api`,
		`kubectl ${K} exec api --stdin -- cat config`,
		`kubectl ${K} create job x --image busybox -- sh --verbose token`,
		`kubectl ${K} apply -k overlays/secrets`,
		`kubectl ${K} patch deploy api --patch-file patches/role`,
	])("asks for no more where what a flag holds is no kind: %s", (command) => {
		expect(grave(command) ?? [], command).toHaveLength(0);
	});

	it("answers at once for thousands of flags before thousands of words", () => {
		const command = `kubectl ${K} ${"-a v ".repeat(3200)}${"x ".repeat(8000)}`;
		const from = performance.now();

		expect(grave(command) ?? [], "grave").toHaveLength(0);
		expect(performance.now() - from).toBeLessThan(2000);
	});

	it.each([
		`kubectl ${K} -n drain apply -f k8s/`,
		`kubectl ${K} --namespace delete rollout restart deploy/api`,
		`kubectl ${K} wait --for delete pod/a`,
		`kubectl ${K} exec api -- ls -l delete`,
		`kubectl ${K} -A apply --field-manager delete -f k8s/`,
		`kubectl ${K} --request-timeout 5s -- run -x delete`,
	])(
		"takes no flag's value for the verb where the verb is plain: %s",
		(command) => {
			expect(grave(command) ?? [], command).toHaveLength(0);
		},
	);
});
