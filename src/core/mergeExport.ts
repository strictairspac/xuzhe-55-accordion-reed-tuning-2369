import type { KeySignoff } from '../domain/merge'

/** 触发浏览器下载一个 JSON 凭证/测频包 */
export function downloadJson(filename: string, data: unknown): void {
  const text = JSON.stringify(data, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

export function keyVoucherFilename(signoff: KeySignoff): string {
  return `xuzhe-55-key-${signoff.key}-${signoff.voucherId.slice(-6)}.json`
}
