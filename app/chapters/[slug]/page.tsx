import { notFound } from "next/navigation"
import { ChevronLeft, ChevronRight, Share2, Clock, Search } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { MarkdownContent } from "@/components/markdown-content"
import { TableOfContents } from "@/components/table-of-contents"
import { extractHeadingsFromMarkdown } from "@/lib/heading-utils"
import { ChaptersSidebar } from "@/components/chapters-sidebar"
import { ShareChapter } from "@/components/share-chapter"
import { KeyboardNavigation } from "@/components/keyboard-navigation"
import { ReadingTime } from "@/components/reading-time"
import { SearchDialog } from "@/components/search-dialog"
import { SearchButton } from "@/components/search-button"
import { getChapter, getAllChapters } from "@/lib/chapters"

export async function generateStaticParams() {
  const chapters = getAllChapters()
  return chapters.map((chapter) => ({
    slug: chapter.slug,
  }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const chapter = await getChapter(slug)

  if (!chapter) {
    return {
      title: "Chapter Not Found",
    }
  }

  return {
    title: `${chapter.title} - Powerful and Beautiful FastAPI`,
    description: chapter.description,
  }
}

function calculateReadingTime(content: string): number {
  const wordsPerMinute = 200
  const text = content.replace(/```[\s\S]*?```/g, "") // Remove code blocks
  const wordCount = text.split(/\s+/).length
  return Math.ceil(wordCount / wordsPerMinute)
}

export default async function ChapterPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const chapter = await getChapter(slug)

  if (!chapter) {
    notFound()
  }

  const allChapters = getAllChapters()
  const currentIndex = allChapters.findIndex((c) => c.slug === slug)
  const prevChapter = currentIndex > 0 ? allChapters[currentIndex - 1] : null
  const nextChapter = currentIndex < allChapters.length - 1 ? allChapters[currentIndex + 1] : null
  const readingTime = calculateReadingTime(chapter.content)
  
  // Pre-generate heading IDs to ensure consistency between TOC and content
  const headings = extractHeadingsFromMarkdown(chapter.content)

  return (
    <div className="min-h-screen bg-background">
      <ChaptersSidebar currentSlug={slug} />
      <KeyboardNavigation prevChapter={prevChapter} nextChapter={nextChapter} />
      <SearchDialog />

      {/* Header with navigation */}
      <div className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 lg:ml-64">
        <div className="container mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 text-sm font-medium hover:text-primary transition-colors flex-shrink-0">
            <ChevronLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Back to Home</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-4 flex-1 justify-end">
            <div className="hidden sm:flex items-center gap-2">
              <ReadingTime minutes={readingTime} />
            </div>
            <ShareChapter slug={slug} title={chapter.title} />
            <SearchButton />
            {prevChapter && (
              <Button asChild variant="ghost" size="sm">
                <Link href={`/chapters/${prevChapter.slug}`} className="flex items-center gap-1">
                  <ChevronLeft className="w-4 h-4" />
                  <span className="hidden md:inline">Previous</span>
                </Link>
              </Button>
            )}

            <div className="text-sm text-muted-foreground hidden sm:block">Chapter {chapter.number}</div>

            {nextChapter && (
              <Button asChild variant="ghost" size="sm">
                <Link href={`/chapters/${nextChapter.slug}`} className="flex items-center gap-1">
                  <span className="hidden md:inline">Next</span>
                  <ChevronRight className="w-4 h-4" />
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="lg:ml-64">
        <div className="container mx-auto px-4 sm:px-6 py-8 sm:py-12">
          <div className="flex gap-8 lg:gap-12">
            {/* Main Content */}
            <article className="flex-1 max-w-3xl mx-auto transition-opacity duration-300">
              <div className="mb-6 sm:mb-8">
                <div className="text-sm font-medium text-primary mb-2">Chapter {chapter.number}</div>
                <h1 className="text-balance text-3xl sm:text-4xl font-bold tracking-tight mb-4">{chapter.title}</h1>
                <p className="text-pretty text-base sm:text-lg text-muted-foreground leading-relaxed mb-4">{chapter.description}</p>
                <div className="flex items-center gap-4 text-sm text-muted-foreground sm:hidden">
                  <div className="flex items-center gap-1">
                    <Clock className="w-4 h-4" />
                    <span>{readingTime} min read</span>
                  </div>
                </div>
              </div>

              <div className="animate-in fade-in slide-in-from-bottom-4">
                <MarkdownContent content={chapter.content} headings={headings} />
              </div>

              {/* Bottom navigation */}
              <div className="mt-12 sm:mt-16 pt-6 sm:pt-8 border-t border-border flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                {prevChapter ? (
                  <Button asChild variant="outline">
                    <Link href={`/chapters/${prevChapter.slug}`} className="flex items-center gap-2">
                      <ChevronLeft className="w-4 h-4" />
                      <div className="text-left">
                        <div className="text-xs text-muted-foreground">Previous</div>
                        <div className="font-medium text-sm sm:text-base">
                          Ch. {prevChapter.number}: {prevChapter.title.length > 30 ? `${prevChapter.title.substring(0, 30)}...` : prevChapter.title}
                        </div>
                      </div>
                    </Link>
                  </Button>
                ) : (
                  <div />
                )}

                {nextChapter && (
                  <Button asChild>
                    <Link href={`/chapters/${nextChapter.slug}`} className="flex items-center gap-2">
                      <div className="text-right">
                        <div className="text-xs opacity-80">Next</div>
                        <div className="font-medium text-sm sm:text-base">
                          Ch. {nextChapter.number}: {nextChapter.title.length > 30 ? `${nextChapter.title.substring(0, 30)}...` : nextChapter.title}
                        </div>
                      </div>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </Button>
                )}
              </div>
            </article>

            {/* Table of Contents */}
            <aside className="hidden lg:block w-64 flex-shrink-0">
              <div className="sticky top-24">
                <TableOfContents headings={headings} />
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  )
}
