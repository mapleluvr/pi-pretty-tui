# pi-pretty-tui

English | [简体中文](./README.zh-CN.md)

A cleaner, theme-aware interface for the [Pi coding agent](https://pi.dev/), with collapsible tools and thoughts, rounded message cards, and convenient copying.

![pi-pretty-tui clean mode with expandable tool activity and copy controls](./assets/screenshot.png)

## Install

```sh
pi install npm:pi-pretty-tui
```

Restart Pi or run `/reload`.

## Rendering modes

Run `/pretty-tui` to open settings and choose a mode:

| Mode | Experience |
|---|---|
| **clean** (default) | Group tools and thoughts into a collapsible `Running` / `Done` timeline. |
| **compact** | Show separate tool and thought cards with concise previews; expand for details. |
| **full** | Keep Pi's native details and interactions inside themed cards, with thoughts initially expanded. |

All modes include rounded messages and code blocks, syntax highlighting, a live working timer, and final-answer duration and copy controls. Clean and compact also support expandable nested-tool trees.

In clean and compact, extension calls to `ctx.ui.notify(message, "info")` (or with the type omitted) use the same presentation. Clean joins them to current thought/tool work, while compact displays them independently. Warnings and errors stay standalone, use `⚠` and `✕`, and form hard boundaries. Tool failures remain owned by their tool details. Full keeps Pi's native info and warning delivery and shows errors individually.

Click activity rows, tool titles or thought entries to expand and collapse details. In clean, use these local controls; in compact and full, Pi's `Ctrl+O` and `Ctrl+T` shortcuts remain available.

| Command | Action |
|---|---|
| `/pretty-tui clean` | Switch to clean mode |
| `/pretty-tui compact` | Switch to compact mode |
| `/pretty-tui full` | Switch to full mode |
| `/pretty-tui enable` / `/pretty-tui disable` | Enable or disable the extension and reload |
| `/pretty-tui background on` / `/pretty-tui background off` | Toggle card backgrounds in compact and full and reload |
| `/pretty-tui status` | Show current settings |

**Card background** is on by default. Turn it off to use the terminal background inside compact and full cards while keeping borders and text colors. You can change this setting in clean mode. It takes effect visually when you switch to compact or full.

Disabling the extension restores Pi's native appearance and keeps your settings. While disabled, the menu shows only **Enabled — off**. Only `/pretty-tui enable` and `/pretty-tui status` are available. Re-enable the extension to restore your settings and edit them.

### Repeated errors

In clean and compact, adjacent standalone errors can share the first complete error and a `[×2]` / `[×3]` count even when trace, request or correlation IDs change. Source type, title and surrounding text must match exactly; only standalone hexadecimal IDs (16–128 characters containing a letter) or UUIDs may differ. Short codes, numeric quantities and prefixed IDs such as `msg_...` / `rs_...` remain exact.

Other transcript entries break the run; errors with thoughts, tool calls or visible answer text are not folded. In fullscreen, click the first error to expand or collapse the run. Expanded errors show every complete original error, aligned with the same prefix and without numbering; new retries preserve the expanded state. Session records remain unchanged. You can also use `/pretty-tui full` to see every occurrence and its original IDs.

In clean and compact modes, standalone errors use a compact `✕ Error · reason` layout. Consecutive short errors use a deterministic template fingerprint: source type and title must match, and assistant failures also require the same recorded provider, model, and API. Only explicitly labelled request / trace / correlation IDs may vary; all other text, labels, whitespace, punctuation, and field order match exactly.

Recognized labels include `request id`, `request_id`, `request-id`, `requestId`, the equivalent trace / correlation ID spellings, and `X-Request-ID` variants. Label recognition is case-insensitive, while the original label remains part of the exact template. Values must be whole 8–128-character ASCII tokens starting with a letter or digit, using letters, digits, `_`, or `-`, with at least one digit. This covers AnyRouter's mixed-alphanumeric request IDs, prefixed tracing IDs, long numeric IDs, hex IDs, and typical UUIDs, including multiple IDs in one error. Labels introduce values with `:` / `=`, optionally using JSON quotes. Unlabelled hex / UUID tokens, unknown fields such as `job_id`, model names, paths, revisions, quantities, error codes, and `msg_...` / `rs_...` identifiers stay exact.

Matching errors display the first error with a dim `×2` / `×3` total count. Other transcript components break the run. Errors with thought, tool, or visible response content remain independent. Errors above 2,048 UTF-16 code units merge only when their original text is identical. Full mode displays each occurrence.

All three modes limit each error preview to the first 2,048 UTF-16 code units and six terminal rows, including the omission notice when shown. Partial assistant answers remain visible. Use `/pretty-tui save-error` to write the latest full error to a temporary file, or `/pretty-tui save-error 2` for the previous occurrence, counting hidden retries. The error text in the session remains available. Completed tool cards and activity summaries reuse their rendered rows across frames.

See the checkout's [design and validation record](docs/error-folding.md) (Chinese).

## Copying

Start Pi in **fullscreen mode** to use mouse controls:

```sh
pi --tui-mode fullscreen
```

- **User message:** click its body or border to copy the original text.
- **Code block:** click `[Copy]` to copy the code without its frame.
- **Final answer:** click `[Copy]` beside the response duration to copy the answer without thoughts or tool output.

Dragging selects text rather than copying a whole message. Links keep their normal behavior; image attachments are not included in text copies.

**Message copy** controls user-message click-to-copy and the final-answer `[Copy]` button.
**Code block copy** controls snippet `[Copy]` buttons independently.
Both are on by default. Open `/pretty-tui` → **Copy settings** to configure message, code-block and selection copying, or use:

```text
/pretty-tui message-copy off
/pretty-tui message-copy on
/pretty-tui code-block-copy off
/pretty-tui code-block-copy on
```

Toggling either option saves the setting and reloads Pi.
The `messageCopy` and `codeBlockCopy` booleans are stored in `pretty-tui.json` in Pi's agent directory, alongside `selectionCopy`.
Disabling message copying keeps the response duration and status; disabling code-block copying keeps code frames, highlighting and content.
Neither option changes selection copying.

### Optional border-free selection

Enable **Selection copy** in `/pretty-tui` → **Copy settings**, or run:

```text
/pretty-tui selection-copy on
/pretty-tui selection-copy off
```

This experimental option is **off by default**. In fullscreen mode, it removes UI borders, titles and layout padding from copied selections while preserving literal box-drawing characters in the content. It works in all three rendering modes; toggling it saves the setting and reloads Pi.

In regular mode, the terminal handles selection and copying, so this option has no border-removal effect. Fullscreen/regular is independent of clean/compact/full.

## Notes

- Tested with **Pi 1.10.0**. Future Pi updates may require compatibility fixes.
- Keeps Pi's native input behavior and tool execution, including third-party tool implementations.
- Nested-tool text details are saved with sessions for restoration and may be truncated. Session files can contain sensitive tool output.
- See [Releases](https://github.com/ykn0309/pi-pretty-tui/releases) for changes and contributor acknowledgments.

## Uninstall

```sh
pi remove npm:pi-pretty-tui
```

Restart Pi afterward.

## License

[MIT](./LICENSE)
