import type { Theme } from "@earendil-works/pi-coding-agent";
import { stripTerminalSequences, truncateToWidth, visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

export const ERROR_PREVIEW_MAX_CHARS = 2048;
const MAX_ROWS = 6;

/** Wrap only a bounded prefix. Keep the original text available to the caller for export. */
export function renderErrorPreview(
  raw: string,
  width: number,
  theme: Pick<Theme, "fg" | "bold">,
  format: "runtime" | "assistant" | "native",
  count: number,
  compact: boolean,
  padding = 0,
  expanded = false,
): string[] {
  const limited = raw.length > ERROR_PREVIEW_MAX_CHARS;
  const prefix = limited ? raw.slice(0, ERROR_PREVIEW_MAX_CHARS).replace(/[\uD800-\uDBFF]$/u, "") : raw;
  // A clipped terminal sequence can survive the host's sequence stripper.
  const text = stripTerminalSequences(prefix).replace(/\x1b[^\n\r]*|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/gu, "");
  const counter = expanded ? " [Collapse]" : count > 1 ? ` [×${count}]` : "";
  let indent = " ".repeat(Math.min(padding, Math.max(0, width - 1)));
  let styled = theme.fg("error", `Error: ${text}`);
  if (format !== "native") {
    const titleEnd = format === "runtime" ? text.indexOf("\n") : -1;
    const title = format === "runtime" ? (titleEnd < 0 ? text : text.slice(0, titleEnd)).replace(/\r$/u, "") : "Error";
    const content = format === "assistant" ? text || "Unknown error" : titleEnd < 0 ? "" : text.slice(titleEnd + 1);
    const heading = theme.fg("error", `✕ ${theme.bold(title || "Error")}`) + (content ? theme.fg("dim", " · ") : "");
    indent = " ".repeat(Math.min(visibleWidth(heading), Math.max(0, Math.floor(width / 3))));
    styled = heading + theme.fg("muted", content) + theme.fg("dim", counter);
  }

  const innerWidth = Math.max(1, width - (format === "native" ? padding * 2 : indent.length));
  const rows = wrapTextWithAnsi(styled, innerWidth);
  const omitted = limited || rows.length > MAX_ROWS;
  if (omitted) {
    rows.length = Math.min(rows.length, MAX_ROWS - 1);
    const countPrefix = expanded ? "[Collapse] · " : count > 1 ? `[×${count}] · ` : "";
    const indicator = `${countPrefix}… /pretty-tui save-error`;
    rows.push(theme.fg("dim", truncateToWidth(indicator, Math.max(1, width), "")));
  }
  return [
    ...(compact ? [] : [""]),
    ...rows.map((row, index) => truncateToWidth(
      ((format === "native" || index > 0) && !(omitted && index === rows.length - 1) ? indent : "") + row,
      Math.max(1, width), "",
    )),
  ];
}

/**
 * Single-line low-noise summary for a transient retry burst that has already
 * recovered. Clicking the row expands the full raw error entries in place.
 */
export function renderRecoveredRetryPreview(
  label: string,
  width: number,
  theme: Pick<Theme, "fg" | "bold">,
  count: number,
  extraVariants = 0,
  expanded = false,
): string[] {
  const safe = stripTerminalSequences(label).replace(/\x1b[^\n\r]*|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/gu, "");
  const extras = extraVariants > 0 ? ` (+${extraVariants} other)` : "";
  const counter = expanded ? " [Collapse]" : count > 1 ? ` [×${count}]` : "";
  const line = theme.fg("dim", `↻ Retried · ${safe || "Transient error"}${extras}${counter}`);
  return [truncateToWidth(line, Math.max(1, width), "…")];
}
