"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"

type ConfirmInlineProps = {
  open: boolean
  title: string
  description?: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  busy?: boolean
  busyLabel?: string
  onConfirm: () => void
  onCancel: () => void
  className?: string
}

function ConfirmInline({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  busy,
  busyLabel,
  onConfirm,
  onCancel,
  className,
}: ConfirmInlineProps) {
  if (!open) return null

  return (
    <div
      className={cn(
        "mt-1 rounded-md border border-destructive/30 bg-destructive/5 p-3",
        className,
      )}
    >
      <p className="text-xs font-medium text-destructive">{title}</p>
      {description && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          {description}
        </p>
      )}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:justify-end">
        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={onCancel}
          disabled={busy}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="xs"
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? (busyLabel ?? "Working...") : confirmLabel}
        </Button>
      </div>
    </div>
  )
}

export { ConfirmInline }
