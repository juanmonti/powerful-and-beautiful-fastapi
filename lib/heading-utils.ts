/**
 * Utility functions for generating unique heading IDs
 */

export function generateHeadingId(text: string, existingIds: Set<string>): string {
  let baseId = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
  
  // If empty after processing, use a fallback
  if (!baseId) {
    baseId = "heading"
  }
  
  // Ensure uniqueness
  let uniqueId = baseId
  let counter = 0
  
  while (existingIds.has(uniqueId)) {
    counter++
    uniqueId = `${baseId}-${counter}`
  }
  
  existingIds.add(uniqueId)
  return uniqueId
}

export function extractHeadingsFromMarkdown(content: string): Array<{ level: number; text: string; id: string }> {
  const headingRegex = /^(#{2,4})\s+(.+)$/gm
  const matches = [...content.matchAll(headingRegex)]
  const existingIds = new Set<string>()
  
  return matches.map((match) => {
    const level = match[1].length
    const text = match[2].trim()
    const id = generateHeadingId(text, existingIds)
    return { level, text, id }
  })
}

