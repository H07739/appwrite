import type { ComponentProps, ReactNode } from 'react'
import { MessagesSquare, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function ChatAvatar({
  title,
  group = false,
  size = 'medium',
}: {
  title: string
  group?: boolean
  size?: 'small' | 'medium' | 'large'
}) {
  const initials = title
    .trim()
    .split(/\s+/u)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toLocaleUpperCase()

  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border/50',
        size === 'small' && 'size-7 text-[10px] font-semibold',
        size === 'medium' && 'size-11 text-sm font-semibold',
        size === 'large' && 'size-12 text-base font-semibold',
      )}
    >
      {group ? (
        <UsersRound className={size === 'small' ? 'size-3.5' : 'size-5'} />
      ) : (
        <bdi>{initials || '?'}</bdi>
      )}
    </span>
  )
}

export function ChatEmpty({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="flex h-full min-h-36 flex-col items-center justify-center px-5 py-9 text-center">
      <div className="mb-4 grid size-[62px] place-items-center rounded-[22px] border border-border bg-background text-muted-foreground shadow-sm">
        <MessagesSquare aria-hidden className="size-[26px] stroke-[1.5]" />
      </div>
      <p className="text-base font-semibold tracking-tight">{title}</p>
      <p className="mt-1 max-w-72 text-sm leading-relaxed text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ChatIconButton({
  label,
  className,
  children,
  ...props
}: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn('size-10 rounded-full sm:size-9', className)}
      aria-label={label}
      title={label}
      {...props}
    >
      {children}
    </Button>
  )
}

export function ChatTime({
  value,
  className,
  language,
  timeZone,
  style = 'clock',
}: {
  value: string
  className?: string
  language: string
  timeZone: string
  style?: 'clock' | 'day'
}) {
  const date = new Date(value)
  if (!Number.isFinite(date.valueOf())) return null
  const timeOptions: Intl.DateTimeFormatOptions =
    style === 'day'
      ? { month: 'long', day: 'numeric', year: 'numeric' }
      : { hour: 'numeric', minute: '2-digit' }
  const title = new Intl.DateTimeFormat(language, {
    dateStyle: 'full',
    timeStyle: 'long',
    timeZone,
  }).format(date)

  return (
    <time className={className} dateTime={date.toISOString()} title={title}>
      {new Intl.DateTimeFormat(language, { ...timeOptions, timeZone }).format(
        date,
      )}
    </time>
  )
}

export function chatErrorCode(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined
}
