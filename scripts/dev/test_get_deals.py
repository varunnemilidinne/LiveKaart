import asyncio
from httpx import AsyncClient, ASGITransport
from backend.main import app

async def run():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/deals")
        print(response.status_code)
        print(response.json())

if __name__ == "__main__":
    asyncio.run(run())
