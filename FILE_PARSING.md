# 文件解析能力

机器人支持接收文本类文件并提取内容后交给 Hermes 处理。

## 使用方式

- 私聊直接发送文件：机器人会解析文件并自动总结。
- 群聊发送文件：机器人会先记录最近附件；随后发送 `@杨进(Bot) 总结刚才那个文件`、`@杨进(Bot) 提取这个文件里的待办` 等指令时，会自动带上最近半小时内同一发送人的附件内容。

## 当前支持

- 纯文本类：txt、md、markdown、csv、json、yaml、yml、log、xml、html、sql、java、js、ts、py、properties。
- Word：docx。
- PDF：支持有文本层的 PDF；扫描件或图片型 PDF 需要后续接 OCR 能力。

## 暂不支持

- 旧版 doc 二进制文档。
- 图片扫描件、加密 PDF、超大文件。

## 登录态异常处理

如果日志出现 `AssertionError [ERR_ASSERTION]: 1102 == 0` 或 `1101 == 0`，通常表示 Web 微信登录态已经失效，不是文件解析本身的问题。

处理方式：

```bash
./scripts/botctl.sh reset-login
```

该命令会停止机器人、备份旧的 `wechat-hermes-bot.memory-card.json`，然后重新启动并进入扫码登录流程。
