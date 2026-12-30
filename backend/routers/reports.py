from datetime import datetime, timezone
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend import models, schemas
from backend.database import get_db

router = APIRouter(prefix="/reports", tags=["Sales & Reports"])


@router.get("/summary", response_model=schemas.DashboardSummaryResponse)
def get_dashboard_summary(db: Session = Depends(get_db)):
    products = db.query(models.Product).all()
    bills = db.query(models.Bill).all()

    low_stock_count = sum(1 for p in products if p.stock_quantity <= p.low_stock_threshold)
    total_inventory_value = round(sum(p.price * p.stock_quantity for p in products), 2)
    total_revenue = round(sum(b.total_amount for b in bills), 2)

    return schemas.DashboardSummaryResponse(
        total_products=len(products),
        low_stock_count=low_stock_count,
        total_bills=len(bills),
        total_revenue=total_revenue,
        total_inventory_value=total_inventory_value,
    )


@router.get("/daily", response_model=schemas.PeriodSalesReport)
def get_daily_sales(
    date: str = Query(
        default=None,
        description="Date in YYYY-MM-DD format (defaults to today UTC)",
    ),
    db: Session = Depends(get_db),
):
    target_date = date or datetime.now(timezone.utc).strftime("%Y-%m-%d")
    bills = db.query(models.Bill).all()
    matching = [b for b in bills if b.created_at.strftime("%Y-%m-%d") == target_date]

    return schemas.PeriodSalesReport(
        period=target_date,
        total_bills=len(matching),
        total_revenue=round(sum(b.total_amount for b in matching), 2),
    )


@router.get("/monthly", response_model=schemas.PeriodSalesReport)
def get_monthly_sales(
    month: str = Query(
        default=None,
        description="Month in YYYY-MM format (defaults to current month UTC)",
    ),
    db: Session = Depends(get_db),
):
    target_month = month or datetime.now(timezone.utc).strftime("%Y-%m")
    bills = db.query(models.Bill).all()
    matching = [b for b in bills if b.created_at.strftime("%Y-%m") == target_month]

    return schemas.PeriodSalesReport(
        period=target_month,
        total_bills=len(matching),
        total_revenue=round(sum(b.total_amount for b in matching), 2),
    )