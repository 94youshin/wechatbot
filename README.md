# WeChat Hermes Bot

微信 Hermes 工具机器人。机器人在群聊中接收 `@杨进(Bot)` 消息，在私聊中接收指定用户消息，转发给 Hermes Webhook；Hermes 处理完成后由 Gateway callback 到机器人回调接口，机器人再把结果发回原群或原私聊。

## 调用链路

```text
微信群 @杨进(Bot) / 指定用户私聊
  -> Wechaty 收到消息
  -> POST 到 Hermes Webhook
  -> Hermes Agent 使用订阅中声明的 skills 处理
  -> Hermes Gateway callback 到机器人
  -> 机器人根据 correlationId 找到原群或原私聊并回复
```

## 系统架构图

```mermaid
flowchart LR
  subgraph WX["微信侧"]
    Room["微信群聊 @杨进(Bot)"]
    Private["指定用户私聊"]
    FileMsg["文本类文件\nPDF / Word / Markdown / TXT"]
  end

  subgraph BOT["wechat-hermes-bot 服务"]
    Wechaty["Wechaty 消息接入"]
    Auth["群/用户白名单\n@识别与私聊控制"]
    Parser["消息与文件解析\n附件上下文缓存"]
    Dispatcher["Hermes 请求封装\ncorrelationId 追踪"]
    Callback["回调服务\n0.0.0.0:9444/hermes/callback"]
    Reply["回复处理\n文本清洗 / 音频文件回发"]
    LoginState["登录态管理\nmemory-card 持久化\n异常重试"]
  end

  subgraph HERMES["Hermes Gateway / Agent"]
    Webhook["Webhook 订阅\nyangj280bot"]
    Agent["Hermes Agent\nSkills 执行"]
    Deliver["callbackUrl\n异步结果投递"]
  end

  subgraph SKILLS["可调用能力"]
    Code["代码仓库 / Code Review"]
    DB["数据库问题定位"]
    K8s["Kubernetes 集群查询"]
    Tapd["TAPD Wiki / 需求 / Bug"]
    Docs["文档解析与材料生成"]
  end

  subgraph OPS["运维与部署"]
    Ctl["scripts/botctl.sh\nstart / stop / status / logs"]
    Log["logs/wechat-hermes-bot.log"]
    Env[".env 配置\nWebhook / Callback / 白名单"]
  end

  Room --> Wechaty
  Private --> Wechaty
  FileMsg --> Wechaty
  Wechaty --> Auth --> Parser --> Dispatcher
  Parser --> LoginState
  Dispatcher -->|"POST /webhooks/yangj280bot"| Webhook
  Webhook --> Agent
  Agent --> SKILLS
  Agent --> Deliver
  Deliver -->|"POST /hermes/callback"| Callback
  Callback --> Reply
  Reply --> Room
  Reply --> Private
  Ctl --> BOT
  Env --> BOT
  BOT --> Log
```

## Hermes Webhook 订阅

Webhook 要执行 agent/skills 操作，订阅时必须显式声明 `--skills`。结果回到微信群或私聊时，不使用 `--deliver webhook`；当前 Hermes 版本应保持 `Deliver: log`，由机器人 payload 中的 `callbackUrl` 和 `agent.responseMode=callback` 触发 HTTP 回调。

```bash
hermes webhook remove yangj280bot

hermes webhook subscribe yangj280bot \
  --secret "你的HermesWebhook密钥" \
  --skills "hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database" \
  --deliver log \
  --description "杨进(Bot)微信工具助手" \
  --prompt "{message}"

systemctl --user restart hermes-gateway
```

机器人面向微信客户端输出普通文本，不使用 Markdown。Hermes 返回内容会在 bot 侧自动清理 `**`、代码块、表格、引用等 Markdown 标记，并保留普通换行和少量表情符号。

如果遇到信息不足、工具不可用或无法确定的问题，机器人会用轻松幽默的方式 @ 提问人，并说明需要补充的线索。

## 设计融合点

项目参考 OpenClaw 微信通道的设计思路，将内部能力拆成几类稳定模块：

- `messageContext`：把群聊、私聊、文本、文件等微信消息统一成标准上下文，携带 `conversationId`、`messageId`、`correlationId` 等元信息。
- `intentRouter`：根据用户消息识别总结、待办、汇报材料、工程排查等场景，并生成更适合 Hermes Agent/Skills 的任务提示。
- `replyDispatcher`：统一处理文本、长文本分段、音频/文件回复，后续可继续扩展图片、文档等回复类型。
- `attachmentStore`：保存最近附件解析结果，支持后续按会话引用文件上下文。

附件处理策略：
- 图片会保存到 `uploads/images/`，并把本地路径交给 Hermes vision/file 工具读取。
- `.xlsx`、`.xls`、`.csv`、`.pdf`、`.docx`、`.txt` 等常见文件会保存到 `uploads/files/`，附件上下文会携带 `localPath`，提示 Hermes 使用文件/表格/代码工具读取真实文件内容。
- 机器人侧只做轻量文本提取和上下文缓存；复杂 Excel、多 sheet、大文件、扫描件 PDF 等分析交给 Hermes 工具完成，避免把大文件内容直接塞进 prompt。

这样可以保留当前 Wechaty 接入方式，同时让 Hermes 对接、消息上下文、回复分发和附件管理解耦，后续替换微信协议或扩展更多消息类型时影响更小。

## 配置

配置文件为 `.env`，部署前按实际环境修改其中的地址、密钥和白名单。

关键配置：

```env
BOT_ALIAS=杨进(Bot)
ALLOWED_ROOM_TOPICS=
ALLOWED_USERS=
PRIVATE_CHAT_ENABLED=true
ALLOWED_PRIVATE_USERS=杨进,杨进(Bot),杨进（Bot）
PROGRESS_NOTICE_ENABLED=false
CALLBACK_PROGRESS_NOTICE_ENABLED=true
WECHAT_MESSAGE_DEBUG_ENABLED=true
WECHAT_MESSAGE_STATS_INTERVAL_MS=60000
WECHAT_MESSAGE_PREVIEW_CHARS=240
REQUEST_STATUS_ENABLED=true
REQUEST_STATUS_INTERVAL_MS=30000
ANALYTICS_PERSISTENCE_ENABLED=true
ANALYTICS_DB_PATH=./data/wechatbot-analytics.sqlite
ANALYTICS_SQLITE_TIMEOUT_MS=2000
ANALYTICS_HISTORY_LIMIT=5000
AI_TASK_ROUTER_ENABLED=false
AI_TASK_ROUTER_SHADOW_ENABLED=false
AI_TASK_ROUTER_API_URL=
AI_TASK_ROUTER_MODEL=hermes
AI_TASK_ROUTER_TIMEOUT_MS=8000
AI_TASK_ROUTER_MIN_COMPLEXITY=complex

HERMES_API_URL=http://192.168.0.209:9443/webhooks/yangj280bot
HERMES_API_STYLE=webhook
HERMES_WEBHOOK_SECRET=你的HermesWebhook密钥
HERMES_AGENT_ENABLED=true
HERMES_MULTI_AGENT_ENABLED=false
HERMES_SKILLS=hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database

CALLBACK_PUBLIC_URL=http://192.168.0.209:9444
CALLBACK_PORT=9444
CALLBACK_PATH=/hermes/callback
CALLBACK_ANALYTICS_PATH=/stats
```

说明：
- `ALLOWED_ROOM_TOPICS` 为空表示不限制群。
- `ALLOWED_USERS` 为空表示不限制群内用户。
- `PRIVATE_CHAT_ENABLED=true` 后支持私聊。
- `ALLOWED_PRIVATE_USERS` 用于指定可私聊机器人的微信昵称；默认兼容 `杨进`、`杨进(Bot)`、`杨进（Bot）`，中英文括号会自动归一化。
- `PROGRESS_NOTICE_ENABLED=true` 后，机器人会在提交 Hermes 前先回复一条“正在处理”的提示；默认关闭，避免群里消息过多。
- `CALLBACK_PROGRESS_NOTICE_ENABLED=true` 后，Hermes 的 `Working — iteration ...` 长任务进度会同步发回原群聊/私聊；重试、压缩等噪音仍只记日志。
- `HERMES_MULTI_AGENT_ENABLED=false` 表示默认只做复杂度识别，不启用 Hermes 多智能体编排；后续改为 `true` 后，复杂任务会在 payload 中请求 `multi_agent` 模式。
- `WECHAT_MESSAGE_DEBUG_ENABLED=true` 后，机器人会记录每条 Wechaty 消息事件的入口、说话人、类型、文本预览和过滤原因；如果只看到 heartbeat 而没有 `[WeChat Message Event]`，说明微信事件没有进入 bot。
- `WECHAT_MESSAGE_STATS_INTERVAL_MS` 控制定时输出消息统计的间隔；`WECHAT_MESSAGE_PREVIEW_CHARS` 控制消息预览截断长度。
- `REQUEST_STATUS_ENABLED=true` 后，控制台会显示 Hermes 请求的排队、受理、进度、完成状态；`REQUEST_STATUS_INTERVAL_MS` 控制活跃请求汇总间隔。
- `ANALYTICS_PERSISTENCE_ENABLED=true` 后，请求统计会写入 SQLite；`ANALYTICS_DB_PATH` 控制数据库路径，`ANALYTICS_SQLITE_TIMEOUT_MS` 控制单次 SQLite 操作超时，`ANALYTICS_HISTORY_LIMIT` 控制分析页最多读取多少条历史完成记录。统计包含历史总提问次数、每个提问人的提问次数、完成耗时和失败情况。
- `AI_TASK_ROUTER_ENABLED=true` 后，复杂或低置信请求会先调用 AI Router 做结构化分类，并用 AI 分类结果决定 `intent`、`complexity`、`riskLevel`、`contextPolicy` 和 `executionPolicy`。
- `AI_TASK_ROUTER_SHADOW_ENABLED=true` 后，只记录 AI Router 判断，不覆盖规则路由，适合灰度观察。
- `AI_TASK_ROUTER_API_URL` 需要是同步 OpenAI-compatible 分类接口；当 Hermes 主链路是 webhook 时不会默认复用 `HERMES_API_URL`，避免把分类请求提交成长任务。
- `AI_TASK_ROUTER_MIN_COMPLEXITY=complex` 表示默认只对复杂任务、风险任务或长文本调用 AI Router；改成 `simple` 后才会对所有请求尝试 AI 分类。
- `CALLBACK_PUBLIC_URL` 必须是 Hermes 服务器能够访问到的机器人回调地址。
- `CALLBACK_ANALYTICS_PATH=/stats` 提供运行分析页面；默认地址是 `CALLBACK_PUBLIC_URL + /stats`，JSON 数据为 `CALLBACK_PUBLIC_URL + /stats.json`。也可以写成 `stats`，程序会自动补 `/`。开启 SQLite 持久化后，历史完成记录和聚合统计会跨重启保留。

## 本地运行

```bash
npm install
npm start
```

## 运维脚本

项目提供 `scripts/botctl.sh` 用于在 Linux 服务器上启动、停止、重启、查看状态和查看日志。

```bash
# 启动服务
./scripts/botctl.sh start

# 查看服务状态
./scripts/botctl.sh status

# 查看日志，默认显示最近 120 行并持续跟踪
./scripts/botctl.sh logs

# 查看最近 300 行日志
./scripts/botctl.sh logs 300

# 重启服务
./scripts/botctl.sh restart

# 停止服务
./scripts/botctl.sh stop
```

运行文件：
- PID 文件：`run/wechat-hermes-bot.pid`
- 日志文件：`logs/wechat-hermes-bot.log`

首次启动时，如果未安装依赖，脚本会自动执行 `npm install`。

## 群内用法

```text
@杨进(Bot) 帮助
@杨进(Bot) 总结今天群消息
@杨进(Bot) 提取最近待办
@杨进(Bot) 生成本周项目周报
@杨进(Bot) 查一下代码仓库最近提交
@杨进(Bot) 帮我 review 这次代码变更
@杨进(Bot) 结合代码和数据库定位这个报错
@杨进(Bot) 查询 Kubernetes 集群 Pod 状态
@杨进(Bot) 查一下 TAPD 这个需求和相关 Bug
@杨进(Bot) 帮我查阅 TAPD Wiki 里的部署说明
@杨进(Bot) 最近文件
```

## 私聊用法

私聊无需 `@`，指定用户直接发送消息即可：

```text
帮助
总结一下刚才讨论的事项
帮我写一段项目进展
查询一下当前任务状态
```

## Hermes 投递格式

机器人会给 Hermes payload 携带：

```json
{
  "correlationId": "uuid",
  "roomTopic": "微信群名称或私聊:昵称",
  "speaker": "发送人",
  "chatType": "room 或 private",
  "message": "完整 agent 任务包，末尾包含 CALLBACK_CORRELATION_ID",
  "userMessage": "用户原始请求",
  "orchestration": {
    "enabled": false,
    "mode": "single_agent",
    "route": "engineering",
    "complexity": "complex",
    "candidateAgents": ["planner", "context", "worker", "verifier", "synthesizer"]
  },
  "agent": {
    "enabled": true,
    "skills": ["hermes-agent", "webhook-integration"],
    "responseMode": "callback"
  }
}
```

Hermes Gateway 投递到机器人回调接口时，内容中需要包含以下任意一种 correlationId：

```json
{
  "correlationId": "uuid",
  "reply": "AI 最终回答内容"
}
```

或在文本末尾保留：

```text
CALLBACK_CORRELATION_ID: uuid
```

机器人收到投递后，会根据 `correlationId` 把回答发回对应微信群或私聊，并自动移除 `CALLBACK_CORRELATION_ID` 标记。

## Hermes 语音回复格式

群里发送 `@杨进(Bot) 测试语音` 或 `@杨进(Bot) 语音测试`，机器人会直接发送一段本地生成的短音频，用于验证微信发送链路是否可用。该命令不经过 Hermes。

如果 Hermes 返回的是语音，回调 payload 中保留 `correlationId`，并携带以下任意一种字段，机器人会优先发送语音；没有语音字段时仍按文本回复处理。

```json
{
  "correlationId": "uuid",
  "audioUrl": "http://192.168.0.209:9443/files/reply.mp3"
}
```

```json
{
  "correlationId": "uuid",
  "audio": {
    "url": "http://192.168.0.209:9443/files/reply.mp3",
    "name": "reply.mp3"
  }
}
```

```json
{
  "correlationId": "uuid",
  "audio": {
    "base64": "音频文件Base64内容",
    "name": "reply.mp3"
  }
}
```

也兼容 `voiceUrl`、`audioBase64`、`voiceBase64`、`audioPath`、`voicePath`、`fileBox` 等字段。

## 长期知识库

机器人支持通过明确的微信命令维护长期知识库，例如：

```text
@杨进(Bot) 记住全局：国家项目默认 TAPD workspace_id 是 60166574
@杨进(Bot) 记住本群：本群主要讨论一表通研发和上线问题
@杨进(Bot) 记住人员 张三：张三负责前端页面和交互问题
@杨进(Bot) 查看记忆
```

详细说明见 [KNOWLEDGE_MEMORY.md](KNOWLEDGE_MEMORY.md)。
