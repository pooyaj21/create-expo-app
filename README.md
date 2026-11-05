# create-expo-app

Scaffolds a new Expo app from
[pooyaj21/expo-template](https://github.com/pooyaj21/expo-template).

The template lives in its own repository and is **cloned at run time** — the two
stay separate projects, the template ships on its own cadence, and this CLI
never needs a release just because a screen changed.

```bash
npx @pj21/create-expo-app                    # → "My App" in ./my-app
npx @pj21/create-expo-app "Order Tracker"    # → ./order-tracker
npx @pj21/create-expo-app Order Tracker      # quotes are optional
```

With no name it creates **My App**. Everything else — the slug, the URL scheme,
the bundle id, the package name, the directory — is derived from that one
string, which is what stops a project ending up with four identifiers that
disagree.

| Input           | Becomes                                    |
| --------------- | ------------------------------------------ |
| `Order Tracker` | name `Order Tracker`                       |
|                 | slug / directory / package `order-tracker` |
|                 | scheme `ordertracker://`                   |
|                 | bundle id `com.pj21.ordertracker`          |

## Options

| Flag                | Does                                                            |
| ------------------- | --------------------------------------------------------------- |
| `--bundle-id <id>`  | iOS bundle id and Android package (default `com.pj21.<scheme>`) |
| `--dir <path>`      | Target directory (default: the slug)                            |
| `--template <spec>` | Repo, git URL, or local path (default `pooyaj21/expo-template`) |
| `--ref <branch>`    | Template branch or tag (default: the repo's default branch)     |
| `--no-install`      | Skip `npm install`                                              |
| `--no-git`          | Skip `git init` and git-crypt setup                             |
| `-h, --help`        | Usage                                                           |
| `-v, --version`     | CLI version                                                     |

It runs `git init` but **never commits** — the first commit is yours to make.

## Choosing a template

```bash
--template pooyaj21/expo-template#next   # a branch, via shorthand
--ref v2.0.0                             # a tag
--template git@github.com:acme/tpl.git   # any git URL
--template ../expo-template              # a local checkout, for template work
```

Set `CREATE_EXPO_APP_TEMPLATE` to change the default for a machine.

`git clone` is used rather than a tarball download so your existing credentials
(SSH keys, credential helper) carry over — which is what makes a **private**
template work with no token handling here. A local path that exists on disk wins
over the `owner/repo` reading, since a real directory is the less surprising
interpretation.

## What it does

1. Shallow-clones the template, then deletes its `.git` — the new project starts
   on a clean slate rather than inheriting the template's history. (A local
   `--template` path is copied instead, skipping `node_modules`, `.git`,
   `.expo`, `ios`, `android`, `.idea`, `.env` and husky's generated `.husky/_`.)
2. Runs the template's own `scripts/rename-project.js` with `--name` / `--slug` /
   `--bundle-id` / `--scheme` (plain Node, no `node_modules` needed) so identity
   stays one code path with the template. Resets `package.json` version to
   `1.0.0` afterwards. Missing script or non-zero exit fails loudly.
3. Seeds `.env` from `.env.example`. If a committed git-crypt-encrypted `.env`
   arrived with the clone (bytes starting `\0GITCRYPT`), it is deleted first and
   replaced — ciphertext is useless until unlocked, and a new project should not
   keep the template's secrets.
4. `git init`, then (when `git-crypt` is on `PATH`) `git-crypt init` + export the
   key to `~/.config/git-crypt/<slug>.key` (mkdir, chmod 600; never overwrites an
   existing key file). Without `git-crypt` or with `--no-git`, the
   `.env filter=git-crypt …` line is removed from `.gitattributes` and `.env` is
   added to `.gitignore` instead. Never commits.
5. `npm install` last — husky's `prepare` needs the repository from step 4.
   Also seeds `expo-env.d.ts` if the template does not carry one.

A failed clone cleans up after itself, so a retry is not blocked by the wreckage
of the last attempt.

## Paths with spaces are refused

Xcode and CocoaPods run build phases through an unquoted shell, so a space
anywhere in a project's absolute path truncates it. expo-constants' "Generate
app.config" phase then fails with `No such file or directory: /Users/you/My` and
nothing points at the real cause.

The CLI checks the resolved path up front and refuses. The directory it picks
never has a space — an ancestor usually does, so run it from somewhere like
`~/Projects`, not `~/My Projects`.

## Publishing

The unscoped name `create-expo-app` belongs to Expo on npm, so this publishes
under the scope in `package.json` (`@pj21/create-expo-app`) and is invoked as
`npm create @pj21/expo-app` or `npx @pj21/create-expo-app`. Change the `name`
field if you want a different one.

The published tarball is ~8 kB: the template is not in it.

## Requirements

Node 18.3+ (for `util.parseArgs`). No runtime dependencies.
