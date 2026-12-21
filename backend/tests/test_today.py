"""The group's day for other apps (GET /groups/{id}/today).

The test clock stands at 2026-11-24 12:00 UTC; the group has no time zone, so it counts in UTC.
"""

import unittest

from tests.test_api import GroupSetupMixin


class TodayTest(GroupSetupMixin, unittest.TestCase):
    def today(self, client=None, query: str = "", expect: int = 200) -> dict:
        response = (client or self.alex).get(f"{self.base}/today{query}")
        self.assertEqual(response.status_code, expect, response.text)
        return response.json()

    def days(self, query: str = "", expect: int = 200, client=None) -> dict:
        response = (client or self.alex).get(f"{self.base}/days{query}")
        self.assertEqual(response.status_code, expect, response.text)
        return response.json()

    def reserve(self, start: str, end: str, user_id: int) -> int:
        response = self.alex.post(
            f"{self.base}/reservations",
            json={"car_id": self.car_id, "user_id": user_id, "starts_at": start, "ends_at": end},
        )
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()["id"]

    def test_reservations_until_the_end_of_tomorrow_marked_mine(self):
        self.reserve("2026-11-24T13:00", "2026-11-24T15:00", self.sam_id)
        self.reserve("2026-11-25T08:00", "2026-11-25T09:30", self.alex_id)
        self.reserve("2026-11-26T08:00", "2026-11-26T09:00", self.alex_id)
        day = self.today()
        self.assertEqual(day["date"], "2026-11-24")
        self.assertEqual(
            [(r["car"], r["starts_at"], r["ends_at"], r["name"], r["mine"]) for r in day["reservations"]],
            [
                ("Test car", "2026-11-24T13:00:00", "2026-11-24T15:00:00", "Sam", False),
                ("Test car", "2026-11-25T08:00:00", "2026-11-25T09:30:00", "Alex", True),
            ],
        )
        tomorrow = self.today(query="?date=2026-11-25")
        self.assertEqual([r["starts_at"] for r in tomorrow["reservations"]], ["2026-11-25T08:00:00"])
        self.assertEqual([r["mine"] for r in self.today(self.sam)["reservations"]], [True, False])

    def test_entries_carry_the_number_of_their_page(self):
        later = self.reserve("2026-11-25T08:00", "2026-11-25T09:30", self.alex_id)
        sooner = self.reserve("2026-11-24T13:00", "2026-11-24T15:00", self.sam_id)
        running = self.trip(self.sam, 10000, None, [(self.sam_id, 1)], day="2026-11-24")["id"]
        day = self.today()
        self.assertEqual([r["id"] for r in day["reservations"]], [sooner, later])
        self.assertEqual([t["id"] for t in day["open_trips"]], [running])
        # What the number leads to can be read by every member of the group, not only by who recorded it
        self.assertEqual(self.alex.get(f"{self.base}/trips/{running}").status_code, 200)

    def test_a_running_trip(self):
        self.trip(self.sam, 10000, None, [(self.sam_id, 1)], day="2026-11-24")
        day = self.today()
        self.assertEqual(
            [(t["car"], t["date"], t["start_km"], t["name"], t["mine"]) for t in day["open_trips"]],
            [("Test car", "2026-11-24", 10000, "Sam", False)],
        )

    def test_only_the_own_balance(self):
        self.trip(self.alex, 10000, 10100, [(self.sam_id, 1)])
        self.fuel(self.alex, 2000, self.alex_id)
        preview = self.alex.get(f"{self.base}/balance").json()
        balances = {m["user_id"]: m["balance_cents"] for m in preview["members"]}
        self.assertNotEqual(balances[self.alex_id], 0)
        alex = self.today()
        sam = self.today(self.sam)
        self.assertEqual(alex["balance"], {"cents": balances[self.alex_id], "currency": "EUR"})
        self.assertEqual(sam["balance"], {"cents": balances[self.sam_id], "currency": "EUR"})
        # Nothing in the answer tells another member's amount or names other members' money
        self.assertNotEqual(balances[self.alex_id], balances[self.sam_id])
        self.assertNotIn(str(balances[self.sam_id]), str(alex))
        self.assertEqual(set(alex), {"date", "reservations", "open_trips", "balance"})

    def test_without_anything_the_balance_is_zero(self):
        self.assertEqual(
            self.today(),
            {"date": "2026-11-24", "reservations": [], "open_trips": [], "balance": {"cents": 0, "currency": "EUR"}},
        )

    def test_only_today_or_tomorrow(self):
        for value in ("2026-11-23", "2026-11-26"):
            response = self.alex.get(f"{self.base}/today?date={value}")
            self.assertEqual((response.status_code, response.json()["detail"]["code"]), (422, "date_out_of_range"))

    def test_days_have_a_start_an_end_and_a_limit(self):
        # The week of the test day, Monday to Sunday
        week = self.days()
        self.assertEqual((week["today"], week["start"], week["end"]), ("2026-11-24", "2026-11-23", "2026-11-29"))
        self.assertEqual(self.days("?from=2026-12-01")["end"], "2026-12-07")
        self.days("?from=2026-10-01&to=2026-12-01")
        for query, expected in (
            ("?from=2026-10-01&to=2026-12-02", "range_too_long"),
            ("?from=2026-11-24&to=2026-11-23", "invalid_range"),
        ):
            self.assertEqual(self.days(query, expect=422)["detail"]["code"], expected)

    def test_days_show_reservations_and_count_trips_but_no_money(self):
        first = self.reserve("2026-11-24T13:00", "2026-11-24T15:00", self.sam_id)
        # Over the end of the week: it touches both weeks
        second = self.reserve("2026-11-29T20:00", "2026-11-30T09:00", self.alex_id)
        self.trip(self.sam, 10000, 10050, [(self.sam_id, 1)], day="2026-11-23")
        self.trip(self.sam, 10050, None, [(self.sam_id, 1)], day="2026-11-24")
        week = self.days()
        self.assertEqual(
            [(r["id"], r["name"], r["mine"]) for r in week["reservations"]],
            [(first, "Sam", False), (second, "Alex", True)],
        )
        self.assertEqual(week["trips"], 2)
        self.assertEqual(set(week), {"today", "start", "end", "reservations", "trips"})
        following = self.days("?from=2026-11-30")
        self.assertEqual(([r["id"] for r in following["reservations"]], following["trips"]), ([second], 0))
        self.assertEqual([r["mine"] for r in self.days(client=self.sam)["reservations"]], [True, False])


if __name__ == "__main__":
    unittest.main()
