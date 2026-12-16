import { createEventHandler } from "./_shared/analytics.mjs";
import { eventStore } from "./_shared/store.mjs";

export default async (request, context) => createEventHandler(eventStore)(request, context);
