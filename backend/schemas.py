from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, ConfigDict, Field


# ---------- Auth Schemas ----------

class UserCreate(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, examples=["admin"])
    full_name: str = Field(default="Store Owner", min_length=1, max_length=100)
    password: str = Field(..., min_length=6, examples=["trinatra123"])


class UserLogin(BaseModel):
    username: str = Field(..., min_length=1, examples=["admin"])
    password: str = Field(..., min_length=1, examples=["trinatra123"])


class UserResponse(BaseModel):
    id: int
    username: str
    full_name: str
    role: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# ---------- Product Schemas ----------

class ProductCreate(BaseModel):
    name: str = Field(..., min_length=1, examples=["Sona Masoori Rice"])
    category: str = Field(default="General", examples=["Grains"])
    price: float = Field(..., gt=0, examples=[60.0])
    unit: str = Field(default="pcs", examples=["kg"])
    stock_quantity: float = Field(default=0.0, ge=0, examples=[50.0])
    low_stock_threshold: float = Field(default=10.0, ge=0, examples=[10.0])
    barcode: Optional[str] = Field(default=None, examples=["8901234567890"])


class ProductUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1)
    category: Optional[str] = None
    price: Optional[float] = Field(default=None, gt=0)
    unit: Optional[str] = None
    stock_quantity: Optional[float] = Field(default=None, ge=0)
    low_stock_threshold: Optional[float] = Field(default=None, ge=0)
    barcode: Optional[str] = None


class ProductResponse(ProductCreate):
    id: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


# ---------- Billing Schemas ----------

class BillItemCreate(BaseModel):
    product_id: int = Field(..., examples=[1])
    quantity: float = Field(..., gt=0, examples=[5.0])


class BillCreate(BaseModel):
    customer_name: str = Field(default="Walk-in Customer", examples=["Ramesh Kumar"])
    payment_method: str = Field(default="Cash", examples=["UPI"])
    items: List[BillItemCreate] = Field(..., min_length=1)


class BillItemResponse(BaseModel):
    id: int
    product_id: int
    product_name: str
    unit_price: float
    quantity: float
    line_total: float

    model_config = ConfigDict(from_attributes=True)


class BillResponse(BaseModel):
    id: int
    invoice_number: str
    customer_name: str
    payment_method: str
    total_amount: float
    created_at: datetime
    items: List[BillItemResponse]

    model_config = ConfigDict(from_attributes=True)


# ---------- Inventory Schemas ----------

class StockUpdateRequest(BaseModel):
    quantity: float = Field(..., gt=0, examples=[20.0])


class StockAdjustRequest(BaseModel):
    new_quantity: float = Field(..., ge=0, examples=[40.0])


class InventoryItemResponse(BaseModel):
    product_id: int
    name: str
    category: str
    unit: str
    price: float
    stock_quantity: float
    low_stock_threshold: float
    is_low_stock: bool
    stock_value: float


# ---------- Sales & Reports Schemas ----------

class DashboardSummaryResponse(BaseModel):
    total_products: int
    low_stock_count: int
    total_bills: int
    total_revenue: float
    total_inventory_value: float


class PeriodSalesReport(BaseModel):
    period: str
    total_bills: int
    total_revenue: float