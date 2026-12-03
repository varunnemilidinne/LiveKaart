"""
LiveKaart Voice AI — OpenAI Whisper transcription + AI deal intelligence.

POST /voice  → transcribe audio via Whisper, run through /chat/speak logic,
               return { transcript, spoken, deals, action, session_id, confidence }

Accepts multipart/form-data:
  audio       — audio file (webm, mp4, m4a, wav, mp3, ogg)
  (the shopper comes from the verified login token; a user_id field is ignored)
  session_id  — (optional) UUID string for multi-turn memory
  lat         — (optional) float
  lng         — (optional) float
"""
import os
import tempfile

from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile

from backend.ratelimit import VOICE, get_optional_user_or_internal, is_internal, limiter
from backend.routers.chat import ChatRequest, speak_core

router = APIRouter(prefix="/voice", tags=["voice"])

ALLOWED_AUDIO_TYPES = {
    "audio/webm", "audio/mp4", "audio/m4a", "audio/x-m4a",
    "audio/mpeg", "audio/mp3", "audio/wav", "audio/wave",
    "audio/ogg", "application/ogg",
    "video/webm",  # Chrome/Android records as video/webm
}

WHISPER_EXT_MAP = {
    "audio/webm": ".webm",
    "video/webm": ".webm",
    "audio/mp4": ".mp4",
    "audio/m4a": ".m4a",
    "audio/x-m4a": ".m4a",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/wav": ".wav",
    "audio/wave": ".wav",
    "audio/ogg": ".ogg",
    "application/ogg": ".ogg",
}


async def _voice_caller(request: Request, user=Depends(get_optional_user_or_internal)):
    """Whisper costs money per call: a signed-in shopper, or the server itself (CRON_SECRET)."""
    if user is None and not is_internal(request):
        raise HTTPException(status_code=401, detail="Sign in to use voice")
    return user


@router.post("")
@limiter.limit(VOICE)
async def transcribe_and_search(
    request: Request,
    audio: UploadFile = File(...),
    user=Depends(_voice_caller),
    session_id: str | None = Form(None),
    lat: float | None = Form(None),
    lng: float | None = Form(None),
):
    """
    1. Transcribes uploaded audio with OpenAI Whisper (whisper-1).
    2. Passes transcript into the /chat/speak intelligence layer.
    3. Returns transcript + spoken response + deal chips.
    """
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="Voice AI not configured (OPENAI_API_KEY missing)")

    ct = (audio.content_type or "audio/webm").lower()
    ext = WHISPER_EXT_MAP.get(ct, ".webm")

    audio_bytes = await audio.read()
    if len(audio_bytes) < 100:
        raise HTTPException(status_code=400, detail="Audio file is too short or empty")

    # Write to temp file — Whisper SDK requires a file path or file-like with a name
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp.write(audio_bytes)
        tmp_path = tmp.name

    try:
        from openai import AsyncOpenAI
        oai = AsyncOpenAI(api_key=api_key)

        with open(tmp_path, "rb") as f:
            transcription = await oai.audio.transcriptions.create(
                model="whisper-1",
                file=(audio.filename or f"audio{ext}", f, ct),
                response_format="verbose_json",
                language="en",
            )

        transcript = transcription.text.strip()
        # verbose_json includes avg_logprob per segment — derive a rough confidence
        confidence: float | None = None
        segments = getattr(transcription, "segments", None) or []
        if segments:
            import math
            avg_logprob = sum(s.get("avg_logprob", 0) for s in segments) / len(segments)
            # logprob of 0 = 100%, -0.5 ≈ 60%, convert to 0-1 range (cap at 1.0)
            confidence = round(min(1.0, max(0.0, math.exp(avg_logprob))), 3)

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Transcription failed: {e}")
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass

    if not transcript:
        raise HTTPException(status_code=422, detail="Could not hear anything — please try again")

    # Pass transcript through the full chat/speak intelligence layer
    req = ChatRequest(
        message=transcript,
        user_id=str(user.id) if user else None,
        session_id=session_id,
        lat=lat,
        lng=lng,
        limit=150,
    )
    result = await speak_core(req)

    return {
        "transcript": transcript,
        "confidence": confidence,
        "spoken": result["spoken"],
        "deals": result["deals"],
        "action": result["action"],
        "session_id": result["session_id"],
    }
