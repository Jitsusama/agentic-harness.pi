/**
 * How the production cloud gate reads a wget call's words, held to
 * wget's own word on each option.
 *
 * The lists here are wget 1.25.0's answers and not the guard's lists
 * read back. Each name was asked alone with no address, so nothing
 * was sent: `wget --NAME` answers that it "requires an argument" for
 * an option that holds a word, that it is "ambiguous" for a start
 * several names share, that it is "unrecognized" for none, and
 * "missing URL" for one that stands alone, and `--no-NAME` the same
 * for one it turns. The names asked were every `--name` in `wget
 * --help`, every such string in the binary, and each start of
 * those. Each letter was asked the same way, and each setting as
 * `-e NAME=x`. What goes on the wire was read on loopback, by a
 * listener that keeps what came.
 */

import { describe, expect, it } from "vitest";
import {
	wgetUnread,
	wgetUnreadSaid,
} from "../../../../lib/core/internal/guardian/cloud-wget.ts";
import { judgeProductionCloud } from "../../../../lib/core/internal/guardian/production-cloud-gate.ts";

// Made-up projects: which projects are production is the person's to
// say, in their own settings, never in this package.
const PROJECTS = [
	{ id: "acme-prod", number: "111122223333" },
	{ id: "acme-payments", number: "444455556666" },
];
const EVERY = ["acme-prod", "acme-payments"];

const judge = (command: string) =>
	judgeProductionCloud(command, { projects: PROJECTS });

const CRM = "https://cloudresourcemanager.googleapis.com";
const project = `${CRM}/v3/projects/acme-prod`;

/** The long options wget 1.25.0 says hold a word: 82. */
const HOLDS = (
	("accept accept-regex append-output base bind-address " +
		"body-data body-file ca-certificate ca-directory " +
		"certificate certificate-type ciphers compression " +
		"config connect-timeout crl-file cut-dirs " +
		"default-page directory-prefix dns-timeout domains " +
		"dot-style egd-file exclude-directories " +
		"exclude-domains execute follow-tags ftp-password " +
		"ftp-user header hsts-file http-passwd http-password " +
		"http-user ignore-tags include-directories input-file " +
		"level limit-rate load-cookies local-encoding " +
		"max-redirect method no output-document output-file " +
		"password pinnedpubkey post-data post-file " +
		"prefer-family private-key private-key-type progress " +
		"proxy-passwd proxy-password proxy-user quota " +
		"random-file read-timeout referer regex-type reject " +
		"reject-regex rejected-log remote-encoding " +
		"retry-on-http-error save-cookies secure-protocol " +
		"start-pos timeout tries use-askpass user user-agent " +
		"wait waitretry warc-dedup warc-file warc-header " +
		"warc-max-size warc-tempdir") as string
).split(" ");

/** The long options wget 1.25.0 says stand alone: 101. */
const ALONE = (
	("adjust-extension ask-password auth-no-challenge " +
		"background backup-converted backups cache " +
		"check-certificate clobber content-disposition " +
		"content-on-error continue convert-file-only " +
		"convert-links cookies debug delete-after directories " +
		"dns-cache dont-remove-listing follow-ftp " +
		"force-directories force-html " +
		"ftps-clear-data-connection ftps-fallback-to-ftp " +
		"ftps-implicit ftps-resume-ssl glob help " +
		"host-directories hsts html-extension htmlify " +
		"http-keep-alive https-only if-modified-since " +
		"ignore-case ignore-length inet4-only inet6-only iri " +
		"keep-badhash keep-session-cookies mirror netrc " +
		"no-cache no-check-certificate no-clobber no-config " +
		"no-cookies no-directories no-dns-cache no-glob " +
		"no-host-directories no-hsts no-http-keep-alive " +
		"no-if-modified-since no-iri no-netrc no-parent " +
		"no-passive-ftp no-proxy no-remove-listing " +
		"no-use-server-timestamps no-verbose " +
		"no-warc-compression no-warc-digests no-warc-keep-log " +
		"page-requisites parent passive-ftp " +
		"preserve-permissions protocol-directories proxy " +
		"quiet random-wait recursive relative remove-listing " +
		"report-speed restrict-file-names retr-symlinks " +
		"retry-connrefused retry-on-host-error save-headers " +
		"server-response show-progress span-hosts spider " +
		"strict-comments timestamping trust-server-names " +
		"unlink use-server-timestamps verbose version " +
		"warc-cdx warc-compression warc-digests warc-keep-log " +
		"xattr") as string
).split(" ");

/** Those of `ALONE` wget 1.25.0 takes with `no-` before them: 78. */
const TURNED = (
	("adjust-extension ask-password auth-no-challenge " +
		"background backup-converted backups cache " +
		"check-certificate clobber content-disposition " +
		"content-on-error continue convert-file-only " +
		"convert-links cookies debug delete-after directories " +
		"dns-cache follow-ftp force-directories force-html " +
		"ftps-clear-data-connection ftps-fallback-to-ftp " +
		"ftps-implicit ftps-resume-ssl glob host-directories " +
		"hsts html-extension htmlify http-keep-alive " +
		"https-only if-modified-since ignore-case " +
		"ignore-length inet4-only inet6-only iri keep-badhash " +
		"keep-session-cookies mirror netrc no-clobber " +
		"no-config no-parent page-requisites parent " +
		"passive-ftp preserve-permissions " +
		"protocol-directories proxy quiet random-wait " +
		"recursive relative remove-listing report-speed " +
		"restrict-file-names retr-symlinks retry-connrefused " +
		"retry-on-host-error save-headers server-response " +
		"show-progress span-hosts spider strict-comments " +
		"timestamping trust-server-names unlink " +
		"use-server-timestamps verbose warc-cdx " +
		"warc-compression warc-digests warc-keep-log xattr") as string
).split(" ");

/** The letters wget 1.25.0 says hold a word, stand alone, and are no option. */
const SHORT_HOLDS = "ABDIOPQRTUXYaeilnotw";
const SHORT_ALONE = "EFHKLNSVbcdhkmpqrvx46";
const SHORT_NONE = "CGJMWZfgjsuyz01235789#?:";

/** The settings wget 1.25.0 runs by `-e`: 167. */
const SETTINGS = (
	("accept acceptregex addhostdir adjustextension " +
		"alwaysrest askpassword authnochallenge background " +
		"backupconverted backups base bindaddress bodydata " +
		"bodyfile cacertificate cache cadirectory certificate " +
		"certificatetype checkcertificate chooseconfig " +
		"ciphers compression connecttimeout " +
		"contentdisposition contentonerror continue " +
		"convertfileonly convertlinks cookies crlfile cutdirs " +
		"debug defaultpage deleteafter dirprefix dirstruct " +
		"dnscache dnstimeout domains dotbytes dotsinline " +
		"dotspacing dotstyle egdfile excludedirectories " +
		"excludedomains followftp followtags forcehtml " +
		"ftppasswd ftppassword ftpproxy " +
		"ftpscleardataconnection ftpsfallbacktoftp " +
		"ftpsimplicit ftpsresumessl ftpuser glob header hsts " +
		"hstsfile htmlextension htmlify httpkeepalive " +
		"httppasswd httppassword httpproxy httpsonly " +
		"httpsproxy httpuser ifmodifiedsince ignorecase " +
		"ignorelength ignoretags includedirectories inet4only " +
		"inet6only input iri keepbadhash keepsessioncookies " +
		"limitrate loadcookies localencoding logfile login " +
		"maxredirect method mirror netrc noclobber noconfig " +
		"noparent noproxy numtries outputdocument " +
		"pagerequisites passiveftp password pinnedpubkey " +
		"postdata postfile preferfamily preservepermissions " +
		"privatekey privatekeytype progress " +
		"protocoldirectories proxypasswd proxypassword " +
		"proxyuser quiet quota randomfile randomwait " +
		"readtimeout reclevel recursive referer regextype " +
		"reject rejectedlog rejectregex relativeonly " +
		"remoteencoding removelisting reportspeed " +
		"restrictfilenames retrsymlinks retryconnrefused " +
		"retryonhosterror retryonhttperror robots savecookies " +
		"saveheaders secureprotocol serverresponse " +
		"showalldnsentries showprogress spanhosts spider " +
		"startpos strictcomments timeout timestamping tries " +
		"trustservernames unlink useaskpass useproxy user " +
		"useragent useservertimestamps verbose wait waitretry " +
		"warccdx warccdxdedup warccompression warcdigests " +
		"warcfile warcheader warckeeplog warcmaxsize " +
		"warctempdir xattr") as string
).split(" ");

/** Each start of a name that wget 1.25.0 refuses as ambiguous: 273. */
const AMBIGUOUS = new Set(
	(
		("a ac acc acce accep b ba bo bod body body- c ca ca- " +
			"ce cer cert certi certif certifi certific certifica " +
			"certificat co con d de di dir dire direc direct " +
			"directo director dn dns dns- do e ex exc excl exclu " +
			"exclud exclude exclude- exclude-d f fo fol foll " +
			"follo follow follow- ft ftp ftp- h he hs hst ht htt " +
			"http http- http-p http-pa http-pas http-pass " +
			"http-passw i ig ign igno ignor ignore ignore- in l " +
			"lo m n o ou out outp outpu output output- p pa pas " +
			"pass po pos post post- pr pre pri priv priva privat " +
			"private private- private-k private-ke pro prox " +
			"proxy- proxy-p proxy-pa proxy-pas proxy-pass " +
			"proxy-passw q qu r ra ran rand rando random random- " +
			"re rej reje rejec rem remo ret retr retry retry- " +
			"retry-o retry-on retry-on- retry-on-h s sa sav save " +
			"save- se st t ti tim time tr u us use use- w wa wai " +
			"war warc warc- warc-d bac back backu backup cont " +
			"conte conten content content- conv conve conver " +
			"convert convert- for forc force force- ftps ftps- " +
			"htm html ine inet k ke kee keep keep- no- no-c no-co " +
			"no-con no-d no-h no-ht no-htt no-http no-i no-n no-p " +
			"no-pa no-pr no-pro no-r no-re no-u no-w no-wa no-war " +
			"no-warc no-warc- no-warc-c sp v ve ver warc-c no-a " +
			"no-b no-ba no-bac no-back no-backu no-backup no-cont " +
			"no-conte no-conten no-content no-content- no-conv " +
			"no-conve no-conver no-convert no-convert- no-de no-f " +
			"no-fo no-for no-forc no-force no-force- no-ft no-ftp " +
			"no-ftps no-ftps- no-htm no-html no-ig no-ign no-igno " +
			"no-ignor no-ignore no-ignore- no-in no-ine no-inet " +
			"no-k no-ke no-kee no-keep no-keep- no-no no-no- " +
			"no-no-c no-ret no-retr no-retry no-retry- no-s no-sp " +
			"no-t") as string
	).split(" "),
);

/** How many starts wget 1.25.0 took for an option that holds a word, and for one that stands alone. */
const CUT_HOLDS = 416;
const CUT_ALONE = 1185;

/** The options and the settings by which the reading heeds a method, a body or a file. */
const HEEDED = [
	"method post-data post-file body-data body-file execute config input-file",
	"method postdata postfile bodydata bodyfile chooseconfig input",
].map((names) => names.split(" "));
const [HEEDED_OPTIONS = [], HEEDED_SETTINGS = []] = HEEDED;

// After the option stand `--post-data=x` and a production project's
// address. Where the option holds a word it takes the body's option
// for that word, and the call reads; where it stands alone the body
// goes as a POST.
const past = (option: string) => `wget ${option} --post-data=x ${project}`;

describe("an option wget 1.25 says holds a word", () => {
	it("is one of 82 here, and a letter of 20, as wget answered", () => {
		expect([new Set(HOLDS).size, new Set(SHORT_HOLDS).size]).toEqual([82, 20]);
	});

	it.each(HOLDS.filter((name) => !HEEDED_OPTIONS.includes(name)))(
		"takes the word after --%s, so a body's option past it is no option",
		(name) => {
			expect(judge(past(`--${name}`))).toBeNull();
			expect(wgetUnread([`--${name}`, "--bogus", project])).toBeUndefined();
		},
	);

	// Each of these the reading heeds: the word after it is a method,
	// a body, a line of settings or a file's name.
	it.each(HEEDED_OPTIONS)("heeds the word after --%s", (name) => {
		expect(judge(past(`--${name}`))?.projects).toEqual(["acme-prod"]);
	});

	it.each([...SHORT_HOLDS].filter((letter) => !"ei".includes(letter)))(
		"takes the word after -%s",
		(letter) => {
			expect(judge(past(`-${letter}`))).toBeNull();
			expect(wgetUnread([`-q${letter}`, "--bogus", project])).toBeUndefined();
		},
	);

	it("takes the rest of a run of letters for the word", () => {
		expect(judge(`wget -qO- ${project}`)).toBeNull();
		expect(judge(`wget -qOe --post-data=x ${project}`)?.projects).toEqual([
			"acme-prod",
		]);
	});
});

describe("an option wget 1.25 says stands alone", () => {
	it("is one of 101 here, 78 turned by `no-`, and a letter of 21, as wget answered", () => {
		expect([
			new Set(ALONE).size,
			TURNED.filter((name) => ALONE.includes(name)).length,
			new Set(SHORT_ALONE).size,
		]).toEqual([101, 78, 21]);
	});

	it.each(ALONE)("leaves the word after --%s to be read as its own", (name) => {
		expect(judge(past(`--${name}`))?.projects).toEqual(["acme-prod"]);
		expect(wgetUnread([`--${name}`, project])).toBeUndefined();
	});

	it.each([...SHORT_ALONE])(
		"leaves the word after -%s to be read as its own",
		(letter) => {
			expect(judge(past(`-${letter}`))?.projects).toEqual(["acme-prod"]);
			expect(wgetUnread([`-${letter}`, project])).toBeUndefined();
		},
	);

	it.each(TURNED)("stands alone as --no-%s too", (name) => {
		expect(judge(past(`--no-${name}`))?.projects).toEqual(["acme-prod"]);
		expect(wgetUnread([`--no-${name}`, project])).toBeUndefined();
	});

	// wget takes `=on` and `=off` after one, and no word after it.
	it("takes an `=` and what follows it", () => {
		expect(judge(past("--quiet=on"))?.projects).toEqual(["acme-prod"]);
		expect(wgetUnread(["--no-verbose=off", project])).toBeUndefined();
	});

	it.each(ALONE.filter((name) => !TURNED.includes(name)))(
		"isn't read where it is said --no-%s, which wget refuses",
		(name) => {
			expect(wgetUnread([`--no-${name}`, project])).toBe(`--no-${name}`);
			expect(judge(past(`--no-${name}`))?.grave).toHaveLength(1);
		},
	);
});

// wget takes a name cut short where it opens one name alone, as
// getopt does, so the guard reads each start as wget took it.
describe("an option of wget 1.25's cut short", () => {
	const whole = new Set([
		...HOLDS,
		...ALONE,
		...TURNED.map((name) => `no-${name}`),
	]);
	const cuts = [
		...new Set(
			[...whole].flatMap((name) =>
				Array.from({ length: name.length - 1 }, (_, at) =>
					name.slice(0, at + 1),
				),
			),
		),
	].filter((cut) => !whole.has(cut));
	const taken = cuts.filter((cut) => !AMBIGUOUS.has(cut));
	// A start taken for a holder takes the next word, which is then no
	// option of its own.
	const holds = (cut: string) =>
		wgetUnread([`--${cut}`, "--bogus", project]) !== "--bogus";

	it("is one of 1874 starts, 273 of them ambiguous, as wget answered", () => {
		expect([
			cuts.length,
			cuts.filter((cut) => AMBIGUOUS.has(cut)).length,
		]).toEqual([1874, 273]);
	});

	it("isn't read where several names open with it", () => {
		expect(
			[...AMBIGUOUS].filter(
				(cut) => wgetUnread([`--${cut}`, project]) !== `--${cut}`,
			),
		).toEqual([]);
	});

	it("is read as the one name it opens: a holder takes the next word", () => {
		expect([
			taken.filter(holds).length,
			taken.filter((cut) => !holds(cut)).length,
		]).toEqual([CUT_HOLDS, CUT_ALONE]);
	});

	// Each sent what its whole name sends (measured on loopback).
	it.each([
		["--me=DELETE", 1],
		["--metho=DELETE", 1],
		["--exe=method=DELETE", 1],
		["--post-d=x", 0],
		["--post-f=body.json", 0],
		["--body-d=x", 0],
	])("sends a change by %s", (option, grave) => {
		const judged = judge(`wget ${option} ${project}`);
		expect(judged?.projects).toEqual(["acme-prod"]);
		expect(judged?.grave).toHaveLength(grave);
	});

	it.each(["--conf=/tmp/rc", "--inp=urls.txt"])(
		"reads a file by %s, so the call isn't read",
		(option) => {
			expect(judge(`wget ${option} ${project}`)?.grave).toHaveLength(1);
		},
	);

	it("names a host by a header cut short", () => {
		expect(
			judge(
				`wget --meth=DELETE '--hea=Host: cloudresourcemanager.googleapis.com' https://10.0.0.1/v3/folders/5`,
			)?.projects,
		).toEqual(EVERY);
	});
});

describe("a letter wget 1.25 has no option for", () => {
	// Said by itself only where it is a letter or a digit: what is
	// said stands in the guard's own voice where a person reads it.
	it.each([...SHORT_NONE])("isn't read: -%s", (letter) => {
		const said = /[a-z0-9]/i.test(letter) ? `-${letter}` : "-";
		expect(wgetUnread([`-${letter}`, project])).toBe(said);
		expect(wgetUnread([`-q${letter}`, project])).toBe(said);
	});

	it("holds the call as a grave change where it names production", () => {
		expect(judge(`wget -Z ${project}`)?.grave).toHaveLength(1);
		expect(judge("wget -Z https://example.com/list")).toBeNull();
	});
});

// `-e` runs a line of wget's settings, where a method, a body or a
// header goes by another name.
describe("a setting wget 1.25 runs by `-e`", () => {
	it("is one of 167 here, as wget answered", () => {
		expect(new Set(SETTINGS).size).toBe(167);
	});

	it.each(SETTINGS.filter((name) => !HEEDED_SETTINGS.includes(name)))(
		"is read: %s",
		(name) => {
			expect(wgetUnread(["-e", `${name}=x`, project])).toBeUndefined();
			expect(judge(`wget -e ${name}=x ${project}`)).toBeNull();
		},
	);

	it.each(HEEDED_SETTINGS)("is heeded: %s", (name) => {
		expect(judge(`wget -e ${name}=x ${project}`)?.projects).toEqual([
			"acme-prod",
		]);
	});

	// wget reads a name in any case, with each `-` and `_` dropped,
	// and blanks round the name and round what it is set to.
	it.each([
		"-e method=DELETE",
		"-e METHOD=DELETE",
		"-e me_thod=delete",
		"-e m-e-t-h-o-d=DELETE",
		"-e ' method = DELETE '",
		"-emethod=DELETE",
		"-qe method=DELETE",
		"--execute method=DELETE",
		"--execute=method=DELETE",
	])("sends a DELETE by `%s`", (option) => {
		expect(judge(`wget ${option} ${project}`)?.grave).toHaveLength(1);
	});

	it.each(["-e postdata=x", "-e Post_File=body.json", "-e body-data=x"])(
		"sends a body by `%s`",
		(option) => {
			expect(judge(`wget ${option} ${project}`)?.projects).toEqual([
				"acme-prod",
			]);
		},
	);

	it("names a host by a header it sets", () => {
		expect(
			judge(
				`wget -e method=DELETE -e 'header=Host: cloudresourcemanager.googleapis.com' https://10.0.0.1/v3/folders/5`,
			)?.projects,
		).toEqual(EVERY);
	});

	// wget refuses each: a name cut short, one it doesn't have, and a
	// line with no `=`.
	it.each(["meth=DELETE", "bogus=1", "method", "=DELETE"])(
		"isn't read where the line is `%s`",
		(line) => {
			expect(wgetUnread(["-e", line, project])).toBe("-e");
			expect(judge(`wget -e ${line} ${project}`)?.grave).toHaveLength(1);
		},
	);

	it.each(["-e input=urls.txt", "-e chooseconfig=/tmp/rc", "-i urls.txt"])(
		"isn't read where `%s` names a file wget reads on from",
		(option) => {
			expect(judge(`wget ${option} ${project}`)?.grave).toHaveLength(1);
		},
	);
});

describe("a wget call's method", () => {
	it("is a read with none said, or a GET or a HEAD in any case", () => {
		expect(judge(`wget ${project}`)).toBeNull();
		expect(judge(`wget --method=get ${project}`)).toBeNull();
		expect(judge(`wget --method HEAD ${project}`)).toBeNull();
	});

	// wget sends a method in capitals.
	it("is a DELETE however its letters stand", () => {
		expect(judge(`wget --method=delete ${project}`)?.grave).toHaveLength(1);
	});

	// wget sends the last said. Which is last of a setting and an
	// option isn't worth the telling, so the one that changes most
	// is held.
	it("is the one that may change most, of several said", () => {
		expect(
			judge(`wget --method=DELETE --method=GET ${project}`)?.grave,
		).toHaveLength(1);
		expect(
			judge(`wget -e method=GET --method=DELETE ${project}`)?.grave,
		).toHaveLength(1);
		expect(
			judge(`wget --method=POST --method=GET ${project}`)?.projects,
		).toEqual(["acme-prod"]);
	});

	it("is a POST where a body is posted with none said", () => {
		expect(judge(`wget --post-data=x ${project}`)?.grave).toHaveLength(0);
		expect(judge(`wget --post-file=f ${project}`)?.grave).toHaveLength(0);
	});

	it("is no option's past `--`, where each word is an address", () => {
		expect(judge(`wget -- --method=DELETE ${project}`)).toBeNull();
		expect(judge(`wget --method=DELETE -- ${project}`)?.grave).toHaveLength(1);
	});

	it("is a change where a header overrides it", () => {
		expect(
			judge(`wget --header 'X-HTTP-Method-Override: DELETE' ${project}`)?.grave,
		).toHaveLength(1);
	});
});

// wget 1.25 sent each of these as written: a referrer's second line
// as a header of its own, a method's as the next request's first
// line, and a bare carriage return in a header or an agent. A
// header's or an agent's line feed it refuses, and such a call is
// held all the same.
describe("a line's end in a word wget puts in a request's head", () => {
	it.each([
		`wget --referer=$'a\\r\\nX: y' ${project}`,
		`wget --referer $'a\\nX: y' ${project}`,
		`wget --ref=$'a\\rb' ${project}`,
		`wget --method=$'GET /x HTTP/1.1\\r\\nX:' ${project}`,
		`wget --header=$'X: a\\rb' ${project}`,
		`wget --header $'X: a\\nb' ${project}`,
		`wget --user-agent=$'a\\rb' ${project}`,
		`wget -U $'a\\rb' ${project}`,
		`wget -qU$'a\\rb' ${project}`,
		`wget -e $'referer=a\\nb' ${project}`,
		`wget -e $'method=GET\\nX' ${project}`,
		`wget -e $'header=X: a\\rb' ${project}`,
		`wget -e $'useragent=a\\rb' ${project}`,
		// Past the `=` of an option wget 1.25 doesn't have, which
		// another wget may take for one that goes in the head.
		`wget --bogus=$'a\\rb' ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it("is held to the project the command names at another host", () => {
		expect(
			judge("wget --referer=$'a\\r\\nX: y' https://example.com/acme-prod")
				?.projects,
		).toEqual(["acme-prod"]);
		expect(
			judge("wget --referer=$'a\\r\\nX: y' https://example.com/list"),
		).toBeNull();
	});

	// The second request says its own host, so one of Google's past
	// the line's end is held as an address of Google's is.
	it("is held to every project where Google's host is said past the line's end", () => {
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost: compute.googleapis.com' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost:\\tcompute.googleapis.com\\r\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget -e $'referer=a\\nHost:\\tcompute.googleapis.com\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
	});

	it("is held so where no blank stands past `Host:`", () => {
		expect(
			judge(
				"wget --referer=$'a\\r\\nHost:gcr.io\\r\\nY: b' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		expect(
			judge(
				"wget --referer=$'a\\r\\nhOST:compute.googleapis.com' https://10.0.0.1/acme-prod",
			)?.projects,
		).toEqual(EVERY);
		// A name that only ends so is no `Host`: the project the
		// address names is all it is held to.
		expect(
			judge("wget --referer=$'a\\r\\nGhost:gcr.io' https://10.0.0.1/acme-prod")
				?.projects,
		).toEqual(["acme-prod"]);
	});

	it("reads no piece of a word where none may ride", () => {
		expect(
			judge(
				"wget --post-data=x --header 'X-Note: storage.googleapis.com is down' https://example.com/acme-prod",
			)?.projects,
		).toEqual(["acme-prod"]);
	});

	// wget 1.25 sent an address's as `%0A` and `%0D`, and the rest
	// go in no request's head.
	it.each([
		`wget $'${project}\\nx'`,
		`wget $'${project}?a=1\\r\\nHost: h'`,
		`wget -O $'a\\nb' ${project}`,
		`wget --output-document=$'a\\nb' ${project}`,
		`wget --http-user=$'a\\nb' ${project}`,
	])("is none in a word wget keeps from the head: %s", (command) => {
		expect(judge(command)).toBeNull();
	});

	// One word is one setting, however many lines it holds: wget
	// 1.25 refused this one, and ran no method of it.
	it("is none in what a setting that is no word of the head is set to", () => {
		expect(
			wgetUnread(["-e", "quiet=on\nmethod=DELETE", project]),
		).toBeUndefined();
	});
});

// wget 1.25 sent `--method 'GET /other?'` as `GET /OTHER? /p
// HTTP/1.1`: what follows the blank is the path.
describe("a blank in a wget call's method", () => {
	it.each([
		`wget --method='GET /other?' ${project}`,
		`wget --method $'GET\\t/other?' ${project}`,
		`wget -e 'method=GET /other?' ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it("is none in a method of letters, digits and dashes", () => {
		expect(judge(`wget --method=M-SEARCH ${project}`)?.projects).toEqual([
			"acme-prod",
		]);
	});
});

// wget 1.25 sent `Content-Length: 0`, or an empty one, in place of
// its own count with the whole body after it, which a server reads
// as the next request; and any `Transfer-Encoding` beside its own
// count with the body as it is.
describe("a body's length or coding said beside a wget call's body", () => {
	it.each([
		`wget --header='Content-Length: 0' --post-data=x ${project}`,
		`wget --post-data=x --header 'content-length:0' ${project}`,
		`wget --header='Content-Length:' --post-file=f ${project}`,
		`wget --header=' Content-Length : 0' --post-data=x ${project}`,
		`wget --method=PUT --header='Content-Length: 0' --body-data=x ${project}`,
		`wget --method=PUT --hea='Content-Length: 0' --body-file=f ${project}`,
		`wget --header='Transfer-Encoding: chunked' --post-data=x ${project}`,
		`wget --header='transfer-encoding:gzip' --post-data=x ${project}`,
		`wget -e 'header=Content-Length: 0' --post-data=x ${project}`,
		`wget --header='Content-Length: 0' -e postdata=x ${project}`,
		// The shell fills the opening with nothing, and wget gets the rest.
		`wget --header="\${e}Content-Length: 0" --post-data=x ${project}`,
		`wget --header="$e""Content-Length: 0" --post-data=x ${project}`,
		`wget --header=" \${a}$b Transfer-Encoding: gzip" --post-data=x ${project}`,
	])("is held to every project at a host of Google's: %s", (command) => {
		const judged = judge(command);
		expect(judged?.projects).toEqual(EVERY);
		// One reading or two: a shell that isn't bash reads `$'` its own way.
		expect(judged?.grave).not.toHaveLength(0);
	});

	it("is none where no body is sent, or the header only opens so", () => {
		expect(judge(`wget --header='Content-Length: 0' ${project}`)).toBeNull();
		expect(
			judge(`wget --header='Content-Length-Hint: 0' --post-data=x ${project}`)
				?.grave,
		).toHaveLength(0);
		expect(
			judge(`wget --header='X: Content-Length: 0' --post-data=x ${project}`)
				?.grave,
		).toHaveLength(0);
	});
});

describe("what is said of a wget call that isn't read for sure", () => {
	it.each([
		[
			["--bogus", project],
			"gives wget a word opening --bogus that is no one option of wget 1.25's",
		],
		[
			["--pro", project],
			"gives wget a word opening --pro that is no one option of wget 1.25's",
		],
		[
			["-qZ", project],
			"gives wget a word opening -Z that is no one option of wget 1.25's",
		],
		// A word run on to an option that holds one is never said, nor
		// one that would draw where the person reads it.
		[
			["--passwordhunter2", project],
			"gives wget a word opening --password that is no one option of wget 1.25's",
		],
		[
			["--Passwordhunter2", project],
			"gives wget a word opening --Password that is no one option of wget 1.25's",
		],
		[
			["--no-passwordhunter2", project],
			"gives wget a word opening --no-password that is no one option of wget 1.25's",
		],
		[
			["--nohunter2", project],
			"gives wget a word opening --no that is no one option of wget 1.25's",
		],
		[
			["--x**Safe:a-read**", project],
			"gives wget a word opening --x that is no one option of wget 1.25's",
		],
		[
			["-q\u202e", project],
			"gives wget a word opening - that is no one option of wget 1.25's",
		],
		[
			[`--${"x".repeat(60)}`, project],
			`gives wget a word opening --${"x".repeat(39)} that is no one option of wget 1.25's`,
		],
		[
			["-e", "bogus=1", project],
			"has wget run a line (-e) that is no setting of wget 1.25's",
		],
		[
			["--exec=bogus=1", project],
			"has wget run a line (--exec) that is no setting of wget 1.25's",
		],
		[
			["--input-file", "urls.txt"],
			"has wget take its options or addresses from a file (--input-file)",
		],
		[
			["-i", "urls.txt"],
			"has wget take its options or addresses from a file (-i)",
		],
		[
			["-e", "input=urls.txt"],
			"has wget take its options or addresses from a file (-e)",
		],
		[
			["--referer=a\r\nX: y", project],
			"gives wget a line's end in what --referer holds",
		],
		[["-U", "a\rb", project], "gives wget a line's end in what -U holds"],
		[
			["--method", "GET /other?", project],
			"gives wget a blank in a method (--method), which wget sends as written",
		],
		[
			["--header=Content-Length: 0", "--post-data=x", project],
			"gives wget a body's length or coding (--header) beside the body",
		],
	])("says of %j that its command %s", (words, said) => {
		expect(wgetUnreadSaid(words)).toBe(said);
	});

	it("is nothing where each word is read", () => {
		expect(
			wgetUnreadSaid(["-qO-", "--method=DELETE", project]),
		).toBeUndefined();
	});

	it("is the first such word's", () => {
		expect(wgetUnreadSaid(["--bogus", "-i", "urls.txt"])).toBe(
			"gives wget a word opening --bogus that is no one option of wget 1.25's",
		);
		// A line's end before a length: the line's end is said.
		expect(
			wgetUnreadSaid([
				"--header=Content-Length: 0",
				"--referer=a\nb",
				"--post-data=x",
			]),
		).toBe("gives wget a line's end in what --referer holds");
	});

	// A value run on to an option may be a password, and an address
	// may hold a name to sign in by.
	it("never says what an option holds, nor more than forty of its letters", () => {
		expect(wgetUnread(["--bogus=hunter2", project])).toBe("--bogus");
		expect(wgetUnread([`--${"x".repeat(60)}`, project])).toBe(
			`--${"x".repeat(39)}`,
		);
		expect(
			wgetUnreadSaid(["--bogus", "https://joel:hunter2@example.com/acme-prod"]),
		).not.toContain("hunter2");
	});
});
