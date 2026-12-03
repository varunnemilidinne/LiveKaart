import asyncio
from backend.database import async_session_maker
from sqlmodel import select
from backend.models import Deal

async def run():
    async with async_session_maker() as session:
        query = select(Deal).where(Deal.status == "approved")
        res = await session.exec(query)
        print(res.all())

if __name__ == "__main__":
    asyncio.run(run())
