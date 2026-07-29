const attachmentReferencePatterns = [
  /附件/,
  /文件/,
  /表格/,
  /文档/,
  /材料/,
  /刚才发/,
  /刚发/,
  /上面/,
  /上方/,
  /这个表/,
  /这张表/,
  /这个文件/,
  /这个附件/,
  /这份/,
  /解析.*(附件|文件|表格|文档|材料|xls|xlsx|excel|csv|pdf|doc|docx)/i,
  /读取.*(附件|文件|表格|文档|材料|xls|xlsx|excel|csv|pdf|doc|docx)/i,
  /xls[x]?/i,
  /excel/i,
  /csv/i,
  /pdf/i,
  /docx?/i,
  /zip/i,
  /deploy/i,
  /upload/i,
  /unzip/i,
  /package/i,
]

export function shouldAttachRecentFiles(text) {
  const value = String(text || '').trim()
  if (!value) return false
  if (/^(最近文件|文件列表|\/recent-files|recent files)$/i.test(value)) return false
  return attachmentReferencePatterns.some((pattern) => pattern.test(value))
}
