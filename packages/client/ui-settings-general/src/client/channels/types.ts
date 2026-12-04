export type ChannelId =
  | 'telegram'
  | 'whatsapp'
  | 'discord'
  | 'imessage'
  | 'lark'
  | 'dingtalk'
  | 'email'
  | 'yuanbao'

export type ChannelStatus = 'not_configured' | 'connecting' | 'connected' | 'error'

export interface ChannelFormField {
  readonly key: string
  readonly label: string
  readonly type: 'string' | 'secret' | 'boolean'
  readonly required?: boolean | undefined
  readonly placeholder?: string | undefined
  readonly defaultBoolean?: boolean | undefined
}

export interface ChannelDefinition {
  readonly id: ChannelId
  readonly displayName: string
  readonly description: string
  readonly icon: ChannelId
  readonly helpText: string
  readonly helpUrl?: string | undefined
  readonly fields: readonly ChannelFormField[]
}

export interface ChannelConnectionRecord {
  readonly channelId: ChannelId
  readonly status: ChannelStatus
  readonly credentials: Record<string, string>
  readonly lastError?: string | undefined
  readonly connectedAt?: string | undefined
  readonly metadata?: Record<string, unknown> | undefined
}

export interface ChannelStoreState {
  readonly connections: Record<ChannelId, ChannelConnectionRecord>
  readonly defaultChannel: ChannelId
}
