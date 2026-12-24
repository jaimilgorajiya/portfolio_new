import { conversation, instructions, quickReply } from "./conversation";
import { streamAnswer } from "./stream";
import { documents, rank } from "./knowledge";

import { configured, rag } from "../rag";
import { chat } from "./config";

const { base, model, key, embedding } = chat;

async function request(path: string, payload: object, signal: AbortSignal) {
  const response = await fetch(`${base}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify(payload),
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (response.status === 429) throw Error("rate-limit");
  if (!response.ok) throw Error("Provider HTTP " + response.status);
  return response;
}

async function embed(input: string[], signal: AbortSignal): Promise<number[][]> {
  const { data } = await (await request("embeddings", { model: embedding, input }, signal)).json();
  if (data.length !== input.length) throw Error("Incomplete embedding response");
  return data.sort((a, b) => a.index - b.index).map(({ embedding: vector }) => {
    const norm = Math.hypot(...vector);
    if (!Number.isFinite(norm) || !norm) throw Error("Invalid embedding");
    return vector.map((n: number) => n / norm);
  });
}

let vectors: Promise<number[][]> | undefined;
async function retrieve(query: string, signal: AbortSignal) {
  if (!embedding) return rank(query);
  try {
    vectors ??= embed(documents.map(d => d.title + "\n" + d.text), AbortSignal.timeout(20000))
      .catch(error => { vectors = undefined; throw error; });
    const [rows, [question]] = await Promise.all([vectors, embed([query], signal)]);
    return rank(query, rows.map(row => row.reduce((sum, v, i) => sum + v * question[i], 0)));
  } catch {
    console.warn("Chat embeddings unavailable. Using keyword retrieval.");
    return rank(query);
  }
}

type Match = { title: string; text: string; score: number };

function topic(text: string) {
  return text.toLowerCase().replace(/[’']s\b/g, "").match(/[a-z0-9]+/g)
    ?.filter(word => !["who", "what", "is", "the", "of", "jaimil", "gorajiya", "his"].includes(word))
    .join(" ");
}

function faqAnswer(question: string, matches: Match[]) {
  const key = topic(question);
  if (!key || /[^\x00-\x7f’]/.test(question)) return;
  const exact = matches.filter(m => m.score >= 0.6 && topic(m.title) === key &&
    /^(who|what)\b/i.test(m.title) && m.text.length <= 350);
  if (exact.length === 1) return exact[0];
}

async function searchKnowledge(query: string, signal: AbortSignal): Promise<Match[]> {
  try {
    const response = await rag("search", JSON.stringify({query}), "application/json",
      AbortSignal.any([signal, AbortSignal.timeout(15000)]));
    if (!response.ok) throw Error("Search unavailable");
    const { matches } = await response.json();
    const seen = new Set<string>();
    return matches.filter((match: Match) => {
      if (seen.has(match.text)) return false;
      seen.add(match.text);
      return true;
    });
  } catch {
    console.warn("Knowledge service unavailable. Using public profile only.");
    return [];
  }
}

// Lightweight per-process limit. Apply a shared quota at the hosting edge as well.
const callers = new Map<string, number>();
let minute = 0;
function allowed(req: Request) {
  const now = Math.floor(Date.now() / 60000);
  if (minute !== now) { minute = now; callers.clear(); }
  const client = process.env.VERCEL ? req.headers.get("x-vercel-forwarded-for") || "shared" : "shared";
  const count = callers.get(client) ?? 0;
  if (count >= 12 || callers.size >= 200) return false;
  callers.set(client, count + 1);
  return true;
}

export async function POST(req: Request) {
  const error = (message: string, status: number) => Response.json({ error: message }, { status });
  if (!base || !model) return error("The chat model isn’t connected yet.", 503);
  if (!req.headers.get("content-type")?.includes("application/json") || Number(req.headers.get("content-length")) > 8192)
    return error("Invalid request.", 400);
  if (!allowed(req)) return error("Please try again in a minute.", 429);
  const body = await req.json().catch(() => null);
  const questions = body?.questions;
  if (!Array.isArray(questions) || !questions.length || questions.length > 3 ||
      questions.some(q => typeof q !== "string" || !q.trim() || q.length > 400))
    return error("Please send a short question.", 400);

  const answers = body.answers ?? [];
  if (!Array.isArray(answers) || (answers.length && answers.length !== questions.length - 1) ||
      answers.some(a => typeof a !== "string" || a.length > 480))
    return error("Invalid conversation history.", 400);

  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(45000)]);
  try {
    const instant = quickReply(questions.at(-1).trim());
    if (instant) return Response.json({answer: instant});
    const turn = conversation(questions, answers);
    if (turn.answer) return Response.json({answer: turn.answer});
    const {question, query, history, project} = turn;
    if (project && /^(tell me (more )?about |more (on|about) )?(the )?(first|second|third|fourth|last) (one|project|app|tool)[.!?]*$/i.test(question))
      return Response.json({answer: project.name + " — " + project.brief});
    const [context, personal] = await Promise.all([
      project ? documents.filter(d => d.title === project.name) : retrieve(query, signal),
      configured ? searchKnowledge(query, signal) : [],
    ]);
    const faq = faqAnswer(question, personal);
    if (faq) return Response.json({answer: faq.text});
    const excerpts = [...personal.map(({title, text}) => ({title, text})), ...context];
    if (!excerpts.length)
      return Response.json({answer: "I couldn’t find that in Jaimil’s published information. Could you give me a little more detail?"});
    const payload = {
      ...(req.headers.get("accept") === "text/plain" ? {stream: true} : {}),
      model, temperature: 0.2, max_tokens: 1500,
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: JSON.stringify({ excerpts, history, project: project?.name, question }) },
      ],
    };
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await request("chat/completions", payload, signal);
        if (response.headers.get("content-type")?.includes("text/event-stream"))
          return await streamAnswer(response);
        const result = await response.json();
        const answer = result.choices?.[0]?.message?.content;
        if (!answer) console.log("MODEL RESPONSE:", model, JSON.stringify(result));
        if (typeof answer !== "string" || !answer.trim()) throw Error("Empty reply");
        return Response.json({answer: answer.trim()});
      } catch (cause) {
        const reason = cause instanceof Error ? cause.message : "";
        const retryable = reason === "Empty reply" || /^Provider HTTP 5/.test(reason) || cause instanceof TypeError;
        console.warn("Chat generation failed", signal.aborted ? "aborted" :
          /^(Provider HTTP \d{3}|Empty reply|rate-limit)$/.test(reason) ? reason : "request error");
        if (attempt || !retryable || signal.aborted) throw cause;
      }
    }
  } catch (cause) {
    if (cause instanceof Error && cause.message === "rate-limit")
      return error("The model’s request limit has been reached. Please try later or email Jaimil.", 429);
    return error("The assistant is unavailable right now. Please try again later.", 502);
  }
}
