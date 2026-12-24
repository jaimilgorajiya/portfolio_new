import type { MetadataRoute } from "next";
import { siteUrl } from "./site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [{ url: (await siteUrl()).href }];
}
