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
