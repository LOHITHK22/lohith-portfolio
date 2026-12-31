import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

const site = SITE_URL;

export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/admin/"] }], sitemap: `${site}/sitemap.xml` };
}
