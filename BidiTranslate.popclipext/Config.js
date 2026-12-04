// #popclip
// name: 双向翻译
// identifier: com.woohong.popclip.bidi-translate
// icon: symbol:character.book.closed
// entitlements: [network, script]
// popclipVersion: 6221
// description: 多语言 AI 翻译：自动识别翻译方向、流式显示、备用模型、长文本分段、OpenCode Go 多协议模型、朗读、学习卡与自定义动作。

import axios from "axios";
import {
  PRESETS, VOICE, HAS_LETTER, NAMING_PROMPT, MODEL_VALUES, MODEL_LABELS,
  DEFAULT_MAX_INPUT_CHARS, characterCount, guardInput, maxCharsOf, splitTextByLimit, resolveDisplayStyle,
  thinkOffFor, protocolFor, detectSourceKey, targetKeyOf, autoTargetFor, resolveLearningTarget,
  buildPrompt, buildLearningPrompt, cleanOutput, parseExtraBody,
  provider1, provider2, toNaming,
} from "./lib.js";

// 按 App 禁用（静态）：填入 bundle id 后 PopClip 在这些 App 不显示本扩展。
const excludedApps = [];

function tokenInfo(usage) {
  if (!usage || typeof usage !== "object") return "";
  const total = Number(usage.total_tokens);
  if (Number.isFinite(total) && total > 0) return "" + total;
  const input = Number(usage.prompt_tokens ?? usage.input_tokens);
  const output = Number(usage.completion_tokens ?? usage.output_tokens);
  if (Number.isFinite(input) || Number.isFinite(output)) {
    return (Number.isFinite(input) ? input : "?") + "+" + (Number.isFinite(output) ? output : "?");
  }
  return "";
}

const options = [
  { type: "heading", identifier: "translationHeading", label: "翻译" },
  { identifier: "preset", type: "multiple", label: "接口预设",
    values: ["deepseek", "qwen", "zhipu", "kimi", "stepfun", "openai", "opencodego", "custom"],
    valueLabels: ["DeepSeek API（V4.1 Flash 默认）", "通义千问 Qwen", "智谱 GLM", "Kimi / Moonshot", "StepFun", "OpenAI", "OpenCode Go（实验）", "自定义"],
    defaultValue: "deepseek",
    description: "OpenCode Go 是实验性翻译接口；官方主要面向编程代理，翻译场景不保证可用。" },
  { identifier: "apikey", type: "secret", label: "API Key", description: "密钥保存在 macOS 钥匙串。OpenCode Go 请填 OpenCode Console 生成的 Go API Key。" },
  { identifier: "modelChoice", migrateFrom: "model", type: "multiple", label: "模型", allowNone: true, allowOther: true,
    values: MODEL_VALUES, valueLabels: MODEL_LABELS, defaultValue: "deepseek-flash",
    description: "选“None”使用当前预设的默认模型；“Other…”可手填模型 ID。DeepSeek 默认 deepseek-flash，OpenCode Go 默认 deepseek-v4.1-flash。" },
  { identifier: "baseurl", type: "string", label: "自定义 Base URL / 代理（可选）", description: "留空用预设地址。填写后会按自定义地址发送，适合兼容 API / 代理。" },
  { identifier: "goprotocol", type: "multiple", label: "OpenCode Go 协议",
    values: ["auto", "chat", "responses", "anthropic"],
    valueLabels: ["自动识别", "Chat Completions", "Responses", "Anthropic Messages"],
    defaultValue: "auto",
    description: "通常保持自动。使用 Go 的 Other…模型时，可手动指定它的 API 协议。" },
  { identifier: "target", type: "multiple", label: "目标语言",
    values: ["auto", "auto-ja", "zh", "en", "ja", "ko", "ru", "fr", "de", "es", "pt", "it", "ar", "th", "vi"],
    valueLabels: ["自动（中文→英文，其它→中文）", "自动（中文→日文，其它→中文）", "中文", "English", "日本語", "한국어", "Русский", "Français", "Deutsch", "Español", "Português", "Italiano", "العربية", "ไทย", "Tiếng Việt"],
    allowOther: true, defaultValue: "auto",
    description: "也可点“其它…”自由输入语言名，如 Traditional Chinese、Cantonese、Latin。" },
  { identifier: "tone", type: "multiple", label: "语气 / 领域",
    values: ["general", "tech", "formal", "casual", "marketing", "academic"],
    valueLabels: ["通用（默认）", "技术", "正式书面", "日常口语", "营销文案", "学术"], defaultValue: "general" },
  { identifier: "resultdisplay", type: "multiple", label: "译文显示",
    values: ["smart", "panel", "compact", "large"],
    valueLabels: ["智能（短句单行 / 长文阅读窗，默认）", "分段阅读窗（正常字号，可滚动）", "单行预览（点击粘贴）", "全屏大字"],
    defaultValue: "smart",
    description: "智能模式：短句用 PopClip 单行气泡，多段或长文弹出分段式悬浮阅读窗；均自动复制到剪贴板，按 Esc 或点击外部关闭。" },
  { identifier: "variantcount", type: "multiple", label: "备选译法数量",
    values: ["2", "3", "4"], valueLabels: ["2 个", "3 个（默认）", "4 个"], defaultValue: "3" },

  { type: "heading", identifier: "qualityHeading", label: "高级 / 质量" },
  { identifier: "disablethinking", type: "boolean", label: "关闭思考模式（更快）", defaultValue: true,
    description: "默认勾选。各模型按能力关闭思考或降为 low；GLM-5.3 / Flash 不支持关闭思考，会自动使用 low。自定义 Base URL 不注入参数。" },
  { identifier: "streaming", type: "boolean", label: "流式显示结果", defaultValue: true,
    description: "智能 / 单行预览模式会逐步显示译文；阅读窗与全屏大字等待完整译文后展示。接口不支持流式时会自动改用普通请求。" },
  { identifier: "fallback", type: "boolean", label: "主接口失败时使用备用接口", defaultValue: true,
    description: "主接口遇到额度不足、限流、网络错误、5xx 或无有效译文时，使用已配置的第二个接口。跨厂商需要第二个 API Key，选中文字会发送给备用接口。" },
  { identifier: "chunklong", type: "boolean", label: "长文本自动分段翻译", defaultValue: true,
    description: `超过每次请求上限（默认 ${DEFAULT_MAX_INPUT_CHARS} 字符）时按段翻译并合并。会产生多次请求；“备选译法”和模型对比不自动分段。` },
  { identifier: "temperature", type: "string", label: "Temperature", description: "默认 0.3；留空则不发送。部分自定义模型不接受时可清空。", defaultValue: "0.3" },
  { identifier: "maxchars", type: "string", label: "最大输入字符数", description: `用于防止一次选中超长文本导致请求过大或等待过久。默认 ${DEFAULT_MAX_INPUT_CHARS}；填 0 表示不限制。`, defaultValue: String(DEFAULT_MAX_INPUT_CHARS) },
  { identifier: "glossary", type: "string", multiline: true, label: "术语表 / 额外要求",
    description: "可选，每行一条。例如：Xray、Reality、VLESS 保持英文不翻译；“机场”译为 proxy provider。" },
  { identifier: "extrabody", type: "string", multiline: true, label: "额外请求参数 (JSON，可选)",
    description: '高级用法。可写 top_p、max_tokens、max_output_tokens、reasoning_effort 等；不能覆盖基础输入、model、messages、stream。' },

  { type: "heading", identifier: "speechHeading", label: "朗读" },
  { identifier: "voice", type: "string", label: "朗读语音（可选）",
    description: "留空按语言自动选择；也可填 macOS 中其它语音名，如 Meijia、Daniel。" },
  { identifier: "speakrate", type: "string", label: "朗读语速（可选）", description: "每分钟字数，约 120～220；留空使用系统默认。" },

  { type: "heading", identifier: "compareHeading", label: "模型对比" },
  { identifier: "preset2", type: "multiple", label: "第二个预设",
    values: ["same", "deepseek", "qwen", "zhipu", "kimi", "stepfun", "openai", "opencodego"],
    valueLabels: ["与当前相同（只比模型）", "DeepSeek", "通义 Qwen", "智谱 GLM", "Kimi", "StepFun", "OpenAI", "OpenCode Go（实验）"],
    defaultValue: "opencodego" },
  { identifier: "apikey2", type: "secret", label: "第二个 API Key（可选）", description: "跨厂商对比时才需要；不会把第一个厂商的 Key 发送给第二家。" },
  { identifier: "model2", type: "multiple", label: "第二个模型", allowNone: true, allowOther: true,
    values: MODEL_VALUES, valueLabels: MODEL_LABELS, defaultValue: "",
    description: "用于模型对比，也可作为备用模型；同厂商请选与当前不同的模型，跨厂商时选“None”可使用第二个预设默认模型。" },

  { type: "heading", identifier: "customHeading", label: "自定义动作" },
  { identifier: "customprompt", type: "string", multiline: true, label: "自定义动作提示词",
    description: "“更多 → 自定义动作”使用的系统提示词，例如润色、解释、总结、改写成邮件。",
    defaultValue: "请把下面的文字润色得更通顺自然，保持原意，只输出结果：" },
];

// ---- 核心请求 ----
function errorMessage(e) {
  return e && e.message ? e.message : String(e || "请求失败");
}

function responseStatus(e) {
  return e && e.response ? Number(e.response.status) : 0;
}

function retryableError(e) {
  const status = responseStatus(e);
  return !status || [408, 409, 425, 429].includes(status) || (status >= 500 && status < 600);
}

function canceledRequest(e) {
  return e && (e.code === "ERR_CANCELED" || e.name === "AbortError" || e.terminationReason === "uncaughtSignal");
}

function responseDetail(e) {
  const r = e && e.response;
  if (!r) return "请求失败：" + errorMessage(e);
  const detail = (r.data && r.data.error && (r.data.error.message || r.data.error)) || (r.data && r.data.message) || "";
  return "HTTP " + r.status + (detail ? "：" + detail : "");
}

function contentText(content) {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) return content.map(contentText).join("");
  if (!content || typeof content !== "object") return "";
  if (content.type && !["text", "output_text"].includes(content.type)) return "";
  const value = content.text ?? content.content ?? content.output_text;
  return typeof value === "string" ? value : "";
}

function responseText(data, protocol) {
  if (!data || typeof data !== "object") return "";
  if (protocol === "chat") {
    const message = data.choices && data.choices[0] && data.choices[0].message;
    return contentText(message && message.content);
  }
  if (protocol === "responses") {
    if (typeof data.output_text === "string") return data.output_text;
    const output = Array.isArray(data.output) ? data.output : [];
    return output.map(item => contentText(item && item.content)).join("");
  }
  const content = Array.isArray(data.content) ? data.content : [];
  return content.map(item => contentText(item)).join("");
}

function streamDelta(data, protocol) {
  if (!data || typeof data !== "object") return "";
  if (protocol === "chat") {
    const delta = data.choices && data.choices[0] && data.choices[0].delta;
    return contentText(delta && delta.content);
  }
  if (protocol === "responses") {
    return ["response.output_text.delta", "output_text.delta"].includes(data.type) ? contentText(data.delta) : "";
  }
  return data.type === "content_block_delta" && data.delta
    ? contentText(data.delta.text) : "";
}

function finishState(data, protocol) {
  if (!data || typeof data !== "object") return "";
  if (data.type === "response.incomplete") return "truncated";
  if (data.error || ["error", "response.failed", "response.refusal.done"].includes(data.type)) return "invalid";
  if (protocol === "responses") {
    if (data.type === "response.completed" || data.status === "completed") return "complete";
    if (data.status === "incomplete") return "truncated";
    return ["failed", "cancelled"].includes(data.status) ? "invalid" : "";
  }
  if (protocol === "anthropic") {
    const reason = data.stop_reason || data.delta?.stop_reason;
    if (reason === "max_tokens") return "truncated";
    if (reason && !["end_turn", "stop_sequence"].includes(reason)) return "invalid";
    return data.type === "message_stop" ? "complete" : "";
  }
  const reason = data.choices?.[0]?.finish_reason;
  if (!reason) return "";
  if (reason === "stop") return "complete";
  if (reason === "length") return "truncated";
  return "invalid";
}

function protocolEndpoint(p, protocol) {
  let base = p.base;
  if (p.presetName === "opencodego" && !p.usingCustomBase) {
    base += protocol === "anthropic" ? "/anthropic/v1" : "/openai/v1";
  }
  if (protocol === "responses") return base + "/responses";
  if (protocol === "anthropic") return base + "/messages";
  return base + "/chat/completions";
}

function requestHeaders(p, protocol) {
  const headers = { "Content-Type": "application/json" };
  if (p.presetName === "opencodego" && protocol === "anthropic") {
    headers["anthropic-version"] = "2023-06-01";
  }
  if (p.presetName === "opencodego" && p.usingCustomBase && protocol === "anthropic") headers["x-api-key"] = p.key;
  else headers.Authorization = "Bearer " + p.key;
  if (p.presetName === "opencodego") {
    // Each PopClip translation is a one-request conversation; identify the client truthfully.
    headers["User-Agent"] = "BidiTranslate-PopClip/15.1.1";
    headers["x-opencode-session"] = "ses_" + util.randomUuid();
  }
  return headers;
}

function requestBody(messages, p, options, protocol, streaming) {
  const system = messages.filter(m => m.role === "system").map(m => contentText(m.content)).join("\n\n");
  const user = messages.filter(m => m.role !== "system");
  const body = { model: p.model, stream: streaming };
  if (protocol === "responses") {
    body.instructions = system;
    body.input = user.length === 1 ? contentText(user[0].content) : user.map(m => ({ role: m.role, content: contentText(m.content) }));
  } else if (protocol === "anthropic") {
    const userChars = user.reduce((sum, m) => sum + characterCount(contentText(m.content)), 0);
    body.max_tokens = Math.min(16384, Math.max(8192, Math.ceil(userChars * 1.5)));
    if (system) body.system = system;
    body.messages = user.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: contentText(m.content) }));
  } else {
    body.messages = messages;
  }
  if (protocol === "chat" && options.disablethinking !== false && !p.usingCustomBase) {
    const off = thinkOffFor(p.model);
    if (off) Object.assign(body, off);
  }
  const rawTemp = String(options.temperature ?? "").trim();
  if (rawTemp) {
    const temp = Number(rawTemp);
    if (Number.isFinite(temp) && temp >= 0 && temp <= 2) body.temperature = temp;
  }
  Object.assign(body, parseExtraBody(options.extrabody));
  return body;
}

function parseJson(value) {
  try { return JSON.parse(value); } catch (_) { return null; }
}

function httpError(status, data) {
  const e = new Error("HTTP " + status);
  e.response = { status, data };
  return e;
}

function invalidTranslation(message, extra) {
  const error = new Error(message);
  error.invalidTranslation = true;
  if (extra) Object.assign(error, extra);
  return error;
}

// XHR 的 readyState=3 会逐步更新 responseText；用它解析 SSE，避免依赖浏览器/Node stream。
function postStreaming(url, body, headers, protocol, onDelta) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let offset = 0;
    let eventData = [];
    let finalData = null;
    let usage = null;
    let collected = "";
    let complete = false;
    let invalid = false;
    let truncated = false;
    let sawEvent = false;
    let settled = false;

    const fail = error => { if (!settled) { settled = true; reject(error); } };
    const consumeEvent = () => {
      if (!eventData.length) return;
      const payload = eventData.join("\n").trim();
      eventData = [];
      sawEvent = true;
      if (payload === "[DONE]") {
        if (protocol === "chat") complete = true;
        return;
      }
      const data = parseJson(payload);
      if (!data) { invalid = true; return; }
      const state = finishState(data, protocol);
      if (state === "truncated") truncated = true;
      if (state === "invalid") invalid = true;
      if (state === "complete") complete = true;
      if (data.type === "response.completed") finalData = data.response;
      const nextUsage = data.usage || data.response?.usage || data.message?.usage;
      if (nextUsage && typeof nextUsage === "object") {
        usage = usage ? Object.assign({}, usage, nextUsage) : Object.assign({}, nextUsage);
      }
      const delta = streamDelta(data, protocol);
      if (delta) { collected += delta; onDelta(delta); }
    };
    const consumeLine = line => {
      if (!line) consumeEvent();
      else if (line.startsWith("data:")) eventData.push(line.slice(5).replace(/^ /, ""));
    };
    const consume = final => {
      const raw = xhr.responseText || "";
      const end = final ? raw.length : raw.lastIndexOf("\n") + 1;
      if (end > offset) {
        raw.slice(offset, end).split(/\r?\n/).forEach((line, index, lines) => {
          if (index < lines.length - 1 || line) consumeLine(line);
        });
        offset = end;
      }
      if (final) consumeEvent();
      return raw;
    };

    xhr.open("POST", url, true);
    xhr.timeout = 45000;
    Object.keys(headers).forEach(key => xhr.setRequestHeader(key, headers[key]));
    xhr.onreadystatechange = () => {
      if (settled) return;
      const success = xhr.status >= 200 && xhr.status < 300;
      if (xhr.readyState === 3 && success) consume(false);
      if (xhr.readyState !== 4 || !xhr.status) return;
      if (!success) { fail(httpError(xhr.status, parseJson(xhr.responseText || ""))); return; }
      const raw = consume(true);
      if (sawEvent && truncated) {
        fail(invalidTranslation("译文因长度限制被截断，请调大 max_tokens 或缩小选区", { truncated: true }));
        return;
      }
      if (sawEvent && (!complete || invalid)) {
        fail(invalidTranslation("流式响应中断或未完成"));
        return;
      }
      settled = true;
      resolve({ data: sawEvent ? finalData : parseJson(raw.trim()), collected, usage });
    };
    xhr.onerror = () => fail(new Error("网络请求失败"));
    xhr.ontimeout = () => fail(new Error("请求超时"));
    xhr.onabort = () => {
      const error = new Error("请求已取消");
      error.name = "AbortError";
      fail(error);
    };
    try { xhr.send(JSON.stringify(body)); } catch (e) { fail(e); }
  });
}

async function sendRequest(url, body, headers, protocol, streaming, onDelta) {
  if (streaming) return postStreaming(url, body, headers, protocol, onDelta);
  return axios.post(url, body, { headers, timeout: 45000 });
}

async function chatDetailed(messages, p, options) {
  if (!p.key) throw popclip.settingsRequiredError();
  if (!p.base) throw popclip.settingsRequiredError("请填写接口预设，或填写“自定义 Base URL”");
  if (!p.model) throw popclip.settingsRequiredError("请填写“模型”，或选一个有默认模型的接口预设");

  const protocol = protocolFor(p.presetName, p.model, options.goprotocol);
  const url = protocolEndpoint(p, protocol);
  const headers = requestHeaders(p, protocol);
  const streaming = options.streaming !== false;
  const body = requestBody(messages, p, options, protocol, streaming);
  const sourceText = messages.filter(m => m.role === "user").map(m => contentText(m.content)).join("\n");
  const started = Date.now();
  let collected = "";
  let lastPreview = 0;
  const showPartial = delta => {
    collected += delta;
    if (!options.showPartial) return;
    const now = Date.now();
    if (now - lastPreview < 120) return;
    const preview = cleanOutput(collected, sourceText);
    if (preview) {
      lastPreview = now;
      popclip.showText(preview, { style: "compact", preview: false });
    }
  };

  for (let attempt = 0; ; attempt++) {
    const useStream = streaming && attempt === 0;
    try {
      const result = await sendRequest(url, { ...body, stream: useStream }, headers, protocol, useStream, showPartial);
      const state = finishState(result.data, protocol);
      if (state === "truncated") {
        throw invalidTranslation("译文因长度限制被截断，请调大 max_tokens 或缩小选区", { truncated: true });
      }
      if (state === "invalid") {
        throw invalidTranslation("接口未返回完整译文，请检查模型或输出长度限制");
      }
      const out = cleanOutput(responseText(result.data, protocol) || result.collected || "", sourceText);
      if (!out) throw invalidTranslation("接口返回为空，请检查模型或关闭思考模式");
      return {
        text: out,
        elapsedMs: Date.now() - started,
        tokens: tokenInfo(result.usage || result.data?.usage),
      };
    } catch (e) {
      if (canceledRequest(e)) throw e;
      const status = responseStatus(e);
      if (status === 401 || status === 403) throw popclip.settingsRequiredError("API Key 无效或无权限");
      const streamUnsupported = useStream && ((e.invalidTranslation && !e.truncated) || [400, 404, 405, 422].includes(status));
      const transient = !e.invalidTranslation && retryableError(e);
      if (attempt === 0 && (streamUnsupported || transient)) {
        if (collected && options.showPartial) popclip.showText("正在重新请求完整译文…", { style: "compact", preview: false });
        if (transient && !streamUnsupported) await sleep(700);
        continue;
      }
      const detail = e.invalidTranslation ? e.message : responseDetail(e);
      const error = new Error(detail.split(p.key).join("***"));
      error.canFailOver = e.invalidTranslation || transient || status === 402;
      throw error;
    }
  }
}

async function chat(messages, p, options, onFallback) {
  try {
    return (await chatDetailed(messages, p, options)).text;
  } catch (primaryError) {
    if (options.fallback === false || !primaryError.canFailOver) throw primaryError;
    const backup = provider2(options);
    if (!backup.key || !backup.model || (backup.base === p.base && backup.model === p.model)) throw primaryError;
    try {
      const label = backup.presetName === "opencodego" ? "OpenCode Go" : backup.model;
      popclip.showText("主接口暂不可用，正在使用备用接口：" + label, { style: "compact", preview: false });
      const result = await chatDetailed(messages, backup, options);
      if (onFallback) onFallback(backup);
      return result.text;
    } catch (backupError) {
      if (canceledRequest(backupError)) throw backupError;
      throw new Error("主接口失败：" + errorMessage(primaryError) + "；备用接口也失败：" + errorMessage(backupError));
    }
  }
}

function translateMessages(text, targetKey, options, variants) {
  return [
    { role: "system", content: buildPrompt(targetKey, options.tone, options.glossary, variants) },
    { role: "user", content: text },
  ];
}

async function runTranslate(text, options, variants, targetOverride) {
  const raw = String(text ?? "");
  if (!HAS_LETTER.test(raw)) return raw;
  const limit = maxCharsOf(options.maxchars);
  let target = targetKeyOf(options, targetOverride);
  let provider = provider1(options);
  const translate = (t, count) => chat(translateMessages(t, target, options, count), provider, options, backup => {
    provider = backup;
  });
  if (limit > 0 && characterCount(raw) > limit && options.chunklong !== false && variants === 1) {
    target = autoTargetFor(target, detectSourceKey(raw));
    const chunks = splitTextByLimit(raw, limit);
    const totalChunks = chunks.filter(c => HAS_LETTER.test(c)).length;
    const chunkOptions = Object.assign({}, options, { showPartial: false });
    const translateChunk = t => chat(translateMessages(t, target, chunkOptions, 1), provider, chunkOptions, backup => {
      provider = backup;
    });
    const translated = [];
    let current = 0;
    for (const chunk of chunks) {
      if (!HAS_LETTER.test(chunk)) {
        translated.push(chunk);
        continue;
      }
      current += 1;
      if (totalChunks > 1) {
        popclip.showText("正在翻译第 " + current + "/" + totalChunks + " 段…", { style: "compact", preview: false });
      }
      const [, before, content, after] = chunk.match(/^(\s*)([\s\S]*?)(\s*)$/);
      const result = await translateChunk(content);
      // 硬切处没有原文空格；非中日韩译文需要分隔词语。
      const previous = translated[translated.length - 1];
      const separator = /^[\p{Script=Latin}\p{N}]/u.test(result) &&
        /[\p{Script=Latin}\p{N}\p{P}]$/u.test(previous || "") && !before ? " " : "";
      translated.push(separator + before + result + after);
    }
    return translated.join("");
  }
  const t = guardInput(raw, limit);
  return translate(t, variants);
}

// ---- 朗读（macOS say） ----
const MAX_SPEAK_CHARS = 100000;

async function speak(text, voice, rate) {
  const content = String(text ?? "");
  if (!content.trim()) return;
  if (characterCount(content) > MAX_SPEAK_CHARS) {
    throw new Error("朗读文本过长（超过 " + MAX_SPEAK_CHARS + " 字符），请缩小选择范围");
  }
  const v = String(voice || "").trim();
  const r = parseInt(rate, 10);
  const extra = r >= 80 && r <= 500 ? ["-r", String(r)] : [];
  if (v) {
    try {
      await $`printf '%s' ${content} | /usr/bin/say -v ${v} ${extra} -f -`;
      return;
    } catch (e) {
      if (e && e.terminationReason === "uncaughtSignal") throw e;
    }
  }
  await $`printf '%s' ${content} | /usr/bin/say ${extra} -f -`;
}

// ---- 命名风格 ----
async function runNaming(text, options, style) {
  const t = guardInput(text, maxCharsOf(options.maxchars));
  if (!HAS_LETTER.test(t)) return t;
  let prompt = NAMING_PROMPT;
  const g = String(options.glossary || "").trim();
  if (g) prompt += "\nGlossary / extra instructions (follow strictly):\n" + g;
  const words = await chat([{ role: "system", content: prompt }, { role: "user", content: t }], provider1(options), options);
  return toNaming(words, style);
}

// ---- 自定义动作 ----
async function customAction(text, options) {
  const t = guardInput(text, maxCharsOf(options.maxchars));
  if (!t.trim()) return t;
  const prompt = String(options.customprompt || "").trim() || "请把下面的文字润色得更通顺自然，保持原意，只输出结果：";
  return chat([{ role: "system", content: prompt }, { role: "user", content: t }], provider1(options), options);
}

function formatModelStat(result) {
  const time = ((result.elapsedMs || 0) / 1000).toFixed(2) + "s";
  return result.tokens ? " · " + time + " · " + result.tokens + " tok" : " · " + time;
}

// ---- 模型对比 ----
async function compare(text, options) {
  const t = guardInput(text, maxCharsOf(options.maxchars));
  const p1 = provider1(options), p2 = provider2(options);
  if (!p1.key) throw popclip.settingsRequiredError();
  if (!p2.model) { popclip.showText("请先在设置里填写“第二个模型”"); return null; }
  if (p2.base === p1.base && p2.model === p1.model) {
    popclip.showText("第二个模型和当前模型一样，请另选一个"); return null;
  }
  if (!p2.key) { popclip.showText("跨厂商对比时，请填写“第二个 API Key”"); return null; }
  if (!HAS_LETTER.test(t)) return t;

  const tk = targetKeyOf(options);
  const compareOptions = Object.assign({}, options, { streaming: false });
  const run = async p => {
    const started = Date.now();
    try {
      const r = await chatDetailed(translateMessages(t, tk, options, 1), p, compareOptions);
      return { ...r, ok: true };
    } catch (e) {
      if (canceledRequest(e)) throw e;
      return { text: "（失败：" + (e && e.message ? e.message : "请检查该模型设置") + "）", elapsedMs: Date.now() - started, tokens: "", ok: false };
    }
  };
  const [a, b] = await Promise.all([run(p1), run(p2)]);
  return "① " + p1.model + formatModelStat(a) + "\n" + a.text + "\n\n② " + p2.model + formatModelStat(b) + "\n" + b.text;
}

async function showLarge(text) {
  await popclip.copyText(text);
  popclip.showText(text, { style: "large" });
}

async function showPanel(text) {
  await popclip.copyText(text);
  if (typeof $ !== "function") {
    popclip.showText(text, { style: "large" });
    return;
  }
  const tmp = "/tmp/bidi-translate-" + util.randomUuid() + ".txt";
  try {
    await $`umask 077 && printf '%s' ${text} > ${tmp} && nohup /usr/bin/osascript -l JavaScript ./panel.js ${tmp} </dev/null >/dev/null 2>&1 &`;
  } catch (_) {
    popclip.showText(text, { style: "large" });
  }
}

async function showDocument(text, options) {
  if (options && options.resultdisplay === "large") {
    await showLarge(text);
  } else {
    await showPanel(text);
  }
}

async function displayResult(text, options) {
  if (!String(text ?? "").trim()) return text;
  const style = resolveDisplayStyle(text, options.resultdisplay);
  if (style === "compact") {
    await popclip.copyText(text);
    popclip.showText(text, { style: "compact", preview: true });
  } else if (style === "panel") {
    await showPanel(text);
  } else {
    await showLarge(text);
  }
  return text;
}

function shouldStreamPreview(options) {
  const mode = options && options.resultdisplay;
  return !mode || mode === "smart" || mode === "compact";
}

async function displayTranslation(input, options, targetOverride) {
  const text = await runTranslate(input.text, { ...options, showPartial: shouldStreamPreview(options) }, 1, targetOverride);
  return displayResult(text, options);
}

async function showGoModels(options) {
  const base = PRESETS.opencodego.baseurl;
  const primary = provider1(options);
  const secondary = provider2(options);
  const key = primary.presetName === "opencodego" && !primary.usingCustomBase ? primary.key
    : secondary.presetName === "opencodego" && !secondary.usingCustomBase ? secondary.key : "";
  try {
    const headers = { Accept: "application/json" };
    if (key) headers.Authorization = "Bearer " + key;
    const response = await axios.get(base + "/v1/models", { headers, timeout: 15000 });
    const data = response.data && Array.isArray(response.data.data) ? response.data.data : [];
    const ids = data.map(item => typeof item === "string" ? item : item && item.id).filter(Boolean).sort();
    if (!ids.length) throw new Error("模型目录为空或返回格式不受支持");
    await showDocument("OpenCode Go 当前模型（实时）\n\n" + ids.join("\n") + "\n\n可在设置的“模型”里用 Other…手动填写新 ID。", options);
  } catch (e) {
    if (canceledRequest(e)) throw e;
    const detail = responseDetail(e);
    throw new Error("读取 OpenCode Go 模型目录失败：" + (key ? detail.split(key).join("***") : detail));
  }
}

const voiceOf = (options, key) => String(options.voice || "").trim() || VOICE[key] || "";

// “译成…”子菜单：一次性按指定目标语言翻译，不改设置里的“目标语言”。
const targetOpt = options.find(o => o.identifier === "target");
const translateToSubmenu = targetOpt.values.map((v, i) => ({
  title: targetOpt.valueLabels[i],
  code: (input, opts) => displayTranslation(input, opts, v),
}));

const moreSubmenu = [
  { title: "朗读原文", icon: "symbol:speaker.wave.2",
    code: async (input, options) => { await speak(input.text, voiceOf(options, detectSourceKey(input.text)), options.speakrate); } },
  { title: "朗读译文", icon: "symbol:speaker.wave.3",
    code: async (input, options) => {
      const t = await runTranslate(input.text, options, 1);
      const target = detectSourceKey(t) || autoTargetFor(targetKeyOf(options), detectSourceKey(input.text));
      await speak(t, voiceOf(options, target), options.speakrate);
    } },
  { title: "译成…", icon: "symbol:character.textbox", submenu: translateToSubmenu },
  { title: "双语对照", icon: "symbol:rectangle.split.2x1",
    code: async (input, options) => {
      const t = await runTranslate(input.text, options, 1);
      await showDocument(t + "\n\n————— 原文 —————\n" + input.text, options);
    } },
  { title: "语言学习卡", icon: "symbol:graduationcap",
    code: async (input, options) => {
      const t = guardInput(input.text, maxCharsOf(options.maxchars));
      if (!HAS_LETTER.test(t)) return;
      const tk = resolveLearningTarget(t, options.target);
      const out = await chat([{ role: "system", content: buildLearningPrompt(tk, options.target) }, { role: "user", content: t }], provider1(options), options);
      await showDocument(out, options);
    } },
  { title: "命名风格", icon: "symbol:chevron.left.forwardslash.chevron.right", submenu: [
      { title: "camelCase", requirements: ["paste"], after: "paste-result", restorePasteboard: true,
        code: async (input, options) => runNaming(input.text, options, "camel") },
      { title: "PascalCase", requirements: ["paste"], after: "paste-result", restorePasteboard: true,
        code: async (input, options) => runNaming(input.text, options, "pascal") },
      { title: "snake_case", requirements: ["paste"], after: "paste-result", restorePasteboard: true,
        code: async (input, options) => runNaming(input.text, options, "snake") },
      { title: "kebab-case", requirements: ["paste"], after: "paste-result", restorePasteboard: true,
        code: async (input, options) => runNaming(input.text, options, "kebab") },
    ] },
  { title: "模型对比", icon: "symbol:arrow.left.arrow.right",
    code: async (input, options) => { const out = await compare(input.text, options); if (out) await showDocument(out, options); } },
  { title: "Go 模型目录", icon: "symbol:list.bullet.rectangle",
    code: async (input, options) => { await showGoModels(options); } },
  { separator: true },
  { title: "自定义动作", icon: "symbol:wand.and.stars",
    code: async (input, options) => {
      const out = await customAction(input.text, { ...options, showPartial: shouldStreamPreview(options) });
      return displayResult(out, options);
    } },
];

const extension = {
  options,
  actions: [
    { title: "翻译", icon: "symbol:character.book.closed",
      code: (input, options) => displayTranslation(input, options) },
    { title: "翻译（日语方向）", icon: "text:日",
      code: (input, options) => displayTranslation(input, options, "auto-ja") },
    { title: "翻译并替换", icon: "symbol:character.cursor.ibeam", requirements: ["paste"], after: "paste-result", restorePasteboard: true,
      code: async (input, options) => {
        if (!HAS_LETTER.test(String(input.text ?? ""))) return null;
        return runTranslate(input.text, options, 1);
      } },
    { title: "备选译法", icon: "symbol:list.number",
      code: async (input, options) => {
        const out = await runTranslate(input.text, options, parseInt(options.variantcount, 10) || 3);
        await showDocument(out, options);
      } },
    { title: "更多", icon: "symbol:ellipsis.circle", submenu: moreSubmenu },
  ],
};

if (excludedApps.length) extension.excludedApps = excludedApps;

defineExtension(extension);
