/**
 * One display name in, every identifier the project needs out.
 *
 * Deriving them all from a single input is what stops a project ending up with
 * a slug, a scheme and a bundle id that disagree — each of which is painful to
 * change once a native build exists.
 */

export const DEFAULT_APP_NAME = "My App";
export const DEFAULT_BUNDLE_PREFIX = "com.pj21";

/** `"My App"` → `"my-app"` */
export const toSlug = (displayName) =>
  displayName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

/**
 * `"my-app"` → `"myapp"`. A URL scheme cannot contain a hyphen, and must start
 * with a letter — a leading digit is prefixed rather than rejected, so
 * "1Password Clone" still produces something valid.
 */
export const toScheme = (slug) => {
  const scheme = slug.replace(/-/g, "");
  return /^[a-z]/.test(scheme) ? scheme : `app${scheme}`;
};

const BUNDLE_ID_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/;

export const isValidBundleId = (value) => BUNDLE_ID_PATTERN.test(value);

/**
 * Resolve every name for a project. Throws with a readable reason rather than
 * emitting a project that cannot build.
 */
export const resolveNames = ({ displayName, bundleId, directory }) => {
  const name = (displayName ?? "").trim() || DEFAULT_APP_NAME;
  const slug = toSlug(name);

  if (!slug) {
    throw new Error(
      `"${name}" has no letters or digits to build a project name from.`,
    );
  }

  const scheme = toScheme(slug);
  const resolvedBundleId = bundleId ?? `${DEFAULT_BUNDLE_PREFIX}.${scheme}`;

  if (!isValidBundleId(resolvedBundleId)) {
    throw new Error(
      `"${resolvedBundleId}" is not a valid bundle id. Expected reverse-DNS, lowercase, e.g. com.pj21.myapp`,
    );
  }

  return {
    displayName: name,
    slug,
    scheme,
    bundleId: resolvedBundleId,
    directory: directory ?? slug,
  };
};
