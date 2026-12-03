"""
Content QA Agent
Called via POST /agents/content-qa with an image URL.
Uses Claude vision to check if a deal photo is suitable for LiveKaart:
- Is it a real food/grocery product?
- Is the image clear and usable?
- Does it contain any inappropriate content?
Returns: { approved, score, reason, suggestions }
"""
import os

import anthropic
import httpx

_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

PROMPT = """You are a content moderator for LiveKaart, a grocery price comparison app covering all store types.
Evaluate this image and respond ONLY with valid JSON in this exact format:
{
  "approved": true or false,
  "score": 1-10,
  "reason": "one sentence explanation",
  "suggestions": "one sentence on how to improve, or null if approved"
}

Approve if: clear photo of a food/grocery product, produce, packaged goods, or store shelf.
Reject if: blurry, unrelated to groceries, contains text-only pricing screenshots,
inappropriate content, or is a logo/icon rather than a product photo."""


async def run(image_url: str) -> dict:
    if not os.getenv("ANTHROPIC_API_KEY"):
        return {
            "approved": True,
            "score": 7,
            "reason": "ANTHROPIC_API_KEY not set — auto-approved",
            "suggestions": None,
        }

    # Verify the image is accessible
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            head = await client.head(image_url)
            if head.status_code >= 400:
                return {"approved": False, "score": 0, "reason": "Image URL not accessible", "suggestions": None}
    except Exception:
        return {"approved": False, "score": 0, "reason": "Could not reach image URL", "suggestions": None}

    response = await _claude.messages.create(
        model="claude-sonnet-4-6",
        max_tokens=300,
        messages=[{
            "role": "user",
            "content": [
                {"type": "image", "source": {"type": "url", "url": image_url}},
                {"type": "text", "text": PROMPT},
            ],
        }],
    )

    import json
    try:
        result = json.loads(response.content[0].text)
    except Exception:
        result = {
            "approved": True,
            "score": 5,
            "reason": "Could not parse AI response — auto-approved",
            "suggestions": None,
        }

    print(f"[content_qa] url={image_url} approved={result.get('approved')} score={result.get('score')}")
    return result
