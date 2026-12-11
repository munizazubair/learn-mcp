// Client ID Metadata Documents (CIMD) let an AI app identify itself with a URL
// instead of registering first: the app sends that URL as its client_id, and
// the auth server fetches the document at it. That fetch is the one place where
// our server makes an outbound request chosen by an unauthenticated caller, so
// the two functions below keep it narrow.
//
// A Worker cannot pin the resolved IP address the way a Node server can, so we
// do the checks we can do here (HTTPS only, no credentials, no fragment, never
// follow a redirect) and limit which hosts we will fetch from at all.

// The clients this bootcamp tests with. Their documents are here:
//   https://claude.ai/oauth/claude-code-client-metadata
//   https://chatgpt.com/oauth/client.json
// Add a host only when a client you trust publishes its metadata there.
const ALLOWED_METADATA_HOSTS = new Set(["claude.ai", "chatgpt.com"]);

export function isMetadataDocumentUrlAllowed(clientIdUrl: string): boolean {
  try {
    return ALLOWED_METADATA_HOSTS.has(new URL(clientIdUrl).hostname);
  } catch {
    return false; // not a URL at all: never fetch it
  }
}

// Better Auth hands us the URL plus its own request options (headers,
// redirect: "manual", and an abort signal with its five-second timeout). We
// keep those, force the redirect mode, and return the response untouched:
// Better Auth decides what a 304 (revalidate) or a redirect (reject) means.
export async function fetchClientMetadataResource(
  input: string | URL | Request,
  init?: RequestInit,
): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.protocol !== "https:") {
    throw new Error("Client metadata documents must be fetched over HTTPS");
  }
  if (url.username || url.password) {
    throw new Error("Client metadata URLs must not contain credentials");
  }
  if (url.hash) {
    throw new Error("Client metadata URLs must not contain a fragment");
  }
  return fetch(url, { ...init, redirect: "manual" });
}
