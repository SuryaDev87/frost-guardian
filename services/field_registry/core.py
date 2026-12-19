"""Field registry: stores the fields people register (crop, location, who to notify).

Two interchangeable stores behind the same interface (create / get / list / update):
  * JsonFileStore  - a local JSON file, used on your laptop (default)
  * DynamoDBStore  - Amazon DynamoDB (local via LocalStack or AWS) when FG_FIELDS_TABLE is set
"""

from __future__ import annotations

import json
import os
import re
import threading
import uuid
from decimal import Decimal
from pathlib import Path

REQUIRED = ("child_name", "parent_name", "crop", "stage", "lat", "lon")
OPTIONAL = (
    "name",
    "location_name",
    "parent_chat_id",
    "child_chat_id",
    "contact_phone",
    "child_phone",
    "whatsapp_consent",
    "language",
)
EDITABLE = REQUIRED + OPTIONAL
# Keep in sync with services/risk_engine/data/crop_rules.json and the frontend.
CROP_STAGES = {
    "mustard": ("seedling", "flowering", "pod_filling"),
    "potato": ("vegetative", "tuber_bulking"),
    "wheat": ("tillering", "flowering", "grain_filling"),
    "tomato": ("seedling", "flowering", "fruiting"),
    "peas": ("seedling", "flowering", "pod_filling"),
    "chickpea": ("seedling", "flowering", "pod_filling"),
    "barley": ("tillering", "flowering", "grain_filling"),
    "lentil": ("seedling", "flowering", "pod_filling"),
    "onion": ("seedling", "vegetative", "bulb_development"),
}
_SAFE_ID = re.compile(r"[A-Za-z0-9_-]{1,64}")
_PHONE = re.compile(r"\+?[0-9][0-9\s-]{5,18}")
SUPPORTED_LANGUAGES = ("en", "hi", "te", "ta", "kn", "ml", "bn", "mr", "gu", "or", "pa")


class ValidationError(ValueError):
    """Raised when a field payload is incomplete or invalid."""


def local_dir() -> Path:
    return Path(os.getenv("FG_LOCAL_DIR", ".local"))


def _clean_optional(data: dict) -> dict:
    cleaned = {}
    if data.get("name"):
        name = str(data["name"]).strip()
        if not name or len(name) > 100:
            raise ValidationError("name must be 1..100 characters")
        cleaned["name"] = name
    if data.get("location_name"):
        place = str(data["location_name"]).strip()
        if len(place) > 120:
            raise ValidationError("location_name must be at most 120 characters")
        cleaned["location_name"] = place
    for key in ("parent_chat_id", "child_chat_id"):
        if data.get(key):
            value = str(data[key]).strip()
            if len(value) > 64:
                raise ValidationError(f"{key} must be at most 64 characters")
            cleaned[key] = value
    for key in ("contact_phone", "child_phone"):
        if data.get(key):
            phone = str(data[key]).strip()
            digits = re.sub(r"[\s-]", "", phone)
            if not _PHONE.fullmatch(phone) or not 7 <= len(digits.lstrip("+")) <= 15:
                raise ValidationError(f"{key} must be 7 to 15 digits, with optional +")
            cleaned[key] = phone
    if "whatsapp_consent" in data and data["whatsapp_consent"] is not None:
        consent = data["whatsapp_consent"]
        if not isinstance(consent, bool):
            raise ValidationError("whatsapp_consent must be true or false")
        cleaned["whatsapp_consent"] = consent
    return cleaned


def validate_field(data: dict) -> dict:
    if not isinstance(data, dict):
        raise ValidationError("field must be a JSON object")
    missing = [key for key in REQUIRED if data.get(key) in (None, "")]
    if missing:
        raise ValidationError(f"missing required fields: {', '.join(missing)}")
    try:
        lat, lon = float(data["lat"]), float(data["lon"])
    except (TypeError, ValueError) as exc:
        raise ValidationError("lat and lon must be numbers") from exc
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        raise ValidationError("lat must be within -90..90 and lon within -180..180")
    cleaned = {
        key: str(data[key]).strip() for key in ("child_name", "parent_name", "crop", "stage")
    }
    if any(not cleaned[key] for key in ("child_name", "parent_name")):
        raise ValidationError("child_name and parent_name must not be blank")
    if len(cleaned["child_name"]) > 100 or len(cleaned["parent_name"]) > 100:
        raise ValidationError("names must be at most 100 characters")
    cleaned["crop"], cleaned["stage"] = cleaned["crop"].lower(), cleaned["stage"].lower()
    if cleaned["crop"] not in CROP_STAGES:
        raise ValidationError(f"unknown crop '{cleaned['crop']}', known: {sorted(CROP_STAGES)}")
    if cleaned["stage"] not in CROP_STAGES[cleaned["crop"]]:
        raise ValidationError(
            f"unknown stage '{cleaned['stage']}' for {cleaned['crop']}, "
            f"known: {list(CROP_STAGES[cleaned['crop']])}"
        )
    language = str(data.get("language") or "hi").strip().lower()
    if language not in SUPPORTED_LANGUAGES:
        raise ValidationError(f"language must be one of: {', '.join(SUPPORTED_LANGUAGES)}")
    cleaned.update(lat=lat, lon=lon, language=language)
    cleaned.update(_clean_optional(data))
    return cleaned


def update_field(existing: dict, patch: dict) -> dict:
    """Apply a partial update to an existing field, then validate the full result."""
    if not isinstance(patch, dict):
        raise ValidationError("update body must be a JSON object")
    unknown = [key for key in patch if key not in EDITABLE]
    if unknown:
        raise ValidationError(f"unknown fields: {', '.join(sorted(unknown))}")
    if not patch:
        raise ValidationError("no editable fields supplied")
    merged = {key: existing.get(key) for key in EDITABLE if existing.get(key) is not None}
    for key, value in patch.items():
        if key in OPTIONAL and value in (None, ""):
            merged.pop(key, None)
        elif key == "whatsapp_consent" and value is False:
            merged[key] = False
        else:
            merged[key] = value
    updated = {**validate_field(merged), "field_id": existing["field_id"]}
    if existing.get("owner_id") is not None:
        updated["owner_id"] = existing["owner_id"]
    return updated


def _safe_field_id(field_id: str) -> bool:
    return bool(_SAFE_ID.fullmatch(field_id or ""))


class JsonFileStore:
    def __init__(self, path: Path | None = None):
        self.path = path or local_dir() / "fields.json"
        self._lock = threading.RLock()

    def _read(self) -> dict:
        if not self.path.exists():
            return {}
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            raise ValidationError("field store file is unreadable") from exc
        return data if isinstance(data, dict) else {}

    def _write(self, fields: dict) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_name(self.path.name + ".tmp")
        tmp.write_text(json.dumps(fields, indent=2, ensure_ascii=False), encoding="utf-8")
        os.replace(tmp, self.path)

    def create(self, data: dict, owner_id: str | None = None) -> dict:
        field = {"field_id": uuid.uuid4().hex[:8], **validate_field(data)}
        if owner_id is not None:
            if not _safe_field_id(owner_id):
                raise ValidationError("invalid owner_id")
            field["owner_id"] = owner_id
        with self._lock:
            fields = self._read()
            fields[field["field_id"]] = field
            self._write(fields)
        return field

    def get(self, field_id: str, owner_id: str | None = None) -> dict | None:
        if not _safe_field_id(field_id):
            return None
        with self._lock:
            field = self._read().get(field_id)
        if owner_id is not None and field and field.get("owner_id") != owner_id:
            return None
        return field

    def list(self, owner_id: str | None = None) -> list[dict]:
        with self._lock:
            fields = list(self._read().values())
        if owner_id is not None:
            fields = [field for field in fields if field.get("owner_id") == owner_id]
        return fields

    def update(self, field_id: str, data: dict, owner_id: str | None = None) -> dict | None:
        if not _safe_field_id(field_id):
            return None
        with self._lock:
            fields = self._read()
            existing = fields.get(field_id)
            if existing is None or (owner_id is not None and existing.get("owner_id") != owner_id):
                return None
            if owner_id is not None and existing.get("owner_id") != owner_id:
                return None
            updated = update_field(existing, data)
            fields[field_id] = updated
            self._write(fields)
            return updated

    def delete(self, field_id: str, owner_id: str | None = None) -> bool:
        if not _safe_field_id(field_id):
            return False
        with self._lock:
            fields = self._read()
            existing = fields.get(field_id)
            if existing is None or (owner_id is not None and existing.get("owner_id") != owner_id):
                return False
            del fields[field_id]
            self._write(fields)
            return True


def _dynamodb_resource():
    import boto3  # imported lazily so local use needs no AWS packages

    kwargs = {}
    endpoint = (
        os.getenv("FG_DYNAMODB_ENDPOINT")
        or os.getenv("AWS_ENDPOINT_URL_DYNAMODB")
        or os.getenv("AWS_ENDPOINT_URL")
    )
    if endpoint:
        # LocalStack / local DynamoDB: no real AWS account or credentials are needed.
        kwargs["endpoint_url"] = endpoint
        kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION") or "us-east-1"
        kwargs["aws_access_key_id"] = os.getenv("AWS_ACCESS_KEY_ID") or "test"
        kwargs["aws_secret_access_key"] = os.getenv("AWS_SECRET_ACCESS_KEY") or "test"
    elif os.getenv("AWS_DEFAULT_REGION"):
        kwargs["region_name"] = os.getenv("AWS_DEFAULT_REGION")
    return boto3.resource("dynamodb", **kwargs)


class DynamoDBStore:
    """DynamoDB store. Tested with a mocked table; LocalStack commands are in docs/setup.md."""

    def __init__(self, table_name: str | None = None, table=None):
        if table is not None:
            self.table = table
            return
        name = table_name or os.getenv("FG_FIELDS_TABLE")
        if not name:
            raise ValidationError("FG_FIELDS_TABLE is not set")
        self.table = _dynamodb_resource().Table(name)

    @staticmethod
    def _to_dynamo(field: dict) -> dict:
        return {k: Decimal(str(v)) if isinstance(v, float) else v for k, v in field.items()}

    @staticmethod
    def _from_dynamo(item: dict) -> dict:
        from decimal import Decimal as D

        return {k: float(v) if isinstance(v, D) else v for k, v in item.items()}

    def create(self, data: dict, owner_id: str | None = None) -> dict:
        field = {"field_id": uuid.uuid4().hex[:8], **validate_field(data)}
        if owner_id is not None:
            if not _safe_field_id(owner_id):
                raise ValidationError("invalid owner_id")
            field["owner_id"] = owner_id
        self.table.put_item(Item=self._to_dynamo(field))
        return field

    def get(self, field_id: str, owner_id: str | None = None) -> dict | None:
        if not _safe_field_id(field_id):
            return None
        item = self.table.get_item(Key={"field_id": field_id}).get("Item")
        field = self._from_dynamo(item) if item else None
        if owner_id is not None and field and field.get("owner_id") != owner_id:
            return None
        return field

    def list(self, owner_id: str | None = None) -> list[dict]:
        fields: list[dict] = []
        start_key = None
        while True:
            kwargs = {}
            if start_key:
                kwargs["ExclusiveStartKey"] = start_key
            page = self.table.scan(**kwargs)
            fields.extend(self._from_dynamo(i) for i in page.get("Items", []))
            start_key = page.get("LastEvaluatedKey")
            if not start_key:
                break
        if owner_id is not None:
            fields = [field for field in fields if field.get("owner_id") == owner_id]
        return fields

    def update(self, field_id: str, data: dict, owner_id: str | None = None) -> dict | None:
        if not _safe_field_id(field_id):
            return None
        existing = self.get(field_id, owner_id=owner_id)
        if existing is None:
            return None
        updated = update_field(existing, data)
        self.table.put_item(Item=self._to_dynamo(updated))
        return updated

    def delete(self, field_id: str, owner_id: str | None = None) -> bool:
        if not _safe_field_id(field_id):
            return False
        existing = self.get(field_id, owner_id=owner_id)
        if existing is None:
            return False
        self.table.delete_item(Key={"field_id": field_id})
        return True


def get_store():
    table = os.getenv("FG_FIELDS_TABLE")
    return DynamoDBStore(table) if table else JsonFileStore()
