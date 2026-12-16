export const CONSENT_VERSION = "commercial-practice-notes-2026-09-13";
export const CONFIRMATION_MESSAGE = "Request accepted. Check your inbox for a confirmation link if your address is eligible. This request alone does not subscribe you.";
const UNAVAILABLE = "Newsletter signup is not available right now. No subscription has been confirmed. Please try again later.";
const API_URL = "https://api.brevo.com/v3/contacts/doubleOptinConfirmation";
const REDIRECT_URL = "https://jasonrae.ai/blog/#newsletter";
const MAX_BYTES = 4096;

function respond(request, status, message) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json(status === 202 ? { status: "confirmation_requested", message } : { message }, { status, headers });
  }
  // Only fixed application messages enter this HTML, never submitted values.
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Newsletter request | JasonRAE.AI</title><body><main><h1>Commercial Practice Notes</h1><p>${message}</p><p><a href="/blog/#newsletter">Return to the newsletter</a></p></main></body></html>`, { status, headers: { ...headers, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'" } });
}

function positiveId(value) {
  return /^[1-9]\d*$/.test(value || "") && Number.isSafeInteger(Number(value)) ? Number(value) : null;
}

export function resolveNewsletterConfig(getEnv) {
  const mode = getEnv("NEWSLETTER_MODE") || "off";
  const apiKey = getEnv("BREVO_API_KEY");
  const listId = positiveId(getEnv("BREVO_NEWSLETTER_LIST_ID"));
  const templateId = positiveId(getEnv("BREVO_DOI_TEMPLATE_ID"));
  const testEmails = (getEnv("NEWSLETTER_TEST_EMAILS") || "").split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
  if (!["test", "live"].includes(mode) || !apiKey || !listId || !templateId || (mode === "test" && !testEmails.length)) return null;
  return { mode, apiKey, listId, templateId, testEmails };
}

async function readBoundedBody(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("empty");
  const chunks = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error("large"); }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder("utf-8", { fatal: true }).decode(body);
}

export function createNewsletterHandler(getEnv, send = fetch, clock = () => new Date()) {
  return async function handle(request, context = {}) {
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST", "Cache-Control": "no-store" } });
    const origin = new URL(request.url).origin;
    if (request.headers.get("origin") !== origin) return respond(request, 403, "This request must come from the website newsletter form.");
    const config = resolveNewsletterConfig(getEnv);
    if (!config || (config.mode === "live" && (context.deploy?.context !== "production" || !["https://jasonrae.ai", "https://www.jasonrae.ai"].includes(origin)))) return respond(request, 503, UNAVAILABLE);
    if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded")) return respond(request, 415, "Unsupported form format.");
    if (Number(request.headers.get("content-length")) > MAX_BYTES) return respond(request, 413, "Form is too large.");
    let fields;
    try { fields = new URLSearchParams(await readBoundedBody(request)); }
    catch (error) { return respond(request, error.message === "large" ? 413 : 400, "Unable to read this form."); }
    if ([...fields.keys()].some(key => !["email", "consent", "consent_version", "website"].includes(key)) || [...new Set(fields.keys())].some(key => fields.getAll(key).length !== 1)) return respond(request, 400, "Invalid form fields.");
    if (fields.get("website")) return respond(request, 400, "Unable to accept this request.");
    const email = (fields.get("email") || "").trim();
    if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || fields.get("consent") !== "accepted" || fields.get("consent_version") !== CONSENT_VERSION) return respond(request, 400, "Enter a valid email and agree to receive Commercial Practice Notes.");
    if (config.mode === "test" && !config.testEmails.includes(email.toLowerCase())) return respond(request, 503, UNAVAILABLE);
    try {
      const result = await send(API_URL, {
        method: "POST",
        headers: { "api-key": config.apiKey, "Content-Type": "application/json", Accept: "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ email, includeListIds: [config.listId], templateId: config.templateId, redirectionUrl: REDIRECT_URL,
          attributes: { JR_CONSENT_VERSION: CONSENT_VERSION, JR_REQUESTED_AT: clock().toISOString(), JR_SIGNUP_SOURCE: "website-newsletter" } }),
      });
      // An uncertain response may already have triggered an email, so never retry automatically.
      if (result.status !== 201) return respond(request, 503, "Unable to confirm your request. Check your inbox before trying again later.");
      return respond(request, 202, CONFIRMATION_MESSAGE);
    } catch { return respond(request, 503, "Unable to confirm your request. Check your inbox before trying again later."); }
  };
}
