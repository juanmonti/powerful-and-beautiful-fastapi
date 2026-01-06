# Chapter 13: Advanced Authentication and OAuth

## Beyond Basic Authentication

While JWT tokens and password-based authentication work well for many applications, modern applications often need more sophisticated authentication patterns. OAuth 2.0 integration with external providers, social authentication, single sign-on (SSO), and multi-tenant authentication are common requirements for enterprise applications.

This chapter explores advanced authentication patterns, showing you how to integrate with OAuth providers, implement social login, and build secure multi-tenant systems.

## OAuth 2.0 with External Providers

### Google OAuth Integration

Install required packages:

```bash
pip install authlib httpx
```

Configure Google OAuth:

```python
# app/core/oauth.py
from authlib.integrations.starlette_client import OAuth
from starlette.config import Config
from app.config import settings

config = Config()
oauth = OAuth(config)

oauth.register(
    name='google',
    client_id=settings.google_client_id,
    client_secret=settings.google_client_secret,
    server_metadata_url='https://accounts.google.com/.well-known/openid-configuration',
    client_kwargs={
        'scope': 'openid email profile'
    }
)
```

Implement Google login:

```python
# app/api/routes/auth.py
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import RedirectResponse
from app.core.oauth import oauth
from app.core.security import create_access_token
from app.models.user import User
from app.crud.user import UserCRUD

router = APIRouter(prefix="/auth", tags=["authentication"])

@router.get("/login/google")
async def google_login(request: Request):
    """Initiate Google OAuth login"""
    redirect_uri = request.url_for('google_callback')
    return await oauth.google.authorize_redirect(request, redirect_uri)

@router.get("/auth/google/callback")
async def google_callback(request: Request, db: AsyncSession = Depends(get_db)):
    """Handle Google OAuth callback"""
    token = await oauth.google.authorize_access_token(request)
    user_info = token.get('userinfo')
    
    if not user_info:
        raise HTTPException(status_code=400, detail="Failed to get user info")
    
    email = user_info.get('email')
    google_id = user_info.get('sub')
    
    # Find or create user
    user = await UserCRUD.get_by_email(db, email)
    
    if not user:
        # Create new user
        user = await UserCRUD.create_from_oauth(
            db,
            email=email,
            username=user_info.get('name', email.split('@')[0]),
            oauth_provider='google',
            oauth_id=google_id
        )
    else:
        # Update OAuth info
        user.oauth_provider = 'google'
        user.oauth_id = google_id
        await db.commit()
    
    # Create access token
    access_token = create_access_token(data={"sub": str(user.id)})
    
    # Redirect to frontend with token
    frontend_url = settings.frontend_url
    return RedirectResponse(
        url=f"{frontend_url}/auth/callback?token={access_token}"
    )
```

### GitHub OAuth Integration

```python
# app/core/oauth.py (continued)
oauth.register(
    name='github',
    client_id=settings.github_client_id,
    client_secret=settings.github_client_secret,
    access_token_url='https://github.com/login/oauth/access_token',
    authorize_url='https://github.com/login/oauth/authorize',
    api_base_url='https://api.github.com/',
    client_kwargs={'scope': 'user:email'}
)

@router.get("/login/github")
async def github_login(request: Request):
    """Initiate GitHub OAuth login"""
    redirect_uri = request.url_for('github_callback')
    return await oauth.github.authorize_redirect(request, redirect_uri)

@router.get("/auth/github/callback")
async def github_callback(request: Request, db: AsyncSession = Depends(get_db)):
    """Handle GitHub OAuth callback"""
    token = await oauth.github.authorize_access_token(request)
    
    # Get user info from GitHub API
    async with httpx.AsyncClient() as client:
        response = await client.get(
            'https://api.github.com/user',
            headers={'Authorization': f"token {token['access_token']}"}
        )
        github_user = response.json()
        
        # Get email
        email_response = await client.get(
            'https://api.github.com/user/emails',
            headers={'Authorization': f"token {token['access_token']}"}
        )
        emails = email_response.json()
        email = next((e['email'] for e in emails if e['primary']), None)
    
    if not email:
        raise HTTPException(status_code=400, detail="Email not available")
    
    # Find or create user
    user = await UserCRUD.get_by_email(db, email)
    
    if not user:
        user = await UserCRUD.create_from_oauth(
            db,
            email=email,
            username=github_user.get('login'),
            oauth_provider='github',
            oauth_id=str(github_user['id'])
        )
    
    access_token = create_access_token(data={"sub": str(user.id)})
    return RedirectResponse(
        url=f"{settings.frontend_url}/auth/callback?token={access_token}"
    )
```

## Social Authentication

Create a unified social authentication system:

```python
# app/core/social_auth.py
from enum import Enum
from typing import Optional

class OAuthProvider(str, Enum):
    """Supported OAuth providers"""
    google = "google"
    github = "github"
    microsoft = "microsoft"
    apple = "apple"

class SocialAuthService:
    """Service for social authentication"""
    
    @staticmethod
    async def authenticate(
        provider: OAuthProvider,
        access_token: str,
        db: AsyncSession
    ) -> User:
        """Authenticate user via social provider"""
        if provider == OAuthProvider.google:
            return await SocialAuthService._authenticate_google(access_token, db)
        elif provider == OAuthProvider.github:
            return await SocialAuthService._authenticate_github(access_token, db)
        else:
            raise HTTPException(status_code=400, detail="Unsupported provider")
    
    @staticmethod
    async def _authenticate_google(access_token: str, db: AsyncSession) -> User:
        """Authenticate with Google"""
        async with httpx.AsyncClient() as client:
            response = await client.get(
                'https://www.googleapis.com/oauth2/v2/userinfo',
                headers={'Authorization': f'Bearer {access_token}'}
            )
            user_info = response.json()
            
            email = user_info.get('email')
            google_id = user_info.get('id')
            
            user = await UserCRUD.get_by_oauth(db, 'google', google_id)
            if not user:
                user = await UserCRUD.create_from_oauth(
                    db,
                    email=email,
                    username=user_info.get('name', email.split('@')[0]),
                    oauth_provider='google',
                    oauth_id=google_id
                )
            
            return user
```

## Multi-Tenant Authentication

Implement organization-based multi-tenancy:

```python
# app/models/organization.py
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy import String, Integer, ForeignKey, Boolean
from app.core.database import Base
from typing import List

class Organization(Base):
    __tablename__ = "organizations"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(200))
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    
    members: Mapped[List["OrganizationMember"]] = relationship(back_populates="organization")

class OrganizationMember(Base):
    __tablename__ = "organization_members"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id"))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    role: Mapped[str] = mapped_column(String(20), default="member")
    
    organization: Mapped["Organization"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship()
```

Tenant-aware dependencies:

```python
# app/api/dependencies.py
async def get_current_organization(
    organization_slug: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
) -> Organization:
    """Get current organization and verify membership"""
    organization = await db.execute(
        select(Organization).where(Organization.slug == organization_slug)
    )
    organization = organization.scalar_one_or_none()
    
    if not organization:
        raise HTTPException(status_code=404, detail="Organization not found")
    
    # Check membership
    member = await db.execute(
        select(OrganizationMember).where(
            OrganizationMember.organization_id == organization.id,
            OrganizationMember.user_id == current_user.id
        )
    )
    member = member.scalar_one_or_none()
    
    if not member:
        raise HTTPException(
            status_code=403,
            detail="Not a member of this organization"
        )
    
    return organization

# Usage in routes
@router.get("/{org_slug}/projects")
async def list_org_projects(
    organization: Organization = Depends(get_current_organization),
    db: AsyncSession = Depends(get_db)
):
    """List projects for organization"""
    projects = await ProjectCRUD.get_by_organization(db, organization.id)
    return projects
```

## Single Sign-On (SSO)

Implement SAML-based SSO:

```python
# app/core/sso.py
from onelogin.saml2.auth import OneLogin_Saml2_Auth
from onelogin.saml2.utils import OneLogin_Saml2_Utils

class SSOService:
    """SAML SSO service"""
    
    def __init__(self, settings: dict):
        self.settings = settings
    
    def prepare_request(self, request: Request) -> dict:
        """Prepare SAML request"""
        return {
            'https': 'on' if request.url.scheme == 'https' else 'off',
            'http_host': request.client.host,
            'script_name': request.url.path,
            'server_port': request.url.port,
            'get_data': dict(request.query_params),
            'post_data': {}
        }
    
    async def initiate_login(self, request: Request) -> str:
        """Initiate SSO login"""
        req = self.prepare_request(request)
        auth = OneLogin_Saml2_Auth(req, self.settings)
        return auth.login()
    
    async def process_response(self, request: Request, db: AsyncSession) -> User:
        """Process SAML response"""
        req = self.prepare_request(request)
        auth = OneLogin_Saml2_Auth(req, self.settings)
        auth.process_response()
        
        if auth.is_authenticated():
            attributes = auth.get_attributes()
            email = attributes.get('email', [None])[0]
            
            if email:
                user = await UserCRUD.get_by_email(db, email)
                if not user:
                    user = await UserCRUD.create_from_sso(db, email, attributes)
                return user
        
        raise HTTPException(status_code=401, detail="SSO authentication failed")
```

## API Key Authentication

For service-to-service communication:

```python
# app/models/api_key.py
class APIKey(Base):
    __tablename__ = "api_keys"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(100))
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    organization_id: Mapped[Optional[int]] = mapped_column(ForeignKey("organizations.id"))
    scopes: Mapped[List[str]] = mapped_column(ARRAY(String))
    expires_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

# API Key dependency
async def verify_api_key(
    api_key: str = Header(..., alias="X-API-Key"),
    db: AsyncSession = Depends(get_db)
) -> APIKey:
    """Verify API key"""
    key_obj = await db.execute(
        select(APIKey).where(
            APIKey.key == api_key,
            APIKey.is_active == True
        )
    )
    key_obj = key_obj.scalar_one_or_none()
    
    if not key_obj:
        raise HTTPException(status_code=401, detail="Invalid API key")
    
    if key_obj.expires_at and key_obj.expires_at < datetime.utcnow():
        raise HTTPException(status_code=401, detail="API key expired")
    
    return key_obj

# Usage
@router.get("/internal/stats")
async def get_stats(
    api_key: APIKey = Depends(verify_api_key)
):
    """Internal endpoint requiring API key"""
    return {"stats": "data"}
```

## Building TaskFlow: Advanced Authentication

Let's implement advanced authentication for TaskFlow.

### OAuth Integration for TaskFlow

```python
# app/core/oauth.py (TaskFlow)
from authlib.integrations.starlette_client import OAuth
from app.config import settings

oauth = OAuth()

# Register providers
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
    access_token_url='https://github.com/login/oauth/access_token',
    authorize_url='https://github.com/login/oauth/authorize',
    api_base_url='https://api.github.com/',
    client_kwargs={'scope': 'user:email'}
)
```

### Social Login Routes

```python
# app/api/routes/auth.py (TaskFlow OAuth)
@router.get("/login/{provider}")
async def oauth_login(
    provider: str,
    request: Request
):
    """Initiate OAuth login"""
    if provider not in ['google', 'github']:
        raise HTTPException(status_code=400, detail="Unsupported provider")
    
    redirect_uri = request.url_for(f'{provider}_callback')
    return await oauth.__getattr__(provider).authorize_redirect(request, redirect_uri)

@router.get("/auth/{provider}/callback")
async def oauth_callback(
    provider: str,
    request: Request,
    db: AsyncSession = Depends(get_db)
):
    """Handle OAuth callback"""
    token = await oauth.__getattr__(provider).authorize_access_token(request)
    
    # Get user info based on provider
    if provider == 'google':
        user_info = token.get('userinfo')
        email = user_info.get('email')
        oauth_id = user_info.get('sub')
    elif provider == 'github':
        async with httpx.AsyncClient() as client:
            response = await client.get(
                'https://api.github.com/user',
                headers={'Authorization': f"token {token['access_token']}"}
            )
            user_info = response.json()
            email = user_info.get('email')
            oauth_id = str(user_info.get('id'))
    
    # Find or create user
    user = await UserCRUD.get_by_email(db, email)
    if not user:
        user = await UserCRUD.create_from_oauth(
            db,
            email=email,
            username=user_info.get('name', email.split('@')[0]),
            oauth_provider=provider,
            oauth_id=oauth_id
        )
    
    # Create TaskFlow access token
    access_token = create_access_token(data={"sub": str(user.id)})
    
    return RedirectResponse(
        url=f"{settings.frontend_url}/auth/callback?token={access_token}"
    )
```

### Project Invitations

```python
# app/models/invitation.py
class ProjectInvitation(Base):
    __tablename__ = "project_invitations"
    
    id: Mapped[int] = mapped_column(primary_key=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id"))
    email: Mapped[str] = mapped_column(String(255), index=True)
    role: Mapped[str] = mapped_column(String(20))
    token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    invited_by_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    accepted_at: Mapped[Optional[datetime]] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

# Invitation service
class InvitationService:
    @staticmethod
    async def create_invitation(
        project_id: int,
        email: str,
        role: str,
        invited_by_id: int,
        db: AsyncSession
    ) -> ProjectInvitation:
        """Create project invitation"""
        token = secrets.token_urlsafe(32)
        invitation = ProjectInvitation(
            project_id=project_id,
            email=email,
            role=role,
            token=token,
            invited_by_id=invited_by_id,
            expires_at=datetime.utcnow() + timedelta(days=7)
        )
        db.add(invitation)
        await db.commit()
        
        # Send invitation email
        await send_invitation_email(email, project_id, token)
        
        return invitation
    
    @staticmethod
    async def accept_invitation(
        token: str,
        user_id: int,
        db: AsyncSession
    ) -> ProjectMember:
        """Accept project invitation"""
        invitation = await db.execute(
            select(ProjectInvitation).where(
                ProjectInvitation.token == token,
                ProjectInvitation.expires_at > datetime.utcnow(),
                ProjectInvitation.accepted_at.is_(None)
            )
        )
        invitation = invitation.scalar_one_or_none()
        
        if not invitation:
            raise HTTPException(status_code=400, detail="Invalid or expired invitation")
        
        # Verify email matches
        user = await db.get(User, user_id)
        if user.email != invitation.email:
            raise HTTPException(status_code=400, detail="Invitation email mismatch")
        
        # Create project member
        member = ProjectMember(
            project_id=invitation.project_id,
            user_id=user_id,
            role=invitation.role
        )
        db.add(member)
        
        invitation.accepted_at = datetime.utcnow()
        await db.commit()
        
        return member
```

### Security Headers

```python
# app/main.py (TaskFlow security headers)
@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-XSS-Protection"] = "1; mode=block"
    response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    response.headers["Content-Security-Policy"] = "default-src 'self'"
    return response
```

Advanced authentication patterns enable enterprise-grade security and user experience. OAuth integration, social login, and multi-tenant support are essential for modern applications. The next chapter explores task queues and background processing for handling heavy workloads.

