"""Keys for other apps: read one group's day, and nothing else."""

import re
import unittest
from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app
from app.models.api_token import ApiToken
from app.services.auth_service import utcnow
from app.services.token_service import ANY_SCOPE, TOKEN_ROUTES, token_rate_limiter
from tests.support import PASSWORD
from tests.test_api import GroupSetupMixin


def code(response) -> str:
    return response.json()["detail"]["code"]


def all_routes() -> set[tuple[str, str]]:
    paths = app.openapi()["paths"]
    return {(method.upper(), path) for path, operations in paths.items() for method in operations}


class TokenTest(GroupSetupMixin, unittest.TestCase):
    def setUp(self):
        super().setUp()
        token_rate_limiter.reset()
        # Another app: no cookies, no CSRF header, no Origin
        self.other_app = TestClient(app)

    def make(self, client=None, group_id=None, **fields) -> dict:
        response = (client or self.alex).post(
            "/v1/account/tokens",
            json={"label": "Start page", "group_id": group_id or self.gid, "scopes": ["read"], **fields},
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def call(self, token: dict | str, method: str, path: str, **kwargs):
        raw = token if isinstance(token, str) else token["token"]
        return self.other_app.request(method, path, headers={"Authorization": f"Bearer {raw}"}, **kwargs)

    def test_the_key_is_shown_once_and_only_its_hash_is_kept(self):
        token = self.make()
        self.assertTrue(token["token"].startswith("ak_"))
        self.assertEqual((token["group_name"], token["scopes"]), ("Test group", ["read"]))
        listed = self.alex.get("/v1/account/tokens").json()
        self.assertEqual([item["id"] for item in listed], [token["id"]])
        self.assertNotIn("token", listed[0])
        with self.env.SessionLocal() as db:
            stored = db.get(ApiToken, token["id"])
            self.assertNotIn(token["token"], (stored.token_hash, stored.label, stored.scopes))

    def test_read_the_day_without_cookie_or_csrf(self):
        token = self.make()
        response = self.call(token, "GET", f"{self.base}/today")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["date"], "2026-11-24")
        used = self.alex.get("/v1/account/tokens").json()[0]
        self.assertIsNotNone(used["last_used_at"])

    def test_only_listed_routes_are_reachable_with_a_key(self):
        token = self.make()
        with self.env.SessionLocal() as db:
            # Only a connection gets these (tests/test_connect.py)
            db.get(ApiToken, token["id"]).scopes = "read,drive,invite"
            db.commit()
        values = {"group_id": self.gid}
        anonymous = self.env.client(None)
        for method, template in sorted(all_routes()):
            path = re.sub(r"\{(\w+)\}", lambda m: str(values.get(m.group(1), 1)), template)
            if TOKEN_ROUTES.get((method, template)) == ANY_SCOPE:
                # It would end the key; tests/test_connect.py does that
                continue
            body = {} if method in ("POST", "PUT", "PATCH") else None
            response = self.call(token, method, path, json=body)
            if (method, template) in TOKEN_ROUTES:
                self.assertNotIn(response.status_code, (401, 403), (method, template, response.text))
            elif anonymous.request(method, path, json=body).status_code == 401:
                # Everything else that needs an account stays closed, whatever it is
                self.assertEqual(response.status_code, 403, (method, template, response.text))
                self.assertEqual(code(response), "token_not_allowed", (method, template))

    def test_never_the_account_the_household_or_the_keys(self):
        token = self.make()
        for method, path in (
            ("GET", "/v1/auth/me"),
            ("DELETE", "/v1/account"),
            ("GET", "/v1/account/tokens"),
            ("POST", "/v1/account/tokens"),
            ("GET", "/v1/account/sessions"),
            ("GET", f"{self.base}"),
            ("GET", f"{self.base}/trips"),
            ("GET", f"{self.base}/balance"),
            ("GET", f"{self.base}/export.json"),
            ("POST", f"{self.base}/cars"),
            ("GET", "/v1/admin/users"),
        ):
            response = self.call(token, method, path, json={})
            self.assertEqual(response.status_code, 403, path)
            self.assertEqual(code(response), "token_not_allowed", path)

    def test_a_key_made_by_hand_only_reads(self):
        token = self.make()
        for method, path in (
            ("GET", f"{self.base}/drive"),
            ("GET", f"{self.base}/reservations"),
            ("POST", f"{self.base}/reservations"),
            ("PUT", f"{self.base}/reservations/1"),
            ("DELETE", f"{self.base}/reservations/1"),
            ("POST", f"{self.base}/trips"),
            ("POST", f"{self.base}/trips/1/finish"),
        ):
            refused = self.call(token, method, path, json={})
            self.assertEqual((refused.status_code, code(refused)), (403, "token_missing_scope"), path)
        body = {"label": "Start page", "group_id": self.gid, "scopes": ["drive"]}
        self.assertEqual(self.alex.post("/v1/account/tokens", json=body).status_code, 422)

    def test_a_key_reaches_only_its_household(self):
        other = self.alex.post("/v1/groups", json={"name": "Second group"}).json()
        token = self.make()
        refused = self.call(token, "GET", f"/v1/groups/{other['id']}/today")
        self.assertEqual((refused.status_code, code(refused)), (403, "token_other_group"))
        # Sam's group is not Alex's: no key for it
        foreign = self.sam.post("/v1/groups", json={"name": "Sam's group"}).json()
        response = self.alex.post(
            "/v1/account/tokens", json={"label": "x", "group_id": foreign["id"], "scopes": ["read"]}
        )
        self.assertEqual(response.status_code, 404)

    def test_leaving_the_household_ends_the_key(self):
        token = self.make(client=self.sam)
        self.assertEqual(self.call(token, "GET", f"{self.base}/today").status_code, 200)
        self.alex.patch(f"{self.base}/members/{self.sam_id}", json={"active": False})
        self.assertEqual(self.call(token, "GET", f"{self.base}/today").status_code, 404)

    def test_revoked_expired_unknown_and_deleted_keys_are_refused(self):
        revoked = self.make()
        self.assertEqual(self.alex.delete(f"/v1/account/tokens/{revoked['id']}").status_code, 204)
        self.assertEqual(self.alex.delete(f"/v1/account/tokens/{revoked['id']}").status_code, 204)
        expired = self.make(expires_in_days=30)
        with self.env.SessionLocal() as db:
            db.get(ApiToken, expired["id"]).expires_at = utcnow() - timedelta(seconds=1)
            db.commit()
        for token in (revoked, expired, "ak_not-a-key"):
            response = self.call(token, "GET", f"{self.base}/today")
            self.assertEqual((response.status_code, code(response)), (401, "token_invalid"))
            self.assertEqual(response.headers["WWW-Authenticate"], "Bearer")
        sams = self.make(client=self.sam)
        self.sam.request("DELETE", "/v1/account", json={"password": PASSWORD})
        self.assertEqual(self.call(sams, "GET", f"{self.base}/today").status_code, 401)
        failed = [e["event"] for e in self.alex.get("/v1/admin/security-log?failures=true").json()["events"]]
        self.assertIn("auth.token_failed", failed)
        own = [e["event"] for e in self.alex.get("/v1/account/security-log").json()["events"]]
        self.assertIn("token.created", own)
        self.assertIn("token.revoked", own)

    def test_the_session_wins_over_a_key_in_the_browser(self):
        token = self.make()
        # Sam is logged in; a key sent along does not turn Sam's browser into Alex's key
        response = self.sam.get("/v1/auth/me", headers={"Authorization": f"Bearer {token['token']}"})
        self.assertEqual(response.json()["username"], "sam")
        # And the browser rules for changes stay: without the CSRF header, a cookie request is refused
        browser = TestClient(app, cookies=self.sam.cookies)
        refused = browser.post(
            f"{self.base}/cars",
            json={"name": "x", "start_odometer_km": 0},
            headers={"Authorization": f"Bearer {token['token']}"},
        )
        self.assertEqual(refused.status_code, 403)

    def test_too_many_wrong_keys_from_one_address(self):
        for _ in range(token_rate_limiter.ip_limit):
            self.call("ak_wrong", "GET", f"{self.base}/today")
        self.assertEqual(self.call("ak_wrong", "GET", f"{self.base}/today").status_code, 429)

    def test_limits_of_creating(self):
        for fields in ({"scopes": []}, {"scopes": ["admin"]}, {"expires_in_days": 7}, {"label": ""}):
            with self.subTest(fields=fields):
                body = {"label": "x", "group_id": self.gid, "scopes": ["read"], **fields}
                self.assertEqual(self.alex.post("/v1/account/tokens", json=body).status_code, 422)
        self.assertEqual(self.alex.delete("/v1/account/tokens/9999").status_code, 404)
        # Someone else's key cannot be revoked
        sams = self.make(client=self.sam)
        self.assertEqual(self.alex.delete(f"/v1/account/tokens/{sams['id']}").status_code, 404)


if __name__ == "__main__":
    unittest.main()
