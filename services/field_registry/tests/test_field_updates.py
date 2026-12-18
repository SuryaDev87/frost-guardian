import json
from decimal import Decimal

import pytest
from field_registry import core, handler

VALID = {
    "name": "Papa's mustard field",
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "Mustard",
    "stage": "Flowering",
    "lat": "26.2183",
    "lon": 78.1828,
    "contact_phone": "+91 90000 00000",
}


class FakeTable:
    def __init__(self):
        self.items = {}

    def put_item(self, Item):
        self.items[Item["field_id"]] = dict(Item)

    def get_item(self, Key):
        item = self.items.get(Key["field_id"])
        return {"Item": dict(item)} if item else {}

    def scan(self):
        return {"Items": [dict(item) for item in self.items.values()]}

    def delete_item(self, Key):
        self.items.pop(Key["field_id"], None)


def test_create_validates_and_stores_name_and_phone(tmp_path):
    store = core.JsonFileStore(tmp_path / "fields.json")
    field = store.create(VALID)
    assert field["name"] == "Papa's mustard field"
    assert field["contact_phone"] == "+91 90000 00000"
    assert field["lat"] == 26.2183


@pytest.mark.parametrize(
    "override",
    [
        {"crop": "banana"},
        {"crop": "mustard", "stage": "harvest"},
        {"contact_phone": "abc"},
        {"contact_phone": "123"},
        {"language": "fr"},
        {"lat": 100},
    ],
)
def test_invalid_field_values_rejected(override):
    with pytest.raises(core.ValidationError):
        core.validate_field({**VALID, **override})


def test_update_field_and_handler_patch(tmp_path):
    store = core.JsonFileStore(tmp_path / "fields.json")
    created = store.create(VALID)
    updated = handler.lambda_handler(
        {
            "routeKey": "PATCH /fields/{field_id}",
            "pathParameters": {"field_id": created["field_id"]},
            "body": json.dumps({"name": "New name", "contact_phone": ""}),
        },
        store=store,
    )
    assert updated["statusCode"] == 200
    body = json.loads(updated["body"])
    assert body["name"] == "New name"
    assert "contact_phone" not in body
    assert body["field_id"] == created["field_id"]


def test_patch_rejects_unknown_or_invalid_fields(tmp_path):
    file_store = core.JsonFileStore(tmp_path / "fields.json")
    created = file_store.create(VALID)
    bad = handler.lambda_handler(
        {
            "routeKey": "PATCH /fields/{field_id}",
            "pathParameters": {"field_id": created["field_id"]},
            "body": json.dumps({"field_id": "hacked"}),
        },
        store=file_store,
    )
    assert bad["statusCode"] == 400
    missing = handler.lambda_handler(
        {
            "routeKey": "PATCH /fields/{field_id}",
            "pathParameters": {"field_id": "missing"},
            "body": json.dumps({"name": "x"}),
        },
        store=file_store,
    )
    assert missing["statusCode"] == 404


def test_dynamodb_store_create_get_update_list_with_mock_table():
    table = FakeTable()
    store = core.DynamoDBStore(table=table)
    created = store.create(VALID)
    assert isinstance(table.items[created["field_id"]]["lat"], Decimal)
    assert store.get(created["field_id"])["lat"] == 26.2183
    assert store.get("bad/id") is None
    updated = store.update(created["field_id"], {"contact_phone": "9876543210"})
    assert updated["contact_phone"] == "9876543210"
    assert store.list() == [updated]
    assert store.update("missing", {"name": "x"}) is None
    assert store.delete(created["field_id"]) is True
    assert store.get(created["field_id"]) is None
    assert store.delete(created["field_id"]) is False


def test_delete_field_handler(tmp_path):
    store = core.JsonFileStore(tmp_path / "fields.json")
    created = store.create(VALID)
    res = handler.lambda_handler(
        {
            "routeKey": "DELETE /fields/{field_id}",
            "pathParameters": {"field_id": created["field_id"]},
        },
        store=store,
    )
    assert res["statusCode"] == 200
    assert json.loads(res["body"]) == {"deleted": True, "field_id": created["field_id"]}
    assert store.get(created["field_id"]) is None

    missing = handler.lambda_handler(
        {
            "routeKey": "DELETE /fields/{field_id}",
            "pathParameters": {"field_id": created["field_id"]},
        },
        store=store,
    )
    assert missing["statusCode"] == 404
