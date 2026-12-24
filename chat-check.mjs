import {createServer} from "node:http";
import {spawn} from "node:child_process";
import {chromium} from "playwright";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";

const prompts = [];
const contexts = [];
let indexes = 0;
const mock = createServer(async (req,res)=>{
  let raw = "";
  for await(const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  res.setHeader("Content-Type","application/json");
  if (req.url === "/search") {
    const matches = body.query.includes("mascot")
      ? [{title:"What is the mascot of Jaimil?", text:"A red panda", score:0.8}] : [];
    res.end(JSON.stringify({matches}));
  } else if (body.input) {
    if(body.input.length > 1) indexes++;
    res.end(JSON.stringify({data:body.input.map((_,index)=>({index,embedding:[1,0]}))}));
  } else {
    if (JSON.parse(body.messages[1].content).question === "retry test" && !prompts.length) {
      prompts.push("empty");
      res.end(JSON.stringify({choices:[]}));
      return;
    }
    contexts.push(JSON.parse(body.messages[1].content));
    prompts.push(JSON.stringify(JSON.parse(body.messages[1].content).excerpts));
    if (body.stream) {
      res.setHeader("Content-Type","text/event-stream");
      res.write('data: {"choices":[{"delta":{"content":"Mock "}}]}\n\n');
      setTimeout(()=>res.end('data: {"choices":[{"delta":{"content":"response"}}]}\n\ndata: [DONE]\n\n'),250);
    } else res.end(JSON.stringify({choices:[{message:{content:"Mock response"}}]}));
  }
});
await new Promise(resolve=>mock.listen(0,"127.0.0.1",resolve));
const base = "http://127.0.0.1:3188";
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3188"],{
  env:{...process.env,RAG_URL:"http://127.0.0.1:"+mock.address().port,RAG_TOKEN:"mock".repeat(10),OPENROUTER_API_KEY:"",CHAT_BASE_URL:"http://127.0.0.1:"+mock.address().port+"/v1",CHAT_MODEL:"test",CHAT_EMBEDDING_MODEL:"test",CHAT_API_KEY:""},
  stdio:"inherit"
});
let browser;
try {
  for(let i=0;i<50;i++){
    try {await fetch(base);break} catch {await delay(100)}
  }
  const ask = async question => (await fetch(base+"/api/chat", {
    method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({questions:[question]}),
  })).json();
  assert.deepEqual(Object.keys(await ask("Hii")), ["answer"]);
  for (const question of ["What is the mascot of Jaimil Gorajiya?", "Jaimil’s mascot"])
    assert.equal((await ask(question)).answer,"A red panda");
  for (const q of ["What has Jaimil built?", "Where does he work?"])
    assert.ok((await ask(q)).answer);
  assert.equal(prompts.length,0);
  assert.equal((await ask("retry test")).answer,"Mock response");
  assert.equal(prompts.length,2);
  browser=await chromium.launch({channel:"chrome"});
  for(const width of [390,1440]){
    const page=await browser.newPage({viewport:{width,height:780}});
    page.setDefaultTimeout(4000);
    await page.goto(base,{waitUntil:"networkidle"});
    await page.click(".ask");
    for(const [q,term] of [["Who is his employer?","Iflora Info"],["Tell me about Inventory","barcode"],["What technology does it use?","Web Speech API"]]){
      await page.fill(".chat input",q);
      await page.press(".chat input","Enter");
      await page.locator(".chat-log div:last-child p:last-child").filter({hasText:"Mock response"}).waitFor();
      assert.equal(await page.getByText(/Consulted ·/).count(), 0);
      assert.ok(prompts.at(-1).includes(term),term);
      const last = contexts.at(-1);
      if (q.includes("does it")) {
        assert.equal(last.project,"Inventory");
        assert.equal(last.history.at(-1).answer,"Mock response");
        assert.ok(last.excerpts.every(d=>d.title==="Inventory"));
      } else assert.deepEqual(last.history, []);
    }
    await page.click('[aria-label="Clear chat"]');
    assert.equal(await page.locator(".question").count(),0);
    await page.keyboard.press("Escape");
    await page.close();
  }
  assert.equal(indexes,1);
  console.log("Chat UI, retrieval, follow-up and embedding cache passed.");
} finally {
  await browser?.close();
  app.kill();
  mock.close();
}
