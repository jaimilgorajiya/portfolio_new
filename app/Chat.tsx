import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Turn = { question: string; answer: string; error?: string };
const prompts = [
  ["Projects", "What has Jaimil built?"],
  ["Experience", "Where does he work?"],
  ["Hiring", "Is he available for hire?"],
];

export default function Chat() {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const follow = useRef(true);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns]);

  async function ask(value: string) {
    const question = value.trim();
    if (!question || busy) return;
    const previous = turns.filter(t => t.answer && !t.error).slice(-2);
    let answer = "";
    const update = (error?: string) => setTurns([...turns, {question, answer, error}]);
    follow.current = true;
    setBusy(true);
    setDraft("");
    update();
    input.current.focus();
    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/plain" },
        body: JSON.stringify({
          questions: [...previous.map(t => t.question), question],
          answers: previous.map(t => t.answer.slice(0, 480)),
        }),
      });
      if (response.ok && response.headers.get("content-type")?.includes("text/plain")) {
        const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
        while (true) {
          const part = await reader.read();
          if (part.done) break;
          answer += part.value;
          update();
        }
      } else {
        const result = await response.json();
        answer = result.answer ?? "";
        update(result.error);
      }
    } catch {
      update(answer ? "Reply interrupted. Please try again." : "Couldn’t reach the assistant. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="ask" onClick={() => { dialog.current.showModal(); input.current.focus(); }}>Ask J. ↗</button>
      <dialog ref={dialog} className="chat" aria-label="Jaimil’s AI assistant" data-lenis-prevent>
        <div className="chat-head">
          <Image src="/jaimil-window.png" alt="" loading="eager" width={42} height={42} />
          <div><strong>Ask J<span>.</span></strong><small>Jaimil’s AI assistant</small></div>
          {turns.length > 0 && <button aria-label="Clear chat" title="Clear chat" disabled={busy}
            onClick={() => {setTurns([]); setDraft(""); input.current.focus();}}>↺</button>}
          <button aria-label="Close chat" onClick={() => dialog.current.close()}>×</button>
        </div>
        <div className="chat-log" role="log" aria-busy={busy} ref={log} onScroll={e=>{
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
        }}>
          {!turns.length && <div className="chat-welcome">
            <h2>Curious about<br/>Jaimil<span>?</span></h2>
            <p>Ask about his work, background or next move.</p>
            <div>{prompts.map(([label, q]) => <button key={q} onClick={() => ask(q)}>{label}</button>)}</div>
          </div>}
          {turns.map((turn,i) => (
            <div key={i} className="chat-turn">
              <p className="question">{turn.question}</p>
              <p className="answer">{turn.answer || (!turn.error &&
                <span className="typing" aria-label="Thinking"><i/><i/><i/></span>)}
                {turn.error && <span role="alert">{turn.error}</span>}
              </p>
            </div>
          ))}
        </div>
        <form onSubmit={e => { e.preventDefault(); ask(draft); }}>
          <input ref={input} aria-label="Question about Jaimil" placeholder="Ask about Jaimil…" maxLength={400}
            value={draft} onChange={e => setDraft(e.target.value)} />
          <button aria-label="Send question" disabled={busy || !draft.trim()}>↑</button>
        </form>
        <div className="chat-note">Questions go to AI. Keep private details out.</div>
      </dialog>
    </>
  );
}
