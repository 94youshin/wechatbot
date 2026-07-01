# WeChat Hermes Bot

微信群 Hermes 工具机器人。机器人在微信群中接收 `@杨进(Bot)` 消息，转发给 Hermes Webhook，Hermes 处理完成后通过回调把结果发回原微信群。

## 调用链路

```text
微信群 @杨进(Bot)
  -> Wechaty 收到消息
  -> POST 到 Hermes Webhook
  -> Hermes Agent 使用订阅中声明的 skills 处理
  -> Hermes POST 回调机器人
  -> 机器人根据 correlationId 找到原微信群并回复
```

## Hermes Webhook 订阅

Webhook 要执行 agent/skills 操作，订阅时必须显式声明 `--skills`。如果只订阅普通 webhook，Hermes 可能只会按普通聊天回答。

```bash
hermes webhook remove my-bot

hermes webhook subscribe my-bot \
  --secret "你的HermesWebhook密钥" \
  --skills "hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database" \
  --description "杨进(Bot)微信群工具助手" \
  --prompt "{message}"

systemctl --user restart hermes-gateway
```

推荐保留 `--prompt "{message}"`，因为机器人发送给 Hermes 的 `message` 已经是完整的 agent 任务包，包含用户请求、群上下文、可用 skills、回调地址和 `correlationId`。

## 配置

复制配置文件：

```bash
cp .env.example .env
```

关键配置：

```env
HERMES_API_URL=http://192.168.0.209:9443/webhooks/my-bot
HERMES_API_STYLE=webhook
HERMES_WEBHOOK_SECRET=你的HermesWebhook密钥
HERMES_AGENT_ENABLED=true
HERMES_SKILLS=hermes-agent,webhook-integration,humanizer,ocr-and-documents,nano-pdf,powerpoint,architecture-diagram,dameng-database
CALLBACK_PUBLIC_URL=http://192.168.0.209:9444
CALLBACK_PORT=9444
CALLBACK_PATH=/hermes/callback
```

`CALLBACK_PUBLIC_URL` 必须是 Hermes 服务器能够访问到的机器人回调地址。

## Docker Compose 部署

服务器 clone 代码后执行：

```bash
git clone http://100.127.25.115:10001/ai/wechatbot.git
cd wechatbot
export HERMES_WEBHOOK_SECRET='你的HermesWebhook密钥'
docker compose up -d --build
```

查看日志并扫码：

```bash
docker compose logs -f
```

停止：

```bash
docker compose down
```

`docker-compose.yml` 默认：
- 使用 `192.168.0.209:9443` 访问 Hermes Webhook；
- 使用 `192.168.0.209:9444` 作为机器人回调地址；
- 映射 `9444:9444`；
- 挂载 `./data:/app/data` 保留 Wechaty 登录态。

如需调整群白名单、机器人名称、skills 等配置，修改 `docker-compose.yml` 中的 `environment` 后重启：

```bash
docker compose up -d --build
```

## 本地运行

```bash
npm install
cp .env.example .env
npm start
```

## 群内用法

```text
@杨进(Bot) 帮助
@杨进(Bot) 总结今天群消息
@杨进(Bot) 提取最近待办
@杨进(Bot) 生成本周项目周报
@杨进(Bot) 帮我润色这段项目进展
```

## Hermes 回调格式

机器人会给 Hermes payload 携带：

```json
{
  "correlationId": "uuid",
  "callbackUrl": "http://192.168.0.209:9444/hermes/callback",
  "roomTopic": "微信群名称",
  "speaker": "发送人",
  "message": "完整 agent 任务包",
  "userMessage": "用户原始请求",
  "agent": {
    "enabled": true,
    "skills": ["hermes-agent", "webhook-integration"]
  }
}
```

Hermes 处理完成后回调：

```json
{
  "correlationId": "uuid",
  "reply": "AI 最终回答内容"
}
```

机器人收到回调后，会把 `reply` 发回对应微信群。
