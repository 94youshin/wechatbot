import readline from 'node:readline'
import { stdin as input, stdout as output } from 'node:process'

import { rememberRoomMessage } from './messageStore.js'
import { routeCommand } from './commandRouter.js'

const roomTopic = '本地测试群'
const speaker = '测试用户'

const rl = readline.createInterface({ input, output, prompt: '> ' })

console.log('Hermes Bot mock mode')
console.log('输入普通群消息会进入上下文缓存；输入 @杨进(Bot) 指令会触发处理；输入 exit 退出。')

rl.prompt()

rl.on('line', async (line) => {
  const text = line.trim()
  if (!text) {
    rl.prompt()
    return
  }
  if (text.toLowerCase() === 'exit') {
    rl.close()
    return
  }

  rememberRoomMessage({ roomTopic, speaker, text })

  if (text.startsWith('@杨进(Bot)')) {
    const commandText = text.replace(/^@杨进\(Bot\)\s*/, '')
    try {
      const reply = await routeCommand({ text: commandText, roomTopic, speaker })
      console.log(`\n${reply}\n`)
    } catch (error) {
      console.error(`处理失败：${error.message}`)
    }
  }

  rl.prompt()
})
