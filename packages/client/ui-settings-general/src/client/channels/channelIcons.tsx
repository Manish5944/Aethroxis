import { useId, type ReactElement } from 'react'
import type { ChannelId } from './types.ts'

export interface ChannelIconProps {
  readonly size?: number | undefined
  readonly className?: string | undefined
}

export function IconMobilePhone({ size = 18, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="5" y="2" width="14" height="20" rx="3" ry="3" />
      <line x1="12" y1="18" x2="12.01" y2="18" strokeWidth="2.5" />
    </svg>
  )
}

export function TelegramIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  const gradId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stopColor="#2AABEE" />
          <stop offset="100%" stopColor="#229ED9" />
        </linearGradient>
      </defs>
      <path
        fill={`url(#${gradId})`}
        d="M128 0C94.06 0 61.48 13.494 37.5 37.49A128.038 128.038 0 0 0 0 128c0 33.934 13.5 66.514 37.5 90.51C61.48 242.506 94.06 256 128 256s66.52-13.494 90.5-37.49c24-23.996 37.5-56.576 37.5-90.51 0-33.934-13.5-66.514-37.5-90.51C194.52 13.494 161.94 0 128 0Z"
      />
      <path
        fill="#FFFFFF"
        d="M57.94 126.648c37.32-16.256 62.2-26.974 74.64-32.152 35.56-14.786 42.94-17.354 47.76-17.441 1.06-.017 3.42.245 4.96 1.49 1.28 1.05 1.64 2.47 1.82 3.467.16.996.38 3.266.2 5.038-1.92 20.24-10.26 69.356-14.5 92.026-1.78 9.592-5.32 12.808-8.74 13.122-7.44.684-13.08-4.912-20.28-9.63-11.26-7.386-17.62-11.982-28.56-19.188-12.64-8.328-4.44-12.906 2.76-20.386 1.88-1.958 34.64-31.748 35.26-34.45.08-.338.16-1.598-.6-2.262-.74-.666-1.84-.438-2.64-.258-1.14.256-19.12 12.152-54 35.686-5.1 3.508-9.72 5.218-13.88 5.128-4.56-.098-13.36-2.584-19.9-4.708-8-2.606-14.38-3.984-13.82-8.41.28-2.304 3.46-4.662 9.52-7.072Z"
      />
    </svg>
  )
}

export function WhatsAppIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="#25D366"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
    </svg>
  )
}

export function DiscordIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="256" height="256" rx="56" fill="#5865F2" />
      <path
        d="M197.5 73.8c-14.8-6.8-30.7-11.9-47.5-14.8-.6 1.1-1.3 2.5-1.9 3.8-17.9-2.7-35.8-2.7-53.5 0-.6-1.3-1.3-2.7-2-3.8-16.8 2.9-32.7 8-47.5 14.8C20 112.5 13.7 150.2 17.5 187.3c19.7 14.5 38.8 23.3 57.6 29.1 4.7-6.4 8.8-13.3 12.3-20.6-6.8-2.6-13.3-5.9-19.4-9.8 1.6-1.2 3.2-2.4 4.8-3.6 37.5 17.3 78.1 17.3 115.1 0 1.6 1.2 3.2 2.4 4.8 3.6-6.1 3.9-12.6 7.2-19.4 9.8 3.5 7.3 7.6 14.2 12.3 20.6 18.8-5.8 37.9-14.6 57.6-29.1 4.5-42.8-7.7-80.2-28.7-113.4zM92.3 162.5c-11.2 0-20.4-10.3-20.4-22.9s9-22.9 20.4-22.9c11.4 0 20.6 10.3 20.4 22.9 0 12.6-9 22.9-20.4 22.9zm71.4 0c-11.2 0-20.4-10.3-20.4-22.9s9-22.9 20.4-22.9c11.4 0 20.6 10.3 20.4 22.9 0 12.6-9 22.9-20.4 22.9z"
        fill="#FFFFFF"
      />
    </svg>
  )
}

export function IMessageIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  const gradId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="128" y1="0" x2="128" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#43E865" />
          <stop offset="100%" stopColor="#25C949" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="56" fill={`url(#${gradId})`} />
      <path
        d="M128 48C79.4 48 40 82.4 40 124.8c0 24.9 13.9 47 35.8 60.5-1.5 8.9-6.4 22.6-18.4 33.3 22.4-.7 40.5-9.3 49.3-15.3 6.8 1.9 14 2.9 21.3 2.9 48.6 0 88-34.4 88-76.8S176.6 48 128 48z"
        fill="#FFFFFF"
      />
    </svg>
  )
}

export function LarkIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="512" cy="512" r="512" fill="#3370FF" />
      <path
        d="M452.66 735.98c129.21-.05 240.96-73.62 296.01-181.49-28.47 55.36-88.93 81.63-149.06 66.88-34.65-8.89-68.49-21.04-101.43-34.95-88.52-38.05-168.71-94.13-234.5-164.53-2.65-2.92-7.95-.95-7.87 3.1l.14 213.29v17.31c0 10.06 4.96 19.44 13.3 25.03a328.727 328.727 0 0 0 183.41 55.37v-.02Zm89.96-222.18-.08.08a705.434 705.434 0 0 0-194.67-217.69 4.554 4.554 0 0 1 2.71-8.21h241.67c9.13 0 17.78 4.13 23.52 11.24a330.672 330.672 0 0 1 59.66 114.96c-30.57 9.47-58.51 25.96-80.81 48.28-7.65 7.52-15.59 15.38-23.27 23-8.6 8.53-17.5 17.35-26.05 25.72l-.07.07-.07.07c-.83.84-1.68 1.67-2.54 2.48Zm-55.3 55.67c22.18-13.01 42.79-28.57 61.47-46.28l1.38-1.38c.96-.9 1.9-1.83 2.83-2.77 16.22-15.89 33.15-32.84 49.36-48.76 53.08-53.16 136.95-68.88 205.83-40.1l-7.52 8.74c-12.15 14.11-22.3 29.94-30.16 47.04l-6.3 12.56c-8.01 15.97-24.68 49.19-25.58 50.92-8.74 16.48-20.4 30.55-33.74 40.68l-.13.1c-1.85 1.45-3.84 2.81-5.96 4.26-18.58 12.7-42.04 19.7-66.07 19.7-7.53 0-15.09-.68-22.47-2.02-2.72-.54-5.29-1.04-7.85-1.66-22.19-5.75-45.25-13.11-68.54-21.88-10.76-4.05-22.21-8.68-34.06-13.76l-12.5-5.38Z"
        fill="#FFFFFF"
      />
    </svg>
  )
}

export function DingTalkIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  const gradId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="128" y1="0" x2="128" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#009BF9" />
          <stop offset="100%" stopColor="#0072F5" />
        </linearGradient>
      </defs>
      <circle cx="128" cy="128" r="128" fill={`url(#${gradId})`} />
      <path
        d="M198.8 89.2c-9.6-21.4-35.3-34.3-58.6-28.7l-58.5 12.8 42.4 34.4-59.2 13.6 40.8 33.6-56.8 12c-5.6.8-8.8 7.2-5.6 11.2 2.4 3.2 8 4 12 1.6l90.4-47.2c25.6-13.6 43.2-38.4 53.1-43.3zm-21.6-36c-5.6-4.8-13.6-7.2-21.6-6.4-23.2 2.4-41.6 21.6-41.6 45.6v1.6l57.6-12.8c12.8-2.4 16-19.2 5.6-28z"
        fill="#FFFFFF"
      />
    </svg>
  )
}

export function EmailIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  const gradId = useId()
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="128" y1="0" x2="128" y2="256" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2997FF" />
          <stop offset="100%" stopColor="#0062E3" />
        </linearGradient>
      </defs>
      <rect width="256" height="256" rx="56" fill={`url(#${gradId})`} />
      <g transform="translate(44, 56)">
        <path
          d="M14 0h140c7.7 0 14 6.3 14 14v116c0 7.7-6.3 14-14 14H14c-7.7 0-14-6.3-14-14V14C0 6.3 6.3 0 14 0z"
          fill="#FFFFFF"
        />
        <path
          d="M2 14l82 62 82-62"
          fill="none"
          stroke="#0062E3"
          strokeWidth="11"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  )
}

export function YuanbaoIcon({ size = 36, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M11.988 23.968c6.612 0 11.972-5.361 11.972-11.974S18.6.021 11.988.021C5.376.02.016 5.38.016 11.994s5.36 11.974 11.972 11.974z"
        fill="#E5FFE7"
      />
      <path
        d="M17.281 14.715s-3.273 9.93-15.24 3.982c0 0 3.26 5.434 10.249 5.275l9.48-8.489-4.489-.77v.002z"
        fill="#8FF793"
      />
      <path
        d="M21.64 4.9c-1.93-2.377-5.41-2.94-8.006-1.208a5.991 5.991 0 00-1.65 8.311 5.995 5.995 0 01-2.785 8.909 5.93 5.93 0 01-6.457-1.356 6.123 6.123 0 01-.886-1.152C-1.606 12.932-.097 5.663 5.32 2.044a11.936 11.936 0 0116.318 2.855h.003z"
        fill="#38CF6F"
      />
      <path
        d="M23.75 9.66a12.77 12.77 0 00-.733-2.356c-.77-1.64-2.841-2.378-4.57-1.452-1.156.622-1.847 1.884-1.691 3.187.017.127.045.274.072.394.25.732.43 1.51.525 2.328a10.718 10.718 0 01-5.548 10.658c-.998.538-2.025.91-3.055 1.121 3.19.898 6.76.538 9.92-1.586 4.013-2.698 6.072-7.563 5.086-12.296h-.003l-.002.003z"
        fill="#38CF6F"
      />
    </svg>
  )
}

export function ChevronRightIcon({ size = 16, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

export function CheckIcon({ size = 14, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  )
}

export function EyeIcon({ size = 16, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

export function EyeOffIcon({ size = 16, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  )
}

export function CloseIcon({ size = 16, className }: ChannelIconProps): ReactElement {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  )
}

export function renderChannelBrandIcon(channelId: ChannelId, size = 36): ReactElement {
  switch (channelId) {
    case 'telegram':
      return <TelegramIcon size={size} />
    case 'whatsapp':
      return <WhatsAppIcon size={size} />
    case 'discord':
      return <DiscordIcon size={size} />
    case 'imessage':
      return <IMessageIcon size={size} />
    case 'lark':
      return <LarkIcon size={size} />
    case 'dingtalk':
      return <DingTalkIcon size={size} />
    case 'email':
      return <EmailIcon size={size} />
    case 'yuanbao':
      return <YuanbaoIcon size={size} />
  }
}
