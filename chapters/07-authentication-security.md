# Chapter 7: Authentication and Security

## Security Fundamentals

Security in web applications involves multiple layers: authentication (verifying who users are), authorization (determining what they can do), data protection (encrypting sensitive information), and attack prevention (defending against common vulnerabilities). FastAPI provides tools for all these concerns while maintaining its characteristic simplicity and type safety.

Modern authentication typically uses token-based systems, particularly JWT (JSON Web Tokens) for stateless APIs. This approach scales well, works across distributed systems, and integrates cleanly with frontend applications. We'll implement a complete authentication system using industry best practices.

## Password Hashing

Never store plaintext passwords. Use cryptographic hashing with proper algorithms:

```python
from passlib.context import CryptContext
from datetime import datetime, timedelta
from jose import JWTError, jwt
from typing import Optional

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

SECRET_KEY = "your-secret-key-keep-it-secret"
ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = 30

def verify_password(plain_password: str, hashed_password: str) -> bool:
    return pwd_context.verify(plain_password, hashed_password)

def get_password_hash(password: str) -> str:
    return pwd_context.hash(password)

def create_access_token(data: dict, expires_delta: Optional[timedelta] = None):
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.utcnow() + expires_delta
    else:
        expire = datetime.utcnow() + timedelta(minutes=15)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, SECRET_KEY, algorithm=ALGORITHM)
    return encoded_jwt

def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
        return payload
    except JWTError:
        return None
```

Bcrypt is deliberately slow, making brute-force attacks computationally expensive. The JWT functions create and verify tokens with expiration times.

## Authentication Schemas

Define Pydantic models for authentication flows:

```python
from pydantic import BaseModel, EmailStr
from typing import Optional

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    username: Optional[str] = None

class UserLogin(BaseModel):
    username: str
    password: str

class UserRegister(BaseModel):
    username: str
    email: EmailStr
    password: str
    full_name: Optional[str] = None
```

These models validate authentication requests and responses, ensuring proper data structure throughout the authentication process.

## OAuth2 with Password Flow

FastAPI's security utilities simplify OAuth2 implementation:

```python
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession

app = FastAPI()

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="token")

async def authenticate_user(
    db: AsyncSession,
    username: str,
    password: str
) -> Optional[User]:
    user = await UserCRUD.get_by_username(db, username)
    if not user:
        return None
    if not verify_password(password, user.hashed_password):
        return None
    return user

async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    payload = decode_access_token(token)
    if payload is None:
        raise credentials_exception
    
    username: str = payload.get("sub")
    if username is None:
        raise credentials_exception
    
    user = await UserCRUD.get_by_username(db, username)
    if user is None:
        raise credentials_exception
    
    return user

async def get_current_active_user(
    current_user: User = Depends(get_current_user)
) -> User:
    if not current_user.is_active:
        raise HTTPException(status_code=400, detail="Inactive user")
    return current_user
```

These dependencies create a chain from token extraction to user validation, composing naturally in path operations.

## Authentication Endpoints

Implement registration and login:

```python
@app.post("/register", response_model=UserInDB, status_code=status.HTTP_201_CREATED)
async def register(
    user_data: UserRegister,
    db: AsyncSession = Depends(get_db)
):
    # Check if user exists
    existing_user = await UserCRUD.get_by_username(db, user_data.username)
    if existing_user:
        raise HTTPException(
            status_code=400,
            detail="Username already registered"
        )
    
    existing_email = await UserCRUD.get_by_email(db, user_data.email)
    if existing_email:
        raise HTTPException(
            status_code=400,
            detail="Email already registered"
        )
    
    # Hash password and create user
    hashed_password = get_password_hash(user_data.password)
    user = await UserCRUD.create(
        db,
        username=user_data.username,
        email=user_data.email,
        hashed_password=hashed_password,
        full_name=user_data.full_name
    )
    
    return user

@app.post("/token", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db)
):
    user = await authenticate_user(db, form_data.username, form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.username},
        expires_delta=access_token_expires
    )
    
    return {"access_token": access_token, "token_type": "bearer"}

@app.get("/users/me", response_model=UserInDB)
async def read_users_me(
    current_user: User = Depends(get_current_active_user)
):
    return current_user
```

The login endpoint returns a JWT token that clients include in subsequent requests.

## OAuth2 with Social Providers

Integrate social authentication providers:

```python
from authlib.integrations.starlette_client import OAuth
from starlette.middleware.sessions import SessionMiddleware

app.add_middleware(SessionMiddleware, secret_key=settings.secret_key)

oauth = OAuth()

oauth.register(
    name='google',
    client_id=settings.google_client_id,
    client_secret=settings.google_client_secret,
    server_metadata_url='https://accounts.google.com/.well-known/openid-configuration',
    client_kwargs={'scope': 'openid email profile'}
)

oauth.register(
    name='github',
    client_id=settings.github_client_id,
    client_secret=settings.github_client_secret,
    authorize_url='https://github.com/login/oauth/authorize',
    access_token_url='https://github.com/login/oauth/access_token',
    api_base_url='https://api.github.com/',
    client_kwargs={'scope': 'user:email'}
)

@app.get("/auth/{provider}/login")
async def social_login(provider: str, request: Request):
    if provider not in ['google', 'github']:
        raise HTTPException(status_code=400, detail="Unsupported provider")
    
    redirect_uri = request.url_for('social_callback', provider=provider)
    return await oauth.create_client(provider).authorize_redirect(request, redirect_uri)

@app.get("/auth/{provider}/callback")
async def social_callback(
    provider: str,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    try:
        token = await oauth.create_client(provider).authorize_access_token(request)
        user_info = token.get('userinfo')
        
        if not user_info:
            user_info = await oauth.create_client(provider).userinfo(token=token)
        
        # Find or create user
        email = user_info.get('email')
        user = await UserCRUD.get_by_email(db, email)
        
        if not user:
            user = await UserCRUD.create(
                db,
                username=email.split('@')[0],
                email=email,
                full_name=user_info.get('name'),
                oauth_provider=provider,
                oauth_id=user_info.get('sub')
            )
        
        # Create access token
        access_token = create_access_token(data={"sub": user.username})
        
        return {
            "access_token": access_token,
            "token_type": "bearer",
            "user": UserInDB.from_orm(user)
        }
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
```

Social authentication simplifies user onboarding while maintaining security.

## Role-Based Access Control

Implement authorization with role checking:

```python
from enum import Enum

class Role(str, Enum):
    USER = "user"
    MODERATOR = "moderator"
    ADMIN = "admin"

class RoleChecker:
    def __init__(self, allowed_roles: list[Role]):
        self.allowed_roles = allowed_roles
    
    def __call__(self, user: User = Depends(get_current_active_user)):
        if user.role not in self.allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Operation not permitted"
            )
        return user

allow_admin = RoleChecker([Role.ADMIN])
allow_moderator = RoleChecker([Role.MODERATOR, Role.ADMIN])

@app.delete("/posts/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(
    post_id: int,
    user: User = Depends(allow_moderator),
    db: AsyncSession = Depends(get_db)
):
    post = await PostCRUD.get(db, post_id)
    if not post:
        raise HTTPException(status_code=404, detail="Post not found")
    
    # Moderators can delete any post, users only their own
    if user.role == Role.USER and post.author_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not authorized to delete this post"
        )
    
    await PostCRUD.delete(db, post_id)
    return None
```

The `RoleChecker` class creates reusable authorization dependencies for different permission levels.

## Two-Factor Authentication

Implement TOTP-based 2FA:

```python
import pyotp
import qrcode
import io
from fastapi.responses import StreamingResponse

class TwoFactorSecret(Base):
    __tablename__ = "two_factor_secrets"
    
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    secret: Mapped[str] = mapped_column(String(32))
    enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    backup_codes: Mapped[List[str]] = mapped_column(JSON)

@app.post("/auth/2fa/setup")
async def setup_2fa(
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db)
):
    # Generate secret
    secret = pyotp.random_base32()
    
    # Store secret (not yet enabled)
    two_factor = TwoFactorSecret(
        user_id=current_user.id,
        secret=secret,
        enabled=False,
        backup_codes=[pyotp.random_base32()[:8] for _ in range(10)]
    )
    db.add(two_factor)
    await db.commit()
    
    # Generate QR code
    totp = pyotp.TOTP(secret)
    provisioning_uri = totp.provisioning_uri(
        name=current_user.email,
        issuer_name="My App"
    )
    
    return {
        "secret": secret,
        "qr_code_url": f"/auth/2fa/qr?user_id={current_user.id}",
        "backup_codes": two_factor.backup_codes
    }

@app.get("/auth/2fa/qr")
async def get_2fa_qr(
    user_id: int,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db)
):
    if current_user.id != user_id:
        raise HTTPException(status_code=403, detail="Not authorized")
    
    two_factor = await db.get(TwoFactorSecret, user_id)
    if not two_factor:
        raise HTTPException(status_code=404, detail="2FA not set up")
    
    totp = pyotp.TOTP(two_factor.secret)
    provisioning_uri = totp.provisioning_uri(
        name=current_user.email,
        issuer_name="My App"
    )
    
    # Generate QR code
    qr = qrcode.QRCode(version=1, box_size=10, border=5)
    qr.add_data(provisioning_uri)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    
    # Return as image
    buf = io.BytesIO()
    img.save(buf, format='PNG')
    buf.seek(0)
    
    return StreamingResponse(buf, media_type="image/png")

@app.post("/auth/2fa/verify")
async def verify_2fa(
    code: str,
    current_user: User = Depends(get_current_active_user),
    db: AsyncSession = Depends(get_db)
):
    two_factor = await db.get(TwoFactorSecret, current_user.id)
    if not two_factor:
        raise HTTPException(status_code=404, detail="2FA not set up")
    
    totp = pyotp.TOTP(two_factor.secret)
    
    if totp.verify(code):
        two_factor.enabled = True
        await db.commit()
        return {"status": "2FA enabled successfully"}
    else:
        raise HTTPException(status_code=400, detail="Invalid code")

@app.post("/auth/login-2fa")
async def login_with_2fa(
    username: str,
    password: str,
    code: str,
    db: AsyncSession = Depends(get_db)
):
    user = await authenticate_user(db, username, password)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    
    two_factor = await db.get(TwoFactorSecret, user.id)
    if two_factor and two_factor.enabled:
        totp = pyotp.TOTP(two_factor.secret)
        if not totp.verify(code):
            raise HTTPException(status_code=401, detail="Invalid 2FA code")
    
    access_token = create_access_token(data={"sub": user.username})
    return {"access_token": access_token, "token_type": "bearer"}
```

Two-factor authentication adds an additional security layer beyond passwords.

## Refresh Tokens

Implement refresh tokens for better security:

```python
from uuid import uuid4

REFRESH_TOKEN_EXPIRE_DAYS = 7

class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    token: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

def create_refresh_token(user_id: int) -> str:
    return f"{user_id}:{uuid4().hex}"

@app.post("/token/refresh", response_model=Token)
async def refresh_token(
    refresh_token: str,
    db: AsyncSession = Depends(get_db)
):
    # Verify refresh token
    db_token = await db.execute(
        select(RefreshToken).where(RefreshToken.token == refresh_token)
    )
    token = db_token.scalar_one_or_none()
    
    if not token or token.expires_at < datetime.utcnow():
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired refresh token"
        )
    
    # Create new access token
    user = await UserCRUD.get(db, token.user_id)
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": user.username},
        expires_delta=access_token_expires
    )
    
    return {"access_token": access_token, "token_type": "bearer"}
```

Refresh tokens allow users to obtain new access tokens without re-authenticating, balancing security and usability.

## CORS Configuration

Configure Cross-Origin Resource Sharing for frontend integration:

```python
from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "https://yourdomain.com"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
```

Restrict `allow_origins` to specific domains in production to prevent unauthorized cross-origin requests.

## Rate Limiting

Protect against abuse with rate limiting:

```python
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded

limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

@app.post("/token")
@limiter.limit("5/minute")
async def login_rate_limited(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db)
):
    # Login logic here
    pass
```

Rate limiting prevents brute-force attacks on authentication endpoints.

## API Key Authentication

For service-to-service communication, use API keys:

```python
from fastapi.security import APIKeyHeader

api_key_header = APIKeyHeader(name="X-API-Key")

async def verify_api_key(api_key: str = Depends(api_key_header)):
    # In production, check against database
    if api_key != "your-secret-api-key":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid API key"
        )
    return api_key

@app.get("/internal/stats")
async def get_stats(api_key: str = Depends(verify_api_key)):
    return {"stats": "internal data"}
```

API keys work well for automated systems where OAuth flows aren't practical.

## Building TaskFlow: Complete Authentication System

Let's implement a comprehensive authentication and security system for TaskFlow with user registration, login, JWT tokens, and role-based access control.

### User Registration and Login

```python
# app/api/routes/auth.py
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import (
    verify_password,
    get_password_hash,
    create_access_token,
    ACCESS_TOKEN_EXPIRE_MINUTES
)
from app.schemas.user import UserCreate, UserResponse, Token
from app.models.user import User
from app.crud.user import UserCRUD
from datetime import timedelta

router = APIRouter(prefix="/auth", tags=["authentication"])

@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED
)
async def register(
    user_data: UserCreate,
    db: AsyncSession = Depends(get_db)
):
    """Register a new user"""
    # Check if user exists
    existing_user = await UserCRUD.get_by_email(db, user_data.email)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email already registered"
        )
    
    existing_username = await UserCRUD.get_by_username(db, user_data.username)
    if existing_username:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username already taken"
        )
    
    # Create user
    hashed_password = get_password_hash(user_data.password)
    user = await UserCRUD.create(
        db,
        user_data.dict(exclude={"password"}),
        hashed_password
    )
    
    return user

@router.post("/login", response_model=Token)
async def login(
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db)
):
    """Login and get access token"""
    user = await UserCRUD.get_by_username(db, form_data.username)
    
    if not user or not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user"
        )
    
    access_token_expires = timedelta(minutes=ACCESS_TOKEN_EXPIRE_MINUTES)
    access_token = create_access_token(
        data={"sub": str(user.id)},
        expires_delta=access_token_expires
    )
    
    return {"access_token": access_token, "token_type": "bearer"}
```

### Project Permission System

```python
# app/core/permissions.py
from fastapi import Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.user import User
from app.models.project import Project, ProjectMember
from app.models.task import Task
from sqlalchemy import select
from typing import Optional

class ProjectPermission:
    """Project permission checker"""
    
    OWNER = "owner"
    ADMIN = "admin"
    MEMBER = "member"
    VIEWER = "viewer"
    
    @staticmethod
    async def get_user_role(
        project: Project,
        user: User,
        db: AsyncSession
    ) -> Optional[str]:
        """Get user's role in project"""
        # Owner has all permissions
        if project.owner_id == user.id:
            return ProjectPermission.OWNER
        
        # Check membership
        result = await db.execute(
            select(ProjectMember).where(
                ProjectMember.project_id == project.id,
                ProjectMember.user_id == user.id
            )
        )
        member = result.scalar_one_or_none()
        
        return member.role if member else None
    
    @staticmethod
    def require_role(required_role: str):
        """Dependency factory for role requirements"""
        role_hierarchy = {
            ProjectPermission.VIEWER: 1,
            ProjectPermission.MEMBER: 2,
            ProjectPermission.ADMIN: 3,
            ProjectPermission.OWNER: 4
        }
        
        async def role_checker(
            project: Project,
            current_user: User = Depends(get_current_user),
            db: AsyncSession = Depends(get_db)
        ) -> ProjectMember:
            role = await ProjectPermission.get_user_role(project, current_user, db)
            
            if not role:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Not a member of this project"
                )
            
            if role_hierarchy.get(role, 0) < role_hierarchy.get(required_role, 0):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail=f"Requires {required_role} role or higher"
                )
            
            return ProjectMember(project_id=project.id, user_id=current_user.id, role=role)
        
        return role_checker

# Usage in routes
require_project_admin = ProjectPermission.require_role(ProjectPermission.ADMIN)
require_project_member = ProjectPermission.require_role(ProjectPermission.MEMBER)
```

### Task Assignment Permissions

```python
# app/api/routes/tasks.py (partial)
from fastapi import APIRouter, Depends, HTTPException, status
from app.core.security import get_current_user
from app.core.permissions import require_project_member
from app.models.user import User
from app.models.project import Project
from app.models.task import Task
from app.schemas.task import TaskCreate, TaskResponse, TaskUpdate
from app.services.task_service import TaskService, get_task_service

router = APIRouter(prefix="/tasks", tags=["tasks"])

@router.post(
    "/",
    response_model=TaskResponse,
    status_code=status.HTTP_201_CREATED
)
async def create_task(
    task_data: TaskCreate,
    current_user: User = Depends(get_current_user),
    project: Project = Depends(get_project),
    member: ProjectMember = Depends(require_project_member),
    task_service: TaskService = Depends(get_task_service)
):
    """Create a new task (requires project membership)"""
    # Verify user has permission to create tasks
    if member.role not in ["owner", "admin", "member"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Viewers cannot create tasks"
        )
    
    return await task_service.create_task(
        task_data,
        current_user.id,
        project
    )

@router.patch(
    "/{task_id}/assign",
    response_model=TaskResponse
)
async def assign_task(
    task_id: int,
    assigned_to_id: int,
    current_user: User = Depends(get_current_user),
    task: Task = Depends(get_task),
    project: Project = Depends(lambda: task.project),
    member: ProjectMember = Depends(require_project_admin)
):
    """Assign task to user (requires admin role)"""
    # Only admins and owners can assign tasks
    return await task_service.update_task(
        task,
        TaskUpdate(assigned_to_id=assigned_to_id)
    )
```

### Rate Limiting for Auth Endpoints

```python
# app/core/rate_limit.py
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.util import get_remote_address
from slowapi.errors import RateLimitExceeded
from fastapi import Request

limiter = Limiter(key_func=get_remote_address)

# Apply to auth routes
@router.post("/login")
@limiter.limit("5/minute")
async def login_rate_limited(
    request: Request,
    form_data: OAuth2PasswordRequestForm = Depends(),
    db: AsyncSession = Depends(get_db)
):
    """Login with rate limiting"""
    # Same login logic as before
    pass

@router.post("/register")
@limiter.limit("3/hour")
async def register_rate_limited(
    request: Request,
    user_data: UserCreate,
    db: AsyncSession = Depends(get_db)
):
    """Register with rate limiting"""
    # Same registration logic as before
    pass
```

### Security Headers Middleware

```python
# app/main.py (updated)
from fastapi import FastAPI
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.middleware.httpsredirect import HTTPSRedirectMiddleware
from starlette.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

app = FastAPI()

# Security headers
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response

# In production, enable HTTPS redirect
# app.add_middleware(HTTPSRedirectMiddleware)
```

This authentication system provides:
- **Secure user registration** with password hashing
- **JWT-based authentication** for stateless API
- **Role-based access control** for projects
- **Rate limiting** to prevent abuse
- **Security headers** for protection
- **Permission checking** at the endpoint level

## What's Next for TaskFlow

In the next chapter, we'll add asynchronous features to TaskFlow: background tasks for sending notifications, WebSockets for real-time updates, and async processing for heavy operations.

Security is not optional. Implementing proper authentication, authorization, and protection mechanisms ensures your API and user data remain safe. The next chapter explores asynchronous features like background tasks and WebSockets, which enable real-time functionality in your applications.
