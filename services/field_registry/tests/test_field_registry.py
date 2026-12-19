import json

import pytest
from field_registry import core, handler

VALID = {
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "Mustard",
    "stage": "Flowering",
    "lat": "26.2183",
    "lon": 78.1828,
}


@pytest.fixture
def store(tmp_path):
    return core.JsonFileStore(tmp_path / "fields.json")


def test_create_normalises_and_persists(store):
    field = store.create(VALID)
    assert field["crop"] == "mustard" and field["stage"] == "flowering"
    assert field["lat"] == 26.2183 and field["language"] == "hi"
    assert store.get(field["field_id"]) == field
    assert store.list() == [field]


def test_missing_required_fields_rejected():
    with pytest.raises(core.ValidationError, match="crop"):
        core.validate_field({k: v for k, v in VALID.items() if k != "crop"})


@pytest.mark.parametrize("lat,lon", [(120, 10), (10, 400), ("abc", 10)])
def test_bad_coordinates_rejected(lat, lon):
    with pytest.raises(core.ValidationError):
        core.validate_field({**VALID, "lat": lat, "lon": lon})


def test_handler_routes(store):
    created = handler.lambda_handler(
        {"routeKey": "POST /fields", "body": json.dumps(VALID)}, store=store
    )
    assert created["statusCode"] == 201
    field_id = json.loads(created["body"])["field_id"]

    fetched = handler.lambda_handler(
        {"routeKey": "GET /fields/{field_id}", "pathParameters": {"field_id": field_id}},
        store=store,
    )
    assert fetched["statusCode"] == 200

    missing = handler.lambda_handler(
        {"routeKey": "GET /fields/{field_id}", "pathParameters": {"field_id": "nope"}},
        store=store,
    )
    assert missing["statusCode"] == 404
    assert (
        handler.lambda_handler({"routeKey": "POST /fields", "body": "{}"}, store=store)[
            "statusCode"
        ]
        == 400
    )


def test_authenticated_field_owner_comes_from_authorizer_and_scopes_access(store):
    created = handler.lambda_handler(
        {
            "routeKey": "POST /fields",
            "body": json.dumps({**VALID, "owner_id": "u_attacker"}),
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=store,
    )
    field = json.loads(created["body"])
    assert store.get(field["field_id"])["owner_id"] == "u_owner1"
    assert "owner_id" not in field

    owner_fields = handler.lambda_handler(
        {
            "routeKey": "GET /fields",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_owner1"}}},
        },
        store=store,
    )
    other_fields = handler.lambda_handler(
        {
            "routeKey": "GET /fields",
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=store,
    )
    other_field = handler.lambda_handler(
        {
            "routeKey": "GET /fields/{field_id}",
            "pathParameters": {"field_id": field["field_id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=store,
    )
    other_update = handler.lambda_handler(
        {
            "routeKey": "PATCH /fields/{field_id}",
            "pathParameters": {"field_id": field["field_id"]},
            "body": json.dumps({"name": "Changed by another user"}),
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=store,
    )
    other_delete = handler.lambda_handler(
        {
            "routeKey": "DELETE /fields/{field_id}",
            "pathParameters": {"field_id": field["field_id"]},
            "requestContext": {"authorizer": {"lambda": {"user_id": "u_other"}}},
        },
        store=store,
    )
    assert len(json.loads(owner_fields["body"])) == 1
    assert json.loads(other_fields["body"]) == []
    assert other_field["statusCode"] == 404
    assert other_update["statusCode"] == 404
    assert other_delete["statusCode"] == 404
