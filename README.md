# WeChat Hermes Bot

微信 Hermes 工具机器人。机器人在群聊中接收 `@杨进(Bot)` 消息，在私聊中接收指定用户消息，转发给 Hermes Webhook；Hermes 处理完成后由 Gateway deliver 到机器人回调接口，机器人再把结果发回原群或原私聊。

## 调用链路

```text
微信群 @杨进(Bot) / 指定用户私聊
  -> Wechaty 收到消息
  -> POST 到 Hermes Webhook
  -> Hermes Agent 使用订阅中声明的 skills 处理
  -> Hermes Gateway deliver webhook 到机器人
  -> 机器人根据 correlationId 找到原群或原私聊并回复
```

## Hermes Webhook 订阅

Webhook 要执行 agent/skills 操作，订阅时必须显式声明 `--skills`。结果回到微信群或私聊，不应要求 agent 自己调用 HTTP POST，而应交给 Hermes Gateway 的 `--deliver webhook` 负责投递。

```bash
hermes webhook remove yangj280bot

hermes webhook subscribe yangj280bot \
  --secret "你的HermesWebhook密钥" \
  --skills "hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database" \
  --deliver webhook \
  --deliver-chat-id "http://192.168.0.209:9444/hermes/callback" \
  --description "杨进(Bot)微信工具助手" \
  --prompt "{message}"

systemctl --user restart hermes-gateway
```

推荐保留 `--prompt "{message}"`，因为机器人发送给 Hermes 的 `message` 已经是完整的 agent 任务包，包含用户请求、上下文、可用 skills 和 `CALLBACK_CORRELATION_ID` 标记。

机器人面向微信客户端输出普通文本，不使用 Markdown。Hermes 返回内容会在 bot 侧自动清理 `**`、代码块、表格、引用等 Markdown 标记，并保留普通换行和少量表情符号。

如果当前 Hermes 版本不支持 `--deliver webhook`，请先执行：

```bash
hermes webhook subscribe --help
```

确认 `--deliver` 支持的目标名称，再将目标配置为机器人回调地址。

## 配置

配置文件为 `.env`，部署前按实际环境修改其中的地址、密钥和白名单。

关键配置：

```env
BOT_ALIAS=杨进(Bot)
ALLOWED_ROOM_TOPICS=
ALLOWED_USERS=
PRIVATE_CHAT_ENABLED=true
ALLOWED_PRIVATE_USERS=杨进

HERMES_API_URL=http://192.168.0.209:9443/webhooks/yangj280bot
HERMES_API_STYLE=webhook
HERMES_WEBHOOK_SECRET=你的HermesWebhook密钥
HERMES_AGENT_ENABLED=true
HERMES_SKILLS=hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database

CALLBACK_PUBLIC_URL=http://192.168.0.209:9444
CALLBACK_PORT=9444
CALLBACK_PATH=/hermes/callback
```

说明：
- `ALLOWED_ROOM_TOPICS` 为空表示不限制群。
- `ALLOWED_USERS` 为空表示不限制群内用户。
- `PRIVATE_CHAT_ENABLED=true` 后支持私聊。
- `ALLOWED_PRIVATE_USERS` 用于指定可私聊机器人的微信昵称；默认只允许 `杨进`。
- `CALLBACK_PUBLIC_URL` 必须是 Hermes 服务器能够访问到的机器人回调地址。

## 本地运行

```bash
npm install
npm start
```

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
  "agent": {
    "enabled": true,
    "skills": ["hermes-agent", "webhook-integration"],
    "responseMode": "deliver"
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
