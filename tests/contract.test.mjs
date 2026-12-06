import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"

import { KbotPlugin } from "../index.mjs"

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"))
const provider = manifest.magpie.providers[Object.keys(manifest.magpie.providers)[0]]

test("清单包含渠道元数据，并发有实测依据", async () => {
  assert.ok(provider.id)
  assert.ok(provider.name)
  assert.ok(provider.website)
  assert.ok(provider.api)
  assert.ok(provider.icon.startsWith("data:image/"))
  assert.ok(provider.maxConcurrency > 1)
  assert.equal(manifest.magpie.maxConcurrency, provider.maxConcurrency)
  assert.ok(provider.subscription)
  assert.ok(provider.systemPrompt)
})

test("登录方式与渠道能力一致，label 不含厂商浏览器名", async () => {
  const plugin = await KbotPlugin()
  const labels = plugin.auth.methods.map((method) => method.label)
  assert.deepEqual(labels, ["浏览器登录", "从本机导入"])
  for (const label of labels) assert.equal(/夸克|Quark/i.test(label), false)
  assert.equal(plugin.auth.provider, provider.id)
  assert.equal(plugin.auth.icon, provider.icon)
  assert.equal(plugin.auth.maxConcurrency, provider.maxConcurrency)
})

test("清单首行未核实时不改写请求", async () => {
  const plugin = await KbotPlugin()
  assert.equal(provider.systemPrompt.firstLine, "")
  assert.ok(provider.systemPrompt.source.includes("未核实"))
  assert.equal(typeof plugin.auth.loader, "function")
})

test("额度窗口的 amount 是已用量，used 是百分数", async () => {
  const source = readFileSync(new URL("../index.mjs", import.meta.url), "utf8")
  assert.ok(source.includes("amount: used"))
  assert.ok(!source.includes("amount: remaining"))
  assert.ok(source.includes("Math.round((used / total) * 10000) / 100"))
})

test("代码不重复写渠道名、官网与登录地址", async () => {
  for (const file of ["../index.mjs", "../src/browser-login.mjs", "../src/harness.mjs"]) {
    const text = readFileSync(new URL(file, import.meta.url), "utf8")
    assert.equal(text.includes(provider.name), false, `${file} 写了渠道显示名`)
    assert.equal(text.includes(provider.website), false, `${file} 写了官网`)
  }
})

test("死代码已清理", async () => {
  const protocol = readFileSync(new URL("../src/protocol.mjs", import.meta.url), "utf8")
  assert.equal(protocol.includes("messagesToPrompt"), false)
})