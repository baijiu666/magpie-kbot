# magpie-kbot

把 kbot 网页服务接入 magpie。运行期纯 HTTP，不启动浏览器。

## 登录方式

1. **浏览器登录**：CDP 打开登录页，用一次性临时 profile。登录结束后关闭窗口并删除 profile。
2. **从本机导入**：读取本机浏览器已登录账号的扩展存储，取昵称、用户 ID、`utdId`、`kps_wg`、`sign_wg`、`vcode`。

登录只负责取设备凭据。聊天、模型目录、额度、套餐全部由插件进程发 HTTP 请求。

已知限制：登录页的设备凭据由厂商内核写入本机账号存储。系统 Chrome 或 Edge 的临时 profile 登录成功后，若没有写入同一份扩展存储，浏览器登录会提示改用「从本机导入」。这是页面协议限制，不是插件故障。

## 能力

- 聊天：OpenAI SSE，支持流式与非流式
- 模型：7 个，带上下文、输出上限、价格与推理档位
- 额度：积分、5 小时限额、7 天限额，三个进度条
- 套餐：`auth.usage` 从额度接口读取并显示

## 渠道元数据

`package.json` 的 `magpie.providers.kbot` 是唯一来源：id、显示名、官网、API 地址、图标、并发、订阅、system prompt。宿主不读 `magpie.providers`；插件自己读取后填进各钩子。

`systemPrompt.firstLine` 当前为空，来源标注「未核实」。未找到官方 system prompt 之前，插件不改写首行。

## 签名

`x-ai-sign = "3714" + hex(HMAC-SHA1(secret, text + timestamp))`。
`text = POST:/harness/chat/completions:${ut}:${biz_id}:${req_id}:${body}`。

## 测试

```bash
node --test
```

`tests/contract.test.mjs` 是静态契约测试，不启动浏览器，不需要真实账号。