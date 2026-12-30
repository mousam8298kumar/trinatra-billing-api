from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend import models, schemas
from backend.database import get_db

router = APIRouter(prefix="/inventory", tags=["Inventory"])


def to_inventory_item(product: models.Product) -> schemas.InventoryItemResponse:
    return schemas.InventoryItemResponse(
        product_id=product.id,
        name=product.name,
        category=product.category,
        unit=product.unit,
        price=product.price,
        stock_quantity=product.stock_quantity,
        low_stock_threshold=product.low_stock_threshold,
        is_low_stock=product.stock_quantity <= product.low_stock_threshold,
        stock_value=round(product.price * product.stock_quantity, 2),
    )


@router.get("/", response_model=List[schemas.InventoryItemResponse])
def get_inventory(db: Session = Depends(get_db)):
    products = db.query(models.Product).order_by(models.Product.stock_quantity.asc()).all()
    return [to_inventory_item(p) for p in products]


@router.get("/low-stock", response_model=List[schemas.InventoryItemResponse])
def get_low_stock_items(db: Session = Depends(get_db)):
    products = (
        db.query(models.Product)
        .filter(models.Product.stock_quantity <= models.Product.low_stock_threshold)
        .order_by(models.Product.stock_quantity.asc())
        .all()
    )
    return [to_inventory_item(p) for p in products]


@router.post("/{product_id}/restock", response_model=schemas.InventoryItemResponse)
def restock_product(
    product_id: int,
    payload: schemas.StockUpdateRequest,
    db: Session = Depends(get_db),
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    product.stock_quantity = round(product.stock_quantity + payload.quantity, 3)
    db.commit()
    db.refresh(product)
    return to_inventory_item(product)


@router.put("/{product_id}/adjust", response_model=schemas.InventoryItemResponse)
def adjust_stock(
    product_id: int,
    payload: schemas.StockAdjustRequest,
    db: Session = Depends(get_db),
):
    product = db.query(models.Product).filter(models.Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found.")

    product.stock_quantity = round(payload.new_quantity, 3)
    db.commit()
    db.refresh(product)
    return to_inventory_item(product)