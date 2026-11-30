// Custom fork: no T3 Connect relay or Clerk client is baked into a build.
// Reaching the makers' cloud takes setting the T3CODE_* variables by hand.
import { normalizeSecureRelayUrl } from "@t3tools/shared/relayUrl";

export const buildTimeRelayUrl = "";
export const buildTimeClerkPublishableKey = "";
export const buildTimeClerkCliOAuthClientId = "";

export const hasCloudPublicConfig = Boolean(
  normalizeSecureRelayUrl(process.env.T3CODE_RELAY_URL ?? "") &&
  process.env.T3CODE_CLERK_PUBLISHABLE_KEY?.trim() &&
  process.env.T3CODE_CLERK_CLI_OAUTH_CLIENT_ID?.trim(),
);
