# magpie-kbot

把 kbot 网页服务接入 magpie。运行期纯 HTTP，不启动浏览器。

## 登录方式

1. **浏览器登录**：插件在本机打开自建登录页，提供两种官方入口：
   - **扫码登录**：官方客户端二维码（`su.quark.cn/8_iWD15`，`client_id=533`），用夸克 App 扫码。
   - **手机号登录**：手机号 → 获取验证码 → 短信验证码。发码走 WSG 的 `cas.sendSmsCodeForLogin`，不需要图形验证码；未注册手机号会自动注册。
2. **从本机导入**：读取本机夸克已登录账号的扩展存储。

登录只负责取身份凭据。聊天、模型目录、额度、套餐全部由插件进程发 HTTP 请求。

手机号登录拿到的是一张一次性入口票，第一次换账号信息时服务端会返回新票（`Success with new service ticket`），插件自动换票并把新票保存为后续聊天凭据。

## 能力

- 聊天：OpenAI SSE，支持流式与非流式
- 模型：7 个，带上下文、输出上限、价格与推理档位
- 额度：积分、5 小时限额、7 天限额，三个进度条
- 套餐：`auth.usage` 从额度接口读取并显示

## 渠道元数据

`package.json` 的 `magpie.providers.kbot` 是唯一来源：id、显示名、官网、API 地址、图标、并发、订阅、system prompt。宿主不读 `magpie.providers`；插件自己读取后填进各钩子。

`systemPrompt.firstLine` 当前为空，来源标注「未核实」。未找到官方 system prompt 之前，插件不改写首行。

## 签名

聊天与模型目录：

```
x-ai-sign = "3714" + hex(HMAC-SHA1(secret, text + timestamp))
text = POST:/harness/chat/completions:${ut}:${biz_id}:${req_id}:${body}
```

WSG 通道（扫码登录换 uid）：

```
sign = "3714" + hex(HMAC-SHA1(secret, sortedKeyValuePairs + "cti30uk26JyjgDQI"))
```

`sortedKeyValuePairs` 是全部请求参数按键名排序后，以 `key=value` 直接首尾相接，不加分隔符。
请求体与响应体是 AES-128-CBC 信封：`base64(uint16BE(0x3714) || AES(keyIv,keyIv,text))`，`keyIv = md5(secret).hex` 前 16 个字符的 ASCII。

身份头 `x-u-kps-wg` 的明文是 `token=<service_ticket>&uid=<uid>&nickname=<nickname>`；`x-u-sign-wg` 的明文是 `md5(vcode前5位 + ticket + uid + nickname + vcode末位)` 的大写十六进制。

## 测试

```bash
node --test
```

`tests/contract.test.mjs` 是静态契约测试，不启动浏览器，不需要真实账号。其中 WSG 签名用一条真实请求样本做回归。
