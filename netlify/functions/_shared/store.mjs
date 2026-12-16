import { getStore, getDeployStore } from "@netlify/blobs";

export function eventStore(context) {
  return context?.deploy?.context === "production" && context.deploy.published === true
    ? getStore({ name: "jr-analytics-v1", consistency: "strong" })
    : getDeployStore({ name: "jr-analytics-v1", consistency: "strong" });
}
