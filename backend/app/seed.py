import uuid
from decimal import Decimal
from sqlalchemy.orm import Session, joinedload
from .database import engine, Base, SessionLocal
from .models import User, RoleEnum, Product, ProductVariant, RestaurantTable, OrderItem
from .auth import get_password_hash


def _item(category: str, name: str, price: int | str) -> dict:
    return {
        "category": category,
        "name": name,
        "variants": [("Regular", Decimal(str(price)))],
    }


def _sized(category: str, name: str, variants: list[tuple[str, int | str]]) -> dict:
    return {
        "category": category,
        "name": name,
        "variants": [(v_name, Decimal(str(v_price))) for v_name, v_price in variants],
    }


def _pizza(category: str, name: str, reg: int, med: int, large: int) -> dict:
    return _sized(category, name, [("Regular", reg), ("Medium", med), ("Large", large)])


def _biryani(category: str, name: str, half: int, full: int) -> dict:
    return _sized(category, name, [("Half", half), ("Full", full)])


FULL_MENU_CATALOG = [
    # 1. LASSI
    *[_item("LASSI", n, p) for n, p in [
        ("Sweet Lassi", 55),
        ("Banana Lassi", 75),
        ("Chocolate Lassi", 75),
        ("Mango Lassi", 75),
        ("Fruit Lassi", 85),
        ("Black Currant Lassi", 85),
        ("Strawberry Lassi", 95),
        ("Pineapple Lassi", 95),
        ("Kiwi Lassi", 95),
        ("Blueberry Lassi", 95),
        ("Bubble Gum Lassi", 95),
        ("Dry Fruit Lassi", 105),
        ("Cranberry Lassi", 105),
        ("Caramel Lassi", 105),
        ("Popcorn Lassi", 105),
        ("Nutella Lassi", 105),
        ("Royal Dry Fruit Lassi", 105),
    ]],

    # 2. ICE CREAMS
    *[_item("ICE CREAMS", n, p) for n, p in [
        ("Fruit Salad With Vanilla Ice Cream", 100),
        ("Chocolate Fudge", 100),
        ("American Brownie", 100),
        ("Fruit Salad With Strawberry Ice Cream", 110),
        ("Fruit Salad With Mango Ice Cream", 110),
        ("Fruit Salad With Butterscotch Ice Cream", 125),
        ("Lychee With Ice Cream", 125),
        ("Butter Scotch Fudge", 135),
        ("Death By Chocolate", 135),
        ("Dry Fruit Sundae", 135),
        ("Nutella Fudge", 145),
        ("Fruit Overloaded", 145),
        ("Nutella Brownie", 145),
        ("Nutella Butter Scotch", 145),
        ("Nutella Chocolate", 145),
        ("Nutella Lychees", 145),
        ("Nutella Cookies", 145),
        ("VIP Fruit Salad", 155),
        ("Nutella Chocolato Brownie", 165),
    ]],

    # 3. MOJITO
    *[_item("MOJITO", n, p) for n, p in [
        ("Classic Mint Mojito", 105),
        ("Ginger Mojito", 105),
        ("Blue Lagoon Mojito", 115),
        ("Green Apple Mojito", 115),
        ("Kiwi Mojito", 115),
        ("Strawberry Mojito", 115),
        ("Virgin Mojito", 115),
        ("Pineapple Mojito", 115),
        ("Black Currant Mojito", 125),
        ("Coconut Mojito", 125),
        ("Blue Berry Mojito", 135),
        ("Cranberry Mojito", 135),
    ]],

    # 4. JUICE
    *[_item("JUICE", n, p) for n, p in [
        ("Ginger Lime", 65),
        ("Muskmelon Juice", 75),
        ("Jal Jeera", 75),
        ("Moroccan Mint Lime", 75),
        ("Pineapple", 85),
        ("Watermelon", 95),
        ("Grape", 95),
        ("Blue Lime", 95),
        ("Berry Pepper Shot", 95),
        ("Carrot Ginger Lime", 95),
        ("Pomegranate Juice", 115),
        ("Dragon Fruit", 125),
        ("Red Dragon Fruit", 135),
    ]],

    # 5. NO SUGAR, WATER, ICE
    *[_item("NO SUGAR, WATER, ICE", n, p) for n, p in [
        ("Carrot Apple Pineapple (CAP)", 125),
        ("Apple Beetroot Carrot (ABC)", 125),
    ]],

    # 6. COLD COFFEE
    *[_item("COLD COFFEE", n, p) for n, p in [
        ("Hard Rock Coffee", 95),
        ("Irish Coffee", 105),
        ("Chocolate Coffee", 115),
        ("Strawberry Coffee", 115),
        ("Belgium Coffee", 135),
        ("Coffee On The Rock", 135),
        ("Swedish House Mafia", 135),
        ("Mud Coffee", 135),
        ("Ferrero Coffee", 135),
    ]],

    # 7. SMOOTHIES
    *[_item("SMOOTHIES", n, p) for n, p in [
        ("Banana Smoothie", 150),
        ("Mango Smoothie", 150),
        ("Strawberry Smoothie", 150),
        ("Pineapple Smoothie", 155),
        ("Cranberry Smoothie", 155),
        ("Green Apple Smoothie", 155),
        ("Black Currant Smoothie", 155),
        ("Blueberry Smoothie", 155),
    ]],

    # 8. FALOODA
    *[_item("FALOODA", n, p) for n, p in [
        ("Falooda", 115),
        ("Kesar Falooda", 125),
        ("Fruit Falooda", 160),
        ("Royal Falooda", 170),
        ("Dry Fruit Falooda", 190),
    ]],

    # 9. PROTEIN
    *[_item("PROTEIN", n, p) for n, p in [
        ("Natural Whey Protein", 125),
        ("Whey Protein", 145),
    ]],

    # 10. FREAKSHAKES
    *[_item("FREAKSHAKES", n, p) for n, p in [
        ("Banana Freak Shake", 180),
        ("Banana Bommer Freak Shake", 180),
        ("Mango Freak Shake", 180),
        ("Musk Melon Freak Shake", 180),
        ("Chickoo Freak Shake", 180),
        ("Berry Berry Strawberry Freak Shake", 180),
        ("Vanilla Freak Shake", 180),
        ("Belgium Chocolate Freak Shake", 180),
        ("Oreo Freak Shake", 180),
        ("Brownie Freak Shake", 190),
        ("Butterscotch Freak Shake", 190),
        ("Kitkat Freak Shake", 200),
        ("Snickers Freak Shake", 200),
        ("Chilled Milo Freak Shake", 200),
        ("Chilled Boost Freak Shake", 200),
        ("Oreo Fullyloaded Freak Shake", 210),
        ("Kitkat Fullyloaded Freak Shake", 210),
        ("Clear Chocolate Freak Shake", 210),
        ("Nutella Freak Shake", 210),
        ("Bourbon Biscoff Freak Shake", 220),
    ]],

    # 11. SHAKES
    *[_item("SHAKES", n, p) for n, p in [
        ("Banana", 95),
        ("Chickoo", 95),
        ("Musk Melon", 95),
        ("Vanilla", 105),
        ("Belgium Chocolate", 105),
        ("Banana Bonkers", 105),
        ("Very Berry Strawberry", 105),
        ("Pineapple Shake", 105),
        ("Mango Alphonso", 115),
        ("Pomegranate", 115),
        ("Papaya N Cream", 115),
        ("Brownie Shake", 115),
        ("Peanut Butter", 115),
        ("Custard Apple (S)", 115),
        ("Red Banana", 115),
        ("Kiwi Shake", 115),
        ("Green Apple Shake", 115),
        ("Cold Boost", 115),
        ("Cold Milo", 115),
        ("Oreo Shake", 115),
        ("Tropical Mix Fruit", 115),
        ("Mango Strawberry", 115),
        ("Popcorn Shake", 115),
        ("Bubble Gum Shake", 125),
        ("Frozen Bourbon", 125),
        ("Black Currant", 125),
        ("Caramel Banana", 125),
        ("Peanut Butter Banana", 125),
        ("Belgian Chips", 125),
        ("Body Cooler", 135),
        ("Crunch N Crunch", 135),
        ("Kitkat Shake", 135),
        ("Iranian Dates", 135),
        ("Oreo Brownie", 135),
        ("Mississippi Mud", 135),
        ("Monte Carlo Vanilla", 135),
        ("Hop Scotch Butterscotch", 135),
        ("Papaya N Lychee", 135),
        ("Nutella Shake", 135),
        ("Special Paan", 135),
        ("Snickers Shake", 135),
        ("Dry Fruit Shake", 145),
        ("Blueberry Lychee", 145),
        ("Lychee N Lychee", 145),
        ("Berry Blue Berry", 145),
        ("Cranberry Shake", 145),
        ("Dragon Fruit Peach", 145),
        ("Kitkat Mud", 160),
        ("Blueberry Dryfruit", 160),
        ("Lychee N Mango", 160),
        ("Royal Dry Fruit Shake", 170),
    ]],

    # 12. FRENCH FRIES
    *[_item("FRENCH FRIES", n, p) for n, p in [
        ("Classic Fries", 105),
        ("Masala Fries", 115),
        ("Peri Peri Fries", 135),
    ]],

    # 13. SANDWICH
    *[_item("SANDWICH", n, p) for n, p in [
        ("Veg Sandwich", 105),
        ("Cheese Sandwich", 115),
        ("Paneer Sandwich", 125),
        ("Chilly Cheese Sandwich", 125),
        ("Chicken Sandwich", 125),
        ("Fried Chicken Sandwich", 195),
    ]],

    # 14. BURGER
    *[_item("BURGER", n, p) for n, p in [
        ("Veg Burger", 105),
        ("Cheese Burger", 115),
        ("Paneer Burger", 125),
        ("Chicken Burger", 135),
        ("Fried Chicken Burger", 205),
    ]],

    # 15. WRAPS
    *[_item("WRAPS", n, p) for n, p in [
        ("Veg Wrap", 105),
        ("Mushroom Wrap", 130),
        ("Paneer Wrap", 140),
        ("Chicken Wrap", 160),
    ]],

    # 16. MOMOS
    *[_item("MOMOS", n, p) for n, p in [
        ("Veg Momos", 95),
        ("Mushroom Momos", 105),
        ("Chicken Momos", 115),
        ("Paneer Momos", 125),
    ]],

    # 17. NUGGETS
    *[_item("NUGGETS", n, p) for n, p in [
        ("Veg Nuggets", 95),
        ("Cheese Nuggets", 110),
        ("Chicken Nuggets", 135),
    ]],

    # 18. THICKSHAKES
    *[_item("THICKSHAKES", n, p) for n, p in [
        ("American Vanilla Thickshake", 170),
        ("Natural Banana Thickshake", 170),
        ("Natural Chickoo Thickshake", 170),
        ("Natural Muskmelon Thickshake", 170),
        ("Berry Berry Strawberry Thickshake", 180),
        ("Blueberry Thickshake", 180),
        ("Chilled Boost Thickshake", 180),
        ("Chilled Milo Thickshake", 180),
        ("Belgium Chocolate Thickshake", 180),
        ("Butterscotch Thickshake", 180),
        ("Hard Rock Coffee Thickshake", 180),
        ("Oreo Fullyloaded Thickshake", 180),
        ("Snickers Fullyloaded Thickshake", 180),
        ("Brownie Fullyloaded Thickshake", 190),
        ("Caramel Coffee Thickshake", 190),
        ("Clear Coffee Thickshake", 190),
        ("Clear Chocolate Thickshake", 190),
        ("Nutella Thickshake", 190),
        ("Bubblegum Thickshake", 190),
        ("Popcorn Thickshake", 190),
        ("Nutella Brownie Thickshake", 190),
        ("Oreo Nutella Thickshake", 190),
        ("Bourbon Biscoff Thickshake", 190),
        ("Brown Caramel Thickshake", 200),
        ("Five Star Fullyloaded Thickshake", 200),
        ("Dairy Milk Fullyloaded Thickshake", 200),
        ("Peanut Butter Thickshake", 200),
        ("Triple Oreo Fullyloaded Thickshake", 200),
        ("Kitkat Fullyloaded Thickshake", 200),
    ]],

    # 19. HOT DESSERTS
    *[_item("HOT DESSERTS", n, p) for n, p in [
        ("Chocolava Cake", 200),
        ("Hot Death by Chocolate", 240),
        ("Hot Vanilla Sizzling Brownie", 270),
        ("Hot Chocolate Sizzling Brownie", 325),
    ]],

    # 20. WAFFLE
    *[_item("WAFFLE", n, p) for n, p in [
        ("Chocolate Waffle", 115),
        ("Nutella Waffle", 125),
        ("Red Velvet Waffle", 135),
        ("Oreo Waffle", 135),
        ("Classic Belgium Waffle (Dark / Milk)", 165),
        ("Honey Butter Waffle", 165),
        ("Snickers Waffle", 165),
        ("Naked Nutella", 165),
        ("Kitkat Waffle", 165),
        ("Butterscotch Crunch", 165),
    ]],

    # 21. SNACKS
    *[_item("SNACKS", n, p) for n, p in [
        ("Veg Maggie", 125),
        ("Chicken Maggie", 135),
        ("Veg Pasta", 210),
        ("Chicken Pasta", 285),
    ]],

    # 22. FRIED CHICKEN
    *[_item("FRIED CHICKEN", n, p) for n, p in [
        ("Chicken Crunchy Leg Piece (1 Pc)", 120),
        ("Crunchy Popcorn", 155),
        ("Crunchy Fried Strips", 185),
        ("Chicken Crunchy Leg Piece (2 Pcs)", 210),
        ("Crunchy Lollypops (4 Pieces)", 265),
        ("Chicken Wings (6 Pieces)", 265),
    ]],

    # 23. PIZZAS
    *[_pizza("PIZZAS", n, r, m, l) for n, r, m, l in [
        ("Veg Pizza", 180, 215, 250),
        ("Onion Pizza", 190, 240, 285),
        ("Capsicum Pizza", 200, 255, 305),
        ("Mushroom Pizza", 210, 270, 320),
        ("Corn Pizza", 200, 255, 305),
        ("Paneer Pizza", 230, 295, 350),
    ]],

    # 24. VEG SPECIAL PIZZAS
    *[_pizza("VEG SPECIAL PIZZAS", n, r, m, l) for n, r, m, l in [
        ("Garden Fresh Pizza", 190, 250, 290),
        ("Indian Masala Pizza", 190, 240, 270),
        ("Creamy Mushroom Pizza", 190, 250, 300),
        ("Mediterranean Veg Pizza", 200, 250, 305),
        ("Corn and Cheese Delight", 200, 250, 310),
        ("Veggi Supreme Pizza", 210, 270, 310),
        ("Veggie Overloaded", 220, 280, 320),
        ("Spicy Paneer Tikka Pizza", 210, 270, 320),
        ("Butter Paneer Pizza", 225, 285, 325),
    ]],

    # 25. NON-VEG SPECIAL PIZZAS
    *[_pizza("NON-VEG SPECIAL PIZZAS", n, r, m, l) for n, r, m, l in [
        ("Chicken Pizza", 240, 310, 380),
        ("Mixed Pizza (Chicken, Corn, Onion, Paneer)", 280, 365, 435),
        ("Capsicum Paneer Pizza", 220, 280, 335),
        ("Onion Paneer Pizza", 220, 280, 335),
        ("Chicken Tikka Pizza", 200, 240, 375),
        ("Chicken BBQ Pizza", 210, 250, 365),
        ("Peri Peri Chicken Pizza", 200, 240, 375),
        ("Chicken Sausage Pizza", 220, 280, 360),
        ("Butter Chicken Pizza", 210, 270, 390),
        ("Chicken Keema Pizza", 200, 260, 400),
        ("Chicken Supreme Pizza", 240, 280, 375),
    ]],

    # 26. SOUPS
    *[_item("SOUPS", n, p) for n, p in [
        ("Chicken Hot And Sour Soup", 155),
        ("Chicken Manchow Soup", 160),
        ("Chicken Dragon Soup", 180),
        ("Veg Hot And Sour Soup", 155),
        ("Veg Manchow Soup", 160),
    ]],

    # 27. VEG STARTERS
    *[_item("VEG STARTERS", n, p) for n, p in [
        ("Chilly Paneer", 220),
        ("Paneer Manchuria", 240),
        ("Paneer 65", 240),
        ("Babycorn Paneer", 240),
        ("Babycorn Manchuria", 240),
        ("Babycorn 65", 275),
        ("Chilly Mushroom", 275),
        ("Mushroom Manchuria", 275),
        ("Mushroom 65", 275),
        ("Crispy Veg", 220),
    ]],

    # 28. NON VEG STARTERS
    *[_item("NON VEG STARTERS", n, p) for n, p in [
        ("Chicken 65", 220),
        ("Chilly Chicken", 220),
        ("Chicken Manchuria", 220),
        ("Dragon Chicken", 275),
        ("Chicken Lollypops (4 Pc)", 275),
        ("Apollo Chicken", 275),
        ("Apollo Fish", 275),
        ("Chilly Prawns", 275),
        ("Prawn Manchuria", 285),
        ("Prawn 65", 285),
        ("Loose Prawn", 285),
        ("Chilly Fish", 290),
        ("Chicken Megistics", 305),
        ("Chicken 555", 305),
        ("Thaiby Chicken", 325),
        ("Schezwan Chicken", 325),
        ("Hongkong Chicken", 325),
        ("Garlic Chicken", 325),
        ("Lagoon Chicken", 325),
        ("Mongolian Chicken", 335),
    ]],

    # 29. NOODLES
    *[_sized("NOODLES", n, [("Full", p)]) for n, p in [
        ("Veg Noodles", 155),
        ("Egg Noodles", 180),
        ("Chicken Noodles", 190),
        ("Schezwan Chicken Noodles", 220),
        ("Schezwan Veg Noodles", 135),
    ]],

    # 30. FRIED RICE
    *[_sized("FRIED RICE", n, [("Full", p)]) for n, p in [
        ("Veg Fried Rice", 155),
        ("Egg Fried Rice", 180),
        ("Chicken Fried Rice", 190),
        ("Schezwan Chicken Fried Rice", 220),
        ("Schezwan Veg Fried Rice", 190),
    ]],

    # 31. NON VEG BIRYANI
    *[_biryani("NON VEG BIRYANI", n, h, f) for n, h, f in [
        ("Chicken Dum Biryani", 210, 270),
        ("Chicken Frypiece Biryani", 210, 270),
        ("Chicken Lollypop Biryani", 220, 325),
        ("Chicken Afghani Biryani", 220, 325),
        ("Mogalai Biryani", 270, 355),
        ("Prawn Biryani", 305, 380),
        ("Mixed Non Veg Biryani", 270, 430),
    ]],
]

# Legacy 7-item placeholder entries replaced by FULL_MENU_CATALOG when upgrading
# existing installations (removed only when no OrderItem references their variants).
_LEGACY_STARTERS = {
    ("BEVERAGES", "cold coffee"),
    ("BEVERAGES", "classic mint mojito"),
    ("SNACKS", "veg burger"),
    ("SNACKS", "french fries"),
}


def _cleanup_unreferenced_legacy_starters(db: Session) -> int:
    removed = 0
    existing_products = db.query(Product).options(joinedload(Product.variants)).all()
    for p in existing_products:
        key = (p.category.strip().upper(), p.name.strip().lower())
        if key not in _LEGACY_STARTERS:
            continue
        variant_ids = [v.id for v in p.variants]
        has_orders = (
            bool(variant_ids)
            and db.query(OrderItem).filter(OrderItem.variant_id.in_(variant_ids)).count() > 0
        )
        if not has_orders:
            for v in list(p.variants):
                db.delete(v)
            db.delete(p)
            removed += 1
    if removed:
        db.flush()
    return removed


def _seed_full_menu(db: Session) -> tuple[int, int]:
    """Idempotently seed all categories, products, and variants without duplicating."""
    _cleanup_unreferenced_legacy_starters(db)

    existing_by_key: dict[tuple[str, str], Product] = {}
    for p in db.query(Product).options(joinedload(Product.variants)).all():
        key = (p.category.strip().upper(), p.name.strip().lower())
        existing_by_key[key] = p

    added_products = 0
    added_variants = 0

    for entry in FULL_MENU_CATALOG:
        key = (entry["category"].strip().upper(), entry["name"].strip().lower())
        product = existing_by_key.get(key)
        if product is None:
            product = Product(
                id=uuid.uuid4(),
                category=entry["category"],
                name=entry["name"],
                is_active=True,
            )
            db.add(product)
            db.flush()
            existing_by_key[key] = product
            added_products += 1
            existing_variants = set()
        else:
            existing_variants = {v.variant_name.strip().lower() for v in product.variants}

        for v_name, v_price in entry["variants"]:
            if v_name.strip().lower() not in existing_variants:
                db.add(ProductVariant(
                    id=uuid.uuid4(),
                    product_id=product.id,
                    variant_name=v_name,
                    base_price=v_price,
                ))
                existing_variants.add(v_name.strip().lower())
                added_variants += 1

    if added_products or added_variants:
        db.commit()
        print(
            f">>> [SEED] Synced full Lassi Town menu "
            f"(+{added_products} items, +{added_variants} variants)."
        )
    return added_products, added_variants


def _create_default_admin(db: Session, label: str):
    admin_user = User(
        id=uuid.uuid4(),
        branch_id=uuid.uuid4(),
        name="System Admin",
        role=RoleEnum.OWNER,
        pin_code="1234",
        email="admin@lassitown.com",
        password_hash=get_password_hash("admin123"),
        is_active=True,
    )
    db.add(admin_user)
    db.commit()
    print(f">>> [SEED] {label} System Admin user (PIN: 1234, Role: OWNER).")


def auto_seed_database(db: Session = None):
    """
    Guarantees that database tables are created and default data
    (Admin user with PIN 1234, Full Lassi Town Menu Catalog, 8 Tables) is populated.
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
        if db.query(User).count() == 0:
            _create_default_admin(db, "Created default")
        elif not db.query(User).filter(User.role == RoleEnum.OWNER, User.is_active == True).first():
            _create_default_admin(db, "Added fallback")

        # 3. Guarantee Full Lassi Town Menu Catalog (idempotent for fresh & existing DBs)
        _seed_full_menu(db)

        # 4. Guarantee Dining Tables (1 to 8) if empty
        table_count = db.query(RestaurantTable).count()
        if table_count == 0:
            for i in range(1, 9):
                db.add(RestaurantTable(
                    id=uuid.uuid4(),
                    table_number=i,
                    name=f"Table {i}",
                    is_occupied=False,
                    is_active=True,
                ))
            db.commit()
            print(">>> [SEED] Created 8 default dining tables.")

    except Exception as e:
        db.rollback()
        print(f">>> [SEED] Auto-seeding error: {e}")
    finally:
        if should_close:
            db.close()
