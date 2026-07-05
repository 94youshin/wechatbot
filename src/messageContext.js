export function createMessageContext({
  messageId = '',
  chatType,
  topic,
  speaker,
  text = '',
  mentionSelf = false,
  messageType = '',
  rawMessage = null,
  attachments = [],
  correlationId = '',
}) {
  return {
    messageId,
    conversationId: `${chatType}:${topic}`,
    chatType,
    topic,
    speaker,
    text,
    mentionSelf,
    messageType,
    rawMessage,
    attachments,
    correlationId,
    createdAt: new Date().toISOString(),
  }
}

export function createHermesMetadata(context, extra = {}) {
  return {
    correlationId: context.correlationId,
    callbackUrl: extra.callbackUrl || '',
    chatType: context.chatType,
    roomTopic: context.topic,
    topic: context.topic,
    speaker: context.speaker,
    conversationId: context.conversationId,
    messageId: context.messageId,
    messageType: context.messageType,
    attachmentCount: context.attachments.length,
    ...extra,
  }
}

