"use client";

import { useState } from "react";
import Chat from "../Chat";

type Entry = { id?: string; title: string; category: string; body: string; published: boolean };
type Match = { title: string; category: string; text: string; score: number };
const blank: Entry = { title: "", category: "General", body: "", published: false };

export default function Dashboard({auth, local}: {
  auth: {url: string; key: string} | null; local: boolean;
}) {
  const [token, setToken] = useState("");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [entry, setEntry] = useState<Entry>(blank);
  const [store, setStore] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const categories = [...new Set(entries.map(e => e.category))].sort();

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Try again."); }
    finally { setBusy(false); }
  }

  async function api(action: string, body: object, credential = token) {
    const file = body instanceof FormData;
    const response = await fetch("/api/knowledge/" + action, {
      method: "POST",
      headers: { Authorization: "Bearer " + credential, ...(!file && {"Content-Type":"application/json"}) },
      body: file ? body : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error || "Request failed.");
    return data;
  }

  async function reload(key = token) {
    const data = await api("list", {}, key);
    setEntries(data.entries);
    setStore(data.store);
    setFilter("");
    setMatches(null);
  }

  async function login(form: FormData) {
    let key = String(form.get("password"));
    if (auth) {
      const res = await fetch(auth.url + "/auth/v1/token?grant_type=password", {
        method: "POST", headers: {apikey: auth.key, "Content-Type":"application/json"},
        body: JSON.stringify({email: form.get("email"), password:key}),
      });
      if (!res.ok) throw Error("Check your email and password.");
      key = (await res.json()).access_token;
    }
    await reload(key);
    setToken(key);
  }

  async function save(published: boolean) {
    if (published && !confirm("Make this entry available to visitors and the AI provider?")) return;
    const {id} = await api("save", {...entry, published});
    setEntry({...entry, id, published});
    await reload();
    setMessage(published ? "Published and indexed." : "Saved privately. Excluded from search.");
  }

  return (
    <main className="admin">
      <div className="admin-bar">
        <a href="/"><small>← Portfolio</small></a>
        {token && <button onClick={() => location.reload()}>Sign out ×</button>}
      </div>
      <h1>Ask J<span>.</span></h1>
      <small>Knowledge base / {token ? store : "Private access"}</small>
      {token && local && (
        <p>{store === "Postgres"
          ? "Connected to PostgreSQL. Saves, edits and deletions affect the connected database directly."
          : "Saved on this Mac in SQLite. Entries are not synced to production."}</p>
      )}
      <div role="status">{busy ? "Working…" : message}</div>
      {!token ? (
        auth || local ? <form className="login" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          run(() => login(form));
        }}>
          {auth && <label>Email<input name="email" type="email" required autoComplete="username" /></label>}
          <label>{auth ? "Password" : "Local admin key"}
            <input name="password" type="password" required autoComplete="current-password" />
          </label>
          <button className="primary" disabled={busy}>Sign in ↗</button>
        </form> : <p>Administrator sign-in is disabled until Supabase Auth is configured.</p>
      ) : (
        <fieldset disabled={busy}>
          <aside>
            <small>{entries.length} entries · {entries.filter(e=>e.published).length} public</small>
            <button className="primary" onClick={() => {setEntry(blank);setMessage("");}}>+ New entry</button>
            <details>
              <summary>Saved entries</summary>
              <select aria-label="Filter categories" value={filter} onChange={e=>setFilter(e.target.value)}>
                <option value="">All categories</option>
                {categories.map(c=><option key={c}>{c}</option>)}
              </select>
              {entries.filter(e=>!filter || e.category===filter).map(e=>(
                <button className="record" key={e.id} aria-pressed={entry.id===e.id}
                  onClick={()=>{setEntry(e);setMessage("");}}>
                  <small>{e.published ? "Public" : "Draft"} / {e.category}</small>{e.title}
                </button>
              ))}
            </details>
          </aside>
          <div>
            <h2>{entry.id ? "Edit entry" : "New entry"}</h2>
            {!entry.id && <label>Import text · PDF, DOCX, TXT or MD · 4 MB max
              <input type="file" accept=".pdf,.docx,.txt,.md" onChange={e=>{
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || (entry.body && !confirm("Replace this text with the document?"))) return;
                run(async()=>{
                  if(file.size > 4000000) throw Error("Use a file smaller than 4 MB.");
                  const form = new FormData();
                  form.append("file",file);
                  const result = await api("extract",form);
                  setEntry({...entry, title:entry.title || file.name.slice(0,100), body:result.body});
                  setMessage("Review the extracted text and remove any private details before publishing.");
                });
              }}/>
            </label>}
            <label>Title or FAQ question<input maxLength={100} value={entry.title}
              onChange={e=>setEntry({...entry,title:e.target.value})} /></label>
            <label>Category<input list="categories" maxLength={60} value={entry.category}
              onChange={e=>setEntry({...entry,category:e.target.value})} /></label>
            <datalist id="categories">{categories.map(c=><option key={c}>{c}</option>)}</datalist>
            <label>Knowledge or answer<textarea rows={8} maxLength={50000} value={entry.body}
              onChange={e=>setEntry({...entry,body:e.target.value})} /></label>
            <small>Published text can appear in public answers.</small>
            <div className="admin-bar">
              <button onClick={()=>run(()=>save(false))}>{entry.published ? "Unpublish & save" : "Save draft"}</button>
              <button className="primary" onClick={()=>run(()=>save(true))}>{entry.published ? "Update & reindex" : "Publish & index"}</button>
              {entry.id && <button onClick={()=>run(async()=>{
                if(!confirm("Permanently delete this entry and its index?")) return;
                await api("delete",{id:entry.id});
                setEntry(blank);
                await reload();
                setMessage("Deleted.");
              })}>Delete</button>}
            </div>
            <h2>Test retrieval</h2>
            <form onSubmit={e=>{
              e.preventDefault();
              const query = new FormData(e.currentTarget).get("query");
              run(async()=>setMatches((await api("search",{query})).matches));
            }}>
              <input aria-label="Test question" name="query" required maxLength={400} placeholder="Ask about published entries…" />
              <button>Search public entries ↗</button>
            </form>
            {matches?.length === 0 && <p>No close matches.</p>}
            {matches?.map((m,i)=><div key={i}><small>{m.title} / Similarity {m.score}</small><p>{m.text}</p></div>)}
            <Chat />
          </div>
        </fieldset>
      )}
    </main>
  );
}
