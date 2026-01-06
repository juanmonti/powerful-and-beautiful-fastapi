# Chapter 2: Getting Started: Your First FastAPI Application

## Setting Up Your Development Environment

Creating a proper development environment is crucial for productive FastAPI development. We'll use virtual environments to isolate our project dependencies and ensure reproducibility across different machines.

First, create a new directory for your project and navigate into it. Then create and activate a virtual environment:

```bash
mkdir fastapi-project
cd fastapi-project
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

With your virtual environment activated, install FastAPI and Uvicorn, the ASGI server we'll use to run our application:

```bash
pip install fastapi uvicorn[standard]
```

The `standard` extra for Uvicorn includes recommended dependencies for production use, including performance enhancements and additional protocol support.

## Your First Application

Let's create a file named `main.py` and build a simple but functional API:

```python
from fastapi import FastAPI

app = FastAPI(
    title="My First API",
    description="A comprehensive API built with FastAPI",
    version="1.0.0"
)

@app.get("/")
async def root():
    return {"message": "Hello, World!"}

@app.get("/health")
async def health_check():
    return {"status": "healthy"}
```

This minimal application demonstrates FastAPI's clean syntax. The `FastAPI` class initializes your application with metadata that appears in the automatic documentation. The `@app.get()` decorator registers a function as a handler for GET requests to the specified path.

Run the application with:

```bash
uvicorn main:app --reload
```

The `--reload` flag enables auto-reload during development, restarting the server whenever you modify your code. Visit `http://localhost:8000` in your browser to see your API in action. More impressively, navigate to `http://localhost:8000/docs` to see the automatically generated interactive documentation.

## Understanding Path Operations

Path operations are the core of your API. They define how your application responds to different HTTP methods and URL paths. Let's expand our application with various operation types:

```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel

app = FastAPI()

class Book(BaseModel):
    title: str
    author: str
    pages: int
    published_year: int

books_db = []

@app.post("/books/", status_code=201)
async def create_book(book: Book):
    books_db.append(book)
    return book

@app.get("/books/")
async def list_books(skip: int = 0, limit: int = 10):
    return books_db[skip:skip + limit]

@app.get("/books/{book_id}")
async def get_book(book_id: int):
    if book_id < 0 or book_id >= len(books_db):
        raise HTTPException(status_code=404, detail="Book not found")
    return books_db[book_id]

@app.put("/books/{book_id}")
async def update_book(book_id: int, book: Book):
    if book_id < 0 or book_id >= len(books_db):
        raise HTTPException(status_code=404, detail="Book not found")
    books_db[book_id] = book
    return book

@app.delete("/books/{book_id}", status_code=204)
async def delete_book(book_id: int):
    if book_id < 0 or book_id >= len(books_db):
        raise HTTPException(status_code=404, detail="Book not found")
    books_db.pop(book_id)
    return None
```

This example implements a complete CRUD API for managing books. Notice how we specify status codes, raise HTTP exceptions for error cases, and use Pydantic models for request validation.

## Advanced Path Operations

Let's explore more sophisticated routing patterns and parameter handling:

```python
# Complex path patterns
@app.get("/files/{file_path:path}")
async def get_file(file_path: str):
    """Handle arbitrary path segments"""
    return {"file_path": file_path}

# Example: /files/documents/2024/report.pdf
# Returns: {"file_path": "documents/2024/report.pdf"}

# Multiple path parameters with constraints
@app.get("/organizations/{org_id}/projects/{project_id}/tasks/{task_id}")
async def get_task(
    org_id: int = Path(..., ge=1),
    project_id: int = Path(..., ge=1),
    task_id: int = Path(..., ge=1)
):
    return {
        "organization": org_id,
        "project": project_id,
        "task": task_id
    }

# Enum-based path parameters for fixed choices
class ReportFormat(str, Enum):
    json = "json"
    csv = "csv"
    xml = "xml"
    pdf = "pdf"

@app.get("/reports/{report_id}/export/{format}")
async def export_report(
    report_id: int,
    format: ReportFormat
):
    """Export report in specified format"""
    return {
        "report_id": report_id,
        "format": format,
        "download_url": f"/downloads/{report_id}.{format.value}"
    }
```

## Path Parameters and Query Parameters

FastAPI distinguishes between path parameters and query parameters automatically based on your function signature. Path parameters are part of the URL path itself, while query parameters follow the question mark.

```python
from fastapi import FastAPI, Query
from typing import List

app = FastAPI()

@app.get("/items/{item_id}")
async def read_item(
    item_id: int,
    q: str | None = Query(None, max_length=50),
    tags: List[str] = Query([])
):
    result = {"item_id": item_id}
    if q:
        result["q"] = q
    if tags:
        result["tags"] = tags
    return result
```

Here, `item_id` is a path parameter because it appears in the path template. The `q` and `tags` parameters are query parameters. We use the `Query` function to add additional validation constraints, like maximum length for strings or accepting multiple values for lists.

## Request Body Deep Dive

Request bodies carry complex data structures from clients to your API. FastAPI uses Pydantic models to define, validate, and document these structures:

```python
from pydantic import BaseModel, Field, EmailStr
from datetime import datetime

class Address(BaseModel):
    street: str
    city: str
    country: str
    postal_code: str

class User(BaseModel):
    username: str = Field(..., min_length=3, max_length=20)
    email: EmailStr
    full_name: str | None = None
    address: Address
    created_at: datetime = Field(default_factory=datetime.now)
    is_active: bool = True

@app.post("/users/")
async def create_user(user: User):
    return {
        "message": "User created successfully",
        "user": user
    }
```

The `Field` function adds validation rules and metadata to model attributes. The `EmailStr` type from Pydantic validates email format. Nested models like `Address` allow you to structure complex data hierarchically.

## Handling Multiple Parameters

Real-world endpoints often need to handle path parameters, query parameters, and request bodies simultaneously. FastAPI makes this straightforward:

```python
from fastapi import FastAPI, Body

app = FastAPI()

class Item(BaseModel):
    name: str
    description: str | None = None
    price: float

@app.put("/items/{item_id}")
async def update_item(
    item_id: int,
    item: Item,
    q: str | None = None,
    importance: int = Body(..., ge=1, le=5)
):
    result = {"item_id": item_id, "item": item}
    if q:
        result["q"] = q
    result["importance"] = importance
    return result
```

This endpoint accepts a path parameter, a request body, a query parameter, and an additional body parameter. FastAPI determines where each parameter comes from based on its type and any explicit declarations like `Body()`.

## Response Models and Status Codes

Controlling your API's responses is as important as handling requests. FastAPI provides several mechanisms for this:

```python
from fastapi import FastAPI, status
from pydantic import BaseModel

app = FastAPI()

class UserCreate(BaseModel):
    username: str
    email: str
    password: str

class UserResponse(BaseModel):
    username: str
    email: str
    id: int

@app.post(
    "/users/",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
async def create_user(user: UserCreate):
    # In a real app, hash the password and save to database
    new_user = {
        "username": user.username,
        "email": user.email,
        "id": 1
    }
    return new_user
```

The `response_model` parameter ensures that only the specified fields are returned, even if the function returns additional data. This is crucial for security—notice how the password from `UserCreate` never appears in the response.

## Configuration and Settings

As your application grows, you'll need to manage configuration. Pydantic's settings management integrates perfectly with FastAPI:

```python
from pydantic_settings import BaseSettings
from functools import lru_cache

class Settings(BaseSettings):
    app_name: str = "My API"
    admin_email: str
    items_per_page: int = 50
    debug: bool = False
    
    class Config:
        env_file = ".env"

@lru_cache()
def get_settings():
    return Settings()

@app.get("/info")
async def info():
    settings = get_settings()
    return {
        "app_name": settings.app_name,
        "admin_email": settings.admin_email
    }
```

The `lru_cache` decorator ensures that settings are loaded only once, improving performance. Create a `.env` file in your project root to store environment-specific values.

## Error Handling Patterns

Robust APIs handle errors gracefully. FastAPI provides multiple approaches for error handling:

```python
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

app = FastAPI()

class CustomException(Exception):
    def __init__(self, name: str):
        self.name = name

@app.exception_handler(CustomException)
async def custom_exception_handler(request: Request, exc: CustomException):
    return JSONResponse(
        status_code=418,
        content={"message": f"Oops! {exc.name} did something wrong."}
    )

@app.get("/items/{item_id}")
async def read_item(item_id: int):
    if item_id == 0:
        raise HTTPException(
            status_code=400,
            detail="Item ID cannot be zero"
        )
    if item_id < 0:
        raise CustomException(name="negative_id")
    return {"item_id": item_id}
```

Custom exception handlers allow you to maintain consistent error responses across your application while keeping your business logic clean.

## Working with Different Content Types

FastAPI handles various content types and request formats:

```python
from fastapi import FastAPI, File, UploadFile, Form
from typing import List

app = FastAPI()

@app.post("/upload/")
async def upload_file(file: UploadFile):
    """Handle file uploads"""
    contents = await file.read()
    return {
        "filename": file.filename,
        "content_type": file.content_type,
        "size": len(contents)
    }

@app.post("/upload/multiple/")
async def upload_multiple_files(files: List[UploadFile]):
    """Handle multiple file uploads"""
    return {
        "filenames": [file.filename for file in files],
        "total_files": len(files)
    }

@app.post("/login/form")
async def login_form(
    username: str = Form(...),
    password: str = Form(...)
):
    """Handle form data (application/x-www-form-urlencoded)"""
    return {"username": username, "authenticated": True}

@app.post("/profile/")
async def create_profile(
    name: str = Form(...),
    email: str = Form(...),
    avatar: UploadFile = File(None)
):
    """Mix form data with file uploads"""
    result = {
        "name": name,
        "email": email
    }
    
    if avatar:
        result["avatar_filename"] = avatar.filename
    
    return result

# Working with raw request bodies
from fastapi import Request

@app.post("/webhook/")
async def webhook(request: Request):
    """Handle raw request body"""
    body = await request.body()
    return {
        "content_type": request.headers.get("content-type"),
        "body_length": len(body)
    }
```

## Request Context and State

Access request metadata and manage application state:

```python
from fastapi import FastAPI, Request, Depends
from typing import Dict
import time

app = FastAPI()

# Middleware to add request timing
@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = str(process_time)
    return response

@app.get("/request-info")
async def get_request_info(request: Request):
    """Access request metadata"""
    return {
        "method": request.method,
        "url": str(request.url),
        "headers": dict(request.headers),
        "query_params": dict(request.query_params),
        "path_params": dict(request.path_params),
        "client": {
            "host": request.client.host if request.client else None,
            "port": request.client.port if request.client else None
        },
        "cookies": dict(request.cookies)
    }

# Application state management
@app.on_event("startup")
async def startup_event():
    app.state.start_time = datetime.now()
    app.state.request_count = 0

@app.get("/stats")
async def get_stats(request: Request):
    """Access application state"""
    request.app.state.request_count += 1
    uptime = datetime.now() - request.app.state.start_time
    
    return {
        "uptime_seconds": uptime.total_seconds(),
        "request_count": request.app.state.request_count,
        "start_time": request.app.state.start_time.isoformat()
    }
```

## Building a Mini REST API

Let's create a complete mini-application to solidify the concepts:

```python
from fastapi import FastAPI, HTTPException, status
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime
import uuid

app = FastAPI(title="Task Manager API")

# Models
class Task(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    title: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    completed: bool = False
    priority: int = Field(1, ge=1, le=5)
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: Optional[datetime] = None
    due_date: Optional[datetime] = None

class TaskCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = Field(None, max_length=500)
    priority: int = Field(1, ge=1, le=5)
    due_date: Optional[datetime] = None

class TaskUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=100)
    description: Optional[str] = None
    completed: Optional[bool] = None
    priority: Optional[int] = Field(None, ge=1, le=5)
    due_date: Optional[datetime] = None

# Storage
tasks: Dict[str, Task] = {}

# Endpoints
@app.post("/tasks/", response_model=Task, status_code=status.HTTP_201_CREATED)
async def create_task(task: TaskCreate):
    """Create a new task"""
    new_task = Task(**task.dict())
    tasks[new_task.id] = new_task
    return new_task

@app.get("/tasks/", response_model=List[Task])
async def list_tasks(
    completed: Optional[bool] = None,
    min_priority: Optional[int] = Query(None, ge=1, le=5),
    skip: int = 0,
    limit: int = 100
):
    """List all tasks with optional filtering"""
    result = list(tasks.values())
    
    if completed is not None:
        result = [t for t in result if t.completed == completed]
    
    if min_priority is not None:
        result = [t for t in result if t.priority >= min_priority]
    
    return result[skip:skip + limit]

@app.get("/tasks/{task_id}", response_model=Task)
async def get_task(task_id: str):
    """Get a specific task"""
    if task_id not in tasks:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Task {task_id} not found"
        )
    return tasks[task_id]

@app.put("/tasks/{task_id}", response_model=Task)
async def update_task(task_id: str, task_update: TaskUpdate):
    """Update a task"""
    if task_id not in tasks:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    
    task = tasks[task_id]
    update_data = task_update.dict(exclude_unset=True)
    
    for field, value in update_data.items():
        setattr(task, field, value)
    
    task.updated_at = datetime.now()
    return task

@app.delete("/tasks/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: str):
    """Delete a task"""
    if task_id not in tasks:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    
    del tasks[task_id]
    return None

@app.patch("/tasks/{task_id}/complete", response_model=Task)
async def mark_complete(task_id: str):
    """Mark a task as completed"""
    if task_id not in tasks:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND)
    
    task = tasks[task_id]
    task.completed = True
    task.updated_at = datetime.now()
    return task

@app.get("/tasks/stats/summary")
async def get_summary():
    """Get task statistics"""
    total = len(tasks)
    completed = sum(1 for t in tasks.values() if t.completed)
    by_priority = {}
    
    for task in tasks.values():
        priority = task.priority
        by_priority[priority] = by_priority.get(priority, 0) + 1
    
    return {
        "total_tasks": total,
        "completed": completed,
        "pending": total - completed,
        "completion_rate": (completed / total * 100) if total > 0 else 0,
        "by_priority": by_priority
    }
```

## Building TaskFlow: Getting Started

Throughout this book, we'll build **TaskFlow**, a complete project and task management API. This real-world application will demonstrate all the concepts we cover, from basic routing to advanced production patterns.

Let's start by setting up the initial structure of TaskFlow:

```python
# app/main.py
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(
    title="TaskFlow API",
    description="A comprehensive project and task management system",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify actual origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    """Root endpoint with API information"""
    return {
        "name": "TaskFlow API",
        "version": "1.0.0",
        "description": "Project and task management system",
        "docs": "/docs"
    }

@app.get("/health")
async def health_check():
    """Health check endpoint for monitoring"""
    return {
        "status": "healthy",
        "service": "taskflow-api"
    }
```

This is our foundation. We have a FastAPI application with basic configuration, CORS enabled for frontend integration, and two essential endpoints: a root endpoint that provides API information and a health check endpoint for monitoring.

The health check endpoint is crucial for production deployments, as load balancers and monitoring systems use it to verify service availability.

## Project Structure

Let's organize our code properly from the start:

```
taskflow/
├── app/
│   ├── __init__.py
│   ├── main.py          # Application entry point
│   └── config.py        # Configuration settings
├── requirements.txt
└── README.md
```

```python
# app/config.py
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    app_name: str = "TaskFlow API"
    debug: bool = False
    version: str = "1.0.0"
    
    class Config:
        env_file = ".env"

settings = Settings()
```

```python
# app/main.py (updated)
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.config import settings

app = FastAPI(
    title=settings.app_name,
    description="A comprehensive project and task management system",
    version=settings.version,
    debug=settings.debug
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {
        "name": settings.app_name,
        "version": settings.version,
        "status": "running"
    }

@app.get("/health")
async def health_check():
    return {"status": "healthy"}
```

Run the application:

```bash
uvicorn app.main:app --reload
```

Visit `http://localhost:8000/docs` to see the interactive API documentation. You'll see our two endpoints with their schemas automatically generated.

## What's Next for TaskFlow

In the next chapter, we'll add Pydantic models for users, projects, and tasks. These models will define the structure of our data and provide automatic validation. We'll create:

- User models (registration, login, profile)
- Project models (creation, updates)
- Task models (assignment, status tracking)

Each model will include proper validation rules, ensuring data integrity from the moment it enters our API.

## Moving Forward

This chapter established the foundation for FastAPI development. You've learned to create applications, define path operations, handle various parameter types, and manage responses. We've also started building TaskFlow, our real-world application that will grow throughout this book.

The next chapter will dive deeper into request validation and Pydantic's powerful features, showing you how to build robust data models that ensure data integrity throughout your application. We'll apply these concepts to TaskFlow, creating the data models that will power our project management system.
