/**
 * Deterministic error-template identity. Only explicitly labelled request
 * metadata becomes a typed slot; all surrounding text stays byte-exact.
 */
export const errorTemplateKey = (text: string): string => {
  const parts: (string | ["request-metadata-id"])[] = [];
  let cursor = 0;
  // Whole labels/tokens only. ID spellings include requestId, request_id,
  // request-id, request id, and X-Request-ID (likewise trace/correlation).
  // The final guard prevents matching a prefix of a path or a longer token.
  const metadataId = /(?<![\p{L}\p{N}_./\\-])((?:x-)?(?:request|trace|correlation)[ \t_-]?id["']?[ \t]*[:=][ \t]*["']?)([a-z\d][a-z\d_-]{7,127})(?![\p{L}\p{N}_./\\:-])/giu;
  for (const match of text.matchAll(metadataId)) {
    const value = match[2];
    // Keep ordinary words exact, even when they occur under an ID label.
    if (!/\d/u.test(value)) continue;
    const start = match.index + match[1].length;
    parts.push(text.slice(cursor, start), ["request-metadata-id"]);
    cursor = start + value.length;
  }
  parts.push(text.slice(cursor));
  // Typed slots cannot collide with literal placeholders in an error.
  return JSON.stringify(parts);
};

const MAX_TRANSIENT_CLASSIFY_CHARS = 2048;

const NON_TRANSIENT_ERROR_RE =
  /\b(?:invalid_request_error|authentication_error|permission_error|not_found_error|context_length_exceeded|insufficient_quota|session_turn_limit_exceeded|api_key_disabled|billing_hard_limit_reached)\b|\b(?:http\s*|status\s*|\()?(?:400|401|403|404)\b|thought_signature|Signed GenAI history|Part boundaries|Part layout|maximum context length|quota exceeded|out of budget|turn limit|当前会话模型已回复/iu;

const TRANSIENT_RETRY_ERROR_RE =
  /\b(?:429|502|503|504|520|522|524|rate_limit_exceeded|rate[ -]?limit|rps[ -]?limit|too many requests|overloaded|service[ -]?unavailable|temporarily unavailable|upstream_error|upstream request failed|get_channel_failed|UND_ERR_SOCKET|UND_ERR_CONNECT_TIMEOUT|ECONNRESET|ETIMEDOUT|ECONNREFUSED|EPIPE|EAI_AGAIN|other side closed|connection error|request timed out|timed out|fetch failed|socket hang up|websocket error)\b|负载已经达到上限|无可用渠道|请稍后重试/iu;

const PROVIDER_JSON_WRAPPER_RE = /^[A-Za-z0-9._-]{1,40}(?:\s+API)?\s+error\s*\((\d{3})\)\s*:\s*(\{[\s\S]*\})\s*$/u;
const STATUS_JSON_WRAPPER_RE = /^(\d{3})\s+(\{[\s\S]*\})\s*$/u;

function parseErrorEnvelope(raw: string): { status?: string; message: string; type?: string; code?: string } | undefined {
  if (!raw || raw.length > MAX_TRANSIENT_CLASSIFY_CHARS) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  let status: string | undefined;
  let jsonText: string | undefined;
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    jsonText = trimmed;
  } else {
    const wrapped = PROVIDER_JSON_WRAPPER_RE.exec(trimmed) ?? STATUS_JSON_WRAPPER_RE.exec(trimmed);
    if (wrapped) {
      status = wrapped[1];
      jsonText = wrapped[2];
    }
  }
  if (!jsonText) return undefined;
  try {
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== "object") return undefined;
    const target = (parsed as any).error && typeof (parsed as any).error === "object"
      ? (parsed as any).error
      : parsed;
    const message = typeof target.message === "string" ? target.message.trim() : "";
    if (!message) return undefined;
    const type = typeof target.type === "string" && target.type.trim() ? target.type.trim() : undefined;
    const code = typeof target.code === "string" && target.code.trim() ? target.code.trim() : undefined;
    return { status, message, type, code };
  } catch {
    return undefined;
  }
}

/**
 * Unwraps the inner human-readable message from common gateway JSON error
 * envelopes such as `AgentRouter API error (429): {"message":"..."}` or
 * `{"error":{"message":"..."}}`.
 */
export function unwrapErrorEnvelope(raw: string): string | undefined {
  return parseErrorEnvelope(raw)?.message;
}

/**
 * True only for bounded, clearly transient retryable transport/rate-limit/
 * upstream availability errors. Deterministic client/auth/schema/quota errors
 * always return false so they remain prominent standalone boundaries.
 */
export function isTransientRetryError(raw: string): boolean {
  if (!raw || raw.length > MAX_TRANSIENT_CLASSIFY_CHARS) return false;
  if (NON_TRANSIENT_ERROR_RE.test(raw)) return false;
  if (TRANSIENT_RETRY_ERROR_RE.test(raw)) return true;
  const unwrapped = unwrapErrorEnvelope(raw);
  if (!unwrapped || NON_TRANSIENT_ERROR_RE.test(unwrapped)) return false;
  return TRANSIENT_RETRY_ERROR_RE.test(unwrapped);
}

// AgentRouter sends this reason as either JSON or a prefixed text frame.
// Only the transport prefix may differ; keep the delay for final failures.
const RATE_LIMIT_FRAME = /^(?:rate_limit_exceeded: )?(Rate limit exceeded\. Please retry later\. \[trace_id=[a-zA-Z0-9_-]{8,128}\](?: Please try again in \d+s\.)?)$/u;

/**
 * Folding key for consecutive errors. Preserves HTTP status, error type, and
 * error code distinctions (e.g. 500 vs 429 stay separate) while unifying
 * identical transient reasons across HTTP-JSON and plain WS/SSE envelopes
 * (such as AgentRouter 429 rate_limit_exceeded vs plain WS rate-limit text)
 * and normalizing transient connect-timeout target addresses.
 */
export function errorFoldKey(raw: string): string {
  if (!isTransientRetryError(raw)) return errorTemplateKey(raw);
  const env = parseErrorEnvelope(raw);
  const core = (env?.message ?? raw.trim())
    .replace(RATE_LIMIT_FRAME, "$1")
    .replace(/attempted address(?:es)?:\s*[^,)\n]+/giu, "attempted address: <ADDR>");
  const msgKey = errorTemplateKey(core);
  // Plain WS/SSE frames lack an HTTP status/code envelope; unify them with
  // HTTP 429 rate-limit envelopes that carry the exact same inner message,
  // while keeping distinct HTTP statuses (e.g. 500 vs 429) and error types/
  // codes strictly separate.
  const isRateLimit = /\brate[ _-]?limit|\brps[ _-]?limit|too many requests/iu.test(core);
  const statusTag = env?.status ?? (isRateLimit ? "429" : "");
  const codeTag = env?.code ?? (isRateLimit ? "rate_limit_exceeded" : "");
  const typeTag = env?.type ?? "";
  return JSON.stringify(["transient-retry", statusTag, typeTag, codeTag, msgKey]);
}

/**
 * Compact one-line summary for a pending or recovered transient retry.
 */
export function compactRetryLabel(raw: string): string {
  const message = unwrapErrorEnvelope(raw) ?? raw.trim();
  if (RATE_LIMIT_FRAME.test(message)) return "Rate limit exceeded.";
  // Only trust a short plain title that repeats the gateway's status code.
  const gateway = /^(?:[a-z0-9._-]{1,40} API error \((50[234])\):\s*\1|(50[234]))\s+<html>\s*<head>\s*<title>(50[234]) ([a-z -]{1,64})<\/title>/iu.exec(message);
  if (gateway && (gateway[1] ?? gateway[2]) === gateway[3]) return `${gateway[3]} ${gateway[4]}`;
  const base = message
    .replace(/\s*\[\s*(?:trace|request|correlation)[ _-]?id\s*[=:]\s*[^\]\s]+\s*\]/giu, "")
    .replace(/\s*\(\s*(?:trace|request|correlation)[ _-]?id\s*[=:]\s*[^)\s]+\s*\)/giu, "")
    .replace(/\s+/gu, " ")
    .trim();
  return base || "Transient error";
}
