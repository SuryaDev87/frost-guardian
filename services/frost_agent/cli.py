"""Command line for Frost Guardian.  Run from the repo root:

python -m frost_agent.cli demo                 # whole flow, no AI model, no account
python -m frost_agent.cli demo --reply         # ...where the parent replies in time
python -m frost_agent.cli demo --scenario mild # a night with no frost
python -m frost_agent.cli agent FIELD_ID       # let the Strands agent handle a field
python -m frost_agent.cli reply FIELD_ID "ok"  # record a parent reply by hand
python -m frost_agent.cli schedule --once     # nightly loop for every registered field
python -m frost_agent.cli reminders           # process due field reminders now
"""

from __future__ import annotations

import argparse
import json
import sys

from . import clients, pipeline, reminders, scheduler
from .env import load_env_file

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

    # callback_handler=None stops Strands from streaming output; we print the result once.
    result = build_agent(callback_handler=None)(
        f"Check tonight's frost risk for field {args.field_id}"
        + (f" using the '{args.scenario}' demo scenario." if args.scenario else ".")
    )
    print(result)
    return 0


def cmd_reply(args) -> int:
    clients.record_reply(args.field_id, args.text)
    print(f"Recorded reply for {args.field_id}")
    return 0


def cmd_schedule(args) -> int:
    scheduler.run_nightly(
        evening=args.evening,
        recheck=args.recheck,
        scenario=args.scenario,
        wait_seconds=args.wait_minutes * 60,
        once=args.once,
    )
    return 0


def cmd_reminders(args) -> int:
    load_env_file()
    events = reminders.process_due_reminders(scenario=args.scenario, force=args.force)
    print(json.dumps({"events": events, "count": len(events)}, indent=2, ensure_ascii=False))
    return 0


def _non_negative_int(value: str) -> int:
    try:
        number = int(value)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("wait minutes must be a whole number") from exc
    if number < 0:
        raise argparse.ArgumentTypeError("wait minutes must be 0 or more")
    return number


def main(argv=None) -> int:
    load_env_file()
    parser = argparse.ArgumentParser(prog="frost_agent")
    sub = parser.add_subparsers(dest="command", required=True)

    demo = sub.add_parser("demo", help="run the full flow on a demo field")
    demo.add_argument("--scenario", choices=["frost", "mild", "borderline"], default="frost")
    demo.add_argument("--reply", action="store_true", help="simulate the parent replying")
    demo.set_defaults(func=cmd_demo)

    agent = sub.add_parser("agent", help="run the Strands agent on a registered field")
    agent.add_argument("field_id")
    agent.add_argument("--scenario", choices=["frost", "mild", "borderline"])
    agent.set_defaults(func=cmd_agent)

    reply = sub.add_parser("reply", help="record a reply from the parent")
    reply.add_argument("field_id")
    reply.add_argument("text")
    reply.set_defaults(func=cmd_reply)

    schedule = sub.add_parser("schedule", help="run the nightly loop for all fields")
    schedule.add_argument("--evening", default="17:00", help="evening check time (HH:MM)")
    schedule.add_argument("--recheck", default="22:00", help="recheck time (HH:MM)")
    schedule.add_argument("--scenario", choices=["frost", "mild", "borderline"])
    schedule.add_argument(
        "--wait-minutes", type=_non_negative_int, default=45, help="reply wait per alert"
    )
    schedule.add_argument(
        "--once", action="store_true", help="run evening and recheck now, with no waiting"
    )
    schedule.set_defaults(func=cmd_schedule)

    remind = sub.add_parser("reminders", help="process reminders that are due now")
    remind.add_argument(
        "--scenario",
        choices=["frost", "mild", "borderline"],
        help="optional demo weather for local testing (default: live forecast)",
    )
    remind.add_argument(
        "--force",
        action="store_true",
        help="local testing only: run active reminders even if they are not due yet",
    )
    remind.set_defaults(func=cmd_reminders)

    args = parser.parse_args(argv)
    return args.func(args)


if __name__ == "__main__":
    sys.exit(main())
