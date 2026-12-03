import asyncio
import uuid
from datetime import date, timedelta

from sqlmodel import select

from backend.database import async_session_maker
from backend.models import Business, Deal, User


async def seed_db():
    async with async_session_maker() as session:
        # Check if we already have businesses
        biz_count = await session.exec(select(Business))
        if len(biz_count.all()) > 0:
            print("Database already seeded. Skipping.")
            return

        print("Seeding database...")

        # We need an admin user to own businesses
        # Ideally the README tells the user to create an admin via Supabase, but for testing
        # we can forcefully insert an admin user if it doesn't exist
        admin_email = "admin@desideals.com"
        user_query = await session.exec(select(User).where(User.email == admin_email))
        admin_user = user_query.first()

        if not admin_user:
            admin_user = User(
                id=uuid.uuid4(),
                email=admin_email,
                role="admin"
            )
            session.add(admin_user)
            await session.commit()
            await session.refresh(admin_user)

        businesses = [
            Business(owner_user_id=admin_user.id, name="Patel Brothers", address="123 Main St", city="Herndon, VA", latitude=38.9696, longitude=-77.3861, verified=True),
            Business(owner_user_id=admin_user.id, name="Lotte Plaza Market", address="456 Oak St", city="Herndon, VA", latitude=38.9696, longitude=-77.3861, verified=True),
            Business(owner_user_id=admin_user.id, name="Subzi Mandi", address="789 Pine St", city="Herndon, VA", latitude=38.9696, longitude=-77.3861, verified=True)
        ]

        for b in businesses:
            session.add(b)
        await session.commit()

        # Refresh to get IDs
        biz_result = await session.exec(select(Business))
        businesses = biz_result.all()
        b_patel, b_lotte, b_subzi = businesses[0], businesses[1], businesses[2]

        deals = [
            Deal(title="Basmati Rice 20lb", category="rice_grains", expiry_date=date.today() + timedelta(days=7), price=19.99, business_id=b_patel.id, store_name=b_patel.name, city=b_patel.city, latitude=b_patel.latitude, longitude=b_patel.longitude, submitted_by=admin_user.id),
            Deal(title="Toor Dal 4lb", category="lentils_dal", expiry_date=date.today() + timedelta(days=7), price=5.49, business_id=b_subzi.id, store_name=b_subzi.name, city=b_subzi.city, latitude=b_subzi.latitude, longitude=b_subzi.longitude, submitted_by=admin_user.id),
            Deal(title="Fresh Okra (Bhindi)", category="produce", expiry_date=date.today() + timedelta(days=7), price=1.99, business_id=b_patel.id, store_name=b_patel.name, city=b_patel.city, latitude=b_patel.latitude, longitude=b_patel.longitude, submitted_by=admin_user.id),
            Deal(title="MDH Garam Masala", category="spices", expiry_date=date.today() + timedelta(days=7), price=2.99, business_id=b_lotte.id, store_name=b_lotte.name, city=b_lotte.city, latitude=b_lotte.latitude, longitude=b_lotte.longitude, submitted_by=admin_user.id),
            Deal(title="Halal Chicken Breast", category="halal_meat", expiry_date=date.today() + timedelta(days=7), price=3.99, business_id=b_patel.id, store_name=b_patel.name, city=b_patel.city, latitude=b_patel.latitude, longitude=b_patel.longitude, submitted_by=admin_user.id),
            Deal(title="Deep Frozen Samosas 24pk", category="frozen", expiry_date=date.today() + timedelta(days=7), price=8.99, business_id=b_subzi.id, store_name=b_subzi.name, city=b_subzi.city, latitude=b_subzi.latitude, longitude=b_subzi.longitude, submitted_by=admin_user.id),
            Deal(title="Amul Butter", category="dairy", expiry_date=date.today() + timedelta(days=7), price=4.49, business_id=b_lotte.id, store_name=b_lotte.name, city=b_lotte.city, latitude=b_lotte.latitude, longitude=b_lotte.longitude, submitted_by=admin_user.id),
            Deal(title="Haldiram's Bhujia Sev", category="snacks", expiry_date=date.today() + timedelta(days=7), price=3.49, business_id=b_patel.id, store_name=b_patel.name, city=b_patel.city, latitude=b_patel.latitude, longitude=b_patel.longitude, submitted_by=admin_user.id),
            Deal(title="Aashirvaad Atta 10lb", category="rice_grains", expiry_date=date.today() + timedelta(days=7), price=12.99, business_id=b_subzi.id, store_name=b_subzi.name, city=b_subzi.city, latitude=b_subzi.latitude, longitude=b_subzi.longitude, submitted_by=admin_user.id),
            Deal(title="Fresh Paneer", category="dairy", expiry_date=date.today() + timedelta(days=7), price=6.99, business_id=b_patel.id, store_name=b_patel.name, city=b_patel.city, latitude=b_patel.latitude, longitude=b_patel.longitude, submitted_by=admin_user.id),
        ]

        for d in deals:
            session.add(d)
        await session.commit()
        print("Database seeded successfully with 3 businesses and 10 sample deals.")

if __name__ == "__main__":
    asyncio.run(seed_db())
