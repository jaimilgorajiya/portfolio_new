import { profile as p, projects } from "../../data";

const name = `${p.name} ${p.surname}`;
const section = (title: string, text: string, keywords = "") => ({ title, text, keywords });

// Only explicitly public facts belong in the index. No résumé or file ingestion.
export const documents = [
  section("About", `${name} is a ${p.role} based in ${p.location}. ${p.bio}`, "who introduction background location lives based city"),
  section("Availability", `${name} is ${p.available ? "open" : "not currently open"} to opportunities. Email: ${p.email}`, "hire hiring available job opportunity work together"),
  section("Contact", `Email: ${p.email}. GitHub: ${p.github}. LinkedIn: ${p.linkedin}. Résumé: ${p.resume}`, "reach connect contact resume cv"),
  section("Skills", p.skills.join(" · "), "technologies languages expertise frameworks stack proficient"),
  section("Experience", p.experience.map(([dates, company, body]) =>
    `${p.role} at ${company} (${dates}). ${body}`).join("\n"), "work employer current company professional career responsibilities employed"),
  section("Education", p.education.map(row => row.join(" · ")).join("\n"), "qualification college degree studied academic MCA BCA"),
  section("Projects", projects.map(q => `${q.name}: ${q.brief}`).join("\n"), "built build portfolio projects list examples"),
  ...projects.flatMap(q => [
    section(q.name, [q.type, q.brief, q.stack, q.live, q.code].filter(Boolean).join("\n"), "tech stack technologies"),
    section(q.name, `Problem: ${q.caseStudy.problem}\nSolution: ${q.caseStudy.solution}`, "challenge solved"),
    section(q.name, q.caseStudy.features.map(pair => pair.join(": ")).join("\n"), "features functionality"),
  ]),
];

const stop = new Set("a an and are as at be can did do does for from he her him his how i in is it jaimil gorajiya me of on or please s tell that the this to was what which with you your".split(" "));
function tokens(text: string) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/node\.js/g, "nodejs").match(/[\p{L}\p{N}]+/gu)?.filter(t => !stop.has(t)) ?? [];
}

const index = documents.map(d => tokens([d.title, d.text, d.keywords].join(" ")));
const meanLength = index.reduce((n, row) => n + row.length, 0) / index.length;

// BM25 keeps exact technical terms useful even when embeddings miss a name.
export function rank(query: string, similarities?: number[]) {
  const terms = [...new Set(tokens(query))].map(word => {
    const hits = index.filter(row => row.includes(word)).length;
    return { word, weight: Math.log((index.length + 1) / (hits + 0.5)) };
  });
  const lexical = index.map(row => terms.reduce((score, { word, weight }) => {
    const count = row.filter(t => t === word).length;
    return score + weight * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * row.length / meanLength));
  }, 0));
  const max = Math.max(1, ...lexical);
  return documents.map(({title, text}, i) => ({
    title, text, score: lexical[i] / max + (similarities?.[i] ?? 0),
  })).filter(d => d.score > 0).sort((a,b) => b.score - a.score)
    .slice(0, 4).map(({title,text}) => ({title,text}));
}
