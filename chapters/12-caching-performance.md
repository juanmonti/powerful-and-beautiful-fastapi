# Chapter 12: Caching and Performance Optimization

## Why Caching Matters

Caching is one of the most effective ways to improve application performance. By storing frequently accessed data in fast, in-memory storage, you can dramatically reduce database load and response times. FastAPI applications benefit significantly from strategic caching, especially for read-heavy workloads.

Redis is the industry standard for caching in Python applications. It provides fast, distributed caching with support for various data structures, expiration policies, and pub/sub messaging. This chapter explores comprehensive caching strategies for FastAPI applications.

## Setting Up Redis

Install Redis and the Python client:

```bash
pip install redis[hiredis] aioredis
```

Configure Redis connection:

```python
# app/core/cache.py
import redis.asyncio as redis
from app.config import settings
from typing import Optional
import json
import pickle

class CacheService:
    """Redis cache service"""
    
    def __init__(self):
        self.redis_client: Optional[redis.Redis] = None
    
    async def connect(self):
        """Connect to Redis"""
        self.redis_client = await redis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True
        )
    
    async def disconnect(self):
        """Disconnect from Redis"""
        if self.redis_client:
            await self.redis_client.close()
    
    async def get(self, key: str) -> Optional[str]:
        """Get value from cache"""
        if not self.redis_client:
            return None
        return await self.redis_client.get(key)
    
    async def set(
        self,
        key: str,
        value: str,
        expire: int = 3600
    ) -> bool:
        """Set value in cache with expiration"""
        if not self.redis_client:
            return False
        return await self.redis_client.setex(key, expire, value)
    
    async def delete(self, key: str) -> bool:
        """Delete key from cache"""
        if not self.redis_client:
            return False
        return await self.redis_client.delete(key)
    
    async def exists(self, key: str) -> bool:
        """Check if key exists"""
        if not self.redis_client:
            return False
        return await self.redis_client.exists(key) > 0

cache_service = CacheService()
```

## Basic Caching Patterns

### Simple Key-Value Caching

```python
from fastapi import Depends
from app.core.cache import cache_service
import json

async def get_cached_user(user_id: int) -> Optional[dict]:
    """Get user from cache or database"""
    cache_key = f"user:{user_id}"
    
    # Try cache first
    cached = await cache_service.get(cache_key)
    if cached:
        return json.loads(cached)
    
    # Fetch from database
    user = await UserCRUD.get(db, user_id)
    if not user:
        return None
    
    # Cache the result
    user_dict = {
        "id": user.id,
        "username": user.username,
        "email": user.email
    }
    await cache_service.set(cache_key, json.dumps(user_dict), expire=3600)
    
    return user_dict
```

### Cache-Aside Pattern

The cache-aside pattern is the most common caching strategy:

```python
async def get_project_with_cache(
    project_id: int,
    db: AsyncSession = Depends(get_db)
) -> Optional[Project]:
    """Get project with cache-aside pattern"""
    cache_key = f"project:{project_id}"
    
    # Check cache
    cached = await cache_service.get(cache_key)
    if cached:
        return Project.parse_raw(cached)
    
    # Fetch from database
    project = await ProjectCRUD.get(db, project_id)
    if not project:
        return None
    
    # Store in cache
    await cache_service.set(
        cache_key,
        project.json(),
        expire=1800  # 30 minutes
    )
    
    return project
```

### Cache Invalidation

Proper cache invalidation is crucial:

```python
async def update_project(
    project_id: int,
    project_data: ProjectUpdate,
    db: AsyncSession = Depends(get_db)
) -> Project:
    """Update project and invalidate cache"""
    project = await ProjectCRUD.update(db, project_id, project_data)
    
    # Invalidate cache
    cache_key = f"project:{project_id}"
    await cache_service.delete(cache_key)
    
    # Also invalidate related caches
    await cache_service.delete(f"project:{project_id}:tasks")
    await cache_service.delete(f"project:{project_id}:members")
    
    return project
```

## Advanced Caching Strategies

### Cache Tags for Related Data

```python
async def invalidate_project_caches(project_id: int):
    """Invalidate all caches related to a project"""
    pattern = f"project:{project_id}:*"
    
    # Get all keys matching pattern
    keys = await cache_service.redis_client.keys(pattern)
    if keys:
        await cache_service.redis_client.delete(*keys)
    
    # Also delete main project cache
    await cache_service.delete(f"project:{project_id}")
```

### Two-Level Caching

Combine in-memory and Redis caching:

```python
from functools import lru_cache
from typing import Optional

# In-memory cache (first level)
@lru_cache(maxsize=100)
def get_cached_config(key: str) -> Optional[str]:
    """In-memory cache for frequently accessed config"""
    return None  # Will be populated from Redis

async def get_config(key: str) -> Optional[str]:
    """Two-level cache: memory -> Redis -> database"""
    # Level 1: In-memory
    cached = get_cached_config(key)
    if cached:
        return cached
    
    # Level 2: Redis
    cached = await cache_service.get(f"config:{key}")
    if cached:
        get_cached_config.cache_clear()  # Update memory cache
        return cached
    
    # Level 3: Database
    config = await ConfigCRUD.get(key)
    if config:
        value = config.value
        await cache_service.set(f"config:{key}", value, expire=3600)
        return value
    
    return None
```

### Cache Warming

Pre-populate cache with frequently accessed data:

```python
async def warm_cache():
    """Warm cache with frequently accessed data"""
    # Get most active projects
    active_projects = await ProjectCRUD.get_active_projects(limit=100)
    
    for project in active_projects:
        cache_key = f"project:{project.id}"
        await cache_service.set(
            cache_key,
            project.json(),
            expire=3600
        )
        
        # Also cache project tasks
        tasks = await TaskCRUD.get_project_tasks(project.id)
        tasks_key = f"project:{project.id}:tasks"
        await cache_service.set(
            tasks_key,
            json.dumps([task.dict() for task in tasks]),
            expire=1800
        )
```

## Session Management with Redis

Store user sessions in Redis:

```python
# app/core/session.py
import secrets
from datetime import timedelta

class SessionManager:
    """Manage user sessions in Redis"""
    
    @staticmethod
    async def create_session(
        user_id: int,
        expire_minutes: int = 30
    ) -> str:
        """Create a new session"""
        session_id = secrets.token_urlsafe(32)
        session_key = f"session:{session_id}"
        
        session_data = {
            "user_id": user_id,
            "created_at": datetime.utcnow().isoformat()
        }
        
        await cache_service.set(
            session_key,
            json.dumps(session_data),
            expire=expire_minutes * 60
        )
        
        return session_id
    
    @staticmethod
    async def get_session(session_id: str) -> Optional[dict]:
        """Get session data"""
        session_key = f"session:{session_id}"
        cached = await cache_service.get(session_key)
        if cached:
            return json.loads(cached)
        return None
    
    @staticmethod
    async def delete_session(session_id: str):
        """Delete session"""
        session_key = f"session:{session_id}"
        await cache_service.delete(session_key)
```

## Rate Limiting with Redis

Implement rate limiting using Redis:

```python
# app/core/rate_limit.py
from app.core.cache import cache_service
from fastapi import Request, HTTPException, status
from typing import Callable

async def rate_limit(
    request: Request,
    key_func: Callable[[Request], str],
    limit: int = 100,
    window: int = 60
) -> bool:
    """Rate limiting using Redis"""
    key = f"rate_limit:{key_func(request)}"
    
    current = await cache_service.redis_client.incr(key)
    
    if current == 1:
        await cache_service.redis_client.expire(key, window)
    
    if current > limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded"
        )
    
    return True

# Usage
def get_client_ip(request: Request) -> str:
    return request.client.host

@router.get("/api/data")
async def get_data(
    request: Request,
    _: None = Depends(lambda: rate_limit(request, get_client_ip, limit=10))
):
    return {"data": "limited"}
```

## Query Result Caching

Cache expensive database queries:

```python
from functools import wraps
import hashlib

def cache_query_result(expire: int = 300):
    """Decorator to cache query results"""
    def decorator(func):
        @wraps(func)
        async def wrapper(*args, **kwargs):
            # Create cache key from function name and arguments
            cache_key = f"query:{func.__name__}:{hash(str(args) + str(kwargs))}"
            
            # Check cache
            cached = await cache_service.get(cache_key)
            if cached:
                return json.loads(cached)
            
            # Execute query
            result = await func(*args, **kwargs)
            
            # Cache result
            await cache_service.set(
                cache_key,
                json.dumps(result, default=str),
                expire=expire
            )
            
            return result
        return wrapper
    return decorator

# Usage
@cache_query_result(expire=600)
async def get_project_statistics(project_id: int):
    """Get project statistics (cached for 10 minutes)"""
    # Expensive query here
    return await ProjectCRUD.get_statistics(project_id)
```

## Building TaskFlow: Comprehensive Caching

Let's implement comprehensive caching for TaskFlow.

### Cache Service for TaskFlow

```python
# app/core/cache.py (TaskFlow implementation)
import redis.asyncio as redis
from app.config import settings
from typing import Optional, Any
import json
from datetime import timedelta

class TaskFlowCache:
    """Cache service for TaskFlow"""
    
    def __init__(self):
        self.client: Optional[redis.Redis] = None
    
    async def connect(self):
        """Connect to Redis"""
        self.client = await redis.from_url(
            settings.redis_url,
            encoding="utf-8",
            decode_responses=True
        )
    
    async def get_project(self, project_id: int) -> Optional[dict]:
        """Get cached project"""
        key = f"project:{project_id}"
        cached = await self.client.get(key)
        return json.loads(cached) if cached else None
    
    async def set_project(self, project: Project, expire: int = 1800):
        """Cache project"""
        key = f"project:{project_id}"
        await self.client.setex(
            key,
            expire,
            json.dumps(project.dict(), default=str)
        )
    
    async def get_user_tasks(self, user_id: int) -> Optional[list]:
        """Get cached user tasks"""
        key = f"user:{user_id}:tasks"
        cached = await self.client.get(key)
        return json.loads(cached) if cached else None
    
    async def invalidate_project(self, project_id: int):
        """Invalidate all project-related caches"""
        patterns = [
            f"project:{project_id}",
            f"project:{project_id}:tasks",
            f"project:{project_id}:members",
            f"project:{project_id}:stats"
        ]
        
        for pattern in patterns:
            await self.client.delete(pattern)
        
        # Also invalidate user task caches for project members
        # (implementation depends on your structure)

taskflow_cache = TaskFlowCache()
```

### Cached Endpoints

```python
# app/api/routes/projects.py (with caching)
from app.core.cache import taskflow_cache

@router.get("/projects/{project_id}", response_model=ProjectDetail)
async def get_project(
    project_id: int,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Get project with caching"""
    # Check cache
    cached = await taskflow_cache.get_project(project_id)
    if cached:
        return ProjectDetail(**cached)
    
    # Fetch from database
    project = await ProjectCRUD.get(db, project_id)
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
    
    # Cache the result
    project_dict = project.dict()
    await taskflow_cache.set_project(project_dict)
    
    return ProjectDetail(**project_dict)

@router.patch("/projects/{project_id}", response_model=ProjectResponse)
async def update_project(
    project_id: int,
    project_data: ProjectUpdate,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    """Update project and invalidate cache"""
    project = await ProjectCRUD.update(db, project_id, project_data)
    
    # Invalidate cache
    await taskflow_cache.invalidate_project(project_id)
    
    return project
```

### Session Management

```python
# app/core/session.py (TaskFlow)
class TaskFlowSession:
    """Session management for TaskFlow"""
    
    @staticmethod
    async def create_user_session(user_id: int) -> str:
        """Create user session"""
        session_id = secrets.token_urlsafe(32)
        session_data = {
            "user_id": user_id,
            "created_at": datetime.utcnow().isoformat(),
            "last_activity": datetime.utcnow().isoformat()
        }
        
        await taskflow_cache.client.setex(
            f"session:{session_id}",
            1800,  # 30 minutes
            json.dumps(session_data)
        )
        
        return session_id
    
    @staticmethod
    async def refresh_session(session_id: str):
        """Refresh session expiration"""
        await taskflow_cache.client.expire(f"session:{session_id}", 1800)
```

### Rate Limiting for TaskFlow

```python
# app/core/rate_limit.py (TaskFlow)
async def taskflow_rate_limit(
    request: Request,
    user_id: int,
    limit: int = 100,
    window: int = 60
):
    """Rate limiting per user"""
    key = f"rate_limit:user:{user_id}"
    
    current = await taskflow_cache.client.incr(key)
    if current == 1:
        await taskflow_cache.client.expire(key, window)
    
    if current > limit:
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded: {limit} requests per {window} seconds"
        )
```

## Performance Monitoring

Monitor cache performance:

```python
# app/core/cache_monitoring.py
class CacheMetrics:
    """Track cache performance"""
    
    @staticmethod
    async def get_hit_rate() -> float:
        """Calculate cache hit rate"""
        hits = await taskflow_cache.client.get("cache:hits") or 0
        misses = await taskflow_cache.client.get("cache:misses") or 0
        total = hits + misses
        
        if total == 0:
            return 0.0
        
        return float(hits) / float(total)
    
    @staticmethod
    async def record_hit():
        """Record cache hit"""
        await taskflow_cache.client.incr("cache:hits")
    
    @staticmethod
    async def record_miss():
        """Record cache miss"""
        await taskflow_cache.client.incr("cache:misses")
```

## CDN Integration

For static assets and API responses:

```python
# app/core/cdn.py
from fastapi import Response
from fastapi.responses import JSONResponse

def add_cache_headers(response: Response, max_age: int = 3600):
    """Add cache control headers"""
    response.headers["Cache-Control"] = f"public, max-age={max_age}"
    response.headers["ETag"] = generate_etag(response.body)
    return response

@router.get("/projects/{project_id}")
async def get_project_cached(project_id: int):
    """Get project with CDN caching"""
    project = await get_project(project_id)
    response = JSONResponse(content=project.dict())
    return add_cache_headers(response, max_age=1800)
```

Strategic caching dramatically improves application performance. Combined with proper invalidation strategies, it ensures users always see fresh data while maintaining fast response times. The next chapter explores advanced authentication patterns including OAuth and SSO.

