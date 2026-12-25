import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type Turn = { question: string; answer: string; error?: string };
const prompts = [
  ["Projects", "What has Jaimil built?"],
  ["Experience", "Where does he work?"],
  ["Hiring", "Is he available for hire?"],
];

export default function Chat() {
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const follow = useRef(true);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  function minimize() {
    setOpen(false);
    launcher.current?.focus({preventScroll: true});
  }

  useEffect(() => {
    if (!open) return;
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport) return;
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      panel.current?.style.setProperty("--keyboard", inset + "px");
      panel.current?.style.setProperty("--visible", viewport.height + "px");
      if (follow.current) log.current.scrollTop = log.current.scrollHeight;
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    if (matchMedia("(pointer: fine)").matches) input.current.focus({preventScroll: true});
    else panel.current?.focus({preventScroll: true});
    return () => {
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, [open]);

  useEffect(() => {
    if (open && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [turns, open]);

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
      <button className="ask pixel-prompt" ref={launcher} aria-expanded={open} aria-controls="ask-panel"
        aria-label={open ? "Minimize chat" : "Ask J."} onClick={() => open ? minimize() : setOpen(true)}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {open ? <path d="m6 9 6 6 6-6"/> : <path d="M20 15a4 4 0 0 1-4 4H9l-6 3V7a4 4 0 0 1 4-4h9a4 4 0 0 1 4 4zM8 9h7m-7 4h4"/>}
        </svg>
        {!open && "Ask J."}
      </button>
      <div id="ask-panel" ref={panel} hidden={!open} role="dialog" tabIndex={-1}
        className="chat" aria-label="Jaimil’s AI assistant" data-lenis-prevent
        onKeyDown={e => { if (e.key === "Escape") minimize(); }}>
        <div className="chat-head">
          <Image src="/jaimil-window.png" alt="" loading="eager" width={42} height={42} />
          <div><strong>Ask J<span>.</span></strong><small>Jaimil’s AI assistant</small></div>
          {turns.length > 0 && <button aria-label="Clear chat" title="Clear chat" disabled={busy}
            onClick={() => {setTurns([]); setDraft(""); input.current.focus();}}>↺</button>}
          <button aria-label="Close chat" title="Minimize chat" onClick={minimize}>×</button>
        </div>
        <div className="chat-log" role="log" aria-busy={busy} ref={log} onScroll={e=>{
          const el = e.currentTarget;
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 50;
        }}>
          {!turns.length && <div className="chat-welcome">
            <p className="answer">Hi, I’m Ask J, Jaimil’s personal chatbot! 👋<br/>What would you like to know about him?</p>
            <div>{prompts.map(([label, q]) => <button key={q} onClick={() => ask(q)}>{label}<span aria-hidden="true">↗</span></button>)}</div>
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
          <button aria-label="Send question" disabled={busy || !draft.trim()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 20V4m-7 7 7-7 7 7"/>
            </svg>
          </button>
        </form>
        <div className="chat-note">Questions go to AI. Keep private details out.</div>
      </div>
    </>
  );
}
