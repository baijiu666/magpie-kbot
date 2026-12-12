import test from "node:test"
import assert from "node:assert/strict"

import { normalizeMessages, upstreamPayload } from "../src/chat.mjs"
import { catalogEntryOf, normalizeCatalog } from "../src/models.mjs"
import { quotaWindowsOf } from "../src/quota.mjs"

const CASES = 500

function randomGenerator(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

function randomInt(random, max) {
  return Math.floor(random() * max)
}

test("不变量 1：聊天请求体始终扁平，request_id 等于 turn_id", () => {
  const random = randomGenerator(0x1a2b3c4d)
  for (let index = 0; index < CASES; index += 1) {
    const fields = {
      max_tokens: randomInt(random, 4096),
      temperature: random(),
      tools: random() > 0.5 ? [{ type: "function", function: { name: "f" } }] : undefined,
      stream: random() > 0.2,
    }
    const body = { model: `m-${randomInt(random, 10)}`, messages: [], ...fields }
    const payload = upstreamPayload({ model: body.model, body, messages: normalizeMessages([{ role: "user", content: `p-${index}` }]) })
    assert.equal(payload.body, undefined)
    assert.equal(payload.stream, true)
    assert.equal(payload.request_id, payload.turn_id)
    assert.ok(payload.request_id.length > 0)
    assert.ok(payload.session_id.length > 0)
    assert.equal(payload.model, body.model)
    if (fields.tools !== undefined) assert.equal(payload.tools, fields.tools)
    else assert.equal(payload.tools, undefined)
  }
})

test("不变量 2：目录条目 id 唯一，上下文取最大档", () => {
  const random = randomGenerator(0x5e6f7a8b)
  for (let index = 0; index < CASES; index += 1) {
    const rowCount = 1 + randomInt(random, 5)
    const tiers = Array.from({ length: randomInt(random, 5) }, () => 1000 * (1 + randomInt(random, 2000)))
    const base = 1000 * (1 + randomInt(random, 2000))
    const rows = []
    for (let row = 0; row < rowCount; row += 1) {
      rows.push({
        model: `model-${row}`,
        name: row === 0 ? "默认" : `Model-${row}`,
        show: random() > 0.1,
        contextWindow: base,
        contextWindowList: tiers.map((value) => ({ value })),
        maxTokens: 1000 + randomInt(random, 9000),
      })
    }
    rows.push({ ...rows[0] })
    const entries = normalizeCatalog(rows)
    const ids = entries.map((entry) => entry.id)
    assert.equal(new Set(ids).size, ids.length)
    for (const entry of entries) {
      assert.equal(entry.limit.context, Math.max(base, ...tiers))
      assert.ok(entry.limit.output >= 1000)
    }
  }
})

test("不变量 3：额度窗口名唯一，used 与 amount/limit 一致，缺失不写 0", () => {
  const random = randomGenerator(0x9c0d1e2f)
  const WHITELIST = new Set([
    "name", "used", "amount", "limit", "unit", "display", "resetsAt", "resetSecs",
    "span", "model", "models", "notModels", "family", "pool", "aside", "runsOutAt",
    "runsOut", "outlasts", "credits", "balance", "balanceText", "free", "marker",
  ])
  for (let index = 0; index < CASES; index += 1) {
    const limit = 1 + randomInt(random, 100000)
    const remaining = randomInt(random, limit + 1)
    const mode = random()
    const pool = mode < 0.2
      ? {}
      : mode < 0.35
        ? { limit: "0", remaining: String(remaining) }
        : mode < 0.5
          ? { remaining: String(remaining) }
          : { limit: String(limit), remaining: String(remaining), ...(random() > 0.5 ? { used: String(limit - remaining) } : {}) }
    const data = {
      five_hours: pool,
      week: random() > 0.5 ? pool : undefined,
      month: { limit: String(limit), remaining: String(remaining) },
    }
    const windows = quotaWindowsOf(data)
    const names = windows.map((window) => window.name)
    assert.equal(new Set(names).size, names.length)
    assert.equal(names.includes("月度额度"), false)
    for (const window of windows) {
      for (const key of Object.keys(window)) assert.ok(WHITELIST.has(key), `多余字段 ${key}`)
      if ("limit" in window) {
        assert.ok(window.limit > 0)
        const expected = Math.round((window.amount / window.limit) * 10000) / 100
        assert.ok(Math.abs(window.used - expected) <= 0.01)
        assert.equal(window.marker, window.used > 0 ? window.used : undefined)
        assert.equal("display" in window, false)
        assert.equal("balance" in window, false)
      } else if ("balance" in window) {
        assert.equal(typeof window.balance, "number")
        assert.equal(window.balanceText, String(window.balance))
        assert.equal("used" in window, false)
        assert.equal("amount" in window, false)
      } else {
        assert.equal(typeof window.display, "string")
        assert.equal("used" in window, false)
        assert.equal("amount" in window, false)
      }
    }
    if (windows.length > 1) {
      for (const window of windows) {
        assert.equal(window.pool, "积分")
        assert.equal("aside" in window, false)
      }
    }
  }
})
