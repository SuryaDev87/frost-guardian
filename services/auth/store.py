"""User storage backends for Frost Guardian authentication.

Two interchangeable implementations behind one interface:
  * LocalUserStore     - local JSON file in .local/users.json (default)
  * DynamoDBUserStore  - Amazon DynamoDB table (FG_USERS_TABLE) with atomic
                         uniqueness keys for email and mobile number.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path


class UserStoreError(Exception):
    """Raised when user storage fails or a uniqueness constraint is violated."""


class DuplicateEmailError(UserStoreError):
    """Raised when an email is already registered."""


class DuplicateMobileError(UserStoreError):
    """Raised when a mobile number is already registered."""


def _empty_db() -> dict:
    return {"users": {}, "by_email": {}, "by_mobile": {}}


def _dynamodb_resource():
    import boto3

    kwargs = {}
    endpoint = (
        os.getenv("FG_DYNAMODB_ENDPOINT")
        or os.getenv("AWS_ENDPOINT_URL_DYNAMODB")
        or os.getenv("AWS_ENDPOINT_URL")
    )
    if endpoint:
        kwargs["endpoint_url"] = endpoint
        kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION") or "us-east-1"
        kwargs["aws_access_key_id"] = os.getenv("AWS_ACCESS_KEY_ID") or "test"
        kwargs["aws_secret_access_key"] = os.getenv("AWS_SECRET_ACCESS_KEY") or "test"
    elif os.getenv("AWS_DEFAULT_REGION"):
        kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION")
    return boto3.resource("dynamodb", **kwargs)


class LocalUserStore:
    """Thread-safe local JSON user store."""

    def __init__(self, path: Path | None = None):
        if path is None:
            local_dir = Path(os.getenv("FG_LOCAL_DIR", ".local"))
            path = local_dir / "users.json"
        self.path = path
        self._lock = threading.RLock()

    def _read(self) -> dict:
        if not self.path.exists():
            return _empty_db()
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise UserStoreError("user store file is unreadable") from exc
        if not isinstance(data, dict):
            return _empty_db()
        db = _empty_db()
        for key in db:
            if isinstance(data.get(key), dict):
                db[key] = data[key]
        return db

    def _write(self, db: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps(db, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    def create_user(self, record: dict) -> dict:
        with self._lock:
            db = self._read()
            email = record["email"]
            mobile_key = record["mobile_key"]
            if email in db["by_email"]:
                raise DuplicateEmailError("an account with this email already exists")
            if mobile_key in db["by_mobile"]:
                raise DuplicateMobileError("an account with this mobile number already exists")
            db["users"][record["user_id"]] = record
            db["by_email"][email] = record["user_id"]
            db["by_mobile"][mobile_key] = record["user_id"]
            self._write(db)
            return record

    def get_by_id(self, user_id: str) -> dict | None:
        with self._lock:
            return self._read()["users"].get(user_id)

    def get_by_email(self, email: str) -> dict | None:
        with self._lock:
            db = self._read()
            uid = db["by_email"].get(email)
            return db["users"].get(uid) if uid else None

    def get_by_mobile(self, mobile_key: str) -> dict | None:
        with self._lock:
            db = self._read()
            uid = db["by_mobile"].get(mobile_key)
            return db["users"].get(uid) if uid else None

    def find_by_name(self, name_lower: str) -> list[dict]:
        with self._lock:
            return [u for u in self._read()["users"].values() if u.get("name_lower") == name_lower]

    def update_user(self, record: dict) -> dict:
        with self._lock:
            db = self._read()
            if record["user_id"] not in db["users"]:
                raise UserStoreError("user not found")
            db["users"][record["user_id"]] = record
            self._write(db)
            return record

    def delete_user(self, user_id: str) -> dict | None:
        with self._lock:
            db = self._read()
            record = db["users"].pop(user_id, None)
            if not record:
                return None
            if db["by_email"].get(record.get("email")) == user_id:
                db["by_email"].pop(record.get("email"), None)
            if db["by_mobile"].get(record.get("mobile_key")) == user_id:
                db["by_mobile"].pop(record.get("mobile_key"), None)
            self._write(db)
            return record


class DynamoDBUserStore:
    """DynamoDB user store using single-table lookup items (pk HASH key)."""

    def __init__(self, table_name: str | None = None, table=None):
        if table is not None:
            self.table = table
            return
        name = table_name or os.getenv("FG_USERS_TABLE")
        if not name:
            raise UserStoreError("FG_USERS_TABLE is not set")
        self.table = _dynamodb_resource().Table(name)

    @staticmethod
    def _is_conditional_failure(exc: Exception) -> bool:
        response = getattr(exc, "response", None)
        if isinstance(response, dict):
            code = response.get("Error", {}).get("Code")
            if code == "ConditionalCheckFailedException":
                return True
        return exc.__class__.__name__ == "ConditionalCheckFailedException"

    def create_user(self, record: dict) -> dict:
        email_pk = f"EMAIL#{record['email']}"
        mobile_pk = f"MOBILE#{record['mobile_key']}"
        user_pk = f"USER#{record['user_id']}"

        try:
            self.table.put_item(
                Item={
                    "pk": email_pk,
                    "item_type": "email_index",
                    "user_id": record["user_id"],
                },
                ConditionExpression="attribute_not_exists(pk)",
            )
        except Exception as exc:
            if self._is_conditional_failure(exc):
                raise DuplicateEmailError("an account with this email already exists") from exc
            raise

        try:
            self.table.put_item(
                Item={
                    "pk": mobile_pk,
                    "item_type": "mobile_index",
                    "user_id": record["user_id"],
                },
                ConditionExpression="attribute_not_exists(pk)",
            )
        except Exception as exc:
            # Clean up the reserved email key before surfacing conflict.
            self.table.delete_item(Key={"pk": email_pk})
            if self._is_conditional_failure(exc):
                raise DuplicateMobileError(
                    "an account with this mobile number already exists"
                ) from exc
            raise

        try:
            self.table.put_item(
                Item={"pk": user_pk, "item_type": "user", **record},
                ConditionExpression="attribute_not_exists(pk)",
            )
        except Exception:
            self.table.delete_item(Key={"pk": email_pk})
            self.table.delete_item(Key={"pk": mobile_pk})
            raise
        return record

    @staticmethod
    def _strip_pk(item: dict | None) -> dict | None:
        if not item:
            return None
        return {k: v for k, v in item.items() if k not in ("pk", "item_type")}

    def get_by_id(self, user_id: str) -> dict | None:
        item = self.table.get_item(Key={"pk": f"USER#{user_id}"}).get("Item")
        return self._strip_pk(item)

    def get_by_email(self, email: str) -> dict | None:
        idx = self.table.get_item(Key={"pk": f"EMAIL#{email}"}).get("Item")
        if not idx or not idx.get("user_id"):
            return None
        return self.get_by_id(idx["user_id"])

    def get_by_mobile(self, mobile_key: str) -> dict | None:
        idx = self.table.get_item(Key={"pk": f"MOBILE#{mobile_key}"}).get("Item")
        if not idx or not idx.get("user_id"):
            return None
        return self.get_by_id(idx["user_id"])

    def find_by_name(self, name_lower: str) -> list[dict]:
        matches: list[dict] = []
        start_key = None
        while True:
            kwargs = {
                "FilterExpression": "#t = :user_type AND #nl = :name_val",
                "ExpressionAttributeNames": {"#t": "item_type", "#nl": "name_lower"},
                "ExpressionAttributeValues": {":user_type": "user", ":name_val": name_lower},
            }
            if start_key:
                kwargs["ExclusiveStartKey"] = start_key
            page = self.table.scan(**kwargs)
            for item in page.get("Items", []):
                if item.get("item_type") == "user" and item.get("name_lower") == name_lower:
                    stripped = self._strip_pk(item)
                    if stripped:
                        matches.append(stripped)
            start_key = page.get("LastEvaluatedKey")
            if not start_key:
                break
        return matches

    def update_user(self, record: dict) -> dict:
        self.table.put_item(Item={"pk": f"USER#{record['user_id']}", "item_type": "user", **record})
        return record

    def delete_user(self, user_id: str) -> dict | None:
        existing = self.get_by_id(user_id)
        if not existing:
            return None
        self.table.delete_item(Key={"pk": f"USER#{user_id}"})
        if existing.get("email"):
            self.table.delete_item(Key={"pk": f"EMAIL#{existing['email']}"})
        if existing.get("mobile_key"):
            self.table.delete_item(Key={"pk": f"MOBILE#{existing['mobile_key']}"})
        return existing


def get_user_store():
    table = os.getenv("FG_USERS_TABLE")
    return DynamoDBUserStore(table) if table else LocalUserStore()
