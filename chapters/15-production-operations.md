# Chapter 15: Production Operations and DevOps

## Production Readiness

Moving from development to production requires careful planning and execution. Production applications must handle scale, remain secure, recover from failures, and provide observability. This chapter covers essential production operations: Kubernetes deployment, CI/CD pipelines, monitoring, scaling strategies, and disaster recovery.

## Kubernetes Deployment

### Dockerfile Optimization

Create a production-optimized Dockerfile:

```dockerfile
# Dockerfile
FROM python:3.11-slim as builder

WORKDIR /app

# Install build dependencies
RUN apt-get update && apt-get install -y \
    gcc \
    g++ \
    && rm -rf /var/lib/apt/lists/*

# Copy and install dependencies
COPY requirements.txt .
RUN pip install --user --no-cache-dir -r requirements.txt

# Production stage
FROM python:3.11-slim

WORKDIR /app

# Copy dependencies from builder
COPY --from=builder /root/.local /root/.local

# Copy application
COPY . .

# Create non-root user
RUN useradd -m -u 1000 appuser && \
    chown -R appuser:appuser /app

USER appuser

# Make sure scripts in .local are usable
ENV PATH=/root/.local/bin:$PATH

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD python -c "import requests; requests.get('http://localhost:8000/health')"

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "4"]
```

### Kubernetes Manifests

Create Kubernetes deployment:

```yaml
# k8s/deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: taskflow-api
  labels:
    app: taskflow-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: taskflow-api
  template:
    metadata:
      labels:
        app: taskflow-api
    spec:
      containers:
      - name: api
        image: taskflow-api:latest
        ports:
        - containerPort: 8000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: taskflow-secrets
              key: database-url
        - name: REDIS_URL
          valueFrom:
            secretKeyRef:
              name: taskflow-secrets
              key: redis-url
        - name: SECRET_KEY
          valueFrom:
            secretKeyRef:
              name: taskflow-secrets
              key: secret-key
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
            path: /health
            port: 8000
          initialDelaySeconds: 5
          periodSeconds: 5
```

Service definition:

```yaml
# k8s/service.yaml
apiVersion: v1
kind: Service
metadata:
  name: taskflow-api-service
spec:
  selector:
    app: taskflow-api
  ports:
  - protocol: TCP
    port: 80
    targetPort: 8000
  type: LoadBalancer
```

Ingress for external access:

```yaml
# k8s/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: taskflow-ingress
  annotations:
    cert-manager.io/cluster-issuer: "letsencrypt-prod"
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
spec:
  ingressClassName: nginx
  tls:
  - hosts:
    - api.taskflow.example.com
    secretName: taskflow-tls
  rules:
  - host: api.taskflow.example.com
    http:
      paths:
      - path: /
        pathType: Prefix
        backend:
          service:
            name: taskflow-api-service
            port:
              number: 80
```

### ConfigMap and Secrets

```yaml
# k8s/configmap.yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: taskflow-config
data:
  APP_NAME: "TaskFlow API"
  DEBUG: "false"
  LOG_LEVEL: "INFO"
  CORS_ORIGINS: '["https://taskflow.example.com"]'
```

```yaml
# k8s/secrets.yaml (apply with kubectl, don't commit)
apiVersion: v1
kind: Secret
metadata:
  name: taskflow-secrets
type: Opaque
stringData:
  database-url: "postgresql+asyncpg://user:pass@db:5432/taskflow"
  redis-url: "redis://redis:6379"
  secret-key: "your-secret-key-here"
  google-client-id: "your-google-client-id"
  google-client-secret: "your-google-client-secret"
```

## CI/CD Pipelines

### GitHub Actions

```yaml
# .github/workflows/deploy.yml
name: Deploy to Production

on:
  push:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v3
    - name: Set up Python
      uses: actions/setup-python@v4
      with:
        python-version: '3.11'
    - name: Install dependencies
      run: |
        pip install -r requirements.txt
        pip install pytest pytest-asyncio
    - name: Run tests
      run: pytest --cov=app --cov-report=xml
    - name: Upload coverage
      uses: codecov/codecov-action@v3

  build:
    needs: test
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v3
    - name: Build Docker image
      run: |
        docker build -t taskflow-api:${{ github.sha }} .
        docker tag taskflow-api:${{ github.sha }} taskflow-api:latest
    
    - name: Push to registry
      run: |
        echo "${{ secrets.DOCKER_PASSWORD }}" | docker login -u "${{ secrets.DOCKER_USERNAME }}" --password-stdin
        docker push taskflow-api:${{ github.sha }}
        docker push taskflow-api:latest

  deploy:
    needs: build
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v3
    - name: Configure kubectl
      uses: azure/setup-kubectl@v3
    - name: Deploy to Kubernetes
      run: |
        kubectl set image deployment/taskflow-api api=taskflow-api:${{ github.sha }}
        kubectl rollout status deployment/taskflow-api
      env:
        KUBECONFIG: ${{ secrets.KUBECONFIG }}
```

### GitLab CI

```yaml
# .gitlab-ci.yml
stages:
  - test
  - build
  - deploy

test:
  stage: test
  image: python:3.11
  script:
    - pip install -r requirements.txt
    - pip install pytest pytest-asyncio
    - pytest --cov=app

build:
  stage: build
  image: docker:latest
  services:
    - docker:dind
  script:
    - docker build -t $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA .
    - docker push $CI_REGISTRY_IMAGE:$CI_COMMIT_SHA

deploy:
  stage: deploy
  image: bitnami/kubectl:latest
  script:
    - kubectl set image deployment/taskflow-api api=$CI_REGISTRY_IMAGE:$CI_COMMIT_SHA
    - kubectl rollout status deployment/taskflow-api
  only:
    - main
```

## Monitoring and Observability

### Prometheus Metrics

```python
# app/core/metrics.py
from prometheus_client import Counter, Histogram, Gauge
from prometheus_fastapi_instrumentator import Instrumentator

# Define metrics
http_requests_total = Counter(
    'http_requests_total',
    'Total HTTP requests',
    ['method', 'endpoint', 'status']
)

http_request_duration = Histogram(
    'http_request_duration_seconds',
    'HTTP request duration',
    ['method', 'endpoint']
)

active_connections = Gauge(
    'active_connections',
    'Active database connections'
)

# Instrument FastAPI app
instrumentator = Instrumentator()
instrumentator.instrument(app).expose(app)
```

### Structured Logging

```python
# app/core/logging.py
import logging
import sys
from pythonjsonlogger import jsonlogger

def setup_logging():
    logger = logging.getLogger()
    logger.setLevel(logging.INFO)
    
    handler = logging.StreamHandler(sys.stdout)
    formatter = jsonlogger.JsonFormatter(
        "%(asctime)s %(name)s %(levelname)s %(message)s",
        rename_fields={"asctime": "timestamp", "levelname": "level"}
    )
    handler.setFormatter(formatter)
    logger.addHandler(handler)
    
    return logger

logger = setup_logging()

# Usage
logger.info("User logged in", extra={"user_id": user_id, "ip": request.client.host})
```

### Error Tracking with Sentry

```python
# app/core/sentry.py
import sentry_sdk
from sentry_sdk.integrations.fastapi import FastApiIntegration
from sentry_sdk.integrations.sqlalchemy import SqlalchemyIntegration
from app.config import settings

if settings.sentry_dsn:
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        integrations=[
            FastApiIntegration(),
            SqlalchemyIntegration(),
        ],
        traces_sample_rate=0.1,
        environment=settings.environment,
    )
```

## Health Checks and Readiness Probes

```python
# app/api/routes/health.py
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.cache import cache_service
from sqlalchemy import text

router = APIRouter(tags=["health"])

@router.get("/health")
async def health_check():
    """Basic health check"""
    return {"status": "healthy"}

@router.get("/health/live")
async def liveness_probe():
    """Kubernetes liveness probe"""
    return {"status": "alive"}

@router.get("/health/ready")
async def readiness_probe(db: AsyncSession = Depends(get_db)):
    """Kubernetes readiness probe"""
    checks = {
        "database": False,
        "redis": False
    }
    
    # Check database
    try:
        await db.execute(text("SELECT 1"))
        checks["database"] = True
    except Exception:
        pass
    
    # Check Redis
    try:
        await cache_service.client.ping()
        checks["redis"] = True
    except Exception:
        pass
    
    if all(checks.values()):
        return {"status": "ready", "checks": checks}
    else:
        return {"status": "not ready", "checks": checks}, 503
```

## Scaling Strategies

### Horizontal Scaling

```yaml
# k8s/hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: taskflow-api-hpa
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: taskflow-api
  minReplicas: 3
  maxReplicas: 10
  metrics:
  - type: Resource
    resource:
      name: cpu
      target:
        type: Utilization
        averageUtilization: 70
  - type: Resource
    resource:
      name: memory
      target:
        type: Utilization
        averageUtilization: 80
```

### Database Connection Pooling

```python
# app/core/database.py (production config)
engine = create_async_engine(
    settings.database_url,
    pool_size=20,  # Base pool size
    max_overflow=10,  # Additional connections
    pool_pre_ping=True,  # Verify connections
    pool_recycle=3600,  # Recycle after 1 hour
)
```

## Blue-Green Deployment

```yaml
# k8s/blue-green-deployment.sh
#!/bin/bash

# Deploy green version
kubectl apply -f k8s/deployment-green.yaml

# Wait for green to be ready
kubectl rollout status deployment/taskflow-api-green

# Switch traffic to green
kubectl patch service taskflow-api-service -p '{"spec":{"selector":{"version":"green"}}}'

# Wait and verify
sleep 30

# Remove blue version
kubectl delete deployment taskflow-api-blue
```

## Disaster Recovery

### Database Backups

```python
# app/scripts/backup.py
import subprocess
from datetime import datetime
from app.config import settings

def backup_database():
    """Backup PostgreSQL database"""
    timestamp = datetime.utcnow().strftime("%Y%m%d_%H%M%S")
    backup_file = f"/backups/taskflow_{timestamp}.sql"
    
    subprocess.run([
        "pg_dump",
        settings.database_url,
        "-f", backup_file,
        "--format=custom"
    ])
    
    # Upload to S3 or cloud storage
    upload_to_s3(backup_file)
    
    return backup_file
```

### Automated Backups

```yaml
# k8s/cronjob-backup.yaml
apiVersion: batch/v1
kind: CronJob
metadata:
  name: database-backup
spec:
  schedule: "0 2 * * *"  # Daily at 2 AM
  jobTemplate:
    spec:
      template:
        spec:
          containers:
          - name: backup
            image: postgres:15
            command:
            - /bin/sh
            - -c
            - pg_dump $DATABASE_URL > /backups/backup-$(date +%Y%m%d).sql
            env:
            - name: DATABASE_URL
              valueFrom:
                secretKeyRef:
                  name: taskflow-secrets
                  key: database-url
          restartPolicy: OnFailure
```

## Building TaskFlow: Production Deployment

Complete production setup for TaskFlow.

### Kubernetes Deployment

```yaml
# k8s/taskflow-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: taskflow-api
spec:
  replicas: 3
  selector:
    matchLabels:
      app: taskflow-api
  template:
    metadata:
      labels:
        app: taskflow-api
    spec:
      containers:
      - name: api
        image: taskflow-api:latest
        ports:
        - containerPort: 8000
        envFrom:
        - configMapRef:
            name: taskflow-config
        - secretRef:
            name: taskflow-secrets
        resources:
          requests:
            memory: "512Mi"
            cpu: "500m"
          limits:
            memory: "1Gi"
            cpu: "1000m"
        livenessProbe:
          httpGet:
            path: /health/live
            port: 8000
          initialDelaySeconds: 30
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /health/ready
            port: 8000
          initialDelaySeconds: 5
          periodSeconds: 5
```

### CI/CD for TaskFlow

```yaml
# .github/workflows/taskflow-deploy.yml
name: Deploy TaskFlow

on:
  push:
    branches: [main]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
    - uses: actions/checkout@v3
    - name: Build and push
      run: |
        docker build -t taskflow-api:${{ github.sha }} .
        docker push taskflow-api:${{ github.sha }}
    - name: Deploy
      run: |
        kubectl set image deployment/taskflow-api api=taskflow-api:${{ github.sha }}
```

### Monitoring Dashboard

```python
# app/core/monitoring.py (TaskFlow)
from prometheus_client import Counter, Histogram

task_created_total = Counter('task_created_total', 'Total tasks created')
project_created_total = Counter('project_created_total', 'Total projects created')
api_request_duration = Histogram('api_request_duration_seconds', 'API request duration')

# Use in routes
@router.post("/tasks/")
async def create_task(...):
    with api_request_duration.time():
        task = await create_task(...)
        task_created_total.inc()
        return task
```

## Conclusion

Production operations require careful attention to deployment, monitoring, scaling, and disaster recovery. The patterns and tools covered in this chapter provide a foundation for running reliable, scalable FastAPI applications.

Throughout this book, we've built TaskFlow from a simple API to a production-ready application. We've covered:

- FastAPI fundamentals and best practices
- Database integration and optimization
- Authentication and security
- Async features and real-time updates
- Testing and documentation
- Caching and performance
- Advanced authentication patterns
- Task queues and background processing
- Production deployment and operations

FastAPI's modern design, type safety, and performance make it an excellent choice for building production APIs. Combined with the patterns and practices in this book, you have everything needed to build sophisticated, scalable applications.

As you continue building with FastAPI, remember that good software is not just about features—it's about maintainability, reliability, and the ability to evolve. The principles of type safety, dependency injection, and async programming will serve you well as you tackle new challenges.

Happy coding, and may your APIs be fast, reliable, and maintainable!

