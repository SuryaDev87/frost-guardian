import json
import sys

import pytest
from auth import authorizer, core, handler
from auth.store import DynamoDBUserStore, LocalUserStore


class ConditionalFailure(Exception):
    def __init__(self):
        self.response = {"Error": {"Code": "ConditionalCheckFailedException"}}


class FakeUsersTable:
    def __init__(self):
        self.items = {}

    def put_item(self, Item, ConditionExpression=None):
        pk = Item["pk"]
        if ConditionExpression == "attribute_not_exists(pk)" and pk in self.items:
            raise ConditionalFailure()
        self.items[pk] = dict(Item)

    def get_item(self, Key):
        item = self.items.get(Key["pk"])
        return {"Item": dict(item)} if item else {}

    def delete_item(self, Key):
        self.items.pop(Key["pk"], None)

    def scan(self, **kwargs):
        return {"Items": [dict(v) for v in self.items.values()]}


@pytest.fixture(autouse=True)
def local_env(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_AUTH_SECRET", "unit-test-signing-secret-32-chars-minimum")
    monkeypatch.delenv("FG_USERS_TABLE", raising=False)
    return tmp_path


@pytest.mark.parametrize("use_ddb", [False, True])
def test_signup_and_login_by_email_mobile_and_name(use_ddb):
    store = DynamoDBUserStore(table=FakeUsersTable()) if use_ddb else LocalUserStore()
    signup_resp = handler.lambda_handler(
        {
            "routeKey": "POST /auth/signup",
            "body": json.dumps(
                {
                    "name": "Aarav Verma",
                    "email": "Aarav@Example.com",
                    "mobile": "+91 98765-43210",
                    "password": "secret-pass",
                    "preferred_language": "hi",
                }
            ),
        },
        store=store,
    )
    assert signup_resp["statusCode"] == 201
    created = json.loads(signup_resp["body"])
    assert created["user"]["email"] == "aarav@example.com"
    assert created["token"].startswith("fg1.")

    for identifier in ("aarav@example.com", "+91 9876543210", "9876543210", "Aarav Verma"):
        login_resp = handler.lambda_handler(
            {
                "routeKey": "POST /auth/login",
                "body": json.dumps({"identifier": identifier, "password": "secret-pass"}),
            },
            store=store,
        )
        assert login_resp["statusCode"] == 200, identifier
        payload = json.loads(login_resp["body"])
        assert payload["user"]["user_id"] == created["user"]["user_id"]

    # Wrong password returns 401
    bad_pw = handler.lambda_handler(
        {
            "routeKey": "POST /auth/login",
            "body": json.dumps({"identifier": "9876543210", "password": "wrong"}),
        },
        store=store,
    )
    assert bad_pw["statusCode"] == 401

    # /auth/me + authorizer check
    auth_out = authorizer.lambda_handler(
        {"headers": {"Authorization": f"Bearer {created['token']}"}}
    )
    assert auth_out["isAuthorized"] is True
    me_resp = handler.lambda_handler(
        {
            "routeKey": "GET /auth/me",
            "headers": {"Authorization": f"Bearer {created['token']}"},
        },
        store=store,
    )
    assert me_resp["statusCode"] == 200
    assert json.loads(me_resp["body"])["user"]["name"] == "Aarav Verma"


def test_duplicate_email_or_mobile_conflicts():
    store = DynamoDBUserStore(table=FakeUsersTable())
    core.register_user(
        "Ramesh", "ramesh@example.com", "+91 90000 11111", "password123", store=store
    )

    with pytest.raises(core.AuthConflictError):
        core.register_user(
            "Other", "ramesh@example.com", "+91 90000 22222", "password123", store=store
        )

    with pytest.raises(core.AuthConflictError):
        core.register_user("Other", "other@example.com", "9000011111", "password123", store=store)


def test_ambiguous_name_requires_email_or_mobile():
    store = LocalUserStore()
    core.register_user("Suresh", "suresh1@example.com", "9111111111", "same-secret", store=store)
    core.register_user("Suresh", "suresh2@example.com", "9222222222", "same-secret", store=store)

    with pytest.raises(core.AuthConflictError, match="email or mobile"):
        core.authenticate("Suresh", "same-secret", store=store)


def test_short_configured_auth_secret_is_rejected(monkeypatch):
    monkeypatch.setenv("FG_AUTH_SECRET", "not-a-secure-secret")
    with pytest.raises(RuntimeError, match="at least 32 characters"):
        core.issue_token(
            {
                "user_id": "user123",
                "name": "Farmer",
                "email": "farmer@example.com",
                "mobile": "9876543210",
            }
        )


def test_local_api_enforces_user_isolation(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_REQUIRE_AUTH", "true")
    monkeypatch.delenv("FG_NOTIFY_CHANNEL", raising=False)
    sys.path.insert(0, "scripts")
    import local_api

    # Unauthenticated /fields fails with 401
    code, _ = local_api.dispatch("GET", "/fields", {}, b"")
    assert code == 401

    # Two independent users
    code1, u1 = local_api.dispatch(
        "POST",
        "/auth/signup",
        {},
        json.dumps(
            {
                "name": "Farmer One",
                "email": "one@example.com",
                "mobile": "9811111111",
                "password": "password1",
            }
        ).encode(),
    )
    code2, u2 = local_api.dispatch(
        "POST",
        "/auth/signup",
        {},
        json.dumps(
            {
                "name": "Farmer Two",
                "email": "two@example.com",
                "mobile": "9822222222",
                "password": "password2",
            }
        ).encode(),
    )
    assert code1 == 201 and code2 == 201
    h1 = {"Authorization": f"Bearer {u1['token']}"}
    h2 = {"Authorization": f"Bearer {u2['token']}"}

    code, f1 = local_api.dispatch(
        "POST",
        "/fields",
        {},
        json.dumps(
            {
                "name": "User1 Plot",
                "parent_name": "Papa1",
                "child_name": "Child1",
                "crop": "mustard",
                "stage": "flowering",
                "lat": 26.2,
                "lon": 78.1,
                "language": "te",
            }
        ).encode(),
        headers=h1,
    )
    assert code == 201

    # User 2 cannot list or fetch User 1's field
    c2_list, fields2 = local_api.dispatch("GET", "/fields", {}, b"", headers=h2)
    assert c2_list == 200 and fields2 == []
    c2_get, _ = local_api.dispatch("GET", f"/fields/{f1['field_id']}", {}, b"", headers=h2)
    assert c2_get == 404

    # Default notification channel creates in_app alert & user isolation on notifications
    local_api.dispatch(
        "POST",
        "/scheduled/run",
        {},
        json.dumps({"scenario": "frost"}).encode(),
    )
    _, notes1 = local_api.dispatch("GET", "/notifications", {}, b"", headers=h1)
    _, notes2 = local_api.dispatch("GET", "/notifications", {}, b"", headers=h2)
    assert notes1["count"] >= 1
    assert notes1["notifications"][0]["delivery_status"] == "in_app"
    assert notes2["count"] == 0

    # Deleting field cleans up its alerts/notifications
    del_code, _ = local_api.dispatch("DELETE", f"/fields/{f1['field_id']}", {}, b"", headers=h1)
    assert del_code == 200
    _, notes1_after = local_api.dispatch("GET", "/notifications", {}, b"", headers=h1)
    assert notes1_after["count"] == 0


def test_avatar_update_and_delete_account_cascade(tmp_path, monkeypatch):
    monkeypatch.setenv("FG_LOCAL_DIR", str(tmp_path))
    monkeypatch.setenv("FG_REQUIRE_AUTH", "true")
    monkeypatch.delenv("FG_NOTIFY_CHANNEL", raising=False)
    sys.path.insert(0, "scripts")
    import local_api

    code, signup = local_api.dispatch(
        "POST",
        "/auth/signup",
        {},
        json.dumps(
            {
                "name": "Meera",
                "email": "meera@example.com",
                "mobile": "9833333333",
                "password": "password1",
            }
        ).encode(),
    )
    assert code == 201
    headers = {"Authorization": f"Bearer {signup['token']}"}

    # Invalid avatar rejected with 400
    bad_code, _ = local_api.dispatch(
        "PATCH",
        "/auth/me",
        {},
        json.dumps({"avatar_url": "https://evil.example/a.png"}).encode(),
        headers=headers,
    )
    assert bad_code == 400

    # Valid base64 data URI saved and can be cleared
    sample_avatar = (
        "data:image/png;base64,"
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )
    ok_code, updated = local_api.dispatch(
        "PATCH",
        "/auth/me",
        {},
        json.dumps({"avatar_url": sample_avatar}).encode(),
        headers=headers,
    )
    assert ok_code == 200
    assert updated["user"]["avatar_url"] == sample_avatar

    clear_code, cleared = local_api.dispatch(
        "PATCH",
        "/auth/me",
        {},
        json.dumps({"avatar_url": None}).encode(),
        headers=headers,
    )
    assert clear_code == 200
    assert cleared["user"]["avatar_url"] is None

    # Create a field and a dev alert for this account
    f_code, field = local_api.dispatch(
        "POST",
        "/fields",
        {},
        json.dumps(
            {
                "name": "Meera Field",
                "parent_name": "Papa",
                "child_name": "Meera",
                "crop": "mustard",
                "stage": "flowering",
                "lat": 26.2,
                "lon": 78.1,
                "language": "hi",
            }
        ).encode(),
        headers=headers,
    )
    assert f_code == 201
    a_code, _ = local_api.dispatch(
        "POST",
        "/alerts/test",
        {},
        json.dumps({"field_id": field["field_id"]}).encode(),
        headers=headers,
    )
    assert a_code == 201

    # Delete account deletes user, token validity, fields, and alerts
    del_code, del_body = local_api.dispatch("DELETE", "/auth/me", {}, b"", headers=headers)
    assert del_code == 200
    assert del_body["deleted"] is True

    me_code, _ = local_api.dispatch("GET", "/auth/me", {}, b"", headers=headers)
    assert me_code == 404

    login_code, _ = local_api.dispatch(
        "POST",
        "/auth/login",
        {},
        json.dumps({"identifier": "meera@example.com", "password": "password1"}).encode(),
    )
    assert login_code == 401

    # Same email/mobile can be registered again cleanly with optional avatar_url
    re_code, re_body = local_api.dispatch(
        "POST",
        "/auth/signup/",
        {},
        json.dumps(
            {
                "name": "Meera Again",
                "email": "meera@example.com",
                "mobile": "9833333333",
                "password": "password1",
                "avatar_url": sample_avatar,
            }
        ).encode(),
    )
    assert re_code == 201
    assert re_body["user"]["avatar_url"] == sample_avatar

    # Trailing slash on /alerts/test/ works cleanly too
    re_headers = {"Authorization": f"Bearer {re_body['token']}"}
    ta_code, _ = local_api.dispatch("POST", "/alerts/test/", {}, b"{}", headers=re_headers)
    assert ta_code == 201
