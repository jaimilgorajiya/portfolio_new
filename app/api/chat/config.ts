// A dedicated key opts into free-only routing. Never forward it to a custom host.
const freeKey = process.env.OPENROUTER_API_KEY?.trim();

export const chat = freeKey ? {
  base: "https://openrouter.ai/api/v1",
  model: "openrouter/free",
  key: freeKey,
  embedding: undefined,
} : {
  base: process.env.CHAT_BASE_URL?.replace(/\/+$/, ""),
  model: process.env.CHAT_MODEL,
  key: process.env.CHAT_API_KEY,
  embedding: process.env.CHAT_EMBEDDING_MODEL,
};
