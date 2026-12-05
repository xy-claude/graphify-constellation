// Stands in for next-intl outside Hindsight's Next.js app: English strings, {name} placeholders only.
import en from './en.json'

type Values = Record<string, unknown>
const cache = new Map<string, (key: string, values?: Values) => string>()

export function useTranslations(ns: string) {
  let t = cache.get(ns)
  if (!t) {
    const table = ((en as Record<string, Record<string, string>>)[ns] ?? {})
    t = (key: string, values?: Values) =>
      String(table[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (values && k in values ? String(values[k]) : m))
    cache.set(ns, t)
  }
  return t
}
