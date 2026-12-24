// One small client for the LLM (Groq, OpenAI-compatible API). Used by chat moderation,
// commentary and "Ask the match". Every call has a timeout, so a slow LLM never holds us up.
import { env } from '../../config/env.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export function llmEnabled() {
  return Boolean(env.groq.apiKey);
}

// Sends a system + user message and returns the reply text.
// json: true asks the model for a JSON object (and we parse it here).
// Throws on timeout, HTTP error or bad JSON; callers decide the fallback.
export async function askLlm({ system, user, maxTokens = 100, json = false, timeoutMs = 3000 }) {
  if (!llmEnabled()) throw new Error('LLM not configured');

  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.groq.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: env.groq.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: maxTokens,
      temperature: 0, // same input, same answer: important for moderation and facts
      ...(json && { response_format: { type: 'json_object' } }),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);

  const data = await res.json();
  const text = data.choices?.[0]?.message?.content ?? '';
  return json ? JSON.parse(text) : text.trim();
}
