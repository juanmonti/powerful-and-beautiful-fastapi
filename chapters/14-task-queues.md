# Chapter 14: Task Queues and Background Processing

## When Background Tasks Aren't Enough

FastAPI's built-in `BackgroundTasks` work well for lightweight operations that complete quickly. However, for heavy workloads—generating reports, processing images, sending bulk emails, or performing complex calculations—you need a proper task queue system.

Task queues like Celery, RQ, or Dramatiq provide distributed task processing, retry mechanisms, scheduling, and monitoring. This chapter explores how to integrate task queues with FastAPI for handling heavy background work.

## Why Use Task Queues

Task queues offer several advantages over simple background tasks:

- **Reliability**: Tasks are persisted and can be retried on failure
- **Scalability**: Distribute work across multiple workers
- **Monitoring**: Track task status, progress, and failures
- **Scheduling**: Run tasks at specific times or intervals
- **Priority**: Process important tasks first
- **Rate Limiting**: Control task execution rate

## Setting Up Celery

Install Celery and Redis (as message broker):

```bash
pip install celery[redis] flower
```

Configure Celery:

```python
# app/core/celery_app.py
from celery import Celery
from app.config import settings

celery_app = Celery(
    "taskflow",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=["app.tasks"]
)

celery_app.conf.update(
    task_serializer='json',
    accept_content=['json'],
    result_serializer='json',
    timezone='UTC',
    enable_utc=True,
    task_track_started=True,
    task_time_limit=30 * 60,  # 30 minutes
    task_soft_time_limit=25 * 60,  # 25 minutes
    worker_prefetch_multiplier=4,
    worker_max_tasks_per_child=1000,
)
```

## Basic Celery Tasks

Create your first Celery task:

```python
# app/tasks/email_tasks.py
from app.core.celery_app import celery_app
from app.core.email import send_email
from typing import Dict

@celery_app.task(bind=True, max_retries=3)
def send_notification_email(self, email_data: Dict):
    """Send notification email with retry"""
    try:
        send_email(
            to=email_data['to'],
            subject=email_data['subject'],
            body=email_data['body']
        )
        return {"status": "sent", "to": email_data['to']}
    except Exception as exc:
        # Retry with exponential backoff
        raise self.retry(exc=exc, countdown=2 ** self.request.retries)

@celery_app.task
def send_bulk_emails(recipients: list, subject: str, body: str):
    """Send emails to multiple recipients"""
    results = []
    for recipient in recipients:
        try:
            send_email(to=recipient, subject=subject, body=body)
            results.append({"recipient": recipient, "status": "sent"})
        except Exception as e:
            results.append({"recipient": recipient, "status": "failed", "error": str(e)})
    
    return results
```

## Task Status and Results

Track task status:

```python
# app/api/routes/tasks.py
from app.tasks.email_tasks import send_notification_email
from celery.result import AsyncResult

@router.post("/send-email")
async def trigger_email_task(email_data: dict):
    """Trigger email task and return task ID"""
    task = send_notification_email.delay(email_data)
    return {"task_id": task.id, "status": "queued"}

@router.get("/tasks/{task_id}")
async def get_task_status(task_id: str):
    """Get task status"""
    task_result = AsyncResult(task_id, app=celery_app)
    
    if task_result.ready():
        if task_result.successful():
            return {
                "task_id": task_id,
                "status": "completed",
                "result": task_result.result
            }
        else:
            return {
                "task_id": task_id,
                "status": "failed",
                "error": str(task_result.info)
            }
    else:
        return {
            "task_id": task_id,
            "status": "pending" if task_result.state == "PENDING" else "processing"
        }
```

## Scheduled Tasks

Schedule periodic tasks:

```python
# app/core/celery_app.py (updated)
from celery.schedules import crontab

celery_app.conf.beat_schedule = {
    'send-daily-digest': {
        'task': 'app.tasks.digest_tasks.send_daily_digest',
        'schedule': crontab(hour=9, minute=0),  # 9 AM daily
    },
    'check-overdue-tasks': {
        'task': 'app.tasks.task_tasks.check_overdue_tasks',
        'schedule': crontab(hour=8, minute=0),  # 8 AM daily
    },
    'cleanup-old-sessions': {
        'task': 'app.tasks.cleanup_tasks.cleanup_sessions',
        'schedule': crontab(hour=2, minute=0),  # 2 AM daily
    },
}
```

## Complex Task Workflows

Chain and group tasks:

```python
# app/tasks/workflow_tasks.py
from celery import group, chain, chord
from app.core.celery_app import celery_app

@celery_app.task
def generate_report_data(project_id: int):
    """Generate report data"""
    # Fetch and process data
    return {"project_id": project_id, "data": "..."}

@celery_app.task
def format_report(data: dict, format: str):
    """Format report in specified format"""
    if format == "pdf":
        return generate_pdf(data)
    elif format == "excel":
        return generate_excel(data)
    return data

@celery_app.task
def send_report(report_file: str, email: str):
    """Send report via email"""
    send_email_with_attachment(email, report_file)
    return {"status": "sent"}

# Chain tasks
@router.post("/projects/{project_id}/reports")
async def generate_report(project_id: int, format: str = "pdf"):
    """Generate and send report"""
    workflow = chain(
        generate_report_data.s(project_id),
        format_report.s(format),
        send_report.s("user@example.com")
    )
    task = workflow.apply_async()
    return {"task_id": task.id}

# Group tasks (parallel execution)
@celery_app.task
def process_user_tasks(user_id: int):
    """Process all tasks for a user"""
    return {"user_id": user_id, "processed": True}

@router.post("/users/bulk-process")
async def bulk_process_users(user_ids: list[int]):
    """Process multiple users in parallel"""
    job = group(
        process_user_tasks.s(user_id) for user_id in user_ids
    )
    result = job.apply_async()
    return {"task_group_id": result.id}
```

## Task Monitoring with Flower

Flower provides a web-based monitoring tool for Celery:

```bash
celery -A app.core.celery_app flower --port=5555
```

Access Flower at `http://localhost:5555` to monitor:
- Active tasks
- Task history
- Worker status
- Task statistics

## Building TaskFlow: Task Queue Integration

Let's integrate Celery into TaskFlow for heavy operations.

### Celery Configuration for TaskFlow

```python
# app/core/celery_app.py (TaskFlow)
from celery import Celery
from app.config import settings

celery_app = Celery(
    "taskflow",
    broker=settings.redis_url,
    backend=settings.redis_url,
    include=[
        "app.tasks.email_tasks",
        "app.tasks.report_tasks",
        "app.tasks.export_tasks",
        "app.tasks.notification_tasks"
    ]
)

celery_app.conf.update(
    task_serializer='json',
    accept_content=['json'],
    result_serializer='json',
    timezone='UTC',
    enable_utc=True,
    task_track_started=True,
    task_time_limit=30 * 60,
    task_soft_time_limit=25 * 60,
    worker_prefetch_multiplier=4,
    worker_max_tasks_per_child=1000,
    task_routes={
        'app.tasks.email_tasks.*': {'queue': 'emails'},
        'app.tasks.report_tasks.*': {'queue': 'reports'},
        'app.tasks.export_tasks.*': {'queue': 'exports'},
    },
)
```

### Email Tasks for TaskFlow

```python
# app/tasks/email_tasks.py (TaskFlow)
from app.core.celery_app import celery_app
from app.services.notification_service import NotificationService
from app.models.task import Task
from app.models.user import User

@celery_app.task(bind=True, max_retries=3)
def send_task_assigned_email(self, task_id: int, user_id: int):
    """Send email when task is assigned"""
    try:
        # Fetch task and user from database
        task = await TaskCRUD.get(db, task_id)
        user = await UserCRUD.get(db, user_id)
        
        await NotificationService.send_task_assigned_email(task, user)
        return {"status": "sent", "task_id": task_id}
    except Exception as exc:
        raise self.retry(exc=exc, countdown=60 * self.request.retries)

@celery_app.task
def send_project_invitation_email(invitation_id: int):
    """Send project invitation email"""
    invitation = await ProjectInvitationCRUD.get(db, invitation_id)
    await NotificationService.send_project_invitation(invitation)
    return {"status": "sent"}
```

### Report Generation Tasks

```python
# app/tasks/report_tasks.py (TaskFlow)
from app.core.celery_app import celery_app
from app.services.report_service import ReportService

@celery_app.task(bind=True)
def generate_project_report(self, project_id: int, format: str = "pdf"):
    """Generate project report"""
    try:
        # Update task progress
        self.update_state(state='PROGRESS', meta={'progress': 10})
        
        # Fetch project data
        project = await ProjectCRUD.get(db, project_id)
        self.update_state(state='PROGRESS', meta={'progress': 30})
        
        # Generate report
        report_data = await ReportService.generate_project_data(project)
        self.update_state(state='PROGRESS', meta={'progress': 60})
        
        # Format report
        report_file = await ReportService.format_report(report_data, format)
        self.update_state(state='PROGRESS', meta={'progress': 90})
        
        return {
            "status": "completed",
            "file_url": report_file,
            "format": format
        }
    except Exception as exc:
        return {"status": "failed", "error": str(exc)}

@celery_app.task
def generate_user_dashboard_data(user_id: int):
    """Generate dashboard data for user"""
    stats = await TaskCRUD.get_user_tasks_summary(db, user_id)
    projects = await ProjectCRUD.get_user_projects(db, user_id)
    
    return {
        "stats": stats,
        "projects": [p.dict() for p in projects]
    }
```

### Export Tasks

```python
# app/tasks/export_tasks.py (TaskFlow)
from app.core.celery_app import celery_app
import pandas as pd
from io import BytesIO

@celery_app.task
def export_tasks_to_excel(project_id: int, user_id: int):
    """Export project tasks to Excel"""
    tasks = await TaskCRUD.get_project_tasks(db, project_id)
    
    # Create DataFrame
    df = pd.DataFrame([{
        "id": task.id,
        "title": task.title,
        "status": task.status,
        "priority": task.priority,
        "assigned_to": task.assigned_to.username if task.assigned_to else None,
        "due_date": task.due_date,
        "created_at": task.created_at
    } for task in tasks])
    
    # Generate Excel file
    output = BytesIO()
    with pd.ExcelWriter(output, engine='openpyxl') as writer:
        df.to_excel(writer, sheet_name='Tasks', index=False)
    
    output.seek(0)
    
    # Upload to storage and return URL
    file_url = await upload_file(output, f"exports/project_{project_id}_tasks.xlsx")
    
    # Notify user
    await NotificationService.send_export_ready_email(user_id, file_url)
    
    return {"file_url": file_url}
```

### Scheduled Tasks for TaskFlow

```python
# app/core/celery_app.py (TaskFlow scheduled tasks)
celery_app.conf.beat_schedule = {
    'send-daily-digest': {
        'task': 'app.tasks.digest_tasks.send_daily_digest',
        'schedule': crontab(hour=9, minute=0),
    },
    'check-overdue-tasks': {
        'task': 'app.tasks.task_tasks.check_overdue_tasks',
        'schedule': crontab(hour=8, minute=0),
    },
    'cleanup-expired-invitations': {
        'task': 'app.tasks.cleanup_tasks.cleanup_invitations',
        'schedule': crontab(hour=3, minute=0),
    },
    'generate-weekly-reports': {
        'task': 'app.tasks.report_tasks.generate_weekly_reports',
        'schedule': crontab(day_of_week=1, hour=8, minute=0),  # Monday 8 AM
    },
}
```

### Task Routes

```python
# app/api/routes/tasks.py (TaskFlow with Celery)
from app.tasks.report_tasks import generate_project_report
from app.tasks.export_tasks import export_tasks_to_excel
from celery.result import AsyncResult

@router.post("/projects/{project_id}/reports")
async def create_project_report(
    project_id: int,
    format: str = "pdf",
    current_user: User = Depends(get_current_user)
):
    """Generate project report"""
    task = generate_project_report.delay(project_id, format)
    return {"task_id": task.id, "status": "queued"}

@router.get("/tasks/{task_id}/status")
async def get_celery_task_status(task_id: str):
    """Get Celery task status"""
    task_result = AsyncResult(task_id, app=celery_app)
    
    response = {
        "task_id": task_id,
        "status": task_result.state
    }
    
    if task_result.ready():
        if task_result.successful():
            response["result"] = task_result.result
        else:
            response["error"] = str(task_result.info)
    elif task_result.state == "PROGRESS":
        response["progress"] = task_result.info.get("progress", 0)
    
    return response

@router.post("/projects/{project_id}/export")
async def export_project_tasks(
    project_id: int,
    current_user: User = Depends(get_current_user)
):
    """Export project tasks to Excel"""
    task = export_tasks_to_excel.delay(project_id, current_user.id)
    return {"task_id": task.id, "status": "queued"}
```

## Running Celery Workers

Start Celery worker:

```bash
celery -A app.core.celery_app worker --loglevel=info --queues=emails,reports,exports
```

Start Celery beat (scheduler):

```bash
celery -A app.core.celery_app beat --loglevel=info
```

## Alternative: RQ (Redis Queue)

For simpler use cases, RQ might be sufficient:

```python
# app/core/rq_app.py
from rq import Queue
from redis import Redis
from app.config import settings

redis_conn = Redis.from_url(settings.redis_url)
task_queue = Queue('default', connection=redis_conn)

# Simple task
def send_email_task(email, subject, body):
    send_email(email, subject, body)

# Enqueue task
job = task_queue.enqueue(send_email_task, "user@example.com", "Subject", "Body")
```

Task queues enable your application to handle heavy workloads without blocking API responses. They provide reliability, scalability, and monitoring capabilities essential for production applications. The final chapter covers production operations, deployment strategies, and DevOps practices.

