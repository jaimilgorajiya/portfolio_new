import { timingSafeEqual } from "node:crypto";
import { configured, rag } from "../../rag";

const methods = ["list", "save", "delete", "extract", "search"];
const authUrl = process.env.SUPABASE_URL;
const apikey = process.env.SUPABASE_PUBLISHABLE_KEY;
const owner = process.env.SUPABASE_ADMIN_ID;

async function isOwner(token: string) {
  if (!token) return false;
  if (authUrl && apikey && owner) {
    const response = await fetch(authUrl + "/auth/v1/user", {
      headers: { apikey, Authorization: "Bearer " + token },
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    return response.ok && (await response.json()).id === owner;
  }
  const secret = process.env.LOCAL_ADMIN_KEY;
  if (process.env.NODE_ENV !== "development" || !secret || secret.length < 32 || authUrl) return false;
  const input = Buffer.from(token);
  const expected = Buffer.from(secret);
  return input.length === expected.length && timingSafeEqual(input, expected);
}

export async function POST(req: Request, context: {params: Promise<{action:string}>}) {
  const { action } = await context.params;
  const fail = (error: string, status: number) => Response.json({error}, {status});
  if (!methods.includes(action)) return fail("Unknown action.", 404);
  try {
    if (!await isOwner(req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? ""))
      return fail("Sign in with the administrator account.", 401);
    if (!configured) return fail("Configure the knowledge service.", 503);
    const type = req.headers.get("content-type") || "";
    const upload = action === "extract";
    if (!type.startsWith(upload ? "multipart/form-data;" : "application/json"))
      return fail("Unsupported input.", 415);
    const limit = upload ? 4100000 : 350000;
    if (Number(req.headers.get("content-length")) > limit) return fail("Input too large.", 413);
    const body = await req.arrayBuffer();
    if (body.byteLength > limit) return fail("Input too large.", 413);
    const res = await rag(action, body, type, AbortSignal.timeout(90000));
    const data = await res.json();
    if (!res.ok) return fail(typeof data.detail === "string" ? data.detail : "Check the entry fields.", res.status);
    return Response.json(data, {headers: {"Cache-Control": "private, no-store"}});
  } catch {
    return fail("Could not reach authentication or knowledge service. Check the server.", 503);
  }
}
