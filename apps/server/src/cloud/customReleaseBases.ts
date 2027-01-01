import { isCustomCliVersion } from "@t3tools/shared/cliRelease";

/**
 * The newest upstream nightly each custom release contains. A custom version does not say this:
 * SemVer sorts `custom` below `nightly`, and `0.1.16-custom.3` already contained 0.1.17 nightlies.
 * Every release adds its line before it is built (scripts/check-custom-release-base.sh). The build
 * that judges a launcher is newer than it, so it knows every earlier release.
 */
const CUSTOM_RELEASE_BASES: Readonly<Record<string, string>> = {
  "0.1.16-custom.1": "0.1.17-nightly.20261214.6183",
  "0.1.16-custom.2": "0.1.17-nightly.20261216.6329",
  "0.1.16-custom.3": "0.1.17-nightly.20261217.6386",
  "0.1.16-custom.4": "0.1.17-nightly.20261217.6386",
  "0.1.17-custom.1": "0.1.18-nightly.20261223.6656",
  "0.1.18-custom.1": "0.1.19-nightly.20261226.6846",
  "0.1.18-custom.2": "0.1.19-nightly.20261230.7032",
  "0.1.18-custom.3": "0.1.19-nightly.20270101.7111",
};

/** The version to compare with an upstream release that introduced a fix: undefined for a custom
    release not listed above, whose contents are unknown. */
export const upstreamVersionOf = (version: string): string | undefined =>
  isCustomCliVersion(version) ? CUSTOM_RELEASE_BASES[version] : version;
