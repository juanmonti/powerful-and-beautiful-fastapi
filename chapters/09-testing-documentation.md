# Chapter 9: Testing and Documentation

## The Importance of Testing

Testing is not optional for production applications. Tests verify that your code works as intended, catch regressions when you make changes, serve as living documentation, and give you confidence to refactor. FastAPI's design makes testing straightforward, with built-in support for the popular pytest framework and a test client that doesn't require running a server.

Comprehensive testing covers multiple levels: unit tests for individual functions, integration tests for database operations, and end-to-end tests for complete API workflows. FastAPI applications benefit most from integration and end-to-end tests that verify the entire request-response cycle.

## Setting Up Testing Infrastructure

Install testing dependencies:

```bash
pip install pytest pytest-asyncio httpx
```

Create a `conftest.py` file for shared fixtures:

```python
import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.ext.asyncio import async_sessionmaker
from main import app, get_db
from database import Base

TEST_DATABASE_URL = "postgresql+asyncpg://user:password@localhost/test_db"

@pytest_asyncio.fixture
async def test_db():
    engine = create_async_engine(TEST_DATABASE_URL)
    async_session_maker = async_sessionmaker(engine, expire_on_commit=False)
    
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    
    async with async_session_maker() as session:
        yield session
    
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    
    await engine.dispose()

@pytest_asyncio.fixture
async def client(test_db):
    async def override_get_db():
        yield test_db
    
    app.dependency_overrides[get_db] = override_get_db
    
    async with AsyncClient(app=app, base_url="http://test") as ac:
        yield ac
    
    app.dependency_overrides.clear()
```

These fixtures create a test database, manage its lifecycle, and provide a test client with dependency overrides.

## Testing Path Operations

Write tests for your API endpoints:

```python
import pytest

@pytest.mark.asyncio
async def test_create_user(client):
    response = await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    assert response.status_code == 201
    data = response.json()
    assert data["username"] == "testuser"
    assert data["email"] == "test@example.com"
    assert "id" in data

@pytest.mark.asyncio
async def test_create_duplicate_user(client):
    # Create first user
    await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    
    # Attempt to create duplicate
    response = await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    assert response.status_code == 400
    assert "already registered" in response.json()["detail"]

@pytest.mark.asyncio
async def test_get_user(client):
    # Create user
    create_response = await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    user_id = create_response.json()["id"]
    
    # Get user
    response = await client.get(f"/users/{user_id}")
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "testuser"

@pytest.mark.asyncio
async def test_get_nonexistent_user(client):
    response = await client.get("/users/99999")
    assert response.status_code == 404
```

These tests verify successful operations and error cases, ensuring your API behaves correctly in all scenarios.

## Testing Authentication

Test authentication flows thoroughly:

```python
@pytest.mark.asyncio
async def test_login_success(client):
    # Create user
    await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    
    # Login
    response = await client.post(
        "/token",
        data={
            "username": "testuser",
            "password": "password123"
        }
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"

@pytest.mark.asyncio
async def test_login_invalid_credentials(client):
    response = await client.post(
        "/token",
        data={
            "username": "nonexistent",
            "password": "wrongpassword"
        }
    )
    assert response.status_code == 401

@pytest.mark.asyncio
async def test_protected_endpoint_without_auth(client):
    response = await client.get("/users/me")
    assert response.status_code == 401

@pytest.mark.asyncio
async def test_protected_endpoint_with_auth(client):
    # Create and login user
    await client.post(
        "/users/",
        json={
            "username": "testuser",
            "email": "test@example.com",
            "password": "password123"
        }
    )
    
    login_response = await client.post(
        "/token",
        data={
            "username": "testuser",
            "password": "password123"
        }
    )
    token = login_response.json()["access_token"]
    
    # Access protected endpoint
    response = await client.get(
        "/users/me",
        headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["username"] == "testuser"
```

Authentication tests ensure security measures work correctly and unauthorized access is prevented.

## Testing Database Operations

Test CRUD operations thoroughly:

```python
@pytest.mark.asyncio
async def test_user_crud_operations(test_db):
    # Create
    user = await UserCRUD.create(
        test_db,
        UserCreate(
            username="testuser",
            email="test@example.com",
            password="password123"
        )
    )
    assert user.id is not None
    assert user.username == "testuser"
    
    # Read
    retrieved_user = await UserCRUD.get(test_db, user.id)
    assert retrieved_user.id == user.id
    assert retrieved_user.email == "test@example.com"
    
    # Update
    updated_user = await UserCRUD.update(
        test_db,
        user.id,
        UserUpdate(full_name="Test User")
    )
    assert updated_user.full_name == "Test User"
    
    # Delete
    success = await UserCRUD.delete(test_db, user.id)
    assert success is True
    
    # Verify deletion
    deleted_user = await UserCRUD.get(test_db, user.id)
    assert deleted_user is None
```

Direct database tests verify your data layer works independently of HTTP concerns.

## Testing Validation

Test Pydantic model validation:

```python
def test_user_create_validation():
    # Valid data
    user = UserCreate(
        username="testuser",
        email="test@example.com",
        password="password123"
    )
    assert user.username == "testuser"
    
    # Invalid email
    with pytest.raises(ValueError):
        UserCreate(
            username="testuser",
            email="invalid-email",
            password="password123"
        )
    
    # Missing required field
    with pytest.raises(ValueError):
        UserCreate(
            username="testuser",
            email="test@example.com"
            # password missing
        )

def test_product_validation():
    # Valid product
    product = Product(
        name="Test Product",
        price=29.99,
        stock_quantity=100
    )
    assert product.price == 29.99
    
    # Invalid price
    with pytest.raises(ValueError):
        Product(
            name="Test Product",
            price=-10,  # Negative price
            stock_quantity=100
        )
```

Validation tests ensure your data models enforce constraints correctly.

## Mocking External Services

Mock external dependencies to isolate tests:

```python
from unittest.mock import AsyncMock, patch

@pytest.mark.asyncio
async def test_send_email_notification(client):
    with patch('services.email.send_email', new=AsyncMock()) as mock_send:
        response = await client.post(
            "/send-notification/",
            params={
                "email": "user@example.com",
                "message": "Test message"
            }
        )
        assert response.status_code == 200
        mock_send.assert_called_once_with(
            "user@example.com",
            "Test message"
        )

@pytest.mark.asyncio
async def test_external_api_call(client):
    mock_response = {"data": "mocked response"}
    
    with patch('httpx.AsyncClient.get', new=AsyncMock(return_value=mock_response)):
        response = await client.get("/external-data/")
        assert response.status_code == 200
        assert response.json() == mock_response
```

Mocking prevents tests from depending on external services, making them faster and more reliable.

## Integration Testing with External Services

Test external service integrations with mocks and fixtures:

```python
import pytest
from unittest.mock import AsyncMock, patch, MagicMock
from httpx import Response

@pytest.fixture
def mock_stripe():
    with patch('stripe.PaymentIntent') as mock_payment:
        mock_payment.create = MagicMock(return_value={
            "id": "pi_test_123",
            "status": "succeeded",
            "amount": 1000
        })
        mock_payment.retrieve = MagicMock(return_value={
            "id": "pi_test_123",
            "status": "succeeded"
        })
        yield mock_payment

@pytest.mark.asyncio
async def test_process_payment(client, mock_stripe):
    response = await client.post(
        "/payments/process",
        json={
            "amount": 10.00,
            "currency": "usd",
            "payment_method": "pm_test_card"
        }
    )
    
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "succeeded"
    assert mock_stripe.create.called

@pytest.fixture
def mock_email_service():
    with patch('services.email.send_email', new=AsyncMock()) as mock:
        mock.return_value = {"message_id": "test_123"}
        yield mock

@pytest.mark.asyncio
async def test_user_registration_sends_email(client, mock_email_service):
    response = await client.post(
        "/register",
        json={
            "username": "newuser",
            "email": "newuser@example.com",
            "password": "password123"
        }
    )
    
    assert response.status_code == 201
    mock_email_service.assert_called_once()
    call_args = mock_email_service.call_args
    assert "newuser@example.com" in str(call_args)

@pytest.fixture
def mock_external_api():
    async def mock_get(*args, **kwargs):
        return Response(
            200,
            json={"data": "mocked external data"}
        )
    
    with patch('httpx.AsyncClient.get', new=mock_get):
        yield

@pytest.mark.asyncio
async def test_fetch_external_data(client, mock_external_api):
    response = await client.get("/external/data")
    assert response.status_code == 200
    data = response.json()
    assert data["data"] == "mocked external data"
```

Mocking external services makes tests fast, reliable, and independent of third-party availability.

## Load Testing

Implement performance tests:

```python
import pytest
import asyncio
from httpx import AsyncClient
import time

@pytest.mark.asyncio
async def test_concurrent_requests():
    async with AsyncClient(app=app, base_url="http://test") as client:
        async def make_request():
            return await client.get("/health")
        
        start = time.time()
        tasks = [make_request() for _ in range(100)]
        responses = await asyncio.gather(*tasks)
        duration = time.time() - start
        
        assert all(r.status_code == 200 for r in responses)
        assert duration < 5.0  # All 100 requests in under 5 seconds

@pytest.mark.asyncio
async def test_endpoint_response_time():
    async with AsyncClient(app=app, base_url="http://test") as client:
        start = time.time()
        response = await client.get("/users/")
        duration = time.time() - start
        
        assert response.status_code == 200
        assert duration < 0.5  # Response under 500ms
```

Performance tests catch regressions in response times and throughput.

## Parametrized Tests

Test multiple scenarios efficiently:

```python
@pytest.mark.parametrize("username,email,password,expected_status", [
    ("user1", "user1@example.com", "pass123", 201),
    ("user2", "user2@example.com", "pass456", 201),
    ("", "user3@example.com", "pass789", 422),  # Empty username
    ("user4", "invalid-email", "pass000", 422),  # Invalid email
    ("user5", "user5@example.com", "short", 422),  # Short password
])
@pytest.mark.asyncio
async def test_user_creation_scenarios(
    client,
    username,
    email,
    password,
    expected_status
):
    response = await client.post(
        "/users/",
        json={
            "username": username,
            "email": email,
            "password": password
        }
    )
    assert response.status_code == expected_status
```

Parametrized tests reduce duplication while covering many scenarios.

## Automatic API Documentation

FastAPI generates interactive documentation automatically. Configure it for production:

```python
from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi

app = FastAPI(
    title="My API",
    description="A comprehensive API built with FastAPI",
    version="1.0.0",
    terms_of_service="https://example.com/terms/",
    contact={
        "name": "API Support",
        "url": "https://example.com/contact/",
        "email": "support@example.com",
    },
    license_info={
        "name": "Apache 2.0",
        "url": "https://www.apache.org/licenses/LICENSE-2.0.html",
    }
)

def custom_openapi():
    if app.openapi_schema:
        return app.openapi_schema
    
    openapi_schema = get_openapi(
        title=app.title,
        version=app.version,
        description=app.description,
        routes=app.routes,
    )
    
    openapi_schema["info"]["x-logo"] = {
        "url": "https://example.com/logo.png"
    }
    
    app.openapi_schema = openapi_schema
    return app.openapi_schema

app.openapi = custom_openapi
```

The documentation is available at `/docs` (Swagger UI) and `/redoc` (ReDoc).

## Documenting Endpoints

Add detailed descriptions to endpoints:

```python
@app.post(
    "/users/",
    response_model=UserInDB,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new user",
    description="Create a new user account with the provided information",
    response_description="The created user",
    tags=["users"]
)
async def create_user(
    user: UserCreate = Body(
        ...,
        examples={
            "normal": {
                "summary": "A normal example",
                "description": "A normal user creation example",
                "value": {
                    "username": "johndoe",
                    "email": "john@example.com",
                    "password": "secretpassword"
                }
            }
        }
    ),
    db: AsyncSession = Depends(get_db)
):
    """
    Create a new user with the following information:
    
    - **username**: unique username for the account
    - **email**: valid email address
    - **password**: secure password (minimum 8 characters)
    - **full_name**: optional full name of the user
    """
    # Implementation here
    pass
```

Rich documentation helps API consumers understand how to use your endpoints correctly.

## Building TaskFlow: Comprehensive Testing Suite

Let's create a complete testing suite for TaskFlow, covering all endpoints, authentication, permissions, and async features.

### Test Configuration

```python
# tests/conftest.py
import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.pool import StaticPool
from app.main import app
from app.core.database import Base, get_db
from app.models.user import User
from app.models.project import Project
from app.core.security import create_access_token
from app.config import settings

TEST_DATABASE_URL = "sqlite+aiosqlite:///:memory:"

@pytest_asyncio.fixture
async def test_db():
    """Create test database"""
    engine = create_async_engine(
        TEST_DATABASE_URL,
        connect_args={"check_same_thread": False},
        poolclass=StaticPool
    )
    
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    
    async_session_maker = async_sessionmaker(engine, expire_on_commit=False)
    
    async with async_session_maker() as session:
        yield session
    
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    
    await engine.dispose()

@pytest_asyncio.fixture
async def client(test_db):
    """Create test client with database override"""
    async def override_get_db():
        yield test_db
    
    app.dependency_overrides[get_db] = override_get_db
    
    async with AsyncClient(app=app, base_url="http://test") as ac:
        yield ac
    
    app.dependency_overrides.clear()

@pytest_asyncio.fixture
async def test_user(test_db):
    """Create test user"""
    from app.core.security import get_password_hash
    
    user = User(
        email="test@example.com",
        username="testuser",
        hashed_password=get_password_hash("testpass123"),
        full_name="Test User",
        is_active=True
    )
    test_db.add(user)
    await test_db.commit()
    await test_db.refresh(user)
    return user

@pytest_asyncio.fixture
async def auth_headers(test_user):
    """Get authentication headers"""
    token = create_access_token(data={"sub": str(test_user.id)})
    return {"Authorization": f"Bearer {token}"}

@pytest_asyncio.fixture
async def test_project(test_db, test_user):
    """Create test project"""
    project = Project(
        name="Test Project",
        description="Test project description",
        owner_id=test_user.id
    )
    test_db.add(project)
    await test_db.commit()
    await test_db.refresh(project)
    return project
```

### Authentication Tests

```python
# tests/test_auth.py
import pytest
from httpx import AsyncClient

@pytest.mark.asyncio
async def test_register_user(client: AsyncClient):
    """Test user registration"""
    response = await client.post(
        "/auth/register",
        json={
            "email": "newuser@example.com",
            "username": "newuser",
            "password": "SecurePass123!",
            "full_name": "New User"
        }
    )
    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "newuser@example.com"
    assert data["username"] == "newuser"
    assert "hashed_password" not in data

@pytest.mark.asyncio
async def test_register_duplicate_email(client: AsyncClient, test_user):
    """Test registration with duplicate email"""
    response = await client.post(
        "/auth/register",
        json={
            "email": test_user.email,
            "username": "differentuser",
            "password": "SecurePass123!"
        }
    )
    assert response.status_code == 400
    assert "already registered" in response.json()["detail"].lower()

@pytest.mark.asyncio
async def test_login_success(client: AsyncClient, test_user):
    """Test successful login"""
    response = await client.post(
        "/auth/login",
        data={
            "username": test_user.username,
            "password": "testpass123"
        }
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"

@pytest.mark.asyncio
async def test_login_invalid_credentials(client: AsyncClient, test_user):
    """Test login with invalid credentials"""
    response = await client.post(
        "/auth/login",
        data={
            "username": test_user.username,
            "password": "wrongpassword"
        }
    )
    assert response.status_code == 401
```

### Project Tests

```python
# tests/test_projects.py
import pytest
from httpx import AsyncClient

@pytest.mark.asyncio
async def test_create_project(client: AsyncClient, auth_headers):
    """Test creating a project"""
    response = await client.post(
        "/projects/",
        json={
            "name": "My New Project",
            "description": "Project description"
        },
        headers=auth_headers
    )
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "My New Project"
    assert "id" in data
    assert "owner_id" in data

@pytest.mark.asyncio
async def test_get_project(client: AsyncClient, auth_headers, test_project):
    """Test getting project details"""
    response = await client.get(
        f"/projects/{test_project.id}",
        headers=auth_headers
    )
    assert response.status_code == 200
    data = response.json()
    assert data["id"] == test_project.id
    assert data["name"] == test_project.name

@pytest.mark.asyncio
async def test_get_project_unauthorized(client: AsyncClient, test_project):
    """Test accessing project without authentication"""
    response = await client.get(f"/projects/{test_project.id}")
    assert response.status_code == 401

@pytest.mark.asyncio
async def test_update_project(client: AsyncClient, auth_headers, test_project):
    """Test updating project"""
    response = await client.patch(
        f"/projects/{test_project.id}",
        json={"name": "Updated Project Name"},
        headers=auth_headers
    )
    assert response.status_code == 200
    data = response.json()
    assert data["name"] == "Updated Project Name"
```

### Task Tests

```python
# tests/test_tasks.py
import pytest
from httpx import AsyncClient

@pytest.mark.asyncio
async def test_create_task(client: AsyncClient, auth_headers, test_project):
    """Test creating a task"""
    response = await client.post(
        "/tasks/",
        json={
            "title": "New Task",
            "description": "Task description",
            "project_id": test_project.id,
            "priority": "high"
        },
        headers=auth_headers
    )
    assert response.status_code == 201
    data = response.json()
    assert data["title"] == "New Task"
    assert data["project_id"] == test_project.id

@pytest.mark.asyncio
async def test_get_project_tasks(client: AsyncClient, auth_headers, test_project):
    """Test getting tasks for a project"""
    # Create a task first
    await client.post(
        "/tasks/",
        json={
            "title": "Test Task",
            "project_id": test_project.id
        },
        headers=auth_headers
    )
    
    response = await client.get(
        f"/projects/{test_project.id}/tasks",
        headers=auth_headers
    )
    assert response.status_code == 200
    tasks = response.json()
    assert len(tasks) > 0
    assert tasks[0]["project_id"] == test_project.id
```

### Permission Tests

```python
# tests/test_permissions.py
import pytest
from httpx import AsyncClient

@pytest.mark.asyncio
async def test_viewer_cannot_create_task(
    client: AsyncClient,
    test_project,
    test_user
):
    """Test that viewers cannot create tasks"""
    # Create another user and add as viewer
    from app.models.user import User
    from app.models.project import ProjectMember
    from app.core.security import get_password_hash
    
    viewer = User(
        email="viewer@example.com",
        username="viewer",
        hashed_password=get_password_hash("pass123"),
        is_active=True
    )
    # Add viewer to project
    # ... setup code ...
    
    viewer_token = create_access_token(data={"sub": str(viewer.id)})
    headers = {"Authorization": f"Bearer {viewer_token}"}
    
    response = await client.post(
        "/tasks/",
        json={
            "title": "Task",
            "project_id": test_project.id
        },
        headers=headers
    )
    assert response.status_code == 403
```

### WebSocket Tests

```python
# tests/test_websockets.py
import pytest
from httpx import AsyncClient
import websockets

@pytest.mark.asyncio
async def test_project_updates_websocket(client: AsyncClient, auth_headers, test_project):
    """Test WebSocket connection for project updates"""
    token = auth_headers["Authorization"].split(" ")[1]
    
    uri = f"ws://test/ws/projects/{test_project.id}/updates?token={token}"
    
    async with websockets.connect(uri) as websocket:
        # Receive connection confirmation
        message = await websocket.recv()
        data = json.loads(message)
        assert data["type"] == "connected"
        
        # Send ping
        await websocket.send(json.dumps({"type": "ping"}))
        pong = await websocket.recv()
        assert json.loads(pong)["type"] == "pong"
```

### Running Tests

```bash
# Run all tests
pytest

# Run with coverage
pytest --cov=app --cov-report=html

# Run specific test file
pytest tests/test_projects.py

# Run with verbose output
pytest -v
```

This testing suite ensures:
- **All endpoints work correctly**
- **Authentication and authorization function properly**
- **Permissions are enforced**
- **WebSockets operate as expected**
- **Edge cases are handled**
- **Code coverage is maintained**

## What's Next for TaskFlow

In the next chapter, we'll deploy TaskFlow to production. We'll set up Docker, configure environment variables, implement monitoring, and ensure the application is production-ready.

Testing and documentation work together to create maintainable, reliable APIs. Comprehensive tests catch bugs early, while excellent documentation helps users integrate successfully. The final chapter covers deployment strategies to take your tested, documented application to production.
