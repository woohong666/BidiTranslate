import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import * as lib from "../BidiTranslate.popclipext/lib.js";

const source = readFileSync(new URL("../BidiTranslate.popclipext/Config.js", import.meta.url), "utf8")
  .replace(/^import axios from "axios";$/m, "")
  .replace(/^import \{[^}]+\} from "\.\/lib\.js";$/m, "");
const chatResult = content => ({ data: { choices: [{ message: { content }, finish_reason: "stop" }] } });
const httpError = status => Object.assign(new Error("HTTP " + status), { response: { status } });

function setup({ reply = () => chatResult("译文"), stream = () => assert.fail("Unexpected stream") } = {}) {
  const calls = [];
  const previews = [];
  let extension;
  let sessions = 0;
  class Xhr {
    requestHeaders = {};
    open(method, url) { this.url = url; }
    setRequestHeader(name, value) { this.requestHeaders[name] = value; }
    send(body) {
      const call = { url: this.url, body: JSON.parse(body), headers: this.requestHeaders };
      calls.push(call);
      stream(this, call);
    }
    provide(status, readyState, responseText) {
      Object.assign(this, { status, readyState, responseText });
      this.onreadystatechange();
    }
  }
  const axios = {
    post: async (url, body, { headers }) => {
      const call = { url, body, headers };
      calls.push(call);
      return reply(call);
    },
    get: async (url, { headers }) => {
      calls.push({ url, headers });
      return { data: { data: [{ id: "deepseek-v4.1-flash" }] } };
    },
  };
  runInNewContext(source, {
    ...lib, axios, XMLHttpRequest: Xhr, sleep: async () => {},
    util: { randomUuid: () => String(++sessions) },
    popclip: {
      settingsRequiredError: message => new Error(message || "Settings required"),
      showText: (text, options) => previews.push({ text, options }),
      copyText: async () => {},
    },
    defineExtension: config => { extension = config; },
  });
  const actions = extension.actions;
  function run(text, options = {}, title = "翻译") {
    const action = actions.find(a => a.title === title) || actions.find(a => a.title === "更多").submenu.find(a => a.title === title);
    return action.code({ text }, { apikey: "primary-test-key", streaming: false, ...options });
  }
  return { run, calls, previews };
}

test("English and Japanese actions use automatic direction and official DeepSeek by default", async () => {
  const { run, calls } = setup();
  await run("你好");
  await run("你好", { target: "fr" }, "翻译（日语方向）");
  assert.equal(calls[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(calls[0].body.model, "deepseek-flash");
  assert.match(calls[0].body.messages[0].content, /into English; otherwise translate it into Simplified Chinese/);
  assert.match(calls[1].body.messages[0].content, /into Japanese; otherwise translate it into Simplified Chinese/);
});

test("long translations pick one direction and keep paragraph separators", async () => {
  const { run, calls } = setup({ reply: () => chatResult("文") });
  const output = await run("中文段落和说明。\n\nEnglish second paragraph.", { maxchars: "8" }, "翻译（日语方向）");
  assert(calls.length > 2);
  assert(calls.every(call => /into Japanese\./.test(call.body.messages[0].content)));
  assert.match(output, /^文\n\n文/);
  assert.equal(lib.autoTargetFor("auto-ja", lib.detectSourceKey("ﾃｽﾄ")), "zh");
});

test("fallback uses a separate Go key and stays on Go for the remaining chunks", async () => {
  const { run, calls, previews } = setup({ reply: call => {
    if (call.url.includes("api.deepseek.com")) throw httpError(402);
    return chatResult("译文");
  } });
  await run("English first. English second.", { maxchars: "16", apikey2: "secondary-test-key" });
  assert.equal(calls[0].headers.Authorization, "Bearer primary-test-key");
  assert(calls.length > 2);
  for (const call of calls.slice(1)) {
    assert.equal(call.url, "https://opencode.ai/inference/go/openai/v1/chat/completions");
    assert.equal(call.body.model, "deepseek-v4.1-flash");
    assert.equal(call.headers.Authorization, "Bearer secondary-test-key");
    assert.match(call.headers["x-opencode-session"], /^ses_/);
  }
  assert.equal(previews.filter(({ text }) => text.includes("OpenCode Go")).length, 1);
});

test("missing backup key and invalid primary credentials prevent failover", async () => {
  const unavailable = setup({ reply: () => { throw httpError(503); } });
  await assert.rejects(unavailable.run("Hello"), /503/);
  assert.equal(unavailable.calls.length, 2);
  const unauthorized = setup({ reply: () => { throw httpError(401); } });
  await assert.rejects(unauthorized.run("Hello", { apikey2: "secondary-test-key" }), /API Key 无效/);
  assert.equal(unauthorized.calls.length, 1);
});

test("complete SSE returns one result and previews without copying partial text", async () => {
  const first = 'data: {"choices":[{"delta":{"content":"你"}}]}\r\n\r\n';
  const last = 'data: {"choices":[{"delta":{"content":"好"},"finish_reason":"stop"}]}\r\n\r\n';
  const { run, calls, previews } = setup({ stream: xhr => {
    xhr.provide(200, 3, first.slice(0, 30));
    xhr.provide(200, 3, first);
    xhr.provide(200, 4, first + last + "data: [DONE]\r\n\r\n");
  } });
  assert.equal(await run("Hello", { streaming: true }), "你好");
  assert.equal(calls.length, 1);
  assert.equal(previews[0].options.preview, false);
});

test("truncated SSE retries as JSON using the same Go session", async () => {
  const { run, calls } = setup({ stream: xhr => {
    xhr.provide(200, 4, 'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n');
  } });
  const options = { preset: "opencodego", streaming: true, baseurl: "https://opencode.ai/zen/go/v1" };
  assert.equal(await run("Hello", options), "译文");
  assert.deepEqual(calls.map(call => call.body.stream), [true, false]);
  assert.equal(calls[0].headers["x-opencode-session"], calls[1].headers["x-opencode-session"]);
  assert.equal(calls[1].url, "https://opencode.ai/inference/go/openai/v1/chat/completions");
});

test("Go's streamed Responses and Messages emit the final visible text", async () => {
  const { run, calls } = setup({ stream: (xhr, call) => {
    const events = call.url.endsWith("/responses")
      ? [
          { type: "response.output_text.delta", delta: "正" },
          { type: "response.completed", response: { status: "completed", output_text: "正文" } },
        ]
      : [
          { type: "content_block_delta", delta: { type: "thinking_delta", thinking: "hidden" } },
          { type: "content_block_delta", delta: { type: "text_delta", text: "正文" } },
          { type: "message_delta", delta: { stop_reason: "end_turn" } },
          { type: "message_stop" },
        ];
    xhr.provide(200, 4, events.map(data => "data: " + JSON.stringify(data) + "\n\n").join(""));
  } });
  const options = { preset: "opencodego", streaming: true };
  assert.equal(await run("Hello", { ...options, modelChoice: "gpt-6-luna" }), "正文");
  assert.equal(await run("Hello", { ...options, modelChoice: "qwen3.8-max" }), "正文");
  assert(calls.every(call => call.body.stream));
});

test("malformed and truncated JSON are never returned as translations", async () => {
  const malformed = setup({ reply: () => chatResult({ text: { bad: true } }) });
  await assert.rejects(malformed.run("Hello"), /返回为空/);
  const truncated = setup({ reply: () => ({ data: { choices: [{ message: { content: "partial" }, finish_reason: "length" }] } }) });
  await assert.rejects(truncated.run("Hello"), /未返回完整译文/);
});

test("cancellation stops before retries or fallback and whitespace needs no key", async () => {
  const { run, calls } = setup({ stream: xhr => {
    xhr.provide(0, 4, "");
    xhr.onabort();
  } });
  assert.equal(await run(" \n", { apikey: "" }), " \n");
  await assert.rejects(run("Hello", { streaming: true, apikey2: "secondary-test-key" }), { name: "AbortError" });
  assert.equal(calls.length, 1);
});

test("Go Responses, Anthropic Messages, and the model directory route to their documented endpoints", async () => {
  const { run, calls } = setup({ reply: call => call.url.endsWith("/responses")
    ? { data: { status: "completed", output_text: "译文" } }
    : { data: { stop_reason: "end_turn", content: [{ type: "thinking", text: "hidden" }, { type: "text", text: "译文" }] } },
  });
  assert.equal(await run("Hello", { preset: "opencodego", modelChoice: "gpt-6-luna" }), "译文");
  assert.equal(await run("Hello", { preset: "opencodego", modelChoice: "qwen3.8-max" }), "译文");
  await run("Hello", { apikey2: "secondary-test-key" }, "Go 模型目录");
  assert.equal(calls[0].url, "https://opencode.ai/inference/go/openai/v1/responses");
  assert.equal(calls[1].url, "https://opencode.ai/inference/go/anthropic/v1/messages");
  assert.equal(calls[1].headers.Authorization, "Bearer primary-test-key");
  assert.equal(calls[1].headers["anthropic-version"], "2023-06-01");
  assert.equal(calls[2].url, "https://opencode.ai/inference/go/v1/models");
  assert.equal(calls[2].headers.Authorization, "Bearer secondary-test-key");
});
