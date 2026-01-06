import fs from "fs"
import path from "path"

export interface Chapter {
  slug: string
  number: string
  title: string
  description: string
  content: string
}

const chaptersDirectory = path.join(process.cwd(), "chapters")

export function getAllChapters(): Array<Omit<Chapter, "content">> {
  const fileNames = fs.readdirSync(chaptersDirectory)

  const chapters = fileNames
    .filter((fileName) => fileName.endsWith(".md"))
    .map((fileName) => {
      const slug = fileName.replace(/\.md$/, "")
      const fullPath = path.join(chaptersDirectory, fileName)
      const fileContents = fs.readFileSync(fullPath, "utf8")

      // Extract title and description from markdown
      const lines = fileContents.split("\n")
      const titleLine = lines.find((line) => line.startsWith("# "))
      const title = titleLine ? titleLine.replace("# ", "").trim() : slug

      // Get first paragraph as description
      const firstParagraph = lines.find((line) => line.trim().length > 0 && !line.startsWith("#"))
      const description = firstParagraph?.trim() || ""

      // Extract chapter number from slug (e.g., "01-introduction" -> "01")
      const number = slug.split("-")[0]

      return {
        slug,
        number,
        title,
        description,
      }
    })
    .sort((a, b) => a.slug.localeCompare(b.slug))

  return chapters
}

export async function getChapter(slug: string): Promise<Chapter | null> {
  try {
    const fullPath = path.join(chaptersDirectory, `${slug}.md`)
    const fileContents = fs.readFileSync(fullPath, "utf8")

    const lines = fileContents.split("\n")
    const titleLine = lines.find((line) => line.startsWith("# "))
    const title = titleLine ? titleLine.replace("# ", "").trim() : slug

    const firstParagraph = lines.find((line) => line.trim().length > 0 && !line.startsWith("#"))
    const description = firstParagraph?.trim() || ""

    const number = slug.split("-")[0]

    return {
      slug,
      number,
      title,
      description,
      content: fileContents,
    }
  } catch {
    return null
  }
}
