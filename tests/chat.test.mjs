import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import { chatResponse, normalizeMessages, upstreamPayload } from "../src/chat.mjs"
import { catalogEntryOf } from "../src/models.mjs"

const capture = JSON.parse(readFileSync(new URL("../docs/reverse/kbot/captures/models.json", import.meta.url), "utf8"))

test("请求体是扁平结构，request_id 与 turn_id 一致", () => {
  const payload = upstreamPayload({
    model: "qwen3.8-flash",
    body: { model: "qwen3.8-flash", messages: [], stream: true, max_tokens: 64, tools: [{ type: "function" }] },
    messages: [{ role: "user", content: "hi" }],
  })
  assert.equal(payload.body, undefined)
  assert.equal(payload.stream, true)
  assert.equal(payload.request_id, payload.turn_id)
  assert.ok(payload.request_id.length > 0)
  assert.ok(payload.session_id.length > 0)
  assert.equal(payload.max_tokens, 64)
  assert.deepEqual(payload.tools, [{ type: "function" }])
  assert.equal(payload.stream_options.include_usage, true)
})

test("消息归一化保留工具调用、工具结果与图片", () => {
  const messages = normalizeMessages([
    { role: "developer", content: "system text" },
    { role: "assistant", content: "", tool_calls: [{ id: "c1", type: "function", function: { name: "f", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "42" },
    { role: "user", content: [{ type: "text", text: "颜色" }, { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } }] },
    { role: "user", content: "" },
  ])
  assert.equal(messages.length, 4)
  assert.equal(messages[0].role, "system")
  assert.equal(messages[1].tool_calls.length, 1)
  assert.equal(messages[2].role, "tool")
  assert.equal(messages[2].tool_call_id, "c1")
  assert.deepEqual(messages[3].content[1], { type: "image_url", image_url: { url: "data:image/png;base64,AAA" } })
})

test("首行有值时替换 system 首行", () => {
  const messages = normalizeMessages([{ role: "system", content: "旧身份\n\n正文" }, { role: "user", content: "hi" }], "官方首行")
  assert.equal(messages[0].content, "官方首行\n\n正文")
})

test("未知模型返回 404，不静默改投别的模型", async () => {
  const response = await chatResponse({ account: {}, body: { model: "nope", messages: [{ role: "user", content: "hi" }] }, entry: null })
  assert.equal(response.status, 404)
  const body = await response.json()
  assert.match(body.error.message, /nope/)
})

test("disabled 模型返回 403，带上游原因", async () => {
  const entry = catalogEntryOf("hidden", [{ model: "hidden", name: "Hidden", show: false }])
  const response = await chatResponse({ account: {}, body: { model: "hidden", messages: [{ role: "user", content: "hi" }] }, entry })
  assert.equal(response.status, 403)
  const body = await response.json()
  assert.match(body.error.message, /不可用/)
})

test("上游目录里的 7 个模型都能建立请求体", () => {
  const ids = [...new Set(capture.data.models.map((row) => row.model))]
  for (const id of ids) {
    const payload = upstreamPayload({ model: id, body: { model: id }, messages: [{ role: "user", content: "hi" }] })
    assert.equal(payload.model, id)
    assert.equal(payload.request_id, payload.turn_id)
  }
})
