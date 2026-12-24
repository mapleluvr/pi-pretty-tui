// Real Pi host verification for transient retry folding (AgentRouter HTTP JSON
// vs WS plain folding, recovered dim compact rows, clean-mode activity group
// absorption, unrecovered prominence, deterministic error boundaries, and raw
// error export).
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";
import { stripTerminalSequences } from "@earendil-works/pi-tui";

const {
  compactRetryLabel,
  errorFoldKey,
  errorTemplateKey,
  isTransientRetryError,
} = await createJiti(import.meta.url).import("../extensions/error-template.ts");

// 1. Unit checks for classification, envelope unwrapping, and fold keys.
{
  const json429A =
    'AgentRouter API error (429): {"message":"Rate limit exceeded. Please retry later. [trace_id=015d9369d81d1960f061a0c83f92a191]","type":"","param":"","code":"rate_limit_exceeded"}';
  const plain429B =
    "Rate limit exceeded. Please retry later. [trace_id=e98ebc7900b8d9256e3e68a33acb3ab7]";
  const json429C =
    'AgentRouter API error (429): {"message":"Rate limit exceeded. Please retry later. [trace_id=b60fcfe9ae0f3ad20000f5ea709d1f5b]","type":"","param":"","code":"rate_limit_exceeded"}';
  const socketErr = "Connection error.: other side closed (UND_ERR_SOCKET)";
  const timeoutA =
    "Request timed out.: Connect Timeout Error (attempted address: agentrouter.org:443, timeout: 10000ms) (UND_ERR_CONNECT_TIMEOUT)";
  const timeoutB =
    "Request timed out.: Connect Timeout Error (attempted addresses: 198.18.0.78:443, timeout: 10000ms) (UND_ERR_CONNECT_TIMEOUT)";
  const rpsErr =
    '{"error":{"message":"RPS limit exceeded, limit=5 (base=5)","type":"bad_response_status_code","param":"","code":"rate_limit_exceeded"}}';

  assert.equal(isTransientRetryError(json429A), true);
  assert.equal(isTransientRetryError(plain429B), true);
  assert.equal(isTransientRetryError(socketErr), true);
  assert.equal(isTransientRetryError(timeoutA), true);
  assert.equal(isTransientRetryError(rpsErr), true);

  // HTTP JSON and WS plain 429 unify under errorFoldKey without altering errorTemplateKey.
  assert.notEqual(errorTemplateKey(json429A), errorTemplateKey(plain429B));
  assert.equal(errorFoldKey(json429A), errorFoldKey(plain429B));
  assert.equal(errorFoldKey(json429A), errorFoldKey(json429C));
  assert.equal(errorFoldKey(timeoutA), errorFoldKey(timeoutB));
  assert.notEqual(errorFoldKey(json429A), errorFoldKey(socketErr));
  assert.notEqual(errorFoldKey(json429A), errorFoldKey(rpsErr));

  // The provider alternates a JSON envelope and a prefixed text frame.
  // Pi owns the countdown. Hide obsolete advice on a status row but keep
  // the original delay in the identity of a final, unresolved failure.
  const delayed = json429A.replace("]", "] Please try again in 5s.");
  const prefixed = `rate_limit_exceeded: ${plain429B} Please try again in 5s.`;
  for (const rateLimit of [json429A, plain429B, delayed, prefixed]) {
    assert.equal(compactRetryLabel(rateLimit), "Rate limit exceeded.");
  }
  assert.equal(errorFoldKey(delayed), errorFoldKey(prefixed));
  assert.notEqual(errorFoldKey(delayed), errorFoldKey(delayed.replace("5s.", "8s.")));
  assert.notEqual(errorFoldKey(delayed), errorFoldKey(delayed.replace("rate_limit_exceeded", "no_capacity")));
  assert.notEqual(errorFoldKey(delayed), errorFoldKey(delayed.replace("(429)", "(503)")));
  assert.notEqual(errorFoldKey(prefixed), errorFoldKey(prefixed.replace("Please retry later.", "Check your plan.")));
  assert.equal(compactRetryLabel(rpsErr), "RPS limit exceeded, limit=5 (base=5)");
  const timeoutHtml = "AgentRouter API error (504): 504 <html>\r\n<head><title>504 Gateway Time-out</title></head>\r\n<body>timeout</body></html>";
  assert.equal(compactRetryLabel(timeoutHtml), "504 Gateway Time-out");
  assert.match(compactRetryLabel(timeoutHtml.replace("title>504", "title>503")), /^AgentRouter/);

  // Deterministic / auth / schema / quota / turn-cap errors are never transient.
  for (const hard of [
    '401 {"error":{"message":"API_KEY_DISABLED","type":"authentication_error"}}',
    '400 {"error":{"message":"Function call is missing a thought_signature"}}',
    '500 {"error":{"type":"bad_response_status_code","message":"Error handling request Signed GenAI history no longer matches its text Part boundaries"}}',
    '429 {"error":{"message":"Quota exceeded for model","type":"insufficient_quota"}}',
    '400 {"error":{"message":"This conversation has reached 100 model turns.","code":"session_turn_limit_exceeded"}}',
  ]) {
    assert.equal(isTransientRetryError(hard), false, `must not classify as transient: ${hard}`);
  }
}

// 2. Real Pi host integration checks.
const temp = await mkdtemp(join(tmpdir(), "pretty-retry-host-"));
process.env.PI_CODING_AGENT_DIR = join(temp, "agent");
process.env.PI_OFFLINE = "1";
const hostModule = process.env.PI_HOST_MODULE
  ? pathToFileURL(resolve(process.env.PI_HOST_MODULE)).href
  : "@earendil-works/pi-coding-agent";
const {
  AssistantMessageComponent,
  InteractiveMode,
  ToolExecutionComponent,
  UserMessageComponent,
  createAgentSession,
  DefaultResourceLoader,
  SessionManager,
  SettingsManager,
  initTheme,
} = await import(hostModule);
const plain = (rows) => rows.map(stripTerminalSequences).join("\n");

let session;
let savedErrorPath;
try {
  const pretty = join(temp, "pretty");
  await cp(resolve("extensions"), pretty, { recursive: true });
  await mkdir(join(temp, "node_modules"));
  await symlink(resolve("node_modules/proper-lockfile"), join(temp, "node_modules/proper-lockfile"), "junction");
  await mkdir(process.env.PI_CODING_AGENT_DIR, { recursive: true });
  await writeFile(join(process.env.PI_CODING_AGENT_DIR, "pretty-tui.json"), JSON.stringify({ mode: "clean" }));
  const settingsManager = SettingsManager.inMemory();
  const loader = new DefaultResourceLoader({
    cwd: temp,
    agentDir: process.env.PI_CODING_AGENT_DIR,
    settingsManager,
    additionalExtensionPaths: [join(pretty, "index.ts")],
    noSkills: true,
    noPromptTemplates: true,
    noThemes: true,
    noContextFiles: true,
  });
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  ({ session } = await createAgentSession({
    cwd: temp,
    agentDir: process.env.PI_CODING_AGENT_DIR,
    settingsManager,
    resourceLoader: loader,
    sessionManager: SessionManager.inMemory(),
  }));
  await session.bindExtensions({
    uiContext: {
      ...session.extensionRunner.createContext().ui,
      notify(message) {
        const prefix = "Saved full error to ";
        if (message.startsWith(prefix)) savedErrorPath = message.slice(prefix.length);
      },
    },
  });
  initTheme("dark", false);

  const children = [];
  const host = {
    ui: { requestRender() {} },
    chatContainer: { children, addChild(component) { children.push(component); } },
  };
  InteractiveMode.prototype.showError.call(host, "Error\nbootstrap");

  const mkErr = (ts, errorMessage) => ({
    role: "assistant",
    provider: "AgentRouter",
    model: "gpt-6.3-astra",
    api: "openai-responses",
    timestamp: ts,
    content: [],
    stopReason: "error",
    errorMessage,
  });
  const mkAnswer = (ts, text) => ({
    role: "assistant",
    provider: "AgentRouter",
    model: "gpt-6.3-astra",
    api: "openai-responses",
    timestamp: ts,
    content: [{ type: "text", text }],
    stopReason: "stop",
  });

  const mixed429 = [
    mkErr(1_000, 'AgentRouter API error (429): {"message":"Rate limit exceeded. Please retry later. [trace_id=015d9369d81d1960f061a0c83f92a191]","type":"","param":"","code":"rate_limit_exceeded"}'),
    mkErr(2_000, "Rate limit exceeded. Please retry later. [trace_id=e98ebc7900b8d9256e3e68a33acb3ab7]"),
    mkErr(3_000, 'AgentRouter API error (429): {"message":"Rate limit exceeded. Please retry later. [trace_id=b60fcfe9ae0f3ad20000f5ea709d1f5b]","type":"","param":"","code":"rate_limit_exceeded"}'),
  ];
  const socketErr = mkErr(4_000, "Connection error.: other side closed (UND_ERR_SOCKET)");

  // Bound actual transcript visits rather than machine-dependent elapsed time.
  // Alternating reasons defeat the same-template shortcut for hidden retries.
  for (const mode of ["clean", "compact"]) {
    await session.prompt(`/pretty-tui ${mode}`);
    const n = 128;
    const burst = Array.from({ length: n }, (_, i) =>
      new AssistantMessageComponent(mkErr(10_000 + i, (i % 2 ? socketErr : mixed429[0]).errorMessage)));
    const answer = new AssistantMessageComponent(mkAnswer(20_000, "Resumed."));
    children.splice(0, children.length, ...burst);
    let visits = 0;
    host.chatContainer.children = new Proxy(children, {
      get(target, key, receiver) {
        if (typeof key === "string" && /^\d+$/.test(key)) visits++;
        return Reflect.get(target, key, receiver);
      },
    });
    const renderBurst = (reverse = false) => {
      visits = 0;
      const result = plain((reverse ? [...children].reverse() : children).flatMap(c => c.render(120)));
      assert.ok(visits < 24 * children.length, `${mode}: ${visits} transcript reads for ${children.length} rows`);
      return result;
    };
    assert.equal((renderBurst().match(/✕ Error/g) ?? []).length, n);
    children.push(answer);
    assert.match(renderBurst(true), /↻ Retried .*\(\+1 other\) \[×128\]/);
    assert.doesNotMatch(renderBurst(), /✕ Error/);
    // Change the outcome in place, then cut the burst without changing its length or tail.
    answer.updateContent(mkErr(20_000, "401 invalid_api_key"), false);
    assert.equal((renderBurst().match(/✕ Error/g) ?? []).length, n + 1);
    answer.updateContent(mkAnswer(20_000, "Resumed."), false);
    assert.match(renderBurst(), /\[×128\]/);
    children[64] = new UserMessageComponent("new turn");
    const split = renderBurst();
    assert.equal((split.match(/✕ Error/g) ?? []).length, 64);
    assert.match(split, /\[×63\]/);
    children[64] = burst[64];
    assert.match(renderBurst(), /\[×128\]/);
    // In-place replacement must also refresh expanded details with the same count and variant count.
    const head = children[0];
    head.handleMouse({ type: "click", button: "left", x: 2, y: 0, width: 120 });
    assert.equal((renderBurst().match(/✕ Error/g) ?? []).length, n);
    // Replace all socket failures, preserving two distinct reasons.
    for (let i = 1; i < n; i += 2) {
      burst[i].updateContent(mkErr(10_000 + i, "Connection error.: earlier retry changed (UND_ERR_SOCKET)"), false);
    }
    assert.match(renderBurst(), /earlier retry changed/);
    host.chatContainer.children = children;
  }

  // 2a. Unrecovered mixed HTTP JSON + WS plain 429 folds into ONE prominent red block [×3],
  // while a different unrecovered transient error (socket closed) stays a separate red block.
  for (const mode of ["clean", "compact"]) {
    await session.prompt(`/pretty-tui ${mode}`);
    children.splice(
      0,
      children.length,
      ...mixed429.map((m) => new AssistantMessageComponent(m)),
      new AssistantMessageComponent(socketErr),
    );
    const out = plain(children.flatMap((c) => c.render(120)));
    assert.equal((out.match(/✕ Error/g) ?? []).length, 2, `${mode}: unrecovered 429 [×3] + socket`);
    assert.match(out, /×3/);
    assert.ok(out.includes("UND_ERR_SOCKET"));
    assert.ok(!out.includes("↻ Retried"), `${mode}: unrecovered must never collapse to Retried`);
  }

  // 2b. Once followed by a recovery assistant answer (pure text, no tools), the entire
  // burst (3x 429 + 1x socket) collapses into ONE dim line; left-click expands all 4 raw errors.
  for (const mode of ["clean", "compact"]) {
    await session.prompt(`/pretty-tui ${mode}`);
    children.splice(
      0,
      children.length,
      ...mixed429.map((m) => new AssistantMessageComponent(m)),
      new AssistantMessageComponent(socketErr),
      new AssistantMessageComponent(mkAnswer(5_000, "Recovered answer.")),
    );
    const collapsed = plain(children.flatMap((c) => c.render(120)));
    assert.equal((collapsed.match(/↻ Retried/g) ?? []).length, 1, `${mode}: single recovered line`);
    assert.match(collapsed, /Rate limit exceeded\. \(\+1 other\) \[×4\]/);
    assert.equal((collapsed.match(/✕ Error/g) ?? []).length, 0, `${mode}: no red error spam after recovery`);
    assert.ok(collapsed.includes("Recovered answer."));

    // Click row 0 on the head error component to expand all 4 original raw errors.
    const head = children[0];
    assert.deepEqual(head.handleMouse({ type: "press", button: "left", x: 2, y: 0, width: 120 }), { handled: true });
    assert.deepEqual(head.handleMouse({ type: "click", button: "left", x: 2, y: 0, width: 120 }), { handled: true });
    const expanded = plain(head.render(120));
    assert.match(expanded, /\[Collapse\]/);
    assert.equal((expanded.match(/✕ Error/g) ?? []).length, 4, `${mode}: all 4 raw errors shown on expand`);
    assert.ok(expanded.includes("015d9369d81d1960f061a0c83f92a191"));
    assert.ok(expanded.includes("e98ebc7900b8d9256e3e68a33acb3ab7"));
    assert.ok(expanded.includes("b60fcfe9ae0f3ad20000f5ea709d1f5b"));
    assert.ok(expanded.includes("UND_ERR_SOCKET"));
  }

  // 2c. Full mode preserves all raw errors untouched, and save-error exports untouched raw text.
  await session.prompt("/pretty-tui full");
  children.splice(
    0,
    children.length,
    ...mixed429.map((m) => new AssistantMessageComponent(m)),
    new AssistantMessageComponent(mkAnswer(5_000, "Recovered answer.")),
  );
  const fullOut = plain(children.flatMap((c) => c.render(120)));
  assert.ok(fullOut.includes("015d9369d81d1960f061a0c83f92a191"));
  assert.ok(fullOut.includes("e98ebc7900b8d9256e3e68a33acb3ab7"));
  assert.ok(fullOut.includes("b60fcfe9ae0f3ad20000f5ea709d1f5b"));
  assert.ok(!fullOut.includes("↻ Retried"));

  await session.prompt("/pretty-tui clean");
  savedErrorPath = undefined;
  await session.prompt("/pretty-tui save-error");
  assert.ok(savedErrorPath);
  assert.equal(await readFile(savedErrorPath, "utf8"), mixed429[2].errorMessage);

  // 2d. User message after errors does NOT count as automatic recovery.
  children.splice(
    0,
    children.length,
    ...mixed429.map((m) => new AssistantMessageComponent(m)),
    new UserMessageComponent("retry please"),
  );
  const afterUser = plain(children.flatMap((c) => c.render(120)));
  assert.equal((afterUser.match(/✕ Error/g) ?? []).length, 1);
  assert.match(afterUser, /×3/);
  assert.ok(!afterUser.includes("↻ Retried"));

  // 2e. Non-transient error followed by answer NEVER folds into Retried.
  const hardErr = mkErr(6_000, '401 {"error":{"message":"API_KEY_DISABLED","type":"authentication_error"}}');
  children.splice(
    0,
    children.length,
    new AssistantMessageComponent(hardErr),
    new AssistantMessageComponent(mkAnswer(7_000, "Switched key.")),
  );
  const hardOut = plain(children.flatMap((c) => c.render(120)));
  assert.equal((hardOut.match(/✕ Error/g) ?? []).length, 1);
  assert.ok(!hardOut.includes("↻ Retried"));

  // 2f. Clean-mode live flow: tool1 -> 429 JSON -> 429 plain -> tool2 absorbs retries into ONE group!
  await session.extensionRunner.emit({ type: "agent_start" });
  const bashDef = session.extensionRunner.getToolDefinition("bash");
  const tool1Comp = new ToolExecutionComponent("bash", "t1", { command: "echo 1" }, {}, bashDef, host.ui, temp);
  const tool2Comp = new ToolExecutionComponent("bash", "t2", { command: "echo 2" }, {}, bashDef, host.ui, temp);
  const err1Comp = new AssistantMessageComponent(mixed429[0]);
  const err2Comp = new AssistantMessageComponent(mixed429[1]);
  children.splice(0, children.length, tool1Comp);

  await session.extensionRunner.emit({ type: "tool_execution_start", toolName: "bash", toolCallId: "t1", args: {} });
  tool1Comp.markExecutionStarted();
  await session.extensionRunner.emit({ type: "tool_execution_end", toolName: "bash", toolCallId: "t1", result: {}, isError: false });
  tool1Comp.updateResult({ content: [{ type: "text", text: "1" }] }, false);

  // Pi emits message_end before scheduling backoff. The failed attempt stays
  // in the transcript during both the timer and the next in-flight request.
  const live = { session: { autoRetryEnabled: true, retryAttempt: 0 }, ...host, renderSessionItems() {} };
  InteractiveMode.prototype.renderSessionEntries.call(live, []);
  const liveRows = () => plain(children.flatMap(c => c.render(120))).trim();
  children.push(err1Comp);
  await session.extensionRunner.emit({ type: "message_end", message: mixed429[0] });
  assert.doesNotMatch(liveRows(), /✕ Error|trace_id|↻ Retried/);
  await session.extensionRunner.emit({ type: "agent_end", messages: [mixed429[0]] });
  live.session.retryAttempt = 1;
  assert.equal(liveRows(), "● Running(1 tool call · retrying 1)");
  await session.extensionRunner.emit({ type: "agent_start" });
  const streaming = new AssistantMessageComponent({ ...mkAnswer(1_500, ""), content: [] });
  children.push(streaming);
  assert.equal(liveRows(), "● Running(1 tool call · retrying 1)", "empty stream is not recovery");
  children.pop();
  children.push(err2Comp);
  await session.extensionRunner.emit({ type: "message_end", message: mixed429[1] });
  live.session.retryAttempt = 2;
  assert.equal(liveRows(), "● Running(1 tool call · retrying 2)");
  await session.prompt("/pretty-tui compact");
  const pendingCompact = liveRows();
  assert.equal((pendingCompact.match(/↻ Retrying 2/g) ?? []).length, 1);
  assert.doesNotMatch(pendingCompact, /✕ Error|trace_id|↻ Retried/);
  await session.prompt("/pretty-tui full");
  assert.match(liveRows(), /trace_id=015d9369/);
  await session.prompt("/pretty-tui clean");
  assert.equal(liveRows(), "● Running(1 tool call · retrying 2)");
  live.session.retryAttempt = 0;

  // Recovery: tool2 starts and completes -> retries absorbed into single activity group!
  children.push(tool2Comp);
  await session.extensionRunner.emit({ type: "tool_execution_start", toolName: "bash", toolCallId: "t2", args: {} });
  tool2Comp.markExecutionStarted();
  await session.extensionRunner.emit({ type: "tool_execution_end", toolName: "bash", toolCallId: "t2", result: {}, isError: false });
  tool2Comp.updateResult({ content: [{ type: "text", text: "2" }] }, false);
  await session.extensionRunner.emit({ type: "agent_settled" });

  // Note: holdToolActivity keeps a 1s minimum display hold on a live tool before
  // switching Running -> Done; wait slightly past 1s to verify settled Done state.
  await new Promise((r) => setTimeout(r, 1150));

  const collapsedClean = plain(children.flatMap((c) => c.render(120)));
  assert.equal((collapsedClean.match(/● Done/g) ?? []).length, 1, "single Done row across recovered retries");
  assert.match(collapsedClean, /Done\(2 tool calls · 2 retries\)/);
  assert.equal((collapsedClean.match(/✕ Error/g) ?? []).length, 0, "no red errors once absorbed");
  assert.equal((collapsedClean.match(/↻ Retried/g) ?? []).length, 0, "collapsed group hides retry detail row");
  assert.equal(err1Comp.render(120).length, 0);
  assert.equal(err2Comp.render(120).length, 0);

  // Expanding the Done row reveals tool1, ONE consolidated retry node [×2], and tool2.
  assert.deepEqual(tool1Comp.handleMouse({ type: "click", button: "left", x: 2, y: 1, width: 120 }), { handled: true });
  const expandedClean = plain(children.flatMap((c) => c.render(120)));
  assert.match(expandedClean, /Done\(2 tool calls · 2 retries\)/);
  assert.equal((expandedClean.match(/↻ Retried/g) ?? []).length, 1);
  assert.match(expandedClean, /↻ Retried · Rate limit exceeded\. \[×2\]/);
  assert.equal(err2Comp.render(120).length, 0);

  // 2g. Clean-mode unrecovered retry at end of run stays prominent red and never gets absorbed!
  await session.extensionRunner.emit({ type: "agent_start" });
  const tool3Comp = new ToolExecutionComponent("bash", "t3", { command: "echo 3" }, {}, bashDef, host.ui, temp);
  const err3Comp = new AssistantMessageComponent(mkErr(8_000, mixed429[0].errorMessage));
  const err4Comp = new AssistantMessageComponent(mkErr(9_000, mixed429[1].errorMessage));
  children.splice(0, children.length, tool3Comp);
  await session.extensionRunner.emit({ type: "tool_execution_start", toolName: "bash", toolCallId: "t3", args: {} });
  tool3Comp.markExecutionStarted();
  await session.extensionRunner.emit({ type: "tool_execution_end", toolName: "bash", toolCallId: "t3", result: {}, isError: false });
  tool3Comp.updateResult({ content: [{ type: "text", text: "3" }] }, false);
  children.push(err3Comp, err4Comp);
  await session.extensionRunner.emit({ type: "message_end", message: mkErr(8_000, mixed429[0].errorMessage) });
  await session.extensionRunner.emit({ type: "message_end", message: mkErr(9_000, mixed429[1].errorMessage) });
  await session.extensionRunner.emit({ type: "agent_settled" });
  await new Promise((r) => setTimeout(r, 1150));

  const unrecoveredClean = plain(children.flatMap((c) => c.render(120)));
  assert.match(unrecoveredClean, /Done\(1 tool call\)/);
  assert.equal((unrecoveredClean.match(/✕ Error/g) ?? []).length, 1, "unrecovered error stays prominent red");
  assert.match(unrecoveredClean, /×2/);
  assert.ok(!unrecoveredClean.includes("↻ Retried"));

  // 2h. First request rate-limited, with no tool group. Do not expose the
  // gateway payload until final failure, and preserve the original for export.
  const limit = mkErr(30_000, mixed429[0].errorMessage.replace("]", "] Please try again in 5s."));
  await session.extensionRunner.emit({ type: "agent_start" });
  children.splice(0, children.length, new AssistantMessageComponent(limit));
  await session.extensionRunner.emit({ type: "message_end", message: limit });
  live.session.retryAttempt = 1;
  assert.equal(liveRows(), "↻ Retrying 1 · Rate limit exceeded.");
  assert.doesNotMatch(liveRows(), /✕ Error|trace_id|AgentRouter API|↻ Retried/);
  await rm(dirname(savedErrorPath), { recursive: true, force: true });
  savedErrorPath = undefined;
  await session.prompt("/pretty-tui save-error");
  assert.ok(savedErrorPath);
  assert.equal(await readFile(savedErrorPath, "utf8"), limit.errorMessage);
  live.session.retryAttempt = 0;
  await session.extensionRunner.emit({ type: "agent_settled", aborted: true });
  assert.match(liveRows(), /✕ Error · AgentRouter API error \(429\)/);

  // A previous failure must stay visible during another turn's retry.
  await session.extensionRunner.emit({ type: "agent_start" });
  const later = mkErr(31_000, "fetch failed");
  children.push(new UserMessageComponent("again"), new AssistantMessageComponent(later));
  await session.extensionRunner.emit({ type: "message_end", message: later });
  live.session.retryAttempt = 1;
  assert.match(liveRows(), /✕ Error · AgentRouter API error \(429\)/);
  assert.match(liveRows(), /↻ Retrying 1 · fetch failed/);
  live.session.retryAttempt = 0;
  await session.extensionRunner.emit({ type: "agent_settled" });
  assert.match(liveRows(), /✕ Error · fetch failed/);

  for (const failure of [hardErr, { ...limit, timestamp: 32_000, content: [{ type: "text", text: "Partial answer" }] }, limit]) {
    live.session.autoRetryEnabled = failure !== limit;
    await session.extensionRunner.emit({ type: "agent_start" });
    children.splice(0, children.length, new AssistantMessageComponent(failure));
    await session.extensionRunner.emit({ type: "message_end", message: failure });
    assert.match(liveRows(), /✕ Error/, "hard errors, partial responses and disabled retries stay prominent");
    await session.extensionRunner.emit({ type: "agent_settled" });
  }

  console.log("Transient retry folding real Pi host tests passed.");
} finally {
  if (savedErrorPath) await rm(dirname(savedErrorPath), { recursive: true, force: true });
  if (session) await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
  session?.dispose();
  await rm(temp, { recursive: true, force: true });
}
