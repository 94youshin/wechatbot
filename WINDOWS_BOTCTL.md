# Windows 维护脚本

Windows 环境使用 `scripts/botctl.ps1` 维护机器人进程。`scripts/botctl.bat` 是一个薄包装，方便在 CMD 中调用。

## 命令

PowerShell：

```powershell
.\scripts\botctl.ps1 start
.\scripts\botctl.ps1 stop
.\scripts\botctl.ps1 restart
.\scripts\botctl.ps1 status
.\scripts\botctl.ps1 logs
.\scripts\botctl.ps1 reset-login
```

CMD：

```bat
scripts\botctl.bat start
scripts\botctl.bat stop
scripts\botctl.bat restart
scripts\botctl.bat status
scripts\botctl.bat logs
scripts\botctl.bat reset-login
```

## 文件

```text
run/wechat-hermes-bot.pid
logs/wechat-hermes-bot.log
logs/wechat-hermes-bot.err.log
wechat-hermes-bot.memory-card.json
wechat-hermes-bot.login-retry-state.json
```

## 健康退出码

`run-service` 会在以下退出码出现时自动重启：

| 退出码 | 含义 |
| --- | --- |
| `20` | 微信登录态校验异常，保留 memory-card 后重试 |
| `21` | Wechaty heartbeat 超时 |
| `22` | Wechaty logout 事件 |

如需关闭自动重启，可设置：

```powershell
$env:RESTART_ON_WECHAT_HEALTH_EXIT = "false"
```

## Node 路径

默认使用 PATH 中的 `node.exe`。如果需要指定 Node 路径：

```powershell
$env:WECHATBOT_NODE = "C:\Program Files\nodejs\node.exe"
```

如果缺少 `node_modules/file-box` 或 `node_modules/wechaty`，脚本会尝试调用 `npm install`。如果 npm 不在 PATH，可设置：

```powershell
$env:WECHATBOT_NPM = "C:\Program Files\nodejs\npm.cmd"
```

## 登录态重置

只有确认登录态失效时才使用：

```powershell
.\scripts\botctl.ps1 reset-login
```

该命令会备份 `wechat-hermes-bot.memory-card.json` 为 `.invalid-时间戳`，然后重新启动机器人等待扫码。
