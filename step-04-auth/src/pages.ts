// The two pages the OAuth flow shows a person: sign in (or create an account)
// and approve the app. They are plain HTML rendered by the Worker, so the
// browser never leaves this origin and the learner can see exactly what is
// posted to Better Auth's endpoints.
//
// The auth server puts a signed copy of the OAuth request in the page's query
// string. Each form echoes that raw string back as `oauth_query`; Better Auth
// checks its signature and, once a session exists, resumes the authorize
// request that asked for the login or consent page.

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char]!,
  );
}

function page(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  :root { color-scheme: light dark; }
  body { font: 16px/1.5 system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; }
  h1 { font-size: 1.4rem; }
  label { display: block; margin: 0.8rem 0 0.2rem; }
  input { width: 100%; box-sizing: border-box; padding: 0.5rem; font: inherit; }
  button { margin-top: 1rem; padding: 0.55rem 1rem; font: inherit; cursor: pointer; }
  ul { padding-left: 1.4rem; }
  .hint, .error { font-size: 0.9rem; }
  .error { color: #b00020; }
  form + form { margin-top: 2.5rem; border-top: 1px solid GrayText; }
</style>
</head>
<body>
${body}
</body>
</html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "x-content-type-options": "nosniff",
      },
    },
  );
}

// The raw signed query, exactly as the authorize endpoint produced it.
function rawOAuthQuery(url: URL): string {
  return url.search.startsWith("?") ? url.search.slice(1) : "";
}

// A readable name for the consent screen. The client ID may be a URL (a Client
// ID Metadata Document) or an opaque registered ID.
function appLabel(clientId: string | null): string {
  if (!clientId) return "An AI app";
  try {
    return new URL(clientId).hostname;
  } catch {
    return clientId.length > 80 ? `${clientId.slice(0, 77)}...` : clientId;
  }
}

export function signInPage(url: URL): Response {
  const oauthQuery = rawOAuthQuery(url);
  const hidden =
    oauthQuery === ""
      ? ""
      : `<input type="hidden" name="oauth_query" value="${escapeHtml(oauthQuery)}">`;

  return page(
    "Sign in to Stockroom",
    `<h1>Sign in to Stockroom</h1>
<p class="hint">The app you are connecting needs you to sign in first. Use the email and password you signed up with.</p>
<p id="error" class="error" role="alert"></p>
<form method="post" action="/api/auth/sign-in/email" data-continue="signin">
  <label for="signin-email">Email</label>
  <input id="signin-email" name="email" type="email" autocomplete="email" required>
  <label for="signin-password">Password</label>
  <input id="signin-password" name="password" type="password" autocomplete="current-password" required>
  ${hidden}
  <button type="submit">Sign in</button>
</form>
<form method="post" action="/api/auth/sign-up/email" data-continue="signup">
  <h1>Create an account</h1>
  <label for="signup-name">Name</label>
  <input id="signup-name" name="name" type="text" autocomplete="name" required>
  <label for="signup-email">Email</label>
  <input id="signup-email" name="email" type="email" autocomplete="email" required>
  <label for="signup-password">Password</label>
  <input id="signup-password" name="password" type="password" autocomplete="new-password" minlength="8" required>
  ${hidden}
  <button type="submit">Create account</button>
</form>
<script>
  // A plain HTML form would show Better Auth's JSON answer instead of moving
  // the browser on, so each form posts itself and follows whatever URL the
  // server hands back (the consent page next, or the app's own callback).
  for (const form of document.querySelectorAll("form[data-continue]")) {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button");
      const error = document.getElementById("error");
      error.textContent = "";
      button.disabled = true;
      try {
        const response = await fetch(form.action, {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams(new FormData(form)),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || result.code || "HTTP " + response.status);
        if (result.url) {
          window.location.assign(result.url);
          return;
        }
        error.textContent = "Signed in. You can close this window and go back to the app.";
        button.disabled = false;
      } catch (cause) {
        error.textContent = "Could not sign in (" + cause + "). Check your details and try again.";
        button.disabled = false;
      }
    });
  }
</script>`,
  );
}

export function consentPage(url: URL): Response {
  const oauthQuery = rawOAuthQuery(url);
  // These two values are only shown to the person. Better Auth verifies the
  // signed query before it acts on them, so a tampered display cannot grant
  // anything.
  const params = new URLSearchParams(oauthQuery);
  const app = escapeHtml(appLabel(params.get("client_id")));
  const scopes = (params.get("scope") ?? "")
    .split(" ")
    .filter((scope) => scope !== "");

  const scopeList =
    scopes.length === 0
      ? "<p>The app did not ask for any scopes.</p>"
      : `<p>${app} is asking to:</p>
<ul>${scopes.map((scope) => `<li>${escapeHtml(scope)}</li>`).join("")}</ul>`;

  return page(
    "Approve the connection",
    `<h1>Approve the connection</h1>
${scopeList}
<p class="hint">Approving lets the app call this server as you.</p>
<form data-oauth-query="${escapeHtml(oauthQuery)}">
  <button type="submit">Approve</button>
</form>
<p id="error" class="error" role="alert"></p>
<script>
  const form = document.querySelector("form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    const error = document.getElementById("error");
    error.textContent = "";
    button.disabled = true;
    try {
      const response = await fetch("/api/auth/oauth2/consent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ accept: true, oauth_query: form.dataset.oauthQuery }),
      });
      if (!response.ok) throw new Error("HTTP " + response.status);
      const result = await response.json();
      window.location.assign(result.url);
    } catch (cause) {
      error.textContent = "Could not finish approving (" + cause + "). Close this window and connect again.";
      button.disabled = false;
    }
  });
</script>`,
  );
}

export function homePage(): Response {
  return page(
    "Stockroom MCP server",
    `<h1>Stockroom MCP server</h1>
<p>This is the authorization server for Stockroom's MCP server. There is nothing to do here unless an AI app sent you: add the MCP URL as a connector in Claude or ChatGPT and sign in when it asks.</p>`,
  );
}

export function notFound(): Response {
  return page("Not found", `<h1>Not found</h1><p>There is nothing at this address.</p>`, 404);
}
