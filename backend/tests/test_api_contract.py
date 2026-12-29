"""The promise to other apps: the stable API (app/api/contract.py) stays compatible with the baseline.

The baseline tests/fixtures/openapi-0.14.json is written with scripts/openapi_stable.py. It may be
rewritten until 0.14.0, the first release with it, is published; from then on it stays. If this test fails,
the change breaks a start page, a script or a home automation: make it additive instead (a new
optional field, a new operation).
"""

import copy
import json
import re
import unittest
from pathlib import Path

from app.api.contract import (
    INTERNAL_NOTE,
    KEY_READABLE_INTERNAL,
    STABILITY_KEY,
    STABLE_ROUTES,
    breaking_changes,
    stable_schema,
)
from app.main import app
from app.services.token_service import TOKEN_ROUTES

BASELINE = Path(__file__).parent / "fixtures" / "openapi-0.14.json"
ROOT = Path(__file__).resolve().parents[2]
TODAY = "/v1/groups/{group_id}/today"


def documented_error_codes() -> set[str]:
    text = (ROOT / "docs" / "api.md").read_text(encoding="utf-8")
    section = text.split("\n## Errors", 1)[1].split("\n## ", 1)[0]
    codes: set[str] = set()
    for line in section.splitlines():
        if line.startswith("| ") and not line.startswith("| Status"):
            codes |= set(re.findall(r"`([a-z_]+)`", line.split("|")[2]))
    return codes


def current() -> dict:
    return stable_schema(app.openapi())


class ApiContractTest(unittest.TestCase):
    def test_the_stable_api_is_compatible_with_the_baseline(self):
        baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
        self.assertEqual(breaking_changes(baseline, current()), [])

    def test_every_operation_is_marked_stable_or_internal(self):
        stable = set()
        for path, operations in app.openapi()["paths"].items():
            for method, operation in operations.items():
                marker = operation[STABILITY_KEY]
                self.assertIn(marker, ("stable", "internal"), (method, path))
                if marker == "stable":
                    stable.add((method.upper(), path))
                else:
                    self.assertIn(INTERNAL_NOTE, operation["description"], (method, path))
        self.assertEqual(stable, set(STABLE_ROUTES))

    def test_a_key_reaches_only_stable_routes_and_what_a_connection_uses(self):
        self.assertEqual(set(TOKEN_ROUTES) - KEY_READABLE_INTERNAL, STABLE_ROUTES - {("GET", "/health")})
        # The household's overview uses these once it is connected (connect_service), no other key does
        self.assertEqual(
            {scope for route, scope in TOKEN_ROUTES.items() if route in KEY_READABLE_INTERNAL},
            {"drive", "invite", "any"},
        )

    def test_the_stable_schema_has_only_stable_operations_and_their_components(self):
        schema = current()
        operations = {(method.upper(), path) for path, ops in schema["paths"].items() for method in ops}
        self.assertEqual(operations, set(STABLE_ROUTES))
        components = schema["components"]["schemas"]
        self.assertIn("Today", components)
        self.assertNotIn("BalanceRead", components)


class ErrorCodesTest(unittest.TestCase):
    def test_every_documented_code_is_still_raised(self):
        codes = documented_error_codes()
        self.assertGreaterEqual(len(codes), 5)
        source = "\n".join(path.read_text(encoding="utf-8") for path in (ROOT / "backend" / "app").rglob("*.py"))
        missing = {code for code in codes if f'"{code}"' not in source}
        self.assertEqual(missing, set())


class BreakingChangesTest(unittest.TestCase):
    """The checker itself: breaks are found, additions are not."""

    def setUp(self):
        self.base = current()

    def changed(self, mutate) -> list[str]:
        schema = copy.deepcopy(self.base)
        mutate(schema)
        return breaking_changes(self.base, schema)

    def components(self, schema: dict) -> dict:
        return schema["components"]["schemas"]

    def test_no_change_no_problem(self):
        self.assertEqual(breaking_changes(self.base, copy.deepcopy(self.base)), [])

    def test_additions_are_allowed(self):
        def add(schema):
            today = self.components(schema)["Today"]
            today["properties"]["fuel_low"] = {"type": "boolean"}
            today["required"].append("fuel_low")
            schema["paths"]["/v1/groups/{group_id}/week"] = {"get": {"responses": {"200": {}}}}

        self.assertEqual(self.changed(add), [])

    def test_removed_operation(self):
        self.assertIn(f"GET {TODAY}: removed", self.changed(lambda s: s["paths"][TODAY].pop("get")))

    def test_removed_nested_field(self):
        def remove(schema):
            self.components(schema)["TodayReservation"]["properties"].pop("mine")

        self.assertTrue(any("reservations[].mine: removed" in p for p in self.changed(remove)))

    def test_response_field_becomes_nullable(self):
        def nullable(schema):
            props = self.components(schema)["TodayTrip"]["properties"]
            props["car"] = {"anyOf": [props["car"], {"type": "null"}]}

        self.assertTrue(any("car: can now be null" in p for p in self.changed(nullable)))

    def test_other_key_scope(self):
        def scope(schema):
            schema["paths"][TODAY]["get"]["security"] = [{"session": []}, {"apiKey": ["write"]}]

        self.assertTrue(any(p.startswith(f"GET {TODAY}: security") for p in self.changed(scope)))


if __name__ == "__main__":
    unittest.main()
