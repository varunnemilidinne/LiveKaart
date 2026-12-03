from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


def test_read_deals():
    response = client.get("/deals")
    assert response.status_code == 200
    assert isinstance(response.json(), list)
