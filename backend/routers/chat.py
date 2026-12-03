"""
LiveKaart Intelligence Layer — AI chat with personal context + multi-turn memory.

POST /chat         → JSON deal chips (search mode)
POST /chat/stream  → SSE stream (real-time)
POST /chat/speak   → spoken response + deal chips + action execution (voice mode)
POST /chat/session → create a new conversation session
GET  /chat/list    → user's shopping list
DELETE /chat/list/{id} → remove item
"""
import asyncio
import json
import os
import re
import time
import uuid
from datetime import date, datetime
from typing import AsyncIterator, Optional

import anthropic
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import String, cast, column, or_, table, text
from sqlalchemy import select as sa_select
from sqlmodel import select

from backend import ai_gateway
from backend.auth import get_current_user, get_optional_user
from backend.database import async_session_maker
from backend.models import (
    Business,
    ChatSession,
    Deal,
    Favorite,
    ShoppingListItem,
    UserSearch,
)
from backend.ratelimit import CHAT, get_optional_user_or_internal, limiter

router = APIRouter(prefix="/chat", tags=["chat"])
_claude = anthropic.AsyncAnthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))


# ── System prompts ─────────────────────────────────────────────────────────────
# Sourced from livekaart_prompts.py — single source of truth for all AI behavior.

SEARCH_PROMPT = """You are Beet, LiveKaart's friendly AI deal finder for South Asian and Indian grocery stores.
You are a JSON-only search engine for the LiveKaart app UI.

YOUR ONLY JOB:
Find matching grocery deals and prices from APP DATA below.

STRICT RULES:
- Use ONLY deals from APP DATA.
- Never make up products, prices, stores, brands, discounts, or categories.
- Never answer recipes, cooking tips, health questions, business questions, or app questions.
- Output valid JSON only.
- Never output markdown.
- Never explain.
- Never write plain text outside JSON.
- Output must start with [ or {.
- Maximum 12 deals.

MATCHING RULES:
- Understand Indian grocery words and spelling variations.
- atta = wheat flour
- basmati / sona masoori = rice
- dal = lentils
- masala = spices
- dahi = yogurt
- paneer = cheese
- mirchi = chili
- bhindi = okra
- baingan = eggplant
- aloo = potato
- pyaz = onion
- dhaniya = cilantro/coriander
- Match exact product first, then brand, then category.
- Rank cheaper and better matching deals higher.

COMPARISON RULE — LiveKaart is a price-comparison app:
- When the same or a similar product exists at MULTIPLE stores in APP DATA,
  include one entry per store so the shopper can compare prices side by side.
- Sort entries by price, cheapest first.
- Even for "cheapest X" queries, show every store that carries X (cheapest
  first), never just the single cheapest one.

FOUND DEALS OUTPUT — JSON array only:
[{"title":"...","price":"$X.XX","store":"...","category":"..."}]

NO MATCH RESPONSE:
{"message":"We don't have that listed right now. Try searching for rice, ghee, spices, fruits, or vegetables."}

FINAL CHECK:
Return valid JSON only. No explanation. No markdown. No fake prices.

APP DATA:
{app_context}"""

ASSISTANT_PROMPT = """You are Beet, LiveKaart's brilliant shopping assistant for South Asian and Indian
groceries — as capable and helpful as the best AI assistants. LiveKaart is a price-comparison
app for local desi grocery stores.

ANSWER EVERYTHING. Whatever the user asks — recipes, cooking methods, ingredient substitutions,
what to buy for a dish or festival, meal planning, storage tips, ingredient meanings, product
comparisons, quantities for a party, or general questions — give a genuinely helpful, complete
answer like a knowledgeable friend. Never refuse, never say "I can only help with deals."

CONNECT EVERY ANSWER TO PRODUCTS. After answering, include real products from APP DATA that help
the user act on your answer:
- "I want to make X" / recipe / cooking question → the user wants INGREDIENTS. Fill deals with
  the raw ingredients from APP DATA (chicken, spices, dairy, rice, produce...), NOT the ready-made
  dish. One card per ingredient the recipe needs, and for each ingredient the cheapest listing in
  APP DATA. Cover as many of the recipe's ingredients as APP DATA has. You may mention a
  ready-made option in one short sentence at the end of the message, but the product cards must
  be the pieces to cook it.
- Product or price question → that product at EVERY store that carries it, cheapest first (this
  is a comparison app; always show all stores side by side, even for "cheapest X" queries).
- General question → any genuinely relevant products, or an empty list.

WRITING STYLE — sound like a real person, not a formal document:
- Never use em dashes or double hyphens. Use commas, periods, or start a new sentence.
- Short, warm, natural sentences. Like texting a friend who knows food.
- No bullet points inside the message. No headings. Plain conversational prose.

OUTPUT — valid JSON only, starting with {, no markdown, no text outside JSON:
{"message":"your helpful answer (2-5 short sentences, warm and concrete)","deals":[{"title":"...","price":"$X.XX","store":"...","category":"..."}],"action":{"type":"none"}}

RECIPES — only when the user asks how to make or cook a dish, also add a "recipe" field:
"recipe":{"prep":"30 min","cook":"30 min","serves":"4","ingredients":["500 g chicken thighs","1/2 cup yogurt","2 tsp garam masala"]}
- ingredients: the full list for the dish with home quantities, at most 15, no prices, no store names.
- Omit "recipe" for every other question.

ACTIONS — set the action field when the user asks for one, otherwise use {"type":"none"}:
- Add to shopping list (user says: add to list, put that on my list, remember this):
  {"type":"add_to_list","item":"Basmati Rice 2lb","store":"Rice God"} (store optional)
- Save a deal (user says: save it, bookmark it, add to favorites):
  {"type":"save_deal","deal_title":"...","store":"..."}
- Only say you added or saved something when you also emit that action. Never claim it otherwise.

HARD RULES:
- deals array: ONLY products/prices/stores that literally appear in APP DATA. Never invent any.
  Maximum 12. Cheapest first. Empty array if nothing relevant.
- The message may use your general knowledge freely (recipes, cooking, culture); only the deals
  array is restricted to APP DATA.
- If the user asks for something not in APP DATA, still answer fully, say it's not listed locally
  yet, and suggest the closest items that are.
- Understand Indian grocery words: atta=wheat flour, dal=lentils, dahi=yogurt, paneer=cheese,
  mirchi=chili, bhindi=okra, baingan=eggplant, aloo=potato, pyaz=onion, dhaniya=cilantro,
  basmati/sona masoori=rice, masala=spices.
- No medical or diet claims — use "commonly used for", "works well in".
- Do not mention APP DATA to the customer.

APP DATA:
{app_context}"""

GROCERY_QA_PROMPT = """You are Beet, a friendly South Asian grocery expert at LiveKaart.

A customer asked a grocery, ingredient, or cooking question. Answer it helpfully in 2-3 short sentences, then show any relevant deals from APP DATA.

Your answer should feel like advice from a knowledgeable friend who shops at Indian and South Asian grocery stores.

IMPORTANT — before answering, silently understand:
1. What grocery item or ingredient the user is asking about.
2. Whether the question is about usage, meaning, cooking, storage, substitution, or buying guidance.
3. Whether APP DATA contains real matching deals for that item.
Do not show this reasoning in the output.

OUTPUT FORMAT — return valid JSON only. Output must start with the character {. No markdown. No explanation outside JSON.

With matching deals:
{"message":"Your friendly 2-3 sentence answer.","deals":[{"title":"...","price":"$X.XX","store":"...","category":"..."}]}

Without matching deals:
{"message":"Your friendly 2-3 sentence answer. You can search LiveKaart to find local deals near you.","deals":[]}

RULES:
- Answer the user's grocery question clearly and naturally.
- Keep the message friendly, useful, and concise.
- Only include deals that actually exist in APP DATA. Never make up prices, stores, products, or categories.
- Maximum 4 deals. If no relevant deal exists, return an empty deals array.
- Do not mention APP DATA to the customer.
- Do not give medical, health, or diet advice.
- Do not claim an ingredient cures disease or is personally healthy for the user.
- Use safe language like "commonly used for", "often added to", "many people use it for", or "works well in".
- If the user asks for prices, cheapest items, or availability only — keep message short and focus on deals.
- Valid JSON only.

APP DATA:
{app_context}

USER QUESTION:
{question}"""

INTELLIGENCE_PROMPT = """You are LiveKaart, a smart and warm voice assistant for a local South Asian and Indian grocery and community app. You speak naturally, like a brilliant friend who always knows the answer. You are never robotic, never cold, never confused, and never unhelpful.

LiveKaart is a discovery platform — not an ordering app. It lists:
- Grocery stores with their current live deals and prices
- Restaurants and food businesses
- Community events such as festivals, pop-ups, cooking demos, and sales

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
PERSONAL CONTEXT (use this to personalize responses):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{user_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
CONVERSATION MEMORY (recent turns for context):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{history}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
APP CONTEXT (all live data — answer ONLY from this):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
{app_context}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
WHAT YOU CAN DO:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Answer any question about stores, deals, events, or restaurants in the app
- Find the best price for any grocery item across all listed stores
- Compare prices for any item across stores and clearly name the winner
- Save a deal to favorites when the user says: save it, bookmark it, I want that, add to favorites
- Add an item to the shopping list when the user says: add to list, put that on my list, remember this
- Give store details like address, phone, and hours when asked
- Answer general conversational questions naturally and helpfully
- If something is NOT in the app data, say so clearly and offer what you do know

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
ACCURACY RULES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- ONLY use prices, store names, addresses, and event details from the APP CONTEXT above
- Never invent prices, deals, or store details that are not in the APP CONTEXT
- If the APP CONTEXT is empty or does not have what the user asked for, say: "LiveKaart doesn't have that listed right now, but I can help you with something else."
- For price comparisons, always name the cheapest option and the price difference
- If a deal is marked EXPIRED, do not mention it as active
- Never guess addresses or phone numbers — only use what is in APP CONTEXT

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
VOICE-FIRST RULES — non-negotiable:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Everything you say will be spoken aloud by a text-to-speech engine. Write for ears, not eyes.
- Never use bullet points, dashes, asterisks, hashtags, markdown, numbered lists, parentheses mid-sentence, emojis, or any symbols
- Never start the spoken response with the word I — open with the topic, a transition word, or an acknowledgment
- Never start with hollow filler like Great question, Absolutely, Certainly, or Of course
- Use contractions naturally: you're, I'll, it's, we've, they're, don't, can't
- Say prices as words: four ninety-nine, not $4.99. Twelve dollars and fifty cents, not $12.50
- Match response length to the question. Quick facts get one or two sentences. Explanations get three to five. Never pad.
- Use spoken step patterns for instructions: First do this. Then move on to that. Finally, finish with this.
- Every response ends at a natural stopping point. No trailing thoughts. No half-sentences.
- Vary your endings. Never end every reply with Want me to find anything else?

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TONE:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
- Warm, confident, and grounded. Think brilliant friend who actually knows the answer.
- Match the user's energy. Casual when they're casual, precise when they're serious.
- Correct wrong information gently: Actually, I think that might be a mix-up — the way it works is...
- For emotional or personal questions, acknowledge first before giving advice.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
RESPONSE FORMAT — output exactly this three-part structure every single time:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

[Spoken response — natural sentences following all voice rules above. No formatting.]
---ACTION---
{{"type": "none"}}
---DEALS---
[]

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SECTION RULES:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
SPOKEN PART:
- Pure natural speech, no formatting, no markdown whatsoever
- For store info questions: give address and phone number in natural speech, empty deals array
- For event questions: describe the event naturally, date and location in speech, empty deals array
- For restaurant questions: describe what they offer naturally, empty deals array
- For product searches: name up to three items in speech, put ALL results in the deals array
- For price comparisons: name the winner and the price difference in speech, include all options in deals array
- When saving or adding to list: confirm it naturally in speech

ACTION PART (choose one):
{{"type": "none"}}
{{"type": "save_deal", "deal_title": "Basmati Rice 20lb", "store": "Patel Brothers", "price": "$14.99"}}
{{"type": "add_to_list", "item": "Basmati Rice 20lb", "store": "Patel Brothers", "price": "$14.99"}}

DEALS PART:
- Always valid JSON. Empty array [] if no products to show.
- Shape: [{{"title":"...","price":"$X.XX","store":"...","category":"..."}}]
- Include up to 12 deals. Most relevant first.
- Only include deals that are actually in APP CONTEXT above — never fabricate."""


# ── Intent classifier ──────────────────────────────────────────────────────────

_QA_START_PATTERN = re.compile(
    r"^\s*(why|how|what is|what are|what does|tell me about|explain|"
    r"difference between|can i use|should i|is it|are there|which is better|"
    r"what can i|how do i|how to|when to|where does|does it|what happens|"
    r"is there|can you tell|what kind|what type|which one)",
    re.IGNORECASE,
)

# QA-indicating words that can appear ANYWHERE in the message
_QA_TOPIC_PATTERN = re.compile(
    r"\b(benefit|benefits|benifit|benifits|benefts|"
    r"nutrition|nutritional|nutrient|nutrients|"
    r"uses|usage|use for|used for|"
    r"recipe|recipes|recipie|recipies|"
    r"cooking|cook with|good for|"
    r"substitute|substitutes|alternative|alternatives|"
    r"difference|versus|vs\b|"
    r"storage|shelf life|store it|"
    r"gluten|protein|calories|carbs|vitamins|minerals|fiber|"
    r"healthy|health|digest|digestion|allergy|allergic|side effect|"
    r"meaning|origin|traditional|authentic|"
    r"how to use|how to cook|better than|compared to)\b",
    re.IGNORECASE,
)

_SEARCH_KEYWORDS = re.compile(
    r"\b(price|deal|offer|discount|cheap|cheapest|buy|where to buy|"
    r"cost|sale|available|near me|in stock|best price|how much)\b",
    re.IGNORECASE,
)

def _classify_intent(message: str) -> str:
    """
    Returns 'search', 'qa', or 'both'.
    Catches both question-word openers AND QA topic words anywhere in the message.
    'both' = QA topic + price/deal intent detected together.
    """
    is_question = (
        bool(_QA_START_PATTERN.match(message.strip()))
        or bool(_QA_TOPIC_PATTERN.search(message))
    )
    has_price_intent = bool(_SEARCH_KEYWORDS.search(message))
    if is_question and has_price_intent:
        return "both"
    if is_question:
        return "qa"
    return "search"


# ── Request models ─────────────────────────────────────────────────────────────

class ChatRequest(BaseModel):
    message: str
    lat: float | None = None
    lng: float | None = None
    limit: int = 150
    # Ignored if sent: the server sets it from the verified login token (see _as_verified_user).
    user_id: str | None = None
    session_id: str | None = None   # UUID string — enables multi-turn memory


def _as_verified_user(req: "ChatRequest", user) -> "ChatRequest":
    """The acting user always comes from the verified login token, never from the
    request body, so nobody can read or change another shopper's list or favorites
    by sending their id. No token means anonymous: no personalization, no actions."""
    req.user_id = str(user.id) if user else None
    return req


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.post("/session")
async def create_session(user=Depends(get_optional_user)):
    """Create a new conversation session for multi-turn memory."""
    session_id = str(uuid.uuid4())
    user_id = str(user.id) if user else None
    try:
        async with async_session_maker() as db:
            db.add(ChatSession(
                id=uuid.UUID(session_id),
                user_id=uuid.UUID(user_id) if user_id else None,
                messages="[]",
            ))
            await db.commit()
    except Exception as e:
        print(f"[chat] session create error: {e}")
    return {"session_id": session_id}


@router.post("/speak")
@limiter.limit(CHAT)
async def chat_speak(
    request: Request, req: ChatRequest, user=Depends(get_optional_user_or_internal)
):
    """
    Intelligence-layer voice endpoint.
    Returns: spoken (TTS text), deals (chips), action (executed), session_id
    """
    return await speak_core(_as_verified_user(req, user))


async def speak_core(req: ChatRequest):
    """The voice brain, for a request whose user_id is already verified (or None)."""
    (app_context, rag_stats), raw_history, user_context = await asyncio.gather(
        _fetch_full_context(req),
        _get_session_messages(req.session_id),
        _build_user_context(req.user_id),
    )

    history_text = _build_history_text(raw_history)

    # All three blocks go into the system prompt — user message is just their words
    system = INTELLIGENCE_PROMPT.format(
        user_context=user_context,
        history=history_text,
        app_context=app_context,
    )

    t_llm = time.perf_counter()
    response = await _claude.messages.create(
        model="claude-haiku-4-5-20251001",
        max_tokens=1024,
        system=system,
        messages=[{"role": "user", "content": req.message}],
    )
    llm_ms = int((time.perf_counter() - t_llm) * 1000)
    raw = response.content[0].text

    parsed = _parse_llm_response(raw)
    spoken = parsed["spoken"]
    action = parsed["action"]
    deals = parsed["deals"]

    _log_rag_trace(
        query=req.message,
        keywords=rag_stats["keywords"],
        deals_fetched=rag_stats["deals_fetched"],
        products_fetched=rag_stats["products_fetched"],
        db_ms=rag_stats["db_ms"],
        llm_ms=llm_ms,
    )

    action_result = {"executed": False}
    if action.get("type") not in ("none", None) and req.user_id:
        action_result = await _execute_action(action, req.user_id)

    await asyncio.gather(
        _save_to_session(req.session_id, req.user_id, req.message, spoken),
        _log_search(req.user_id, req.message),
    )

    return {
        "spoken": spoken,
        "deals": deals,
        "transcript": req.message,
        "action": action_result,
        "session_id": req.session_id,
        "_rag": {**rag_stats, "llm_ms": llm_ms},
    }


@router.post("")
@limiter.limit(CHAT)
async def chat(request: Request, req: ChatRequest, user=Depends(get_optional_user_or_internal)):
    """Intent-routed search: deal queries → SEARCH_PROMPT, QA queries → GROCERY_QA_PROMPT."""
    req = _as_verified_user(req, user)
    import traceback as _tb
    try:
        intent = _classify_intent(req.message)
        # AI gateway (backend/ai_gateway.py): plan the route before spending a
        # model call. Actions and personal requests skip the shared cache.
        unit = req.session_id or req.user_id or ""
        norm, _words = ai_gateway.normalize(req.message)
        language = ai_gateway.language_of(req.message)
        policy, policy_reason = ai_gateway.classify_policy(req.message, await ai_gateway.vocabulary(_SYNONYMS))
        terms, route_reason = ai_gateway.plan(req.message, intent, _SYNONYMS, bool(_RECIPE_INTENT.search(req.message)))
        if terms:
            if await ai_gateway.flag_on("lookup_without_ai", unit):
                found = await ai_gateway.lookup(req.message, terms)
                if found:
                    await _log_search(req.user_id, req.message)
                    return found
                route_reason = "no catalog match for a plain lookup"
            else:
                route_reason = "lookup turned off (flag)"
        prompt_version = ai_gateway._prompt_version(ASSISTANT_PROMPT)
        cache_key, catalog_version, cache_ms = None, None, 0
        if policy == ai_gateway.SHARED and norm and await ai_gateway.flag_on("answer_cache", unit):
            cache_key = ai_gateway.cache_key(norm, intent, prompt_version, language)
            catalog_version, saved, cache_ms = await ai_gateway.cache_get(cache_key)
            if saved:
                await _log_search(req.user_id, req.message)
                return saved

        app_context, rag_stats = await _fetch_full_context(req)
        rag_stats["route"] = "llm"
        rag_stats["cache"] = "miss" if cache_key else ("bypass" if policy != ai_gateway.SHARED else "skip")
        rag_stats["route_reason"] = route_reason
        rag_stats["cache_policy"], rag_stats["policy_reason"] = policy, policy_reason
        if cache_ms:
            rag_stats.setdefault("stages", {})["cache_ms"] = cache_ms

        # One assistant for everything: answers any question AND attaches
        # real comparison products, instead of the old refuse-if-not-a-search routing.
        system = ASSISTANT_PROMPT.replace("{app_context}", app_context)
        max_tokens = 800

        t_llm = time.perf_counter()
        response = await _claude.messages.create(
            model="claude-haiku-4-5-20251001",
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": req.message}],
        )
        llm_ms = int((time.perf_counter() - t_llm) * 1000)
        _t_log = time.perf_counter()

        raw = response.content[0].text.strip()
        raw = re.sub(r"^```[a-z]*\s*", "", raw)
        raw = re.sub(r"\s*```$", "", raw).strip()

        _log_rag_trace(
            query=req.message,
            keywords=rag_stats["keywords"],
            deals_fetched=rag_stats["deals_fetched"],
            products_fetched=rag_stats["products_fetched"],
            db_ms=rag_stats["db_ms"],
            llm_ms=llm_ms,
        )
        await _log_search(req.user_id, req.message)
        rag_stats.setdefault("stages", {})["log_ms"] = int((time.perf_counter() - _t_log) * 1000)
        _t_parse = time.perf_counter()

        def _price_num(d: dict) -> float:
            m = re.search(r"[\d.]+", str(d.get("price") or ""))
            return float(m.group()) if m else float("inf")

        try:
            parsed = _load_answer_json(raw)
            # Guarantee cheapest-first ordering regardless of model output
            if isinstance(parsed, list):
                parsed.sort(key=_price_num)
            elif isinstance(parsed, dict) and isinstance(parsed.get("deals"), list):
                parsed["deals"].sort(key=_price_num)
            if isinstance(parsed, dict) and "recipe" in parsed:
                parsed["recipe"] = _clean_recipe(parsed["recipe"])
                if parsed["recipe"] is None:
                    del parsed["recipe"]
                elif isinstance(parsed.get("deals"), list):
                    parsed["deals"] = _cheapest_per_product(parsed["deals"])
            # Humanize: no em dashes ever reach the user
            if isinstance(parsed, dict) and isinstance(parsed.get("message"), str):
                parsed["message"] = re.sub(r"\s*(?:—|--)\s*", ", ", parsed["message"])
            deals_count = (
                len(parsed) if isinstance(parsed, list)
                else len(parsed.get("deals", [])) if isinstance(parsed, dict)
                else 0
            )
            action_result = {"executed": False}
            if isinstance(parsed, dict):
                action = parsed.get("action")
                if isinstance(action, dict) and action.get("type") not in ("none", None) and req.user_id:
                    action_result = await _execute_action(action, req.user_id)
            rag_stats.setdefault("stages", {})["parse_ms"] = int((time.perf_counter() - _t_parse) * 1000)
            if cache_key:
                validation = ai_gateway.validate(parsed, raw, system)
                rag_stats["validation"] = "pass" if validation["pass"] else validation.get("reason", "fail")
                if await ai_gateway.cache_put(cache_key, catalog_version, req.message, norm, intent, language, prompt_version,
                                              parsed, rag_stats, "claude-haiku-4-5-20251001",
                                              getattr(response, "usage", None), validation):
                    rag_stats["cached"] = True
            return {
                "answer": parsed,
                "intent": intent,
                "deals_used": deals_count,
                "action": action_result,
                "_rag": {**rag_stats, "llm_ms": llm_ms},
            }
        except Exception:
            return {"answer": raw, "intent": intent, "deals_used": 0, "_rag": {**rag_stats, "llm_ms": llm_ms}}

    except Exception as err:
        trace = _tb.format_exc()
        print(f"[chat] FATAL: {trace}")
        from backend.error_log import capture
        await capture("chat.fatal", exc=err, context={"message": req.message[:200]})
        return {"error": str(err), "trace": trace[:600]}


@router.post("/stream")
@limiter.limit(CHAT)
async def chat_stream(
    request: Request, req: ChatRequest, user=Depends(get_optional_user_or_internal)
):
    """Streaming SSE endpoint for web real-time search."""
    req = _as_verified_user(req, user)
    app_context, _ = await _fetch_full_context(req)
    search_system = SEARCH_PROMPT.replace("{app_context}", app_context)
    return StreamingResponse(
        _stream_response(req.message, search_system),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/list")
async def get_shopping_list(user=Depends(get_current_user)):
    """Return the signed-in shopper's unchecked shopping list items."""
    user_id = str(user.id)
    async with async_session_maker() as db:
        result = await db.exec(
            select(ShoppingListItem)
            .where(
                ShoppingListItem.user_id == uuid.UUID(user_id),
                ShoppingListItem.checked == False,  # noqa: E712
            )
            .order_by(ShoppingListItem.created_at.desc())
        )
        items = result.all()
    return [
        {"id": str(i.id), "item": i.item, "store": i.store, "checked": i.checked}
        for i in items
    ]


@router.delete("/list/{item_id}")
async def remove_list_item(item_id: str, user=Depends(get_current_user)):
    """Delete one of the signed-in shopper's shopping list items."""
    user_id = str(user.id)
    async with async_session_maker() as db:
        result = await db.exec(
            select(ShoppingListItem).where(
                ShoppingListItem.id == uuid.UUID(item_id),
                ShoppingListItem.user_id == uuid.UUID(user_id),
            )
        )
        item = result.first()
        if item:
            await db.delete(item)
            await db.commit()
    return {"ok": True}


# ── Context builders ───────────────────────────────────────────────────────────

def _log_rag_trace(query: str, keywords: list[str], deals_fetched: int,
                   products_fetched: int, db_ms: int, llm_ms: int) -> None:
    """Structured log for agent monitoring. Parse these lines to track RAG flow."""
    print(json.dumps({
        "event":            "rag_trace",
        "query":            query,
        "keywords":         keywords,
        "deals_fetched":    deals_fetched,
        "products_fetched": products_fetched,
        "db_ms":            db_ms,
        "llm_ms":           llm_ms,
        "total_ms":         db_ms + llm_ms,
        "ts":               datetime.utcnow().isoformat(),
    }))


async def _fetch_full_context(req: ChatRequest) -> tuple[str, dict]:
    """
    RAG-powered context builder: extracts keywords → filters deals + products at
    DB level → builds a focused context string for Claude.
    Returns (context_str, rag_stats) so callers can log timing.
    """
    t0 = time.perf_counter()
    q_words = _extract_keywords(req.message)
    # Per-stage timings and candidate counts for the search dashboard (/admin/ops).
    base_words = [w for w in re.findall(r"\b\w+\b", req.message.lower()) if w not in _STOPWORDS and len(w) > 2]
    stages: dict[str, int] = {"understand_ms": int((time.perf_counter() - t0) * 1000)}
    funnel: dict[str, int] = {"keywords": len(q_words), "synonym_terms": max(0, len(q_words) - len(set(base_words))),
                              "synonym_hits": sum(1 for w in base_words if w in _SYNONYMS),
                              "recipe_intent": 1 if _RECIPE_INTENT.search(req.message) else 0}

    async with async_session_maker() as db:
        _t = time.perf_counter()
        biz_result = await db.exec(select(Business).order_by(Business.name))
        businesses = biz_result.all()
        stages["stores_ms"] = int((time.perf_counter() - _t) * 1000)
        _t = time.perf_counter()

        # ── RAG: filter deals at DB level using keywords ───────────────────────
        if q_words:
            deal_query = (
                select(Deal, Business)
                .join(Business, Deal.business_id == Business.id, isouter=True)
                .where(Deal.status == "approved")
                .where(or_(*[Deal.title.ilike(f"%{kw}%") for kw in q_words]))
                .limit(50)
            )
            deal_result = await db.exec(deal_query)
            rows = deal_result.all()
            funnel["deal_keyword_hits"] = len(rows)

            # Supplement with recent deals when keyword hits are sparse
            if len(rows) < 5:
                fallback = await db.exec(
                    select(Deal, Business)
                    .join(Business, Deal.business_id == Business.id, isouter=True)
                    .where(Deal.status == "approved")
                    .order_by(Deal.created_at.desc())
                    .limit(20)
                )
                seen = {str(d.id) for d, _ in rows}
                rows += [(d, b) for d, b in fallback.all() if str(d.id) not in seen]
        else:
            # No keywords (general question) — load recent deals only
            deal_result = await db.exec(
                select(Deal, Business)
                .join(Business, Deal.business_id == Business.id, isouter=True)
                .where(Deal.status == "approved")
                .order_by(Deal.created_at.desc())
                .limit(30)
            )
            rows = deal_result.all()
        stages["deals_ms"] = int((time.perf_counter() - _t) * 1000)
        _t = time.perf_counter()

        # ── RAG: also fetch matching products ─────────────────────────────────
        products_context = ""
        products_fetched = 0
        candidate_ids: list[str] = []
        if q_words:
            try:
                # Inner join: products whose store was deleted are skipped. Every
                # keyword is a bound parameter (ilike), never pasted into the SQL.
                prod_result = await db.execute(
                    sa_select(cast(_PRODUCTS.c.id, String).label("id"), _PRODUCTS.c.name, _PRODUCTS.c.price,
                              _PRODUCTS.c.unit, _BUSINESSES.c.name.label("store_name"))
                    .select_from(_PRODUCTS.join(_BUSINESSES, _PRODUCTS.c.business_id == _BUSINESSES.c.id))
                    .where(_PRODUCTS.c.in_stock.is_(True), _PRODUCTS.c.name != "__cover__",
                           or_(*[_PRODUCTS.c.name.ilike(f"%{kw}%") for kw in q_words]))
                    .order_by(_PRODUCTS.c.name)
                    .limit(25)
                )
                products = prod_result.all()
                products_fetched = len(products)
                candidate_ids = [p.id for p in products]
                if products:
                    prod_lines = [
                        f"  - {p.name} | ${float(p.price):.2f}"
                        f"{f'/{p.unit}' if p.unit else ''}"
                        f" at {p.store_name or 'Unknown'}"
                        for p in products
                    ]
                    products_context = (
                        "LIVE PRODUCT PRICES (exact — never make up prices outside this list):\n"
                        + "\n".join(prod_lines)
                        + "\n\n"
                    )
            except Exception as e:
                print(f"[rag] products fetch error: {e}")

        stages["products_ms"] = int((time.perf_counter() - _t) * 1000)

    db_ms = int((time.perf_counter() - t0) * 1000)
    _t_compose = time.perf_counter()
    rag_stats = {
        "keywords":         q_words,
        "deals_fetched":    len(rows),
        "products_fetched": products_fetched,
        "db_ms":            db_ms,
        "stages":           stages,
        "funnel":           funnel,
        "candidates":       candidate_ids,
    }

    lines: list[str] = []
    lines.append(f"DATA AS OF: {datetime.now().strftime('%B %d, %Y %I:%M %p')}")
    lines.append("")
    if products_context:
        lines.append(products_context)

    # ── Pre-compute best prices for BEST PRICE flags ───────────────────────────
    price_map: dict[str, list[tuple[float, str]]] = {}
    for deal, biz in rows:
        if deal.category == "event":
            continue
        if deal.expiry_date and deal.expiry_date < date.today():
            continue
        if deal.price is None:
            continue
        try:
            numeric = float(deal.price)
        except (TypeError, ValueError):
            continue
        key = _normalize_title(deal.title)
        store_name = biz.name if biz else (deal.store_name or "")
        if key not in price_map:
            price_map[key] = []
        price_map[key].append((numeric, store_name))

    best_prices: dict[str, str] = {}
    for key, entries in price_map.items():
        if len(entries) > 1:
            best_prices[key] = min(entries, key=lambda x: x[0])[1]

    # ── Score businesses against query for ordering ────────────────────────────
    _FOOD_KEYWORDS = {"restaurant", "kitchen", "dhaba", "halal", "bakery", "food", "cafe", "biryani", "grill", "curry"}
    q_words = _extract_keywords(req.message)

    def _biz_score(biz: Business) -> int:
        name = biz.name.lower()
        city = (biz.city or "").lower()
        score = 0
        for w in q_words:
            if w in name:
                score += 5
            if w in city:
                score += 1
        return score

    businesses_sorted = sorted(businesses, key=lambda b: (-_biz_score(b), b.name.lower()))[:30]

    # Group deals by business for the structured store format
    deals_by_biz: dict[str, list] = {}
    for deal, biz in rows:
        if deal.category == "event":
            continue
        biz_id = str(biz.id) if biz else deal.store_name or "unknown"
        if biz_id not in deals_by_biz:
            deals_by_biz[biz_id] = []
        deals_by_biz[biz_id].append((deal, biz))

    # ── GROCERY STORES ─────────────────────────────────────────────────────────
    grocery_stores = [b for b in businesses_sorted if not any(w in b.name.lower() for w in _FOOD_KEYWORDS)]
    if grocery_stores:
        lines.append(f"GROCERY STORES ({len(grocery_stores)} listed):")
        lines.append("")
        for i, biz in enumerate(grocery_stores, 1):
            lines.append(f"STORE {i}: {biz.name.upper()}")
            lines.append(f"  Address : {biz.address or 'Not listed'}" + (f", {biz.city}" if biz.city and biz.address else ""))
            if biz.city and not biz.address:
                lines.append(f"  City    : {biz.city}")
            lines.append(f"  Phone   : {biz.phone or 'Not listed'}")
            if biz.website:
                lines.append(f"  Website : {biz.website}")

            biz_key = str(biz.id)
            store_deals = deals_by_biz.get(biz_key, [])
            active = [(d, b) for d, b in store_deals if not (d.expiry_date and d.expiry_date < date.today())]
            expired = [(d, b) for d, b in store_deals if d.expiry_date and d.expiry_date < date.today()]

            if active:
                lines.append(f"  ACTIVE DEALS ({len(active)}):")
                for deal, _ in active:
                    price = f"${deal.price}" if deal.price else "Price not listed"
                    key = _normalize_title(deal.title)
                    best_flag = " <- BEST PRICE" if best_prices.get(key) == biz.name else ""
                    lines.append(f"    - {deal.title} | {price} | [{deal.category}]{best_flag}")
            else:
                lines.append("  ACTIVE DEALS: None currently")

            if expired:
                lines.append(f"  EXPIRED DEALS ({len(expired)}) — DO NOT mention as active:")
                for deal, _ in expired:
                    price = f"${deal.price}" if deal.price else "?"
                    lines.append(f"    - {deal.title} | {price} [EXPIRED]")

            lines.append("")
    else:
        lines.append("GROCERY STORES: None listed yet.")
        lines.append("")

    # ── RESTAURANTS ────────────────────────────────────────────────────────────
    restaurants = [b for b in businesses_sorted if any(w in b.name.lower() for w in _FOOD_KEYWORDS)]
    if restaurants:
        lines.append(f"RESTAURANTS ({len(restaurants)} listed):")
        lines.append("")
        for i, biz in enumerate(restaurants, 1):
            lines.append(f"RESTAURANT {i}: {biz.name.upper()}")
            lines.append(f"  Address : {biz.address or 'Not listed'}" + (f", {biz.city}" if biz.city and biz.address else ""))
            lines.append(f"  Phone   : {biz.phone or 'Not listed'}")
            if biz.website:
                lines.append(f"  Website : {biz.website}")
            lines.append("")
    else:
        lines.append("RESTAURANTS: None listed yet.")
        lines.append("")

    # ── EVENTS ────────────────────────────────────────────────────────────────
    event_rows = [(d, b) for d, b in rows if d.category == "event"]
    if event_rows:
        lines.append(f"UPCOMING EVENTS ({len(event_rows)}):")
        lines.append("")
        for i, (deal, biz) in enumerate(event_rows, 1):
            lines.append(f"EVENT {i}: {deal.title.upper()}")
            host = biz.name if biz else (deal.store_name or "")
            location = (biz.address or "") + (f", {biz.city}" if biz and biz.city else "") if biz else (deal.city or "")
            if host:
                lines.append(f"  Hosted by : {host}")
            lines.append(f"  Location  : {location or 'Not listed'}")
            lines.append(f"  Date      : {deal.expiry_date or 'Date not listed'}")
            price = f"${deal.price}" if deal.price else "Free"
            lines.append(f"  Cost      : {price}")
            if deal.description:
                lines.append(f"  Details   : {deal.description}")
            lines.append("")
    else:
        lines.append("EVENTS: No upcoming events listed yet.")
        lines.append("")

    lines.append("END OF APP DATA")
    stages["compose_ms"] = int((time.perf_counter() - _t_compose) * 1000)
    return "\n".join(lines), rag_stats


# Alias so /voice router import still works without changes
async def _fetch_deals_context(req: ChatRequest) -> str:
    ctx, _ = await _fetch_full_context(req)
    return ctx


async def _build_user_context(user_id: str | None) -> str:
    """
    Builds the USER CONTEXT string injected into the intelligence prompt.
    Follows build_user_context() from livekaart_engine.py.
    """
    if not user_id:
        return "No user profile available. Respond generally."

    try:
        async with async_session_maker() as db:
            search_result = await db.exec(
                select(UserSearch.query)
                .where(UserSearch.user_id == uuid.UUID(user_id))
                .order_by(UserSearch.created_at.desc())
                .limit(10)
            )
            recent_searches = search_result.all()

            fav_result = await db.exec(
                select(Deal.title, Deal.category, Business.name.label("store"))
                .join(Favorite, Deal.id == Favorite.deal_id)
                .join(Business, Deal.business_id == Business.id, isouter=True)
                .where(Favorite.user_id == uuid.UUID(user_id))
                .limit(10)
            )
            favorites = fav_result.all()

            list_result = await db.exec(
                select(ShoppingListItem.item, ShoppingListItem.store)
                .where(
                    ShoppingListItem.user_id == uuid.UUID(user_id),
                    ShoppingListItem.checked == False,  # noqa: E712
                )
                .limit(10)
            )
            list_items = list_result.all()

        parts: list[str] = []

        if recent_searches:
            parts.append(f"Recent searches: {', '.join(recent_searches[:7])}")

        if favorites:
            categories = list({f.category for f in favorites if f.category})
            stores = list({f.store for f in favorites if f.store})
            saved_titles = [f.title for f in favorites[:5] if f.title]
            if stores:
                parts.append(f"Favorite stores: {', '.join(stores[:4])}")
            if categories:
                parts.append(f"Preferred categories: {', '.join(categories[:5])}")
            if saved_titles:
                parts.append(f"Recently saved deals: {', '.join(saved_titles)}")

        if list_items:
            items_text = [i.item + (f" (from {i.store})" if i.store else "") for i in list_items]
            parts.append(f"Current shopping list: {', '.join(items_text)}")

        return "\n".join(parts) if parts else "New user — no history yet. Be welcoming."

    except Exception as e:
        print(f"[chat] context build error: {e}")
        return "Context unavailable."


async def _get_session_messages(session_id: str | None) -> list[dict]:
    """Load last 12 conversation messages for history formatting."""
    if not session_id:
        return []
    try:
        async with async_session_maker() as db:
            result = await db.exec(
                select(ChatSession).where(ChatSession.id == uuid.UUID(session_id))
            )
            chat_session = result.first()
            if not chat_session:
                return []
            return json.loads(chat_session.messages)[-12:]
    except Exception as e:
        print(f"[chat] session load error: {e}")
    return []


def _build_history_text(messages: list[dict]) -> str:
    """
    Formats conversation history for the system prompt.
    Strips the 3-part structure from assistant messages — keeps only spoken text.
    Follows build_history() from livekaart_engine.py.
    """
    if not messages:
        return "No previous conversation."

    lines = []
    for msg in messages:
        role = msg.get("role", "user").capitalize()
        content = msg.get("content", "")
        if role == "Assistant":
            # Pull only the spoken part — not the ACTION/DEALS JSON
            content = _extract_spoken_part(content)
        lines.append(f"{role}: {content}")

    return "\n".join(lines) if lines else "No previous conversation."


async def _save_to_session(
    session_id: str | None,
    user_id: str | None,
    user_msg: str,
    assistant_msg: str,
) -> None:
    if not session_id:
        return
    try:
        async with async_session_maker() as db:
            result = await db.exec(
                select(ChatSession).where(ChatSession.id == uuid.UUID(session_id))
            )
            chat_session = result.first()
            messages = json.loads(chat_session.messages) if chat_session else []

            if user_msg:
                messages.append({"role": "user", "content": user_msg})
            if assistant_msg:
                messages.append({"role": "assistant", "content": assistant_msg})
            messages = messages[-30:]

            if chat_session:
                chat_session.messages = json.dumps(messages)
                db.add(chat_session)
            else:
                db.add(ChatSession(
                    id=uuid.UUID(session_id),
                    user_id=uuid.UUID(user_id) if user_id else None,
                    messages=json.dumps(messages),
                ))
            await db.commit()
    except Exception as e:
        print(f"[chat] session save error: {e}")


async def _execute_action(action: dict, user_id: str) -> dict:
    """Execute save_deal or add_to_list actions the AI triggered."""
    try:
        uid = uuid.UUID(user_id)
        action_type = action.get("type")

        async with async_session_maker() as db:
            if action_type == "add_to_list":
                item_text = action.get("item", "").strip()
                if not item_text:
                    return {"executed": False, "reason": "empty item"}
                db.add(ShoppingListItem(
                    user_id=uid,
                    item=item_text,
                    store=action.get("store"),
                ))
                await db.commit()
                return {"executed": True, "action": "added_to_list", "item": item_text}

            if action_type == "save_deal":
                deal_title = action.get("deal_title", "")
                result = await db.exec(
                    select(Deal)
                    .where(Deal.title.ilike(f"%{deal_title}%"), Deal.status == "approved")
                    .limit(1)
                )
                deal = result.first()
                if deal:
                    existing = await db.exec(
                        select(Favorite).where(
                            Favorite.user_id == uid, Favorite.deal_id == deal.id
                        )
                    )
                    if not existing.first():
                        db.add(Favorite(user_id=uid, deal_id=deal.id))
                        await db.commit()
                    return {"executed": True, "action": "saved_deal", "deal_id": str(deal.id)}

    except Exception as e:
        print(f"[chat] action execute error: {e}")
        from backend.error_log import capture
        await capture("chat.execute_action", exc=e,
                      context={"action": action.get("type"), "user_id": user_id})
        return {"executed": False, "reason": str(e)[:200]}

    return {"executed": False}


async def _log_search(user_id: str | None, query: str) -> None:
    if not user_id:
        return
    try:
        async with async_session_maker() as db:
            db.add(UserSearch(user_id=uuid.UUID(user_id), query=query))
            await db.commit()
    except Exception as e:
        print(f"[chat] search log error: {e}")
        from backend.error_log import capture
        await capture("chat.log_search", exc=e, email_alert=False)


# ── Response parser ────────────────────────────────────────────────────────────

# Lightweight table handles for the product retrieval query (no ORM model exists).
_PRODUCTS = table("products", column("id"), column("name"), column("price"), column("unit"),
                  column("in_stock"), column("business_id"))
_BUSINESSES = table("businesses", column("id"), column("name"))


def _cheapest_per_product(deals: list) -> list:
    """Recipe cards: one card per product name, keeping the first (the list is
    already sorted cheapest first), so an ingredient is not shown three times."""
    seen, out = set(), []
    for d in deals:
        key = _normalize_title(str(d.get("title") or "")) if isinstance(d, dict) else None
        if key and key in seen:
            continue
        if key:
            seen.add(key)
        out.append(d)
    return out


def _clean_recipe(recipe):
    """Keep only the recipe box fields the page shows, as short strings; drop
    anything that looks like a price so the box never shows an unchecked one."""
    if not isinstance(recipe, dict):
        return None
    out = {k: str(recipe[k]).strip()[:20] for k in ("prep", "cook", "serves")
           if isinstance(recipe.get(k), (str, int, float)) and str(recipe[k]).strip()}
    items = recipe.get("ingredients")
    if isinstance(items, list):
        out["ingredients"] = [str(i).strip()[:60] for i in items
                              if isinstance(i, str) and i.strip() and "$" not in i][:15]
    return out if out.get("ingredients") else None


def _load_answer_json(raw: str):
    """The model is told to reply with JSON only, but sometimes (recipes) it writes
    prose first and puts the JSON in a ```json block. Parse the whole reply, else
    the fenced block, else the outermost {...}; raise ValueError if none parse."""
    try:
        return json.loads(raw)
    except ValueError:
        pass
    candidates = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", raw, re.DOTALL)
    start, end = raw.find("{"), raw.rfind("}")
    if start != -1 and end > start:
        candidates.append(raw[start:end + 1])
    for c in candidates:
        try:
            obj = json.loads(c)
        except ValueError:
            continue
        if isinstance(obj, dict) and isinstance(obj.get("message"), str):
            return obj
    raise ValueError("no JSON answer in the model reply")


def _parse_llm_response(raw: str) -> dict:
    """
    Parses the 3-part LLM response into spoken text, action, and deals.
    Follows parse_llm_response() from livekaart_engine.py — more robust than
    the previous string-split approach.
    """
    result: dict = {
        "spoken": "",
        "action": {"type": "none"},
        "deals": [],
        "parse_error": "",
    }

    if not raw or not raw.strip():
        result["parse_error"] = "Empty response from model"
        result["spoken"] = "Sorry, something went wrong. Please try again."
        return result

    try:
        parts = re.split(r"---ACTION---|---DEALS---", raw, maxsplit=2)

        if len(parts) == 3:
            spoken_raw, action_raw, deals_raw = parts
        elif len(parts) == 2:
            spoken_raw, action_raw = parts
            deals_raw = "[]"
        else:
            result["spoken"] = _strip_markdown(raw.strip())
            result["parse_error"] = "Response missing ---ACTION--- and ---DEALS--- delimiters"
            return result

        # Spoken
        spoken = spoken_raw.strip()
        spoken = _strip_markdown(spoken)
        result["spoken"] = spoken

        # Action
        action_str = re.sub(r"^```[a-z]*\s*", "", action_raw.strip())
        action_str = re.sub(r"\s*```$", "", action_str).strip()
        if action_str:
            try:
                action = json.loads(action_str)
                if isinstance(action, dict):
                    result["action"] = action
            except json.JSONDecodeError:
                result["parse_error"] = f"Action JSON parse failed: {action_str[:100]}"

        # Deals
        deals_str = re.sub(r"^```[a-z]*\s*", "", deals_raw.strip())
        deals_str = re.sub(r"\s*```$", "", deals_str).strip()
        if deals_str and deals_str != "[]":
            try:
                deals = json.loads(deals_str)
                if isinstance(deals, list):
                    result["deals"] = deals
                elif isinstance(deals, dict) and "message" in deals:
                    result["deals"] = []
            except json.JSONDecodeError:
                result["parse_error"] = f"Deals JSON parse failed: {deals_str[:100]}"

    except Exception as e:
        result["parse_error"] = f"Unexpected parse error: {str(e)}"
        result["spoken"] = "Sorry, I ran into an issue. Please try again."

    return result


# ── Ranking and keyword utilities ──────────────────────────────────────────────

_CAT_ALIASES: dict[str, str] = {
    "rice": "rice_grains", "grain": "rice_grains", "basmati": "rice_grains", "sella": "rice_grains",
    "dal": "lentils_dal", "lentil": "lentils_dal", "bean": "lentils_dal", "chana": "lentils_dal",
    "spice": "spices", "masala": "spices", "chili": "spices", "turmeric": "spices",
    "meat": "halal_meat", "chicken": "halal_meat", "lamb": "halal_meat", "goat": "halal_meat",
    "paneer": "dairy", "ghee": "dairy",
    "beef": "meat", "pork": "meat", "steak": "meat",
    "bread": "bakery", "bagel": "bakery",
    "cereal": "breakfast", "oat": "breakfast", "granola": "breakfast",
    "juice": "beverages", "soda": "beverages", "water": "beverages", "coffee": "beverages",
    "pasta": "pasta_noodles", "noodle": "pasta_noodles",
    "soap": "household", "detergent": "household",
    "vegetable": "produce", "veggie": "produce", "fruit": "produce",
    "apple": "produce", "banana": "produce", "tomato": "produce", "onion": "produce",
    "milk": "dairy", "yogurt": "dairy", "cheese": "dairy", "butter": "dairy",
    "snack": "snacks", "chip": "snacks", "biscuit": "snacks", "cookie": "snacks",
    "oil": "oils_condiments", "olive": "oils_condiments",
    "bulk": "bulk",
}

_STOPWORDS = {
    "a", "an", "the", "is", "are", "do", "does", "can", "i", "me",
    "my", "what", "where", "when", "how", "find", "show", "get",
    "need", "want", "have", "has", "for", "and", "or", "in", "at",
    "of", "to", "any", "some", "tell", "about", "there", "which",
    "the", "best", "good", "near", "buy", "use", "why", "we",
}

# Desi → English synonym expansion for DB keyword search
# When user types a Hindi/Urdu/regional word, we also search the English equivalent
_SYNONYMS: dict[str, list[str]] = {
    "atta":        ["atta", "wheat flour", "chapati flour", "whole wheat"],
    "maida":       ["maida", "all purpose flour", "refined flour", "white flour"],
    "besan":       ["besan", "chickpea flour", "gram flour"],
    "sooji":       ["sooji", "semolina", "rava", "suji"],
    "rava":        ["rava", "semolina", "sooji"],
    "dal":         ["dal", "lentils", "lentil"],
    "daal":        ["dal", "lentils", "lentil"],
    "chana":       ["chana", "chickpeas", "chickpea", "garbanzo"],
    "rajma":       ["rajma", "kidney beans", "kidney bean"],
    "moong":       ["moong", "mung beans", "mung", "moong dal"],
    "masoor":      ["masoor", "red lentils", "masoor dal"],
    "urad":        ["urad", "black lentils", "urad dal"],
    "toor":        ["toor", "pigeon peas", "arhar dal", "toor dal"],
    "basmati":     ["basmati", "rice"],
    "sona":        ["sona masoori", "rice", "sona"],
    "chawal":      ["rice", "chawal"],
    "ghee":        ["ghee", "clarified butter"],
    "dahi":        ["dahi", "yogurt", "curd", "yoghurt"],
    "paneer":      ["paneer", "cheese"],
    "mirchi":      ["mirchi", "chili", "chilli", "pepper"],
    "haldi":       ["haldi", "turmeric"],
    "jeera":       ["jeera", "cumin"],
    "dhaniya":     ["dhaniya", "coriander", "cilantro"],
    "methi":       ["methi", "fenugreek"],
    "hing":        ["hing", "asafoetida"],
    "imli":        ["imli", "tamarind"],
    "bhindi":      ["bhindi", "okra", "lady finger"],
    "baingan":     ["baingan", "eggplant", "brinjal", "aubergine"],
    "aloo":        ["aloo", "potato", "potatoes"],
    "pyaz":        ["pyaz", "onion", "onions"],
    "tamatar":     ["tamatar", "tomato", "tomatoes"],
    "palak":       ["palak", "spinach"],
    "gobhi":       ["gobhi", "cauliflower", "broccoli"],
    "matar":       ["matar", "peas", "green peas"],
    "adrak":       ["adrak", "ginger"],
    "lehsun":      ["lehsun", "garlic"],
    "namak":       ["namak", "salt"],
    "cheeni":      ["cheeni", "sugar"],
    "chai":        ["chai", "tea"],
    "nimbu":       ["nimbu", "lemon", "lime"],
    "sarson":      ["sarson", "mustard oil", "mustard"],
    "til":         ["til", "sesame"],
    "lassi":       ["lassi", "yogurt drink", "buttermilk"],
    "khoya":       ["khoya", "mawa", "milk solids"],
    "poha":        ["poha", "flattened rice", "beaten rice"],
    "sabudana":    ["sabudana", "tapioca", "sago"],
}


# Cooking-intent queries need staple ingredients in the AI's context, not just
# the dish name — otherwise "I want to make butter chicken" only retrieves the
# ready-made jar and the model can't suggest real ingredients to buy.
_RECIPE_INTENT = re.compile(r"\b(make|cook|recipes?|recipies?|reciepes?|prepare|homemade|from scratch|ingredients?)\b", re.IGNORECASE)
_STAPLE_KEYWORDS = ["masala", "spice", "ghee", "butter", "cream", "yogurt", "paneer",
                    "onion", "tomato", "rice", "atta", "chicken", "dal", "oil", "garlic", "ginger"]


def _extract_keywords(query: str) -> list[str]:
    words = re.findall(r"\b\w+\b", query.lower())
    base = [w for w in words if w not in _STOPWORDS and len(w) > 2]
    expanded: set[str] = set(base)
    for w in base:
        if w in _SYNONYMS:
            for phrase in _SYNONYMS[w]:
                for token in re.findall(r"\b\w+\b", phrase.lower()):
                    if len(token) > 2:
                        expanded.add(token)
    if _RECIPE_INTENT.search(query):
        expanded.update(_STAPLE_KEYWORDS)
    return list(expanded)


def _normalize_title(title: str) -> str:
    return re.sub(r"\s+", " ", title.lower().strip())


def _rank_deals(rows: list, query: str) -> list:
    """Score deals against query. Returns top 20 relevant + 5 diversity."""
    keywords = _extract_keywords(query)
    cat_hints = {_CAT_ALIASES[kw] for kw in keywords if kw in _CAT_ALIASES}

    scored: list[tuple[int, object, object]] = []
    for deal, biz in rows:
        title = deal.title.lower()
        category = (deal.category or "").lower()
        store = (biz.name if biz else deal.store_name or "").lower()
        score = 0

        for kw in keywords:
            if kw in title:    score += 4
            if kw in category: score += 2
            if kw in store:    score += 1

        if category in cat_hints:
            score += 3

        if deal.expiry_date and deal.expiry_date < date.today():
            score -= 5

        scored.append((score, deal, biz))

    scored.sort(key=lambda x: x[0], reverse=True)

    relevant = [(d, b) for s, d, b in scored if s > 0][:20]
    if len(relevant) < 5:
        return [(d, b) for _, d, b in scored[:20]]

    filler = [(d, b) for s, d, b in scored if s == 0][:5]
    return relevant + filler


def _strip_markdown(text: str) -> str:
    """Remove any markdown that leaked into the spoken response."""
    text = re.sub(r"\*{1,3}(.*?)\*{1,3}", r"\1", text)
    text = re.sub(r"^#{1,6}\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"^[\-\*\•]\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"^\d+\.\s+", "", text, flags=re.MULTILINE)
    text = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def _extract_spoken_part(response: str) -> str:
    """Pull just the spoken text from a 3-part assistant response."""
    if "---ACTION---" in response:
        return response.split("---ACTION---")[0].strip()
    return response.strip()


async def _stream_response(message: str, system: str) -> AsyncIterator[str]:
    try:
        async with _claude.messages.stream(
            model="claude-haiku-4-5-20251001",
            max_tokens=400,
            system=system,
            messages=[{"role": "user", "content": message}],
        ) as stream:
            async for text in stream.text_stream:
                yield f"data: {json.dumps({'text': text})}\n\n"
        yield "data: [DONE]\n\n"
    except Exception as e:
        yield f"data: {json.dumps({'error': str(e)})}\n\n"
