import { createNewsletterHandler } from "./_shared/newsletter.mjs";

export default createNewsletterHandler(name => Netlify.env.get(name));

export const config = {
  path: "/api/newsletter",
  rateLimit: { windowLimit: 3, windowSize: 180, aggregateBy: ["ip", "domain"] },
};
