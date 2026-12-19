"""Create the local DynamoDB tables in LocalStack (or another local DynamoDB endpoint).

Run after starting LocalStack:
    .venv\\Scripts\\python.exe infra\\localstack_init.py

Uses dummy local credentials only. No real AWS account is needed.
"""

from __future__ import annotations

import os

import boto3
from botocore.exceptions import ClientError

ENDPOINT = os.getenv("FG_DYNAMODB_ENDPOINT", "http://localhost:4566")
REGION = os.getenv("AWS_DEFAULT_REGION", "us-east-1")
STAGE = os.getenv("FG_STAGE", "dev")

client = boto3.client(
    "dynamodb",
    endpoint_url=ENDPOINT,
    region_name=REGION,
    aws_access_key_id=os.getenv("AWS_ACCESS_KEY_ID", "test"),
    aws_secret_access_key=os.getenv("AWS_SECRET_ACCESS_KEY", "test"),
)

TABLES = {
    f"frost-guardian-users-{STAGE}": {
        "KeySchema": [{"AttributeName": "pk", "KeyType": "HASH"}],
        "AttributeDefinitions": [{"AttributeName": "pk", "AttributeType": "S"}],
    },
    f"frost-guardian-fields-{STAGE}": {
        "KeySchema": [{"AttributeName": "field_id", "KeyType": "HASH"}],
        "AttributeDefinitions": [{"AttributeName": "field_id", "AttributeType": "S"}],
    },
    f"frost-guardian-state-{STAGE}": {
        "KeySchema": [
            {"AttributeName": "pk", "KeyType": "HASH"},
            {"AttributeName": "sk", "KeyType": "RANGE"},
        ],
        "AttributeDefinitions": [
            {"AttributeName": "pk", "AttributeType": "S"},
            {"AttributeName": "sk", "AttributeType": "S"},
        ],
    },
}


def create_tables() -> None:
    existing = set(client.list_tables().get("TableNames", []))
    for name, schema in TABLES.items():
        if name in existing:
            print(f"Table exists: {name}")
            continue
        try:
            client.create_table(
                TableName=name,
                BillingMode="PAY_PER_REQUEST",
                **schema,
            )
            print(f"Created table: {name}")
        except ClientError as exc:
            if exc.response.get("Error", {}).get("Code") == "ResourceInUseException":
                print(f"Table exists: {name}")
            else:
                raise


if __name__ == "__main__":
    create_tables()
