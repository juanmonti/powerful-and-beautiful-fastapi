"use client"

import ReactMarkdown from "react-markdown"
import { useEffect, useState, useMemo, useRef } from "react"
import { getSingletonHighlighter } from "shiki"
import { Copy, Check } from "lucide-react"
import { Button } from "@/components/ui/button"
import { generateHeadingId } from "@/lib/heading-utils"

interface Heading {
  id: string
  text: string
  level: number
}

interface MarkdownContentProps {
  content: string
  headings?: Heading[]
}

export function MarkdownContent({ content, headings }: MarkdownContentProps) {
  const [highlighter, setHighlighter] = useState<any>(null)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const headingIds = useRef<Set<string>>(new Set())
  const headingMap = useRef<Map<string, string>>(new Map())

  useEffect(() => {
    getSingletonHighlighter({
      themes: ["github-dark", "github-light"],
      langs: ["python", "javascript", "typescript", "bash", "sql", "yaml", "json", "dockerfile", "markdown"],
    }).then((hl) => {
      setHighlighter(hl)
    })
  }, [])

  // Build heading map from pre-generated headings
  useEffect(() => {
    headingMap.current.clear()
    headingIds.current.clear()
    
    if (headings) {
      headings.forEach((heading) => {
        headingMap.current.set(heading.text.trim(), heading.id)
        headingIds.current.add(heading.id)
      })
    }
  }, [headings])

  const generateUniqueId = (text: string): string => {
    // If we have pre-generated headings, use them
    const trimmedText = text.trim()
    if (headingMap.current.has(trimmedText)) {
      return headingMap.current.get(trimmedText)!
    }
    
    // Otherwise generate on the fly (fallback)
    return generateHeadingId(text, headingIds.current)
  }

  const copyToClipboard = async (code: string, id: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(id)
      setTimeout(() => setCopiedCode(null), 2000)
    } catch (err) {
      console.error("Failed to copy:", err)
    }
  }

  if (!highlighter) {
    return (
      <div className="prose prose-neutral dark:prose-invert max-w-none">
        <div className="animate-pulse">Loading content...</div>
      </div>
    )
  }

  return (
    <div className="prose prose-neutral dark:prose-invert max-w-none">
      <ReactMarkdown
        components={{
          h2({ children }) {
            const id = generateUniqueId(String(children))
            return (
              <h2 id={id} className="text-2xl font-bold mt-12 mb-4 scroll-mt-24">
                {children}
              </h2>
            )
          },
          h3({ children }) {
            const id = generateUniqueId(String(children))
            return (
              <h3 id={id} className="text-xl font-semibold mt-8 mb-3 scroll-mt-24">
                {children}
              </h3>
            )
          },
          h4({ children }) {
            const id = generateUniqueId(String(children))
            return (
              <h4 id={id} className="text-lg font-semibold mt-6 mb-2 scroll-mt-24">
                {children}
              </h4>
            )
          },
          code({ node, inline, className, children, ...props }: any) {
            if (inline) {
              return (
                <code className="bg-muted px-1.5 py-0.5 rounded text-sm font-mono" {...props}>
                  {children}
                </code>
              )
            }

            // For code blocks, return the code element as-is
            // The pre component will handle the custom rendering
            return (
              <code className={className} {...props}>
                {children}
              </code>
            )
          },
          pre({ children, ...props }: any) {
            // Extract the code element and its content
            const codeElement = Array.isArray(children) ? children[0] : children
            if (!codeElement || !codeElement.props) {
              return <pre {...props}>{children}</pre>
            }

            const codeProps = codeElement.props
            const className = codeProps.className || ""
            const match = /language-(\w+)/.exec(className)
            
            // Get the code content - handle both string and array of strings
            let codeString = ""
            if (typeof codeProps.children === "string") {
              codeString = codeProps.children
            } else if (Array.isArray(codeProps.children)) {
              codeString = codeProps.children
                .map((child: any) => (typeof child === "string" ? child : child?.props?.children || ""))
                .join("")
            } else if (codeProps.children?.props?.children) {
              codeString = String(codeProps.children.props.children)
            } else {
              codeString = String(codeProps.children || "")
            }
            
            codeString = codeString.replace(/\n$/, "")

            // Handle code blocks with language
            if (match && codeString) {
              const lang = match[1]
              const blockId = `code-${lang}-${codeString.slice(0, 20).replace(/\s/g, "-")}`
              
              try {
                const html = highlighter.codeToHtml(codeString, {
                  lang,
                  themes: {
                    light: "github-light",
                    dark: "github-dark",
                  },
                })
                return (
                  <div className="relative group my-6">
                    <div className="absolute top-2 right-2 z-10">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 opacity-70 group-hover:opacity-100 transition-opacity bg-background/80 backdrop-blur-sm"
                        onClick={() => copyToClipboard(codeString, blockId)}
                        title="Copy code"
                      >
                        {copiedCode === blockId ? (
                          <Check className="h-4 w-4 text-green-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                    <div
                      className="rounded-lg overflow-hidden border border-border"
                      dangerouslySetInnerHTML={{ __html: html }}
                    />
                  </div>
                )
              } catch (e) {
                // Fallback if highlighting fails
                return (
                  <div className="relative group my-6">
                    <div className="absolute top-2 right-2 z-10">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 opacity-70 group-hover:opacity-100 transition-opacity bg-background/80 backdrop-blur-sm"
                        onClick={() => copyToClipboard(codeString, blockId)}
                        title="Copy code"
                      >
                        {copiedCode === blockId ? (
                          <Check className="h-4 w-4 text-green-500" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                    <pre className="rounded-lg overflow-x-auto bg-muted p-4 border border-border">
                      <code className={className}>{codeString}</code>
                    </pre>
                  </div>
                )
              }
            }

            // Default pre rendering for code blocks without language or non-code content
            return <pre {...props}>{children}</pre>
          },
          p({ children }) {
            return <p className="leading-relaxed mb-4">{children}</p>
          },
          ul({ children }) {
            return <ul className="space-y-2 mb-4 list-disc pl-6">{children}</ul>
          },
          ol({ children }) {
            return <ol className="space-y-2 mb-4 list-decimal pl-6">{children}</ol>
          },
          li({ children }) {
            return <li className="leading-relaxed">{children}</li>
          },
          a({ href, children }) {
            return (
              <a href={href} className="text-primary hover:underline" target={href?.startsWith("http") ? "_blank" : undefined} rel={href?.startsWith("http") ? "noopener noreferrer" : undefined}>
                {children}
              </a>
            )
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
