function pad(value) {
  return String(value).padStart(2, '0')
}

export function formatTimestamp(date = new Date()) {
  return [
    date.getFullYear(),
    '-',
    pad(date.getMonth() + 1),
    '-',
    pad(date.getDate()),
    ' ',
    pad(date.getHours()),
    ':',
    pad(date.getMinutes()),
    ':',
    pad(date.getSeconds()),
  ].join('')
}

export function withTimestamp(message, date = new Date()) {
  return `${formatTimestamp(date)} ${message}`
}

export function logInfo(message, ...args) {
  console.log(withTimestamp(message), ...args)
}

export function logWarn(message, ...args) {
  console.warn(withTimestamp(message), ...args)
}

export function logError(message, ...args) {
  console.error(withTimestamp(message), ...args)
}
