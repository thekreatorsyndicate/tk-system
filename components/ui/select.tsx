"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

type NativeOption = React.ComponentProps<"option">

function Select({
  className,
  children,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="select"
      className={cn(
        "h-9 rounded-md border border-border bg-background px-3 text-sm text-foreground outline-none transition-colors focus:border-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    >
      {children}
    </select>
  )
}

function Option({ className, ...props }: NativeOption) {
  return <option {...props} />
}

export { Select, Option }
