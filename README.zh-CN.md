# pi-pretty-tui

[English](./README.md) | 简体中文

为 [Pi coding agent](https://pi.dev/) 提供更清爽的界面：可折叠的工具与思考、跟随主题的圆角卡片，以及便捷的复制操作。

![pi-pretty-tui clean 模式：可展开的工具活动与复制入口](./assets/screenshot.png)

## 安装

```sh
pi install npm:pi-pretty-tui
```

安装后重启 Pi，或运行 `/reload`。

## 展示模式

运行 `/pretty-tui` 打开设置，选择模式：

| 模式 | 展示方式 |
|---|---|
| **clean**（默认） | 将工具与思考归入可折叠的 `Running` / `Done` 活动时间线。 |
| **compact** | 工具与思考分别显示为简洁卡片，展开查看详情。 |
| **full** | 在主题卡片中保留 Pi 原生详情与交互，思考默认展开。 |

三种模式均提供圆角消息与代码块、语法高亮、实时工作计时，以及回答末尾的耗时和复制入口。clean 和 compact 还支持展开查看嵌套工具调用。

clean 和 compact 中，扩展调用 `ctx.ui.notify(message, "info")`（或省略 type）使用相同展示：clean 加入当前 thought/tool 活动组，compact 独立显示。warning 和 error 保持独立，使用 `⚠` 和 `✕` 并形成硬边界；工具失败归属于对应工具详情。full 沿用 Pi 原生的 info、warning 投递行为，错误逐次显示。

点击活动行、工具标题或思考条目可展开、收起详情。clean 使用这些局部入口；compact 和 full 保留 Pi 的 `Ctrl+O`、`Ctrl+T` 快捷键。

| 命令 | 作用 |
|---|---|
| `/pretty-tui clean` | 切换到 clean |
| `/pretty-tui compact` | 切换到 compact |
| `/pretty-tui full` | 切换到 full |
| `/pretty-tui enable` / `/pretty-tui disable` | 启用或禁用插件，并自动重载 |
| `/pretty-tui background on` / `/pretty-tui background off` | 开启或关闭 compact 和 full 的卡片底色，并自动重载 |
| `/pretty-tui status` | 查看当前设置 |

**Card background** 默认开启。关闭后，compact 和 full 的卡片使用终端背景，保留边框和文字颜色。clean 下也可以调整这个选项，切换到 compact 或 full 后才能看到效果。

禁用插件后，Pi 恢复原生外观，已有设置会保留。此时菜单只显示 **Enabled — off**，可用命令只有 `/pretty-tui enable` 和 `/pretty-tui status`。重新启用后，原有设置会恢复生效，也可以继续修改。

### 重复错误

clean 和 compact 中，相邻的独立错误即使 trace、request 或 correlation ID 不同，也可合并显示第一条完整错误及 `[×2]` / `[×3]` 次数。来源类型、标题和周围文本必须完全一致；仅独立的长十六进制 ID（16–128 位且含字母）或 UUID 可以变化。短错误码、纯数字值及 `msg_...` / `rs_...` 等带前缀的标识仍要求一致。

其他会话条目会打断合并；带思考、工具调用或可见回答的错误不参与折叠。全屏模式下，点击第一条错误可展开或收起；展开后每条完整原始错误使用相同前缀、左侧对齐，不加序号，新追加的重复错误保留展开状态。会话记录保持不变，也可使用 `/pretty-tui full` 查看每次错误及原始 ID。

clean 和 compact 模式下，独立错误以紧凑的 `✕ Error · 原因` 展示。相邻短错误使用确定性的模板指纹：来源类型和标题相同，assistant 错误还要求消息中的 provider、model、API 相同；正文中只有明确标注的 request / trace / correlation ID 可以不同，其余文字、字段名、空白、标点和字段顺序保持精确匹配。

支持 `request id`、`request_id`、`request-id`、`requestId`，以及相同形式的 trace / correlation ID 和 `X-Request-ID` 等标签；标签识别忽略大小写，但原始标签本身仍参与精确比较。值必须是完整的 8–128 字符 token，以 ASCII 字母或数字开头，仅含 ASCII 字母、数字、`_` 或 `-`，且至少含一位数字。这覆盖 AnyRouter 的长字母数字 request ID、带前缀的追踪 ID、长数字 ID、十六进制 ID 和通常的 UUID；一条错误中可以有多个这样的字段。标签通过 `:` / `=` 引入值，也支持 JSON 引号。未标注的长 hex / UUID、`job_id` 等未知字段，以及普通模型、路径、revision、额度、错误码和 `msg_...` / `rs_...` 标识保持原样比较。

匹配后显示第一条错误，以暗色 `×2` / `×3` 标识总次数。其他 transcript 组件会打断计数，包含思考、工具或可见回答的错误保持独立。超过 2,048 个 UTF-16 代码单元的错误只在原文完全相同时合并。full 逐次显示错误。

三个模式都只取错误原文的前 2,048 个 UTF-16 代码单元，最多显示六行，包含需要时显示的省略提示。Assistant 已生成的回答照常显示。`/pretty-tui save-error` 将最近一次错误原文写入临时文件，`/pretty-tui save-error 2` 导出倒数第二次，计数包含已折叠的重试。会话里的错误原文仍可读取。已完成的工具卡片和活动摘要会复用上一次渲染的行。

本 checkout 的设计与验证记录见 [错误模板合并方案](docs/error-folding.md)。

## 复制操作

以 **fullscreen 全屏模式**启动 Pi，即可使用鼠标复制入口：

```sh
pi --tui-mode fullscreen
```

- **用户消息：** 点击正文或边框，复制原始文本。
- **代码块：** 点击 `[Copy]`，复制不含边框的代码。
- **最终回答：** 点击回答耗时旁的 `[Copy]`，复制不含思考和工具输出的回答。

拖动鼠标按选区处理，不触发整条消息复制。链接保留正常行为；文本复制不包含图片附件。

**Message copy** 控制用户消息点击复制和最终回答的 `[Copy]` 按钮。
**Code block copy** 独立控制代码块的 `[Copy]` 按钮。
两项均默认开启。在 `/pretty-tui` → **Copy settings** 子菜单中统一配置消息、代码块和选区复制，也可运行：

```text
/pretty-tui message-copy off
/pretty-tui message-copy on
/pretty-tui code-block-copy off
/pretty-tui code-block-copy on
```

切换任一选项会保存设置并自动重载 Pi。
布尔值 `messageCopy` 和 `codeBlockCopy` 与 `selectionCopy` 一起保存在 Pi agent 目录下的 `pretty-tui.json` 中。
关闭消息复制仍保留回答耗时和状态；关闭代码块复制仍保留边框、语法高亮和内容。
两项均不影响选区复制。

### 可选的无边框选区复制

在 `/pretty-tui` → **Copy settings** 中切换 **Selection copy**，或运行：

```text
/pretty-tui selection-copy on
/pretty-tui selection-copy off
```

这是**默认关闭的实验性选项**。在全屏模式下，复制鼠标选区时排除界面边框、标题和布局留白，保留正文里真实存在的框线字符。适用于三种展示模式，切换后保存设置并自动重载 Pi。

regular 非全屏模式由终端处理选择与复制，开启此选项也不会获得边框排除效果。fullscreen／regular 与 clean／compact／full 是两组独立设置。

## 必要说明

- 当前已在 **Pi 1.10.0** 上测试；未来 Pi 更新可能需要适配。
- 保留 Pi 原生输入行为和工具执行逻辑，包括第三方工具实现。
- 嵌套工具的文本详情会随会话保存以便恢复，内容可能截断；会话文件可能包含工具输出中的敏感信息。
- 版本变更与贡献者致谢见 [Releases](https://github.com/ykn0309/pi-pretty-tui/releases)。

## 卸载

```sh
pi remove npm:pi-pretty-tui
```

卸载后重启 Pi。

## 许可证

[MIT](./LICENSE)
