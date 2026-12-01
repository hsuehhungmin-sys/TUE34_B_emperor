import json
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ["EMPEROR_TEST"] = "1"
import app as appmod  # noqa: E402


class ApiTest(unittest.TestCase):
    def setUp(self):
        appmod.TEST_MODE = True
        self.c = appmod.app.test_client()

    def new(self, **kw):
        body = {"mode": "duel", "names": ["甲", "乙"], "ai": [False, False], "seed": 1, "factions": ["皇帝", "奴隸"]}
        body.update(kw)
        r = self.c.post("/api/new", json=body).get_json()
        self.assertTrue(r["ok"], r)
        return r

    def act(self, r, seat, typ, **kw):
        st = self.c.get(f"/api/state?game={r['game']}&token={r['tokens'][str(seat)]}").get_json()["state"]
        body = {"game": r["game"], "token": r["tokens"][str(seat)], "version": st["version"], "type": typ,
                "action_id": kw.pop("action_id", None)}
        body.update(kw)
        return self.c.post("/api/action", json=body)

    def test_index_and_rules(self):
        self.assertEqual(self.c.get("/").status_code, 200)
        rr = self.c.get("/api/rules").get_json()
        self.assertEqual(rr["beats"]["奴隸"], ["皇帝", "小丑"])
        self.assertTrue(len(rr["provisional"]) >= 8)

    def test_secret_commit_cropping(self):
        r = self.new()
        st = self.c.get(f"/api/state?game={r['game']}&token={r['tokens']['0']}").get_json()["state"]
        king = [c for c in st["me"]["hand"] if c["type"] == "皇帝"][0]
        res = self.act(r, 0, "commit", card_id=king["id"]).get_json()
        self.assertTrue(res["ok"])
        self.assertEqual(res["events"], [{"type": "lock", "round": 1, "seat": 0}])
        other = self.c.get(f"/api/state?game={r['game']}&token={r['tokens']['1']}").get_json()["state"]
        pub = self.c.get(f"/api/state?game={r['game']}").get_json()["state"]
        for s in (other, pub):
            self.assertTrue(s["players"][0]["locked"])
            self.assertNotIn(f'"id": {king["id"]},', json.dumps(s))
            self.assertEqual(s["history"], [])
        self.assertIsNone(other["me"]["locked"])
        self.assertNotIn("me", pub)

    def test_bad_token_duplicate_stale(self):
        r = self.new()
        st = self.c.get(f"/api/state?game={r['game']}").get_json()["state"]
        bad = self.c.post("/api/action", json={"game": r["game"], "token": "x", "version": st["version"], "type": "commit", "card_id": 1})
        self.assertEqual(bad.status_code, 403)
        st0 = self.c.get(f"/api/state?game={r['game']}&token={r['tokens']['0']}").get_json()["state"]
        cid = st0["me"]["hand"][0]["id"]
        a = self.act(r, 0, "commit", card_id=cid, action_id="A1")
        self.assertEqual(a.status_code, 200)
        dup = self.act(r, 0, "commit", card_id=cid, action_id="A1")
        self.assertEqual(dup.get_json()["code"], "duplicate")
        stale = self.c.post("/api/action", json={"game": r["game"], "token": r["tokens"]["1"], "version": 1, "type": "commit", "card_id": 6})
        self.assertEqual(stale.get_json()["code"], "stale")
        again = self.act(r, 0, "commit", card_id=st0["me"]["hand"][1]["id"])
        self.assertEqual(again.get_json()["code"], "already_locked")

    def test_full_game_vs_ai_and_restart(self):
        r = self.new(ai=[False, True])
        gid = r["game"]
        self.assertNotIn("1", r["tokens"])
        for _ in range(5):
            st = self.c.get(f"/api/state?game={gid}&token={r['tokens']['0']}").get_json()["state"]
            if st["phase"] == "joker":
                self.act(r, 0, "joker_skip")
                st = self.c.get(f"/api/state?game={gid}&token={r['tokens']['0']}").get_json()["state"]
            res = self.act(r, 0, "commit", card_id=st["me"]["hand"][0]["id"]).get_json()
            self.assertTrue(res["ok"], res)
            types = [e["type"] for e in res["events"]]
            self.assertIn("reveal", types)
        self.assertTrue(res["state"]["over"])
        self.assertIn("game_over", types)
        peek = self.c.get(f"/api/test/peek_all?game={gid}").get_json()
        self.assertEqual(peek["total"], 10)
        rs = self.c.post("/api/restart", json={"game": gid}).get_json()
        self.assertTrue(rs["ok"])
        self.assertEqual(rs["state"]["round"], 1)
        self.assertEqual([p["score"] for p in rs["state"]["players"]], [0, 0])
        self.assertEqual(rs["state"]["history"], [])

    def test_joker_private_event(self):
        r = self.new(mode="trio", names=["丑", "王", "騎"], ai=[False, False, False], factions=["小丑", "皇帝", "騎士"])
        res = self.act(r, 0, "joker", target=1, slot=3).get_json()
        self.assertTrue(res["ok"], res)
        j = [e for e in res["events"] if e["type"] == "joker"][0]
        self.assertIn("got", j["mine"])
        self.assertNotIn("private", j)
        v2 = self.c.get(f"/api/state?game={r['game']}&token={r['tokens']['2']}").get_json()["state"]
        self.assertEqual(v2["me"]["notes"], [])
        bad = self.act(r, 1, "joker", target=0, slot=0).get_json()
        self.assertFalse(bad["ok"])


if __name__ == "__main__":
    unittest.main()
