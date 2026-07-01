# WeChat Hermes Bot

微信群 Hermes 工具机器人：

- Wechaty 负责接入微信和群消息；
- 本地路由负责权限、指令识别、群消息缓存；
- Hermes Webhook 负责接收群消息并调用智能体；
- Callback Server 负责接收 Hermes 处理结果，并把回复发回原微信群。

## 调用链路

```text
微信群 @机器人
  -> Wechaty 收到消息
  -> POST 到 Hermes Webhook
  -> Hermes 智能体处理
  -> Hermes POST 回调机器人
  -> 机器人根据 correlationId 找到原微信群并回复
```

## 安装

```powershell
npm install
Copy-Item .env.example .env
```

## 配置

编辑 `.env`：

```env
BOT_ALIAS=助手
HERMES_API_URL=http://100.127.27.117:9443/webhooks/my-bot
HERMES_API_STYLE=webhook
HERMES_WEBHOOK_SECRET=你的HermesWebhook密钥
CALLBACK_PUBLIC_URL=http://你的机器人IP:3001
CALLBACK_PATH=/hermes/callback
```

`CALLBACK_PUBLIC_URL` 必须是 Hermes 服务器能够访问到的地址，不能使用 `127.0.0.1`，除非 Hermes 和机器人部署在同一台机器。

## 启动

```powershell
npm start
```

启动后扫码登录。建议使用小号、低频、只响应 `@`，个人微信机器人存在稳定性和账号风险。

## Docker

### docker compose 部署

服务器 clone 代码后执行：

```bash
git clone http://100.127.25.115:10001/ai/wechatbot.git
cd wechatbot
cp .env.example .env
```

编辑 `.env`，至少确认：

```env
HERMES_API_URL=http://100.127.27.117:9443/webhooks/my-bot
HERMES_WEBHOOK_SECRET=你的HermesWebhook密钥
CALLBACK_PUBLIC_URL=http://192.168.0.209:3001
```

启动：

```bash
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

`docker-compose.yml` 默认挂载 `./data:/app/data`，用于保留 Wechaty 登录态。

### docker 手动构建

构建镜像：

```bash
docker build -t wechat-hermes-bot .
```

运行容器：

```bash
docker run -d --name wechat-hermes-bot \
  --env-file .env \
  -p 3001:3001 \
  wechat-hermes-bot
```

如果需要持久化 Wechaty 登录态，可以将 memory card 文件单独挂载到容器工作目录，避免每次重启都重新扫码。

## 群内用法

```text
@助手 帮助
@助手 总结今天群消息
@助手 提取最近待办
@助手 生成本周项目周报
@助手 帮我润色这段项目进展
```

## Hermes 回调格式

机器人会给 Hermes payload 携带：

```json
{
  "correlationId": "uuid",
  "callbackUrl": "http://机器人IP:3001/hermes/callback",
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
