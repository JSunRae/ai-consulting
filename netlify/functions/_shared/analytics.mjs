const EVENTS = new Set(["page_view", "qualified_session", "cta_click", "checklist_download", "form_start", "form_submit_success", "chat_open", "chat_prompt_submitted", "demo_interaction", "assessment_start", "assessment_completed", "qualified_lead", "experiment_exposure", "meeting_booked", "demo_started", "trial_started", "purchase"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[a-z][a-z0-9_-]{0,63}$/i;
const INTENTS = new Set(["pricing", "vendor_diligence", "build_vs_buy", "customer_service_ai", "headcount_or_capacity", "implementation_scope"]);

export function sanitizeEvent(input, now = new Date()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Invalid event object");
  const name = input.event_name || input.event;
  if (!EVENTS.has(name) || input.consent !== "granted" || !UUID.test(input.event_id || "") || !UUID.test(input.session_id || "")) throw new Error("Invalid event envelope");
  const result = { event_name: name, event_id: input.event_id, session_id: input.session_id, received_at: now.toISOString() };
  if (name === "demo_interaction") {
    if (input.demo_id !== "margin-diagnosis" || !["reported", "explained", "decision"].includes(input.scenario)) throw new Error("Invalid demo selection");
    result.demo_id = input.demo_id;
    result.scenario = input.scenario;
  }
  for (const key of ["page", "source_path", "landing_page"]) {
    const value = input[key];
    if (typeof value === "string" && /^\/[a-z0-9/_.-]{0,180}$/i.test(value) && !value.includes("..")) result[key] = value;
  }
  if (!result.page) throw new Error("Invalid page");
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "offer", "source_offer", "form_id", "inquiry", "preferred_step", "track_type", "assessment_id", "assessment_track", "assessment_readiness", "qualification_basis", "experiment_id", "experiment_variant"]) {
    if (TOKEN.test(input[key] || "")) result[key] = input[key].toLowerCase();
  }
  if (typeof input.source_page === "string" && /^[a-z0-9/_.-]{1,180}$/i.test(input.source_page) && !input.source_page.includes("..")) result.source_page = input.source_page;
  if (/^[a-z0-9.-]{1,100}$/i.test(input.referrer_host || "")) result.referrer_host = input.referrer_host.toLowerCase();
  for (const key of ["label", "section", "source_cta", "source_section", "chat_title"]) {
    if (typeof input[key] === "string" && /^[a-z0-9 \-/&?.,:()\u00c0-\u024f]{1,100}$/i.test(input[key])) result[key] = input[key];
  }
  if (UUID.test(input.enquiry_id || "")) result.enquiry_id = input.enquiry_id;
  if (Number.isInteger(input.assessment_score) && input.assessment_score >= 0 && input.assessment_score <= 5) result.assessment_score = input.assessment_score;
  if (Number.isInteger(input.prompt_length) && input.prompt_length >= 0) result.prompt_length = Math.min(input.prompt_length, 10000);
  if (typeof input.intent_tags === "string") result.intent_tags = input.intent_tags.split(",").filter(tag => INTENTS.has(tag)).slice(0,8).join(",");
  // Raw URLs, query strings, message text, contact details and network identifiers are never persisted.
  return result;
}

export function createEventHandler(resolveStore, clock = () => new Date()) {
  return async function handle(request, context) {
    const headers = { "Cache-Control": "no-store" };
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405, headers: { ...headers, Allow: "POST" } });
    if (request.headers.get("origin") !== new URL(request.url).origin) return new Response("Forbidden", { status: 403, headers });
    const length = Number(request.headers.get("content-length") || 0);
    if (length > 8192) return new Response("Event too large", { status: 413, headers });
    let event;
    try {
      const body = await request.text();
      if (new TextEncoder().encode(body).length > 8192) return new Response("Event too large", { status: 413, headers });
      event = sanitizeEvent(JSON.parse(body), clock());
    } catch { return new Response("Invalid event", { status: 400, headers }); }
    try {
      const store = resolveStore(context);
      await store.setJSON(`${event.received_at.slice(0,10)}/${event.event_id}`, event);
      return new Response(null, { status: 204, headers });
    } catch {
      console.error("analytics_write_failed");
      return new Response("Storage unavailable", { status: 503, headers });
    }
  };
}

export function createRetentionHandler(resolveStore, logger = console) {
  return async function handle(request, context) {
    logger.info("analytics_retention_started", { deploy_id: context?.deploy?.id || null });
    try {
      const deleted = await pruneEvents(resolveStore(context));
      logger.info("analytics_retention_complete", { deleted });
      return new Response(null, { status: 204 });
    } catch {
      logger.error("analytics_retention_failed");
      // SDK errors can include storage request details; keep operational logs bounded.
      throw new Error("analytics_retention_failed");
    }
  };
}

export async function pruneEvents(store, now = new Date()) {
  const cutoff = new Date(now.getTime() - 90 * 86400000).toISOString().slice(0,10);
  const { directories } = await store.list({ directories: true });
  let deleted = 0;
  for (const prefix of directories || []) {
    if (!/^\d{4}-\d{2}-\d{2}\/$/.test(prefix) || prefix.slice(0,10) >= cutoff) continue;
    for await (const { blobs } of store.list({ prefix, paginate: true })) {
      for (let index = 0; index < blobs.length; index += 10) {
        await Promise.all(blobs.slice(index,index+10).map(blob => store.delete(blob.key)));
        deleted += Math.min(10, blobs.length-index);
      }
    }
  }
  return deleted;
}
