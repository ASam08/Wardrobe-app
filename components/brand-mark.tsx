import { cn } from "@/lib/utils"

const SMALL_BELOW_PX = 32

type BrandMarkProps = {
  size?: number
  title?: string
  className?: string
}

export function BrandMark({ size = 24, title, className }: BrandMarkProps) {
  const small = size < SMALL_BELOW_PX

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      focusable="false"
      className={cn("shrink-0", className)}
    >
      {title && <title>{title}</title>}
      <rect width="64" height="64" rx="15" className="fill-primary" />
      {small ? (
        <>
          <rect
            x="10"
            y="7"
            width="44"
            height="7"
            rx="2.5"
            className="fill-primary-foreground"
          />
          <rect
            x="13"
            y="11"
            width="38"
            height="42"
            rx="3"
            className="fill-primary-foreground"
          />
          <rect
            x="17"
            y="51"
            width="7"
            height="6.5"
            rx="1.8"
            className="fill-primary-foreground"
          />
          <rect
            x="40"
            y="51"
            width="7"
            height="6.5"
            rx="1.8"
            className="fill-primary-foreground"
          />
          <polygon
            points="28.5,15.5 35.5,15.5 38,48 26,48"
            strokeWidth="1.6"
            strokeLinejoin="round"
            className="fill-(--glow) stroke-(--glow)"
          />
        </>
      ) : (
        <>
          <rect
            x="11.5"
            y="8"
            width="41"
            height="6"
            rx="2.2"
            className="fill-primary-foreground"
          />
          <rect
            x="14.5"
            y="11"
            width="35"
            height="41.5"
            rx="2.8"
            className="fill-primary-foreground"
          />
          <rect
            x="19.5"
            y="50.5"
            width="6"
            height="6.5"
            rx="1.8"
            className="fill-primary-foreground"
          />
          <rect
            x="38.5"
            y="50.5"
            width="6"
            height="6.5"
            rx="1.8"
            className="fill-primary-foreground"
          />
          <polygon
            points="30.4,16 33.6,16 36,46.5 28,46.5"
            strokeWidth="1.4"
            strokeLinejoin="round"
            className="fill-(--glow) stroke-(--glow)"
          />
          <rect
            x="24.6"
            y="28"
            width="1.7"
            height="7"
            rx="0.85"
            className="fill-primary"
          />
          <rect
            x="37.7"
            y="28"
            width="1.7"
            height="7"
            rx="0.85"
            className="fill-primary"
          />
        </>
      )}
    </svg>
  )
}