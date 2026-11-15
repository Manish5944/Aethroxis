/** `settings.locale` namespace dictionaries (the Language row's copy). */

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'language.title': '语言',
  'timezone.title': '时区',
  'timezone.desc': '你的本地时区。默认跟随此设备。',
  'timezone.device': '使用设备时区 ({zone})',
  'timezone.unknown': '未知',
} satisfies Record<string, string>

/** The settings.locale namespace key union. */
export type SettingsLocaleKey = keyof typeof zh

/** English dictionary, checked complete against the zh key set. */
export const en = {
  'language.title': 'Language',
  'timezone.title': 'Time zone',
  'timezone.desc': 'Your local time zone. By default it follows this device.',
  'timezone.device': 'Use device time zone ({zone})',
  'timezone.unknown': 'unknown',
} satisfies Record<SettingsLocaleKey, string>
