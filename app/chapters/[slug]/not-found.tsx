import Link from "next/link"
import { FileQuestion } from "lucide-react"
import { Button } from "@/components/ui/button"

export default function ChapterNotFound() {
  return (
    <div className="min-h-screen bg-background">
      <div className="container mx-auto px-6 py-20">
        <div className="max-w-md mx-auto text-center">
          <div className="mb-6 flex justify-center">
            <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center">
              <FileQuestion className="w-10 h-10 text-muted-foreground" />
            </div>
          </div>
          <h1 className="text-4xl font-bold mb-4">Chapter Not Found</h1>
          <p className="text-muted-foreground mb-8 leading-relaxed">
            The chapter you're looking for doesn't exist. Please return to the home page to see all available chapters.
          </p>
          <Button asChild size="lg">
            <Link href="/">View All Chapters</Link>
          </Button>
        </div>
      </div>
    </div>
  )
}
