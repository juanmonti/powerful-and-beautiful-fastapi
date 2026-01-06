"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { BookOpen, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet"
import { chaptersData } from "@/lib/chapters-data"

interface ChaptersSidebarProps {
  currentSlug?: string
}

export function ChaptersSidebar({ currentSlug }: ChaptersSidebarProps) {
  const pathname = usePathname()
  const chapters = chaptersData

  const sidebarContent = (
    <nav className="space-y-1 p-4">
      <div className="mb-6">
        <Link href="/" className="flex items-center gap-2 text-lg font-semibold hover:text-primary transition-colors">
          <BookOpen className="w-5 h-5" />
          <span>Powerful and Beautiful FastAPI</span>
        </Link>
      </div>
      <div className="space-y-1">
        {chapters.map((chapter) => {
          const isActive = currentSlug === chapter.slug || pathname === `/chapters/${chapter.slug}`
          return (
            <Link
              key={chapter.number}
              href={`/chapters/${chapter.slug}`}
              className={`block px-3 py-2 rounded-md text-sm transition-colors ${
                isActive
                  ? "bg-primary text-primary-foreground font-medium"
                  : "text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono opacity-70">{chapter.number}</span>
                <span>{chapter.title}</span>
              </div>
            </Link>
          )
        })}
      </div>
    </nav>
  )

  return (
    <>
      {/* Desktop Sidebar - Fixed */}
      <aside className="hidden lg:block fixed left-0 top-0 h-screen w-64 border-r border-border bg-card overflow-y-auto z-40">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar - Sheet */}
      <Sheet>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon" className="lg:hidden fixed top-4 left-4 z-50">
            <BookOpen className="h-5 w-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-64 p-0">
          {sidebarContent}
        </SheetContent>
      </Sheet>
    </>
  )
}

