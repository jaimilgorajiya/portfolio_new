import type { MetadataRoute } from "next";
import { siteUrl } from "./site";

export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: new URL("/sitemap.xml", await siteUrl()).href,
  };
}
