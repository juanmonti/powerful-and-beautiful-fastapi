# Chapter 11: Advanced Database Patterns and Migrations

## The Importance of Database Migrations

As your application evolves, your database schema must evolve with it. Adding new columns, creating indexes, modifying relationships, and refactoring data structures are all common operations in a growing application. Database migrations provide a version-controlled, repeatable way to manage these changes.

Alembic, SQLAlchemy's migration tool, integrates seamlessly with FastAPI applications. It tracks schema changes, generates migration scripts, and applies them in a controlled manner. This chapter explores advanced migration patterns, query optimization, and database performance tuning.

## Setting Up Alembic

First, install Alembic and configure it for your project:

```bash
pip install alembic
alembic init alembic
```

This creates an `alembic` directory with configuration files. Configure `alembic.ini` and `alembic/env.py`:

```python
# alembic/env.py
from logging.config import fileConfig
from sqlalchemy import engine_from_config, pool
from sqlalchemy.ext.asyncio import AsyncEngine
from alembic import context
from app.core.database import Base
from app.models import user, project, task  # Import all models
from app.config import settings

config = context.config
config.set_main_option("sqlalchemy.url", settings.database_url.replace("+asyncpg", ""))

target_metadata = Base.metadata

def run_migrations_offline():
    """Run migrations in 'offline' mode."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )

    with context.begin_transaction():
        context.run_migrations()

def run_migrations_online():
    """Run migrations in 'online' mode."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )

    with connectable.connect() as connection:
        context.configure(
            connection=connection, target_metadata=target_metadata
        )

        with context.begin_transaction():
            context.run_migrations()

if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
```

## Creating Your First Migration

Generate an initial migration from your existing models:

```bash
alembic revision --autogenerate -m "Initial schema"
```

This creates a migration file in `alembic/versions/`. Review and edit it before applying:

```python
# alembic/versions/001_initial_schema.py
"""Initial schema

Revision ID: 001
Revises: 
Create Date: 2024-01-01 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers
revision = '001'
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        'users',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('email', sa.String(255), nullable=False),
        sa.Column('username', sa.String(50), nullable=False),
        sa.Column('hashed_password', sa.String(255), nullable=False),
        sa.Column('full_name', sa.String(100), nullable=True),
        sa.Column('is_active', sa.Boolean(), nullable=True),
        sa.Column('is_superuser', sa.Boolean(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_users_email', 'users', ['email'], unique=True)
    op.create_index('ix_users_username', 'users', ['username'], unique=True)

def downgrade():
    op.drop_index('ix_users_username', table_name='users')
    op.drop_index('ix_users_email', table_name='users')
    op.drop_table('users')
```

Apply the migration:

```bash
alembic upgrade head
```

## Advanced Migration Patterns

### Adding Columns with Default Values

```python
# alembic/versions/002_add_user_preferences.py
"""Add user preferences

Revision ID: 002
Revises: 001
Create Date: 2024-01-02 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None

def upgrade():
    # Add column with default for existing rows
    op.add_column('users', sa.Column('timezone', sa.String(50), nullable=True))
    
    # Set default for existing rows
    op.execute("UPDATE users SET timezone = 'UTC' WHERE timezone IS NULL")
    
    # Make it NOT NULL after setting defaults
    op.alter_column('users', 'timezone', nullable=False, server_default='UTC')

def downgrade():
    op.drop_column('users', 'timezone')
```

### Data Migrations

Sometimes you need to migrate data, not just schema:

```python
# alembic/versions/003_migrate_task_status.py
"""Migrate task status values

Revision ID: 003
Revises: 002
Create Date: 2024-01-03 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '003'
down_revision = '002'
branch_labels = None
depends_on = None

def upgrade():
    # Migrate old status values to new ones
    op.execute("""
        UPDATE tasks 
        SET status = CASE 
            WHEN status = 'pending' THEN 'todo'
            WHEN status = 'in_progress' THEN 'in_progress'
            WHEN status = 'completed' THEN 'done'
            ELSE status
        END
    """)

def downgrade():
    # Reverse migration
    op.execute("""
        UPDATE tasks 
        SET status = CASE 
            WHEN status = 'todo' THEN 'pending'
            WHEN status = 'in_progress' THEN 'in_progress'
            WHEN status = 'done' THEN 'completed'
            ELSE status
        END
    """)
```

### Creating Indexes for Performance

```python
# alembic/versions/004_add_performance_indexes.py
"""Add performance indexes

Revision ID: 004
Revises: 003
Create Date: 2024-01-04 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '004'
down_revision = '003'
branch_labels = None
depends_on = None

def upgrade():
    # Composite index for common query pattern
    op.create_index(
        'ix_tasks_project_status',
        'tasks',
        ['project_id', 'status'],
        unique=False
    )
    
    # Index for date queries
    op.create_index(
        'ix_tasks_due_date',
        'tasks',
        ['due_date'],
        unique=False,
        postgresql_where=sa.text('due_date IS NOT NULL')
    )
    
    # Partial index for active projects
    op.create_index(
        'ix_projects_active',
        'projects',
        ['owner_id'],
        unique=False,
        postgresql_where=sa.text("status = 'active'")
    )

def downgrade():
    op.drop_index('ix_projects_active', table_name='projects')
    op.drop_index('ix_tasks_due_date', table_name='tasks')
    op.drop_index('ix_tasks_project_status', table_name='tasks')
```

## Query Optimization

### Understanding Query Performance

Use SQLAlchemy's query profiling to identify slow queries:

```python
from sqlalchemy import event
from sqlalchemy.engine import Engine
import logging

logging.basicConfig()
logger = logging.getLogger("sqlalchemy.engine")
logger.setLevel(logging.INFO)

@event.listens_for(Engine, "before_cursor_execute")
def receive_before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    conn.info.setdefault('query_start_time', []).append(time.time())
    logger.info("Query: %s", statement)

@event.listens_for(Engine, "after_cursor_execute")
def receive_after_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    total = time.time() - conn.info['query_start_time'].pop(-1)
    if total > 0.1:  # Log slow queries
        logger.warning("Slow query (%.2fs): %s", total, statement)
```

### Eager Loading to Prevent N+1 Queries

The N+1 query problem occurs when you fetch a collection and then access related objects:

```python
# BAD: N+1 queries
projects = await db.execute(select(Project))
for project in projects.scalars():
    tasks = await db.execute(select(Task).where(Task.project_id == project.id))
    # This executes a query for each project!

# GOOD: Eager loading
from sqlalchemy.orm import selectinload, joinedload

projects = await db.execute(
    select(Project)
    .options(selectinload(Project.tasks))
)
# All tasks loaded in one additional query
```

### Using selectinload

```python
from sqlalchemy.orm import selectinload

# Load projects with their tasks
result = await db.execute(
    select(Project)
    .options(selectinload(Project.tasks))
    .where(Project.owner_id == user_id)
)
projects = result.scalars().all()

# Tasks are already loaded, no additional queries
for project in projects:
    print(f"Project {project.name} has {len(project.tasks)} tasks")
```

### Using joinedload

```python
from sqlalchemy.orm import joinedload

# Load tasks with their assigned users
result = await db.execute(
    select(Task)
    .options(joinedload(Task.assigned_to))
    .where(Task.project_id == project_id)
)
tasks = result.scalars().all()

# Users are loaded via JOIN, no additional queries
for task in tasks:
    if task.assigned_to:
        print(f"Task assigned to {task.assigned_to.username}")
```

### Bulk Operations

For inserting or updating many records, use bulk operations:

```python
from sqlalchemy import insert, update

# Bulk insert
tasks_data = [
    {"title": f"Task {i}", "project_id": project_id, "status": "todo"}
    for i in range(100)
]

await db.execute(
    insert(Task),
    tasks_data
)
await db.commit()

# Bulk update
await db.execute(
    update(Task)
    .where(Task.project_id == project_id)
    .where(Task.status == "todo")
    .values(status="in_progress", updated_at=datetime.utcnow())
)
await db.commit()
```

## Connection Pooling

Configure connection pooling for optimal performance:

```python
# app/core/database.py
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker
from sqlalchemy.pool import QueuePool
from app.config import settings

engine = create_async_engine(
    settings.database_url,
    poolclass=QueuePool,
    pool_size=20,  # Number of connections to maintain
    max_overflow=10,  # Additional connections allowed
    pool_pre_ping=True,  # Verify connections before using
    pool_recycle=3600,  # Recycle connections after 1 hour
    echo=settings.debug
)
```

## Database Sharding

For very large applications, consider database sharding:

```python
# app/core/sharding.py
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from typing import Dict

class ShardManager:
    """Manages multiple database shards"""
    
    def __init__(self, shard_configs: Dict[str, str]):
        self.shards = {
            name: create_async_engine(url)
            for name, url in shard_configs.items()
        }
        self.shard_count = len(self.shards)
    
    def get_shard(self, shard_key: int) -> AsyncSession:
        """Get shard based on key"""
        shard_name = f"shard_{shard_key % self.shard_count}"
        return self.shards[shard_name]
    
    async def execute_on_shard(self, shard_key: int, query):
        """Execute query on appropriate shard"""
        shard = self.get_shard(shard_key)
        async with shard.begin() as conn:
            result = await conn.execute(query)
            return result

# Usage
shard_manager = ShardManager({
    "shard_0": "postgresql+asyncpg://user:pass@shard0/db",
    "shard_1": "postgresql+asyncpg://user:pass@shard1/db",
})

# Route user to shard based on user_id
shard = shard_manager.get_shard(user_id)
```

## Raw SQL When Needed

Sometimes you need raw SQL for complex queries:

```python
from sqlalchemy import text

# Complex aggregation query
result = await db.execute(text("""
    SELECT 
        p.id,
        p.name,
        COUNT(t.id) as task_count,
        COUNT(CASE WHEN t.status = 'done' THEN 1 END) as completed_count,
        AVG(CASE WHEN t.due_date IS NOT NULL 
            THEN EXTRACT(EPOCH FROM (t.due_date - t.created_at))
            ELSE NULL END) as avg_task_duration
    FROM projects p
    LEFT JOIN tasks t ON t.project_id = p.id
    WHERE p.owner_id = :user_id
    GROUP BY p.id, p.name
    HAVING COUNT(t.id) > 0
    ORDER BY task_count DESC
"""), {"user_id": user_id})

rows = result.fetchall()
for row in rows:
    print(f"{row.name}: {row.task_count} tasks, {row.completed_count} completed")
```

## Building TaskFlow: Advanced Database Patterns

Let's apply these advanced patterns to TaskFlow.

### Alembic Setup for TaskFlow

```python
# alembic/env.py (TaskFlow configuration)
from app.core.database import Base
from app.models import user, project, task, team
from app.config import settings

# ... configuration code ...

target_metadata = Base.metadata
```

### Migration: Add Task Comments

```python
# alembic/versions/005_add_task_comments.py
"""Add task comments

Revision ID: 005
Revises: 004
Create Date: 2024-01-05 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '005'
down_revision = '004'
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        'task_comments',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('task_id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('content', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['user_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index('ix_task_comments_task_id', 'task_comments', ['task_id'])
    op.create_index('ix_task_comments_user_id', 'task_comments', ['user_id'])

def downgrade():
    op.drop_index('ix_task_comments_user_id', table_name='task_comments')
    op.drop_index('ix_task_comments_task_id', table_name='task_comments')
    op.drop_table('task_comments')
```

### Optimized Queries for TaskFlow

```python
# app/crud/task.py (optimized)
from sqlalchemy.orm import selectinload, joinedload
from sqlalchemy import select, func, and_

class TaskCRUD:
    @staticmethod
    async def get_project_tasks_optimized(
        db: AsyncSession,
        project_id: int,
        skip: int = 0,
        limit: int = 50
    ) -> List[Task]:
        """Get tasks with eager loading to prevent N+1"""
        result = await db.execute(
            select(Task)
            .options(
                joinedload(Task.assigned_to),
                joinedload(Task.created_by),
                selectinload(Task.comments)
            )
            .where(Task.project_id == project_id)
            .order_by(Task.created_at.desc())
            .offset(skip)
            .limit(limit)
        )
        return result.unique().scalars().all()
    
    @staticmethod
    async def get_user_dashboard_stats(
        db: AsyncSession,
        user_id: int
    ) -> dict:
        """Get comprehensive user statistics"""
        # Single query with aggregations
        result = await db.execute(
            select(
                func.count(Task.id).label('total_tasks'),
                func.count(case((Task.status == 'done', 1))).label('completed'),
                func.count(case((and_(
                    Task.due_date < date.today(),
                    Task.status != 'done'
                ), 1))).label('overdue'),
                func.avg(
                    case((Task.due_date.isnot(None),
                        func.extract('epoch', Task.due_date - Task.created_at)))
                ).label('avg_duration')
            )
            .where(Task.assigned_to_id == user_id)
        )
        return result.first()._asdict()
```

### Database Indexes for TaskFlow

```python
# alembic/versions/006_optimize_taskflow_indexes.py
"""Optimize TaskFlow indexes

Revision ID: 006
Revises: 005
Create Date: 2024-01-06 12:00:00.000000

"""
from alembic import op
import sqlalchemy as sa

revision = '006'
down_revision = '005'
branch_labels = None
depends_on = None

def upgrade():
    # Composite index for common task queries
    op.create_index(
        'ix_tasks_project_status_priority',
        'tasks',
        ['project_id', 'status', 'priority'],
        unique=False
    )
    
    # Index for user task queries
    op.create_index(
        'ix_tasks_assigned_status',
        'tasks',
        ['assigned_to_id', 'status'],
        unique=False,
        postgresql_where=sa.text('assigned_to_id IS NOT NULL')
    )
    
    # Index for project member lookups
    op.create_index(
        'ix_project_members_user_project',
        'project_members',
        ['user_id', 'project_id'],
        unique=True
    )

def downgrade():
    op.drop_index('ix_project_members_user_project', table_name='project_members')
    op.drop_index('ix_tasks_assigned_status', table_name='tasks')
    op.drop_index('ix_tasks_project_status_priority', table_name='tasks')
```

### Connection Pooling Configuration

```python
# app/core/database.py (TaskFlow production config)
from app.config import settings

engine = create_async_engine(
    settings.database_url,
    poolclass=QueuePool,
    pool_size=settings.db_pool_size,  # From config
    max_overflow=settings.db_max_overflow,
    pool_pre_ping=True,
    pool_recycle=3600,
    echo=settings.debug,
    future=True
)
```

## Migration Best Practices

1. **Always review autogenerated migrations** before applying
2. **Test migrations on staging** before production
3. **Keep migrations small and focused** - one logical change per migration
4. **Never edit applied migrations** - create new ones instead
5. **Use data migrations carefully** - backup first for large datasets
6. **Document complex migrations** with comments
7. **Test rollback procedures** regularly

## Performance Monitoring

Monitor database performance in production:

```python
# app/core/monitoring.py
from sqlalchemy import event
from sqlalchemy.engine import Engine
import time
import logging

logger = logging.getLogger(__name__)

@event.listens_for(Engine, "before_cursor_execute")
def receive_before(conn, cursor, statement, parameters, context, executemany):
    conn.info.setdefault('query_start_time', []).append(time.time())

@event.listens_for(Engine, "after_cursor_execute")
def receive_after(conn, cursor, statement, parameters, context, executemany):
    total = time.time() - conn.info['query_start_time'].pop(-1)
    
    # Log slow queries
    if total > 1.0:
        logger.warning(
            "Slow query detected",
            extra={
                "duration": total,
                "statement": statement[:200],  # First 200 chars
                "parameters": str(parameters)[:200]
            }
        )
    
    # Send to monitoring service (e.g., Datadog, New Relic)
    # monitoring.record_query_metric(total, statement)
```

Advanced database patterns ensure your application scales efficiently. Proper migrations, optimized queries, and connection pooling are essential for production applications. The next chapter explores caching strategies to further improve performance.

