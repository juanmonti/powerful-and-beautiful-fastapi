# Chapter 8: Background Tasks and WebSockets

## Understanding Asynchronous Processing

Modern applications often need to perform operations outside the request-response cycle. Sending emails, processing images, generating reports, and updating caches are examples of work that shouldn't block API responses. FastAPI provides built-in support for background tasks and real-time communication through WebSockets, both leveraging Python's async capabilities.

Background tasks run after the response is sent, allowing your API to respond quickly while still completing necessary work. WebSockets enable bidirectional communication, perfect for chat applications, live updates, and real-time notifications.

## Background Tasks Basics

FastAPI's `BackgroundTasks` provides a simple way to defer work:

```python
from fastapi import FastAPI, BackgroundTasks
import time
import logging

app = FastAPI()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

def send_email(email: str, subject: str, body: str):
    logger.info(f"Sending email to {email}")
    time.sleep(2)  # Simulate email sending
    logger.info(f"Email sent to {email}: {subject}, {body}")

@app.post("/send-notification/")
async def send_notification(
    email: str,
    subject: str,
    body: str,
    background_tasks: BackgroundTasks
):
    background_tasks.add_task(send_email, email, subject, body)
    return {"message": "Notification will be sent in background"}
```

The response returns immediately while the email sends in the background. This pattern works well for lightweight tasks that complete quickly.

## Multiple Background Tasks

Chain multiple tasks or add them conditionally:

```python
from fastapi import FastAPI, BackgroundTasks
from typing import Optional

app = FastAPI()

def write_log(message: str):
    with open("log.txt", "a") as log:
        log.write(f"{message}\n")

def update_analytics(user_id: int, action: str):
    # Simulate analytics update
    print(f"Analytics: User {user_id} performed {action}")

def send_webhook(url: str, data: dict):
    # Simulate webhook call
    print(f"Webhook to {url}: {data}")

@app.post("/users/{user_id}/action")
async def perform_action(
    user_id: int,
    action: str,
    notify: bool = False,
    background_tasks: BackgroundTasks = BackgroundTasks()
):
    # Always log and update analytics
    background_tasks.add_task(write_log, f"User {user_id}: {action}")
    background_tasks.add_task(update_analytics, user_id, action)
    
    # Conditionally send webhook
    if notify:
        background_tasks.add_task(
            send_webhook,
            "https://example.com/webhook",
            {"user_id": user_id, "action": action}
        )
    
    return {"status": "completed", "user_id": user_id, "action": action}
```

Tasks execute in the order they're added, after the response is sent.

## Background Tasks with Dependencies

Background tasks can use the dependency injection system:

```python
from fastapi import FastAPI, BackgroundTasks, Depends
from sqlalchemy.ext.asyncio import AsyncSession

app = FastAPI()

async def process_order_task(
    order_id: int,
    db: AsyncSession
):
    # Fetch order details
    order = await OrderCRUD.get(db, order_id)
    
    # Process payment
    await process_payment(order)
    
    # Update inventory
    await update_inventory(order)
    
    # Send confirmation email
    await send_order_confirmation(order)

@app.post("/orders/", status_code=201)
async def create_order(
    order: OrderCreate,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db)
):
    # Create order quickly
    db_order = await OrderCRUD.create(db, order)
    
    # Process in background
    background_tasks.add_task(process_order_task, db_order.id, db)
    
    return {"order_id": db_order.id, "status": "processing"}
```

Dependencies like database sessions work naturally with background tasks.

## Long-Running Tasks with Celery

For heavy workloads, use dedicated task queues like Celery:

```python
from celery import Celery
from fastapi import FastAPI

celery_app = Celery(
    "tasks",
    broker="redis://localhost:6379/0",
    backend="redis://localhost:6379/0"
)

@celery_app.task
def process_video(video_id: int):
    # Heavy video processing
    import time
    time.sleep(10)
    return {"video_id": video_id, "status": "processed"}

@celery_app.task
def generate_report(report_id: int):
    # Complex report generation
    import time
    time.sleep(30)
    return {"report_id": report_id, "status": "ready"}

app = FastAPI()

@app.post("/videos/{video_id}/process")
async def queue_video_processing(video_id: int):
    task = process_video.delay(video_id)
    return {"task_id": task.id, "status": "queued"}

@app.get("/tasks/{task_id}")
async def get_task_status(task_id: str):
    task = celery_app.AsyncResult(task_id)
    return {
        "task_id": task_id,
        "status": task.status,
        "result": task.result if task.ready() else None
    }
```

Celery provides robust task management, including retries, scheduling, and monitoring.

## WebSocket Basics

WebSockets enable real-time bidirectional communication:

```python
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from typing import List

app = FastAPI()

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    
    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)
    
    async def send_personal_message(self, message: str, websocket: WebSocket):
        await websocket.send_text(message)
    
    async def broadcast(self, message: str):
        for connection in self.active_connections:
            await connection.send_text(message)

manager = ConnectionManager()

@app.websocket("/ws/{client_id}")
async def websocket_endpoint(websocket: WebSocket, client_id: int):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
            await manager.send_personal_message(
                f"You wrote: {data}",
                websocket
            )
            await manager.broadcast(f"Client #{client_id} says: {data}")
    except WebSocketDisconnect:
        manager.disconnect(websocket)
        await manager.broadcast(f"Client #{client_id} left the chat")
```

This creates a simple chat server where messages broadcast to all connected clients.

## WebSocket Authentication

Authenticate WebSocket connections using tokens:

```python
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Query
from jose import JWTError

app = FastAPI()

async def get_user_from_token(token: str):
    payload = decode_access_token(token)
    if payload is None:
        return None
    username = payload.get("sub")
    # Fetch user from database
    return {"username": username}

@app.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    token: str = Query(...)
):
    user = await get_user_from_token(token)
    if not user:
        await websocket.close(code=1008)  # Policy violation
        return
    
    await websocket.accept()
    try:
        while True:
            data = await websocket.receive_text()
            await websocket.send_text(
                f"User {user['username']}: {data}"
            )
    except WebSocketDisconnect:
        print(f"User {user['username']} disconnected")
```

Tokens can be passed as query parameters or during the WebSocket handshake.

## Real-Time Notifications

Build a notification system with WebSockets:

```python
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, Depends
from typing import Dict
import asyncio

app = FastAPI()

class NotificationManager:
    def __init__(self):
        self.connections: Dict[int, WebSocket] = {}
    
    async def connect(self, user_id: int, websocket: WebSocket):
        await websocket.accept()
        self.connections[user_id] = websocket
    
    def disconnect(self, user_id: int):
        if user_id in self.connections:
            del self.connections[user_id]
    
    async def send_notification(self, user_id: int, message: dict):
        if user_id in self.connections:
            await self.connections[user_id].send_json(message)

notification_manager = NotificationManager()

@app.websocket("/ws/notifications")
async def notifications_websocket(
    websocket: WebSocket,
    token: str = Query(...)
):
    user = await get_user_from_token(token)
    if not user:
        await websocket.close(code=1008)
        return
    
    await notification_manager.connect(user["id"], websocket)
    try:
        while True:
            # Keep connection alive
            await asyncio.sleep(30)
            await websocket.send_json({"type": "ping"})
    except WebSocketDisconnect:
        notification_manager.disconnect(user["id"])

@app.post("/notify/{user_id}")
async def send_notification(user_id: int, message: str):
    await notification_manager.send_notification(
        user_id,
        {"type": "notification", "message": message}
    )
    return {"status": "sent"}
```

This allows server-side events to push notifications to specific users in real-time.

## Streaming Responses

For large data transfers, use streaming:

```python
from fastapi import FastAPI
from fastapi.responses import StreamingResponse
import asyncio

app = FastAPI()

async def generate_large_dataset():
    for i in range(1000):
        yield f"data chunk {i}\n".encode()
        await asyncio.sleep(0.01)

@app.get("/stream/data")
async def stream_data():
    return StreamingResponse(
        generate_large_dataset(),
        media_type="text/plain"
    )

async def generate_sse():
    count = 0
    while count < 10:
        count += 1
        yield f"data: {count}\n\n"
        await asyncio.sleep(1)

@app.get("/stream/sse")
async def server_sent_events():
    return StreamingResponse(
        generate_sse(),
        media_type="text/event-stream"
    )
```

Server-Sent Events provide a simpler alternative to WebSockets for one-way communication from server to client.

## Combining Background Tasks and WebSockets

Create real-time progress updates for long-running tasks:

```python
from fastapi import FastAPI, BackgroundTasks, WebSocket
import asyncio

app = FastAPI()

progress_storage: Dict[str, int] = {}

async def long_running_task(task_id: str):
    for i in range(100):
        progress_storage[task_id] = i + 1
        await asyncio.sleep(0.1)

@app.post("/tasks/start")
async def start_task(
    task_id: str,
    background_tasks: BackgroundTasks
):
    background_tasks.add_task(long_running_task, task_id)
    return {"task_id": task_id, "status": "started"}

@app.websocket("/ws/progress/{task_id}")
async def progress_websocket(websocket: WebSocket, task_id: str):
    await websocket.accept()
    try:
        while True:
            progress = progress_storage.get(task_id, 0)
            await websocket.send_json({"progress": progress})
            if progress >= 100:
                break
            await asyncio.sleep(0.5)
    except WebSocketDisconnect:
        pass
```

Clients connect via WebSocket to receive real-time progress updates while the task runs in the background.

## Task Queues with Redis

Implement distributed task processing:

```python
import redis.asyncio as redis
import json
from typing import Any, Dict
import asyncio
from uuid import uuid4
from datetime import datetime
from fastapi import HTTPException

class TaskQueue:
    def __init__(self, redis_url: str):
        self.redis = redis.from_url(redis_url)
        self.task_handlers = {}
    
    def register_handler(self, task_type: str):
        def decorator(func):
            self.task_handlers[task_type] = func
            return func
        return decorator
    
    async def enqueue(self, task_type: str, data: Dict[str, Any]) -> str:
        task_id = str(uuid4())
        task = {
            "id": task_id,
            "type": task_type,
            "data": data,
            "status": "pending",
            "created_at": datetime.utcnow().isoformat()
        }
        
        await self.redis.lpush("task_queue", json.dumps(task))
        await self.redis.set(f"task:{task_id}", json.dumps(task))
        
        return task_id
    
    async def get_task_status(self, task_id: str) -> Dict[str, Any]:
        task_data = await self.redis.get(f"task:{task_id}")
        if not task_data:
            return None
        return json.loads(task_data)
    
    async def process_tasks(self):
        while True:
            try:
                # Block until task available
                task_data = await self.redis.brpop("task_queue", timeout=1)
                
                if task_data:
                    task = json.loads(task_data[1])
                    handler = self.task_handlers.get(task["type"])
                    
                    if handler:
                        try:
                            # Update status
                            task["status"] = "processing"
                            await self.redis.set(
                                f"task:{task['id']}",
                                json.dumps(task)
                            )
                            
                            # Execute handler
                            result = await handler(task["data"])
                            
                            # Update with result
                            task["status"] = "completed"
                            task["result"] = result
                            task["completed_at"] = datetime.utcnow().isoformat()
                            
                        except Exception as e:
                            task["status"] = "failed"
                            task["error"] = str(e)
                        
                        await self.redis.set(
                            f"task:{task['id']}",
                            json.dumps(task)
                        )
                
            except Exception as e:
                print(f"Task processing error: {e}")
                await asyncio.sleep(1)

task_queue = TaskQueue(settings.redis_url)

@task_queue.register_handler("send_email")
async def send_email_task(data: Dict[str, Any]):
    await send_email(data["email"], data["subject"], data["body"])
    return {"status": "sent"}

@task_queue.register_handler("process_image")
async def process_image_task(data: Dict[str, Any]):
    # Heavy image processing
    await process_image(data["image_url"])
    return {"status": "processed"}

@app.post("/tasks/enqueue")
async def enqueue_task(task_type: str, data: Dict[str, Any]):
    task_id = await task_queue.enqueue(task_type, data)
    return {"task_id": task_id}

@app.get("/tasks/{task_id}")
async def get_task(task_id: str):
    task = await task_queue.get_task_status(task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task

@app.on_event("startup")
async def startup_task_worker():
    asyncio.create_task(task_queue.process_tasks())
```

Redis-based queues provide reliable task processing with persistence and distribution.

## Real-Time Chat with WebSockets

Build a complete chat system:

```python
from fastapi import WebSocket, WebSocketDisconnect
from typing import Dict, List
from datetime import datetime

class ChatRoom:
    def __init__(self, room_id: str):
        self.room_id = room_id
        self.connections: Dict[str, WebSocket] = {}
        self.message_history: List[Dict] = []
    
    async def connect(self, user_id: str, websocket: WebSocket):
        await websocket.accept()
        self.connections[user_id] = websocket
        
        # Send message history
        await websocket.send_json({
            "type": "history",
            "messages": self.message_history
        })
        
        # Notify others
        await self.broadcast({
            "type": "user_joined",
            "user_id": user_id,
            "timestamp": datetime.utcnow().isoformat()
        }, exclude=user_id)
    
    def disconnect(self, user_id: str):
        if user_id in self.connections:
            del self.connections[user_id]
    
    async def broadcast(self, message: Dict, exclude: str = None):
        disconnected = []
        
        for user_id, connection in self.connections.items():
            if user_id == exclude:
                continue
            
            try:
                await connection.send_json(message)
            except Exception:
                disconnected.append(user_id)
        
        for user_id in disconnected:
            self.disconnect(user_id)
    
    async def send_message(self, user_id: str, message: str):
        msg = {
            "type": "message",
            "user_id": user_id,
            "message": message,
            "timestamp": datetime.utcnow().isoformat()
        }
        
        self.message_history.append(msg)
        if len(self.message_history) > 100:
            self.message_history.pop(0)
        
        await self.broadcast(msg)

chat_rooms: Dict[str, ChatRoom] = {}

def get_chat_room(room_id: str) -> ChatRoom:
    if room_id not in chat_rooms:
        chat_rooms[room_id] = ChatRoom(room_id)
    return chat_rooms[room_id]

@app.websocket("/ws/chat/{room_id}")
async def chat_websocket(
    websocket: WebSocket,
    room_id: str,
    token: str = Query(...)
):
    user = await get_user_from_token(token)
    if not user:
        await websocket.close(code=1008)
        return
    
    room = get_chat_room(room_id)
    await room.connect(user["username"], websocket)
    
    try:
        while True:
            data = await websocket.receive_json()
            
            if data["type"] == "message":
                await room.send_message(user["username"], data["message"])
            elif data["type"] == "typing":
                await room.broadcast({
                    "type": "typing",
                    "user_id": user["username"]
                }, exclude=user["username"])
    
    except WebSocketDisconnect:
        room.disconnect(user["username"])
        await room.broadcast({
            "type": "user_left",
            "user_id": user["username"],
            "timestamp": datetime.utcnow().isoformat()
        })
```

This chat system supports multiple rooms, message history, and real-time notifications.

## Building TaskFlow: Async Features and Real-Time Updates

Let's implement background tasks and WebSockets for TaskFlow to enable notifications and real-time collaboration.

### Background Task Notifications

```python
# app/services/notification_service.py
from fastapi import BackgroundTasks
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.user import User
from app.models.task import Task
from app.models.project import Project
from typing import Optional
import smtplib
from email.mime.text import MIMEText
from app.config import settings

class NotificationService:
    """Service for sending notifications"""
    
    @staticmethod
    async def send_task_assigned_email(
        task: Task,
        assigned_user: User,
        assigner: User
    ):
        """Send email when task is assigned"""
        subject = f"New Task Assigned: {task.title}"
        body = f"""
        Hello {assigned_user.full_name or assigned_user.username},
        
        You have been assigned a new task in project {task.project.name}:
        
        Title: {task.title}
        Priority: {task.priority}
        Due Date: {task.due_date or 'No due date'}
        
        Assigned by: {assigner.full_name or assigner.username}
        
        View task: {settings.frontend_url}/tasks/{task.id}
        """
        
        # In production, use proper email service
        print(f"Sending email to {assigned_user.email}: {subject}")
        # await send_email(assigned_user.email, subject, body)
    
    @staticmethod
    async def send_task_completed_notification(
        task: Task,
        completer: User
    ):
        """Notify project members when task is completed"""
        # Get project members
        # Send notifications to all members
        print(f"Task {task.title} completed by {completer.username}")
    
    @staticmethod
    async def send_project_invitation(
        project: Project,
        invitee_email: str,
        inviter: User,
        role: str
    ):
        """Send project invitation email"""
        subject = f"Invitation to join {project.name}"
        body = f"""
        Hello,
        
        {inviter.full_name or inviter.username} has invited you to join the project:
        
        Project: {project.name}
        Role: {role}
        
        Accept invitation: {settings.frontend_url}/projects/{project.id}/join
        """
        
        print(f"Sending invitation to {invitee_email}")
        # await send_email(invitee_email, subject, body)

# Usage in routes
@router.post("/tasks/", response_model=TaskResponse)
async def create_task(
    task_data: TaskCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    task_service: TaskService = Depends(get_task_service)
):
    """Create task and send notifications"""
    task = await task_service.create_task(task_data, current_user.id)
    
    # Send notification if task is assigned
    if task.assigned_to_id:
        assigned_user = await get_user(db, task.assigned_to_id)
        background_tasks.add_task(
            NotificationService.send_task_assigned_email,
            task,
            assigned_user,
            current_user
        )
    
    return task
```

### WebSocket for Real-Time Updates

```python
# app/api/websockets/project_updates.py
from fastapi import WebSocket, WebSocketDisconnect, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user_ws
from app.models.user import User
from app.models.project import Project
from typing import Dict, Set
import json
from datetime import datetime

class ConnectionManager:
    """Manages WebSocket connections"""
    
    def __init__(self):
        # project_id -> set of websockets
        self.active_connections: Dict[int, Set[WebSocket]] = {}
    
    async def connect(self, websocket: WebSocket, project_id: int):
        """Connect to project updates"""
        await websocket.accept()
        if project_id not in self.active_connections:
            self.active_connections[project_id] = set()
        self.active_connections[project_id].add(websocket)
    
    def disconnect(self, websocket: WebSocket, project_id: int):
        """Disconnect from project updates"""
        if project_id in self.active_connections:
            self.active_connections[project_id].discard(websocket)
            if not self.active_connections[project_id]:
                del self.active_connections[project_id]
    
    async def broadcast_to_project(
        self,
        project_id: int,
        message: dict,
        exclude: WebSocket = None
    ):
        """Broadcast message to all connections in project"""
        if project_id not in self.active_connections:
            return
        
        disconnected = set()
        for connection in self.active_connections[project_id]:
            if connection == exclude:
                continue
            try:
                await connection.send_json(message)
            except:
                disconnected.add(connection)
        
        # Remove disconnected connections
        for conn in disconnected:
            self.disconnect(conn, project_id)

manager = ConnectionManager()

@router.websocket("/projects/{project_id}/updates")
async def project_updates_websocket(
    websocket: WebSocket,
    project_id: int,
    current_user: User = Depends(get_current_user_ws),
    db: AsyncSession = Depends(get_db)
):
    """WebSocket endpoint for real-time project updates"""
    # Verify user has access to project
    project = await ProjectCRUD.get(db, project_id)
    if not project:
        await websocket.close(code=1008, reason="Project not found")
        return
    
    member = await ProjectPermission.get_user_role(project, current_user, db)
    if not member:
        await websocket.close(code=1008, reason="Not a project member")
        return
    
    await manager.connect(websocket, project_id)
    
    try:
        # Send welcome message
        await websocket.send_json({
            "type": "connected",
            "project_id": project_id,
            "user": current_user.username,
            "timestamp": datetime.utcnow().isoformat()
        })
        
        while True:
            # Keep connection alive and handle incoming messages
            data = await websocket.receive_json()
            
            if data.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
            
    except WebSocketDisconnect:
        manager.disconnect(websocket, project_id)
        # Notify others that user left
        await manager.broadcast_to_project(project_id, {
            "type": "user_disconnected",
            "user": current_user.username,
            "timestamp": datetime.utcnow().isoformat()
        })
```

### Broadcasting Task Updates

```python
# app/api/routes/tasks.py (updated)
from app.api.websockets.project_updates import manager

@router.post("/tasks/", response_model=TaskResponse)
async def create_task(
    task_data: TaskCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    task_service: TaskService = Depends(get_task_service)
):
    """Create task and broadcast update"""
    task = await task_service.create_task(task_data, current_user.id)
    
    # Broadcast to project members via WebSocket
    await manager.broadcast_to_project(task.project_id, {
        "type": "task_created",
        "task": {
            "id": task.id,
            "title": task.title,
            "status": task.status,
            "created_by": current_user.username
        },
        "timestamp": datetime.utcnow().isoformat()
    })
    
    # Send email notification in background
    if task.assigned_to_id:
        background_tasks.add_task(
            NotificationService.send_task_assigned_email,
            task,
            await get_user(db, task.assigned_to_id),
            current_user
        )
    
    return task

@router.patch("/tasks/{task_id}/status", response_model=TaskResponse)
async def update_task_status(
    task_id: int,
    new_status: TaskStatus,
    current_user: User = Depends(get_current_user),
    task: Task = Depends(get_task)
):
    """Update task status and broadcast"""
    task.status = new_status
    await db.commit()
    await db.refresh(task)
    
    # Broadcast status change
    await manager.broadcast_to_project(task.project_id, {
        "type": "task_status_changed",
        "task_id": task.id,
        "new_status": new_status,
        "updated_by": current_user.username,
        "timestamp": datetime.utcnow().isoformat()
    })
    
    # Send notification if completed
    if new_status == TaskStatus.done:
        background_tasks.add_task(
            NotificationService.send_task_completed_notification,
            task,
            current_user
        )
    
    return task
```

### Scheduled Background Tasks

```python
# app/core/scheduler.py
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import async_session_maker
from app.models.task import Task, TaskStatus
from app.models.user import User
from sqlalchemy import select
from datetime import datetime, timedelta

scheduler = AsyncIOScheduler()

async def send_daily_digest():
    """Send daily task digest to users"""
    async with async_session_maker() as db:
        # Get all active users
        result = await db.execute(select(User).where(User.is_active == True))
        users = result.scalars().all()
        
        for user in users:
            # Get user's tasks summary
            tasks = await TaskCRUD.get_user_tasks_summary(db, user.id)
            
            if tasks["total_assigned"] > 0:
                # Send digest email
                print(f"Sending daily digest to {user.email}")
                # await send_email(...)

async def check_overdue_tasks():
    """Check and notify about overdue tasks"""
    async with async_session_maker() as db:
        overdue_tasks = await TaskCRUD.get_overdue_tasks(db)
        
        for task in overdue_tasks:
            if task.assigned_to:
                # Send overdue notification
                print(f"Task {task.title} is overdue for {task.assigned_to.email}")

# Schedule tasks
scheduler.add_job(
    send_daily_digest,
    "cron",
    hour=9,
    minute=0,
    id="daily_digest"
)

scheduler.add_job(
    check_overdue_tasks,
    "cron",
    hour=8,
    minute=0,
    id="overdue_check"
)

# Start scheduler in main.py
@app.on_event("startup")
async def startup_event():
    scheduler.start()

@app.on_event("shutdown")
async def shutdown_event():
    scheduler.shutdown()
```

This async system provides:
- **Background notifications** without blocking requests
- **Real-time updates** via WebSockets
- **Scheduled tasks** for daily operations
- **Efficient processing** of async operations
- **Better user experience** with instant feedback

## What's Next for TaskFlow

In the next chapter, we'll write comprehensive tests for TaskFlow, ensuring all our features work correctly and our code remains maintainable.

Asynchronous features like background tasks and WebSockets transform FastAPI from a traditional request-response API into a platform for real-time, interactive applications. The next chapter covers testing strategies to ensure your asynchronous code works correctly.
