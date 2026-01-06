# Chapter 6: Database Integration and ORMs

## Choosing Your Database Strategy

FastAPI is database-agnostic, allowing you to use any database system and access pattern that fits your needs. You can use ORMs like SQLAlchemy for object-relational mapping, query builders like Databases for more control, or even raw database drivers for maximum performance. The choice depends on your application's complexity, team expertise, and performance requirements.

For this chapter, we'll explore SQL databases using SQLAlchemy, one of the most mature and flexible Python ORMs. The patterns we discuss apply broadly to other database solutions as well.

## Setting Up SQLAlchemy

Modern SQLAlchemy 2.0 provides excellent async support, making it perfect for FastAPI:

```python
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.ext.asyncio import async_sessionmaker
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from typing import AsyncGenerator

DATABASE_URL = "postgresql+asyncpg://user:password@localhost/dbname"

engine = create_async_engine(DATABASE_URL, echo=True, future=True)
async_session_maker = async_sessionmaker(engine, expire_on_commit=False)

class Base(DeclarativeBase):
    pass

async def get_db() -> AsyncGenerator[AsyncSession, None]:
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

This setup creates an async engine and session maker. The `get_db` dependency provides database sessions to path operations, automatically handling commits, rollbacks, and cleanup.

## Defining Models

SQLAlchemy models define your database schema and provide the ORM interface:

```python
from sqlalchemy import String, Text, Integer, Float, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from datetime import datetime
from typing import Optional, List

class User(Base):
    __tablename__ = "users"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    email: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(100))
    full_name: Mapped[Optional[str]] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    
    posts: Mapped[List["Post"]] = relationship(back_populates="author")

class Post(Base):
    __tablename__ = "posts"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    content: Mapped[str] = mapped_column(Text)
    published: Mapped[bool] = mapped_column(Boolean, default=False)
    author_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)
    
    author: Mapped["User"] = relationship(back_populates="posts")
```

These models use SQLAlchemy 2.0's new `Mapped` type annotation syntax, which provides better type checking and IDE support.

## Pydantic Schemas for Models

Separate your database models from API schemas:

```python
from pydantic import BaseModel, EmailStr, ConfigDict
from datetime import datetime
from typing import Optional, List

class UserBase(BaseModel):
    username: str
    email: EmailStr
    full_name: Optional[str] = None

class UserCreate(UserBase):
    password: str

class UserUpdate(BaseModel):
    username: Optional[str] = None
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    password: Optional[str] = None

class UserInDB(UserBase):
    id: int
    is_active: bool
    is_superuser: bool
    created_at: datetime
    
    model_config = ConfigDict(from_attributes=True)

class PostBase(BaseModel):
    title: str
    content: str
    published: bool = False

class PostCreate(PostBase):
    pass

class PostUpdate(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    published: Optional[bool] = None

class PostInDB(PostBase):
    id: int
    author_id: int
    created_at: datetime
    updated_at: Optional[datetime] = None
    
    model_config = ConfigDict(from_attributes=True)

class PostWithAuthor(PostInDB):
    author: UserInDB
```

The `from_attributes=True` configuration allows Pydantic to read data from ORM model attributes.

## CRUD Operations

Implement reusable CRUD operations:

```python
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, delete
from typing import Optional, List

class UserCRUD:
    @staticmethod
    async def create(db: AsyncSession, user_data: UserCreate) -> User:
        # In production, hash the password properly
        hashed_password = f"hashed_{user_data.password}"
        db_user = User(
            username=user_data.username,
            email=user_data.email,
            full_name=user_data.full_name,
            hashed_password=hashed_password
        )
        db.add(db_user)
        await db.flush()
        await db.refresh(db_user)
        return db_user
    
    @staticmethod
    async def get(db: AsyncSession, user_id: int) -> Optional[User]:
        result = await db.execute(select(User).where(User.id == user_id))
        return result.scalar_one_or_none()
    
    @staticmethod
    async def get_by_email(db: AsyncSession, email: str) -> Optional[User]:
        result = await db.execute(select(User).where(User.email == email))
        return result.scalar_one_or_none()
    
    @staticmethod
    async def get_all(
        db: AsyncSession,
        skip: int = 0,
        limit: int = 100
    ) -> List[User]:
        result = await db.execute(select(User).offset(skip).limit(limit))
        return list(result.scalars().all())
    
    @staticmethod
    async def update(
        db: AsyncSession,
        user_id: int,
        user_data: UserUpdate
    ) -> Optional[User]:
        update_data = user_data.model_dump(exclude_unset=True)
        if not update_data:
            return await UserCRUD.get(db, user_id)
        
        await db.execute(
            update(User)
            .where(User.id == user_id)
            .values(**update_data)
        )
        return await UserCRUD.get(db, user_id)
    
    @staticmethod
    async def delete(db: AsyncSession, user_id: int) -> bool:
        result = await db.execute(delete(User).where(User.id == user_id))
        return result.rowcount > 0
```

These CRUD operations provide a clean interface between your API endpoints and database operations.

## API Endpoints with Database

Now let's integrate everything into API endpoints:

```python
from fastapi import FastAPI, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

app = FastAPI()

@app.post("/users/", response_model=UserInDB, status_code=status.HTTP_201_CREATED)
async def create_user(
    user: UserCreate,
    db: AsyncSession = Depends(get_db)
):
    existing_user = await UserCRUD.get_by_email(db, user.email)
    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )
    
    db_user = await UserCRUD.create(db, user)
    return db_user

@app.get("/users/", response_model=List[UserInDB])
async def list_users(
    skip: int = 0,
    limit: int = 100,
    db: AsyncSession = Depends(get_db)
):
    users = await UserCRUD.get_all(db, skip=skip, limit=limit)
    return users

@app.get("/users/{user_id}", response_model=UserInDB)
async def get_user(
    user_id: int,
    db: AsyncSession = Depends(get_db)
):
    user = await UserCRUD.get(db, user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@app.put("/users/{user_id}", response_model=UserInDB)
async def update_user(
    user_id: int,
    user_update: UserUpdate,
    db: AsyncSession = Depends(get_db)
):
    user = await UserCRUD.update(db, user_id, user_update)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user

@app.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int,
    db: AsyncSession = Depends(get_db)
):
    success = await UserCRUD.delete(db, user_id)
    if not success:
        raise HTTPException(status_code=404, detail="User not found")
    return None
```

The database session dependency handles all connection management automatically.

## Relationships and Joins

Working with related data requires careful query construction:

```python
from sqlalchemy.orm import selectinload

class PostCRUD:
    @staticmethod
    async def create(
        db: AsyncSession,
        post_data: PostCreate,
        author_id: int
    ) -> Post:
        db_post = Post(**post_data.model_dump(), author_id=author_id)
        db.add(db_post)
        await db.flush()
        await db.refresh(db_post)
        return db_post
    
    @staticmethod
    async def get_with_author(
        db: AsyncSession,
        post_id: int
    ) -> Optional[Post]:
        result = await db.execute(
            select(Post)
            .options(selectinload(Post.author))
            .where(Post.id == post_id)
        )
        return result.scalar_one_or_none()
    
    @staticmethod
    async def get_user_posts(
        db: AsyncSession,
        user_id: int,
        skip: int = 0,
        limit: int = 100
    ) -> List[Post]:
        result = await db.execute(
            select(Post)
            .where(Post.author_id == user_id)
            .offset(skip)
            .limit(limit)
        )
        return list(result.scalars().all())

@app.post("/posts/", response_model=PostInDB, status_code=status.HTTP_201_CREATED)
async def create_post(
    post: PostCreate,
    current_user: UserInDB = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    db_post = await PostCRUD.create(db, post, current_user.id)
    return db_post

@app.get("/posts/{post_id}", response_model=PostWithAuthor)
async def get_post(
    post_id: int,
    db: AsyncSession = Depends(get_db)
):
    post = await PostCRUD.get_with_author(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    return post
```

The `selectinload` option efficiently loads related data, avoiding N+1 query problems.

## Transactions and Error Handling

Complex operations often require transactions:

```python
from sqlalchemy.exc import IntegrityError

@app.post("/users/{user_id}/publish-posts")
async def publish_user_posts(
    user_id: int,
    db: AsyncSession = Depends(get_db)
):
    try:
        user = await UserCRUD.get(db, user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        
        # Update all user's posts
        await db.execute(
            update(Post)
            .where(Post.author_id == user_id, Post.published == False)
            .values(published=True)
        )
        
        # The session will automatically commit on exit
        return {"message": f"Published all posts for user {user_id}"}
    
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(
            status_code=400,
            detail="Database integrity error"
        )
```

The `get_db` dependency automatically manages transaction boundaries, committing on success and rolling back on errors.

## Database Migrations with Alembic

Alembic manages database schema changes:

```bash
# Initialize Alembic
alembic init alembic

# Create a migration
alembic revision --autogenerate -m "Create users and posts tables"

# Apply migrations
alembic upgrade head
```

Configure Alembic to use your async engine in `alembic/env.py`:

```python
from sqlalchemy.ext.asyncio import create_async_engine
from your_app.database import Base
import asyncio

def run_migrations_online():
    connectable = create_async_engine(DATABASE_URL)
    
    async def do_run_migrations():
        async with connectable.connect() as connection:
            await connection.run_sync(do_run_migrations_sync)
    
    asyncio.run(do_run_migrations())
```

Migrations ensure your database schema stays synchronized with your models across environments.

## Connection Pooling and Performance

Configure connection pooling for production:

```python
from sqlalchemy.ext.asyncio import create_async_engine

engine = create_async_engine(
    DATABASE_URL,
    pool_size=20,
    max_overflow=0,
    pool_pre_ping=True,
    pool_recycle=3600,
    echo=False
)
```

These settings optimize connection usage, prevent stale connections, and improve application performance under load.

## Complex Queries with Filters

Build dynamic queries based on filter parameters:

```python
from sqlalchemy import select, and_, or_
from typing import Optional
from datetime import datetime

class PostFilter(BaseModel):
    search: Optional[str] = None
    author_id: Optional[int] = None
    published: Optional[bool] = None
    created_after: Optional[datetime] = None
    created_before: Optional[datetime] = None
    tags: Optional[List[str]] = None

async def get_posts_filtered(
    db: AsyncSession,
    filters: PostFilter,
    skip: int = 0,
    limit: int = 100
) -> List[Post]:
    query = select(Post)
    
    conditions = []
    
    if filters.search:
        search_term = f"%{filters.search}%"
        conditions.append(
            or_(
                Post.title.ilike(search_term),
                Post.content.ilike(search_term)
            )
        )
    
    if filters.author_id:
        conditions.append(Post.author_id == filters.author_id)
    
    if filters.published is not None:
        conditions.append(Post.published == filters.published)
    
    if filters.created_after:
        conditions.append(Post.created_at >= filters.created_after)
    
    if filters.created_before:
        conditions.append(Post.created_at <= filters.created_before)
    
    if conditions:
        query = query.where(and_(*conditions))
    
    query = query.offset(skip).limit(limit)
    result = await db.execute(query)
    return list(result.scalars().all())

@app.get("/posts/search", response_model=List[PostInDB])
async def search_posts(
    search: Optional[str] = None,
    author_id: Optional[int] = None,
    published: Optional[bool] = None,
    created_after: Optional[datetime] = None,
    created_before: Optional[datetime] = None,
    skip: int = 0,
    limit: int = 100,
    db: AsyncSession = Depends(get_db)
):
    filters = PostFilter(
        search=search,
        author_id=author_id,
        published=published,
        created_after=created_after,
        created_before=created_before
    )
    
    posts = await get_posts_filtered(db, filters, skip, limit)
    return posts
```

Dynamic query building enables flexible search and filtering without code duplication.

## Aggregations and Analytics

Perform database aggregations:

```python
from sqlalchemy import func, select
from datetime import datetime, timedelta

@app.get("/analytics/posts")
async def get_post_analytics(
    db: AsyncSession = Depends(get_db),
    days: int = 30
):
    cutoff_date = datetime.utcnow() - timedelta(days=days)
    
    # Total posts by author
    posts_by_author = await db.execute(
        select(
            User.username,
            func.count(Post.id).label('post_count')
        )
        .join(Post, User.id == Post.author_id)
        .where(Post.created_at >= cutoff_date)
        .group_by(User.username)
        .order_by(func.count(Post.id).desc())
        .limit(10)
    )
    
    # Posts per day
    posts_per_day = await db.execute(
        select(
            func.date(Post.created_at).label('date'),
            func.count(Post.id).label('count')
        )
        .where(Post.created_at >= cutoff_date)
        .group_by(func.date(Post.created_at))
        .order_by(func.date(Post.created_at))
    )
    
    # Average post length
    avg_length = await db.execute(
        select(func.avg(func.length(Post.content)).label('avg_length'))
    )
    
    return {
        "top_authors": [
            {"username": row.username, "posts": row.post_count}
            for row in posts_by_author
        ],
        "posts_timeline": [
            {"date": str(row.date), "count": row.count}
            for row in posts_per_day
        ],
        "avg_post_length": avg_length.scalar()
    }
```

Aggregation queries provide insights without loading all data into memory.

## Bulk Operations

Efficiently handle bulk inserts and updates:

```python
from sqlalchemy import insert, update

@app.post("/posts/bulk-create")
async def bulk_create_posts(
    posts_data: List[PostCreate],
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    if len(posts_data) > 100:
        raise HTTPException(
            status_code=400,
            detail="Maximum 100 posts per request"
        )
    
    # Prepare data for bulk insert
    posts_to_insert = [
        {
            "title": post.title,
            "content": post.content,
            "published": post.published,
            "author_id": current_user.id,
            "created_at": datetime.utcnow()
        }
        for post in posts_data
    ]
    
    # Execute bulk insert
    result = await db.execute(
        insert(Post).returning(Post.id),
        posts_to_insert
    )
    
    created_ids = [row.id for row in result]
    
    return {
        "created_count": len(created_ids),
        "ids": created_ids
    }

@app.put("/posts/bulk-publish")
async def bulk_publish_posts(
    post_ids: List[int],
    db: AsyncSession = Depends(get_db)
):
    if len(post_ids) > 100:
        raise HTTPException(
            status_code=400,
            detail="Maximum 100 posts per request"
        )
    
    result = await db.execute(
        update(Post)
        .where(Post.id.in_(post_ids))
        .values(published=True, updated_at=datetime.utcnow())
    )
    
    return {"updated_count": result.rowcount}
```

Bulk operations dramatically improve performance when working with multiple records.

## Database Transactions

Handle complex multi-step operations:

```python
from sqlalchemy.exc import IntegrityError

@app.post("/orders/complete")
async def complete_order(
    order_id: int,
    db: AsyncSession = Depends(get_db)
):
    try:
        # Fetch order
        order = await OrderCRUD.get(db, order_id)
        if not order:
            raise HTTPException(status_code=404, detail="Order not found")
        
        if order.status == "completed":
            raise HTTPException(status_code=400, detail="Order already completed")
        
        # Update inventory
        for item in order.items:
            product = await ProductCRUD.get(db, item.product_id)
            if product.stock < item.quantity:
                raise HTTPException(
                    status_code=400,
                    detail=f"Insufficient stock for product {product.name}"
                )
            
            await db.execute(
                update(Product)
                .where(Product.id == product.id)
                .values(stock=Product.stock - item.quantity)
            )
        
        # Update order status
        await db.execute(
            update(Order)
            .where(Order.id == order_id)
            .values(status="completed", completed_at=datetime.utcnow())
        )
        
        # Create invoice
        invoice = Invoice(
            order_id=order_id,
            total_amount=order.total_amount,
            created_at=datetime.utcnow()
        )
        db.add(invoice)
        
        await db.commit()
        
        return {"status": "success", "order_id": order_id}
        
    except IntegrityError as e:
        await db.rollback()
        raise HTTPException(status_code=400, detail="Database integrity error")
    except Exception as e:
        await db.rollback()
        raise
```

Transactions ensure all operations complete successfully or none do, maintaining data consistency.

## Building TaskFlow: Database Models and Integration

Let's implement the complete database layer for TaskFlow using SQLAlchemy 2.0 with async support.

### Database Models

```python
# app/models/user.py
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Boolean, DateTime
from datetime import datetime
from typing import Optional, List
from app.core.database import Base

class User(Base):
    __tablename__ = "users"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[Optional[str]] = mapped_column(String(100))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)
    
    # Relationships
    owned_projects: Mapped[List["Project"]] = relationship(
        "Project",
        foreign_keys="Project.owner_id",
        back_populates="owner"
    )
    created_tasks: Mapped[List["Task"]] = relationship(
        "Task",
        foreign_keys="Task.created_by_id",
        back_populates="created_by"
    )
    assigned_tasks: Mapped[List["Task"]] = relationship(
        "Task",
        foreign_keys="Task.assigned_to_id",
        back_populates="assigned_to"
    )
    project_memberships: Mapped[List["ProjectMember"]] = relationship(
        back_populates="user"
    )
```

```python
# app/models/project.py
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, Integer, ForeignKey, DateTime, Enum
from datetime import datetime
from typing import Optional, List
from app.core.database import Base
import enum

class ProjectStatus(str, enum.Enum):
    active = "active"
    archived = "archived"
    deleted = "deleted"

class Project(Base):
    __tablename__ = "projects"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200), index=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[ProjectStatus] = mapped_column(
        Enum(ProjectStatus),
        default=ProjectStatus.active,
        index=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)
    
    # Relationships
    owner: Mapped["User"] = relationship(
        foreign_keys=[owner_id],
        back_populates="owned_projects"
    )
    tasks: Mapped[List["Task"]] = relationship(
        "Task",
        back_populates="project",
        cascade="all, delete-orphan"
    )
    members: Mapped[List["ProjectMember"]] = relationship(
        "ProjectMember",
        back_populates="project",
        cascade="all, delete-orphan"
    )

class ProjectMember(Base):
    __tablename__ = "project_members"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    role: Mapped[str] = mapped_column(String(20), default="member")
    joined_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    
    # Relationships
    project: Mapped["Project"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship(back_populates="project_memberships")
    
    __table_args__ = (
        {"comment": "Many-to-many relationship between users and projects"}
    )
```

```python
# app/models/task.py
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Text, Integer, ForeignKey, DateTime, Date, Enum
from datetime import datetime, date
from typing import Optional
from app.core.database import Base
import enum

class TaskStatus(str, enum.Enum):
    todo = "todo"
    in_progress = "in_progress"
    done = "done"
    blocked = "blocked"

class TaskPriority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    urgent = "urgent"

class Task(Base):
    __tablename__ = "tasks"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(String(200), index=True)
    description: Mapped[Optional[str]] = mapped_column(Text)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"), index=True)
    assigned_to_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"), index=True)
    created_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    status: Mapped[TaskStatus] = mapped_column(
        Enum(TaskStatus),
        default=TaskStatus.todo,
        index=True
    )
    priority: Mapped[TaskPriority] = mapped_column(
        Enum(TaskPriority),
        default=TaskPriority.medium,
        index=True
    )
    due_date: Mapped[Optional[date]] = mapped_column(Date, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[Optional[datetime]] = mapped_column(DateTime, onupdate=datetime.utcnow)
    
    # Relationships
    project: Mapped["Project"] = relationship(back_populates="tasks")
    assigned_to: Mapped[Optional["User"]] = relationship(
        foreign_keys=[assigned_to_id],
        back_populates="assigned_tasks"
    )
    created_by: Mapped["User"] = relationship(
        foreign_keys=[created_by_id],
        back_populates="created_tasks"
    )
```

### CRUD Operations

```python
# app/crud/project.py
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from app.models.project import Project, ProjectMember
from app.schemas.project import ProjectCreate, ProjectUpdate
from typing import List, Optional
from datetime import datetime

class ProjectCRUD:
    """CRUD operations for projects"""
    
    @staticmethod
    async def create(
        db: AsyncSession,
        project_data: ProjectCreate,
        owner_id: int
    ) -> Project:
        """Create a new project"""
        project = Project(
            **project_data.dict(),
            owner_id=owner_id,
            created_at=datetime.utcnow()
        )
        db.add(project)
        await db.flush()
        
        # Add owner as admin
        member = ProjectMember(
            project_id=project.id,
            user_id=owner_id,
            role="admin"
        )
        db.add(member)
        await db.commit()
        await db.refresh(project)
        return project
    
    @staticmethod
    async def get(db: AsyncSession, project_id: int) -> Optional[Project]:
        """Get project by ID"""
        result = await db.execute(
            select(Project).where(Project.id == project_id)
        )
        return result.scalar_one_or_none()
    
    @staticmethod
    async def get_user_projects(
        db: AsyncSession,
        user_id: int,
        skip: int = 0,
        limit: int = 20
    ) -> List[Project]:
        """Get all projects for a user"""
        result = await db.execute(
            select(Project)
            .join(ProjectMember)
            .where(ProjectMember.user_id == user_id)
            .where(Project.status == ProjectStatus.active)
            .offset(skip)
            .limit(limit)
        )
        return result.scalars().all()
    
    @staticmethod
    async def update(
        db: AsyncSession,
        project: Project,
        project_data: ProjectUpdate
    ) -> Project:
        """Update project"""
        update_data = project_data.dict(exclude_unset=True)
        for field, value in update_data.items():
            setattr(project, field, value)
        
        project.updated_at = datetime.utcnow()
        await db.commit()
        await db.refresh(project)
        return project
    
    @staticmethod
    async def get_project_stats(
        db: AsyncSession,
        project_id: int
    ) -> dict:
        """Get project statistics"""
        from app.models.task import Task, TaskStatus
        
        # Total tasks
        total_result = await db.execute(
            select(func.count(Task.id))
            .where(Task.project_id == project_id)
        )
        total_tasks = total_result.scalar() or 0
        
        # Completed tasks
        completed_result = await db.execute(
            select(func.count(Task.id))
            .where(
                and_(
                    Task.project_id == project_id,
                    Task.status == TaskStatus.done
                )
            )
        )
        completed_tasks = completed_result.scalar() or 0
        
        # Tasks by status
        status_result = await db.execute(
            select(Task.status, func.count(Task.id))
            .where(Task.project_id == project_id)
            .group_by(Task.status)
        )
        by_status = {status: count for status, count in status_result.all()}
        
        return {
            "total_tasks": total_tasks,
            "completed_tasks": completed_tasks,
            "pending_tasks": total_tasks - completed_tasks,
            "completion_rate": (completed_tasks / total_tasks * 100) if total_tasks > 0 else 0,
            "by_status": by_status
        }
```

### Complex Queries

```python
# app/crud/task.py
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, func
from app.models.task import Task, TaskStatus, TaskPriority
from app.schemas.task import TaskCreate, TaskUpdate
from typing import List, Optional
from datetime import datetime, date

class TaskCRUD:
    """CRUD operations for tasks"""
    
    @staticmethod
    async def create(
        db: AsyncSession,
        task_data: TaskCreate,
        created_by_id: int
    ) -> Task:
        """Create a new task"""
        task = Task(
            **task_data.dict(),
            created_by_id=created_by_id,
            created_at=datetime.utcnow()
        )
        db.add(task)
        await db.commit()
        await db.refresh(task)
        return task
    
    @staticmethod
    async def get_project_tasks(
        db: AsyncSession,
        project_id: int,
        skip: int = 0,
        limit: int = 50,
        status: Optional[TaskStatus] = None,
        priority: Optional[TaskPriority] = None,
        assigned_to_id: Optional[int] = None
    ) -> List[Task]:
        """Get tasks for a project with filters"""
        query = select(Task).where(Task.project_id == project_id)
        
        if status:
            query = query.where(Task.status == status)
        if priority:
            query = query.where(Task.priority == priority)
        if assigned_to_id:
            query = query.where(Task.assigned_to_id == assigned_to_id)
        
        result = await db.execute(
            query.order_by(Task.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        return result.scalars().all()
    
    @staticmethod
    async def get_overdue_tasks(
        db: AsyncSession,
        user_id: Optional[int] = None
    ) -> List[Task]:
        """Get overdue tasks"""
        query = select(Task).where(
            and_(
                Task.due_date < date.today(),
                Task.status != TaskStatus.done
            )
        )
        
        if user_id:
            query = query.where(Task.assigned_to_id == user_id)
        
        result = await db.execute(query)
        return result.scalars().all()
    
    @staticmethod
    async def get_user_tasks_summary(
        db: AsyncSession,
        user_id: int
    ) -> dict:
        """Get task summary for a user"""
        # Tasks assigned to user
        assigned_result = await db.execute(
            select(func.count(Task.id))
            .where(Task.assigned_to_id == user_id)
        )
        assigned_count = assigned_result.scalar() or 0
        
        # Tasks by status
        status_result = await db.execute(
            select(Task.status, func.count(Task.id))
            .where(Task.assigned_to_id == user_id)
            .group_by(Task.status)
        )
        by_status = {status: count for status, count in status_result.all()}
        
        # Overdue tasks
        overdue_result = await db.execute(
            select(func.count(Task.id))
            .where(
                and_(
                    Task.assigned_to_id == user_id,
                    Task.due_date < date.today(),
                    Task.status != TaskStatus.done
                )
            )
        )
        overdue_count = overdue_result.scalar() or 0
        
        return {
            "total_assigned": assigned_count,
            "by_status": by_status,
            "overdue": overdue_count
        }
```

### Database Initialization

```python
# app/core/database.py (updated)
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from sqlalchemy.orm import declarative_base
from typing import AsyncGenerator
from app.config import settings

engine = create_async_engine(
    settings.database_url,
    echo=settings.debug,
    future=True,
    pool_pre_ping=True,
    pool_size=10,
    max_overflow=20
)

async_session_maker = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)

Base = declarative_base()

async def init_db():
    """Initialize database tables"""
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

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

This database layer provides:
- **Type-safe models** with SQLAlchemy 2.0 syntax
- **Efficient relationships** between entities
- **Complex queries** with filtering and aggregation
- **Transaction management** for data consistency
- **Connection pooling** for performance

## What's Next for TaskFlow

In the next chapter, we'll implement authentication and security for TaskFlow. We'll add user registration, login, JWT tokens, role-based access control, and secure password handling.

Database integration is fundamental to most FastAPI applications. SQLAlchemy provides powerful tools while FastAPI's dependency system manages connections elegantly. The next chapter explores authentication and security, building on these database patterns to implement secure user management.
