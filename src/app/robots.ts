import type { MetadataRoute } from "next";
import { getCanonicalUrl } from "@/lib/seo/siteUrl";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/admin/",
        "/api/admin",
        "/api/admin/",
        "/newsletter/verify",
        "/newsletter/unsubscribe"
      ]
    },
    sitemap: getCanonicalUrl("/sitemap.xml")
  };
}
