import { headers } from "next/headers";

export async function siteUrl() {
  if (process.env.SITE_URL) return new URL(process.env.SITE_URL);
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return new URL("https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL);
  }

  const request = await headers();
  const scheme = request.get("x-forwarded-proto") === "http" ? "http" : "https";
  return new URL(`${scheme}://${request.get("host")}`);
}
