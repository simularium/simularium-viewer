// Cut a release of @aics/simularium-viewer.
//
//   pnpm release <patch|minor|major>
//
// Bumps the version in packages/viewer/package.json, regenerates CHANGELOG.md,
// then commits and tags (vX.Y.Z). Nothing is pushed. Pushing the tag is what
// triggers the publish job in .github/workflows/ci.yml.
//
// This replaces `npm version`, which only commits and tags when package.json
// is at the root of the git repository.

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const packageJsonPath = resolve(root, "packages/viewer/package.json");
const increments = ["major", "minor", "patch"];

const run = (command) => execSync(command, { cwd: root, stdio: "inherit" });
const capture = (command) =>
    execSync(command, { cwd: root, encoding: "utf8" }).trim();
const fail = (message) => {
    console.error(`release: ${message}`);
    process.exit(1);
};

const increment = process.argv[2];
if (!increments.includes(increment)) {
    fail(`usage: pnpm release <${increments.join("|")}>`);
}
if (capture("git status --porcelain") !== "") {
    fail("the working tree is not clean. Commit or stash your changes first.");
}

const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8"));
const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(packageJson.version);
if (!match) {
    fail(`cannot bump version "${packageJson.version}"; expected X.Y.Z`);
}
const parts = match.slice(1).map(Number);
const index = increments.indexOf(increment);
parts[index] += 1;
parts.fill(0, index + 1);
const version = parts.join(".");
const tag = `v${version}`;

if (capture(`git tag --list ${tag}`) !== "") {
    fail(`tag ${tag} already exists`);
}

packageJson.version = version;
writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 4) + "\n");

run("pnpm exec auto-changelog -p packages/viewer/package.json --tag-pattern v.+");
run("git add CHANGELOG.md packages/viewer/package.json");
run(`git commit -m ${version}`);
run(`git tag -a ${tag} -m ${version}`);

console.log(`\nCreated commit and tag ${tag}. To publish:`);
console.log("  git push origin main");
console.log(`  git push origin ${tag}`);
