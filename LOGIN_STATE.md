# 微信登录态说明

微信是否把服务器识别为常用登录设备，最终由微信客户端、Web 微信通道和服务端风控决定。程序不能彻底防止登录失效，也不能绕过扫码或手机确认。

本项目能做的是：稳定复用本地登录态、减少误删 `memory-card`、及时发现登录态异常，并让外部守护脚本重启进程。

## 关键文件

- `wechat-hermes-bot.memory-card.json`：Wechaty 登录态文件，必须长期保留。
- `wechat-hermes-bot.login-retry-state.json`：登录态异常重试计数文件，运行时自动生成。

## 当前策略

### 1. 保留登录态，有限重试

遇到 `wechat4u` 的 `1101/1102/1205 == 0` 登录态校验异常时，程序不会立刻删除 `memory-card`，而是：

1. 写入一次失败计数。
2. 以 exit code `20` 退出。
3. 由外部守护脚本重新启动进程。
4. 连续失败达到阈值后，才把 `memory-card` 移动为 `.invalid-*`，此时需要重新扫码。

阈值通过 `.env` 配置：

```env
WECHAT_LOGIN_STATE_RETRY_LIMIT=3
```

### 2. 心跳监控

`wechaty-puppet-wechat4u` 会定期发出 heartbeat，例如：

```text
heartbeat@puppet-wechat4u:normal
heartbeat@puppet-wechat4u:logout
heartbeat@puppet-wechat4u:init
heartbeat@puppet-wechat4u:uuid
```

机器人会监听 heartbeat。如果长时间没有 heartbeat，会认为 Wechaty 内部可能卡死，并以 exit code `21` 退出，让外部守护脚本重启。

### 3. logout 监控

如果收到 `logout` 事件，机器人会以 exit code `22` 退出。不要在同一个脏进程里反复 `bot.stop()` / `bot.start()`，直接重启进程更干净。

### 4. 异常分类

当前分类：

| 异常 | 处理方式 |
| --- | --- |
| `1101/1102/1205 == 0` | 登录态异常，保留 memory-card，exit code `20` |
| `-1 == 0`、`3 == 0` | wechat4u 临时同步/接口异常，记录后忽略 |
| 其他 Wechaty error | 记录日志，继续观察 |
| heartbeat 超时 | exit code `21` |
| logout 事件 | exit code `22` |

## 运维建议

- 固定服务器、固定网络出口、固定 `BOT_NAME`。
- 不要同时启动多个 wechatbot 实例。
- 不要手动删除 `wechat-hermes-bot.memory-card.json`。
- 不要随意执行 `reset-login`，它会主动清理登录态并触发重新扫码。
- 如果使用 Docker，务必把 `wechat-hermes-bot.memory-card.json` 所在目录挂载为持久化目录，避免容器重建后登录态丢失。
- 真正失效时再执行：

```bash
./scripts/botctl.sh reset-login
```

