from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend import models, schemas
from backend.database import get_db

router = APIRouter(prefix="/billing", tags=["Billing"])


def generate_invoice_number(db: Session) -> str:
    last_bill = db.query(models.Bill).order_by(models.Bill.id.desc()).first()
    next_num = (last_bill.id + 1) if last_bill else 1
    return f"INV-{next_num:04d}"


@router.post("/", response_model=schemas.BillResponse, status_code=status.HTTP_201_CREATED)
def create_bill(bill_data: schemas.BillCreate, db: Session = Depends(get_db)):
    bill_items = []
    grand_total = 0.0

    # Validate every item and check available stock BEFORE saving anything
    for item in bill_data.items:
        product = db.query(models.Product).filter(models.Product.id == item.product_id).first()
        if not product:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product with ID {item.product_id} not found.",
            )

        if product.stock_quantity < item.quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"Insufficient stock for '{product.name}'. "
                    f"Available: {product.stock_quantity} {product.unit}, "
                    f"Requested: {item.quantity} {product.unit}."
                ),
            )

        line_total = round(product.price * item.quantity, 2)
        grand_total = round(grand_total + line_total, 2)

        # Deduct sold quantity from product inventory
        product.stock_quantity = round(product.stock_quantity - item.quantity, 3)

        bill_items.append(
            models.BillItem(
                product_id=product.id,
                product_name=product.name,
                unit_price=product.price,
                quantity=item.quantity,
                line_total=line_total,
            )
        )

    new_bill = models.Bill(
        invoice_number=generate_invoice_number(db),
        customer_name=bill_data.customer_name,
        payment_method=bill_data.payment_method,
        total_amount=grand_total,
        items=bill_items,
    )

    db.add(new_bill)
    db.commit()
    db.refresh(new_bill)
    return new_bill


@router.get("/", response_model=List[schemas.BillResponse])
def get_billing_history(db: Session = Depends(get_db)):
    return db.query(models.Bill).order_by(models.Bill.id.desc()).all()


@router.get("/{bill_id}", response_model=schemas.BillResponse)
def get_bill(bill_id: int, db: Session = Depends(get_db)):
    bill = db.query(models.Bill).filter(models.Bill.id == bill_id).first()
    if not bill:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bill not found.")
    return bill