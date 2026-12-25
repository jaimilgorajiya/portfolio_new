import { degreeRequest, bcaAnswer, lookupMca } from "./degree";
import { conversation, instructions, quickReply, portfolioReply } from "./conversation";
import { streamAnswer } from "./stream";
import { documents, rank } from "./knowledge";

import { configured, rag } from "../rag";
import { chat } from "./config";

const { base, model, key, embedding } = chat;

let resumeAt = 0;

async function request(path: string, payload: object, signal: AbortSignal) {
  const response = await fetch(`${base}/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify(payload),
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (response.status === 429) {
    const retry = response.headers.get("retry-after") ?? "";
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry);
    resumeAt = Math.max(resumeAt, until > Date.now() ? until : Date.now() + 60000);
    throw Error("rate-limit");
  }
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
  if (!embedding || Date.now() < resumeAt) return rank(query);
  try {
    vectors ??= embed(documents.map(d => d.title + "\n" + d.text), signal)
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

// Only shortcut an unambiguous total from the requested school exam.
function scoreRequest(question: string) {
  const sheet = /\b(mark\s*sheet|report card|subject[- ]?wise marks)\b/i.test(question);
  const percent = /\b(percent|percentage)\b|%/i.test(question);
  if (!sheet && ((!percent && !/\b(score|marks|results?|scored)\b/i.test(question)) ||
      question.toLowerCase().replace(/^and\s+/, "").replace(/%/g, "").replace(/\b(percent|percentage|tell|me|please|what|is|was|did|how|many|much|the|his|he|jaimil|gorajiya|s|of|in|for|class|standard|std|10th|10|tenth|ssc|12th|12|twelfth|hsc|total|overall|score|results?|scored|marks|exam|exams|get)\b/g, "")
        .replace(/[\s?.!'’]/g, ""))) return;
  const tenth = /\b(10th|tenth|ssc|class 10)\b/i;
  const twelfth = /\b(12th|twelfth|hsc|class 12)\b/i;
  if (tenth.test(question) === twelfth.test(question)) return;
  const [exam, other] = tenth.test(question) ? [tenth, twelfth] : [twelfth, tenth];
  return { exam, other, percent, sheet, standard: exam === tenth ? "10th" : "12th" };
}

function schoolScore(request: NonNullable<ReturnType<typeof scoreRequest>>, matches: Match[]) {
  const { exam, other, percent } = request;
  const scores = new Set<string>();
  const breakdowns = new Set<string>();
  for (const { title, text } of matches) {
    const source = title + " " + text;
    if (!exam.test(source) || other.test(source)) continue;
    // A chunk can start with the previous exam’s total before the next heading.
    const record = exam.test(title) ? text : text.slice(text.search(exam));
    if (request.sheet) {
      // Only display subject rows that reconcile with the published total.
      const rows = [...record.matchAll(/\b(?:Grade|[A-F]\d)\s+([A-Za-z &]{2,45})\s+\(\d{2,3}\):\s*(?:\d+\s*\+\s*\d+\s*=\s*)?(\d{1,3}),/g)];
      const total = record.match(/\bTotal:\s*(\d+) out of (\d+)/i);
      if (total && rows.length && rows.length * 100 === +total[2] &&
          rows.every(row => +row[2] <= 100) && rows.reduce((sum, row) => sum + Number(row[2]), 0) === +total[1])
        breakdowns.add(rows.map(row => row[1].replace(/ (FL|SL)$/, "") + " — " + row[2]).join("\n"));
    }
    for (const match of record.matchAll(/\b(\d{1,4})\s*(?:out of|\/)\s*(\d{3,4})\b/gi)) {
      if (+match[2] > 100 && +match[1] <= +match[2]) scores.add(match[1] + "/" + match[2]);
    }
  }
  if (scores.size !== 1) return;
  const [score] = scores;
  if (request.sheet) {
    const header = request.standard + " standard · " + score;
    return breakdowns.size === 1 ? header + "\n" + [...breakdowns][0] : header + "\nI couldn’t verify the subject marks.";
  }
  const [earned, total] = score.split("/").map(Number);
  return percent ? Number((earned * 100 / total).toFixed(2)) + "%" : score;
}

function faqAnswer(question: string, matches: Match[]) {
  const key = topic(question);
  if (!key || /[^\x00-\x7f’]/.test(question)) return;
  const exact = matches.filter(m => m.score >= 0.6 && topic(m.title) === key &&
    /^(who|what)\b/i.test(m.title) && m.text.length <= 350);
  if (exact.length && exact.every(m => m.text === exact[0].text)) return exact[0];
}

async function searchKnowledge(query: string, signal: AbortSignal): Promise<Match[] | null> {
  try {
    const response = await rag("search", JSON.stringify({query}), "application/json",
      signal);
    if (!response.ok) {
      console.warn("Knowledge search failed", {status: response.status});
      return null;
    }
    const { matches } = await response.json();
    if (!Array.isArray(matches)) throw Error("Invalid search response");
    return matches;
  } catch (error) {
    console.warn("Knowledge search failed", {
      reason: signal.aborted ? "deadline or cancellation" : error instanceof Error ? error.name : "unknown",
    });
    return null;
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
    const requestInfo = degreeRequest(questions);
    if (requestInfo) {
      const {degree, kind, semester} = requestInfo;
      const deadline = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
      const search = async (query: string) => configured ? (await searchKnowledge(query, deadline) ?? []) : [];
      const answer = degree === "MCA"
        ? await lookupMca(kind, semester, search)
        : bcaAnswer(kind, await search("BCA Semester VI Statement of Marks with all-semester summary CGPA"), semester);
      return Response.json({answer});
    }
    const turn = conversation(questions, answers);
    if (turn.answer) return Response.json({answer: turn.answer});
    const {question, query, history, project} = turn;
    if (project && /^(tell me (more )?about |more (on|about) )?(the )?(first|second|third|fourth|last) (one|project|app|tool)[.!?]*$/i.test(question))
      return Response.json({answer: project.name + " — " + project.brief});
    const examQuery = /\b(10th|12th|ssc|hsc|tenth|twelfth|class 10|class 12)\b/i;
    const priorExam = questions.at(-2)?.match(examQuery)?.[0];
    const followup = question.match(/^(?:and |what about )?(?:his )?(percentage|marks|score|results?|mark\s*sheet|report card)\??$/i);
    const marks = scoreRequest(priorExam && followup ? priorExam + " " + followup[1] : question);
    const searchQuery = marks ? "Tell me the " + marks.standard + " standard score of Jaimil" : query;
    // Give knowledge-only questions time to finish without slowing profile lookups.
    const local = project ? documents.filter(d => d.title === project.name) : rank(query);
    const lookup = AbortSignal.any([signal, AbortSignal.timeout(marks || !local.length ? 15000 : 2000)]);
    const [context, matches] = await Promise.all([
      project || !embedding ? local : retrieve(query, lookup),
      configured ? searchKnowledge(searchQuery, lookup) : [],
    ]);
    if (matches === null && marks)
      return error("I couldn’t reach the knowledge base. Please try again.", 503);
    if (matches === null && !local.length)
      return Response.json({answer: portfolioReply(question, project)});
    // Identical answers can have different FAQ titles. Match before deduplicating.
    const personal = matches ?? [];
    const score = marks && schoolScore(marks, personal);
    if (score) return Response.json({answer: score});
    const faq = faqAnswer(question, personal);
    if (faq) return Response.json({answer: faq.text});
    const unique = personal.filter((m, i) => personal.findIndex(other => other.text === m.text) === i);
    const excerpts = [...unique.map(({title, text}) => ({title, text})), ...context];
    if (!excerpts.length)
      return Response.json({answer: "I couldn’t find that in Jaimil’s published information. Could you give me a little more detail?"});
    // Share the first-token deadline across retries, then let the stream finish.
    const fallback = () => Response.json({answer: portfolioReply(question, project)});
    if (!base || !model || Date.now() < resumeAt) return fallback();
    const generation = new AbortController();
    const deadline = setTimeout(() => generation.abort(), 8000);
    const modelSignal = AbortSignal.any([signal, generation.signal]);
    const payload = {
      ...(req.headers.get("accept") === "text/plain" ? {stream: true} : {}),
      model, temperature: 0.2, max_tokens: 1500,
      messages: [
        { role: "system", content: instructions },
        { role: "user", content: JSON.stringify({ excerpts, history, project: project?.name, question }) },
      ],
    };
    try {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await request("chat/completions", payload, modelSignal);
          if (response.headers.get("content-type")?.includes("text/event-stream"))
            return await streamAnswer(response);
          const result = await response.json();
          const answer = result.choices?.[0]?.message?.content;
          if (Number(result.error?.code) === 429) throw Error("rate-limit");
          if (typeof answer !== "string" || !answer.trim()) throw Error("Empty reply");
          return Response.json({answer: answer.trim()});
        } catch (cause) {
          const reason = cause instanceof Error ? cause.message : "";
          const retryable = reason === "Empty reply" || /^Provider HTTP 5/.test(reason) || cause instanceof TypeError;
          console.warn("Chat generation failed", signal.aborted ? "aborted" :
            /^(Provider HTTP \d{3}|Empty reply|rate-limit)$/.test(reason) ? reason : "request error");
          if (reason === "rate-limit") {
            if (resumeAt <= Date.now()) resumeAt = Date.now() + 60000;
            return fallback();
          }
          if (signal.aborted) throw cause;
          if (generation.signal.aborted || attempt || !retryable) return fallback();
        }
      }
    } finally {
      clearTimeout(deadline);
    }
  } catch {
    return error("The assistant is unavailable right now. Please try again later.", 502);
  }
}
