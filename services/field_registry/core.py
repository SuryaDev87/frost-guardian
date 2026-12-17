"""Field registry: stores the fields people register (crop, location, who to notify).

Two interchangeable stores behind the same three methods (create / get / list):
  * JsonFileStore  - a local JSON file, used on your laptop (default)
  * DynamoDBStore  - Amazon DynamoDB, used when FG_FIELDS_TABLE is set (cloud)
"""

from __future__ import annotations

import json
import os
import uuid
from decimal import Decimal
from pathlib import Path

REQUIRED = ("child_name", "parent_name", "crop", "stage", "lat", "lon")
OPTIONAL = ("parent_chat_id", "child_chat_id", "language")


class ValidationError(ValueError):
    """Raised when a field payload is incomplete or invalid."""


def local_dir() -> Path:
    return Path(os.getenv("FG_LOCAL_DIR", ".local"))


def validate_field(data: dict) -> dict:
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
    cleaned["crop"], cleaned["stage"] = cleaned["crop"].lower(), cleaned["stage"].lower()
    cleaned.update(lat=lat, lon=lon, language=str(data.get("language") or "hi"))
    for key in ("parent_chat_id", "child_chat_id"):
        if data.get(key):
            cleaned[key] = str(data[key])
    return cleaned


class JsonFileStore:
    def __init__(self, path: Path | None = None):
        self.path = path or local_dir() / "fields.json"

    def _read(self) -> dict:
        if not self.path.exists():
            return {}
        return json.loads(self.path.read_text(encoding="utf-8"))

    def create(self, data: dict) -> dict:
        field = {"field_id": uuid.uuid4().hex[:8], **validate_field(data)}
        fields = self._read()
        fields[field["field_id"]] = field
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(fields, indent=2, ensure_ascii=False), encoding="utf-8")
        return field

    def get(self, field_id: str) -> dict | None:
        return self._read().get(field_id)

    def list(self) -> list[dict]:
        return list(self._read().values())


class DynamoDBStore:
    """Requires `pip install .[aws]`. Not yet exercised against real AWS - see README."""

    def __init__(self, table_name: str):
        import boto3  # imported lazily so local use needs no AWS packages

        self.table = boto3.resource("dynamodb").Table(table_name)

    @staticmethod
    def _to_dynamo(field: dict) -> dict:
        return {k: Decimal(str(v)) if isinstance(v, float) else v for k, v in field.items()}

    @staticmethod
    def _from_dynamo(item: dict) -> dict:
        return {k: float(v) if isinstance(v, Decimal) else v for k, v in item.items()}

    def create(self, data: dict) -> dict:
        field = {"field_id": uuid.uuid4().hex[:8], **validate_field(data)}
        self.table.put_item(Item=self._to_dynamo(field))
        return field

    def get(self, field_id: str) -> dict | None:
        item = self.table.get_item(Key={"field_id": field_id}).get("Item")
        return self._from_dynamo(item) if item else None

    def list(self) -> list[dict]:
        return [self._from_dynamo(i) for i in self.table.scan().get("Items", [])]


def get_store():
    table = os.getenv("FG_FIELDS_TABLE")
    return DynamoDBStore(table) if table else JsonFileStore()
