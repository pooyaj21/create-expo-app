import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

/**
 * Where a new project's files come from.
 *
 * The template is fetched from its own repository rather than bundled in this
 * package. That keeps the two projects genuinely separate — the template ships
 * on its own cadence, and this CLI can never drift from it or need a release
 * just because a screen changed.
 */
export const DEFAULT_TEMPLATE = "pooyaj21/expo-template";

/** Never copied when the template comes from a local path (a git clone is already clean). */
const LOCAL_SKIP = new Set([
  "node_modules",
  ".git",
  ".expo",
  "dist",
  "web-build",
  "ios",
  "android",
  ".idea",
  ".DS_Store",
  ".env",
]);

const GITHUB_SHORTHAND = /^[\w.-]+\/[\w.-]+$/;

/**
 * Accepts, in order of preference:
 *   - a local path            ../expo-template
 *   - GitHub shorthand        pooyaj21/expo-template#main
 *   - any git URL             https://…/x.git, git@github.com:…
 *
 * A local path wins over the shorthand when both could match, because
 * `owner/repo` and `some/dir` are indistinguishable otherwise and a directory
 * that actually exists is the less surprising reading.
 */
export const resolveTemplate = (spec, refOverride) => {
  const [source, inlineRef] = spec.split("#");
  const ref = refOverride ?? inlineRef;

  const localPath = path.resolve(process.cwd(), source);
  if (fs.existsSync(localPath) && fs.statSync(localPath).isDirectory()) {
    return { kind: "local", path: localPath, label: localPath };
  }

  if (source.includes("://") || source.startsWith("git@")) {
    return {
      kind: "git",
      url: source,
      ref,
      label: `${source}${ref ? `#${ref}` : ""}`,
    };
  }

  if (GITHUB_SHORTHAND.test(source)) {
    return {
      kind: "git",
      url: `https://github.com/${source}.git`,
      ref,
      label: `${source}${ref ? `#${ref}` : ""}`,
    };
  }

  throw new Error(
    `Could not read "${spec}" as a local path, a GitHub repo, or a git URL.`,
  );
};

const copyLocal = (sourceDir, targetDir) => {
  fs.mkdirSync(targetDir, { recursive: true });
  for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
    if (LOCAL_SKIP.has(entry.name)) continue;
    // husky rewrites its own runtime on every install; a copied snapshot would
    // pin the new project to this machine's husky version.
    if (entry.name === "_" && path.basename(sourceDir) === ".husky") continue;

    const source = path.join(sourceDir, entry.name);
    const destination = path.join(targetDir, entry.name);
    // The template's .claude/{rules,skills} are relative symlinks into .ai/ —
    // copyFileSync cannot copy a directory symlink (ENOTSUP), so recreate the
    // link as-is instead of following it.
    if (entry.isSymbolicLink()) {
      fs.symlinkSync(fs.readlinkSync(source), destination);
      continue;
    }
    if (entry.isDirectory()) copyLocal(source, destination);
    else fs.copyFileSync(source, destination);
  }
};

/**
 * Shallow-clone, then drop the template's history — the new project starts with
 * a clean slate rather than inheriting hundreds of unrelated commits.
 *
 * `git clone` is used rather than a tarball download so the user's existing
 * credentials (SSH keys, credential helper) carry over, which is what makes a
 * private template work with no token handling here.
 */
const cloneGit = (template, targetDir) => {
  const args = ["clone", "--depth", "1", "--single-branch"];
  if (template.ref) args.push("--branch", template.ref);
  args.push(template.url, targetDir);

  const result = spawnSync("git", args, { stdio: "pipe", encoding: "utf8" });

  if (result.error?.code === "ENOENT") {
    throw new Error(
      "git is not installed, and it is needed to fetch the template.\n" +
        "  Install git, or pass --template <local path>.",
    );
  }

  if (result.status !== 0) {
    const detail = (result.stderr ?? "")
      .trim()
      .split("\n")
      .slice(-3)
      .join("\n  ");
    throw new Error(
      `Could not clone ${template.label}.\n  ${detail}\n\n` +
        "  Check the repo name and your access, or pass --template <local path>.",
    );
  }

  fs.rmSync(path.join(targetDir, ".git"), { recursive: true, force: true });
};

/**
 * Puts the template's files in `targetDir`. Cleans up a partial directory on
 * failure so a retry is not blocked by the wreckage of the last attempt.
 */
export const fetchTemplate = (template, targetDir) => {
  const createdHere = !fs.existsSync(targetDir);

  try {
    if (template.kind === "local") copyLocal(template.path, targetDir);
    else cloneGit(template, targetDir);

    // Template moved from app.config.ts → app.config.js (IDENTITY block). Accept
    // either so an older checkout still scaffolds until everything has caught up.
    const hasConfig =
      fs.existsSync(path.join(targetDir, "app.config.js")) ||
      fs.existsSync(path.join(targetDir, "app.config.ts"));
    if (!hasConfig) {
      throw new Error(
        `${template.label} does not look like the Expo template — no app.config.js in it.`,
      );
    }
  } catch (error) {
    if (createdHere) fs.rmSync(targetDir, { recursive: true, force: true });
    throw error;
  }
};
