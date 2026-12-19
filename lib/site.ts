// The public address of the site, for absolute URLs (metadata, canonical links, JSON-LD, sitemap, robots).
// NEXT_PUBLIC_SITE_URL overrides it. Production builds never fall back to localhost: when the variable was
// not set on Vercel, og:url and canonical links on lohithkovuri.store pointed at http://localhost:3000.
export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || (process.env.NODE_ENV === "production" ? "https://lohithkovuri.store" : "http://localhost:3000");
