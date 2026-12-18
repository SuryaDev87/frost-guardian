import json

import pytest
from field_registry import core, handler

BASE = {
    "name": "North field",
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "tomato",
    "stage": "fruiting",
    "lat": 26.2183,
    "lon": 78.1828,
}


def test_new_crop_and_optional_whatsapp_fields_are_stored(tmp_path):
    store = core.JsonFileStore(tmp_path / "fields.json")
    field = store.create(
        {
            **BASE,
            "location_name": "Gwalior, Madhya Pradesh",
            "contact_phone": "+91 90000 00000",
            "child_phone": "+91 90000 00001",
            "whatsapp_consent": True,
        }
    )
    assert field["crop"] == "tomato" and field["stage"] == "fruiting"
    assert field["location_name"] == "Gwalior, Madhya Pradesh"
    assert field["child_phone"] == "+91 90000 00001"
    assert field["whatsapp_consent"] is True
    assert store.get(field["field_id"]) == field


def test_consent_must_be_boolean_and_phone_validated():
    with pytest.raises(core.ValidationError):
        core.validate_field({**BASE, "whatsapp_consent": "yes"})
    with pytest.raises(core.ValidationError):
        core.validate_field({**BASE, "child_phone": "abc"})


def test_patch_can_clear_optional_values_and_toggle_consent(tmp_path):
    store = core.JsonFileStore(tmp_path / "fields.json")
    created = store.create({**BASE, "child_phone": "9876543210", "whatsapp_consent": True})
    res = handler.lambda_handler(
        {
            "routeKey": "PATCH /fields/{field_id}",
            "pathParameters": {"field_id": created["field_id"]},
            "body": json.dumps({"child_phone": "", "whatsapp_consent": False}),
        },
        store=store,
    )
    body = json.loads(res["body"])
    assert res["statusCode"] == 200
    assert "child_phone" not in body
    assert body["whatsapp_consent"] is False


def test_all_supported_crops_validate():
    samples = {
        "mustard": "flowering",
        "potato": "tuber_bulking",
        "wheat": "tillering",
        "tomato": "fruiting",
        "peas": "pod_filling",
        "chickpea": "flowering",
        "barley": "grain_filling",
        "lentil": "seedling",
        "onion": "bulb_development",
    }
    for crop, stage in samples.items():
        field = core.validate_field({**BASE, "crop": crop, "stage": stage})
        assert field["crop"] == crop
