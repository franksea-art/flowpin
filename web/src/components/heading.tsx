import type { HTMLAttributes } from 'react'
import { fontWeights } from '@/lib/font-weight'
import { typeClass, useSizeVariant, type SizeVariant, type TypeScaleRole } from '@/lib/size-context'
import { cn } from '@/lib/utils'

interface HeadingProps extends HTMLAttributes<HTMLElement> {
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  size?: TypeScaleRole
  /** Without it the size follows the buttons around it: compact inside a compact plaque. */
  variant?: SizeVariant
}

/** Semibold text: a heading, a screen name, an author name. */
export function Heading({ as: Tag = 'h2', size = 'body', variant, className, style, ...props }: HeadingProps) {
  const step = useSizeVariant(variant)
  return (
    <Tag
      className={cn(typeClass(size, step), className)}
      style={{ fontVariationSettings: fontWeights.semibold, ...style }}
      {...props}
    />
  )
}
