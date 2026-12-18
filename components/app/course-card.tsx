import * as React from "react"
import Link from "next/link"
import { ArrowRight } from "@phosphor-icons/react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"

type CourseCardProps = {
  title: string
  description?: string | null
  href: string
  statusBadge?: React.ReactNode
  footerLabel?: string
  className?: string
  onClick?: () => void
}

function CourseCard({
  title,
  description,
  href,
  statusBadge,
  footerLabel = "Open",
  className,
  onClick,
}: CourseCardProps) {
  const inner = (
    <>
      <span className="flex min-w-0 flex-col gap-1">
        <span className="truncate text-sm leading-5 font-semibold text-foreground">
          {title}
        </span>
        {description && (
          <span className="line-clamp-2 text-sm leading-6 text-muted-foreground">
            {description}
          </span>
        )}
      </span>
      <span className="mt-4 flex items-center justify-between gap-3">
        {statusBadge ?? <span />}
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-primary">
          {footerLabel}
          <ArrowRight
            className="size-3.5 transition-transform group-hover/course:translate-x-0.5"
            aria-hidden="true"
          />
        </span>
      </span>
    </>
  )

  const cls = cn(
    "group/course flex min-h-36 flex-col justify-between rounded-md border border-border bg-background p-4 text-left transition-colors hover:border-primary/45 hover:bg-muted/30",
    className,
  )

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cls}>
        {inner}
      </button>
    )
  }

  return (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  )
}

type CourseStatusBadgeProps = {
  isPublished?: boolean
}

function CourseStatusBadge({ isPublished }: CourseStatusBadgeProps) {
  return <Badge tone={isPublished ? "ready" : "neutral"}>{isPublished ? "Published" : "Draft"}</Badge>
}

export { CourseCard, CourseStatusBadge }
