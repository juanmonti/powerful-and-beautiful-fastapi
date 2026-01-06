"use client"

import { Clock } from "lucide-react"

interface ReadingTimeProps {
  minutes: number
}

export function ReadingTime({ minutes }: ReadingTimeProps) {
  return (
    <div className="flex items-center gap-1 text-sm text-muted-foreground">
      <Clock className="w-4 h-4" />
      <span>{minutes} min</span>
    </div>
  )
}

