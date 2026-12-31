// Provider-neutral AI client. Keys are read here and sent only in request headers. Nothing logs URLs, headers, bodies or keys.
import { NO_KEY_MESSAGE, PERSONA_DATA, type ChatTurn, type GeminiResponse } from './gemini';
import { getAiConfig, getAiKey, type AiProvider } from './repository';

export type AiStyle = 'gemini' | 'anthropic' | 'openai';
export interface ProviderInfo {
  label: string;
  baseUrl: string; // empty for custom: the user supplies it
  keyLink: string;
  style: AiStyle;
  editableBaseUrl?: boolean;
}

export const PROVIDERS: Record<AiProvider, ProviderInfo> = {
  gemini: { label: 'Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', keyLink: 'https://aistudio.google.com/apikey', style: 'gemini' },
  anthropic: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', keyLink: 'https://console.anthropic.com/settings/keys', style: 'anthropic' },
  openai: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', keyLink: 'https://platform.openai.com/api-keys', style: 'openai' },
  mistral: { label: 'Mistral', baseUrl: 'https://api.mistral.ai/v1', keyLink: 'https://console.mistral.ai/api-keys', style: 'openai' },
  groq: { label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', keyLink: 'https://console.groq.com/keys', style: 'openai' },
  openrouter: { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', keyLink: 'https://openrouter.ai/settings/keys', style: 'openai' },
  deepseek: { label: 'DeepSeek', baseUrl: 'https://api.deepseek.com', keyLink: 'https://platform.deepseek.com/api_keys', style: 'openai' },
  xai: { label: 'xAI', baseUrl: 'https://api.x.ai/v1', keyLink: 'https://console.x.ai', style: 'openai' },
  custom: { label: 'Custom (OpenAI-compatible)', baseUrl: '', keyLink: '', style: 'openai', editableBaseUrl: true },
};

export type ErrorCategory = 'rejected' | 'rate-limit' | 'not-found' | 'busy' | 'network' | 'other';
export type AskResult = { ok: true; text: string } | { ok: false; error: string; noKey?: boolean };
export type TestResult = { ok: true; models: string[] } | { ok: false; category: ErrorCategory; message: string };
export type ChatTestResult = { ok: boolean; category?: ErrorCategory; message: string };

const NO_MODEL_MESSAGE = 'Choose a model first in Settings › Experimental › Munim AI.';
const OFF_MESSAGE = 'Munim AI is off. Turn it on in Settings › Experimental › Munim AI.';
const ANTHROPIC_VERSION = '2023-06-01';
const TIMEOUT = 30000;

export function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

function validBaseUrl(url: string): boolean {
  return /^https?:\/\/[^\s/]+/i.test(url);
}

function resolveBase(provider: AiProvider, override?: string): string {
  const info = PROVIDERS[provider];
  return info.editableBaseUrl ? normalizeBaseUrl(override ?? '') : info.baseUrl;
}

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function bodyText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}

function categoryFor(status: number, raw: string): ErrorCategory {
  if (status === 401 || status === 403 || (status === 400 && raw.includes('API_KEY_INVALID'))) return 'rejected';
  if (status === 429) return 'rate-limit';
  if (status === 404) return 'not-found';
  if (status >= 500) return 'busy';
  return 'other';
}

function messageFor(provider: AiProvider, cat: ErrorCategory, status?: number): string {
  const name = PROVIDERS[provider].label;
  switch (cat) {
    case 'rejected':
      return `${name} rejected the API key. Check it in Settings › Experimental › Munim AI.`;
    case 'rate-limit':
      return `${name}'s limit is reached for now. Try again later.`;
    case 'not-found':
      return `${name} could not find that address or model (404). Check the model and base URL in Settings › Experimental › Munim AI.`;
    case 'busy':
      return `${name} is busy (${status ?? 5}xx). Try again shortly.`;
    case 'network':
      return `Can't reach ${name}. Check your connection and try again.`;
    default:
      return `${name} couldn't answer that${status ? ` (error ${status})` : ''}. Try again.`;
  }
}

type Fail = { ok: false; category: ErrorCategory; message: string };
const httpFail = async (provider: AiProvider, res: Response): Promise<Fail> => {
  const raw = res.status === 400 ? await bodyText(res) : '';
  const category = categoryFor(res.status, raw);
  return { ok: false, category, message: messageFor(provider, category, res.status) };
};
const netFail = (provider: AiProvider): Fail => ({ ok: false, category: 'network', message: messageFor(provider, 'network') });

// ---------- Listing models ----------

const GEMINI_DROP = /tts|image|banana|embedding|live|transcribe|robotics|lyria|genie|imagen|veo|native-audio|deep-research|antigravity|decision/i;
const OPENAI_KEEP = /^(gpt-|o\d|chatgpt-)/;
const OPENAI_DROP = /embed|tts|whisper|transcribe|audio|realtime|image|dall-e|moderation|search|sora|codex|-pro\b/;
const GROQ_DROP = /whisper|tts|orpheus|guard/;

export async function testConnection(provider: AiProvider, key: string, baseUrlOverride?: string): Promise<TestResult> {
  const apiKey = key.trim();
  if (!apiKey) return { ok: false, category: 'rejected', message: NO_KEY_MESSAGE };
  const info = PROVIDERS[provider];
  const base = resolveBase(provider, baseUrlOverride);
  if (!validBaseUrl(base)) return { ok: false, category: 'other', message: 'Enter a valid base URL, such as https://example.com/v1.' };
  try {
    let ids: string[] = [];
    if (info.style === 'gemini') {
      let token = '';
      for (let page = 0; page < 3; page++) {
        const url = `${base}/models?pageSize=1000${token ? `&pageToken=${encodeURIComponent(token)}` : ''}`;
        const res = await timedFetch(url, { method: 'GET', headers: { 'x-goog-api-key': apiKey } });
        if (!res.ok) return await httpFail(provider, res);
        const json = (await res.json()) as { models?: { name?: string; supportedGenerationMethods?: string[] }[]; nextPageToken?: string };
        for (const m of json.models ?? []) {
          if (!m.supportedGenerationMethods?.includes('generateContent')) continue;
          const id = (m.name ?? '').replace(/^models\//, '');
          if (id && !GEMINI_DROP.test(id)) ids.push(id);
        }
        token = json.nextPageToken ?? '';
        if (!token) break;
      }
    } else if (info.style === 'anthropic') {
      let after = '';
      for (let page = 0; page < 3; page++) {
        const url = `${base}/models?limit=1000${after ? `&after_id=${encodeURIComponent(after)}` : ''}`;
        const res = await timedFetch(url, {
          method: 'GET',
          headers: { 'x-api-key': apiKey, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
        });
        if (!res.ok) return await httpFail(provider, res);
        const json = (await res.json()) as { data?: { id?: string; lifecycle?: string }[]; has_more?: boolean; last_id?: string };
        for (const m of json.data ?? []) {
          if (m.id && (!m.lifecycle || m.lifecycle === 'active')) ids.push(m.id);
        }
        after = json.last_id ?? '';
        if (!json.has_more || !after) break;
      }
    } else {
      const path = provider === 'openrouter' ? '/models/user' : '/models';
      const res = await timedFetch(`${base}${path}`, { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } });
      if (!res.ok) return await httpFail(provider, res);
      const json = (await res.json()) as { data?: { id?: string; active?: boolean; archived?: boolean; capabilities?: { completion_chat?: boolean } }[] };
      for (const m of json.data ?? []) {
        const id = m.id ?? '';
        if (!id) continue;
        if (provider === 'openai' && (!OPENAI_KEEP.test(id) || OPENAI_DROP.test(id))) continue;
        if (provider === 'mistral' && (m.capabilities?.completion_chat !== true || m.archived)) continue;
        if (provider === 'groq' && (m.active === false || GROQ_DROP.test(id))) continue;
        ids.push(id);
      }
    }
    ids = Array.from(new Set(ids)).sort();
    return { ok: true, models: ids };
  } catch {
    return netFail(provider);
  }
}

// ---------- Requests ----------

type Turn = { role: 'user' | 'assistant'; text: string };

function openAiText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((c) => (typeof c === 'string' ? c : c && (c as { type?: string }).type === 'text' ? String((c as { text?: string }).text ?? '') : ''))
      .join('');
  }
  return '';
}

// Alternating user/assistant turns that start with user and end with user.
function alternate(turns: Turn[]): Turn[] {
  const out: Turn[] = [];
  for (const t of turns) {
    const last = out[out.length - 1];
    if (last && last.role === t.role) last.text += `\n${t.text}`;
    else out.push({ ...t });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

type Raw = { ok: true; text: string } | { ok: false; category: ErrorCategory; message: string };

async function send(provider: AiProvider, key: string, base: string, model: string, system: string, turns: Turn[], maxTokens: number): Promise<Raw> {
  const style = PROVIDERS[provider].style;
  try {
    let res: Response;
    if (style === 'gemini') {
      res = await timedFetch(`${base}/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          contents: turns.map((t) => ({ role: t.role === 'user' ? 'user' : 'model', parts: [{ text: t.text }] })),
          generationConfig: { maxOutputTokens: maxTokens },
        }),
      });
      if (!res.ok) return await httpFail(provider, res);
      const json = (await res.json()) as GeminiResponse;
      const text = (json.candidates?.[0]?.content?.parts ?? [])
        .filter((p) => p.thought !== true)
        .map((p) => p.text ?? '')
        .join('')
        .trim();
      if (text) return { ok: true, text };
      const reason = json.promptFeedback?.blockReason ? `blocked: ${json.promptFeedback.blockReason}` : `finish reason: ${json.candidates?.[0]?.finishReason ?? 'unknown'}`;
      return { ok: false, category: 'other', message: `No text returned (${reason})` };
    }
    if (style === 'anthropic') {
      res = await timedFetch(`${base}/messages`, {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
        body: JSON.stringify({ model, max_tokens: maxTokens, ...(system ? { system } : {}), messages: alternate(turns).map((t) => ({ role: t.role, content: t.text })) }),
      });
      if (!res.ok) return await httpFail(provider, res);
      const json = (await res.json()) as { content?: { type?: string; text?: string }[]; stop_reason?: string };
      const text = (json.content ?? []).filter((c) => c.type === 'text').map((c) => c.text ?? '').join('').trim();
      return text ? { ok: true, text } : { ok: false, category: 'other', message: `No text returned (finish reason: ${json.stop_reason ?? 'unknown'})` };
    }
    res = await timedFetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        messages: [
          ...(system ? [{ role: provider === 'openai' ? 'developer' : 'system', content: system }] : []),
          ...turns.map((t) => ({ role: t.role, content: t.text })),
        ],
        max_completion_tokens: maxTokens,
      }),
    });
    if (!res.ok) return await httpFail(provider, res);
    const json = (await res.json()) as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] };
    const text = openAiText(json.choices?.[0]?.message?.content).trim();
    return text ? { ok: true, text } : { ok: false, category: 'other', message: `No text returned (finish reason: ${json.choices?.[0]?.finish_reason ?? 'unknown'})` };
  } catch {
    return netFail(provider);
  }
}

// Optional: one short chat request to check the chosen model answers. Separate from the connection test.
export async function testChat(provider: AiProvider, key: string, model: string, baseUrlOverride?: string): Promise<ChatTestResult> {
  const apiKey = key.trim();
  if (!apiKey) return { ok: false, category: 'rejected', message: NO_KEY_MESSAGE };
  if (!model) return { ok: false, category: 'other', message: NO_MODEL_MESSAGE };
  const base = resolveBase(provider, baseUrlOverride);
  if (!validBaseUrl(base)) return { ok: false, category: 'other', message: 'Enter a valid base URL, such as https://example.com/v1.' };
  const r = await send(provider, apiKey, base, model, '', [{ role: 'user', text: 'Reply with OK' }], 1024);
  return r.ok ? { ok: true, message: 'The model answered.' } : { ok: false, category: r.category, message: r.message };
}

// Sends one question to the chosen provider using the saved key and model.
export async function askAi(opts: { history: ChatTurn[]; question: string; context: string; persona?: string }): Promise<AskResult> {
  const cfg = await getAiConfig();
  if (!cfg.enabled) return { ok: false, error: OFF_MESSAGE };
  const key = (cfg.apiKey ?? (await getAiKey(cfg.provider)))?.trim();
  if (!key) return { ok: false, error: NO_KEY_MESSAGE, noKey: true };
  if (!cfg.model) return { ok: false, error: NO_MODEL_MESSAGE };
  const base = resolveBase(cfg.provider, cfg.baseUrl);
  if (!validBaseUrl(base)) return { ok: false, error: 'The base URL in Settings › Experimental › Munim AI is not valid.' };
  const turns: Turn[] = [...opts.history, { role: 'user' as const, text: opts.question }].slice(-10);
  const r = await send(cfg.provider, key, base, cfg.model, (opts.persona ?? PERSONA_DATA) + opts.context, turns, 2048);
  return r.ok ? { ok: true, text: r.text } : { ok: false, error: r.message };
}
