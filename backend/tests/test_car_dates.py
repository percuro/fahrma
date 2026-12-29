"""What a car needs and when: by day or kilometres, ticked off, repeated, and what is said about it."""

import unittest
from datetime import UTC, date, datetime

from sqlalchemy import select

from app.models.car_date import CarDate
from app.services import notification_service, push
from app.services.car_date_service import MAX_PER_CAR, add_months
from tests.support import PASSWORD
from tests.test_api import GroupSetupMixin
from tests.test_group_link import code
from tests.test_push import PushMixin


class CarDateMixin:
    """Today is 2026-11-24, the car shows 10,000 km."""

    def add(self, client=None, expect: int = 201, **fields) -> dict:
        body = {"kind": "inspection", **fields}
        response = (client or self.sam).post(f"{self.base}/cars/{self.car_id}/dates", json=body)
        self.assertEqual(response.status_code, expect, response.text)
        return response.json()

    def done(self, row: dict, **fields):
        response = self.sam.post(f"{self.base}/cars/{self.car_id}/dates/{row['id']}/done", json=fields)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def dates(self) -> list[dict]:
        return self.sam.get(f"{self.base}/cars").json()[0]["dates"]


class CarDateTests(CarDateMixin, GroupSetupMixin, unittest.TestCase):
    def test_states(self):
        for fields, expected in (
            ({"due_on": "2026-12-25"}, (31, None, "ok")),
            ({"due_on": "2026-12-24"}, (30, None, "soon")),
            ({"due_on": "2026-11-24"}, (0, None, "due")),
            ({"due_on": "2026-11-01"}, (-23, None, "due")),
            ({"due_km": 11001}, (None, 1001, "ok")),
            ({"due_km": 11000}, (None, 1000, "soon")),
            ({"due_km": 10000}, (None, 0, "due")),
            # Whichever comes first
            ({"due_on": "2027-11-24", "due_km": 10500}, (365, 500, "soon")),
        ):
            with self.subTest(fields):
                row = self.add(**fields)
                self.assertEqual((row["days_left"], row["km_left"], row["state"]), expected)

    def test_follows_the_odometer_and_the_most_urgent_comes_first(self):
        self.add(due_on="2027-11-01")
        self.add(kind="service", due_km=12000)
        self.assertEqual([row["kind"] for row in self.dates()], ["inspection", "service"])
        self.trip(self.sam, 10000, 11500, [(self.sam_id, 1)])
        self.assertEqual([(r["kind"], r["state"], r["km_left"]) for r in self.dates()][0], ("service", "soon", 500))
        # A trip that is still running counts with where it started
        self.trip(self.sam, 12100, None, [(self.sam_id, 1)])
        self.assertEqual((self.dates()[0]["state"], self.dates()[0]["km_left"]), ("due", -100))

    def test_change_and_delete(self):
        row = self.add(due_on="2027-01-31")
        url = f"{self.base}/cars/{self.car_id}/dates/{row['id']}"
        changed = self.alex.put(url, json={"kind": "other", "label": " Roof rack ", "due_km": 20000}).json()
        self.assertEqual((changed["label"], changed["due_on"], changed["due_km"]), ("Roof rack", None, 20000))
        self.assertEqual(self.alex.delete(url).status_code, 204)
        self.assertEqual(self.dates(), [])
        gone = self.alex.delete(url)
        self.assertEqual((gone.status_code, code(gone)), (404, "car_date_not_found"))
        history = [(e["entity"], e["action"]) for e in self.alex.get(f"{self.base}/audit").json()][:3]
        self.assertEqual(history, [("car_date", "delete"), ("car_date", "update"), ("car_date", "create")])

    def test_refused(self):
        self.add(expect=422)
        self.add(expect=422, kind="other", due_km=1)
        self.add(expect=422, kind="party", due_km=1)
        # A distance does not repeat without kilometres, nor months without a day
        row = self.add(due_on="2027-01-01", repeat_km=15000, repeat_months=12)
        self.assertEqual((row["repeat_km"], row["repeat_months"]), (None, 12))
        for _ in range(MAX_PER_CAR - 1):
            self.add(due_km=50000)
        response = self.sam.post(f"{self.base}/cars/{self.car_id}/dates", json={"kind": "tires", "due_km": 1})
        self.assertEqual((response.status_code, code(response)), (409, "car_dates_full"))

    def test_done_once(self):
        self.assertIsNone(self.done(self.add(due_on="2026-11-30")))
        self.assertEqual(self.dates(), [])

    def test_the_inspection_keeps_its_month(self):
        # Early, late and two years late: always the month in the papers
        self.assertEqual(self.done(self.add(due_on="2026-12-31", repeat_months=12))["due_on"], "2027-12-31")
        self.assertEqual(self.done(self.add(due_on="2026-10-31", repeat_months=12))["due_on"], "2027-10-31")
        self.assertEqual(self.done(self.add(due_on="2024-10-31", repeat_months=12))["due_on"], "2027-10-31")

    def test_the_service_counts_from_the_day_it_was_done(self):
        row = self.add(kind="service", due_on="2026-10-01", due_km=10500, repeat_months=12, repeat_km=15000)
        after = self.done(row, on="2026-11-20", km=10200)
        self.assertEqual((after["due_on"], after["due_km"], after["state"]), ("2027-11-20", 25200, "ok"))
        # Without a number the last known one counts
        self.assertEqual(self.done(after)["due_km"], 25000)

    def test_only_what_repeats_stays(self):
        after = self.done(self.add(kind="service", due_on="2026-12-01", due_km=11000, repeat_km=15000))
        self.assertEqual((after["due_on"], after["due_km"]), (None, 25000))

    def test_months(self):
        self.assertEqual(add_months(date(2027, 1, 31), 1), date(2027, 2, 28))
        self.assertEqual(add_months(date(2026, 12, 15), 13), date(2028, 1, 15))

    def test_gone_with_the_group_and_kept_in_the_export(self):
        self.add(kind="service", due_km=12000, repeat_km=15000)
        exported = self.alex.get(f"{self.base}/export.json").json()
        kept = [("service", 12000, 15000)]
        self.assertEqual([(d["kind"], d["due_km"], d["repeat_km"]) for d in exported["car_dates"]], kept)
        imported = self.alex.post(f"/v1/groups/import?member={self.alex_id}", json=exported)
        self.assertEqual(imported.status_code, 201, imported.text)
        new_gid = imported.json()["id"]
        [car] = self.alex.get(f"/v1/groups/{new_gid}/cars").json()
        self.assertEqual([(d["kind"], d["due_km"], d["repeat_km"]) for d in car["dates"]], kept)
        # A file from before 1.0 has none
        del exported["car_dates"]
        self.assertEqual(self.alex.post(f"/v1/groups/import?member={self.alex_id}", json=exported).status_code, 201)
        broken = {**exported, "car_dates": [{"id": 1, "car_id": 999, "kind": "service", "due_km": 5}]}
        self.assertEqual(self.alex.post(f"/v1/groups/import?member={self.alex_id}", json=broken).status_code, 422)
        deleted = self.alex.request("DELETE", self.base, json={"name": "Test group", "password": PASSWORD})
        self.assertEqual(deleted.status_code, 204, deleted.text)
        with self.env.SessionLocal() as db:
            self.assertEqual({row.group_id for row in db.scalars(select(CarDate))}, {new_gid})


class CarDateReminderTests(CarDateMixin, PushMixin, unittest.TestCase):
    def run_at(self, moment: str) -> list[tuple[str, str]]:
        with self.db() as db:
            items = notification_service.run_due(db, datetime.fromisoformat(moment).replace(tzinfo=UTC))
            push.deliver(db, items)
        return [(message.title, message.body) for _target, message in items]

    def test_once_when_it_comes_near_and_once_when_it_is_due(self):
        row = self.add(due_on="2026-12-31", repeat_months=1)
        self.assertEqual(self.run_at("2026-11-30T12:00"), [])
        # Not at night, and night is where the group is
        self.assertEqual(self.run_at("2026-12-01T08:59"), [])
        self.alex.patch(self.base, json={"timezone": "Europe/Vienna"})
        self.assertEqual(self.run_at("2026-12-01T07:59"), [])
        soon = ("Test car: Pickerl/HU steht an", "Fällig: 31.12.2026.")
        self.assertEqual(self.run_at("2026-12-01T08:00"), [soon, soon])
        self.assertEqual(self.run_at("2026-12-01T08:01"), [])
        self.assertEqual(self.run_at("2026-12-31T08:00")[0][0], "Test car: Pickerl/HU ist fällig")
        self.assertEqual(self.run_at("2026-12-31T09:00"), [])
        # Done: the next one is announced again
        self.done(row)
        self.assertEqual(len(self.run_at("2027-01-10T08:00")), 2)

    def test_kilometres_language_and_settings(self):
        self.subscribe(self.sam, self.sam_device, locale="en")
        self.alex.put("/v1/account/notifications", json={"car_due": False})
        self.add(kind="other", label="Timing belt", due_on="2027-06-01", due_km=10900)
        self.assertEqual(
            self.run_at("2026-11-24T12:00"),
            [("Test car: Timing belt is coming up", "Due: 01/06/2027 or 10,900 km.")],
        )

    def test_not_for_an_archived_car(self):
        self.add(due_on="2026-11-24")
        car = {"name": "Test car", "plate": "TEST-1", "start_odometer_km": 10000, "archived": True}
        self.assertEqual(self.alex.put(f"{self.base}/cars/{self.car_id}", json=car).status_code, 200)
        self.assertEqual(self.run_at("2026-11-24T12:00"), [])


if __name__ == "__main__":
    unittest.main()
