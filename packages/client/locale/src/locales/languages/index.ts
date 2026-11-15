/** Export all 14 international language packs. */
import { ja } from './ja.ts'
import { ko } from './ko.ts'
import { hi } from './hi.ts'
import { es } from './es.ts'
import { ar } from './ar.ts'
import { fr } from './fr.ts'
import { bn } from './bn.ts'
import { pt } from './pt.ts'
import { de } from './de.ts'
import { ru } from './ru.ts'
import { id } from './id.ts'
import { it } from './it.ts'
import { pl } from './pl.ts'
import { tr } from './tr.ts'

export const LANGUAGE_PACKS: Record<string, Record<string, Record<string, string>>> = {
  ja,
  ko,
  hi,
  es,
  ar,
  fr,
  bn,
  pt,
  de,
  ru,
  id,
  it,
  pl,
  tr,
}
