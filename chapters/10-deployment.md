# Chapter 10: Deployment and Production Best Practices

## Production Readiness Checklist

Moving from development to production requires attention to many concerns beyond functionality. Production applications must handle scale, remain secure, recover from failures, and provide observability. This chapter covers the essential practices for deploying FastAPI applications that perform reliably under real-world conditions.

Before deployment, ensure your application has proper configuration management, comprehensive logging, error handling, security headers, database connection pooling, and monitoring. Each of these components plays a critical role in production stability.

## Configuration Management

Manage configuration through environment variables:

```python
from pydantic_settings import BaseSettings
from functools import lru_cache
from typing import Optional

class Settings(BaseSettings):
    # Application
    app_name: str = "My API"
    debug: bool = False
    secret_key: str
    
    # Database
    database_url: str
    db_pool_size: int = 20
    db_max_overflow: int = 0
    
    # Security
    allowed_hosts: list[str] = ["*"]
    cors_origins: list[str] = []
    
    # External Services
    redis_url: Optional[str] = None
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    
    # Monitoring
    sentry_dsn: Optional[str] = None
    log_level: str = "INFO"
    environment: str = "production"
    
    class Config:
        env_file = ".env"
        case_sensitive = False

@lru_cache()
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
```

Use different `.env` files for development, staging, and production environments.

## Logging Configuration

Implement structured logging for production:

```python
import logging
import sys
from pythonjsonlogger import jsonlogger

def setup_logging():
    logger = logging.getLogger()
    logger.setLevel(settings.log_level)
    
    handler = logging.StreamHandler(sys.stdout)
    
    formatter = jsonlogger.JsonFormatter(
        "%(asctime)s %(name)s %(levelname)s %(message)s",
        rename_fields={"asctime": "timestamp", "levelname": "level"}
    )
    
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    
    return logger

logger = setup_logging()

@app.middleware("http")
async def log_requests(request: Request, call_next):
    logger.info(
        "request_started",
        extra={
            "method": request.method,
            "path": request.url.path,
            "client_ip": request.client.host
        }
    )
    
    start_time = time.time()
    response = await call_next(request)
    duration = time.time() - start_time
    
    logger.info(
        "request_completed",
        extra={
            "method": request.method,
            "path": request.url.path,
            "status_code": response.status_code,
            "duration_ms": round(duration * 1000, 2)
        }
    )
    
    return response
```

JSON logs integrate easily with log aggregation systems like ELK or CloudWatch.

## Error Handling and Monitoring

Integrate error tracking with Sentry:

```python
import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration

if settings.sentry_dsn:
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        integrations=[
            FastApiIntegration(),
            SqlalchemyIntegration()
        ],
        traces_sample_rate=0.1,
        environment=settings.environment
    )

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    logger.error(
        "unhandled_exception",
        extra={
            "path": request.url.path,
            "method": request.method,
            "error": str(exc)
        },
        exc_info=True
    )
    
    return JSONResponse(
        status_code=500,
        content={
            "detail": "Internal server error",
            "request_id": request.headers.get("X-Request-ID")
        }
    )
```

Proper error handling ensures failures are logged and reported without exposing sensitive information.

## Security Headers

Add security headers to all responses:

```python
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.middleware.gzip import GZipMiddleware

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=settings.allowed_hosts
)

app.add_middleware(GZipMiddleware, minimum_size=1000)

@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Content-Security-Policy"] = "default-src 'self'"
    
    return response
```

These headers protect against common web vulnerabilities.

## Database Connection Pooling

Configure database connections for production load:

```python
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

engine = create_async_engine(
    settings.database_url,
    pool_size=settings.db_pool_size,
    max_overflow=settings.db_max_overflow,
    pool_pre_ping=True,
    pool_recycle=3600,
    echo=False,
    future=True
)
```

Proper pooling prevents connection exhaustion and improves performance.

## Health Checks

Implement comprehensive health checks:

```python
from fastapi import FastAPI, status
from sqlalchemy import text

@app.get("/health", status_code=status.HTTP_200_OK)
async def health_check():
    return {"status": "healthy"}

@app.get("/health/ready")
async def readiness_check(db: AsyncSession = Depends(get_db)):
    try:
        # Check database connectivity
        await db.execute(text("SELECT 1"))
        
        # Check Redis if used
        if settings.redis_url:
            # await redis_client.ping()
            pass
        
        return {
            "status": "ready",
            "database": "connected",
            "redis": "connected" if settings.redis_url else "not configured"
        }
    except Exception as e:
        logger.error("readiness_check_failed", extra={"error": str(e)})
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Service not ready"
        )
```

Health checks enable load balancers and orchestrators to route traffic appropriately.

## Running with Uvicorn

Configure Uvicorn for production:

```python
# run.py
import uvicorn

if __name__ == "__main__":
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        workers=4,
        log_config=None,  # Use custom logging
        access_log=False,
        proxy_headers=True,
        forwarded_allow_ips="*"
    )
```

Run with multiple workers to utilize multiple CPU cores:

```bash
uvicorn main:app --host 0.0.0.0 --port 8000 --workers 4
```

## Docker Deployment

Create an optimized Dockerfile:

```dockerfile
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY . .

# Create non-root user
RUN useradd -m -u 1000 appuser && chown -R appuser:appuser /app
USER appuser

# Expose port
EXPOSE 8000

# Run application
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
```

Build and run the container:

```bash
docker build -t my-fastapi-app .
docker run -p 8000:8000 --env-file .env my-fastapi-app
```

## Docker Compose for Local Development

Create a `docker-compose.yml` for the full stack:

```yaml
version: '3.8'

services:
  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql+asyncpg://user:password@db:5432/myapp
      REDIS_URL: redis://redis:6379/0
    depends_on:
      - db
      - redis
    volumes:
      - .:/app
    command: uvicorn main:app --host 0.0.0.0 --reload

  db:
    image: postgres:15
    environment:
      POSTGRES_USER: user
      POSTGRES_PASSWORD: password
      POSTGRES_DB: myapp
    volumes:
      - postgres_data:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

volumes:
  postgres_data:
```

Start the stack with:

```bash
docker-compose up -d
```

## Kubernetes Deployment

Deploy to Kubernetes with proper resource limits:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fastapi-app
spec:
  replicas: 3
  selector:
    matchLabels:
      app: fastapi-app
  template:
    metadata:
      labels:
        app: fastapi-app
    spec:
      containers:
      - name: api
        image: my-fastapi-app:latest
        ports:
        - containerPort: 8000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: app-secrets
              key: database-url
        resources:
          requests:
            memory: "256Mi"
            cpu: "250m"
          limits:
            memory: "512Mi"
            cpu: "500m"
        livenessProbe:
          httpGet:
            path: /health
            port: 8000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 8000
          initialDelaySeconds: 5
          periodSeconds: 5
---
apiVersion: v1
kind: Service
metadata:
  name: fastapi-service
spec:
  type: LoadBalancer
  selector:
    app: fastapi-app
  ports:
  - port: 80
    targetPort: 8000
```

## Blue-Green Deployment

Implement zero-downtime deployments:

```yaml
# kubernetes/blue-green-deployment.yaml
apiVersion: v1
kind: Service
metadata:
  name: fastapi-service
spec:
  selector:
    app: fastapi-app
    version: blue
  ports:
  - port: 80
    targetPort: 8000
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fastapi-blue
spec:
  replicas: 3
  selector:
    matchLabels:
      app: fastapi-app
      version: blue
  template:
    metadata:
      labels:
        app: fastapi-app
        version: blue
    spec:
      containers:
      - name: api
        image: my-fastapi-app:v1.0.0
        ports:
        - containerPort: 8000
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: fastapi-green
spec:
  replicas: 3
  selector:
    matchLabels:
      app: fastapi-app
      version: green
  template:
    metadata:
      labels:
        app: fastapi-app
        version: green
    spec:
      containers:
      - name: api
        image: my-fastapi-app:v1.1.0
        ports:
        - containerPort: 8000
```

Switch between versions by updating the service selector from `blue` to `green`.

## CI/CD Pipeline

Complete GitHub Actions workflow:

```yaml
# .github/workflows/deploy.yml
name: Deploy FastAPI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    
    services:
      postgres:
        image: postgres:15
        env:
          POSTGRES_PASSWORD: postgres
          POSTGRES_DB: test_db
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 5432:5432
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Set up Python
      uses: actions/setup-python@v4
      with:
        python-version: '3.11'
    
    - name: Install dependencies
      run: |
        pip install -r requirements.txt
        pip install pytest pytest-asyncio pytest-cov
    
    - name: Run tests
      env:
        DATABASE_URL: postgresql+asyncpg://postgres:postgres@localhost:5432/test_db
      run: |
        pytest --cov=app --cov-report=xml
    
    - name: Upload coverage
      uses: codecov/codecov-action@v3
  
  build:
    needs: test
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Set up Docker Buildx
      uses: docker/setup-buildx-action@v2
    
    - name: Login to Container Registry
      uses: docker/login-action@v2
      with:
        registry: ghcr.io
        username: ${{ github.actor }}
        password: ${{ secrets.GITHUB_TOKEN }}
    
    - name: Build and push
      uses: docker/build-push-action@v4
      with:
        context: .
        push: true
        tags: ghcr.io/${{ github.repository }}:latest
  
  deploy:
    needs: build
    runs-on: ubuntu-latest
    if: github.ref == 'refs/heads/main'
    
    steps:
    - name: Deploy to Kubernetes
      run: |
        kubectl set image deployment/fastapi-app \
          api=ghcr.io/${{ github.repository }}:latest
        kubectl rollout status deployment/fastapi-app
```

Automated pipelines ensure code quality and streamline deployments.

## Monitoring with Prometheus and Grafana

Complete monitoring setup:

```python
# monitoring/metrics.py
from prometheus_client import Counter, Histogram, Gauge
import time

request_count = Counter(
    'http_requests_total',
    'Total HTTP requests',
    ['method', 'endpoint', 'status']
)

request_duration = Histogram(
    'http_request_duration_seconds',
    'HTTP request duration',
    ['method', 'endpoint']
)

active_connections = Gauge(
    'active_connections',
    'Number of active connections'
)

db_query_duration = Histogram(
    'db_query_duration_seconds',
    'Database query duration',
    ['query_type']
)

@app.middleware("http")
async def metrics_middleware(request: Request, call_next):
    active_connections.inc()
    
    start_time = time.time()
    response = await call_next(request)
    duration = time.time() - start_time
    
    request_count.labels(
        method=request.method,
        endpoint=request.url.path,
        status=response.status_code
    ).inc()
    
    request_duration.labels(
        method=request.method,
        endpoint=request.url.path
    ).observe(duration)
    
    active_connections.dec()
    
    return response
```

```yaml
# monitoring/grafana-dashboard.json
{
  "dashboard": {
    "title": "FastAPI Metrics",
    "panels": [
      {
        "title": "Request Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total[5m])"
          }
        ]
      },
      {
        "title": "Request Duration (p95)",
        "targets": [
          {
            "expr": "histogram_quantile(0.95, http_request_duration_seconds_bucket)"
          }
        ]
      },
      {
        "title": "Error Rate",
        "targets": [
          {
            "expr": "rate(http_requests_total{status=~\"5..\"}[5m])"
          }
        ]
      }
    ]
  }
}
```

Comprehensive monitoring enables proactive issue detection and performance optimization.

## Performance Optimization

Implement caching for frequently accessed data:

```python
from functools import lru_cache
import redis.asyncio as redis
import json
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from app.crud import ItemCRUD

redis_client = None

@app.on_event("startup")
async def startup():
    global redis_client
    if settings.redis_url:
        redis_client = await redis.from_url(settings.redis_url)

@app.on_event("shutdown")
async def shutdown():
    if redis_client:
        await redis_client.close()

@app.get("/items/{item_id}")
async def get_item(item_id: int, db: AsyncSession = Depends(get_db)):
    # Try cache first
    if redis_client:
        cached = await redis_client.get(f"item:{item_id}")
        if cached:
            return json.loads(cached)
    
    # Fetch from database
    item = await ItemCRUD.get(db, item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    
    # Cache result
    if redis_client:
        await redis_client.setex(
            f"item:{item_id}",
            3600,  # 1 hour
            json.dumps(item.dict())
        )
    
    return item
```

Caching reduces database load and improves response times significantly.

## Rate Limiting

Protect your API from abuse:

```python
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

limiter = Limiter(key_func=get_remote_address, default_limits=["100/minute"])
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

@app.get("/api/data")
@limiter.limit("10/minute")
async def get_data(request: Request):
    return {"data": "limited endpoint"}
```

## Building TaskFlow: Production Deployment

Let's deploy TaskFlow to production with Docker, proper configuration, and monitoring.

### Dockerfile for TaskFlow

```dockerfile
# Dockerfile
FROM python:3.11-slim

WORKDIR /app

# Install system dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    postgresql-client \
    && rm -rf /var/lib/apt/lists/*

# Copy requirements
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application
COPY . .

# Create non-root user
RUN useradd -m -u 1000 appuser && chown -R appuser:appuser /app
USER appuser

# Expose port
EXPOSE 8000

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD python -c "import requests; requests.get('http://localhost:8000/health')"

# Run application
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
```

### Docker Compose

```yaml
# docker-compose.yml
version: '3.8'

services:
  db:
    image: postgres:15-alpine
    environment:
      POSTGRES_USER: taskflow
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: taskflow
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U taskflow"]
      interval: 10s
      timeout: 5s
      retries: 5

  redis:
    image: redis:7-alpine
    volumes:
      - redis_data:/data
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 10s
      timeout: 5s
      retries: 5

  api:
    build: .
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql+asyncpg://taskflow:${DB_PASSWORD}@db:5432/taskflow
      REDIS_URL: redis://redis:6379
      SECRET_KEY: ${SECRET_KEY}
      DEBUG: "false"
    depends_on:
      db:
        condition: service_healthy
      redis:
        condition: service_healthy
    restart: unless-stopped

volumes:
  postgres_data:
  redis_data:
```

### Production Configuration

```python
# app/config.py (updated)
from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    # Application
    app_name: str = "TaskFlow API"
    debug: bool = False
    secret_key: str
    algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    
    # Database
    database_url: str
    db_pool_size: int = 20
    db_max_overflow: int = 10
    
    # Redis
    redis_url: str = "redis://localhost:6379"
    
    # CORS
    cors_origins: list[str] = []
    
    # Email (for notifications)
    smtp_host: Optional[str] = None
    smtp_port: int = 587
    smtp_user: Optional[str] = None
    smtp_password: Optional[str] = None
    
    # Frontend
    frontend_url: str = "https://taskflow.example.com"
    
    class Config:
        env_file = ".env"
        case_sensitive = False

@lru_cache()
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
```

### Production Startup

```python
# app/main.py (updated)
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings
from app.core.database import init_db
import logging

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s"
)

app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if settings.debug else None,
    redoc_url="/redoc" if settings.debug else None
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.on_event("startup")
async def startup():
    """Initialize database on startup"""
    await init_db()
    logging.info("TaskFlow API started")

@app.on_event("shutdown")
async def shutdown():
    """Cleanup on shutdown"""
    logging.info("TaskFlow API shutting down")

@app.get("/health")
async def health_check():
    """Health check endpoint"""
    return {
        "status": "healthy",
        "service": "taskflow-api",
        "version": "1.0.0"
    }
```

### Deployment Script

```bash
#!/bin/bash
# deploy.sh

set -e

echo "Building Docker image..."
docker build -t taskflow-api:latest .

echo "Stopping existing containers..."
docker-compose down

echo "Starting services..."
docker-compose up -d

echo "Waiting for services to be healthy..."
sleep 10

echo "Running migrations..."
docker-compose exec api alembic upgrade head

echo "Deployment complete!"
echo "API available at http://localhost:8000"
```

### Environment Variables

```bash
# .env.production
SECRET_KEY=your-secret-key-here
DATABASE_URL=postgresql+asyncpg://user:pass@db:5432/taskflow
REDIS_URL=redis://redis:6379
DEBUG=false
CORS_ORIGINS=["https://taskflow.example.com"]
SMTP_HOST=smtp.example.com
SMTP_USER=noreply@example.com
SMTP_PASSWORD=your-smtp-password
FRONTEND_URL=https://taskflow.example.com
```

This deployment setup provides:
- **Containerized application** with Docker
- **Database and Redis** services
- **Health checks** for monitoring
- **Environment-based configuration**
- **Production-ready settings**
- **Easy deployment** with docker-compose

## What's Next

Congratulations! You've built TaskFlow from scratch, learning FastAPI concepts along the way. The next chapters (11-15) will cover advanced topics:
- Advanced database patterns and migrations
- Caching and performance optimization
- Advanced authentication (OAuth, SSO)
- Task queues and background processing
- Production operations and DevOps

## Conclusion

Deploying FastAPI applications to production requires careful attention to configuration, security, performance, and observability. This chapter covered the essential patterns and tools for running reliable APIs at scale.

FastAPI's modern design, type safety, and performance characteristics make it an excellent choice for building production APIs. Combined with proper testing, documentation, and deployment practices, you can create systems that serve users reliably while remaining maintainable and enjoyable to develop.

The patterns and practices in this book provide a foundation for building sophisticated APIs. As you apply these concepts to real projects, you'll discover additional nuances and develop your own preferred patterns. The FastAPI ecosystem continues to evolve, but the core principles of type safety, dependency injection, and async programming remain constant guides toward better software.
