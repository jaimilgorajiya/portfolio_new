import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {createServer} from "node:http";
import {setTimeout as delay} from "node:timers/promises";

let requests = 0;
const provider = createServer((req, res) => {
  req.resume();
  requests++;
  if (requests === 1) {
    res.writeHead(429, {"Retry-After":"1"});
    return res.end();
  }
  if (requests === 3) {
    res.writeHead(200, {"Content-Type":"text/event-stream"});
    return res.end('data: {"error":{"code":429}}\n\n');
  }
  res.end(JSON.stringify({choices:[{message:{content:"Recovered"}}]}));
});
await new Promise(resolve => provider.listen(0,"127.0.0.1",resolve));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next","start","-H","127.0.0.1","-p","3197"],{
  env:{...process.env,OPENROUTER_API_KEY:"",CHAT_BASE_URL:"http://127.0.0.1:"+provider.address().port,
    CHAT_MODEL:"test",CHAT_API_KEY:"",CHAT_EMBEDDING_MODEL:"",RAG_URL:"",RAG_TOKEN:""},
  stdio:"inherit"
});
const base="http://127.0.0.1:3197";
async function ask(question, previous = []) {
  const response=await fetch(base+"/api/chat",{method:"POST",headers:{"Content-Type":"application/json",Accept:"text/plain"},
    body:JSON.stringify({questions:[...previous, question]})});
  assert.equal(response.status,200);
  return (await response.json()).answer;
}
try {
  for(let i=0;i<50;i++){
    try {await fetch(base);break} catch {await delay(100)}
  }
  assert.match(await ask("Tell me about Inventory"),/Inventory/);
  assert.match(await ask("Who is his employer?"),/Iflora/);
  for (const question of ["is jaimil a good developer", "How good is he as a developer?", "Is Jaimil a skilled programmer?"]) {
    assert.match(await ask(question, ["What has Jaimil built?"]), /HR & Payroll/);
  }
  assert.equal(requests,1);
  await delay(1100);
  assert.equal(await ask("Who is his employer?"),"Recovered");
  assert.match(await ask("Tell me about Inventory"),/Inventory/);
  assert.match(await ask("Who is his employer?"),/Iflora/);
  assert.equal(requests,3);
  console.log("HTTP and streaming quota fallback, cooldown and recovery passed.");
} finally {
  app.kill();
  provider.closeAllConnections();
  provider.close();
}
