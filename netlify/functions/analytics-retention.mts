import { createRetentionHandler } from "./_shared/analytics.mjs";
import { eventStore } from "./_shared/store.mjs";

export default createRetentionHandler(eventStore);

export const config = { schedule: "@daily" };
