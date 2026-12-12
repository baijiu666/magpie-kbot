import { randomUUID } from "node:crypto"
import { chat as upstreamChat } from "./harness.mjs"
import { encodeChunk, encodeDone, encodeError, errorResponse, jsonCompletion, newCompletionId, sseHeaders } from "./protocol.mjs"

const FORWARDED_FIELDS = [
  "max_tokens",
  "max_completion_tokens",
  "temperature",
  "top_p",
  "presence_penalty",
  "frequency_penalty",
  "stop",
  "tools",
  "tool_choice",
  "parallel_tool_calls",
  "reasoning_effort",
  "response_format",
  "user",
]

function pinFirstLine(text, firstLine) {
  const value = String(text ?? "")
  if (!firstLine || value.startsWith(firstLine)) return value
  const breakAt = value.indexOf("\n")
  const rest = breakAt < 0 ? "" : value.slice(breakAt).replace(/^(?:[ \t]*\n)+/, "")
  return rest === "" ? firstLine : `${firstLine}\n\n${rest}`
}

export function normalizeContent(content) {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  const parts = []
  for (const part of content) {
    if (!part || typeof part !== "object") continue
    if (part.type === "text") parts.push({ type: "text", text: String(part.text ?? "") })
    else if (part.type === "image_url" || part.type === "image") {
      const imageUrl = part.image_url && typeof part.image_url === "object" ? part.image_url : { url: part.image_url ?? part.image ?? "" }
      if (imageUrl.url) parts.push({ type: "image_url", image_url: imageUrl })
    }
  }
  return parts
}

export function normalizeMessages(messages, firstLine = "") {
  const output = []
  for (const message of Array.isArray(messages) ? messages : []) {
    const role = message?.role === "developer" ? "system" : message?.role
    if (!role) continue
    let content = normalizeContent(message.content)
    if (role === "system" && typeof content === "string") content = pinFirstLine(content, firstLine)
    const next = { role, content }
    if (message.name) next.name = String(message.name)
    if (Array.isArray(message.tool_calls) && message.tool_calls.length > 0) next.tool_calls = message.tool_calls
    if (message.tool_call_id) next.tool_call_id = String(message.tool_call_id)
    if (content === "" || (Array.isArray(content) && content.length === 0)) {
      if (!next.tool_calls && !next.tool_call_id) continue
      next.content = ""
    }
    output.push(next)
  }
  if (firstLine && !output.some((message) => message.role === "system")) {
    output.unshift({ role: "system", content: firstLine })
  }
  return output
}

export function upstreamPayload({ model, body, messages, requestId = randomUUID(), sessionId = randomUUID() }) {
  const payload = {
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true },
    session_id: sessionId,
    request_id: requestId,
    turn_id: requestId,
    client_ts: Date.now(),
  }
  for (const field of FORWARDED_FIELDS) {
    if (body?.[field] !== undefined && body[field] !== null) payload[field] = body[field]
  }
  return payload
}

function deltaOf(frame) {
  const delta = frame?.choices?.[0]?.delta
  return delta && typeof delta === "object" ? delta : null
}

function finishOf(frame) {
  const reason = frame?.choices?.[0]?.finish_reason
  return reason && reason !== "null" ? reason : null
}

function mergeToolCalls(collected, deltaToolCalls) {
  for (const part of Array.isArray(deltaToolCalls) ? deltaToolCalls : []) {
    const index = Number.isInteger(part.index) ? part.index : collected.length
    const slot = collected[index] ?? (collected[index] = { id: "", type: "function", function: { name: "", arguments: "" } })
    if (part.id) slot.id = part.id
    if (part.type) slot.type = part.type
    if (part.function?.name) slot.function.name += part.function.name
    if (part.function?.arguments) slot.function.arguments += part.function.arguments
  }
}

export async function chatResponse({ account, body, entry, firstLine = "", signal }) {
  const model = entry?.id
  if (!model) return errorResponse(`模型 ${String(body?.model ?? "")} 不在上游目录`, 404)
  if (entry.disabled) return errorResponse(`模型 ${model} 当前不可用：${entry.disabledReason || "上游已隐藏"}`, 403)

  const messages = normalizeMessages(body?.messages, firstLine)
  if (messages.length === 0) return errorResponse("请求没有可用消息", 400)
  const payload = upstreamPayload({ model, body, messages })
  const completionId = newCompletionId()
  const hostModel = String(body?.model ?? model)

  if (body?.stream === false || body?.stream === undefined) {
    let text = ""
    const toolCalls = []
    let finishReason = null
    let usage = null
    try {
      const result = await upstreamChat(account, {
        payload,
        signal,
        onFrame(frame) {
          const delta = deltaOf(frame)
          if (typeof delta?.content === "string") text += delta.content
          if (Array.isArray(delta?.tool_calls)) mergeToolCalls(toolCalls, delta.tool_calls)
          finishReason = finishOf(frame) ?? finishReason
        },
      })
      usage = result.usage
    } catch (error) {
      return errorResponse(error?.message || error, error?.status || 502)
    }
    return new Response(JSON.stringify(jsonCompletion(completionId, hostModel, text, { toolCalls: toolCalls.filter(Boolean), usage })), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8" },
    })
  }

  const abortController = new AbortController()
  if (signal) {
    if (signal.aborted) abortController.abort()
    else signal.addEventListener("abort", () => abortController.abort(), { once: true })
  }
  const encoder = new TextEncoder()
  const stream = new ReadableStream({
    async start(controller) {
      const push = (value) => controller.enqueue(encoder.encode(value))
      let finishReason = null
      try {
        const { usage } = await upstreamChat(account, {
          payload,
          signal: abortController.signal,
          onFrame(frame) {
            const delta = deltaOf(frame)
            if (delta && (delta.content !== undefined || delta.reasoning_content !== undefined || delta.tool_calls !== undefined || delta.role !== undefined)) {
              push(encodeChunk(completionId, hostModel, { delta }))
            }
            finishReason = finishOf(frame) ?? finishReason
          },
        })
        push(encodeChunk(completionId, hostModel, { delta: {}, finishReason: finishReason ?? "stop", usage }))
        push(encodeDone())
      } catch (error) {
        if (!abortController.signal.aborted) push(encodeError(error?.message || error, error?.status || 502))
        push(encodeDone())
      } finally {
        controller.close()
      }
    },
    cancel() {
      abortController.abort()
    },
  })
  return new Response(stream, { status: 200, headers: sseHeaders() })
}
