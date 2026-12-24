const base = process.env.RAG_URL?.replace(/\/+$/, "");
const token = process.env.RAG_TOKEN;
export const configured = Boolean(base && token?.length >= 32);

export async function rag(action: string, body: BodyInit, type: string, signal: AbortSignal) {
  if (!configured) throw Error("Knowledge service not configured");
  return fetch(base + "/" + action, {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": type },
    redirect: "error", cache: "no-store", signal, body,
  });
}
