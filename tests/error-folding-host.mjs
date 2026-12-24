// Actual Pi loader and transcript components, isolated from global settings.
// PI_HOST_MODULE can select the locally installed Pi dist/index.js.
import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { anyRouterErrors, anyRouterRequestIds } from "./error-folding-fixtures.mjs";
import { stripTerminalSequences } from "@earendil-works/pi-tui";

const temp = await mkdtemp(join(tmpdir(), "pretty-error-host-"));
process.env.PI_CODING_AGENT_DIR = join(temp, "agent");
process.env.PI_OFFLINE = "1";
const hostModule = process.env.PI_HOST_MODULE
  ? pathToFileURL(resolve(process.env.PI_HOST_MODULE)).href
  : "@earendil-works/pi-coding-agent";
const { AssistantMessageComponent, InteractiveMode, createAgentSession, DefaultResourceLoader,
  SessionManager, SettingsManager, initTheme } = await import(hostModule);
// This pure text helper shares no component classes with the selected host.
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
    cwd: temp, agentDir: process.env.PI_CODING_AGENT_DIR, settingsManager,
    additionalExtensionPaths: [join(pretty, "index.ts")], noSkills: true,
    noPromptTemplates: true, noThemes: true, noContextFiles: true,
  });
  await loader.reload();
  assert.deepEqual(loader.getExtensions().errors, []);
  ({ session } = await createAgentSession({
    cwd: temp, agentDir: process.env.PI_CODING_AGENT_DIR, settingsManager,
    resourceLoader: loader, sessionManager: SessionManager.inMemory(),
  }));
  await session.bindExtensions({ uiContext: {
    ...session.extensionRunner.createContext().ui,
    notify(message) {
      const prefix = "Saved full error to ";
      if (message.startsWith(prefix)) savedErrorPath = message.slice(prefix.length);
    },
  } });
  initTheme("dark", false);
  const children = [];
  const host = {
    ui: { requestRender() {} },
    chatContainer: { children, addChild(component) { children.push(component); } },
  };
  // The actual showError entry point binds error folding to this transcript.
  InteractiveMode.prototype.showError.call(host, `Error\n${anyRouterErrors[0]}`);
  const messages = anyRouterErrors.map((errorMessage, index) => ({
    role: "assistant", provider: "anyrouter", model: "gpt-6-astra", api: "openai-responses",
    timestamp: 1795118539000 + index * 4000, content: [], stopReason: "error", errorMessage,
  }));
  const before = JSON.stringify(messages);
  const restore = () => children.splice(0, children.length, ...messages.map((message) => new AssistantMessageComponent(message)));
  const render = () => plain(children.flatMap((component) => component.render(120)));
  const snapshots = {};
  for (const mode of ["clean", "compact", "full"]) {
    await session.prompt(`/pretty-tui ${mode}`);
    if (mode !== "full") {
      children.length = 0;
      for (const error of anyRouterErrors) InteractiveMode.prototype.showError.call(host, `Error\n${error}`);
      const runtime = render();
      assert.equal((runtime.match(/✕ Error/g) ?? []).length, 1, `${mode}: runtime errors`);
      assert.match(runtime, /×4/);
      assert.equal(children.length, 4);
    }
    restore();
    const output = render();
    snapshots[mode] = output;
    if (mode === "full") {
      for (const id of anyRouterRequestIds) assert.ok(output.includes(id));
      assert.ok(!output.includes("×4"));
    } else {
      assert.equal((output.match(/✕ Error/g) ?? []).length, 1, mode);
      assert.match(output, /×4/);
      assert.ok(output.includes(anyRouterRequestIds[0]));
      assert.deepEqual(children[3].render(120), []);
    }
    assert.equal(children.length, 4);
    assert.equal(JSON.stringify(messages), before);
  }
  const huge = `Upstream rejected the request\n${"diagnostic line with 字 and indentation\n".repeat(1600)}`;
  const runtimeHuge = `Retry failed after 3 attempts: ${huge}RUNTIME_TAIL`;
  const assistantHuge = (suffix, content = []) => ({ ...messages[0], errorMessage: `${huge}${suffix}`, content });
  for (const mode of ["clean", "compact", "full"]) {
    await session.prompt(`/pretty-tui ${mode}`);
    children.length = 0;
    InteractiveMode.prototype.showError.call(host, runtimeHuge);
    InteractiveMode.prototype.showExtensionNotify.call(host, runtimeHuge, "error");
    const first = new AssistantMessageComponent(assistantHuge("FIRST_TAIL"));
    const duplicate = new AssistantMessageComponent(assistantHuge("FIRST_TAIL"));
    const different = new AssistantMessageComponent(assistantHuge("DIFFERENT_TAIL"));
    const partial = new AssistantMessageComponent(assistantHuge("PARTIAL_TAIL", [{ type: "text", text: "Partial answer survives" }]));
    children.push(first, duplicate, different, partial);
    for (const width of [20, 80, 120]) {
      for (const component of [children[0], first, different]) {
        const rows = component.render(width);
        assert.ok(rows.length > 0 && rows.length <= 7, `${mode}/${width}: oversized error must render a bounded preview (got ${rows.length} rows)`);
        assert.match(plain(rows), /…/);
        assert.doesNotMatch(plain(rows), /_TAIL/);
      }
    }
    assert.match(render(), /Partial answer survives/);
    assert.equal(first.lastMessage.errorMessage, `${huge}FIRST_TAIL`);
    if (mode === "full") {
      assert.ok(duplicate.render(120).length > 0);
    } else {
      assert.match(plain(first.render(120)), /×2/);
      assert.deepEqual(duplicate.render(120), []);
    }
  }
  await session.prompt("/pretty-tui save-error 6");
  assert.ok(savedErrorPath, "export command reports the output path");
  assert.equal(await readFile(savedErrorPath, "utf8"), runtimeHuge, "export retains the complete original body");
  const longLine = `extension-error ${"中".repeat(4096)}SINGLE_LINE_TAIL`;
  const extensionStack = `Error: overflow\n${" at real path\n".repeat(1000)}`;
  InteractiveMode.prototype.showExtensionError.call(host, "failure-source.ts", longLine, extensionStack);
  const extensionRows = children.at(-1).render(80);
  assert.ok(extensionRows.length <= 7);
  assert.match(plain(extensionRows), /failure-source\.ts/);
  assert.doesNotMatch(plain(extensionRows), /SINGLE_LINE_TAIL/);
  // Reload re-installs the patch against the same host classes and raw data.
  await session.reload();
  await session.prompt("/pretty-tui clean");
  InteractiveMode.prototype.showError.call(host, `Error\n${anyRouterErrors[0]}`);
  restore();
  assert.match(render(), /×4/);
  if (process.env.PI_ERROR_FOLDING_ARTIFACT_DIR) {
    const artifacts = resolve(process.env.PI_ERROR_FOLDING_ARTIFACT_DIR);
    await mkdir(artifacts, { recursive: true });
    for (const [mode, snapshot] of Object.entries(snapshots)) {
      await writeFile(join(artifacts, `${mode}.txt`), `${snapshot}\n`);
    }
  }
  console.log("Real Pi error folding passed (clean/compact/full, bounded errors, raw export, reload).");
} finally {
  if (session) {
    await session.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
    session.dispose();
  }
  if (savedErrorPath) await rm(dirname(savedErrorPath), { recursive: true, force: true });
  await rm(temp, { recursive: true, force: true });
}
