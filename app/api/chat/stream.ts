// Read complete SSE lines even when the network splits a UTF-8 character or event.
async function* tokens(response: Response): AsyncGenerator<string, undefined> {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += value ?? "";
      const lines = buffer.split("\n");
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return;
        if (!data) continue;
        const event = JSON.parse(data);
        if (Number(event.error?.code ?? event.choices?.[0]?.error?.code) === 429) throw Error("rate-limit");
        if (event.error) throw Error("Stream failed");
        const text = event.choices?.[0]?.delta?.content;
        if (typeof text === "string" && text) yield text;
      }
      if (done) return;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

export async function streamAnswer(response: Response) {
  const parts = tokens(response);
  // Keep the existing retry path available until the first visible token.
  const first = await parts.next();
  if (first.done) throw Error("Empty reply");
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(encoder.encode(first.value)); },
    async pull(controller) {
      const next = await parts.next();
      if (next.done) controller.close();
      else controller.enqueue(encoder.encode(next.value));
    },
    async cancel() { await parts.return(undefined); },
  });
  return new Response(stream, {headers: {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  }});
}
