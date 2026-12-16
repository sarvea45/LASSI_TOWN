import uuid
from decimal import Decimal
from sqlalchemy.orm import Session
from .database import engine, Base, SessionLocal
from .models import User, RoleEnum, Product, ProductVariant, RestaurantTable
from .auth import get_password_hash

def auto_seed_database(db: Session = None):
    """
    Guarantees that database tables are created and default data 
    (Admin user with PIN 1234, Starter Catalog, 8 Tables) is populated.
    Safe to run repeatedly on startup or on demand during authentication.
    """
    # 1. Ensure all tables exist
    try:
        Base.metadata.create_all(bind=engine)
    except Exception as e:
        print(f">>> [SEED] Schema verification warning: {e}")

    should_close = False
    if db is None:
        db = SessionLocal()
        should_close = True

    try:
        # 2. Guarantee Default System Admin (PIN: 1234, Role: OWNER)
        user_count = db.query(User).count()
        if user_count == 0:
            default_branch_id = uuid.uuid4()
            admin_user = User(
                id=uuid.uuid4(),
                branch_id=default_branch_id,
                name="System Admin",
                role=RoleEnum.OWNER,
                pin_code="1234",
                email="admin@lassitown.com",
                password_hash=get_password_hash("admin123"),
                is_active=True
            )
            db.add(admin_user)
            db.commit()
            print(">>> [SEED] Created default System Admin user (PIN: 1234, Role: OWNER).")
        else:
            # Ensure at least one active user exists with owner privileges
            has_owner = db.query(User).filter(User.role == RoleEnum.OWNER, User.is_active == True).first()
            if not has_owner:
                default_branch_id = uuid.uuid4()
                admin_user = User(
                    id=uuid.uuid4(),
                    branch_id=default_branch_id,
                    name="System Admin",
                    role=RoleEnum.OWNER,
                    pin_code="1234",
                    email="admin@lassitown.com",
                    password_hash=get_password_hash("admin123"),
                    is_active=True
                )
                db.add(admin_user)
                db.commit()
                print(">>> [SEED] Added fallback System Admin user (PIN: 1234, Role: OWNER).")

        # 3. Guarantee Starter Menu Catalog if empty
        product_count = db.query(Product).count()
        if product_count == 0:
            starter_catalog = [
                {"category": "LASSI", "name": "Sweet Lassi", "price": Decimal("55.00")},
                {"category": "LASSI", "name": "Mango Lassi", "price": Decimal("85.00")},
                {"category": "LASSI", "name": "Dry Fruit Lassi", "price": Decimal("105.00")},
                {"category": "BEVERAGES", "name": "Cold Coffee", "price": Decimal("95.00")},
                {"category": "BEVERAGES", "name": "Classic Mint Mojito", "price": Decimal("105.00")},
                {"category": "SNACKS", "name": "Veg Burger", "price": Decimal("105.00")},
                {"category": "SNACKS", "name": "French Fries", "price": Decimal("80.00")},
            ]
            for item in starter_catalog:
                p = Product(
                    id=uuid.uuid4(),
                    category=item["category"],
                    name=item["name"],
                    is_active=True
                )
                db.add(p)
                db.flush()
                v = ProductVariant(
                    id=uuid.uuid4(),
                    product_id=p.id,
                    variant_name="Regular",
                    base_price=item["price"]
                )
                db.add(v)
            db.commit()
            print(">>> [SEED] Created starter menu categories and products.")

        # 4. Guarantee Dining Tables (1 to 8) if empty
        table_count = db.query(RestaurantTable).count()
        if table_count == 0:
            for i in range(1, 9):
                db.add(RestaurantTable(
                    id=uuid.uuid4(),
                    table_number=i,
                    name=f"Table {i}",
                    is_occupied=False,
                    is_active=True
                ))
            db.commit()
            print(">>> [SEED] Created 8 default dining tables.")

    except Exception as e:
        db.rollback()
        print(f">>> [SEED] Auto-seeding error: {e}")
    finally:
        if should_close:
            db.close()
