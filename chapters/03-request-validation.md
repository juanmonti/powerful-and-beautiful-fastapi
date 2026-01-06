# Chapter 3: Request Handling and Validation with Pydantic

## The Power of Pydantic

Pydantic is the secret weapon that makes FastAPI so powerful. While many frameworks treat validation as an afterthought, FastAPI places it at the center of your application architecture. Pydantic models serve as your single source of truth for data structure, validation rules, and documentation.

When a request arrives at your FastAPI application, Pydantic performs a series of transformations. It parses the incoming data, coerces it to the correct types, validates it against your constraints, and provides detailed error messages if anything fails. All of this happens automatically, before your code runs, ensuring that your business logic only deals with valid, correctly typed data.

## Building Robust Models

Let's explore how to create comprehensive data models that handle real-world complexity:

```python
from pydantic import BaseModel, Field, validator, field_validator
from datetime import datetime, date
from typing import List, Optional
import re

class ProductTag(BaseModel):
    name: str = Field(..., min_length=1, max_length=50)
    color: str = Field(..., pattern="^#[0-9A-Fa-f]{6}$")

class Product(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    price: float = Field(..., gt=0, le=1000000)
    discount_percentage: float = Field(0, ge=0, le=100)
    stock_quantity: int = Field(..., ge=0)
    tags: List[ProductTag] = []
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: Optional[datetime] = None
    
    @field_validator('name')
    @classmethod
    def name_must_not_be_empty(cls, v):
        if not v or v.isspace():
            raise ValueError('name cannot be empty or whitespace')
        return v.strip()
    
    @field_validator('price')
    @classmethod
    def price_must_be_reasonable(cls, v):
        if v > 100000:
            raise ValueError('price seems unreasonably high')
        return round(v, 2)

    class Config:
        json_schema_extra = {
            "example": {
                "name": "Premium Laptop",
                "description": "High-performance laptop for developers",
                "price": 1299.99,
                "discount_percentage": 10,
                "stock_quantity": 50,
                "tags": [
                    {"name": "electronics", "color": "#3B82F6"},
                    {"name": "computers", "color": "#10B981"}
                ]
            }
        }
```

This model demonstrates several validation techniques. The `Field` function applies constraints like minimum and maximum values, string lengths, and regex patterns. Custom validators perform complex business logic that can't be expressed through simple constraints. The `Config` class includes example data for documentation.

## Complex Validation Scenarios

Real applications often require sophisticated validation logic. Here's how to handle common scenarios:

```python
class CreditCard(BaseModel):
    number: str
    holder_name: str
    expiry_month: int = Field(..., ge=1, le=12)
    expiry_year: int
    cvv: str = Field(..., pattern=r"^\d{3,4}$")
    
    @field_validator('number')
    @classmethod
    def validate_card_number(cls, v):
        """Luhn algorithm validation"""
        v = v.replace(" ", "").replace("-", "")
        if not v.isdigit():
            raise ValueError('card number must contain only digits')
        
        if len(v) not in [13, 15, 16, 19]:
            raise ValueError('invalid card number length')
        
        # Simple Luhn check
        digits = [int(d) for d in v]
        checksum = 0
        for i, digit in enumerate(reversed(digits)):
            if i % 2 == 1:
                digit *= 2
                if digit > 9:
                    digit -= 9
            checksum += digit
        
        if checksum % 10 != 0:
            raise ValueError('invalid card number')
        
        return v
    
    @field_validator('holder_name')
    @classmethod
    def validate_holder_name(cls, v):
        if not re.match(r'^[A-Za-z\s]+$', v):
            raise ValueError('holder name must contain only letters and spaces')
        return v.upper()
    
    @model_validator(mode='after')
    def check_expiry(self):
        current_year = datetime.now().year
        current_month = datetime.now().month
        
        if self.expiry_year < current_year:
            raise ValueError('card has expired')
        
        if self.expiry_year == current_year and self.expiry_month < current_month:
            raise ValueError('card has expired')
        
        return self

class Address(BaseModel):
    street: str = Field(..., min_length=5, max_length=200)
    city: str = Field(..., min_length=2, max_length=100)
    state: str = Field(..., pattern=r'^[A-Z]{2}$')
    zip_code: str = Field(..., pattern=r'^\d{5}(-\d{4})?$')
    country: str = "US"
    
    @field_validator('street', 'city')
    @classmethod
    def capitalize_fields(cls, v):
        return v.title()

class PhoneNumber(BaseModel):
    country_code: str = Field(..., pattern=r'^\+\d{1,3}$')
    number: str = Field(..., pattern=r'^\d{10}$')
    extension: Optional[str] = Field(None, pattern=r'^\d{1,6}$')
    type: str = Field("mobile", pattern=r'^(mobile|home|work)$')
    
    @property
    def formatted(self) -> str:
        """Format phone number for display"""
        num = self.number
        formatted = f"{self.country_code} ({num[:3]}) {num[3:6]}-{num[6:]}"
        if self.extension:
            formatted += f" ext. {self.extension}"
        return formatted

class Customer(BaseModel):
    first_name: str = Field(..., min_length=1, max_length=50)
    last_name: str = Field(..., min_length=1, max_length=50)
    email: EmailStr
    phone: PhoneNumber
    billing_address: Address
    shipping_address: Optional[Address] = None
    payment_method: CreditCard
    birth_date: date
    
    @field_validator('birth_date')
    @classmethod
    def validate_age(cls, v):
        today = date.today()
        age = today.year - v.year - ((today.month, today.day) < (v.month, v.day))
        
        if age < 18:
            raise ValueError('customer must be at least 18 years old')
        if age > 120:
            raise ValueError('invalid birth date')
        
        return v
    
    @model_validator(mode='after')
    def set_default_shipping(self):
        if self.shipping_address is None:
            self.shipping_address = self.billing_address
        return self
```

This code block demonstrates how to handle complex validation scenarios, including credit card number validation using the Luhn algorithm, address validation with specific patterns, and phone number formatting.

## Custom Validators and Data Transformation

Validators in Pydantic serve dual purposes: they ensure data integrity and can transform data into the format your application needs:

```python
from pydantic import BaseModel, field_validator
from typing import List
import re

class Article(BaseModel):
    title: str
    content: str
    tags: List[str]
    slug: Optional[str] = None
    
    @field_validator('title')
    @classmethod
    def title_must_be_capitalized(cls, v):
        if not v[0].isupper():
            return v.capitalize()
        return v
    
    @field_validator('tags')
    @classmethod
    def tags_must_be_lowercase(cls, v):
        return [tag.lower().strip() for tag in v]
    
    @field_validator('slug', always=True)
    @classmethod
    def generate_slug(cls, v, info):
        if v:
            return v
        title = info.data.get('title', '')
        slug = re.sub(r'[^\w\s-]', '', title.lower())
        slug = re.sub(r'[-\s]+', '-', slug)
        return slug
```

The `generate_slug` validator runs even when no slug is provided, automatically creating one from the title. This pattern is useful for computed fields that depend on other field values.

## Model Composition and Inheritance

Real applications often have related models that share common fields. Pydantic's inheritance and composition features help you maintain DRY principles:

```python
from pydantic import BaseModel, EmailStr
from datetime import datetime
from typing import Optional

class TimestampMixin(BaseModel):
    created_at: datetime = Field(default_factory=datetime.now)
    updated_at: Optional[datetime] = None

class UserBase(BaseModel):
    username: str = Field(..., min_length=3, max_length=50)
    email: EmailStr
    full_name: Optional[str] = None

class UserCreate(UserBase):
    password: str = Field(..., min_length=8)

class UserUpdate(BaseModel):
    username: Optional[str] = Field(None, min_length=3, max_length=50)
    email: Optional[EmailStr] = None
    full_name: Optional[str] = None
    password: Optional[str] = Field(None, min_length=8)

class UserInDB(UserBase, TimestampMixin):
    id: int
    hashed_password: str
    is_active: bool = True
    is_superuser: bool = False

class UserResponse(UserBase, TimestampMixin):
    id: int
    is_active: bool
```

This pattern creates a clear separation between different representations of the same entity. `UserCreate` accepts passwords, `UserInDB` stores hashed passwords internally, and `UserResponse` never exposes password data.

## Query Parameter Validation

Query parameters benefit from the same validation capabilities as request bodies. The `Query` class provides additional control:

```python
from fastapi import FastAPI, Query
from typing import List, Optional
from enum import Enum

app = FastAPI()

class SortOrder(str, Enum):
    asc = "asc"
    desc = "desc"

@app.get("/products/search")
async def search_products(
    q: str = Query(..., min_length=3, max_length=100),
    category: List[str] = Query(
        [],
        description="Filter by categories"
    ),
    min_price: float = Query(0, ge=0),
    max_price: float = Query(None, ge=0),
    in_stock: bool = Query(True),
    sort_by: str = Query("name"),
    order: SortOrder = Query(SortOrder.asc),
    page: int = Query(1, ge=1),
    per_page: int = Query(20, ge=1, le=100)
):
    return {
        "query": q,
        "filters": {
            "category": category,
            "price_range": [min_price, max_price],
            "in_stock": in_stock
        },
        "sorting": {
            "field": sort_by,
            "order": order
        },
        "pagination": {
            "page": page,
            "per_page": per_page
        }
    }
```

Using enums for parameters with fixed choices provides type safety and automatic documentation of valid values. The query parameter validation ensures clients can't request unreasonable page sizes or negative prices.

## Path Parameter Validation

Path parameters can also be validated beyond their basic types:

```python
from fastapi import FastAPI, Path

app = FastAPI()

@app.get("/users/{user_id}/posts/{post_id}")
async def get_user_post(
    user_id: int = Path(..., ge=1, description="The user's ID"),
    post_id: int = Path(..., ge=1, le=10000, description="The post ID")
):
    return {"user_id": user_id, "post_id": post_id}

@app.get("/items/{item_code}")
async def get_item(
    item_code: str = Path(
        ...,
        pattern="^[A-Z]{3}-\d{4}$",
        description="Item code in format ABC-1234"
    )
):
    return {"item_code": item_code}
```

Path validation is particularly important because path parameters come directly from the URL, where users might manually edit values.

## Header and Cookie Validation

Headers and cookies follow the same validation patterns:

```python
from fastapi import FastAPI, Header, Cookie
from typing import Optional

app = FastAPI()

@app.get("/items/")
async def read_items(
    user_agent: Optional[str] = Header(None),
    accept_language: Optional[str] = Header(None, alias="Accept-Language"),
    session_id: Optional[str] = Cookie(None),
    api_key: str = Header(..., description="API key for authentication")
):
    return {
        "user_agent": user_agent,
        "language": accept_language,
        "session": session_id,
        "authenticated": bool(api_key)
    }
```

The `alias` parameter handles HTTP headers that use hyphens, which aren't valid in Python variable names.

## Advanced Validation Techniques

Pydantic supports sophisticated validation scenarios through model validators and root validators:

```python
from pydantic import BaseModel, model_validator
from datetime import datetime

class Event(BaseModel):
    name: str
    start_date: datetime
    end_date: datetime
    max_participants: int
    current_participants: int = 0
    
    @model_validator(mode='after')
    def check_dates_and_capacity(self):
        if self.end_date <= self.start_date:
            raise ValueError('end_date must be after start_date')
        
        if self.current_participants > self.max_participants:
            raise ValueError(
                'current_participants cannot exceed max_participants'
            )
        
        if self.start_date < datetime.now():
            raise ValueError('cannot create events in the past')
        
        return self

class PriceRange(BaseModel):
    min_price: Optional[float] = None
    max_price: Optional[float] = None
    
    @model_validator(mode='after')
    def check_price_range(self):
        if (self.min_price is not None and 
            self.max_price is not None and 
            self.min_price > self.max_price):
            raise ValueError('min_price must be less than max_price')
        return self
```

Model validators have access to all fields and can perform cross-field validation that wouldn't be possible with individual field validators.

## Handling Complex Nested Structures

Real-world APIs often deal with deeply nested data structures. Pydantic handles these elegantly:

```python
from pydantic import BaseModel
from typing import List, Dict

class Coordinates(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)

class Address(BaseModel):
    street: str
    city: str
    country: str
    coordinates: Optional[Coordinates] = None

class PhoneNumber(BaseModel):
    country_code: str
    number: str
    type: str = "mobile"

class Company(BaseModel):
    name: str
    addresses: List[Address]
    phone_numbers: List[PhoneNumber] = []
    metadata: Dict[str, str] = {}

@app.post("/companies/")
async def create_company(company: Company):
    return {
        "message": "Company created",
        "company": company,
        "total_locations": len(company.addresses)
    }
```

FastAPI validates the entire nested structure, ensuring that coordinates are within valid ranges, all required fields are present, and types are correct throughout the hierarchy.

## Dynamic Validation Rules

Sometimes validation rules need to be dynamic based on business logic:

```python
from pydantic import BaseModel, field_validator, model_validator, Field
from typing import Optional, List, Dict, Any
from datetime import datetime, time
from enum import Enum

class DiscountType(str, Enum):
    percentage = "percentage"
    fixed_amount = "fixed_amount"
    buy_x_get_y = "buy_x_get_y"

class Discount(BaseModel):
    type: DiscountType
    value: float
    min_purchase: Optional[float] = None
    max_discount: Optional[float] = None
    applicable_products: List[str] = []
    valid_from: datetime
    valid_until: datetime
    
    @model_validator(mode='after')
    def validate_discount_rules(self):
        # Validate percentage discounts
        if self.type == DiscountType.percentage:
            if not 0 < self.value <= 100:
                raise ValueError('percentage discount must be between 0 and 100')
        
        # Validate fixed amount discounts
        elif self.type == DiscountType.fixed_amount:
            if self.value <= 0:
                raise ValueError('fixed discount must be positive')
            
            if self.min_purchase and self.value >= self.min_purchase:
                raise ValueError('discount cannot be greater than minimum purchase')
        
        # Validate date range
        if self.valid_until <= self.valid_from:
            raise ValueError('valid_until must be after valid_from')
        
        # Validate max discount for percentage type
        if self.type == DiscountType.percentage and self.max_discount:
            if self.max_discount <= 0:
                raise ValueError('max_discount must be positive')
        
        return self

class BusinessHours(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)  # 0=Monday, 6=Sunday
    open_time: time
    close_time: time
    is_closed: bool = False
    
    @model_validator(mode='after')
    def validate_hours(self):
        if not self.is_closed:
            if self.close_time <= self.open_time:
                raise ValueError('close_time must be after open_time')
        return self

class Booking(BaseModel):
    service_name: str
    date: date
    start_time: time
    duration_minutes: int = Field(..., ge=15, le=480)
    customer_email: EmailStr
    notes: Optional[str] = Field(None, max_length=500)
    
    @field_validator('date')
    @classmethod
    def validate_booking_date(cls, v):
        if v < date.today():
            raise ValueError('cannot book in the past')
        
        if v > date.today().replace(year=date.today().year + 1):
            raise ValueError('cannot book more than 1 year in advance')
        
        return v
    
    @model_validator(mode='after')
    def validate_booking_time(self):
        # Check if booking is during business hours
        # This would typically involve checking against stored business hours
        booking_datetime = datetime.combine(self.date, self.start_time)
        
        # Example: Don't allow bookings on Sundays
        if booking_datetime.weekday() == 6:
            raise ValueError('bookings not available on Sundays')
        
        return self
```

This code block demonstrates how to handle dynamic validation rules based on business logic, including different types of discounts and business hours validation.

## Conditional Validation

Handle scenarios where validation rules depend on other field values:

```python
from pydantic import BaseModel, field_validator, model_validator, Field
from typing import Optional, Literal
from decimal import Decimal

class ShippingMethod(str, Enum):
    standard = "standard"
    express = "express"
    overnight = "overnight"
    pickup = "pickup"

class Order(BaseModel):
    order_id: str
    total_amount: Decimal = Field(..., gt=0, decimal_places=2)
    shipping_method: ShippingMethod
    shipping_address: Optional[Address] = None
    tracking_number: Optional[str] = None
    delivery_instructions: Optional[str] = None
    insurance_requested: bool = False
    signature_required: bool = False
    
    @model_validator(mode='after')
    def validate_shipping_details(self):
        # Pickup orders don't need shipping address
        if self.shipping_method == ShippingMethod.pickup:
            if self.shipping_address is not None:
                raise ValueError('pickup orders should not have shipping address')
            if self.tracking_number is not None:
                raise ValueError('pickup orders do not have tracking numbers')
        else:
            if self.shipping_address is None:
                raise ValueError('shipping address required for delivery')
        
        # Expensive orders require signature
        if self.total_amount > 500 and not self.signature_required:
            raise ValueError('signature required for orders over $500')
        
        # High-value orders should have insurance
        if self.total_amount > 1000 and not self.insurance_requested:
            raise ValueError('insurance recommended for orders over $1000')
        
        return self

class PaymentMethod(str, Enum):
    credit_card = "credit_card"
    paypal = "paypal"
    bank_transfer = "bank_transfer"
    cash_on_delivery = "cash_on_delivery"

class Payment(BaseModel):
    method: PaymentMethod
    amount: Decimal = Field(..., gt=0, decimal_places=2)
    currency: str = Field(..., pattern=r'^[A-Z]{3}$')
    card_last_four: Optional[str] = Field(None, pattern=r'^\d{4}$')
    paypal_email: Optional[EmailStr] = None
    bank_account: Optional[str] = None
    transaction_id: Optional[str] = None
    
    @model_validator(mode='after')
    def validate_payment_details(self):
        # Credit card payments must have card info
        if self.method == PaymentMethod.credit_card:
            if not self.card_last_four:
                raise ValueError('card_last_four required for credit card payments')
            if not self.transaction_id:
                raise ValueError('transaction_id required for credit card payments')
        
        # PayPal payments must have email
        elif self.method == PaymentMethod.paypal:
            if not self.paypal_email:
                raise ValueError('paypal_email required for PayPal payments')
        
        # Bank transfer needs account number
        elif self.method == PaymentMethod.bank_transfer:
            if not self.bank_account:
                raise ValueError('bank_account required for bank transfers')
        
        # Cash on delivery has amount limit
        elif self.method == PaymentMethod.cash_on_delivery:
            if self.amount > 500:
                raise ValueError('cash on delivery not available for orders over $500')
        
        return self
```

This code block demonstrates how to handle conditional validation based on field values, ensuring that orders meet specific requirements depending on the shipping method and payment method chosen.

## The Validation Error Response

When validation fails, FastAPI returns detailed error information:

```python
from fastapi import FastAPI, HTTPException
from pydantic import ValidationError

app = FastAPI()

@app.post("/items/")
async def create_item(item: Product):
    try:
        return {"item": item}
    except ValidationError as e:
        raise HTTPException(status_code=422, detail=e.errors())
```

The error response includes the field location, error type, and a human-readable message for each validation failure. This makes debugging and client-side error handling straightforward.

## Building TaskFlow: Data Models and Validation

Now let's apply Pydantic's validation capabilities to TaskFlow. We'll create comprehensive models for users, projects, and tasks with proper validation rules.

### User Models

```python
# app/schemas/user.py
from pydantic import BaseModel, EmailStr, Field, field_validator
from typing import Optional
from datetime import datetime
import re

class UserBase(BaseModel):
    """Base user model with common fields"""
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=50, pattern=r'^[a-zA-Z0-9_]+$')
    full_name: Optional[str] = Field(None, max_length=100)

class UserCreate(UserBase):
    """Model for user registration"""
    password: str = Field(..., min_length=8, max_length=100)
    
    @field_validator('password')
    @classmethod
    def validate_password_strength(cls, v: str) -> str:
        """Ensure password meets security requirements"""
        if len(v) < 8:
            raise ValueError('password must be at least 8 characters')
        if not re.search(r'[A-Z]', v):
            raise ValueError('password must contain at least one uppercase letter')
        if not re.search(r'[a-z]', v):
            raise ValueError('password must contain at least one lowercase letter')
        if not re.search(r'\d', v):
            raise ValueError('password must contain at least one digit')
        if not re.search(r'[!@#$%^&*(),.?":{}|<>]', v):
            raise ValueError('password must contain at least one special character')
        return v
    
    @field_validator('username')
    @classmethod
    def validate_username(cls, v: str) -> str:
        """Normalize and validate username"""
        if v.startswith('_') or v.endswith('_'):
            raise ValueError('username cannot start or end with underscore')
        if '__' in v:
            raise ValueError('username cannot contain consecutive underscores')
        return v.lower()

class UserUpdate(BaseModel):
    """Model for updating user information"""
    email: Optional[EmailStr] = None
    username: Optional[str] = Field(None, min_length=3, max_length=50)
    full_name: Optional[str] = Field(None, max_length=100)
    is_active: Optional[bool] = None

class UserLogin(BaseModel):
    """Model for user login"""
    username: str
    password: str
```

### Project Models

```python
# app/schemas/project.py
from pydantic import BaseModel, Field, field_validator
from typing import Optional, List
from datetime import datetime
from enum import Enum

class ProjectStatus(str, Enum):
    """Project status options"""
    active = "active"
    archived = "archived"
    deleted = "deleted"

class ProjectBase(BaseModel):
    """Base project model"""
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)

class ProjectCreate(ProjectBase):
    """Model for creating a new project"""
    @field_validator('name')
    @classmethod
    def validate_name(cls, v: str) -> str:
        """Ensure project name is not just whitespace"""
        if not v or v.isspace():
            raise ValueError('project name cannot be empty or whitespace')
        return v.strip()

class ProjectUpdate(BaseModel):
    """Model for updating project information"""
    name: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=2000)
    status: Optional[ProjectStatus] = None

class ProjectInvite(BaseModel):
    """Model for inviting users to a project"""
    email: EmailStr
    role: str = Field(..., pattern=r'^(admin|member|viewer)$')
```

### Task Models

```python
# app/schemas/task.py
from pydantic import BaseModel, Field, field_validator
from typing import Optional
from datetime import datetime, date
from enum import Enum

class TaskStatus(str, Enum):
    """Task status options"""
    todo = "todo"
    in_progress = "in_progress"
    done = "done"
    blocked = "blocked"

class TaskPriority(str, Enum):
    """Task priority levels"""
    low = "low"
    medium = "medium"
    high = "high"
    urgent = "urgent"

class TaskBase(BaseModel):
    """Base task model"""
    title: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=5000)
    status: TaskStatus = TaskStatus.todo
    priority: TaskPriority = TaskPriority.medium
    due_date: Optional[date] = None

class TaskCreate(TaskBase):
    """Model for creating a new task"""
    project_id: int = Field(..., gt=0)
    assigned_to_id: Optional[int] = Field(None, gt=0)
    
    @field_validator('title')
    @classmethod
    def validate_title(cls, v: str) -> str:
        """Ensure task title is meaningful"""
        if not v or v.isspace():
            raise ValueError('task title cannot be empty or whitespace')
        if len(v.strip()) < 3:
            raise ValueError('task title must be at least 3 characters')
        return v.strip()
    
    @field_validator('due_date')
    @classmethod
    def validate_due_date(cls, v: Optional[date]) -> Optional[date]:
        """Ensure due date is not in the past"""
        if v and v < date.today():
            raise ValueError('due date cannot be in the past')
        return v

class TaskUpdate(BaseModel):
    """Model for updating task information"""
    title: Optional[str] = Field(None, min_length=1, max_length=200)
    description: Optional[str] = Field(None, max_length=5000)
    status: Optional[TaskStatus] = None
    priority: Optional[TaskPriority] = None
    assigned_to_id: Optional[int] = Field(None, gt=0)
    due_date: Optional[date] = None
    
    @field_validator('due_date')
    @classmethod
    def validate_due_date(cls, v: Optional[date]) -> Optional[date]:
        if v and v < date.today():
            raise ValueError('due date cannot be in the past')
        return v
```

### Using the Models

Now we can use these models in our endpoints:

```python
# app/main.py (partial)
from fastapi import FastAPI, HTTPException
from app.schemas.user import UserCreate, UserLogin
from app.schemas.project import ProjectCreate
from app.schemas.task import TaskCreate

@app.post("/users/register")
async def register_user(user: UserCreate):
    """Register a new user with validation"""
    # Validation happens automatically via Pydantic
    # If validation fails, FastAPI returns 422 with details
    return {"message": "User registered successfully", "username": user.username}

@app.post("/projects/")
async def create_project(project: ProjectCreate):
    """Create a new project"""
    return {"message": "Project created", "name": project.name}

@app.post("/tasks/")
async def create_task(task: TaskCreate):
    """Create a new task"""
    return {"message": "Task created", "title": task.title}
```

These models provide:
- **Automatic validation** of all input data
- **Type safety** with IDE support
- **Clear error messages** when validation fails
- **Automatic API documentation** in Swagger UI
- **Data transformation** (e.g., username normalization)

Notice how the validation rules ensure data quality from the moment it enters our API. The `@field_validator` decorators allow us to implement business logic that goes beyond simple type checking.

## What's Next for TaskFlow

In the next chapter, we'll create response models for TaskFlow. These will ensure that sensitive data (like passwords) never appears in API responses, and that we return consistent, well-structured data to our clients.

Understanding Pydantic's validation capabilities transforms how you think about API design. Instead of writing defensive code throughout your application, you declare your expectations upfront and let Pydantic enforce them. The next chapter explores how to use these validated models to create precise, documented API responses.
