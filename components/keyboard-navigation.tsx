"use client"

import { useEffect } from "react"
import { useRouter } from "next/navigation"
import { useSearchStore } from "@/lib/search-store"

interface KeyboardNavigationProps {
  prevChapter: { slug: string } | null
  nextChapter: { slug: string } | null
}

export function KeyboardNavigation({ prevChapter, nextChapter }: KeyboardNavigationProps) {
  const router = useRouter()
  const { openSearch } = useSearchStore()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input/textarea
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return
      }

      // Open search with /
      if (e.key === "/" && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        openSearch()
        return
      }

      // Navigate with arrow keys
      if (e.key === "ArrowLeft" && prevChapter) {
        e.preventDefault()
        router.push(`/chapters/${prevChapter.slug}`)
      } else if (e.key === "ArrowRight" && nextChapter) {
        e.preventDefault()
        router.push(`/chapters/${nextChapter.slug}`)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [router, prevChapter, nextChapter, openSearch])

  return null
}

