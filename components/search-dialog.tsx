"use client"

import { useEffect, useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Search, X, BookOpen } from "lucide-react"
import Fuse from "fuse.js"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useSearchStore } from "@/lib/search-store"
import { chaptersData } from "@/lib/chapters-data"

export function SearchDialog() {
  const router = useRouter()
  const { isOpen, closeSearch } = useSearchStore()
  const [query, setQuery] = useState("")
  const chapters = chaptersData

  // Create Fuse instance for fuzzy search
  const fuse = useMemo(
    () =>
      new Fuse(chapters, {
        keys: ["title", "description"],
        threshold: 0.3,
        includeScore: true,
      }),
    [chapters]
  )

  const results = useMemo(() => {
    if (!query.trim()) return chapters.slice(0, 5) // Show first 5 chapters when no query
    return fuse.search(query).map((result) => result.item)
  }, [query, fuse, chapters])

  useEffect(() => {
    if (isOpen) {
      setQuery("")
    }
  }, [isOpen])

  const handleSelect = (slug: string) => {
    router.push(`/chapters/${slug}`)
    closeSearch()
    setQuery("")
  }

  return (
    <Dialog open={isOpen} onOpenChange={closeSearch}>
      <DialogContent className="sm:max-w-[600px] p-0">
        <div className="flex items-center border-b px-4">
          <Search className="w-4 h-4 text-muted-foreground mr-2" />
          <Input
            placeholder="Search chapters..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="border-0 focus-visible:ring-0 focus-visible:ring-offset-0"
            autoFocus
          />
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={closeSearch}>
            <X className="w-4 h-4" />
          </Button>
        </div>
        <div className="max-h-[400px] overflow-y-auto">
          {results.length > 0 ? (
            <div className="p-2">
              {results.map((chapter) => (
                <button
                  key={chapter.slug}
                  onClick={() => handleSelect(chapter.slug)}
                  className="w-full text-left p-3 rounded-md hover:bg-accent transition-colors flex items-start gap-3"
                >
                  <BookOpen className="w-5 h-5 text-muted-foreground mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-mono text-muted-foreground">{chapter.number}</span>
                      <span className="font-medium">{chapter.title}</span>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">{chapter.description}</p>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              <p>No chapters found</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
