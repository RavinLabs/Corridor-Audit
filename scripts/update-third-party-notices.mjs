import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageJson = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const packageLock = JSON.parse(await readFile(path.join(root, "package-lock.json"), "utf8"));
const noticePath = path.join(root, "THIRD_PARTY_NOTICES.md");

if (packageLock.lockfileVersion !== 3) {
	throw new Error(`Expected package-lock.json v3; found v${packageLock.lockfileVersion}.`);
}

// Two locked packages omit `license` from their package-lock entries. Exact-version
// npm registry metadata declares MIT for both; keep these overrides explicit.
const licenseOverrides = new Map([
	[
		"@ag-ui/core@0.0.53",
		{
			license: "MIT",
			url: "https://www.npmjs.com/package/%40ag-ui/core/v/0.0.53",
		},
	],
	[
		"format@0.2.2",
		{
			license: "MIT",
			url: "https://www.npmjs.com/package/format/v/0.2.2",
		},
	],
]);

const lockPackages = Object.entries(packageLock.packages ?? {}).filter(
	([lockPath, metadata]) => lockPath && metadata.version,
);

function nameFromLockPath(lockPath) {
	const marker = "node_modules/";
	const markerIndex = lockPath.lastIndexOf(marker);
	if (markerIndex < 0) throw new Error(`Cannot determine package name from lock path ${lockPath}.`);
	return lockPath.slice(markerIndex + marker.length);
}

const packages = lockPackages.map(([lockPath, metadata]) => {
	const name = nameFromLockPath(lockPath);
	const key = `${name}@${metadata.version}`;
	const override = licenseOverrides.get(key);
	const license = typeof metadata.license === "string" ? metadata.license.trim() : override?.license;
	if (!license) throw new Error(`No declared license metadata for ${key} (${lockPath}).`);
	return { name, version: metadata.version, license, lockPath, override };
});

function npmUrl(name) {
	return `https://www.npmjs.com/package/${name.replace(/^@/, "%40")}`;
}

function licenseUrl(identifier) {
	return `https://spdx.org/licenses/${encodeURIComponent(identifier)}.html`;
}

function renderLicense(expression) {
	return expression
		.split(/(\s+(?:AND|OR)\s+)/)
		.map((part) => {
			if (/^\s+(?:AND|OR)\s+$/.test(part)) return part;
			return `[${part}](${licenseUrl(part)})`;
		})
		.join("");
}

function wrapPackageNames(names, maxLength = 112) {
	const lines = [];
	let line = "";
	for (const name of names) {
		const token = `\`${name}\``;
		if (line && line.length + token.length + 2 > maxLength) {
			lines.push(line);
			line = token;
		} else {
			line = line ? `${line}, ${token}` : token;
		}
	}
	if (line) lines.push(line);
	return lines.join("\n");
}

const groups = new Map();
for (const entry of packages) {
	const group = groups.get(entry.license) ?? { placements: 0, artifacts: new Set() };
	group.placements += 1;
	group.artifacts.add(`${entry.name}@${entry.version}`);
	groups.set(entry.license, group);
}

const distinctArtifacts = new Set(packages.map((entry) => `${entry.name}@${entry.version}`));
const generatedDate = new Date().toISOString().slice(0, 10);
const lines = [
	"# Third-Party Notices & Licenses",
	"",
	"CorridorAudit is licensed under the [MIT License](./LICENSE). This file indexes the declared licenses of the npm packages locked for this repository and identifies public data and font sources used by the app.",
	"",
	`Generated from \`package-lock.json\` v${packageLock.lockfileVersion} on ${generatedDate}. The lockfile contains ${packages.length} package entries across ${distinctArtifacts.size} distinct package/version pairs, including runtime, development, optional, and platform-specific dependencies. Versions below are resolved versions, not semver ranges.`,
	"",
	"## Direct runtime dependencies",
	"",
	"| Package | Locked version | Declared license | Registry record |",
	"| :--- | :--- | :--- | :--- |",
];

for (const [name] of Object.entries(packageJson.dependencies ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
	const entry = packages.find((item) => item.name === name && item.lockPath === `node_modules/${name}`);
	if (!entry) throw new Error(`No top-level lockfile entry for direct dependency ${name}.`);
	lines.push(`| \`${name}\` | \`${entry.version}\` | ${renderLicense(entry.license)} | [npm](${npmUrl(name)}) |`);
}

lines.push("", "## Direct development and build dependencies", "");
lines.push("| Package | Locked version | Declared license | Registry record |", "| :--- | :--- | :--- | :--- |");
for (const [name] of Object.entries(packageJson.devDependencies ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
	const entry = packages.find((item) => item.name === name && item.lockPath === `node_modules/${name}`);
	if (!entry) throw new Error(`No top-level lockfile entry for direct development dependency ${name}.`);
	lines.push(`| \`${name}\` | \`${entry.version}\` | ${renderLicense(entry.license)} | [npm](${npmUrl(name)}) |`);
}

lines.push(
	"",
	"## Complete lockfile license index",
	"",
	"The following index includes direct and transitive packages, including optional packages for other operating systems. Each package/version pair appears once; the placement count includes duplicate lockfile paths when a package is resolved in more than one place.",
	"",
);

for (const [license, group] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
	const names = [...group.artifacts].sort((a, b) => a.localeCompare(b));
	lines.push(
		`### ${renderLicense(license)}`,
		"",
		`${names.length} distinct package/version pairs; ${group.placements} lockfile entries.`,
		"",
		wrapPackageNames(names),
		"",
	);
}

lines.push(
	"## License metadata notes",
	"",
	`The lockfile omits a license field for \`@ag-ui/core@0.0.53\` and \`format@0.2.2\`. Exact-version npm registry metadata declares MIT for both; the generated index uses those explicit overrides: [@ag-ui/core 0.0.53](${licenseOverrides.get("@ag-ui/core@0.0.53").url}) and [format 0.2.2](${licenseOverrides.get("format@0.2.2").url}). The generator fails if any other locked package has no license metadata or override.`,
	"",
	"License expressions are preserved as package metadata declares them. In particular, optional `sharp` platform packages include LGPL-3.0-or-later and combined Apache/LGPL expressions; the index includes those packages even when they are not installed on the current operating system.",
	"",
	"## Public reference data and fonts",
	"",
	"- The FX client calls Frankfurter's legacy v1 API at `api.frankfurter.app`. Frankfurter's software is [MIT licensed](https://frankfurter.dev/license/); this does not change the license or reuse terms of underlying provider data. The [ECB statistics reuse policy](https://www.ecb.europa.eu/stats/ecb_statistics/governance_and_quality_framework/html/usage_policy.en.html) permits reuse of published statistics when the source is cited and the statistics are not modified.",
	"- Inter and JetBrains Mono are loaded with `next/font/google`; their font license is [SIL Open Font License 1.1](https://scripts.sil.org/OFL).",
	"",
	"## License texts",
	"",
	"The inventory records the package-declared SPDX identifiers. Standard license texts are available from the linked SPDX pages above; package-specific copyright and NOTICE files remain governed by their upstream package distributions.",
	"",
	"To refresh this file after changing dependencies, run `npm run licenses:update`. Use `npm run licenses:check` in automation to verify that the checked-in index matches the lockfile.",
	"",
);

const generated = `${lines.join("\n").replace(/\n+$/, "")}\n`;
if (process.argv.includes("--check")) {
	const existing = await readFile(noticePath, "utf8").catch(() => "");
	if (existing !== generated) {
		console.error("THIRD_PARTY_NOTICES.md is out of date. Run npm run licenses:update.");
		process.exitCode = 1;
	} else {
		console.log(`License index is current (${packages.length} lockfile entries).`);
	}
} else {
	await writeFile(noticePath, generated, "utf8");
	console.log(`Updated THIRD_PARTY_NOTICES.md from ${packages.length} lockfile entries.`);
}
