# Chapter 4: Response Models and Data Serialization

## Why Response Models Matter

Response models serve as contracts between your API and its consumers. They define exactly what data clients can expect, ensure sensitive information never leaks, and provide automatic documentation that stays synchronized with your implementation. In FastAPI, response models are not just documentation—they actively filter and validate outgoing data.

Consider a typical scenario: your database model contains internal fields like password hashes, audit timestamps, and soft-delete flags. Without response models, you might accidentally expose this sensitive data. Response models act as a security boundary, explicitly defining what leaves your application.

## Basic Response Model Usage

Let's start with a straightforward example that demonstrates response filtering:

```python
from fastapi import FastAPI
from pydantic import BaseModel, EmailStr
from typing import Optional

app = FastAPI()

class UserIn(BaseModel):
    username: str
    email: EmailStr
    password: str
    full_name: Optional[str] = None

class UserOut(BaseModel):
    username: str
    email: EmailStr
    full_name: Optional[str] = None
    is_active: bool = True

@app.post("/users/", response_model=UserOut)
async def create_user(user: UserIn):
    # Simulate user creation with additional fields
    user_dict = user.dict()
    user_dict['is_active'] = True
    # In reality, you would hash the password here
    # and save to database
    return user_dict
```

The `password` field from `UserIn` never appears in the response, even though the function receives it. FastAPI's response model filtering happens automatically, providing a security guarantee regardless of what your function returns.

## Multiple Response Models

Different scenarios often require different response shapes. FastAPI allows you to specify response models dynamically:

```python
from fastapi import FastAPI, status
from pydantic import BaseModel
from typing import Union

app = FastAPI()

class Item(BaseModel):
    name: str
    description: Optional[str] = None
    price: float

class ItemDetail(Item):
    stock: int
    supplier: str
    warehouse_location: str

class ItemSummary(BaseModel):
    name: str
    price: float

@app.get("/items/{item_id}", response_model=Union[ItemDetail, ItemSummary])
async def get_item(item_id: int, detailed: bool = False):
    base_item = {
        "name": "Laptop",
        "description": "High-performance laptop",
        "price": 999.99
    }
    
    if detailed:
        return {
            **base_item,
            "stock": 50,
            "supplier": "TechCorp",
            "warehouse_location": "Building A, Shelf 23"
        }
    
    return {"name": base_item["name"], "price": base_item["price"]}
```

The union type tells FastAPI that either response model is valid, and the documentation reflects both possibilities.

## Response Model Configuration

FastAPI provides several parameters to fine-tune response model behavior:

```python
from fastapi import FastAPI
from pydantic import BaseModel
from typing import Optional, List

app = FastAPI()

class Item(BaseModel):
    name: str
    description: Optional[str] = None
    price: float
    tax: Optional[float] = None
    tags: List[str] = []

@app.post(
    "/items/",
    response_model=Item,
    response_model_exclude_unset=True,
    response_model_exclude_defaults=True,
    status_code=status.HTTP_201_CREATED
)
async def create_item(item: Item):
    return item

@app.get("/items/{item_id}", response_model=Item, response_model_exclude={"tax"})
async def get_item(item_id: int):
    return {
        "name": "Sample Item",
        "price": 29.99,
        "tax": 2.50,
        "description": "A sample item"
    }

@app.get("/items/", response_model=List[Item], response_model_include={"name", "price"})
async def list_items():
    return [
        {
            "name": "Item 1",
            "description": "Description 1",
            "price": 19.99,
            "tax": 1.50
        },
        {
            "name": "Item 2",
            "description": "Description 2",
            "price": 29.99,
            "tax": 2.50
        }
    ]
```

The `exclude_unset` parameter omits fields that weren't explicitly set, useful for partial updates. The `exclude` and `include` parameters provide fine-grained control over which fields appear in responses.

## Status Codes and Response Types

HTTP status codes communicate the outcome of requests. FastAPI makes it easy to use appropriate status codes:

```python
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel
from typing import Optional

app = FastAPI()

class Item(BaseModel):
    name: str
    price: float

class Message(BaseModel):
    message: str

@app.post("/items/", response_model=Item, status_code=status.HTTP_201_CREATED)
async def create_item(item: Item):
    return item

@app.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int):
    # Simulate deletion
    return None

@app.get("/items/{item_id}", response_model=Item, responses={
    404: {"model": Message, "description": "Item not found"},
    200: {"description": "Item retrieved successfully"}
})
async def get_item(item_id: int):
    if item_id < 1:
        raise HTTPException(
            status_code=404,
            detail="Item not found"
        )
    return {"name": "Sample", "price": 9.99}
```

The `responses` parameter documents possible response status codes and their models, enhancing your API documentation.

## Custom Response Classes

Sometimes you need more control over the response format. FastAPI supports various response classes:

```python
from fastapi import FastAPI
from fastapi.responses import JSONResponse, HTMLResponse, PlainTextResponse, RedirectResponse
from datetime import datetime

app = FastAPI()

@app.get("/items/{item_id}")
async def get_item(item_id: int):
    return JSONResponse(
        content={"item_id": item_id, "timestamp": datetime.now().isoformat()},
        headers={"X-Custom-Header": "value"}
    )

@app.get("/html", response_class=HTMLResponse)
async def get_html():
    html_content = """
    <html>
        <head><title>FastAPI HTML</title></head>
        <body>
            <h1>Hello from FastAPI</h1>
        </body>
    </html>
    """
    return html_content

@app.get("/text", response_class=PlainTextResponse)
async def get_text():
    return "This is plain text response"

@app.get("/redirect")
async def redirect():
    return RedirectResponse(url="/items/1")
```

Custom response classes let you return HTML, plain text, files, streams, or implement custom serialization logic.

## Streaming Responses

For large datasets or real-time data, streaming responses improve performance and user experience:

```python
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
import asyncio
from datetime import datetime

app = FastAPI()

async def generate_data():
    for i in range(100):
        yield f"data: {i} at {datetime.now().isoformat()}\n"
        await asyncio.sleep(0.1)

@app.get("/stream")
async def stream():
    return StreamingResponse(
        generate_data(),
        media_type="text/plain"
    )

async def generate_large_csv():
    yield "id,name,value\n"
    for i in range(10000):
        yield f"{i},Item {i},{i * 10}\n"
        await asyncio.sleep(0.001)

@app.get("/export/csv")
async def export_csv():
    return StreamingResponse(
        generate_large_csv(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=data.csv"}
    )
```

Streaming responses don't require loading all data into memory, making them ideal for large exports or real-time updates.

## Response Model Serialization

Pydantic handles complex serialization scenarios automatically:

```python
from fastapi import FastAPI
from pydantic import BaseModel, Field
from datetime import datetime, date
from typing import List, Dict, Any
from enum import Enum
from decimal import Decimal

app = FastAPI()

class Priority(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"

class Task(BaseModel):
    id: int
    title: str
    description: Optional[str] = None
    priority: Priority
    due_date: date
    created_at: datetime = Field(default_factory=datetime.now)
    amount: Decimal
    metadata: Dict[str, Any] = {}
    tags: List[str] = []
    
    class Config:
        json_encoders = {
            datetime: lambda v: v.isoformat(),
            date: lambda v: v.isoformat(),
            Decimal: lambda v: float(v)
        }

@app.post("/tasks/", response_model=Task)
async def create_task(task: Task):
    return task
```

Pydantic automatically serializes datetime objects, decimals, enums, and complex nested structures to JSON. The `json_encoders` configuration customizes serialization behavior.

## Optimizing Response Performance

For high-performance APIs, response optimization matters:

```python
from fastapi import FastAPI
from pydantic import BaseModel
from typing import List
import orjson

app = FastAPI()

class Item(BaseModel):
    id: int
    name: str
    value: float
    
    class Config:
        # Use orjson for faster serialization
        json_loads = orjson.loads
        json_dumps = lambda v, *, default: orjson.dumps(v, default=default).decode()

@app.get("/items/", response_model=List[Item])
async def get_items():
    # Simulate database query returning many items
    return [
        {"id": i, "name": f"Item {i}", "value": float(i * 10)}
        for i in range(1000)
    ]
```

Using optimized JSON libraries like `orjson` can significantly improve serialization performance for large payloads.

## Response Headers and Cookies

Control response headers and cookies directly:

```python
from fastapi import FastAPI, Response
from datetime import datetime, timedelta

app = FastAPI()

@app.get("/set-cookie")
async def set_cookie(response: Response):
    expires = datetime.now() + timedelta(days=7)
    response.set_cookie(
        key="session_id",
        value="abc123",
        expires=expires,
        httponly=True,
        secure=True,
        samesite="lax"
    )
    response.headers["X-Custom-Header"] = "custom-value"
    return {"message": "Cookie set"}

@app.get("/delete-cookie")
async def delete_cookie(response: Response):
    response.delete_cookie(key="session_id")
    return {"message": "Cookie deleted"}
```

Proper cookie configuration is essential for security, especially for session management.

## File Downloads and Attachments

Serve files for download with proper headers:

```python
from fastapi import FastAPI
from fastapi.responses import FileResponse, StreamingResponse
import io
import csv
from pathlib import Path

app = FastAPI()

@app.get("/download/file")
async def download_file():
    file_path = Path("static/sample.pdf")
    return FileResponse(
        path=file_path,
        filename="document.pdf",
        media_type="application/pdf"
    )

@app.get("/download/csv")
async def download_csv():
    # Generate CSV in memory
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Name", "Email"])
    writer.writerow([1, "John Doe", "john@example.com"])
    writer.writerow([2, "Jane Smith", "jane@example.com"])
    
    output.seek(0)
    
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=users.csv"}
    )

@app.get("/download/image")
async def download_image():
    # Serve image file
    image_path = Path("static/logo.png")
    return FileResponse(
        path=image_path,
        media_type="image/png",
        headers={"Content-Disposition": "inline; filename=logo.png"}
    )
```

File responses handle large files efficiently without loading them entirely into memory.

## Response Caching and ETags

Implement caching with ETags for efficient data transfer:

```python
from fastapi import FastAPI, Request, Response
from hashlib import md5
import json
from datetime import datetime, timedelta

app = FastAPI()

def generate_etag(data: dict) -> str:
    content = json.dumps(data, sort_keys=True)
    return md5(content.encode()).hexdigest()

@app.get("/items/{item_id}")
async def get_item_cached(item_id: int, request: Request, response: Response):
    # Simulate fetching item
    item = {
        "id": item_id,
        "name": f"Item {item_id}",
        "price": 99.99,
        "updated_at": "2024-01-01T00:00:00"
    }
    
    # Generate ETag
    etag = generate_etag(item)
    
    # Check if client has current version
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304)
    
    # Set caching headers
    response.headers["ETag"] = etag
    response.headers["Cache-Control"] = "public, max-age=3600"
    
    expires = datetime.utcnow() + timedelta(hours=1)
    response.headers["Expires"] = expires.strftime("%a, %d %b %Y %H:%M:%S GMT")
    
    return item

@app.get("/api/data")
async def get_cached_data(response: Response):
    data = {"timestamp": datetime.utcnow().isoformat(), "data": [1, 2, 3]}
    
    # Cache for 5 minutes
    response.headers["Cache-Control"] = "public, max-age=300"
    
    return data
```

Proper caching reduces server load and improves client performance.

## Conditional Responses

Return different responses based on content negotiation:

```python
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, HTMLResponse, PlainTextResponse
from typing import Union

app = FastAPI()

@app.get("/data/{item_id}")
async def get_data_negotiated(item_id: int, request: Request):
    data = {
        "id": item_id,
        "name": f"Item {item_id}",
        "description": "Sample item description"
    }
    
    accept = request.headers.get("accept", "application/json")
    
    if "text/html" in accept:
        html = f"""
        <html>
            <body>
                <h1>{data['name']}</h1>
                <p>ID: {data['id']}</p>
                <p>{data['description']}</p>
            </body>
        </html>
        """
        return HTMLResponse(content=html)
    
    elif "text/plain" in accept:
        text = f"ID: {data['id']}\nName: {data['name']}\nDescription: {data['description']}"
        return PlainTextResponse(content=text)
    
    else:
        return JSONResponse(content=data)
```

Content negotiation allows the same endpoint to serve multiple formats.

## Pagination Response Models

Build comprehensive pagination responses:

```python
from fastapi import FastAPI, Query
from pydantic import BaseModel, Field
from typing import List, Generic, TypeVar, Optional
from math import ceil

app = FastAPI()

T = TypeVar('T')

class PaginatedResponse(BaseModel, Generic[T]):
    items: List[T]
    total: int
    page: int
    page_size: int
    total_pages: int
    has_next: bool
    has_previous: bool
    next_page: Optional[int] = None
    previous_page: Optional[int] = None

class Item(BaseModel):
    id: int
    name: str
    price: float

def paginate(items: List[T], page: int, page_size: int) -> PaginatedResponse[T]:
    total = len(items)
    total_pages = ceil(total / page_size)
    start = (page - 1) * page_size
    end = start + page_size
    
    paginated_items = items[start:end]
    
    return PaginatedResponse(
        items=paginated_items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        has_next=page < total_pages,
        has_previous=page > 1,
        next_page=page + 1 if page < total_pages else None,
        previous_page=page - 1 if page > 1 else None
    )

@app.get("/items/", response_model=PaginatedResponse[Item])
async def list_items(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100)
):
    # Simulate database query
    all_items = [
        Item(id=i, name=f"Item {i}", price=float(i * 10))
        for i in range(1, 101)
    ]
    
    return paginate(all_items, page, page_size)
```

Generic pagination models work with any item type while providing comprehensive metadata.

## Nested and Complex Response Models

Handle deeply nested data structures:

```python
from pydantic import BaseModel, HttpUrl
from typing import List, Optional, Dict, Any
from datetime import datetime
from enum import Enum

class OrderStatus(str, Enum):
    pending = "pending"
    processing = "processing"
    shipped = "shipped"
    delivered = "delivered"

class Address(BaseModel):
    street: str
    city: str
    state: str
    zip_code: str
    country: str = "USA"

class ProductVariant(BaseModel):
    sku: str
    color: Optional[str] = None
    size: Optional[str] = None
    price: float

class OrderItem(BaseModel):
    product_id: int
    product_name: str
    variant: ProductVariant
    quantity: int
    unit_price: float
    subtotal: float

class ShippingInfo(BaseModel):
    carrier: str
    tracking_number: Optional[str] = None
    estimated_delivery: Optional[datetime] = None
    shipping_address: Address

class PaymentInfo(BaseModel):
    method: str
    last_four: str
    amount: float
    currency: str = "USD"
    transaction_id: str

class CustomerInfo(BaseModel):
    id: int
    name: str
    email: str
    phone: Optional[str] = None
    billing_address: Address

class OrderResponse(BaseModel):
    order_id: str
    order_number: int
    status: OrderStatus
    customer: CustomerInfo
    items: List[OrderItem]
    shipping: ShippingInfo
    payment: PaymentInfo
    subtotal: float
    tax: float
    shipping_cost: float
    total: float
    notes: Optional[str] = None
    metadata: Dict[str, Any] = {}
    created_at: datetime
    updated_at: datetime
    
    class Config:
        json_schema_extra = {
            "example": {
                "order_id": "ORD-2024-001",
                "order_number": 12345,
                "status": "processing",
                "customer": {
                    "id": 1,
                    "name": "John Doe",
                    "email": "john@example.com",
                    "billing_address": {
                        "street": "123 Main St",
                        "city": "Springfield",
                        "state": "IL",
                        "zip_code": "62701",
                        "country": "USA"
                    }
                },
                "items": [{
                    "product_id": 100,
                    "product_name": "T-Shirt",
                    "variant": {
                        "sku": "TSH-BLU-L",
                        "color": "Blue",
                        "size": "L",
                        "price": 29.99
                    },
                    "quantity": 2,
                    "unit_price": 29.99,
                    "subtotal": 59.98
                }],
                "shipping": {
                    "carrier": "UPS",
                    "tracking_number": "1Z999AA10123456784",
                    "shipping_address": {
                        "street": "123 Main St",
                        "city": "Springfield",
                        "state": "IL",
                        "zip_code": "62701",
                        "country": "USA"
                    }
                },
                "payment": {
                    "method": "credit_card",
                    "last_four": "4242",
                    "amount": 72.97,
                    "transaction_id": "txn_123456"
                },
                "subtotal": 59.98,
                "tax": 5.99,
                "shipping_cost": 7.00,
                "total": 72.97,
                "created_at": "2024-01-01T10:00:00Z",
                "updated_at": "2024-01-01T10:30:00Z"
            }
        }

@app.get("/orders/{order_id}", response_model=OrderResponse)
async def get_order(order_id: str):
    # Simulate complex order retrieval
    return {
        "order_id": order_id,
        "order_number": 12345,
        "status": OrderStatus.processing,
        "customer": {
            "id": 1,
            "name": "John Doe",
            "email": "john@example.com",
            "billing_address": {
                "street": "123 Main St",
                "city": "Springfield",
                "state": "IL",
                "zip_code": "62701"
            }
        },
        "items": [{
            "product_id": 100,
            "product_name": "T-Shirt",
            "variant": {
                "sku": "TSH-BLU-L",
                "color": "Blue",
                "size": "L",
                "price": 29.99
            },
            "quantity": 2,
            "unit_price": 29.99,
            "subtotal": 59.98
        }],
        "shipping": {
            "carrier": "UPS",
            "tracking_number": "1Z999AA10123456784",
            "shipping_address": {
                "street": "123 Main St",
                "city": "Springfield",
                "state": "IL",
                "zip_code": "62701"
            }
        },
        "payment": {
            "method": "credit_card",
            "last_four": "4242",
            "amount": 72.97,
            "currency": "USD",
            "transaction_id": "txn_123456"
        },
        "subtotal": 59.98,
        "tax": 5.99,
        "shipping_cost": 7.00,
        "total": 72.97,
        "created_at": datetime.utcnow(),
        "updated_at": datetime.utcnow()
    }
```

Complex nested models represent real-world business entities with proper typing and documentation.

## Error Response Models

Standardize error responses across your API:

```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from datetime import datetime

class ErrorDetail(BaseModel):
    field: Optional[str] = None
    message: str
    code: Optional[str] = None

class ErrorResponse(BaseModel):
    error: str
    message: str
    details: Optional[List[ErrorDetail]] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)
    path: Optional[str] = None
    request_id: Optional[str] = None

class ValidationError(BaseModel):
    loc: List[str]
    msg: str
    type: str

class ValidationErrorResponse(BaseModel):
    detail: List[ValidationError]

app = FastAPI()

@app.exception_handler(HTTPException)
async def http_exception_handler(request, exc: HTTPException):
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            error=exc.__class__.__name__,
            message=str(exc.detail),
            path=str(request.url.path),
            timestamp=datetime.utcnow()
        ).model_dump()
    )

@app.get("/items/{item_id}")
async def get_item_with_errors(item_id: int):
    if item_id < 1:
        raise HTTPException(
            status_code=400,
            detail="Item ID must be positive"
        )
    
    if item_id > 1000:
        raise HTTPException(
            status_code=404,
            detail="Item not found"
        )
    
    return {"id": item_id, "name": f"Item {item_id}"}
```

Consistent error responses improve API usability and debugging.

## Handling Empty Responses

Some endpoints don't need to return data:

```python
from fastapi import FastAPI, status

app = FastAPI()

@app.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_item(item_id: int):
    # Perform deletion
    return None

@app.post("/items/{item_id}/process", status_code=status.HTTP_202_ACCEPTED)
async def process_item(item_id: int):
    # Queue item for processing
    return None
```

Using appropriate status codes like 204 No Content or 202 Accepted communicates intent clearly without requiring response bodies.

## Building TaskFlow: Response Models

Now let's create comprehensive response models for TaskFlow. These models ensure we never expose sensitive data and provide consistent, well-structured responses.

### User Response Models

```python
# app/schemas/user.py (continued)
from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional

class UserResponse(UserBase):
    """User response model - excludes sensitive data"""
    id: int
    is_active: bool
    is_superuser: bool
    created_at: datetime
    updated_at: Optional[datetime] = None
    
    model_config = ConfigDict(from_attributes=True)

class UserDetail(UserResponse):
    """Detailed user response with additional information"""
    projects_count: Optional[int] = None
    tasks_count: Optional[int] = None
    teams_count: Optional[int] = None

class UserPublic(BaseModel):
    """Public user information (minimal data)"""
    id: int
    username: str
    full_name: Optional[str] = None
    
    model_config = ConfigDict(from_attributes=True)
```

### Project Response Models

```python
# app/schemas/project.py (continued)
from pydantic import BaseModel, ConfigDict
from datetime import datetime
from typing import Optional, List
from app.schemas.user import UserPublic

class ProjectResponse(ProjectBase):
    """Project response model"""
    id: int
    owner_id: int
    status: ProjectStatus
    created_at: datetime
    updated_at: Optional[datetime] = None
    
    model_config = ConfigDict(from_attributes=True)

class ProjectDetail(ProjectResponse):
    """Detailed project response with relationships"""
    owner: UserPublic
    members_count: int = 0
    tasks_count: int = 0
    completed_tasks_count: int = 0

class ProjectSummary(BaseModel):
    """Lightweight project summary"""
    id: int
    name: str
    status: ProjectStatus
    tasks_count: int
    
    model_config = ConfigDict(from_attributes=True)
```

### Task Response Models

```python
# app/schemas/task.py (continued)
from pydantic import BaseModel, ConfigDict
from datetime import datetime, date
from typing import Optional
from app.schemas.user import UserPublic
from app.schemas.project import ProjectSummary

class TaskResponse(TaskBase):
    """Task response model"""
    id: int
    project_id: int
    assigned_to_id: Optional[int] = None
    created_by_id: int
    created_at: datetime
    updated_at: Optional[datetime] = None
    
    model_config = ConfigDict(from_attributes=True)

class TaskDetail(TaskResponse):
    """Detailed task response with relationships"""
    project: ProjectSummary
    assigned_to: Optional[UserPublic] = None
    created_by: UserPublic
    is_overdue: bool = False
    
    @field_validator('is_overdue', mode='before')
    @classmethod
    def calculate_overdue(cls, v, info):
        """Calculate if task is overdue"""
        if info.data.get('due_date') and info.data.get('status') != TaskStatus.done:
            return info.data['due_date'] < date.today()
        return False

class TaskSummary(BaseModel):
    """Lightweight task summary"""
    id: int
    title: str
    status: TaskStatus
    priority: TaskPriority
    project_id: int
    assigned_to_id: Optional[int] = None
    
    model_config = ConfigDict(from_attributes=True)
```

### Using Response Models in Endpoints

```python
# app/api/routes/users.py
from fastapi import APIRouter, status
from app.schemas.user import UserCreate, UserResponse, UserDetail
from typing import List

router = APIRouter(prefix="/users", tags=["users"])

@router.post(
    "/",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new user",
    response_description="The created user"
)
async def create_user(user: UserCreate):
    """Register a new user account"""
    # Implementation here
    pass

@router.get(
    "/",
    response_model=List[UserResponse],
    summary="List all users"
)
async def list_users(skip: int = 0, limit: int = 100):
    """Get a list of all users"""
    # Implementation here
    pass

@router.get(
    "/{user_id}",
    response_model=UserDetail,
    summary="Get user details"
)
async def get_user(user_id: int):
    """Get detailed information about a specific user"""
    # Implementation here
    pass
```

### Nested Response Models

```python
# app/api/routes/projects.py
from fastapi import APIRouter, status
from app.schemas.project import ProjectCreate, ProjectDetail, ProjectSummary
from app.schemas.task import TaskSummary
from typing import List

router = APIRouter(prefix="/projects", tags=["projects"])

@router.get(
    "/{project_id}",
    response_model=ProjectDetail,
    summary="Get project details"
)
async def get_project(project_id: int):
    """Get detailed project information including statistics"""
    # Returns project with owner, member count, task count, etc.
    pass

@router.get(
    "/{project_id}/tasks",
    response_model=List[TaskSummary],
    summary="Get project tasks"
)
async def get_project_tasks(project_id: int):
    """Get all tasks for a project"""
    # Returns list of task summaries
    pass
```

### Response Model Configuration

```python
# app/schemas/common.py
from pydantic import BaseModel, ConfigDict
from typing import Generic, TypeVar, List

T = TypeVar('T')

class PaginatedResponse(BaseModel, Generic[T]):
    """Generic paginated response"""
    items: List[T]
    total: int
    page: int
    page_size: int
    pages: int

class MessageResponse(BaseModel):
    """Standard message response"""
    message: str
    detail: Optional[str] = None

# Usage
from app.schemas.project import ProjectSummary
from app.schemas.common import PaginatedResponse

@router.get(
    "/",
    response_model=PaginatedResponse[ProjectSummary],
    summary="List projects with pagination"
)
async def list_projects(page: int = 1, page_size: int = 20):
    """Get paginated list of projects"""
    # Returns paginated response
    pass
```

### Status Codes in TaskFlow

```python
# app/api/routes/tasks.py
from fastapi import APIRouter, status, HTTPException
from app.schemas.task import TaskCreate, TaskResponse, TaskDetail

router = APIRouter(prefix="/tasks", tags=["tasks"])

@router.post(
    "/",
    response_model=TaskResponse,
    status_code=status.HTTP_201_CREATED
)
async def create_task(task: TaskCreate):
    """Create a new task"""
    # Returns 201 Created
    pass

@router.delete(
    "/{task_id}",
    status_code=status.HTTP_204_NO_CONTENT
)
async def delete_task(task_id: int):
    """Delete a task"""
    # Returns 204 No Content
    pass

@router.patch(
    "/{task_id}/complete",
    response_model=TaskResponse,
    status_code=status.HTTP_200_OK
)
async def complete_task(task_id: int):
    """Mark a task as completed"""
    # Returns 200 OK with updated task
    pass
```

These response models ensure:
- **Security**: Passwords and sensitive data never appear in responses
- **Consistency**: All endpoints return data in the same structure
- **Documentation**: Automatic API docs show exact response shapes
- **Type Safety**: IDE support and runtime validation
- **Flexibility**: Different detail levels for different use cases

## What's Next for TaskFlow

In the next chapter, we'll implement dependency injection for TaskFlow. This will allow us to:
- Manage database connections efficiently
- Implement authentication and authorization
- Create reusable services for business logic
- Handle pagination and filtering consistently

Response models are your API's public interface. They ensure consistency, security, and clear documentation. The next chapter explores dependency injection, a powerful pattern for organizing code and managing shared resources like database connections.
