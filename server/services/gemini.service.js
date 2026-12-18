const DEFAULT_GEMINI_MODELS = [
  'gemini-flash-latest',
  'gemini-2.0-flash',
  'gemini-2.5-flash',
  'gemini-3.5-flash',
];

const DEFAULT_TIMEOUT_MS = 20000;
const SUMMARY_UNAVAILABLE_MESSAGE = 'AI review summary is temporarily unavailable. Please try again shortly.';

function getGeminiApiKey() {
  return String(process.env.GEMINI_API_KEY || '').trim();
}

function isGeminiConfigured() {
  return getGeminiApiKey().length > 0;
}

function getModelChain() {
  const configured = String(process.env.GEMINI_MODEL || '').trim();
  return Array.from(new Set([configured, ...DEFAULT_GEMINI_MODELS].filter(Boolean)));
}

function createGeminiError(message, statusCode, code) {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  return err;
}

function isNonRetriableAuthError(status, errBody) {
  if (status === 401 || status === 403) return true;
  if (status === 400 && /api[_\s]?key|permission|unauthorized/i.test(errBody || '')) {
    return true;
  }
  return false;
}

function extractCandidateText(resData) {
  const parts = resData?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
}

/**
 * Calls the Gemini generateContent REST API using GEMINI_API_KEY with
 * model fallback resiliency and request timeouts.
 */
async function generateContent({
  prompt,
  systemInstruction,
  maxOutputTokens = 1024,
  temperature,
  responseMimeType,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw createGeminiError(
      SUMMARY_UNAVAILABLE_MESSAGE,
      503,
      'GEMINI_KEY_MISSING'
    );
  }

  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    throw createGeminiError('Prompt must be a non-empty string.', 400, 'GEMINI_INVALID_PROMPT');
  }

  const generationConfig = { maxOutputTokens };
  if (typeof temperature === 'number' && Number.isFinite(temperature)) {
    generationConfig.temperature = temperature;
  }
  if (responseMimeType) {
    generationConfig.responseMimeType = responseMimeType;
  }

  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig,
  };

  if (systemInstruction && typeof systemInstruction === 'string' && systemInstruction.trim()) {
    payload.systemInstruction = {
      parts: [{ text: systemInstruction.trim() }],
    };
  }

  const modelsToTry = getModelChain();
  let lastErrorSummary = '';

  for (const modelName of modelsToTry) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent`;
      const response = await globalThis.fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
        signal: globalThis.AbortSignal.timeout(timeoutMs),
      });

      if (!response.ok) {
        const errBody = await response.text().catch(() => '');
        if (isNonRetriableAuthError(response.status, errBody)) {
          throw createGeminiError(
            SUMMARY_UNAVAILABLE_MESSAGE,
            502,
            'GEMINI_AUTH_ERROR'
          );
        }

        lastErrorSummary = `Model ${modelName} failed with status ${response.status}`;
        console.warn(`[Gemini Fallback Warning] ${lastErrorSummary}`);
        continue;
      }

      const resData = await response.json();
      const text = extractCandidateText(resData);
      if (!text) {
        lastErrorSummary = `Model ${modelName} returned an empty candidate response`;
        console.warn(`[Gemini Fallback Warning] ${lastErrorSummary}`);
        continue;
      }

      return { text, model: modelName };
    } catch (err) {
      if (err?.code === 'GEMINI_AUTH_ERROR') {
        throw err;
      }
      lastErrorSummary = `Request to ${modelName} failed: ${err?.message || 'Unknown error'}`;
      console.warn(`[Gemini Fallback Warning] ${lastErrorSummary}`);
    }
  }

  console.error(`[Gemini Exhausted] ${lastErrorSummary || 'All Gemini models failed.'}`);

  throw createGeminiError(
    SUMMARY_UNAVAILABLE_MESSAGE,
    502,
    'GEMINI_UPSTREAM_ERROR'
  );
}

/**
 * Parses a JSON object returned by Gemini, stripping optional Markdown code fences.
 */
function parseJsonResponse(rawText) {
  const trimmed = String(rawText || '').trim();
  const stripped = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    throw createGeminiError(
      'Failed to parse structured response from Gemini AI.',
      502,
      'GEMINI_INVALID_JSON'
    );
  }
}

module.exports = {
  DEFAULT_GEMINI_MODELS,
  getGeminiApiKey,
  isGeminiConfigured,
  getModelChain,
  generateContent,
  parseJsonResponse,
};
