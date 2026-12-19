import {
  Check,
  CheckCheck,
  Copy,
  Ellipsis,
  Pencil,
  Reply,
  SmilePlus,
  Star,
  StarOff,
  Trash2,
} from 'lucide-react'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useT } from '@/lib/i18n/translate'
import { cn } from '@/lib/utils'
import { ChatAvatar, ChatIconButton, ChatTime } from './ChatPresentation'
import type { Message } from './api'

export const reactions = [
  ['❤️', 'Love reaction'],
  ['👍', 'Like reaction'],
  ['😂', 'Laugh reaction'],
  ['😮', 'Surprised reaction'],
  ['😢', 'Sad reaction'],
  ['🙏', 'Thanks reaction'],
  ['🔥', 'Fire reaction'],
] as const

export function ChatMessage({
  message,
  sender,
  reply,
  myId,
  grouped,
  group,
  readReceipt,
  direction,
  language,
  timeZone,
  pending,
  canSend,
  react,
  onReply,
  onCopy,
  starred,
  onStar,
  onEdit,
  onDelete,
}: {
  message: Message
  sender: string
  reply?: { sender: string; text: string }
  myId: string
  grouped: boolean
  group: boolean
  readReceipt?: 'sent' | 'read'
  direction: 'ltr' | 'rtl'
  language: string
  timeZone: string
  pending: boolean
  canSend: boolean
  react: (value: string) => void
  onReply: () => void
  onCopy: () => void
  starred: boolean
  onStar: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const t = useT()
  const own = message.senderId === myId
  const ownReaction = message.reactions.find((reaction) =>
    reaction.userIds.includes(myId),
  )?.emoji
  const receiptLabel =
    readReceipt === 'read' ? t('Message read') : t('Message sent')
  const ReceiptIcon = readReceipt === 'read' ? CheckCheck : Check

  return (
    <li
      className={cn(
        'group/message flex gap-2',
        grouped ? 'mt-1' : 'mt-3.5',
        own ? 'justify-end' : 'justify-start',
      )}
    >
      {!own && group && (
        <div className="w-7 shrink-0 pt-1">
          {!grouped && <ChatAvatar title={sender} size="small" />}
        </div>
      )}
      <div
        className={cn(
          'flex min-w-0 max-w-[83%] flex-col sm:max-w-[74%]',
          own && 'items-end',
        )}
      >
        {!grouped && !own && (
          <p className="mb-1 px-1 text-xs font-semibold text-muted-foreground">
            <bdi>{sender}</bdi>
          </p>
        )}
        <div
          className={cn(
            'flex min-w-0 items-center gap-0.5 sm:gap-1',
            own && 'flex-row-reverse',
          )}
        >
          <div
            className={cn(
              'min-w-0 rounded-[17px] border px-3 py-2 shadow-xs',
              own
                ? 'rounded-ee-[5px] border-rose-200/70 bg-rose-100/90 text-rose-950 dark:border-rose-800/65 dark:bg-rose-950/80 dark:text-rose-50'
                : 'rounded-es-[5px] border-border bg-background',
              message.deleted && 'border-dashed shadow-none',
            )}
          >
            {message.replyTo && !message.deleted && (
              <div className="mb-1.5 overflow-hidden rounded-md border-s-2 border-current/25 bg-black/5 px-2 py-1.5 text-xs dark:bg-white/7">
                {reply && (
                  <bdi className="block truncate font-semibold">
                    {reply.sender}
                  </bdi>
                )}
                <p className="truncate opacity-80" dir="auto">
                  {reply?.text ?? t('Earlier message')}
                </p>
              </div>
            )}
            <p
              dir="auto"
              className={cn(
                'whitespace-pre-wrap break-words text-sm leading-relaxed [overflow-wrap:anywhere]',
                message.deleted && 'italic text-muted-foreground',
              )}
            >
              {message.deleted ? t('Message deleted') : message.text}
            </p>
            <div className="mt-0.5 flex items-center justify-end gap-1 text-[10px] leading-4 text-muted-foreground">
              {starred && !message.deleted && (
                <Star
                  role="img"
                  aria-label={t('Starred messages')}
                  className="size-3 fill-amber-400 text-amber-600 dark:text-amber-300"
                />
              )}
              {message.edited && !message.deleted && (
                <span>{t('Edited message')}</span>
              )}
              <ChatTime
                value={message.createdAt}
                language={language}
                timeZone={timeZone}
              />
              {readReceipt && (
                <ReceiptIcon
                  aria-label={receiptLabel}
                  role="img"
                  className={cn(
                    'size-3.5 shrink-0',
                    readReceipt === 'read' &&
                      'text-rose-700 dark:text-rose-300',
                  )}
                >
                  <title>{receiptLabel}</title>
                </ReceiptIcon>
              )}
            </div>
          </div>
          {!message.deleted && (
            <DropdownMenu dir={direction}>
              <DropdownMenuTrigger asChild>
                <ChatIconButton
                  label={t('Message actions')}
                  className="size-8 text-muted-foreground/80 sm:opacity-0 sm:group-hover/message:opacity-100 sm:group-focus-within/message:opacity-100 data-[state=open]:opacity-100"
                >
                  <Ellipsis aria-hidden />
                </ChatIconButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align={own ? 'end' : 'start'}>
                <DropdownMenuItem disabled={!canSend} onSelect={onReply}>
                  <Reply aria-hidden />
                  {t('Reply to message')}
                </DropdownMenuItem>
                <DropdownMenuItem disabled={pending} onSelect={onStar}>
                  {starred ? <StarOff aria-hidden /> : <Star aria-hidden />}
                  {starred ? t('Unstar message') : t('Star message')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onCopy}>
                  <Copy aria-hidden />
                  {t('Copy message')}
                </DropdownMenuItem>
                {own && (
                  <>
                    <DropdownMenuItem
                      onSelect={onEdit}
                      disabled={pending || !canSend}
                    >
                      <Pencil aria-hidden />
                      {t('Update message')}
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={onDelete}
                      variant="destructive"
                      disabled={pending}
                    >
                      <Trash2 aria-hidden />
                      {t('Delete message')}
                    </DropdownMenuItem>
                  </>
                )}
                <DropdownMenuSeparator />
                {reactions.map(([emoji, label]) => (
                  <DropdownMenuItem
                    key={emoji}
                    onSelect={() => react(ownReaction === emoji ? '' : emoji)}
                    disabled={pending || !canSend}
                  >
                    <span className="w-4 text-center" aria-hidden>
                      {emoji}
                    </span>
                    <span className="flex-1">{t(label)}</span>
                    {ownReaction === emoji && <Check aria-hidden />}
                  </DropdownMenuItem>
                ))}
                {ownReaction && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() => react('')}
                      disabled={pending || !canSend}
                    >
                      <SmilePlus aria-hidden />
                      {t('Remove reaction')}
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        {!message.deleted && message.reactions.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1">
            {message.reactions.map(({ emoji, userIds }) => {
              const label = reactions.find(([value]) => value === emoji)?.[1]
              const selected = userIds.includes(myId)
              return (
                <button
                  type="button"
                  key={emoji}
                  title={label ? t(label) : emoji}
                  aria-label={
                    label
                      ? `${t(label)}: ${userIds.length}`
                      : `${emoji} ${userIds.length}`
                  }
                  aria-pressed={selected}
                  disabled={pending || !label}
                  onClick={() => react(selected ? '' : emoji)}
                  className={cn(
                    'inline-flex min-h-7 items-center gap-1 rounded-full border px-2 text-xs tabular-nums focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-70',
                    selected
                      ? 'border-rose-300 bg-rose-100 text-rose-950 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-50'
                      : 'border-border bg-background text-muted-foreground hover:bg-muted',
                  )}
                >
                  <span aria-hidden>{emoji}</span>
                  <span aria-hidden>
                    {new Intl.NumberFormat(language).format(userIds.length)}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </li>
  )
}
