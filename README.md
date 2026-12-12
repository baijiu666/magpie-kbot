# magpie-kbot

把夸克 Kbot 接入 magpie。运行期纯 HTTP，不启动常驻浏览器。

## 能力

- 聊天：OpenAI 风格 SSE，支持流式、非流式、工具调用与 `reasoning_content`。
- 模型目录：运行时从上游拉取，失败直接报错，不使用手写静态表。
- 额度：5 小时与 7 天两个窗口，有真实总量时画进度条；没有总量时按判定表给余额或文字窗口，不显示假的 0。月度窗口不显示：上游把月度与 7 天的已用量报成同一值，两行数字重复。
- 套餐：`auth.usage` 的 `plan` 取额度接口 `member_name`。
- 导出账号：卡片动作「导出账号」写到 `~/Downloads/magpie-kbot-accounts-<时间戳>.json`，POSIX 0600。

## 登录

1. **浏览器登录**：插件在本机开一个登录页，提供扫码与手机号两种官方入口。
2. **从本机导入**：oauth 方式直接读取本机夸克浏览器的扩展存储，不询问输入；成功即保存该账号。

登录只取身份凭据。聊天、目录、额度都由插件进程发 HTTP 请求。

## 模型与计费

目录来自 `GET /harness/models`。上游当前返回 8 行、7 个模型（`qwen3.8-flash` 重复一次，显示名取 `Qwen3.8-Flash`）。

- 上下文取多档最大值：`qwen3.8-flash` / `qwen3.8-max` 是 200K / 500K / 1M，插件写 1M。
- 输出上限按实测：`qwen3.8-max` 写 65536；128000 会被 20 分钟单流上限截断（实测 128K 在 1200 秒断开）。
- 视觉按实测写入：`qwen3.8-flash`、`qwen3.8-max`、`deepseek-v4.1-flash-1017`、`kimi-k2.7-code` 为 true，其余为 false。
- 工具调用：7 个模型全部实测可用。
- 计费：按 token 扣积分，没有倍率（`coefficient` 全为空）。实测每 1M 输入 token 的积分价见 `docs/reverse/kbot/protocol.md` 第 6 节；host 的 `cost` 要美元，上游只给积分，故不写 `cost`。

能力实测表与字段说明见 `docs/reverse/kbot/protocol.md`。

## 渠道元数据

`package.json` 的 `magpie.providers.kbot` 是唯一来源：id、显示名、官网、三个 origin（`api` / `member` / `login`）、图标、并发、clientVersion、订阅、systemPrompt。

`systemPrompt.firstLine` 为空，来源标注「未核实」。未找到官方 system prompt 之前，插件不改写首行。

## 已知限制

- 上游只接受 `stream: true`；非流式请求由插件聚合后返回。
- 宿主不传会话 id，插件每轮新建 `session_id`。
- glm-5.3 的视觉未实测，写 false。
- 本机导入是 oauth 方式，直接读取本机已安装的夸克浏览器；本机当前没有该客户端，未实测。

## 测试

```bash
node --test
node scripts/check.mjs .
```

`tests/` 覆盖目录对账、禁用模型拒绝、额度窗口、缓存命中、导出账号与三条属性不变量。

## 许可

MIT。
