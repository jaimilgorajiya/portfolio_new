import assert from "node:assert/strict";
import { bcaAnswer, degreeRequest, mcaAnswer } from "./app/api/chat/degree.ts";

assert.equal(degreeRequest(["percentage of 10th standard", "what about bca"])?.kind, "percentage");
assert.equal(degreeRequest(["bca markshher"])?.kind, "sheet");
assert.equal(degreeRequest(["bca marksheet"])?.kind, "sheet");
assert.equal(degreeRequest(["bca marksheet", "cgpa"])?.kind, "cgpa");
assert.equal(degreeRequest(["bca marksheet", "mca percentage"])?.degree, "MCA");
const text = ["I","II","III","IV","V","VI"].map((sem,i) =>
  "Sem " + sem + ": 20, 100, 5, " + (50+i) + "/100").join(" ") + " CGPA: 5.1";
const record = {title:"BCA", text};
assert.equal(bcaAnswer("percentage", [record]), "52.5% across all six BCA semesters.");
assert.equal(bcaAnswer("cgpa", [record]), "5.1");
assert.match(bcaAnswer("sheet", [record]), /Sem VI — 55\/100/);
assert.match(bcaAnswer("percentage", [{title:"MCA",text}]), /couldn’t verify/);
assert.match(bcaAnswer("percentage", [record,{title:"BCA",text:text.replace("55/", "65/")}]), /couldn’t verify/);


const mca = {text: "MCA Semester I Total: 400 out of 500 | Credits: 20 | GPE: 160 | SGPA: 8.00"};
assert.equal(degreeRequest(["bca marksheet", "mca marksheet"])?.kind, "sheet");
assert.equal(degreeRequest(["mca marksheet", "percentage"])?.kind, "percentage");
assert.equal(mcaAnswer("sheet", [record, mca]), "MCA Sem I — 400/500 · SGPA 8.00");
assert.equal(mcaAnswer("percentage", [mca]), "MCA Sem I — 80%");
assert.match(mcaAnswer("cgpa", [mca]), /couldn’t verify/);
assert.match(mcaAnswer("sheet", [record]), /couldn’t verify/);
assert.equal(degreeRequest(["MCA semester II marks"])?.semester, 2);

for (const [i, roman] of ["I","II","III","IV","V","VI"].entries()) {
  for (const phrase of ["sem " + (i+1), "sem" + (i+1), "semester " + roman]) {
    const request = degreeRequest(["bca " + phrase + " marksheet"]);
    assert.equal(request.semester, i+1);
    assert.equal(bcaAnswer(request.kind, [record], request.semester),
      "BCA Sem " + roman + " — " + (50+i) + "/100 · SGPA 5");
  }
}
assert.deepEqual(degreeRequest(["mca sem 1 mark"]), {degree:"MCA", semester:1, kind:"marks"});
assert.equal(mcaAnswer("marks", [mca], 1), "MCA Sem I — 400/500");
assert.match(mcaAnswer("marks", [mca], 2), /couldn’t verify/);
assert.deepEqual(degreeRequest(["bca marks", "2nd sem", "percentage"]), {degree:"BCA", semester:2, kind:"percentage"});
assert.equal(degreeRequest(["BCA first semester SGPA"]).semester, 1);
assert.equal(degreeRequest(["bca marks", "10th score", "percentage"]), undefined);
const summary = {title:"MCA_Academic_Records.txt", text:["I","II","III","IV"].map((sem,i) =>
  "Semester " + sem + " | 24 | 180 | 7.50 | 600 | " + (450+i)).join(" ") + " Final CGPA: 7.50"};
assert.equal(mcaAnswer("cgpa", [summary]), "7.50");
assert.equal(mcaAnswer("marks", [summary], 3), "MCA Sem III — 452/600");
assert.equal(mcaAnswer("marks", [summary]), "1806/2400");
assert.match(mcaAnswer("sheet", [summary]), /Sem IV — 453\/600/);

import { lookupMca } from "./app/api/chat/degree.ts";
const request = degreeRequest(["Hii", "Can you give me mca marksheet of jaimil"]);
assert.equal(request.degree, "MCA");
assert.equal(request.kind, "sheet");
const partial = await lookupMca(request.kind, request.semester, async query =>
  query.includes("Data Science") ? [mca] : [record]);
assert.equal(partial, "MCA Sem I — 400/500 · SGPA 8.00\nOnly Semester I could be verified.");
assert.match(await lookupMca("sheet", undefined, async () => [summary]), /Sem IV — 453\/600/);
assert.match(await lookupMca("marks", 2, async () => [mca]), /couldn’t verify/);
