"""The link for everybody of a group: one per group, shown again, withdrawn, and "Who are you?"."""

import json
import unittest
from datetime import timedelta

from sqlalchemy import select, update

from app.models.audit import AuditEntry
from app.models.group import GROUP_LINK_USES, GroupLink, Invite
from app.models.user import User
from app.services import group_service, invitation_service
from tests.support import PASSWORD, accept, token_of
from tests.test_api import GroupSetupMixin


def code(response) -> str | None:
    detail = response.json().get("detail")
    return detail.get("code") if isinstance(detail, dict) else None


class GroupLinkTests(GroupSetupMixin, unittest.TestCase):
    def link(self) -> str:
        response = self.alex.post(f"{self.base}/link")
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["url"]

    def inspect(self, client, url: str) -> dict:
        response = client.post("/v1/invites/inspect", json={"token": token_of(url)})
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def join(self, url: str, username: str, **fields):
        client = self.env.client(None)
        return client, accept(client, url, username=username, password=PASSWORD, **fields)

    def add_person(self, name: str) -> int:
        """Someone without an account; their user id."""
        members = self.alex.post(f"{self.base}/members", json={"display_name": name}).json()["members"]
        return max(member["user_id"] for member in members if member["display_name"] == name)

    def history(self) -> list[dict]:
        return self.alex.get(f"{self.base}/audit").json()

    def shares(self) -> list[int]:
        """Whom the trips count for."""
        return [share["user_id"] for trip in self.alex.get(f"{self.base}/trips").json() for share in trip["shares"]]

    def names(self) -> dict[int, tuple[str, bool]]:
        members = self.alex.get(self.base).json()["members"]
        return {m["user_id"]: (m["display_name"], m["placeholder"]) for m in members if m["active"]}

    def change(self, **values):
        with self.env.SessionLocal() as db:
            db.execute(update(GroupLink).values(**values))
            db.commit()

    # --- The link itself

    def test_several_people_join_with_the_same_link(self):
        url = self.link()
        for name in ("kim", "lou"):
            _, response = self.join(url, name)
            self.assertEqual(response.json(), {"kind": "group", "group_id": self.gid})
        self.assertEqual([name for name, _ in self.names().values()], ["Alex", "Sam", "kim", "lou"])
        shown = self.alex.get(f"{self.base}/link").json()
        # The same address again, not a new one
        self.assertEqual((shown["url"], shown["uses"], shown["max_uses"]), (url, 2, GROUP_LINK_USES))

    def test_a_group_has_none_until_somebody_makes_it(self):
        shown = self.alex.get(f"{self.base}/link").json()
        self.assertEqual(shown, {"url": None, "expires_at": None, "uses": None, "max_uses": GROUP_LINK_USES})

    def test_only_admins(self):
        self.link()
        for method in ("GET", "POST", "DELETE"):
            with self.subTest(method):
                response = self.sam.request(method, f"{self.base}/link")
                self.assertEqual((response.status_code, code(response)), (403, "admin_only"))

    def test_a_new_one_replaces_the_old_one(self):
        first, second = self.link(), self.link()
        self.assertNotEqual(first, second)
        _, response = self.join(first, "kim")
        self.assertEqual((response.status_code, code(response)), (404, "invite_invalid"))
        self.assertEqual(self.join(second, "kim")[1].status_code, 200)

    def test_withdrawn(self):
        url = self.link()
        self.assertEqual(self.alex.delete(f"{self.base}/link").status_code, 204)
        self.assertIsNone(self.alex.get(f"{self.base}/link").json()["url"])
        self.assertEqual(self.join(url, "kim")[1].status_code, 404)
        # Twice is no error
        self.assertEqual(self.alex.delete(f"{self.base}/link").status_code, 204)
        # Both are in the group's history, without the link
        changes = [(e["entity"], e["action"]) for e in self.history()]
        self.assertEqual(changes.count(("link", "create")), 1)
        self.assertEqual(changes.count(("link", "delete")), 1)
        self.assertNotIn(token_of(url), json.dumps(self.history()))

    def test_removing_a_person_withdraws_it(self):
        url = self.link()
        self.alex.patch(f"{self.base}/members/{self.sam_id}", json={"active": False})
        # Sam knows the link and would be back with it at once
        self.assertEqual(accept(self.sam, url).status_code, 404)

    def test_who_was_removed_comes_back_as_an_ordinary_member(self):
        self.alex.patch(f"{self.base}/members/{self.sam_id}", json={"role": "admin"})
        for new_link in (self.link, lambda: self.alex.post(f"{self.base}/invites").json()["url"]):
            self.alex.patch(f"{self.base}/members/{self.sam_id}", json={"active": False})
            self.assertEqual(accept(self.sam, new_link()).status_code, 200)
            [group] = self.sam.get("/v1/auth/me").json()["groups"]
            self.assertEqual(group["role"], "member")

    def test_expired(self):
        url = self.link()
        self.change(expires_at=group_service.utcnow() - timedelta(minutes=1))
        self.assertEqual(self.join(url, "kim")[1].status_code, 404)
        self.assertIsNone(self.alex.get(f"{self.base}/link").json()["url"])

    def test_used_up(self):
        url = self.link()
        self.change(uses=GROUP_LINK_USES - 1)
        self.assertEqual(self.join(url, "kim")[1].status_code, 200)
        _, response = self.join(url, "lou")
        self.assertEqual((response.status_code, code(response)), (404, "invite_invalid"))

    def test_the_token_is_stored_unreadable(self):
        token = token_of(self.link())
        with self.env.SessionLocal() as db:
            link = db.scalars(select(GroupLink)).one()
            self.assertNotIn(token, f"{link.token_hash} {link.token_sealed}")

    def test_who_is_in_the_group_does_not_use_it_up(self):
        url = self.link()
        info = self.inspect(self.sam, url)
        self.assertEqual((info["group_id"], info["places"]), (self.gid, []))
        self.assertEqual(accept(self.sam, url).status_code, 200)
        self.assertEqual(self.alex.get(f"{self.base}/link").json()["uses"], 0)

    def test_not_in_the_export(self):
        url = self.link()
        self.assertNotIn(token_of(url), self.alex.get(f"{self.base}/export.json").text)

    # --- Who are you?

    def test_shows_who_has_no_account_yet(self):
        emma, tom = self.add_person("Emma"), self.add_person("Tom")
        self.alex.patch(f"{self.base}/members/{tom}", json={"active": False})
        url = self.link()
        info = self.inspect(self.env.client(None), url)
        self.assertEqual(info["places"], [{"user_id": emma, "name": "Emma"}])
        self.assertEqual((info["group_name"], info["group_id"], info["member_name"]), ("Test group", None, None))
        # The link that works once asks the same
        once = self.alex.post(f"{self.base}/invites").json()["url"]
        self.assertEqual(self.inspect(self.env.client(None), once)["places"], info["places"])
        # Someone who left has a place already
        self.sam.post(f"{self.base}/leave")
        self.assertEqual(self.inspect(self.sam, url)["places"], [])

    def test_a_new_account_takes_the_place(self):
        emma = self.add_person("Emma")
        self.trip(self.alex, 10000, 10100, [(emma, 1)])
        personal = self.alex.post(f"{self.base}/members/{emma}/invite").json()["url"]
        client, response = self.join(self.link(), "emma", member_id=emma)
        self.assertEqual(response.status_code, 200, response.text)
        me = client.get("/v1/auth/me").json()
        self.assertEqual((me["id"], me["display_name"]), (emma, "Emma"))
        self.assertEqual(self.shares(), [emma])
        self.assertEqual(self.names()[emma], ("Emma", False))
        # The personal link for the same place is gone with it
        self.assertEqual(self.join(personal, "other")[1].status_code, 404)
        with self.env.SessionLocal() as db:
            self.assertEqual(db.scalars(select(Invite).where(Invite.placeholder_user_id == emma)).all(), [])

    def test_an_account_takes_the_place(self):
        emma = self.add_person("Emma")
        self.trip(self.alex, 10000, 10100, [(emma, 1)])
        self.env.create_user("emmi", display_name="Emmi")
        emmi = self.env.client("emmi")
        emmi_id = emmi.get("/v1/auth/me").json()["id"]
        url = self.link()
        self.assertEqual(self.inspect(emmi, url)["places"], [{"user_id": emma, "name": "Emma"}])
        self.assertEqual(accept(emmi, url, member_id=emma).status_code, 200)
        self.assertEqual(self.shares(), [emmi_id])
        self.assertNotIn(emma, self.names())
        with self.env.SessionLocal() as db:
            self.assertIsNone(db.get(User, emma))
            claims = db.scalars(select(AuditEntry).where(AuditEntry.action == "claim")).all()
            self.assertEqual([entry.entity_id for entry in claims], [emmi_id])

    def test_a_place_that_is_none(self):
        url = self.link()
        other = self.alex.post("/v1/groups", json={"name": "Other"}).json()["id"]
        members = self.alex.post(f"/v1/groups/{other}/members", json={"display_name": "Mia"}).json()["members"]
        elsewhere = next(m["user_id"] for m in members if m["placeholder"])
        gone = self.add_person("Tom")
        self.alex.patch(f"{self.base}/members/{gone}", json={"active": False})
        for place in (self.sam_id, elsewhere, gone, 9999):
            with self.subTest(place):
                _, response = self.join(url, "kim", member_id=place)
                self.assertEqual((response.status_code, code(response)), (409, "place_taken"))
        # Nothing happened: neither used up nor taken
        self.assertEqual(self.alex.get(f"{self.base}/link").json()["uses"], 0)
        self.assertEqual(self.env.client("sam").get("/v1/auth/me").json()["id"], self.sam_id)

    def test_a_member_cannot_take_a_place(self):
        emma = self.add_person("Emma")
        response = accept(self.sam, self.link(), member_id=emma)
        self.assertEqual((response.status_code, code(response)), (409, "already_in_group"))
        self.assertEqual(self.names()[emma], ("Emma", True))

    def test_a_personal_link_stays_for_its_person(self):
        emma, tom = self.add_person("Emma"), self.add_person("Tom")
        url = self.alex.post(f"{self.base}/members/{emma}/invite").json()["url"]
        self.assertEqual(self.inspect(self.env.client(None), url)["places"], [])
        client, response = self.join(url, "kim", member_id=tom)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(client.get("/v1/auth/me").json()["id"], emma)
        self.assertEqual(self.names()[tom], ("Tom", True))

    def test_two_at_once_for_the_same_place(self):
        emma = self.add_person("Emma")
        url = self.link()
        check = invitation_service.InvitationService._claim_place

        # The other one gets the place after this one has looked, and before it takes it
        def late(service, placeholder):
            service.db.execute(update(User).where(User.id == emma).values(placeholder=False, username="first"))
            check(service, placeholder)

        invitation_service.InvitationService._claim_place = late
        self.addCleanup(setattr, invitation_service.InvitationService, "_claim_place", check)
        _, response = self.join(url, "second", member_id=emma)
        self.assertEqual((response.status_code, code(response)), (409, "place_taken"))
        with self.env.SessionLocal() as db:
            self.assertNotEqual(db.get(User, emma).username, "second")

    def test_a_taken_username_leaves_the_place(self):
        emma = self.add_person("Emma")
        url = self.link()
        _, response = self.join(url, "sam", member_id=emma)
        self.assertEqual((response.status_code, code(response)), (409, "username_taken"))
        self.assertEqual(self.names()[emma], ("Emma", True))
        self.assertEqual(self.alex.get(f"{self.base}/link").json()["uses"], 0)


if __name__ == "__main__":
    unittest.main()
