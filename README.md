# WeChat Hermes Bot

微信群 Hermes 工具机器人。

## 调用链路

```text
微信群 @机器人
  -> Wechaty 收到消息
  -> POST 到 Hermes Webhook
  -> Hermes 智能体处理
  -> Hermes POST 回调机器人
  -> 机器人根据 correlationId 找到原微信群并回复
```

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

如需调整群白名单、机器人名称等配置，直接修改 `docker-compose.yml` 中的 `environment` 后重启：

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
  "message": "用户消息"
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
