import { createHash } from "node:crypto"
import { randomUUID } from "node:crypto"
import { AGENT_ORIGIN, CLIENT_VERSION, META } from "./manifest.mjs"
import { BIZ_ID, COMMON_QUERY, OPENAI_USER_AGENT, PATHS, USAGE_QUERY } from "./config.mjs"
import { signRequest } from "./signer.mjs"
import { wsgDecrypt, wsgEncrypt } from "./wsg.mjs"

export function wgOf(account) {
  if (!account?.serviceTicket || !account?.userId) {
    return { kpsWg: account?.kpsWg ?? "", signWg: account?.signWg ?? "", vcode: account?.vcode ?? "" }
  }
  const nickname = account.nickname ?? ""
  const vcode = String(Date.now())
  const kpsWg = wsgEncrypt(`token=${account.serviceTicket}&uid=${account.userId}&nickname=${nickname}`)
  const source = `${vcode.slice(0, 5)}${account.serviceTicket}${account.userId}${nickname}${vcode.slice(-1)}`
  const signWg = wsgEncrypt(createHash("md5").update(source, "utf8").digest("hex").toUpperCase())
  return { kpsWg, signWg, vcode }
}

export function harnessQuery(account, requestId) {
  return new URLSearchParams({
    biz_id: BIZ_ID,
    ...COMMON_QUERY,
    ut: account.utdId,
    ve: CLIENT_VERSION,
    uid: account.userId,
    req_id: requestId,
    entry: "quark_work_chat",
  })
}

export function harnessHeaders(account, { sign, timestamp, accept }) {
  const wg = wgOf(account)
  return {
    accept,
    "content-type": "application/json",
    authorization: "Bearer no-auth",
    "user-agent": OPENAI_USER_AGENT,
    "x-u-kps-wg": wg.kpsWg,
    "x-u-sign-wg": wg.signWg,
    "x-u-vcode": wg.vcode,
    "x-ai-ts": timestamp,
    "x-ai-sign": sign,
  }
}

export function errorFromPayload(text, fallbackStatus = 502) {
  let json = null
  try { json = JSON.parse(text) } catch {}
  const code = String(json?.errorCode ?? json?.code ?? "")
  const message = String(json?.errorMsg ?? json?.msg ?? "").trim() || text.slice(0, 300) || `请求失败：HTTP ${fallbackStatus}`
  const error = new Error(message)
  const signature = `${code} ${message}`
  if (/NEED_LOGIN|AUTH_FAILED|need login|登录态|签名验证失败/i.test(signature)) error.status = 401
  else if (/限流|频繁|rate.?limit|too.?many/i.test(signature)) error.status = 429
  else if (/积分|额度|余额|credit|quota|balance|insufficient/i.test(signature)) error.status = 402
  else if (/模型.*(不存在|不可用)|model.*(invalid|not.?found|not.?support)/i.test(signature)) error.status = 404
  else error.status = Number(json?.httpCode) || fallbackStatus
  error.upstreamCode = code
  return error
}

async function readJson(response) {
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch {}
  return { text, json }
}

export async function listModels(account) {
  const requestId = randomUUID()
  const request = signRequest({ method: "GET", path: PATHS.models, ut: account.utdId, bizId: BIZ_ID, reqId: requestId })
  const response = await fetch(`${AGENT_ORIGIN}${PATHS.models}?${harnessQuery(account, requestId)}`, {
    headers: harnessHeaders(account, { sign: request.sign, timestamp: request.timestamp, accept: "application/json" }),
  })
  const { text, json } = await readJson(response)
  if (!response.ok || json?.success !== true) throw errorFromPayload(text, response.status)
  const models = json?.data?.models
  if (!Array.isArray(models) || models.length === 0) {
    const error = new Error("上游模型目录为空")
    error.status = 502
    throw error
  }
  return models
}

export async function chat(account, { payload, signal, onFrame }) {
  const bodyText = JSON.stringify(payload)
  const requestId = payload.request_id
  const request = signRequest({ method: "POST", path: PATHS.chat, ut: account.utdId, bizId: BIZ_ID, reqId: requestId, bodyText })
  const response = await fetch(`${AGENT_ORIGIN}${PATHS.chat}?${harnessQuery(account, requestId)}`, {
    method: "POST",
    headers: harnessHeaders(account, { sign: request.sign, timestamp: request.timestamp, accept: "text/event-stream" }),
    body: bodyText,
    signal,
  })
  const contentType = response.headers.get("content-type") || ""
  if (!response.ok || !contentType.includes("text/event-stream")) {
    const text = await response.text().catch(() => "")
    throw errorFromPayload(text, response.ok ? 502 : response.status)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  let usage = null
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let breakIndex
    while ((breakIndex = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, breakIndex).trim()
      buffer = buffer.slice(breakIndex + 1)
      if (!line.startsWith("data:")) continue
      const payloadText = line.slice(5).trim()
      if (payloadText === "[DONE]") continue
      let frame
      try { frame = JSON.parse(payloadText) } catch { continue }
      if (frame?.errorCode || frame?.error) throw errorFromPayload(JSON.stringify(frame), 502)
      if (frame?.usage) usage = frame.usage
      onFrame?.(frame)
    }
  }
  return { usage }
}

export async function readUsage(account) {
  const wg = wgOf(account)
  const query = new URLSearchParams({
    ...USAGE_QUERY,
    kps_wg: wg.kpsWg,
    sign_wg: wg.signWg,
    vcode: wg.vcode,
    ve: CLIENT_VERSION,
    ut: account.utdId,
  })
  const response = await fetch(`${META.member}${PATHS.usage}?${query}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-u-content-encoding": "wg",
      origin: META.website,
      referer: `${META.website}/`,
      "user-agent": `Mozilla/5.0 QuarkPC/${CLIENT_VERSION}`,
    },
    body: wsgEncrypt("{}"),
  })
  const text = await response.text()
  let plain = text
  try { plain = wsgDecrypt(text) } catch {}
  let json = null
  try { json = JSON.parse(plain) } catch { throw new Error("额度响应无法解析") }
  if (json.code && json.code !== 2000000) throw errorFromPayload(plain, Number(json.code) === 401 ? 401 : 502)
  return json.data ?? {}
}
