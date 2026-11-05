import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { bold, cyan, dim, done, fail, info, step, warn } from "./log.js";
import { DEFAULT_APP_NAME, resolveNames } from "./naming.js";
import {
  applyIdentity,
  isEmptyDir,
  seedEnvFile,
  seedExpoEnvTypes,
  setupGitCrypt,
} from "./scaffold.js";
import {
  DEFAULT_TEMPLATE,
  fetchTemplate,
  resolveTemplate,
} from "./template.js";

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

const readVersion = () =>
  JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, "package.json"), "utf8"))
    .version;

const HELP = `
${bold("create-expo-app")} — scaffold an Expo app from the VLFA template

${bold("Usage")}
  npx @pj21/create-expo-app [app name] [options]

${bold("Examples")}
  npx @pj21/create-expo-app                     ${dim(`→ "${DEFAULT_APP_NAME}" in ./my-app`)}
  npx @pj21/create-expo-app "Order Tracker"     ${dim("→ ./order-tracker")}
  npx @pj21/create-expo-app "Souq" --bundle-id com.acme.souq

${bold("Options")}
  --bundle-id <id>   iOS bundle id and Android package  ${dim("(default com.pj21.<scheme>)")}
  --dir <path>       Directory to create                ${dim("(default the slug)")}
  --template <spec>  Repo, git URL, or local path       ${dim(`(default ${DEFAULT_TEMPLATE})`)}
  --ref <branch>     Template branch or tag             ${dim("(default the repo's default branch)")}
  --no-install       Skip npm install
  --no-git           Skip git init (and git-crypt)
  -h, --help         Show this
  -v, --version      Show the CLI version

${bold("Template")}
  Fetched from its own repository, so the template and this CLI stay separate
  projects. Override per run, or set ${cyan("CREATE_EXPO_APP_TEMPLATE")}.

  --template pooyaj21/expo-template#next
  --template ../expo-template          ${dim("(local checkout, for template work)")}
`;

const run = (command, args, cwd) => {
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: false,
  });
  return result.status === 0;
};

export const main = (argv) => {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        "bundle-id": { type: "string" },
        dir: { type: "string" },
        template: { type: "string" },
        ref: { type: "string" },
        // parseArgs has no negation, so the "--no-x" flags are declared as
        // themselves and inverted below.
        "no-install": { type: "boolean", default: false },
        "no-git": { type: "boolean", default: false },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
      },
    });
  } catch (error) {
    fail(error.message, "Run with --help to see the available options.");
    return;
  }

  const { values, positionals } = parsed;
  const shouldInstall = !values["no-install"];
  const shouldInitGit = !values["no-git"];

  if (values.help) {
    console.log(HELP);
    return;
  }
  if (values.version) {
    console.log(readVersion());
    return;
  }

  // Everything left over is the app name, so `create-expo-app Order Tracker`
  // works without quotes as well as with them.
  const displayName = positionals.join(" ").trim() || DEFAULT_APP_NAME;

  let names;
  try {
    names = resolveNames({
      displayName,
      bundleId: values["bundle-id"],
      directory: values.dir,
    });
  } catch (error) {
    fail(error.message);
    return;
  }

  let template;
  try {
    template = resolveTemplate(
      values.template ??
        process.env.CREATE_EXPO_APP_TEMPLATE ??
        DEFAULT_TEMPLATE,
      values.ref,
    );
  } catch (error) {
    fail(error.message);
    return;
  }

  const targetDir = path.resolve(process.cwd(), names.directory);

  // Caught here rather than 20 minutes into an iOS build: Xcode and CocoaPods
  // run build phases through an unquoted shell, so a space anywhere in the
  // absolute path truncates it. expo-constants' "Generate app.config" phase
  // fails with `No such file or directory: /Users/you/My` and nothing points at
  // the real cause. The directory this CLI picks never has one — an ancestor
  // usually does.
  if (/\s/.test(targetDir)) {
    fail(
      `The project path contains a space:\n  ${targetDir}`,
      "iOS builds fail on paths with spaces. Move somewhere without one, or pass --dir <path>.",
    );
    return;
  }

  if (!isEmptyDir(targetDir)) {
    fail(
      `${names.directory} already exists and is not empty.`,
      "Choose another name, or pass --dir <path>.",
    );
    return;
  }

  console.log("");
  step(`Creating ${bold(names.displayName)} in ${cyan(names.directory)}`);
  info(`slug       ${names.slug}`);
  info(`scheme     ${names.scheme}://`);
  info(`bundle id  ${names.bundleId}`);
  info(`template   ${template.label}`);
  console.log("");

  step(
    template.kind === "git"
      ? "Fetching the template"
      : "Copying the local template",
  );
  try {
    fetchTemplate(template, targetDir);
    applyIdentity(targetDir, names);
  } catch (error) {
    fail(error.message);
    return;
  }

  const envSeed = seedEnvFile(targetDir);
  if (envSeed === "replaced-encrypted") {
    info("replaced encrypted .env with .env.example");
  } else if (envSeed === "created") {
    info(".env created from .env.example");
  }
  if (seedExpoEnvTypes(targetDir)) info("expo-env.d.ts added");
  done("Template ready");

  let gitCryptResult = null;
  if (shouldInitGit) {
    step("Initialising git");
    // Before install: husky's `prepare` script wants a repository. It exits
    // cleanly without one, but the hooks would simply never be installed.
    if (run("git", ["init", "--quiet"], targetDir)) {
      done("Repository initialised");
      try {
        gitCryptResult = setupGitCrypt(targetDir, {
          slug: names.slug,
          enabled: true,
        });
      } catch (error) {
        fail(error.message);
        return;
      }
    } else {
      warn("git init failed — carrying on without it");
      gitCryptResult = setupGitCrypt(targetDir, {
        slug: names.slug,
        enabled: false,
      });
    }
  } else {
    gitCryptResult = setupGitCrypt(targetDir, {
      slug: names.slug,
      enabled: false,
    });
  }

  if (gitCryptResult?.mode === "encrypted") {
    if (gitCryptResult.keyExisted) {
      warn(
        `git-crypt key already exists at ${gitCryptResult.keyPath} — not overwriting`,
      );
    } else {
      done(`git-crypt key → ${gitCryptResult.keyPath}`);
    }
    info("back it up in your password manager");
  } else if (gitCryptResult?.mode === "gitignored") {
    warn(
      `${gitCryptResult.reason}. .env will be gitignored instead of encrypted.`,
    );
    info(
      "Enable later: brew install git-crypt && git-crypt init && git-crypt export-key ~/.config/git-crypt/<slug>.key",
    );
  }

  if (shouldInstall) {
    step("Installing dependencies (this takes a few minutes)");
    if (run("npm", ["install"], targetDir)) {
      done("Dependencies installed");
    } else {
      warn("npm install failed — run it yourself in the project directory");
    }
  }

  const keyLine =
    gitCryptResult?.mode === "encrypted"
      ? `\n  ${dim("# git-crypt key:")} ${gitCryptResult.keyPath}`
      : "";

  console.log(`
${bold("Done.")} Next:

  cd ${names.directory}${shouldInstall ? "" : "\n  npm install"}${keyLine}
  ${dim("# fill in API URLs / signing vars in .env")}
  npm run ios          ${dim("# or: npm run android")}

  ${dim("Walkthrough:")} docs/new-project.md

Then make it yours:
  ${dim("1.")} palette   src/common/presentation/theme/AppColor.ts
  ${dim("2.")} fonts     assets/fonts/<lang>/ + theme/AppFont.ts
  ${dim("3.")} icons     assets/images/
  ${dim("4.")} read src/features/example/ end to end, then delete it

  ${dim("New feature:")} npm run feature -- orders
`);
};
