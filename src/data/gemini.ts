// Minimal Gemini REST client. The key goes in a header only, and nothing here logs the URL, headers or key.

// Deprecated: no model is assumed any more.
export const GEMINI_MODEL = 'gemini-3.8-flash';

export const NO_KEY_MESSAGE = "There's no API key to connect with your AI assistant, so I can't respond right now.";
const MSG_NETWORK = "Can't reach Gemini. Check your connection and try again.";
const MSG_KEY = 'Gemini rejected the API key. Check it in Settings › Experimental › Munim AI.';
const MSG_LIMIT = "Gemini's free limit is reached for now. Try again later.";
const MSG_OTHER = "Gemini couldn't answer that. Try rephrasing.";

export interface ChatTurn {
  role: 'user' | 'assistant';
  text: string;
}

export const PERSONA_DATA =
  'You are Munim, a friendly personal finance assistant. Answer only from the data below and use only the numbers in it. ' +
  'Never invent figures. If the data needed is not here, reply in one sentence that says which topic would answer it, using exactly: Try the <Topic> topic. ' +
  'Never say the summary does not contain it. Keep answers short, in plain English, amounts with the currency symbol.\n\n' +
  'Data:\n';

export const PERSONA_GUIDE =
  'You are Munim, a friendly assistant. Answer only how to use the app, from the guide below. ' +
  'For questions about the owner\'s own numbers, reply exactly: Pick a topic above, such as Spending, so I can look at your data. Keep answers short.\n\n' +
  'Guide:\n';

export const PERSONA = PERSONA_DATA;

export interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
}

// Maps a non-OK Gemini response to a short message. Never includes the raw body, URL, headers or key.
export function geminiHttpError(status: number, raw: string, model: string): string {
  let apiStatus = '';
  let message = '';
  try {
    const j = JSON.parse(raw) as { error?: { status?: string; message?: string } };
    apiStatus = String(j?.error?.status ?? '');
    message = String(j?.error?.message ?? '');
  } catch {
    // body is not JSON
  }
  if (status === 400 && (raw.includes('API_KEY_INVALID') || message.includes('API key not valid'))) return MSG_KEY;
  if (status === 400 || apiStatus === 'FAILED_PRECONDITION') {
    return 'Gemini rejected the request (400). Check billing or the project setup in Google AI Studio.';
  }
  if (status === 401 || status === 403) {
    return 'Gemini rejected the key or its permissions (403). Check the key in Settings › Experimental › Munim AI.';
  }
  if (status === 404) return `Gemini model not found (404): ${model}. Pick another model in Settings › Experimental › Munim AI.`;
  if (status === 429) return 'Gemini is rate-limited right now (429). Try again in a minute.';
  if (status === 500 || status === 503 || status === 504) return 'Gemini is busy (503). Try again shortly.';
  return `Gemini error ${status}.`;
}

// Message for an HTTP 200 reply that carries no text.
export function geminiNoTextError(json: GeminiResponse): string {
  const block = json.promptFeedback?.blockReason;
  if (block) return `Gemini returned no text (blocked: ${block}).`;
  const finish = json.candidates?.[0]?.finishReason;
  if (finish) return `Gemini returned no text (finish reason: ${finish}).`;
  return MSG_OTHER;
}
