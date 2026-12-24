# 错误模板合并方案

## v0.3.9 日用版：瞬时重试

日用来源为 `git:github.com/mapleluvr/pi-pretty-tui`，跟踪 fork 的 `main`。`feat/transient-retry-folding` 从 `df1eadb` 合入上游 `79317d1`（合并点 `21468e4`），经性能修复后于 `882ae10` 快进至 `main`。原 D 盘 worktree 仅作开发使用，和 Pi 管理的仓库共享 Git 对象。历史版本和旧环境见下文。

普通错误仍按下文的模板规则匹配。瞬时错误先按 `errorFoldKey` 处理网关包装和连接超时目标，保留状态、类型及错误代码的区别。自动重试关闭、取消或结束且未恢复时，各原因仍有独立的错误预览。相同 provider、model、API 的连续瞬时错误紧接非终止 assistant 消息或工具执行时，可跨原因显示一条 `↻ Retried`。这里的“恢复”仅表示 transcript 出现后续活动，未校验下一条回答的模型是否相同或是否含文字。`clean` 将继续思考或调用工具的重试计入活动组。确定性错误和用户消息打断连续段，`full` 仍逐次显示。

### 实时重试与历史回放

Pi 在 `message_end` 之后才决定是否自动重试。`clean` 和 `compact` 仅对正在运行、已启用自动重试且处于本轮待处理集合的独立瞬时错误显示临时状态。先显示 `retry pending`，确认尝试次数后显示 `retrying 1` 等。Pi 的 `retryAttempt` 覆盖倒计时和下一次请求在途阶段，`isRetrying` 只覆盖等待。空的流式消息不提前触发恢复。折叠的工具组在 Running 行显示状态；其他场景用一行提示原因，省略网关推荐的等待秒数。最终失败的模板匹配仍保留秒数、类型和错误码。

`agent_end` 仅结束一次尝试。新工具、思考或正文到达时按原有方式归组；`agent_settled`、新用户消息和压缩边界清除临时状态。历史回放保持原有最终错误预览，`full` 和 `save-error` 保留各次记录的访问路径。

### 重绘与恢复验证

Pi 1.10.0，120 列。对最近修改的 26 份本机会话执行 `buildContextEntries()`，从中取最长的同源连续段，保留全部 63 条原始消息。分别以这段消息结尾和追加一条测试回答，离线渲染真实组件；预热后取 31 次重绘中位数。数字只覆盖该片段，未计入完整会话加载或终端输出。

| 模式和结尾 | 合并点 | 修复后 | 两版行数 |
| --- | ---: | ---: | ---: |
| clean，未恢复 | 10.306 ms | 0.080 ms | 3 |
| clean，追加回答 | 9.603 ms | 0.094 ms | 3 |
| compact，未恢复 | 4.360 ms | 0.115 ms | 3 |
| compact，追加回答 | 4.429 ms | 0.120 ms | 5 |

在 `clean` 的 128 条受控 429 样本上，追加回答后为 31.012 → 0.128 ms，未恢复为 31.167 → 0.142 ms（各 11 次中位数）。顺序重绘时，连续组件共享重试段范围；历史恢复时，同一段复用下一个活动或边界的判断。活动组通过已维护的计数和成员位置判断可展开性与重试位置。原地替换同一段里的某次失败时，已展开的详情按 descriptor 更新。

`npm test` 中的 `tests/transient-retry-folding.mjs` 和 `tests/regression.mjs` 统计下标访问次数，约束顺序重绘、逆序重绘、会话恢复和活动组查询，避免机器速度影响回归判定。

## 初版工作位置与交付状态

- checkout：`D:\Projects\TempProjects\pi-pretty-tui-error-folding`
- 分支：`design/template-error-folding`
- 基线：原本启用的 `mapleluvr/pi-pretty-tui`，commit `ec1560cae0490144c063e84a5b5bdc5ff5c72905`。
- 已实现模板匹配与回归验证，并按用户要求将 `C:\Users\mapleland\.pi\agent\settings.json` 中的 pretty-tui git 来源替换为本地 checkout。`npm:pi-pretty-tui` 继续保持 `extensions: []`；已有会话运行 `/reload` 后采用新来源，新启动会话自动加载 checkout。
- 切换前备份：`C:\Users\mapleland\.pi\agent\settings.json.bak-pretty-checkout-20261119-214436`。原管理仓库继续保留：checkout 通过 Git worktree 创建，共享其 Git object database；使用此 worktree 期间需保留原仓库。
- `pi list` 已确认本地来源；Pi 1.5.2 的真实 loader 从全局配置中的启用条目解析到 checkout 的 `extensions/index.ts`，确认一个 pretty-tui 实例、零 loader error；真实错误折叠测试重新通过。
- 初版验证时本机 Pi 为 1.5.2；当时仓库开发依赖基线为 1.3.0。

## 用户任务与显示方式

模型过载后，自动重试会连续产生相同的失败原因，各次 request ID 不同。当前基线仅允许长 hex / UUID 变化，因此用户提供的四条 AnyRouter 字母数字 request ID 仍显示为四个独立错误。

在 `clean` / `compact` 中，同一段连续失败合并为第一条完整原文，末尾显示 `×4`。计数包含第一条；随后相同失败到来时计数增加。代表错误里的 request ID 属于第一条，查看后续各次 ID 使用 `/pretty-tui full`。

实际 Pi 1.5.2 消息组件在宽度 120 下渲染为：

```text
✕ Error · AnyRouter API error (500): {"message":"当前模型 gpt-6-astra 负载已经达到上限，请稍后重试 (request
          id: 20261119200219753239291lL9Hj67L)","type":"new_api_error","param":"","code":"get_channel_failed"} ×4
```

三个模式都只对错误原文的前 2,048 个 UTF-16 代码单元进行换行，最多显示六行，其中包含需要时显示的省略提示。`full` 逐次显示错误。`/pretty-tui save-error [n]` 将当前 transcript 中倒数第 `n` 次错误的完整原文写入临时文件，默认导出最近一次。计数包括合并的重试。已有 session 消息和 provider 重试流程继续沿用 Pi 的行为，runtime notification 仍随其 UI 生命周期保留。

## 匹配规则

两个错误须同时满足以下条件：

1. **范围一致**：只处理独立错误。assistant 消息必须以 `stopReason: error` 结束，且没有 thought、tool call 或可见回答内容；Pi runtime error 继续使用现有独立错误入口。
2. **身份一致**：错误来源类型、标题一致。assistant 还比较消息记录中的 `provider`、`model`、`api`；缺失字段以缺失值参与比较。assistant 错误与 runtime error 分开计数。
3. **模板一致**：短错误提取下表中的明确 ID 值，编码为 typed slot，再精确比较剩余正文。超过 2,048 个 UTF-16 代码单元的错误要求原文完全相同。
4. **排列连续**：只合并 transcript 中连续相邻的同模板错误。用户输入、回答、工具、通知、warning 或任意其他组件都会结束当前计数；相同错误在边界之后重新开始。没有全会话去重或时间窗口。

### 唯一允许变化的字段

| 条件 | 规则 |
|---|---|
| 标签族 | `request id`、`trace id`、`correlation id` |
| 标签形式 | 连写 camelCase（如 `requestId`）、一个空格/Tab、`_`、`-`；可加 `X-` 前缀，如 `X-Request-ID` |
| 分隔符 | `:` 或 `=`，周围可有空格/Tab，支持普通 JSON 字段引号 |
| ID 值 | 完整的 8–128 字符 token，以 ASCII 字母/数字开头；后续为 ASCII 字母、数字、`_`、`-`；至少含一位数字 |
| 多个字段 | 一条错误中的多个合规 ID 可同时变化，各字段间文本仍须精确一致 |
| token 边界 | 标签不能嵌在其他名称/路径中，值不能只是较长 token、路径或 Unicode 名称的前缀 |

标签识别忽略大小写，但匹配指纹保留原始标签、空白、标点和字段顺序。因此 `request_id` 与 `trace_id`、大小写变化、JSON 字段重排或实际正文空白变化都产生不同模板。终端自身的自动换行发生在匹配之后，不改变指纹。

内部表示采用字符串片段与 typed slot 的数组。例如：

```text
Failed [request_id=req_12345678]; limit=100
→ ["Failed [request_id=", ["request-metadata-id"], "]; limit=100"]
```

literal `<id>` 等正文与 typed slot 具有不同表示。这提供确定性的等价关系，也避免相似度链式聚合：原因 A 的不同请求可以合并，原因 B 仍形成新的错误。

实现：`extensions/error-template.ts`。来源/身份及相邻 run 判断：`extensions/index.ts` 的 `errorDescriptor` / `errorRun`。

## 预期覆盖

| 情形 | 预期 |
|---|---|
| 用户提供的四条 AnyRouter `get_channel_failed`，仅 request ID 改变 | 一条完整原文 `×4` |
| AgentRouter `invalid_request_error`，`msg_...` / `rs_...` 一致，只有 trace ID 改变 | 合并 |
| 429 rate limit、500/502/503 gateway、timeout 等错误，仅明确的追踪 ID 改变 | 合并 |
| 相同错误包含 request ID 和 correlation ID，两者都改变 | 合并 |
| 完全相同的 `fetch failed` / `WebSocket error` / 认证失败错误 | 相邻重复合并，无需有 ID |
| 同一模板的长数字 ID、带前缀字母数字 ID、hex ID、通常的 UUID，且标签明确 | 合并 |
| 模型、provider、API、HTTP 状态、错误类型、错误码、失败原因发生变化 | 独立显示 |
| 额度、重试秒数、token 数、路径、revision、`msg_...` / `rs_...` 改变 | 独立显示 |
| 未标注 UUID / hex、`job_id`、`user_id`、裸 `request` / `trace` 等未知或含糊字段改变 | 独立显示 |
| 有正文或思考的部分失败响应、工具错误结果 | 沿用对应组件的独立详情 |
| 最终 `Retry failed after N attempts: ...` 汇总与单次 provider 错误 | 文案不同，独立显示 |

这些规则减少连续重试造成的 transcript 噪声，保留失败原因变化的可见性。API 的负载、认证、路由或网络问题继续由相应 provider 与重试机制处理。

## 相对基线的行为变化与边界

- **扩大明确 metadata 的值范围**：覆盖 AnyRouter 非 hex 的字母数字 request ID，支持长数字和前缀 ID。
- **收紧未标注内容**：基线按形状忽略任意长 hex / UUID；本方案要求明确标签。这样 revision、错误码或 hash 差异继续可见。历史回归示例同步改成明确的 ID 标签。
- **补充 assistant 身份边界**：即使报错文本完全相同，更换 provider / model / API 后也会形成不同 run。

当前选择优先避免误合并，因此格式变化、转义格式变化、未知追踪字段、8 字符以下 ID、128 字符以上 ID、含其他字符的 ID 保持独立。后续扩展 allowlist 时，应提供真实输入与至少一条语义相近的反例。

明确的 ID 标签仍是一项文本约定。如果服务把有业务含义的值放入 `request_id` 等字段，这些变化也会被视为请求身份差异；`full` 显示各次错误，`save-error [n]` 提供对应原文。

## 验证与复现

Windows / Node 24.15.0：

- 修改前 `npm test` 通过。
- 加入用户四条输入的回归断言后，基线失败：实际 4 条，预期 1 条。
- 实现后 `npm test` 通过：TypeScript check、36 个模板专项测试、原有 renderer regression、真实 Pi loader 共存测试，以及真实 Pi error folding 测试。
- `npm pack --dry-run`、`git diff --check` 通过；发布清单包含新增模板模块与本文。
- 主动 LSP probe 未报告新增 TypeScript 错误；部分 server 的 clean 确认不完整，静态验证以通过的 `tsc` 为据。辅助 AST 检查报告 `index.ts` 两处既有 `Record<string, any>`，已核对基线中同样存在，本次未调整其契约。
- 本机 Pi 1.5.2：使用真实 loader 加载 checkout 发布源码，在独立临时 agent directory 中调用实际 `showError` 和 `AssistantMessageComponent`；验证 `clean` / `compact` 的 runtime 与 assistant 错误合并、`full` 四个原始 ID、原始消息/组件保留，以及 reload 后重建。
- renderer regression 覆盖宽度 20 / 30 / 80 / 120、反向 render 顺序、provider / model / API 边界和内容变化。
- 原始输入：`tests/error-folding-fixtures.mjs`。该文件直接保留用户给出的 request ID 与错误文案。

基础验证：

```powershell
Set-Location 'D:\Projects\TempProjects\pi-pretty-tui-error-folding'
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm pack --dry-run
```

本机 Pi 1.5.2 的独立验证与文本产物：

```powershell
$env:PI_HOST_MODULE = 'C:\Users\mapleland\.pi\agent\install\releases\1.5.2\node_modules\@earendil-works\pi-coding-agent\dist\index.js'
$env:PI_ERROR_FOLDING_ARTIFACT_DIR = 'D:\Projects\TempProjects\pi-pretty-tui-error-folding-artifacts'
node tests/error-folding-host.mjs
node tests/coexistence.mjs
Remove-Item Env:PI_HOST_MODULE
Remove-Item Env:PI_ERROR_FOLDING_ARTIFACT_DIR
```

产物：`pi-pretty-tui-error-folding-artifacts/clean.txt`、`compact.txt`、`full.txt`，由实际消息组件输出并移除终端控制序列。

以上验证覆盖真实 host 类与渲染行；交互终端截图、鼠标体验及真实网络重试的端到端观测尚未执行。全局启用来源是本地 checkout。已有会话运行 `/reload` 后生效。

## 长会话内存回放

在 Windows 上用 Node 24.15.0 和 Pi 1.7.0 回放同一份真实 JSONL。样本文件为 207.38 MiB，包含 16,639 条记录、159 条可用于构建终端视图的上下文记录，最长错误为 1,850,620 个 UTF-16 代码单元。每次在独立进程中加载 session 并构建 transcript，按相同顺序执行首帧、滚动、输入重绘和窗口改宽。比较的是 Git 基线与当前 checkout 的 `clean` 模式。

| 指标 | 基线 | 当前 checkout |
|---|---:|---:|
| 首帧 transcript 行数 | 17,731 | 300 |
| 输入重绘中位耗时 | 2,294 ms | 2.23 ms |
| 回放过程中采样的最大 JS heap | 859 MiB | 388 MiB |
| 进程峰值驻留内存 | 1,223 MiB | 574 MiB |
| 回放完成后强制 GC 的 JS heap | 327 MiB | 323 MiB |

两次在首帧前强制 GC 后都保留 320 MiB。错误预览上限降低的是渲染期间的分配峰值。Pi 仍先加载和解析完整 session，扩展的错误预览在这一步之后生效。回放量化了渲染压力，实际 OOM 的退出原因尚待崩溃证据确认。

另一个 50.87 MiB 样本有 3,007 条上下文记录。已完成工具卡片复用渲染行，嵌套调用按父节点索引。输入重绘中位耗时在 `clean` 中从 22.49 ms 降到 5.71 ms，在 `compact` 中从 169.15 ms 降到 16.11 ms。`full` 仍生成 165,841 行，首次进入和调整宽度都花费数秒。
