function metric(text: string) {
  if (/\b(mark\s*sh[a-z]{2,5}|report card|semester[- ]wise marks)\b/i.test(text)) return "sheet";
  if (/\bpercent(age)?\b|%/i.test(text)) return "percentage";
  if (/\bsgpa\b/i.test(text)) return "sgpa";
  if (/\bcgpa\b/i.test(text)) return "cgpa";
  if (/\b(marks?|scores?|total|results?)\b/i.test(text)) return "marks";
}

const semesters = ["I", "II", "III", "IV", "V", "VI"];
const ordinals = ["first", "second", "third", "fourth", "fifth", "sixth"];

function semesterOf(text: string) {
  const normalized = text.toLowerCase().replace(/[-.:#]/g, " ");
  const token = normalized.match(/\bsem(?:ester)?\s*(\d+|[ivx]+|first|second|third|fourth|fifth|sixth)(?:st|nd|rd|th)?\b/)?.[1]
    ?? normalized.match(/\b(\d+|[ivx]+|first|second|third|fourth|fifth|sixth)(?:st|nd|rd|th)?\s*sem(?:ester)?\b/)?.[1];
  if (!token) return;
  if (/^\d+$/.test(token)) return Number(token);
  return Math.max(semesters.indexOf(token.toUpperCase()), ordinals.indexOf(token)) + 1;
}

export function degreeRequest(questions: string[]) {
  const q = questions.at(-1)!.trim();
  const previous = questions.at(-2) ?? "";
  if (/\b(10th|12th|ssc|hsc|class (10|12))\b/i.test(q)) return;
  const named = q.match(/\b[mb]ca\b/i)?.[0];
  const sem = semesterOf(q);
  const follow = /^(?:(?:what about|and|how about|his) )?(?:percentage|percent|marks?|results?|score|[cs]gpa|mark\s*sheet|%)\??$/i.test(q);
  const prior = /\b[mb]ca\b/i.test(previous) ? previous :
    semesterOf(previous) !== undefined || /^(marks?|percentage|sgpa|cgpa|marksheet)\??$/i.test(previous) ? questions.at(-3) : undefined;
  const degree = named ?? (follow || sem !== undefined ? prior?.match(/\b[mb]ca\b/i)?.[0] : undefined);
  if (!degree) return;
  const semester = sem ?? (!named && follow ? semesterOf(previous) : undefined);
  const inherit = /^(what about |and |how about )?[mb]ca[?.!]*$/i.test(q) || sem !== undefined;
  const kind = metric(q) ?? (inherit ? metric(previous) : undefined) ?? (sem !== undefined ? "sheet" : undefined);
  if (!kind) return;
  return {degree: degree.toUpperCase(), semester, kind};
}

function semesterAnswer(degree: string, semester: number, kind: string, earned: string, total: string, sgpa: string) {
  const label = degree + " Sem " + semesters[semester - 1];
  const marks = earned + "/" + total;
  if (kind === "cgpa") return "I couldn’t verify a cumulative GPA for " + label + ".";
  const value = kind === "percentage" ? Number((100 * Number(earned) / Number(total)).toFixed(2)) + "%" :
    kind === "sgpa" ? "SGPA " + sgpa : kind === "marks" ? marks : marks + " · SGPA " + sgpa;
  return label + " — " + value;
}

export function bcaAnswer(kind: string, matches: {title: string; text: string}[], semester?: number) {
  const results = new Set<string>();
  for (const {title, text} of matches) {
    // The summary may span overlapping passages in the original and redacted copies.
    const source = title.replace(/[-_ ]redacted/i, "");
    const heading = matches.find(m => m.title === source &&
      /DOCUMENT \d+: BCA Semester VI\b/i.test(m.text));
    const id = heading?.text.match(/DOCUMENT (\d+): BCA Semester VI\b/i)?.[1];
    const start = text.search(/DOCUMENT \d+: BCA Semester VI\b/i);
    const [summary, next] = text.slice(start < 0 ? 0 : start + "DOCUMENT ".length).split(/DOCUMENT (\d+):/i);
    if (!/\bBCA\b/i.test(title + " " + summary) && !(id && Number(next) === Number(id) + 1)) continue;
    if (/\bMCA\b/i.test(summary)) continue;
    const rows = [...summary.matchAll(/\bSem ([IV]+):\s*\d+,\s*[\d.]+,\s*(\d+(?:\.\d+)?),\s*(\d+)\/(\d+)/gi)];
    if (rows.map(r => r[1]).join() !== "I,II,III,IV,V,VI" ||
        rows.some(r => !+r[4] || +r[3] > +r[4] || +r[2] > 10)) continue;
    if (title !== source && !matches.some(m => m.title === source &&
        rows.slice(1).every(row => m.text.includes(row[0])))) continue;
    if (semester !== undefined) {
      const row = rows[semester - 1];
      if (row) results.add(semesterAnswer("BCA", semester, kind, row[3], row[4], row[2]));
      continue;
    }
    if (kind === "sgpa") return "Which BCA semester do you mean?";
    const sum = (index: number) => rows.reduce((n, row) => n + Number(row[index]), 0);
    const cgpa = summary.match(/\bCGPA:\s*(\d+(?:\.\d+)?)/i)?.[1];
    if (kind === "cgpa") {
      if (cgpa) results.add(cgpa);
    } else if (kind === "percentage") {
      results.add(Number((100 * sum(3) / sum(4)).toFixed(2)) + "% across all six BCA semesters.");
    } else if (kind === "sheet") {
      results.add(["BCA" + (cgpa ? " · CGPA " + cgpa : ""),
        ...rows.map(r => "Sem " + r[1] + " — " + r[3] + "/" + r[4])].join("\n"));
    } else results.add(sum(3) + "/" + sum(4));
  }
  return results.size === 1 ? [...results][0] : "I couldn’t verify that BCA result.";
}

type Passage = {title?: string; text: string};

export async function lookupMca(kind: string, semester: number | undefined, search: (query: string) => Promise<Passage[]>) {
  const records = await search("MCA Academic Records Final CGPA Semester Credits GPE SGPA Maximum Marks Obtained Marks");
  const full = mcaSummary(kind, records, semester);
  if (full) return full;
  // The standalone statement is indexed by subject names, separately from the summary.
  if (kind !== "cgpa" && (semester === undefined || semester === 1)) {
    const statement = await search("MCA Semester I Data Science Computer Networks Cloud Computing AI and Applications Python Framework Advanced RDBMS");
    records.push(...statement);
  }
  const answer = mcaAnswer(kind, records, semester);
  return kind === "sheet" && semester === undefined && answer.startsWith("MCA Sem I —")
    ? answer + "\nOnly Semester I could be verified." : answer;
}

function mcaSummary(kind: string, matches: Passage[], semester?: number) {
  const summaries = new Set<string>();
  for (const {title, text} of matches) {
    if (!/\bMCA\b/i.test((title ?? "").replaceAll("_", " ") + " " + text)) continue;
    const rows = [...text.matchAll(/Semester\s+([IV]+)\s*\|\s*\d+\s*\|\s*[\d.]+\s*\|\s*(\d+(?:\.\d+)?)\s*\|\s*(\d+)\s*\|\s*(\d+)/gi)];
    if (rows.map(row => row[1].toUpperCase()).join() !== "I,II,III,IV" ||
        rows.some(row => +row[2] > 10 || !+row[3] || +row[4] > +row[3])) continue;
    const cgpa = text.match(/Final CGPA:\s*(\d+(?:\.\d+)?)/i)?.[1];
    const sum = (i: number) => rows.reduce((n, row) => n + Number(row[i]), 0);
    const row = semester === undefined ? undefined : rows[semester - 1];
    if (semester !== undefined) {
      if (row) summaries.add(semesterAnswer("MCA", semester, kind, row[4], row[3], row[2]));
    } else if (kind === "cgpa") {
      if (cgpa && +cgpa <= 10) summaries.add(cgpa);
    } else if (kind === "percentage") {
      summaries.add(Number((100 * sum(4) / sum(3)).toFixed(2)) + "% across all four MCA semesters.");
    } else if (kind === "marks") {
      summaries.add(sum(4) + "/" + sum(3));
    } else {
      summaries.add(["MCA" + (cgpa && +cgpa <= 10 ? " · CGPA " + cgpa : ""),
        ...rows.map(r => "Sem " + r[1] + " — " + (kind === "sgpa" ? "SGPA " + r[2] : r[4] + "/" + r[3]))].join("\n"));
    }
  }
  if (summaries.size) return summaries.size === 1 ? [...summaries][0] : "I couldn’t verify that MCA result.";

}

export function mcaAnswer(kind: string, matches: Passage[], semester?: number) {
  const full = mcaSummary(kind, matches, semester);
  if (full) return full;
  const results = new Set<string>();
  for (const {text} of matches) {
    for (const section of text.split(/DOCUMENT \d+:/i)) {
      const heading = section.search(/\bMCA Semester I\b/i);
      if (heading < 0) continue;
      const record = section.slice(heading);
      const total = record.match(/Total:\s*(\d+) out of (\d+)\s*\|[^|]*\|[^|]*\|\s*SGPA:\s*(\d+(?:\.\d+)?)/i);
      if (!total || !+total[2] || +total[1] > +total[2] || +total[3] > 10) continue;
      if (semester === undefined || semester === 1)
        results.add(semesterAnswer("MCA", 1, kind, total[1], total[2], total[3]));
    }
  }
  if (kind === "cgpa") return "I couldn’t verify an overall MCA CGPA.";
  if (results.size !== 1) return "I couldn’t verify that MCA result.";
  return [...results][0];
}
