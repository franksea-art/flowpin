// The mark is code, not an image: it takes its color from the surrounding text and must show without the server.
export function Logo({ className }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="4 4 512 512" fill="currentColor" className={className}>
      <path d="M148 56h184a92 92 0 0 1 92 92v100.5A134 134 0 0 0 248.5 424H148a92 92 0 0 1-92-92V148a92 92 0 0 1 92-92Z" />
      <circle cx="372" cy="372" r="92" />
    </svg>
  )
}
