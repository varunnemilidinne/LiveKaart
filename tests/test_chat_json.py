"""The AI search reply must parse even when the model writes prose around the JSON."""
import pytest

from backend.routers.chat import _load_answer_json

ANSWER = '{"message": "Butter chicken is creamy.", "deals": [{"title": "Salted Butter", "price": "$5.99", "store": "Shree-G Grocer", "category": "Dairy"}], "action": {"type": "none"}}'


def test_plain_json():
    assert _load_answer_json(ANSWER)["deals"][0]["title"] == "Salted Butter"


def test_prose_then_fenced_json():
    # what the recipe screenshot showed: a recipe paragraph, then a ```json block
    raw = "Butter chicken is creamy, tangy... Here's what you can grab locally to make it: ```json\n" + ANSWER + "\n```"
    parsed = _load_answer_json(raw)
    assert parsed["message"] == "Butter chicken is creamy."
    assert parsed["action"] == {"type": "none"}


def test_prose_then_bare_json():
    parsed = _load_answer_json("Sure! " + ANSWER + " Enjoy.")
    assert parsed["deals"][0]["store"] == "Shree-G Grocer"


def test_deal_list_still_works():
    assert _load_answer_json('[{"title": "Rice", "price": "$9.99"}]')[0]["title"] == "Rice"


def test_no_json_raises():
    with pytest.raises(ValueError):
        _load_answer_json("Sorry, something went wrong.")


@pytest.mark.parametrize("q", ["whats the butter chicken recipie", "butter chicken recipe", "how do I make butter chicken"])
def test_recipe_questions_search_ingredients(q):
    from backend.routers.chat import _extract_keywords
    words = set(_extract_keywords(q))
    assert {"yogurt", "cream", "tomato", "onion", "garlic", "ginger", "masala"} <= words


def test_recipe_box_is_cleaned():
    from backend.routers.chat import _clean_recipe
    r = _clean_recipe({"prep": "30 min", "cook": 30, "serves": "4", "extra": "x",
                       "ingredients": ["500 g chicken", "butter $5.99", 7, " 1 cup cream "]})
    assert r == {"prep": "30 min", "cook": "30", "serves": "4", "ingredients": ["500 g chicken", "1 cup cream"]}
    assert _clean_recipe({"prep": "10 min"}) is None
    assert _clean_recipe("not a recipe") is None


def test_recipe_cards_keep_the_cheapest_per_product():
    from backend.routers.chat import _cheapest_per_product
    deals = [{"title": "Garam Masala", "price": "$3.99", "store": "A"},
             {"title": "Salted Butter", "price": "$4.49", "store": "B"},
             {"title": "garam  masala", "price": "$4.49", "store": "C"},
             {"title": "Garam Masala", "price": "$8.99", "store": "D"}]
    assert [(d["title"], d["store"]) for d in _cheapest_per_product(deals)] == [("Garam Masala", "A"), ("Salted Butter", "B")]
