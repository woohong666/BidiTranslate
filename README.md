# 双向翻译 · Bidi Translate

一个 macOS [PopClip](https://pilotmoon.com/popclip/) 扩展：选中文字即可翻译。默认使用 DeepSeek 官方 `deepseek-flash`，当前对应 DeepSeek V4.1 Flash；也支持多家 OpenAI 兼容接口和实验性的 OpenCode Go 多协议模型。

> 当前版本：**v15.1.1**。需要 PopClip 2026.8.1（build 6221）或更高版本。

## 功能

### 主栏

| 按钮 | 行为 |
| --- | --- |
| **翻译** | 默认中文译成英文，其它语言译成简体中文；可在设置中更改目标语言 |
| **翻译（日语方向）** | 中文译成日文，其它语言译成简体中文；可直接点选 |
| **翻译并替换** | 在支持 Paste 的输入框中直接替换选中文字，并恢复原剪贴板 |
| **备选译法** | 生成 2 / 3 / 4 个不同表达，复制并用全屏大字显示 |

“翻译”“翻译（日语方向）”和“译成…”默认采用**智能显示**：短句使用 PopClip 单行气泡（点击粘贴），多段或长文弹出 macOS 原生分段式悬浮阅读窗（正常字号、可滚动、按 Esc 或点击外部关闭），且都会自动复制到剪贴板。也可在“译文显示”中切换为“分段阅读窗”“单行预览”或“全屏大字”。

### 更多

- 朗读原文 / 朗读译文
- 译成…：临时指定目标语言
- 双语对照
- 语言学习卡：翻译、生词、音标、例句和用法
- 命名风格：`camelCase` / `PascalCase` / `snake_case` / `kebab-case`
- 模型对比：两个模型并行翻译并显示耗时、token
- Go 模型目录：读取 OpenCode Go 的实时模型 ID
- 自定义动作：润色、解释、总结、邮件改写等（跟随“译文显示”设置）

### 稳定性与体验

- SSE 流式显示；中断或不支持流式时自动请求完整响应
- 主接口暂不可用时自动使用已配置的 OpenCode Go，并在 PopClip 中提示
- 408、429、5xx 和网络超时自动重试一次
- 长文本统一译文语言，按段落、换行和句末自动分段翻译
- 术语表、目标语言、语气 / 领域设置
- API Key 使用 macOS 钥匙串保存

## 安装

1. 双击 `BidiTranslate.popclipext` 或 `BidiTranslate.popclipextz`。
2. 按 PopClip 提示确认。
3. 选中文字，打开扩展设置并填写 API Key。

## 默认配置

- 接口预设：**DeepSeek API**
- 模型：**`deepseek-flash`**（DeepSeek V4.1 Flash）
- 目标语言：自动（中文→英文，其它→简体中文）；日语方向可直接点选，也可设为默认
- 关闭思考：开启
- 流式显示：开启
- 长文本自动分段：开启
- 自动备用接口：开启，默认 OpenCode Go（需填写第二个 API Key）

## 接口与模型

| 预设 | Base URL | 默认模型 |
| --- | --- | --- |
| DeepSeek | `https://api.deepseek.com` | `deepseek-flash` |
| 通义 Qwen | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` | `glm-4.5-flash` |
| Kimi | `https://api.moonshot.cn/v1` | `kimi-k2.6` |
| StepFun | `https://api.stepfun.com/v1` | `step-3.7-flash` |
| OpenAI | `https://api.openai.com/v1` | `gpt-4.1-mini` |
| OpenCode Go（实验） | `https://opencode.ai/inference/go` | `deepseek-v4.1-flash` |

### OpenCode Go

作为备用时，把 OpenCode Console 创建的 Go API Key 填在“第二个 API Key”。OpenCode Go 工作区需启用 Global 地区才能使用默认的 DeepSeek V4.1 Flash。作为主接口时，在“接口预设”选 **OpenCode Go（实验）** 并填写主 API Key。支持三种协议：

- Chat Completions：DeepSeek、GLM、Kimi、MiMo、LongCat、Hy3 等
- Responses：GPT、Grok、Muse Spark
- Anthropic Messages：Qwen、MiniMax

协议默认自动识别；填写 Other… 的新模型时，可以在“OpenCode Go 协议”中手动指定协议。Go 模型目录会变化，可使用“更多 → Go 模型目录”查看实时列表。

OpenCode Go 官方主要面向编程代理流量，翻译场景属于实验性使用；请注意套餐额度、服务端策略和各模型的数据保留政策。

## 重要设置

### 主接口失败时使用备用接口

翻译、学习卡、命名风格和自定义动作遇到配额不足（HTTP 402）、限流、超时、网络错误、5xx 或无有效译文时，会使用已配置的备用接口。跨厂商时使用第二个 API Key，并发送本次所选文字。主接口认证和参数错误会提示检查设置。升级后，旧版已保存的开关和第二个预设可能继续生效；如需默认备用路线，请确认开关已打开且第二个预设为 OpenCode Go。

### 流式显示

默认开启。单行预览模式会在生成过程中更新预览；大字模式等完整译文后显示。复制和粘贴也会等待完整结果。模型对比固定使用普通响应。

### 长文本

默认每次请求最多 24,000 个 Unicode 字符。自动模式会依据整段原文选定一个目标语言，再分段翻译并保留段落间距。只含汉字的长文按中文识别；遇到纯汉字日文，可在“更多 → 译成…”中指定中文。

填 `0` 表示取消插件字符上限，同时也不会自动分段；这不代表厂商 API 没有上下文限制。

## 思考模式

扩展只在已知支持时注入参数：

- DeepSeek：`thinking: {type: "disabled"}`
- GLM-5.3 / GLM-5.3 Flash：不能关闭思考，自动使用 `reasoning_effort: "low"`
- 其它支持关闭的 GLM：`thinking: {type: "disabled"}`
- Qwen3：`enable_thinking: false`

使用自定义 Base URL / 代理，或 OpenCode Go 的 Responses / Anthropic Messages 协议时，扩展不会主动注入 Chat Completions 思考参数。Anthropic Messages 协议默认按输入长度动态设置 `max_tokens`（8192～16384），可在“额外请求参数”中覆盖。

## 按 App 禁用

编辑 `BidiTranslate.popclipext/Config.js` 中的静态数组：

```js
const excludedApps = ["com.apple.Terminal", "com.microsoft.VSCode"];
```

数组留空时不限制 App。由于 PopClip 的 network 扩展不能同时使用动态 population，不能把这个功能做成普通设置项。

## 常见问题

- **401 / 无权限**：检查对应接口的 API Key；跨厂商备用或对比时需要单独填写第二个 Key。
- **HTTP 400**：检查模型 ID、OpenCode Go 协议选择和额外请求参数；GLM-5.3 不要手动发送 `thinking: {type:"disabled"}`。
- **仍然很慢**：确认“关闭思考模式”已开启；GLM-5.3 只能使用 low effort。网络、服务端排队和文本长度也会影响速度。
- **流式没有逐字显示**：部分代理不会转发 SSE，扩展会自动改用完整响应，但最终翻译仍可正常完成。
- **想使用新 Go 模型**：先用“更多 → Go 模型目录”查看 ID，再在模型中选择 Other…，并按模型接口选择 Go 协议。

## 从源码构建

```bash
npm test
npm run load
npm run build
```

`npm run load` 使用 PopClip 自带 JavaScript 测试环境检查模块加载；`npm run build` 会生成 `BidiTranslate.popclipextz` 并排除 `.DS_Store`。

## 更新日志

- **v15.1.1**：完整译文默认使用全屏大字显示，设置中可切换为单行预览。
- **v15.1**：新增日语方向，更新 OpenCode Go 端点并设为默认备用，修复流式中断和分段语言不一致。
- **v15.0**：新增 SSE 流式预览；支持 OpenCode Go 的 Chat Completions、Responses 和 Anthropic Messages；新增协议自动识别与手动选择；完善备用接口、长文本分段、自动重试和实时 Go 模型目录。
- **v14.0**：新增备用接口、长文本分段、429/5xx 重试和 Go 实时模型目录。
- **v13.3**：修复 GLM-5.3 / GLM-5.3 Flash 不能关闭思考模式的问题。
- **v13.1–v13.2**：合并重复中英入口，默认 DeepSeek V4.1 Flash，加入 OpenCode Go 实验预设并修复 `0` 不限字符数。

## 文件结构

```text
BidiTranslate/
├── README.md
├── LICENSE
├── package.json
├── BidiTranslate.popclipextz
├── test/
│   ├── actions.test.js
│   ├── lib.test.js
│   └── load.js
└── BidiTranslate.popclipext/
    ├── Config.js
    ├── lib.js
    └── README.txt
```

## 官方参考

- [PopClip Actions](https://www.popclip.app/dev/actions)
- [PopClip JavaScript environment](https://www.popclip.app/dev/js-environment)
- [DeepSeek Models & Pricing](https://api-docs.deepseek.com/quick_start/pricing/)
- [DeepSeek Thinking Mode](https://api-docs.deepseek.com/guides/thinking_mode)
- [OpenCode Go](https://opencode.ai/docs/console/go/)
- [GLM Thinking](https://docs.z.ai/guides/capabilities/thinking)

## License

MIT
