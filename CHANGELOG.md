# 更新记录

## 0.2.0 — 2026-12-06

- 登录方式收敛为两个入口：`浏览器登录`（本地自建登录页）与 `从本机导入`。
- 本地登录页同时提供两种官方入口：
  - 扫码：官方客户端二维码 `su.quark.cn/8_iWD15`，`client_id=533`。
  - 手机号：`uop.quark.cn/cas/custom/login/*`，`client_id=533`；发短信走 WSG `cas.sendSmsCodeForLogin`，**不需要图形验证码**；未注册手机号返回 `Success for register`，仍会发码（延迟），提交验证码后服务端自动注册并返回票据。
- 处理入口票换新票：`cas.getUserBasicInfoByServiceTicket` 返回 `status 20002 / Success with new service ticket` 时，从 `data.service_ticket` 取新票，uid、昵称、头像同批返回；后续聊天用新票。
- 逆清 WSG 通道：信封 `base64(0x3714 || AES-128-CBC(keyIv,keyIv,明文))`；签名 `3714 + HMAC-SHA1(secret, 排序后的 key=value 拼接 + salt)`，salt 为 `cti30uk26JyjgDQI`。
- `kps_wg` / `sign_wg` / `vcode` 按需生成：有 `serviceTicket` 时每次请求现算，没有时沿用本机导入的静态值。
- 新增 `src/login-page.mjs`、`src/uop.mjs`；删除 `browser-login.mjs`、`qr-login.mjs`、`web-login.mjs`、`wechat-login.mjs`、`pan-login.mjs`、`uop-login.mjs`、`app-login.mjs`、`cdp.mjs`、`browser-process.mjs`。
- `src/signer.mjs` 增加 `uopSign`；契约测试新增一条真实样本的签名回归。

## 0.1.1 — 2026-12-06

- 并发按实测取值：`qwen3.8-flash` 短请求阶梯 1/2/3/4/6/8/12/16 全部成功且 2 秒内返回；24 路 2.4 秒、32 路 5.3 秒开始排队。`maxConcurrency` 从无依据的 1 改为 16。
- 登录方式按渠道能力保留两种：`浏览器登录`（CDP 一次性 profile）与 `从本机导入`（读本机账号存储）。label 不含厂商浏览器名。
- 额度窗口 `amount` 改为已用量；5 小时与 7 天限额不再伪造 `limit`。
- 续期只在本机导入的凭据上执行；浏览器登录的凭据不依赖本机路径。
- `systemPrompt.firstLine` 标注未核实，代码跳过首行改写，不注入编造身份句。
- 删除死代码 `messagesToPrompt` 与旧 `tests/smoke.mjs`；新增 `tests/contract.test.mjs` 静态契约测试。

## 0.1.0 — 2026-12-06

- 首个版本：聊天、模型目录、额度、套餐，纯 HTTP 运行。
