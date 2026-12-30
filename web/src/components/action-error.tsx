import { IconAlertCircle } from '@tabler/icons-react'
import { typeClass } from '@/lib/type-scale'
import { cn } from '@/lib/utils'

export function ActionError({ message }: { message?: string }) {
  return (
    // The empty block stays on the page: screen readers may skip text in a region that has just appeared.
    <div role="alert" className="empty:absolute">
      {message && (
        <p className={cn('flex items-start gap-1.5 text-error-text', typeClass('caption'))}>
          <IconAlertCircle aria-hidden size={14} stroke={1.5} className="mt-px shrink-0" />
          <span className="min-w-0 wrap-break-word">{message}</span>
        </p>
      )}
    </div>
  )
}
