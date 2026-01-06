"use client"

import { Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSearchStore } from "@/lib/search-store"

export function SearchButton() {
  const { openSearch } = useSearchStore()

  return (
    <Button variant="ghost" size="sm" onClick={openSearch} className="flex items-center gap-1">
      <Search className="w-4 h-4" />
      <span className="hidden sm:inline">Search</span>
      <kbd className="hidden md:inline ml-1 px-1.5 py-0.5 text-xs font-semibold bg-muted rounded">/</kbd>
    </Button>
  )
}

