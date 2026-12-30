from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend import auth, models, schemas
from backend.database import get_db

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=schemas.TokenResponse, status_code=status.HTTP_201_CREATED)
def register_user(user_data: schemas.UserCreate, db: Session = Depends(get_db)):
    clean_username = user_data.username.strip().lower()
    existing = db.query(models.User).filter(models.User.username == clean_username).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username is already taken.",
        )

    # Only the very first account created becomes admin; all later signups become staff
    is_first_user = db.query(models.User).count() == 0
    assigned_role = "admin" if is_first_user else "staff"

    new_user = models.User(
        username=clean_username,
        full_name=user_data.full_name.strip(),
        password_hash=auth.hash_password(user_data.password),
        role=assigned_role,
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)

    token = auth.create_access_token(new_user.id, new_user.username, new_user.role)
    return schemas.TokenResponse(access_token=token, user=new_user)


@router.post("/login", response_model=schemas.TokenResponse)
def login_user(credentials: schemas.UserLogin, db: Session = Depends(get_db)):
    clean_username = credentials.username.strip().lower()
    user = db.query(models.User).filter(models.User.username == clean_username).first()
    if not user or not auth.verify_password(credentials.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username or password.",
        )

    token = auth.create_access_token(user.id, user.username, user.role)
    return schemas.TokenResponse(access_token=token, user=user)


@router.get("/me", response_model=schemas.UserResponse)
def get_me(current_user: models.User = Depends(auth.get_current_user)):
    return current_user