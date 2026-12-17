"""Command line for Frost Guardian.  Run from the repo root:

python -m frost_agent.cli demo                 # whole flow, no AI model, no account
python -m frost_agent.cli demo --reply         # ...where the parent replies in time
python -m frost_agent.cli demo --scenario mild # a night with no frost
python -m frost_agent.cli agent FIELD_ID       # let the Strands agent handle a field
python -m frost_agent.cli reply FIELD_ID "ok"  # record a parent reply by hand
"""

from __future__ import annotations

import argparse
import json
import sys

from . import clients, pipeline

DEMO_FIELD = {
    "child_name": "Aarav",
    "parent_name": "Papa",
    "crop": "mustard",
    "stage": "flowering",
    "lat": 26.2183,
    "lon": 78.1828,
    "language": "hi",
}


def cmd_demo(args) -> int:
    field = clients.create_field(DEMO_FIELD)
    print(f"Registered demo field {field['field_id']} ({field['crop']}, {field['stage']})")
    summary = pipeline.run_check(
        field,
        scenario=args.scenario,
        simulate_reply="paani de diya" if args.reply else None,
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print("\nMessages are in .local/outbox/ (open them to see what Papa and Aarav receive).")
    return 0


def cmd_agent(args) -> int:
    from .agent import build_agent

    result = build_agent()(
        f"Check tonight's frost risk for field {args.field_id}"
        + (f" using the '{args.scenario}' demo scenario." if args.scenario else ".")
    )
    print(result)
    return 0


def cmd_reply(args) -> int:
    clients.record_reply(args.field_id, args.text)
    print(f"Recorded reply for {args.field_id}")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="frost_agent")
    sub = parser.add_subparsers(dest="command", required=True)

    demo = sub.add_parser("demo", help="run the full flow on a demo field")
    demo.add_argument("--scenario", choices=["frost", "mild"], default="frost")
    demo.add_argument("--reply", action="store_true", help="simulate the parent replying")
    demo.set_defaults(func=cmd_demo)

    agent = sub.add_parser("agent", help="run the Strands agent on a registered field")
    agent.add_argument("field_id")
    agent.add_argument("--scenario", choices=["frost", "mild"])
    agent.set_defaults(func=cmd_agent)

    reply = sub.add_parser("reply", help="record a reply from the parent")
    reply.add_argument("field_id")
    reply.add_argument("text")
    reply.set_defaults(func=cmd_reply)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
