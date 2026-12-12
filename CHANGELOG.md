# 更新记录

## 0.3.6 — 2026-12-12

- 额度卡片去掉月度窗口：`src/quota.mjs` 的 `POOL_WINDOWS` 只留 `five_hours` 与 `week`。上游把 `week.used` 与 `month.used` 报成同一值（`captures/quota.json` 均为 `13.33`，`limit` 分别为 1200 与 2000），两张卡片分子相同、只差分母，容易被读成插件算错。5 小时与 7 天覆盖短长两个周期，足以表达额度；上游以后给出独立月度用量再加回。
- 顶层 `current_credits` 兜底逻辑保留：两池都不存在时仍出余额窗口。
- 测试：`tests/quota.test.mjs` 改为两窗口断言并新增「月度不单独出窗口」；`tests/properties.test.mjs` 断言窗口名不含「月度额度」；`scripts/check.mjs` 断言捕获只出 5 小时与 7 天两个窗口。
- 文档：`docs/reverse/kbot/protocol.md` §6 与 `docs/parity.md` 额度行写明去掉月度窗口的理由。

## 0.3.5 — 2026-12-12

- 去掉 `five_hours` 与 `week` 的 `aside`：上游在这两个窗口耗尽后直接阻断请求（`docs/reverse/kbot/protocol.md` §7 记 `five_hours` `remaining=0` 时返回 membership_card「额度已达到上限」），按 skill 8.4 第 9 条，`aside` 只给「用完不停账号」的窗口。三个同单位窗口现在全部写 `pool: "积分"` 标同组，窗口名不变。
- 测试：`tests/quota.test.mjs` 断言三个窗口都带 `pool`、都不带 `aside`；`tests/properties.test.mjs` 与 `scripts/check.mjs` 同步。
- 文档：`docs/parity.md` 额度行与 `docs/reverse/kbot/protocol.md` §7 写明阻断证据与去 `aside` 的理由。

## 0.3.4 — 2026-12-12

- 额度按 skill 8.2 判定表重写：`limit > 0` 且能算出已用时画条；`limit` 为 0 或缺失、`remaining > 0` 时给余额窗口（`balance` + 纯数字 `balanceText`）；`limit === 0` 且已用大于 0 给「已用尽」，已用为 0 或缺失给「无可用额度」；`limit < 0` 给「未设上限」；字段全缺失给「未提供额度数据」；没有总量与剩余、只有已用时不出窗口。
- 修掉「`limit` 为 0 或缺失时整条窗口消失」：现在三种缺失情形都有对应文案，不再静默丢窗口。
- 修掉「`remaining` 缺失按 0」：不再用 `?? 0` 补缺，缺失走判定表第 6 行，不显示 100% 已用。
- 修掉三条同单位窗口并列：`five_hours` 与 `week` 带 `aside: true` 与 `pool: "积分"`；`month` 当主窗口，不写 `pool`（宿主会把 pool 加在名称前，主窗口写了会变成「积分 · 月度额度」）（用完只停当前窗口，不停账号）。
- 画条窗口不再带 `display`；`balanceText` 用纯数字，不用 `toLocaleString`。
- 顶层 `current_credits` 只在三个池都不存在时兜底成余额窗口（它与 `month.remaining` 相等，不重复显示）。
- 验证：`node --test` 55 项全绿；`node scripts/check.mjs .` 通过 136 · 失败 0；真机 `magpie quota kbot --json` 见交付记录。

## 0.3.3 — 2026-12-11

- `marker` 改为仅在 `used > 0` 时输出：已用为 0 的窗口不再给 `marker`；有已用时 `marker` 仍等于 `used`。
- 验证：`node --test` 42 项全绿；`node scripts/check.mjs` 通过 98 · 失败 0；真机 `magpie quota` 显示 `5 小时额度 0% (0 / 540 积分)`、`7 天额度 55% (655.17 / 1,200 积分)`，无报错。

## 0.3.2 — 2026-12-11

- 额度窗口加 `marker`：5 小时、7 天、月度三个窗口的 `marker` 等于 `used`（宿主 0.1.6037+ 在 meter 该位置画竖线）。
- 验证：`node --test` 42 项全绿；`node scripts/check.mjs` 通过 98 · 失败 0；属性测试「不变量 3」加 `marker === used`；真机 `magpie quota` 显示 `7 天额度 55% (655.17 / 1,200 积分)`、`月度额度 33% (655.17 / 2,000 积分)`，无报错。

## 0.3.1 — 2026-12-09

- 计费核实：账单接口在 `POST https://browser-agent-api.quark.cn/1/right/bill`（harness 头签名，body `{need_daily,utdid}`），返回 `balance`、`right_type:credits`、`today_consumed`；`/1/right/detail` 返回 `total_granted`、`total_consumed`。`agent-member.quark.cn` 上的同名路径返回 500。
- 倍率核实：`/harness/models` 的 `coefficient` 7 个模型全为空；客户端只在 coefficient 可解析时显示倍率，因此本渠道不计倍率。plugin 新增 coefficient→`rate` 映射，为空时不写。
- 计费单位：积分按 token 扣。实测每 1M 输入 token 的积分价：flash 83、max 819、deepseek-v4-pro 1197、deepseek-v4.1-flash 74、glm-5.3 1600、kimi 644、MiniMax 203。4 个模型的实测等于目录 `cost.input × 100`，即 1 积分 = ¥0.01。
- host `cost` 不写：上游只给积分与人民币列表价，没有美元价目表。
- glm-5.3 视觉核实为不支持：`data:image/png` 返回 200 但只有 role 帧、无 content/finish/usage（4 次）；远程图片 URL 返回 `LLM_BAD_REQUEST`/`InternalError.Algo.InvalidParameter`；Anthropic 形状图片未被投递。`input.image` 保持 false。
- 输出上限实测：flash 128000、kimi 16384、MiniMax 32768 达标；qwen3.8-max 64K 达标，128K 在 1200 秒被单流上限断开，故 `limit.output` 由 128000 改为 65536；glm-5.3 与 deepseek-v4-pro 32K 达标，更高档因 5 小时额度耗尽未测（`remaining=0/540`，重置 2026-12-09T11:06:33Z，上游回复 membership_card）。
- 「从本机导入」由 api 改为 oauth：宿主账号卡片显示「账号」，不再显示「密钥」；去掉 prompts，accountId 用本机昵称。
- 本机已存 kbot 账号的 `type` 由 api 迁移为 oauth，备份在 `plugin-auth.json.bak-kbot-oauth-20261209`。
- 新增逆向产物：`captures/cost.json`、`captures/vision-glm.json`、`captures/output-limits.json`。

验证：

```bash
node --test                    # 42 项全过
node scripts/check.mjs .       # 98 项全过
magpie provider test kbot      # 见交付记录
magpie provider kbot           # account 行显示昵称
```

## 0.3.0 — 2026-12-09

- 修复聊天：上游要求扁平请求体。旧实现包了一层 `{requestId, body}`，所有聊天请求返回 `PARAM_INVALID`（`magpie provider test kbot` 3 毫秒返回错误）。改用扁平体并补 `session_id` / `request_id` / `turn_id`。
- 修复工具调用与图片：旧实现把 `tools` 丢掉、把图片拍平成文本。现在转发 `tools`、`tool_choice`、`image_url`、assistant `tool_calls` 与 `tool` 消息。
- 转发 `reasoning_content` 与 `usage`；`finish_reason` 的字符串 `"null"` 归一为 null。
- 模型目录改为运行时拉取：删掉手写 `FALLBACK_MODELS`。目录失败返回明确错误，不伪造列表。
- 目录对账：上游 8 行去重后 7 个 id，与 `magpie models` 一致。多档上下文取最大档。`show:false` 列出并标 `disabled`。
- 视觉能力按实测写入：`deepseek-v4.1-flash-1017`、`kimi-k2.7-code` 实测能识别图片，上游 `multimodal:false` 不可靠。
- 额度改为三窗口（5 小时 / 7 天 / 月度），删除重复的「额度」窗口；`used` 取上游 `used`，`resetsAt` 取 `reset_at`。
- 套餐直接取 `member_name`，删除 `NORMAL → 体验版` 的自造映射。
- 性能：目录缓存 300 秒、额度缓存 60 秒，目录并发合并为一次请求；无效请求审计见 `docs/parity.md`。
- 清理：删除 `FALLBACK_MODELS`、未使用的 `selectModel` 回退、`chat.headers` 空钩子、本地重复的 `withExportAction`；登录 origin 与路径移入清单与 `src/config.mjs`。
- 新增 `src/manifest.mjs`、`src/models.mjs`、`src/quota.mjs`、`src/chat.mjs`。
- 逆向产物入库：`docs/reverse/kbot/protocol.md`、`endpoints.json`、`captures/`。

验证：

```bash
node --test                    # 39 项全过
node scripts/check.mjs .       # 全过
magpie provider test kbot      # 见交付记录
```

## 0.2.2 — 2026-12-09

- 新增「导出账号」卡片动作：把本渠道在 `plugin-auth.json` 里的账号导出成 OpenCode auth.json 兼容文件，落到 `~/Downloads/magpie-kbot-accounts-<时间戳>.json`，权限 0o600。

## 0.2.1 — 2026-12-06

- 浏览器登录页改为三平台打开：Windows `start`、macOS `open`、Linux `xdg-open`。
- 从本机导入改为三平台路径探测，枚举夸克浏览器全部已登录账号，新增 `auth.import` 多账号导入。
- 上游 429 限流、402 额度不足、401 登录失效按原状态码返回，交给宿主切换账号。

## 0.2.0 — 2026-12-06

- 登录方式收敛为两个入口：`浏览器登录`（本地自建登录页）与 `从本机导入`。
- 本地登录页同时提供扫码与手机号两种官方入口。
- 处理入口票换新票：`cas.getUserBasicInfoByServiceTicket` 返回新票时自动替换。
- 逆清 WSG 通道与签名；新增 `src/login-page.mjs`、`src/uop.mjs`。
- 删除旧的 9 个按渠道拆分的登录模块。

## 0.1.1 — 2026-12-06

- 并发按实测取值：短请求阶梯 1/2/3/4/6/8/12/16 全部成功；24 路开始排队。`maxConcurrency` 取 16。
- 额度窗口 `amount` 改为已用量；5 小时与 7 天限额不再伪造 `limit`。
- `systemPrompt.firstLine` 标注未核实，代码跳过首行改写。
- 删除死代码 `messagesToPrompt` 与旧 `tests/smoke.mjs`。

## 0.1.0 — 2026-12-06

- 首个版本：聊天、模型目录、额度、套餐，纯 HTTP 运行。
