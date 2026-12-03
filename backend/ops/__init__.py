"""
Production health monitoring for LiveKaart (/admin/ops on the website).

install(app) adds request recording, wraps the AI SDKs to record model calls,
and mounts the /ops routes. It never raises: if anything here fails, the API
keeps serving exactly as before.
"""


def install(app) -> None:
    try:
        from backend.ops import ai
        ai.install()
    except Exception:
        pass
    try:
        from backend.ops.middleware import OpsMiddleware
        app.add_middleware(OpsMiddleware)
    except Exception:
        pass
    try:
        from backend.ops.router import router
        app.include_router(router)
    except Exception:
        pass
