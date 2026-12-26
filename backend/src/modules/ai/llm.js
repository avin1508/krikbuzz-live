// One small client for every AI feature. Groq and Gemini both speak the OpenAI
// chat-completions format, so the only differences are the URL, the key and the model.
//
// Free plans allow about 100 requests a day per model, so each task gets its own
// model (one task can't use up another's quota) and a backup model. A model that
// answers "429 too many requests" is skipped for a while. If every model fails,
// the caller uses its non-AI fallback (template, word list, rules).
import { env } from '../../config/env.js';

const PROVIDERS = {
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', key: () => env.groqApiKey },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', key: () => env.geminiApiKey },
};

// Which models each task tries, in order.
const MODELS = {
  commentary: [
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
  ],
  moderation: [{ provider: 'groq', model: 'openai/gpt-oss-safeguard-20b' }], // made for content safety
  ask: [
    { provider: 'groq', model: 'openai/gpt-oss-120b' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ],
  summary: [
    { provider: 'groq', model: 'openai/gpt-oss-20b' },
    { provider: 'gemini', model: 'gemini-3.5-flash-lite' },
  ],
};

const COOL_DOWN_MS = 10 * 60 * 1000; // after a 429, leave that model alone for 10 minutes
const coolingUntil = new Map(); // model → time

function usable({ provider, model }) {
  return Boolean(PROVIDERS[provider].key()) && (coolingUntil.get(model) ?? 0) < Date.now();
}

export function llmEnabled(task) {
  return MODELS[task].some(usable);
}

async function callModel({ provider, model }, { system, user, maxTokens, json, timeoutMs, temperature }) {
  const res = await fetch(PROVIDERS[provider].url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${PROVIDERS[provider].key()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      max_tokens: maxTokens,
      temperature,
      ...(json && { response_format: { type: 'json_object' } }),
      // gpt-oss models "think" before answering; keep that short and out of the reply.
      ...(model.startsWith('openai/gpt-oss') && { reasoning_effort: 'low', include_reasoning: false }),
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (res.status === 429) coolingUntil.set(model, Date.now() + COOL_DOWN_MS);
  if (!res.ok) throw new Error(`${model}: HTTP ${res.status}`);

  const data = await res.json();
  const text = (data.choices?.[0]?.message?.content ?? '').trim();
  if (!text) throw new Error(`${model}: empty reply`);
  return json ? JSON.parse(text) : text;
}

// Asks the task's models in order and returns the first good reply
// (parsed JSON when json: true). Throws if none worked.
// temperature 0 (default): same input, same answer, right for moderation and facts.
// Commentary passes a higher one for livelier, less repetitive lines.
export async function askLlm(task, { system, user, maxTokens = 300, json = false, timeoutMs = 8000, temperature = 0 }) {
  const errors = [];
  for (const choice of MODELS[task].filter(usable)) {
    try {
      return await callModel(choice, { system, user, maxTokens, json, timeoutMs, temperature });
    } catch (err) {
      errors.push(err.message);
    }
  }
  throw new Error(errors.length ? errors.join('; ') : `no AI model available for ${task}`);
}
