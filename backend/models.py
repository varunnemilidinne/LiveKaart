import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlmodel import Field, SQLModel


class User(SQLModel, table=True):
    __tablename__ = "users"
    id: uuid.UUID = Field(primary_key=True)
    email: str = Field(unique=True, index=True)
    role: str = Field(default="user")
    name: str | None = None
    email_opt_out: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class Business(SQLModel, table=True):
    __tablename__ = "businesses"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    owner_user_id: uuid.UUID = Field(foreign_key="users.id")
    name: str
    address: str | None = None
    city: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    logo_url: str | None = None
    phone: str | None = None
    website: str | None = None
    verified: bool = Field(default=False)
    deletion_requested: bool = Field(default=False)
    deletion_reason: str | None = None
    deletion_requested_at: datetime | None = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class Deal(SQLModel, table=True):
    __tablename__ = "deals"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    title: str
    description: str | None = None
    price: Decimal | None = Field(default=None, max_digits=10, decimal_places=2)
    category: str
    business_id: uuid.UUID | None = Field(default=None, foreign_key="businesses.id")
    store_name: str | None = None
    city: str | None = None
    latitude: float | None = None   # internal only — never returned to clients
    longitude: float | None = None  # internal only — never returned to clients
    expiry_date: date
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    photo_url: str | None = None
    submitted_by: uuid.UUID = Field(foreign_key="users.id")
    source: str = Field(default="owner_posted")
    status: str = Field(default="approved")
    created_at: datetime = Field(default_factory=datetime.utcnow)


class DealPublic(SQLModel):
    """Public-facing Deal response — coordinates stripped out."""
    id: uuid.UUID
    title: str
    description: str | None = None
    price: Decimal | None = None
    category: str
    business_id: uuid.UUID | None = None
    store_name: str | None = None
    city: str | None = None
    expiry_date: date
    starts_at: datetime | None = None
    ends_at: datetime | None = None
    photo_url: str | None = None
    source: str
    status: str
    created_at: datetime


class Favorite(SQLModel, table=True):
    __tablename__ = "favorites"
    user_id: uuid.UUID = Field(foreign_key="users.id", primary_key=True)
    deal_id: uuid.UUID = Field(foreign_key="deals.id", primary_key=True)
    created_at: datetime = Field(default_factory=datetime.utcnow)


class UserSearch(SQLModel, table=True):
    __tablename__ = "user_searches"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID | None = Field(default=None, foreign_key="users.id")
    query: str
    created_at: datetime = Field(default_factory=datetime.utcnow)


class ChatSession(SQLModel, table=True):
    __tablename__ = "chat_sessions"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID | None = Field(default=None, foreign_key="users.id")
    messages: str = Field(default="[]")  # JSON array of {role, content}
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class ShoppingListItem(SQLModel, table=True):
    __tablename__ = "shopping_list"
    id: uuid.UUID = Field(default_factory=uuid.uuid4, primary_key=True)
    user_id: uuid.UUID = Field(foreign_key="users.id")
    item: str
    store: str | None = None
    deal_id: uuid.UUID | None = Field(default=None, foreign_key="deals.id")
    checked: bool = Field(default=False)
    created_at: datetime = Field(default_factory=datetime.utcnow)
