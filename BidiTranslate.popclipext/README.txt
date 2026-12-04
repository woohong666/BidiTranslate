双向翻译 (Bidi Translate) — PopClip 扩展 v15.1.1
===============================================

新增日语方向，更新 OpenCode Go 接口，并修复流式中断和长文本分段。主接口默认使用 DeepSeek 官方。

主栏按钮
--------
1. 翻译
   按设置里的“目标语言”翻译。默认中文 -> English，其它语言 -> 简体中文。
   译文默认使用“智能”显示：短句用 PopClip 单行气泡（点击粘贴），长文或多段弹出分段式悬浮阅读窗（正常字号、可滚动、按 Esc 或点击外部关闭），均自动复制到剪贴板。在“译文显示”中也可切换为“分段阅读窗”、“单行预览”或“全屏大字”。

2. 翻译（日语方向）
   中文 -> 日本語，其它语言 -> 简体中文。设置的“目标语言”也可选日语自动方向。

3. 翻译并替换
   仅在支持 Paste 的输入处显示；直接把译文替换选中文字，并恢复原剪贴板。

4. 备选译法
   按设置生成 2/3/4 个不同表达，复制到剪贴板并大字显示。

5. 更多 ▸
   - 朗读原文 / 朗读译文：macOS say，点击 PopClip 转圈可停止。
   - 译成…：一次性指定目标语言，不改变设置。
   - 双语对照：译文 + 原文，大字显示。
   - 语言学习卡：中英翻译 + 生词/音标/例句/用法。
   - 命名风格：camelCase / PascalCase / snake_case / kebab-case，仅在支持 Paste 时显示。
    - 模型对比：两个模型并行翻译，并显示耗时；接口返回 usage 时同时显示 token 数。
    - Go 模型目录：读取 OpenCode Go 的实时模型 ID，方便手动填写新模型。
    - 自定义动作：使用设置里的提示词完成润色、解释、总结等。

模型与思考模式
--------------
模型列表采用“已知模型表 + Other…”设计。未知模型仍可手填，不会因为模型名不在列表里被拦截。升级兼容：旧版保存的 deepseek-chat、deepseek-reasoner、deepseek-v4-flash 等会自动迁移到 deepseek-flash。

DeepSeek 当前默认明确选中 V4.1 Flash，API 模型名为 deepseek-flash。DeepSeek 官方在 2026-09-10 发布 V4.1-Flash；旧 deepseek-chat / deepseek-reasoner 已不再作为推荐模型名。
截至本版，deepseek-v4-pro 仍保留为兼容入口，但不要把它理解为独立于 Flash 的第二个“质量优先”选项；官方近期说明该入口存在路由调整。

思考模式现在由 lib.js 的模型能力规则集中处理：
- DeepSeek：thinking = {type:"disabled"}
- GLM-5.3 / GLM-5.3 Flash：thinking = {type:"enabled"}, reasoning_effort = "low"（官方不允许关闭）
- 其它支持关闭的 GLM：thinking = {type:"disabled"}
- Qwen3：enable_thinking = false
- 未知模型：不主动注入思考参数，减少 400 风险

注意：如果填写了不同于预设的自定义 Base URL / 代理，或使用 OpenCode Go 的 Responses / Anthropic Messages 协议，本扩展不主动注入 Chat Completions 思考参数；Anthropic Messages 默认按输入长度动态设置 max_tokens（8192～16384），可在“额外请求参数”中覆盖。

备用接口与重试
--------------
默认启用备用接口，第二个预设为 OpenCode Go。请在“第二个 API Key”填写独立的 Go Key。
主接口遇到额度不足、限流、网络错误、5xx 或无有效译文时，PopClip 会提示切换并向备用接口发送所选文字。401/403 会提示检查凭据。
升级后，如旧设置仍保留，请检查备用开关和第二个预设。

流式显示
--------
默认打开“流式显示结果”。单行预览会逐步更新；全屏大字等待完整译文后显示。完整结果返回后才执行复制或粘贴。
如果代理不支持流式或传输中断，扩展会自动请求普通完整响应。模型对比固定使用普通响应。

OpenCode Go（实验性）
---------------------
作为备用时在“第二个 API Key”填写 OpenCode Console 创建的 Go Key；使用默认 DeepSeek V4.1 Flash 需在 Go 工作区启用 Global 地区。
默认地址为 https://opencode.ai/inference/go，各协议使用对应路径。同一请求的重试沿用 x-opencode-session。

下拉列表基于 2026-09-25 官方目录，现已支持三类协议：DeepSeek / GLM / Kimi / MiMo 等 `/chat/completions`；GPT、Grok、Muse Spark 的 `/responses`；Qwen、MiniMax 的 Anthropic `/messages`。
“OpenCode Go 协议”默认自动识别；使用 Other…填写新模型时，可手动选择 Chat Completions、Responses 或 Anthropic Messages。PopClip 设置列表仍是静态目录，可用“Go 模型目录”查看实时 ID。

注意：OpenCode Go 官方主要面向编程代理流量，翻译使用属于实验场景，不保证可用；请求可能受套餐额度、服务端策略及模型目录变化影响。选中的文本会发送给 OpenCode Go，模型的数据保留政策因模型而异，详见官方文档。

响应延迟
--------
DeepSeek 官方 API 默认开启思考模式；本扩展默认勾选“关闭思考模式”，使用默认 DeepSeek 地址和模型时会发送 thinking={type:"disabled"}。GLM-5.3 / Flash 是例外：官方不支持关闭思考，扩展会自动改用 low effort。
如果取消勾选，或填写自定义 Base URL / 代理，服务端可能仍开启思考。
流式开启且选择单行预览时，会先显示逐步生成的预览。网络、服务端排队、文本长度和译文长度也会影响等待时间。

语言检测 / 朗读
----------------
常规自动翻译由模型判断原文语言。分段翻译和朗读通过文字系统和常见词判断。纯汉字长文按中文识别；遇到纯汉字日文，可在“更多 → 译成…”中指定中文。

超长文本保护
------------
默认每次 API 请求最多 24000 个 Unicode 字符。超出后按一个目标语言顺序分段翻译并显示分段进度，保留源文间距。一旦切换到备用接口，后续分段继续使用它。
备选译法、模型对比、学习卡和命名风格不自动分段；填写 0 表示不限制且不触发分段。这个值不是任何厂商的 API 上限，只是本扩展的 UX 安全阈值。

额外请求参数
------------
“额外请求参数 (JSON)”可以加入 top_p、max_tokens、max_output_tokens、reasoning_effort 等高级参数。
为避免把基础请求结构破坏掉，不能覆盖：model、messages、stream、input、instructions、system。

模型对比
--------
- 第二个预设为“与当前相同”时，沿用当前地址和 Key，只换第二模型。
- 跨厂商时必须提供第二个 API Key；不会复用第一厂商的 Key。
- 结果示例：
  ① deepseek-flash · 1.24s · 83 tok
  ……

  ② qwen-plus · 1.51s · 91 tok
  ……

各平台 Base URL（OpenAI 兼容）
------------------------------
- DeepSeek:   https://api.deepseek.com
- 通义(中国):  https://dashscope.aliyuncs.com/compatible-mode/v1
- 智谱:       https://open.bigmodel.cn/api/paas/v4
- Kimi:       https://api.moonshot.cn/v1
- StepFun:    https://api.stepfun.com/v1
- OpenAI:     https://api.openai.com/v1
- OpenCode Go: https://opencode.ai/inference/go

按 App 禁用
-----------
编辑 Config.js 里的 const excludedApps = []; 填入 bundle id。
数组留空时不会传给 PopClip。

兼容性
------
需要 PopClip 2026.8.1 或更新版本（使用子菜单、JavaScript $ 命令与当前 option/action API）。
含 network/script 权限。

官方参考
--------
PopClip Actions: https://www.popclip.app/dev/actions
PopClip Options: https://www.popclip.app/dev/options
DeepSeek API 更新日志: https://api-docs.deepseek.com/zh-cn/updates/
DeepSeek 模型与价格: https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
DeepSeek 思考模式: https://api-docs.deepseek.com/guides/thinking_mode
OpenCode Go: https://opencode.ai/docs/console/go/
GLM 思考模式: https://docs.z.ai/guides/capabilities/thinking
