from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend import auth as auth_utils
from backend import models
from backend.database import Base, engine
from backend.routers import auth, billing, inventory, products, reports

# Create all database tables automatically if they don't exist yet
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Trinatra – Retail Billing Management System",
    description="Backend REST APIs for grocery shop billing, inventory, and sales reports.",
    version="1.0.0",
)

# Allow web frontend and mobile apps to talk to this API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Public routes (login, register, health)
app.include_router(auth.router)

# Protected routes — require a valid Bearer token
protected = [Depends(auth_utils.get_current_user)]
app.include_router(products.router, dependencies=protected)
app.include_router(billing.router, dependencies=protected)
app.include_router(inventory.router, dependencies=protected)
app.include_router(reports.router, dependencies=protected)


@app.get("/")
def root():
    return {"message": "Welcome to Trinatra Retail Billing API"}


@app.get("/health")
def health_check():
    return {"status": "ok", "service": "Trinatra API"}