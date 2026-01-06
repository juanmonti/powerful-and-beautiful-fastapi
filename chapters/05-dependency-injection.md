# Chapter 5: Dependency Injection and Application Architecture

## Understanding Dependency Injection

Dependency injection is a design pattern where components receive their dependencies from external sources rather than creating them internally. In FastAPI, this pattern becomes a powerful tool for organizing code, managing resources, and maintaining testability. The framework's dependency injection system is declarative, type-safe, and integrates seamlessly with its path operation functions.

At its core, dependency injection solves several problems. It eliminates code duplication by centralizing common logic. It improves testability by making dependencies replaceable. It manages resource lifecycles automatically, ensuring database connections close and cleanup happens reliably. And it creates clear architectural boundaries between different layers of your application.

## Basic Dependencies

Let's start with a simple dependency that validates query parameters:

```python
from fastapi import FastAPI, Depends, HTTPException, Query
from typing import Optional

app = FastAPI()

def pagination_params(
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100)
):
    return {"skip": skip, "limit": limit}

@app.get("/items/")
async def get_items(pagination: dict = Depends(pagination_params)):
    return {
        "skip": pagination["skip"],
        "limit": pagination["limit"],
        "items": [f"Item {i}" for i in range(pagination["skip"], pagination["skip"] + pagination["limit"])]
    }

@app.get("/users/")
async def get_users(pagination: dict = Depends(pagination_params)):
    return {
        "skip": pagination["skip"],
        "limit": pagination["limit"],
        "users": [f"User {i}" for i in range(pagination["skip"], pagination["skip"] + pagination["limit"])]
    }
```

The `pagination_params` function encapsulates common pagination logic. Multiple endpoints use it through `Depends()`, eliminating duplication while maintaining type safety and validation.

## Class-Based Dependencies

Classes make excellent dependencies for stateful operations:

```python
from fastapi import FastAPI, Depends, HTTPException
from typing import Optional

app = FastAPI()

class Database:
    def __init__(self):
        self.connection = "Connected to database"
    
    async def get_item(self, item_id: int):
        # Simulate database query
        if item_id < 1:
            return None
        return {"id": item_id, "name": f"Item {item_id}"}

class CurrentUser:
    def __init__(self, token: Optional[str] = Header(None)):
        if not token:
            raise HTTPException(status_code=401, detail="Not authenticated")
        self.token = token
        self.user_id = self._decode_token(token)
    
    def _decode_token(self, token: str) -> int:
        # Simplified token decoding
        try:
            return int(token)
        except ValueError:
            raise HTTPException(status_code=401, detail="Invalid token")

@app.get("/items/{item_id}")
async def get_item(
    item_id: int,
    db: Database = Depends(Database),
    user: CurrentUser = Depends(CurrentUser)
):
    item = await db.get_item(item_id)
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return {"item": item, "requested_by": user.user_id}
```

Class-based dependencies encapsulate related logic and state. Each request gets its own instance, maintaining isolation while sharing the dependency declaration.

## Nested Dependencies

Dependencies can depend on other dependencies, creating powerful composition:

```python
from fastapi import FastAPI, Depends, HTTPException, Header
from typing import Optional

app = FastAPI()

def get_token(authorization: Optional[str] = Header(None)):
    if not authorization:
        raise HTTPException(status_code=401, detail="Missing authorization header")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization scheme")
    return authorization[7:]

def get_current_user(token: str = Depends(get_token)):
    # Simulate user lookup from token
    if token == "invalid":
        raise HTTPException(status_code=401, detail="Invalid token")
    return {"id": 1, "username": "john", "email": "john@example.com"}

def get_admin_user(current_user: dict = Depends(get_current_user)):
    if not current_user.get("is_admin", False):
        current_user["is_admin"] = True  # Simplified for example
    if not current_user["is_admin"]:
        raise HTTPException(status_code=403, detail="Admin access required")
    return current_user

@app.get("/admin/users")
async def admin_get_users(admin: dict = Depends(get_admin_user)):
    return {"message": "Admin users list", "requested_by": admin["username"]}
```

This chain of dependencies builds from token extraction to user lookup to admin verification. Each layer handles one responsibility, making the code testable and maintainable.

## Dependencies with Yield

Dependencies with `yield` manage resources that need cleanup:

```python
from fastapi import FastAPI, Depends
import asyncpg

app = FastAPI()

async def get_db_connection():
    conn = await asyncpg.connect(
        host="localhost",
        database="myapp",
        user="user",
        password="password"
    )
    try:
        yield conn
    finally:
        await conn.close()

@app.get("/users/{user_id}")
async def get_user(
    user_id: int,
    conn: asyncpg.Connection = Depends(get_db_connection)
):
    user = await conn.fetchrow(
        "SELECT * FROM users WHERE id = $1",
        user_id
    )
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return dict(user)
```

FastAPI automatically ensures the code after `yield` runs even if the path operation raises an exception, guaranteeing proper resource cleanup.

## Application-Wide Dependencies

Some dependencies should apply to all routes:

```python
from fastapi import FastAPI, Depends, HTTPException, Header
from typing import Optional

async def verify_api_key(x_api_key: Optional[str] = Header(None)):
    if not x_api_key:
        raise HTTPException(status_code=401, detail="API key required")
    if x_api_key != "secret-key-123":
        raise HTTPException(status_code=401, detail="Invalid API key")
    return x_api_key

app = FastAPI(dependencies=[Depends(verify_api_key)])

@app.get("/items/")
async def get_items():
    return {"items": ["item1", "item2"]}

@app.get("/users/")
async def get_users():
    return {"users": ["user1", "user2"]}
```

All routes now require a valid API key without explicit dependency declarations on each endpoint.

## Sub-Applications and Routers

For larger applications, organize dependencies by domain using routers:

```python
from fastapi import FastAPI, APIRouter, Depends, HTTPException

# Dependency specific to user routes
def get_user_service():
    return {"service": "user_service"}

# Dependency specific to product routes
def get_product_service():
    return {"service": "product_service"}

user_router = APIRouter(
    prefix="/users",
    tags=["users"],
    dependencies=[Depends(get_user_service)]
)

product_router = APIRouter(
    prefix="/products",
    tags=["products"],
    dependencies=[Depends(get_product_service)]
)

@user_router.get("/")
async def list_users(service: dict = Depends(get_user_service)):
    return {"users": [], "service": service["service"]}

@product_router.get("/")
async def list_products(service: dict = Depends(get_product_service)):
    return {"products": [], "service": service["service"]}

app = FastAPI()
app.include_router(user_router)
app.include_router(product_router)
```

Routers create logical groupings with their own dependencies, making large applications more maintainable.

## Caching Dependencies

For expensive operations, cache dependency results:

```python
from fastapi import FastAPI, Depends
from functools import lru_cache

app = FastAPI()

class Settings:
    def __init__(self):
        # Simulate expensive initialization
        self.database_url = "postgresql://localhost/mydb"
        self.api_key = "secret-key"
        self.debug = False

@lru_cache()
def get_settings():
    return Settings()

@app.get("/info")
async def get_info(settings: Settings = Depends(get_settings)):
    return {
        "database": settings.database_url,
        "debug": settings.debug
    }
```

The `lru_cache` decorator ensures `Settings` is instantiated only once, reusing the same instance across requests.

## Overriding Dependencies for Testing

FastAPI's dependency override system makes testing straightforward:

```python
from fastapi import FastAPI, Depends
from fastapi.testclient import TestClient

app = FastAPI()

def get_database():
    return {"db": "production"}

@app.get("/data")
async def get_data(db: dict = Depends(get_database)):
    return {"source": db["db"], "data": [1, 2, 3]}

# Testing code
def override_get_database():
    return {"db": "test"}

app.dependency_overrides[get_database] = override_get_database

client = TestClient(app)
response = client.get("/data")
assert response.json() == {"source": "test", "data": [1, 2, 3]}
```

Override dependencies to inject test doubles, eliminating the need for complex mocking.

## Background Task Dependencies

Dependencies work with background tasks too:

```python
from fastapi import FastAPI, BackgroundTasks, Depends
import logging

app = FastAPI()

def get_logger():
    logger = logging.getLogger("app")
    logger.setLevel(logging.INFO)
    return logger

def send_email(email: str, message: str, logger = Depends(get_logger)):
    logger.info(f"Sending email to {email}: {message}")
    # Simulate email sending
    pass

@app.post("/register/")
async def register_user(
    email: str,
    background_tasks: BackgroundTasks,
    logger = Depends(get_logger)
):
    background_tasks.add_task(send_email, email, "Welcome!", logger)
    return {"message": "User registered", "email": email}
```

Dependencies in background tasks ensure proper resource injection even for asynchronous operations.

## Security Dependencies

Security is a common use case for dependencies:

```python
from fastapi import FastAPI, Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from typing import Optional

app = FastAPI()

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

def get_current_user(token: str = Depends(oauth2_scheme)):
    # Decode token and fetch user
    if token != "valid-token":
        raise HTTPException(status_code=401, detail="Invalid token")
    return {"username": "john", "email": "john@example.com"}

def get_current_active_user(
    current_user: dict = Depends(get_current_user)
):
    if not current_user.get("is_active", True):
        raise HTTPException(status_code=400, detail="Inactive user")
    return current_user

@app.get("/users/me")
async def read_users_me(
    current_user: dict = Depends(get_current_active_user)
):
    return current_user
```

Security dependencies compose naturally, building from authentication to authorization to specific permission checks.

## Dependency Factories and Builders

Create dependencies dynamically based on context:

```python
from fastapi import FastAPI, Depends, Header
from typing import Optional, Callable
from enum import Enum

app = FastAPI()

class DatabaseType(str, Enum):
    postgres = "postgres"
    mysql = "mysql"
    sqlite = "sqlite"

class DatabaseConnection:
    def __init__(self, db_type: DatabaseType, connection_string: str):
        self.db_type = db_type
        self.connection_string = connection_string
    
    async def query(self, sql: str):
        return f"Executing on {self.db_type}: {sql}"

def database_factory(db_type: DatabaseType) -> Callable:
    """Factory that creates database dependency for specific database type"""
    
    async def get_database():
        if db_type == DatabaseType.postgres:
            return DatabaseConnection(db_type, "postgresql://localhost/mydb")
        elif db_type == DatabaseType.mysql:
            return DatabaseConnection(db_type, "mysql://localhost/mydb")
        else:
            return DatabaseConnection(db_type, "sqlite:///mydb.db")
    
    return get_database

# Create specific database dependencies
get_postgres = database_factory(DatabaseType.postgres)
get_mysql = database_factory(DatabaseType.mysql)

@app.get("/postgres/users")
async def get_postgres_users(db: DatabaseConnection = Depends(get_postgres)):
    result = await db.query("SELECT * FROM users")
    return {"database": db.db_type, "result": result}

@app.get("/mysql/users")
async def get_mysql_users(db: DatabaseConnection = Depends(get_mysql)):
    result = await db.query("SELECT * FROM users")
    return {"database": db.db_type, "result": result}
```

Factory patterns allow creating similar dependencies with different configurations.

## Context-Aware Dependencies

Dependencies that behave differently based on request context:

```python
from fastapi import FastAPI, Depends, Header, Request
from typing import Optional

app = FastAPI()

class RateLimiter:
    def __init__(self, requests_per_minute: int):
        self.requests_per_minute = requests_per_minute
        self.requests = {}
    
    async def check_rate_limit(self, client_id: str) -> bool:
        # Simplified rate limiting logic
        current_count = self.requests.get(client_id, 0)
        if current_count >= self.requests_per_minute:
            return False
        self.requests[client_id] = current_count + 1
        return True

# Different rate limiters for different user tiers
free_tier_limiter = RateLimiter(10)
premium_tier_limiter = RateLimiter(100)
enterprise_tier_limiter = RateLimiter(1000)

async def get_rate_limiter(
    x_user_tier: Optional[str] = Header(None)
) -> RateLimiter:
    """Return appropriate rate limiter based on user tier"""
    if x_user_tier == "enterprise":
        return enterprise_tier_limiter
    elif x_user_tier == "premium":
        return premium_tier_limiter
    else:
        return free_tier_limiter

async def check_rate_limit(
    request: Request,
    limiter: RateLimiter = Depends(get_rate_limiter)
):
    client_id = request.client.host
    if not await limiter.check_rate_limit(client_id):
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded"
        )
    return limiter

@app.get("/api/data")
async def get_data(limiter: RateLimiter = Depends(check_rate_limit)):
    return {
        "data": "sensitive information",
        "rate_limit": limiter.requests_per_minute
    }
```

Context-aware dependencies adapt behavior based on request properties.

## Repository Pattern with Dependencies

Implement the repository pattern for data access:

```python
from fastapi import FastAPI, Depends, HTTPException
from typing import List, Optional, Protocol
from abc import ABC, abstractmethod

app = FastAPI()

class UserRepository(ABC):
    @abstractmethod
    async def get(self, user_id: int) -> Optional[dict]:
        pass
    
    @abstractmethod
    async def list(self, skip: int = 0, limit: int = 100) -> List[dict]:
        pass
    
    @abstractmethod
    async def create(self, user_data: dict) -> dict:
        pass
    
    @abstractmethod
    async def update(self, user_id: int, user_data: dict) -> Optional[dict]:
        pass
    
    @abstractmethod
    async def delete(self, user_id: int) -> bool:
        pass

class InMemoryUserRepository(UserRepository):
    def __init__(self):
        self.users = {}
        self.next_id = 1
    
    async def get(self, user_id: int) -> Optional[dict]:
        return self.users.get(user_id)
    
    async def list(self, skip: int = 0, limit: int = 100) -> List[dict]:
        all_users = list(self.users.values())
        return all_users[skip:skip + limit]
    
    async def create(self, user_data: dict) -> dict:
        user_id = self.next_id
        self.next_id += 1
        user = {"id": user_id, **user_data}
        self.users[user_id] = user
        return user
    
    async def update(self, user_id: int, user_data: dict) -> Optional[dict]:
        if user_id not in self.users:
            return None
        self.users[user_id].update(user_data)
        return self.users[user_id]
    
    async def delete(self, user_id: int) -> bool:
        if user_id in self.users:
            del self.users[user_id]
            return True
        return False

class DatabaseUserRepository(UserRepository):
    def __init__(self, db_connection):
        self.db = db_connection
    
    async def get(self, user_id: int) -> Optional[dict]:
        # Simulate database query
        return {"id": user_id, "name": f"User {user_id}", "email": f"user{user_id}@example.com"}
    
    async def list(self, skip: int = 0, limit: int = 100) -> List[dict]:
        # Simulate database query
        return [
            {"id": i, "name": f"User {i}", "email": f"user{i}@example.com"}
            for i in range(skip, skip + limit)
        ]
    
    async def create(self, user_data: dict) -> dict:
        # Simulate database insert
        return {"id": 1, **user_data}
    
    async def update(self, user_id: int, user_data: dict) -> Optional[dict]:
        # Simulate database update
        return {"id": user_id, **user_data}
    
    async def delete(self, user_id: int) -> bool:
        # Simulate database delete
        return True

# Dependency to get repository
def get_user_repository() -> UserRepository:
    # In production, return DatabaseUserRepository with actual DB connection
    return InMemoryUserRepository()

@app.post("/users/")
async def create_user(
    user_data: dict,
    repo: UserRepository = Depends(get_user_repository)
):
    user = await repo.create(user_data)
    return user

@app.get("/users/{user_id}")
async def get_user(
    user_id: int,
    repo: UserRepository = Depends(get_user_repository)
):
    user = await repo.get(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@app.get("/users/")
async def list_users(
    skip: int = 0,
    limit: int = 100,
    repo: UserRepository = Depends(get_user_repository)
):
    users = await repo.list(skip, limit)
    return users
```

The repository pattern separates data access logic, making testing and switching implementations easier.

## Service Layer Pattern

Build a service layer using dependencies:

```python
from fastapi import FastAPI, Depends, HTTPException
from typing import Optional
from datetime import datetime

app = FastAPI()

class EmailService:
    async def send_email(self, to: str, subject: str, body: str):
        print(f"Sending email to {to}: {subject}")
        return {"status": "sent", "timestamp": datetime.utcnow()}

class NotificationService:
    def __init__(self, email_service: EmailService):
        self.email_service = email_service
    
    async def notify_user(self, user_email: str, message: str):
        await self.email_service.send_email(
            to=user_email,
            subject="Notification",
            body=message
        )
        return {"notified": user_email}

class UserService:
    def __init__(
        self,
        user_repo: UserRepository,
        notification_service: NotificationService
    ):
        self.user_repo = user_repo
        self.notification_service = notification_service
    
    async def create_user(self, user_data: dict) -> dict:
        # Validate user data
        if not user_data.get("email"):
            raise ValueError("Email is required")
        
        # Create user
        user = await self.user_repo.create(user_data)
        
        # Send welcome notification
        await self.notification_service.notify_user(
            user["email"],
            "Welcome to our platform!"
        )
        
        return user
    
    async def delete_user(self, user_id: int) -> bool:
        user = await self.user_repo.get(user_id)
        if not user:
            return False
        
        # Delete user
        deleted = await self.user_repo.delete(user_id)
        
        # Send goodbye notification
        if deleted:
            await self.notification_service.notify_user(
                user["email"],
                "Your account has been deleted."
            )
        
        return deleted

# Dependency providers
def get_email_service() -> EmailService:
    return EmailService()

def get_notification_service(
    email_service: EmailService = Depends(get_email_service)
) -> NotificationService:
    return NotificationService(email_service)

def get_user_service(
    user_repo: UserRepository = Depends(get_user_repository),
    notification_service: NotificationService = Depends(get_notification_service)
) -> UserService:
    return UserService(user_repo, notification_service)

@app.post("/users/")
async def create_user_endpoint(
    user_data: dict,
    user_service: UserService = Depends(get_user_service)
):
    try:
        user = await user_service.create_user(user_data)
        return user
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.delete("/users/{user_id}")
async def delete_user_endpoint(
    user_id: int,
    user_service: UserService = Depends(get_user_service)
):
    deleted = await user_service.delete_user(user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="User not found")
    return {"message": "User deleted"}
```

Service layers encapsulate business logic, with dependencies automatically injecting required components.

## Request-Scoped vs Application-Scoped Dependencies

Understand and control dependency lifecycles:

```python
from fastapi import FastAPI, Depends, Request
from typing import AsyncGenerator
import asyncio
from datetime import datetime

app = FastAPI()

# Application-scoped (singleton) - created once
class ApplicationCache:
    def __init__(self):
        self.cache = {}
        self.created_at = datetime.utcnow()
        print(f"ApplicationCache created at {self.created_at}")
    
    def get(self, key: str):
        return self.cache.get(key)
    
    def set(self, key: str, value):
        self.cache[key] = value

# Create singleton instance
app_cache = ApplicationCache()

def get_app_cache() -> ApplicationCache:
    return app_cache

# Request-scoped - created per request
class RequestContext:
    def __init__(self):
        self.request_id = id(self)
        self.created_at = datetime.utcnow()
        print(f"RequestContext {self.request_id} created at {self.created_at}")
    
    async def __aenter__(self):
        print(f"RequestContext {self.request_id} started")
        return self
    
    async def __aexit__(self, exc_type, exc_val, exc_tb):
        print(f"RequestContext {self.request_id} ended")

async def get_request_context() -> AsyncGenerator[RequestContext, None]:
    ctx = RequestContext()
    async with ctx:
        yield ctx

@app.get("/test-scopes")
async def test_scopes(
    cache: ApplicationCache = Depends(get_app_cache),
    request_ctx: RequestContext = Depends(get_request_context)
):
    cache.set(f"request_{request_ctx.request_id}", datetime.utcnow())
    
    return {
        "cache_created": cache.created_at,
        "request_id": request_ctx.request_id,
        "request_created": request_ctx.created_at,
        "cache_size": len(cache.cache)
    }
```

Understanding scope ensures proper resource management and avoids memory leaks.

## Dependency Composition Patterns

Complex dependency chains for sophisticated architectures:

```python
from fastapi import FastAPI, Depends
from typing import Optional

app = FastAPI()

# Layer 1: Infrastructure
class DatabaseConnection:
    def __init__(self, connection_string: str):
        self.connection_string = connection_string

class CacheConnection:
    def __init__(self, redis_url: str):
        self.redis_url = redis_url

# Layer 2: Repositories
class ProductRepository:
    def __init__(self, db: DatabaseConnection, cache: CacheConnection):
        self.db = db
        self.cache = cache
    
    async def get_product(self, product_id: int):
        # Check cache first, then database
        return {"id": product_id, "name": f"Product {product_id}"}

# Layer 3: Domain Services
class PricingService:
    def __init__(self, product_repo: ProductRepository):
        self.product_repo = product_repo
    
    async def calculate_price(self, product_id: int, quantity: int):
        product = await self.product_repo.get_product(product_id)
        base_price = 100.0  # Simplified
        return base_price * quantity

class InventoryService:
    def __init__(self, product_repo: ProductRepository):
        self.product_repo = product_repo
    
    async def check_availability(self, product_id: int, quantity: int):
        return {"available": True, "quantity": quantity}

# Layer 4: Application Services
class OrderService:
    def __init__(
        self,
        product_repo: ProductRepository,
        pricing_service: PricingService,
        inventory_service: InventoryService
    ):
        self.product_repo = product_repo
        self.pricing_service = pricing_service
        self.inventory_service = inventory_service
    
    async def create_order(self, product_id: int, quantity: int):
        # Check inventory
        availability = await self.inventory_service.check_availability(
            product_id, quantity
        )
        
        if not availability["available"]:
            raise ValueError("Product not available")
        
        # Calculate price
        total_price = await self.pricing_service.calculate_price(
            product_id, quantity
        )
        
        # Get product details
        product = await self.product_repo.get_product(product_id)
        
        return {
            "product": product,
            "quantity": quantity,
            "total_price": total_price
        }

# Dependency providers
def get_db() -> DatabaseConnection:
    return DatabaseConnection("postgresql://localhost/mydb")

def get_cache() -> CacheConnection:
    return CacheConnection("redis://localhost:6379")

def get_product_repo(
    db: DatabaseConnection = Depends(get_db),
    cache: CacheConnection = Depends(get_cache)
) -> ProductRepository:
    return ProductRepository(db, cache)

def get_pricing_service(
    product_repo: ProductRepository = Depends(get_product_repo)
) -> PricingService:
    return PricingService(product_repo)

def get_inventory_service(
    product_repo: ProductRepository = Depends(get_product_repo)
) -> InventoryService:
    return InventoryService(product_repo)

def get_order_service(
    product_repo: ProductRepository = Depends(get_product_repo),
    pricing_service: PricingService = Depends(get_pricing_service),
    inventory_service: InventoryService = Depends(get_inventory_service)
) -> OrderService:
    return OrderService(product_repo, pricing_service, inventory_service)

@app.post("/orders/")
async def create_order(
    product_id: int,
    quantity: int,
    order_service: OrderService = Depends(get_order_service)
):
    try:
        order = await order_service.create_order(product_id, quantity)
        return order
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
```

Layered architectures with dependency injection create maintainable, testable applications.

## Building TaskFlow: Dependency Injection Architecture

Let's implement a comprehensive dependency injection system for TaskFlow. This will manage authentication, authorization, database connections, and business logic services.

### Database Dependencies

```python
# app/core/database.py
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from typing import AsyncGenerator
from app.config import settings

engine = create_async_engine(
    settings.database_url,
    echo=settings.debug,
    future=True
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)

Base = declarative_base()

async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """Dependency for database sessions"""
    async with async_session_maker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
```

### Authentication Dependencies

```python
# app/core/security.py
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.models.user import User
from app.config import settings
from typing import Optional

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    """Get current authenticated user"""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    try:
        payload = jwt.decode(token, settings.secret_key, algorithms=[settings.algorithm])
        user_id: int = payload.get("sub")
        if user_id is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
    
    user = await db.get(User, user_id)
    if user is None:
        raise credentials_exception
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user"
        )
    
    return user

async def get_current_active_user(
    current_user: User = Depends(get_current_user)
) -> User:
    """Get current active user (additional check)"""
    if not current_user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is not active"
        )
    return current_user

async def get_current_superuser(
    current_user: User = Depends(get_current_user)
) -> User:
    """Get current superuser"""
    if not current_user.is_superuser:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not enough permissions"
        )
    return current_user
```

### Project Permission Dependencies

```python
# app/api/dependencies.py
from fastapi import Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.project import Project, ProjectMember
from app.models.task import Task
from typing import Optional
from enum import Enum

class ProjectRole(str, Enum):
    """Project role types"""
    owner = "owner"
    admin = "admin"
    member = "member"
    viewer = "viewer"

async def get_project(
    project_id: int,
    db: AsyncSession = Depends(get_db)
) -> Project:
    """Get project by ID or raise 404"""
    project = await db.get(Project, project_id)
    if not project:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Project not found"
        )
    return project

async def get_project_member(
    project: Project = Depends(get_project),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
) -> ProjectMember:
    """Get project membership or raise 403"""
    # Owner has full access
    if project.owner_id == current_user.id:
        return ProjectMember(
            project_id=project.id,
            user_id=current_user.id,
            role=ProjectRole.owner
        )
    
    # Check membership
    member = await db.execute(
        select(ProjectMember).where(
            ProjectMember.project_id == project.id,
            ProjectMember.user_id == current_user.id
        )
    )
    member = member.scalar_one_or_none()
    
    if not member:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not a member of this project"
        )
    
    return member

def require_project_role(required_role: ProjectRole):
    """Dependency factory for role-based access"""
    async def role_checker(
        member: ProjectMember = Depends(get_project_member)
    ) -> ProjectMember:
        role_hierarchy = {
            ProjectRole.viewer: 1,
            ProjectRole.member: 2,
            ProjectRole.admin: 3,
            ProjectRole.owner: 4
        }
        
        if role_hierarchy.get(member.role, 0) < role_hierarchy.get(required_role, 0):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Requires {required_role} role or higher"
            )
        
        return member
    
    return role_checker
```

### Pagination Dependencies

```python
# app/api/dependencies.py (continued)
from fastapi import Query
from pydantic import BaseModel

class PaginationParams(BaseModel):
    """Pagination parameters"""
    skip: int = 0
    limit: int = 20
    
    @classmethod
    def from_query(
        cls,
        skip: int = Query(0, ge=0, description="Number of items to skip"),
        limit: int = Query(20, ge=1, le=100, description="Number of items to return")
    ):
        return cls(skip=skip, limit=limit)

def get_pagination(
    pagination: PaginationParams = Depends(PaginationParams.from_query)
) -> PaginationParams:
    """Pagination dependency"""
    return pagination
```

### Service Layer Dependencies

```python
# app/services/project_service.py
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.models.project import Project, ProjectMember
from app.models.user import User
from app.schemas.project import ProjectCreate, ProjectUpdate
from typing import List, Optional
from datetime import datetime

class ProjectService:
    """Service for project operations"""
    
    def __init__(self, db: AsyncSession):
        self.db = db
    
    async def create_project(
        self,
        project_data: ProjectCreate,
        owner_id: int
    ) -> Project:
        """Create a new project"""
        project = Project(
            **project_data.dict(),
            owner_id=owner_id,
            created_at=datetime.utcnow()
        )
        self.db.add(project)
        await self.db.flush()
        
        # Add owner as admin member
        member = ProjectMember(
            project_id=project.id,
            user_id=owner_id,
            role="admin"
        )
        self.db.add(member)
        await self.db.commit()
        await self.db.refresh(project)
        
        return project
    
    async def get_user_projects(
        self,
        user_id: int,
        skip: int = 0,
        limit: int = 20
    ) -> List[Project]:
        """Get all projects for a user"""
        result = await self.db.execute(
            select(Project)
            .join(ProjectMember)
            .where(ProjectMember.user_id == user_id)
            .offset(skip)
            .limit(limit)
        )
        return result.scalars().all()
    
    async def update_project(
        self,
        project: Project,
        project_data: ProjectUpdate
    ) -> Project:
        """Update project information"""
        update_data = project_data.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(project, field, value)
        
        project.updated_at = datetime.utcnow()
        await self.db.commit()
        await self.db.refresh(project)
        
        return project

def get_project_service(
    db: AsyncSession = Depends(get_db)
) -> ProjectService:
    """Dependency for project service"""
    return ProjectService(db)
```

### Task Service

```python
# app/services/task_service.py
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from app.models.task import Task
from app.models.project import Project
from app.schemas.task import TaskCreate, TaskUpdate
from typing import List, Optional
from datetime import datetime

class TaskService:
    """Service for task operations"""
    
    def __init__(self, db: AsyncSession):
        self.db = db
    
    async def create_task(
        self,
        task_data: TaskCreate,
        created_by_id: int,
        project: Project
    ) -> Task:
        """Create a new task"""
        task = Task(
            **task_data.dict(),
            created_by_id=created_by_id,
            created_at=datetime.utcnow()
        )
        self.db.add(task)
        await self.db.commit()
        await self.db.refresh(task)
        
        return task
    
    async def get_project_tasks(
        self,
        project_id: int,
        skip: int = 0,
        limit: int = 50,
        status: Optional[str] = None
    ) -> List[Task]:
        """Get tasks for a project"""
        query = select(Task).where(Task.project_id == project_id)
        
        if status:
            query = query.where(Task.status == status)
        
        result = await self.db.execute(
            query.offset(skip).limit(limit)
        )
        return result.scalars().all()
    
    async def update_task(
        self,
        task: Task,
        task_data: TaskUpdate
    ) -> Task:
        """Update task information"""
        update_data = task_data.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(task, field, value)
        
        task.updated_at = datetime.utcnow()
        await self.db.commit()
        await self.db.refresh(task)
        
        return task

def get_task_service(
    db: AsyncSession = Depends(get_db)
) -> TaskService:
    """Dependency for task service"""
    return TaskService(db)
```

### Using Dependencies in Routes

```python
# app/api/routes/projects.py
from fastapi import APIRouter, Depends, status, HTTPException
from app.schemas.project import ProjectCreate, ProjectResponse, ProjectDetail
from app.core.security import get_current_user
from app.api.dependencies import (
    get_project,
    get_project_member,
    require_project_role,
    ProjectRole,
    get_pagination,
    PaginationParams
)
from app.services.project_service import ProjectService, get_project_service
from app.models.user import User
from app.models.project import Project
from typing import List

router = APIRouter(prefix="/projects", tags=["projects"])

@router.post(
    "/",
    response_model=ProjectResponse,
    status_code=status.HTTP_201_CREATED
)
async def create_project(
    project_data: ProjectCreate,
    current_user: User = Depends(get_current_user),
    project_service: ProjectService = Depends(get_project_service)
):
    """Create a new project"""
    return await project_service.create_project(project_data, current_user.id)

@router.get(
    "/",
    response_model=List[ProjectResponse]
)
async def list_projects(
    pagination: PaginationParams = Depends(get_pagination),
    current_user: User = Depends(get_current_user),
    project_service: ProjectService = Depends(get_project_service)
):
    """Get user's projects"""
    return await project_service.get_user_projects(
        current_user.id,
        pagination.skip,
        pagination.limit
    )

@router.get(
    "/{project_id}",
    response_model=ProjectDetail
)
async def get_project_detail(
    project: Project = Depends(get_project),
    member: ProjectMember = Depends(get_project_member)
):
    """Get project details (requires membership)"""
    return project

@router.patch(
    "/{project_id}",
    response_model=ProjectResponse
)
async def update_project(
    project_data: ProjectUpdate,
    project: Project = Depends(get_project),
    member: ProjectMember = Depends(require_project_role(ProjectRole.admin)),
    project_service: ProjectService = Depends(get_project_service)
):
    """Update project (requires admin role)"""
    return await project_service.update_project(project, project_data)
```

This dependency injection architecture provides:
- **Separation of concerns**: Business logic in services, not routes
- **Reusability**: Dependencies can be shared across endpoints
- **Testability**: Easy to mock dependencies in tests
- **Type safety**: Full IDE support and type checking
- **Security**: Authentication and authorization handled consistently

## What's Next for TaskFlow

In the next chapter, we'll implement the database layer for TaskFlow using SQLAlchemy. We'll create models for users, projects, tasks, and teams, establish relationships between them, and implement efficient query patterns.

Dependency injection transforms how you structure FastAPI applications. It promotes code reuse, improves testability, and creates clear separation of concerns. The next chapter explores how to integrate databases, applying these dependency patterns to manage database connections and transactions.
