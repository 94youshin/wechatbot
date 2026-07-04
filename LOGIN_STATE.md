# 微信登录态说明

微信是否把服务器识别为常用登录设备，最终由微信客户端和 Web 微信风控决定，程序不能绕过扫码或手机确认。本项目能做的是稳定复用本地登录态，减少不必要的重新扫码。

## 关键文件

- `wechat-hermes-bot.memory-card.json`：Wechaty 登录态文件，必须长期保留。
- `wechat-hermes-bot.login-retry-state.json`：登录态异常重试计数文件，运行时自动生成。

## 优化策略

遇到 `wechat4u` 的 `1101/1102` 登录态校验异常时，程序默认不会立刻删除 `memory-card`，而是保留登录态并退出 `20`。使用 `scripts/botctl.sh start` 启动时，脚本会自动拉起服务继续尝试复用已有登录态。

默认连续失败 `3` 次后，才会把 `memory-card` 移动为 `.invalid-*`，此时需要重新扫码。

可通过 `.env` 调整阈值：

```env
WECHAT_LOGIN_STATE_RETRY_LIMIT=3
```

## 运维建议

- 固定服务器、固定公网/内网出口、固定 `BOT_NAME`。
- 不要随意执行 `reset-login`，它会主动清理登录态并触发重新扫码。
- 如果使用 Docker，务必把 `wechat-hermes-bot.memory-card.json` 所在目录挂载为持久化目录，避免容器重建后登录态丢失。
- 真正失效时再执行：

```bash
./scripts/botctl.sh reset-login
```

