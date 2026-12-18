import * as React from "react"
import { Slot } from "radix-ui"

import { cn } from "@/lib/utils"

type PageHeaderProps = {
  eyebrow?: React.ReactNode
  title: React.ReactNode
  description?: React.ReactNode
  actions?: React.ReactNode
  className?: string
} & Omit<React.ComponentProps<"div">, "title">

function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  return (
    <section
      className={cn(
        "flex flex-col gap-3 border-b border-border pb-6 sm:flex-row sm:items-end sm:justify-between sm:gap-6",
        className,
      )}
      {...props}
    >
      <div className="max-w-2xl">
        {eyebrow && (
          <p className="mb-2 text-xs font-medium text-muted-foreground">
            {eyebrow}
          </p>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {title}
        </h1>
        {description && (
          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
            {description}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
          {actions}
        </div>
      )}
    </section>
  )
}

type PageHeaderLinkProps = React.ComponentProps<"a"> & {
  asChild?: boolean
  href: string
}

function PageHeaderBackLink({
  asChild,
  className,
  children,
  ...props
}: PageHeaderLinkProps) {
  const Comp = asChild ? Slot.Root : "a"
  return (
    <Comp
      className={cn(
        "inline-flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
    </Comp>
  )
}

export { PageHeader, PageHeaderBackLink }
