"use client"

import Link from "next/link"
import Image from "next/image"
import { BookOpen, Search, CheckCircle2, Code2, Rocket, Sparkles } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SearchDialog } from "@/components/search-dialog"
import { useSearchStore } from "@/lib/search-store"

export default function HomePage() {
  const { openSearch } = useSearchStore()

  return (
    <div className="min-h-screen bg-background">
      <SearchDialog />
      {/* Hero Section with gradient background */}
      <div className="relative overflow-hidden border-b border-border">
        {/* Decorative gradient background */}
        <div className="absolute inset-0 bg-gradient-to-br from-primary/5 via-background to-primary/5 -z-10"></div>
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-3xl -z-10"></div>
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-primary/10 rounded-full blur-3xl -z-10"></div>
        
        <div className="container mx-auto px-4 sm:px-6 py-16 sm:py-24 lg:py-32">
          <div className="grid lg:grid-cols-2 gap-12 lg:gap-16 items-center">
            {/* Cover Image */}
            <div className="order-2 lg:order-1 flex justify-center lg:justify-end">
              <div className="relative w-full max-w-sm lg:max-w-md group">
                <div className="relative aspect-[2/3] rounded-2xl overflow-hidden shadow-2xl border-2 border-border/50 bg-gradient-to-br from-primary/10 to-primary/5 transform transition-transform duration-300 group-hover:scale-[1.02]">
                  <Image
                    src="/cover.jpeg"
                    alt="Powerful and Beautiful FastAPI Book Cover"
                    fill
                    className="object-cover"
                    priority
                    sizes="(max-width: 768px) 100vw, 400px"
                  />
                  {/* Author name overlay */}
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 via-black/70 to-transparent p-6 pt-16">
                    <p className="text-white font-semibold text-lg sm:text-xl text-center drop-shadow-lg">
                      Juan Rodriguez Monti
                    </p>
                  </div>
                </div>
                {/* Enhanced decorative shadow effect */}
                <div className="absolute -inset-6 bg-gradient-to-br from-primary/30 via-primary/10 to-transparent rounded-2xl blur-3xl -z-10 opacity-60 group-hover:opacity-80 transition-opacity"></div>
                <div className="absolute -inset-2 bg-gradient-to-tr from-primary/20 to-transparent rounded-2xl blur-xl -z-10 opacity-40"></div>
              </div>
            </div>

            {/* Content */}
            <div className="order-1 lg:order-2 space-y-6">
              <div className="space-y-4">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-sm font-medium">
                  <Sparkles className="w-4 h-4" />
                  <span>Edition 1.0, 2026</span>
                </div>
                <h1 className="text-balance text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight bg-gradient-to-br from-foreground to-foreground/70 bg-clip-text text-transparent">
                  Powerful and Beautiful FastAPI
                </h1>
                <p className="text-pretty text-lg sm:text-xl text-muted-foreground leading-relaxed max-w-xl">
                  A comprehensive guide to building modern, high-performance APIs with Python's most powerful web framework.
                  From fundamentals to advanced production patterns.
                </p>
              </div>

              <div className="flex items-center gap-3 text-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-primary font-semibold">JR</span>
                  </div>
                  <div>
                    <p className="font-medium text-foreground">Juan Rodriguez Monti</p>
                    <p className="text-xs">Engineering Leader • 20+ years experience</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button asChild size="lg" className="text-base px-8 py-6 shadow-lg hover:shadow-xl transition-all">
                  <Link href="/chapters/01-introduction">
                    <BookOpen className="w-5 h-5 mr-2" />
                    Start Reading
                  </Link>
                </Button>
                <Button asChild variant="outline" size="lg" className="text-base px-8 py-6">
                  <Link href="#chapters">View Chapters</Link>
                </Button>
                <Button variant="outline" size="lg" onClick={openSearch} className="hidden lg:flex text-base px-8 py-6">
                  <Search className="w-5 h-5 mr-2" />
                  Search
                  <kbd className="ml-2 px-2 py-1 text-xs font-semibold bg-muted rounded border">/</kbd>
                </Button>
              </div>

              <p className="text-xs text-muted-foreground pt-2">
                This book is distributed under a dual-licensing model.{" "}
                <Link href="/chapters/00-license" className="text-primary hover:underline font-medium">
                  View License
                </Link>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Features Section */}
      <div className="container mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <div className="grid md:grid-cols-3 gap-8 mb-16">
          <div className="group p-6 rounded-xl border border-border bg-card hover:border-primary/50 transition-all duration-300 hover:shadow-lg">
            <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
              <CheckCircle2 className="w-6 h-6 text-primary" />
            </div>
            <div className="text-sm font-semibold text-primary mb-2">Comprehensive</div>
            <h3 className="text-xl font-bold mb-3">16 In-Depth Chapters</h3>
            <p className="text-muted-foreground leading-relaxed">
              From basic concepts to advanced production operations, covering everything you need to build
              enterprise-ready APIs.
            </p>
          </div>
          <div className="group p-6 rounded-xl border border-border bg-card hover:border-primary/50 transition-all duration-300 hover:shadow-lg">
            <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
              <Code2 className="w-6 h-6 text-primary" />
            </div>
            <div className="text-sm font-semibold text-primary mb-2">Practical</div>
            <h3 className="text-xl font-bold mb-3">Real-World Examples</h3>
            <p className="text-muted-foreground leading-relaxed">
              Every chapter includes working code examples that demonstrate best practices and common patterns.
            </p>
          </div>
          <div className="group p-6 rounded-xl border border-border bg-card hover:border-primary/50 transition-all duration-300 hover:shadow-lg">
            <div className="w-12 h-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
              <Rocket className="w-6 h-6 text-primary" />
            </div>
            <div className="text-sm font-semibold text-primary mb-2">Modern</div>
            <h3 className="text-xl font-bold mb-3">Current Best Practices</h3>
            <p className="text-muted-foreground leading-relaxed">
              Learn the latest techniques for async programming, dependency injection, and security patterns.
            </p>
          </div>
        </div>

        {/* Chapters List */}
        <div id="chapters" className="scroll-mt-8">
          <div className="text-center mb-12">
            <h2 className="text-3xl sm:text-4xl font-bold mb-4">Table of Contents</h2>
            <p className="text-muted-foreground text-lg">Explore all chapters and start your FastAPI journey</p>
          </div>
          <div className="grid gap-4 sm:gap-5">
            {chapters.map((chapter) => (
              <Link
                key={chapter.number}
                href={chapter.href}
                className="group block p-6 sm:p-8 rounded-xl border-2 border-border bg-card hover:border-primary/50 hover:shadow-xl transition-all duration-300 hover:-translate-y-1"
              >
                <div className="flex items-start gap-5">
                  <div className="flex-shrink-0 w-14 h-14 rounded-xl bg-gradient-to-br from-primary/20 to-primary/10 flex items-center justify-center text-primary font-bold text-lg group-hover:from-primary/30 group-hover:to-primary/20 transition-all shadow-sm">
                    {chapter.number}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xl font-bold mb-2 group-hover:text-primary transition-colors">
                      {chapter.title}
                    </h3>
                    <p className="text-muted-foreground leading-relaxed">{chapter.description}</p>
                  </div>
                  <div className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center">
                      <svg className="w-4 h-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                      </svg>
                    </div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

const chapters = [
  {
    number: "00",
    title: "License",
    description: "Information about the licensing terms for this book, including non-commercial and commercial use policies.",
    href: "/chapters/00-license",
  },
  {
    number: "01",
    title: "Introduction to FastAPI",
    description:
      "Discover the philosophy behind FastAPI and understand what makes it the perfect choice for modern API development.",
    href: "/chapters/01-introduction",
  },
  {
    number: "02",
    title: "Getting Started",
    description:
      "Build your first FastAPI application and learn the fundamentals of routing, request handling, and responses.",
    href: "/chapters/02-getting-started",
  },
  {
    number: "03",
    title: "Request Validation & Data Models",
    description: "Master Pydantic models for robust data validation, serialization, and automatic API documentation.",
    href: "/chapters/03-request-validation",
  },
  {
    number: "04",
    title: "Response Models & Status Codes",
    description:
      "Learn to craft professional API responses with proper serialization, status codes, and error handling.",
    href: "/chapters/04-response-models",
  },
  {
    number: "05",
    title: "Dependency Injection",
    description:
      "Understand FastAPI's powerful dependency injection system for building maintainable, testable applications.",
    href: "/chapters/05-dependency-injection",
  },
  {
    number: "06",
    title: "Database Integration",
    description:
      "Connect to databases using SQLAlchemy, manage migrations, and implement efficient data access patterns.",
    href: "/chapters/06-database-integration",
  },
  {
    number: "07",
    title: "Authentication & Security",
    description:
      "Implement secure authentication flows with JWT tokens, OAuth2, and industry-standard security practices.",
    href: "/chapters/07-authentication-security",
  },
  {
    number: "08",
    title: "Asynchronous Features",
    description:
      "Leverage Python's async/await for high-performance APIs, background tasks, and WebSocket connections.",
    href: "/chapters/08-async-features",
  },
  {
    number: "09",
    title: "Testing & Documentation",
    description: "Write comprehensive tests and generate beautiful, interactive API documentation automatically.",
    href: "/chapters/09-testing-documentation",
  },
  {
    number: "10",
    title: "Deployment & Production",
    description: "Deploy your FastAPI application to production with Docker, monitoring, and best practices for scale.",
    href: "/chapters/10-deployment",
  },
  {
    number: "11",
    title: "Advanced Database Patterns",
    description: "Master database migrations with Alembic, optimize queries, implement connection pooling, and handle complex database operations.",
    href: "/chapters/11-advanced-database",
  },
  {
    number: "12",
    title: "Caching & Performance Optimization",
    description: "Implement Redis caching, session management, rate limiting, and performance optimization strategies for high-traffic applications.",
    href: "/chapters/12-caching-performance",
  },
  {
    number: "13",
    title: "Advanced Authentication & OAuth",
    description: "Integrate OAuth with external providers, implement social authentication, multi-tenant systems, and SSO for enterprise applications.",
    href: "/chapters/13-advanced-authentication",
  },
  {
    number: "14",
    title: "Task Queues & Background Processing",
    description: "Set up Celery for distributed task processing, scheduled tasks, complex workflows, and monitoring background jobs.",
    href: "/chapters/14-task-queues",
  },
  {
    number: "15",
    title: "Production Operations & DevOps",
    description: "Deploy to Kubernetes, set up CI/CD pipelines, implement monitoring and observability, and master production operations.",
    href: "/chapters/15-production-operations",
  },
  {
    number: "16",
    title: "About the Author",
    description: "Learn about the author's background, expertise, and contributions to the FastAPI community.",
    href: "/chapters/16-about-the-author",
  },
  {
    number: "17",
    title: "License",
    description: "Information about the licensing terms for this book, including non-commercial and commercial use policies.",
    href: "/chapters/00-license",
  },
]
