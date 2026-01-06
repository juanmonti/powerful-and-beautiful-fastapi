// Static chapters data for client-side use
export interface ChapterData {
  slug: string
  number: string
  title: string
  description: string
}

export const chaptersData: ChapterData[] = [
  {
    number: "00",
    slug: "00-license",
    title: "License",
    description: "Information about the licensing terms for this book, including non-commercial and commercial use policies.",
  },
  {
    number: "01",
    slug: "01-introduction",
    title: "Introduction to FastAPI",
    description:
      "Discover the philosophy behind FastAPI and understand what makes it the perfect choice for modern API development.",
  },
  {
    number: "02",
    slug: "02-getting-started",
    title: "Getting Started",
    description:
      "Build your first FastAPI application and learn the fundamentals of routing, request handling, and responses.",
  },
  {
    number: "03",
    slug: "03-request-validation",
    title: "Request Validation & Data Models",
    description: "Master Pydantic models for robust data validation, serialization, and automatic API documentation.",
  },
  {
    number: "04",
    slug: "04-response-models",
    title: "Response Models & Status Codes",
    description:
      "Learn to craft professional API responses with proper serialization, status codes, and error handling.",
  },
  {
    number: "05",
    slug: "05-dependency-injection",
    title: "Dependency Injection",
    description:
      "Understand FastAPI's powerful dependency injection system for building maintainable, testable applications.",
  },
  {
    number: "06",
    slug: "06-database-integration",
    title: "Database Integration",
    description:
      "Connect to databases using SQLAlchemy, manage migrations, and implement efficient data access patterns.",
  },
  {
    number: "07",
    slug: "07-authentication-security",
    title: "Authentication & Security",
    description:
      "Implement secure authentication flows with JWT tokens, OAuth2, and industry-standard security practices.",
  },
  {
    number: "08",
    slug: "08-async-features",
    title: "Asynchronous Features",
    description:
      "Leverage Python's async/await for high-performance APIs, background tasks, and WebSocket connections.",
  },
  {
    number: "09",
    slug: "09-testing-documentation",
    title: "Testing & Documentation",
    description: "Write comprehensive tests and generate beautiful, interactive API documentation automatically.",
  },
  {
    number: "10",
    slug: "10-deployment",
    title: "Deployment & Production",
    description: "Deploy your FastAPI application to production with Docker, monitoring, and best practices for scale.",
  },
  {
    number: "11",
    slug: "11-advanced-database",
    title: "Advanced Database Patterns",
    description: "Master database migrations with Alembic, optimize queries, implement connection pooling, and handle complex database operations.",
  },
  {
    number: "12",
    slug: "12-caching-performance",
    title: "Caching & Performance Optimization",
    description: "Implement Redis caching, session management, rate limiting, and performance optimization strategies for high-traffic applications.",
  },
  {
    number: "13",
    slug: "13-advanced-authentication",
    title: "Advanced Authentication & OAuth",
    description: "Integrate OAuth with external providers, implement social authentication, multi-tenant systems, and SSO for enterprise applications.",
  },
  {
    number: "14",
    slug: "14-task-queues",
    title: "Task Queues & Background Processing",
    description: "Set up Celery for distributed task processing, scheduled tasks, complex workflows, and monitoring background jobs.",
  },
  {
    number: "15",
    slug: "15-production-operations",
    title: "Production Operations & DevOps",
    description: "Deploy to Kubernetes, set up CI/CD pipelines, implement monitoring and observability, and master production operations.",
  },
  {
    number: "16",
    slug: "16-about-the-author",
    title: "About the Author",
    description: "Learn about the author's background, expertise, and contributions to the FastAPI community.",
  },
  {
    number: "17",
    slug: "00-license",
    title: "License",
    description: "Information about the licensing terms for this book, including non-commercial and commercial use policies.",
  },
]

