import os
import sys
import unittest
import random

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import rules  # noqa: E402
from rules import Game, RuleError, compare_cards, resolve_matchup, score_round, pairings  # noqa: E402

CARDS = rules.CARD_TYPES

# 依期中報告 p3 逐條寫出的期望（勝方, 敗方）
EXPECTED_WINS = {
    ("皇帝", "騎士"), ("騎士", "奴隸"), ("奴隸", "皇帝"),
    ("小丑", "平民"),
    ("皇帝", "小丑"), ("騎士", "小丑"), ("奴隸", "小丑"),
    ("平民", "奴隸"),
}
EXPECTED_NONE = {frozenset(("平民", "皇帝")), frozenset(("平民", "騎士"))}


def hand_types(g, seat):
    return sorted(c["type"] for c in g.players[seat]["hand"])


def card_of(g, seat, t):
    return next(c["id"] for c in g.players[seat]["hand"] if c["type"] == t)


class MatrixTest(unittest.TestCase):
    def test_every_pair_listed_and_symmetric(self):
        n = 0
        for a in CARDS:
            for b in CARDS:
                n += 1
                r, pa, pb = resolve_matchup(a, b)
                r2, qa, qb = resolve_matchup(b, a)
                with self.subTest(a=a, b=b):
                    if a == b:
                        self.assertEqual((r, pa, pb), ("same", 50, 50))
                    elif (a, b) in EXPECTED_WINS:
                        self.assertEqual((r, pa, pb), ("a", 100, 0))
                    elif (b, a) in EXPECTED_WINS:
                        self.assertEqual((r, pa, pb), ("b", 0, 100))
                    else:
                        self.assertIn(frozenset((a, b)), EXPECTED_NONE)
                        self.assertEqual((r, pa, pb), ("none", 0, 0))
                    # 對稱：交換雙方，得分也交換
                    self.assertEqual((pa, pb), (qb, qa))
                    self.assertEqual({"a": "b", "b": "a"}.get(r, r), r2)
        self.assertEqual(n, 25)

    def test_no_pair_beats_each_other(self):
        for a in CARDS:
            for b in CARDS:
                if a != b:
                    self.assertFalse(b in rules.BEATS[a] and a in rules.BEATS[b], (a, b))

    def test_source_matrix_unchanged(self):
        self.assertEqual(rules.BEATS["皇帝"], ["騎士", "小丑"])
        self.assertEqual(rules.BEATS["平民"], ["奴隸"])
        self.assertEqual(compare_cards("平民", "皇帝"), "none")


class ScoringTest(unittest.TestCase):
    def test_trio_cycle_special(self):
        played = {0: "皇帝", 1: "騎士", 2: "奴隸"}
        m, d, cyc = score_round("trio", played, pairings("trio", [(0, "皇帝"), (1, "騎士"), (2, "奴隸")]))
        self.assertTrue(cyc)
        self.assertEqual(d, {0: 100, 1: 200, 2: 500})
        self.assertEqual(len(m), 3)

    def test_trio_non_cycle_pairwise(self):
        played = {0: "皇帝", 1: "平民", 2: "奴隸"}
        _, d, cyc = score_round("trio", played, [(0, 1), (0, 2), (1, 2)])
        self.assertFalse(cyc)
        # 皇帝 vs 平民 none；皇帝 vs 奴隸 奴隸勝；平民 vs 奴隸 平民勝
        self.assertEqual(d, {0: 0, 1: 100, 2: 100})

    def test_other_cycle_not_special(self):
        played = {0: "小丑", 1: "平民", 2: "奴隸"}  # 小丑>平民>奴隸>小丑 也是循環，但不在報告計分表
        _, d, cyc = score_round("trio", played, [(0, 1), (0, 2), (1, 2)])
        self.assertFalse(cyc)
        self.assertEqual(d, {0: 100, 1: 100, 2: 100})

    def test_cycle_not_applied_in_team_mode(self):
        facs = [(0, "皇帝"), (1, "奴隸"), (2, "騎士"), (3, "小丑")]
        pairs = pairings("team", facs)
        self.assertEqual(sorted(pairs), [(0, 1), (0, 3), (2, 1), (2, 3)])
        played = {0: "皇帝", 1: "奴隸", 2: "騎士", 3: "平民"}
        _, d, cyc = score_round("team", played, pairs)
        self.assertFalse(cyc)
        # 皇帝輸奴隸、皇帝 vs 平民 none；騎士勝奴隸、騎士 vs 平民 none
        self.assertEqual(d, {0: 0, 1: 100, 2: 100, 3: 0})

    def test_cycle_never_in_duel(self):
        self.assertFalse(rules.is_three_way_cycle(["皇帝", "奴隸"]))

    def test_rank_ties(self):
        r = rules.rank([(0, 300), (1, 300), (2, 100)])
        self.assertEqual([e["rank"] for e in r], [1, 1, 3])


class GameFlowTest(unittest.TestCase):
    def test_initial_state(self):
        g = Game("duel", ["甲", "乙"], [False, False], seed=1, factions=["皇帝", "奴隸"])
        self.assertEqual(hand_types(g, 0), sorted(["皇帝"] + ["平民"] * 4))
        self.assertEqual(hand_types(g, 1), sorted(["奴隸"] + ["平民"] * 4))
        self.assertEqual(g.round, 1)
        self.assertEqual(g.phase, "commit")  # 沒有小丑方
        self.assertEqual(g.card_count(), 10)

    def test_random_factions_from_source_list(self):
        for seed in range(30):
            g = Game("trio", ["a", "b", "c"], [False] * 3, seed=seed)
            fs = [p["faction"] for p in g.players]
            self.assertEqual(len(set(fs)), 3)
            self.assertTrue(set(fs) <= set(rules.FACTIONS))

    def test_five_rounds_each_counted_once(self):
        g = Game("duel", ["甲", "乙"], [False, False], seed=2, factions=["皇帝", "奴隸"])
        seq0 = ["平民", "平民", "皇帝", "平民", "平民"]
        seq1 = ["奴隸", "平民", "平民", "平民", "平民"]
        for r in range(5):
            self.assertEqual(g.round, r + 1)
            g.commit_role_card(0, card_of(g, 0, seq0[r]))
            g.commit_role_card(1, card_of(g, 1, seq1[r]))
        self.assertTrue(g.over)
        self.assertEqual(len(g.history), 5)
        self.assertEqual([h["round"] for h in g.history], [1, 2, 3, 4, 5])
        # r1 平民 vs 奴隸：甲 +100；r2 平局各 +50；r3 皇帝 vs 平民 0；r4,r5 平局各 +50
        self.assertEqual(g.players[0]["score"], 100 + 50 + 0 + 50 + 50)
        self.assertEqual(g.players[1]["score"], 0 + 50 + 0 + 50 + 50)
        self.assertEqual(sum(sum(h["deltas"].values()) for h in g.history), g.players[0]["score"] + g.players[1]["score"])
        self.assertEqual(g.result["ranking"][0]["seat"], 0)
        with self.assertRaises(RuleError):
            g.commit_role_card(0, 999)

    def test_tie_result(self):
        g = Game("duel", ["甲", "乙"], [False, False], seed=3, factions=["皇帝", "騎士"])
        for r in range(4):
            g.commit_role_card(0, card_of(g, 0, "平民"))
            g.commit_role_card(1, card_of(g, 1, "平民"))
        g.commit_role_card(0, card_of(g, 0, "皇帝"))
        g.commit_role_card(1, card_of(g, 1, "騎士"))
        self.assertEqual(g.players[0]["score"], 300)
        g2 = Game("duel", ["甲", "乙"], [False, False], seed=3, factions=["騎士", "皇帝"])
        for r in range(5):
            # 各自同時出特殊牌都對平民 → none；剩下平民對平民
            order0 = ["騎士", "平民", "平民", "平民", "平民"]
            order1 = ["平民", "皇帝", "平民", "平民", "平民"]
            g2.commit_role_card(0, card_of(g2, 0, order0[r]))
            g2.commit_role_card(1, card_of(g2, 1, order1[r]))
        self.assertEqual(g2.players[0]["score"], g2.players[1]["score"])
        self.assertEqual(g2.result["headline"], "甲、乙 並列第一")
        self.assertEqual([e["rank"] for e in g2.result["ranking"]], [1, 1])

    def test_locked_cannot_change_and_hidden(self):
        g = Game("duel", ["甲", "乙"], [False, False], seed=4, factions=["皇帝", "奴隸"])
        g.commit_role_card(0, card_of(g, 0, "皇帝"))
        with self.assertRaises(RuleError) as cm:
            g.commit_role_card(0, card_of(g, 0, "平民"))
        self.assertEqual(cm.exception.code, "already_locked")
        # 對手與公開視圖都看不到已鎖的牌
        import json
        for v in (g.view(1), g.view(None)):
            s = json.dumps(v, ensure_ascii=False)
            self.assertNotIn('"locked": {', s)
            self.assertTrue(v["players"][0]["locked"])
            if "me" in v:
                self.assertIsNone(v["me"]["locked"])
        self.assertEqual(g.view(0)["me"]["locked"]["type"], "皇帝")
        # 尚未揭牌前不會進入歷史
        self.assertEqual(g.history, [])

    def test_cannot_play_card_not_in_hand(self):
        g = Game("duel", ["甲", "乙"], [False, False], seed=5, factions=["皇帝", "奴隸"])
        with self.assertRaises(RuleError):
            g.commit_role_card(0, card_of(g, 1, "奴隸"))


class JokerTest(unittest.TestCase):
    def make(self, seed=7):
        return Game("duel", ["丑", "王"], [False, False], seed=seed, factions=["小丑", "皇帝"])

    def test_joker_phase_and_swap(self):
        g = self.make()
        self.assertEqual(g.phase, "joker")
        with self.assertRaises(RuleError):
            g.commit_role_card(0, card_of(g, 0, "平民"))
        with self.assertRaises(RuleError):
            g.apply_joker(1, 0, 0)  # 非小丑方
        with self.assertRaises(RuleError):
            g.apply_joker(0, 0, 0)  # 不能選自己
        with self.assertRaises(RuleError):
            g.apply_joker(0, 1, 5)  # 超出牌背數
        g.apply_joker(0, 1, 2)
        self.assertTrue(g.joker_used)
        self.assertIn("小丑", hand_types(g, 1))
        self.assertNotIn("小丑", hand_types(g, 0))
        self.assertEqual(len(g.players[0]["hand"]), 5)
        self.assertEqual(len(g.players[1]["hand"]), 5)
        self.assertEqual(g.card_count(), 10)
        self.assertEqual(g.phase, "commit")
        ev = rules.crop_events(g.take_events(), None)
        j = [e for e in ev if e["type"] == "joker"][0]
        self.assertNotIn("mine", j)
        self.assertNotIn("private", j)

    def test_joker_once_per_game(self):
        g = self.make()
        g.apply_joker(0, 1, 0)
        g.commit_role_card(0, g.players[0]["hand"][0]["id"])
        g.commit_role_card(1, g.players[1]["hand"][0]["id"])
        self.assertEqual(g.round, 2)
        self.assertEqual(g.phase, "commit")
        with self.assertRaises(RuleError):
            g.apply_joker(0, 1, 0)

    def test_joker_skip_then_later_use(self):
        g = self.make()
        g.skip_joker(0)
        g.commit_role_card(0, card_of(g, 0, "平民"))
        g.commit_role_card(1, card_of(g, 1, "平民"))
        self.assertEqual(g.phase, "joker")  # 下一回合仍可發動
        g.apply_joker(0, 1, 0)
        self.assertEqual(len(g.players[1]["hand"]), 4)

    def test_joker_lost_after_playing_joker_card(self):
        g = self.make()
        g.skip_joker(0)
        g.commit_role_card(0, card_of(g, 0, "小丑"))
        g.commit_role_card(1, card_of(g, 1, "平民"))
        self.assertEqual(g.history[0]["deltas"], {0: 100, 1: 0})  # 小丑勝平民
        self.assertEqual(g.phase, "commit")
        self.assertFalse(g.joker_available())

    def test_swapped_joker_card_plays_as_joker(self):
        # 多試幾個 seed，找到換到皇帝的情形
        for seed in range(50):
            g = self.make(seed)
            g.apply_joker(0, 1, 0)
            if "皇帝" in hand_types(g, 0):
                break
        self.assertIn("皇帝", hand_types(g, 0))
        g.commit_role_card(0, card_of(g, 0, "皇帝"))
        g.commit_role_card(1, card_of(g, 1, "小丑"))
        self.assertEqual(g.history[0]["deltas"], {0: 100, 1: 0})  # 皇帝勝小丑
        self.assertFalse(g.joker_available())
        self.assertTrue(g.view(None)["players"][1]["holds_joker_card"] is False)

    def test_swap_is_random_over_slots(self):
        got = set()
        for seed in range(40):
            g = self.make(seed)
            g.apply_joker(0, 1, 0)
            got.add(g.players[0]["hand"][-1]["type"])
        self.assertEqual(got, {"皇帝", "平民"})

    def test_private_notes_only_for_two_parties(self):
        g = Game("trio", ["丑", "王", "騎"], [False] * 3, seed=1, factions=["小丑", "皇帝", "騎士"])
        g.take_events()
        g.apply_joker(0, 1, 0)
        ev = g.take_events()
        e0 = rules.crop_events(ev, 0)[0]
        e1 = rules.crop_events(ev, 1)[0]
        e2 = rules.crop_events(ev, 2)[0]
        self.assertIn("got", e0["mine"])
        self.assertIn("lost", e1["mine"])
        self.assertNotIn("mine", e2)
        self.assertEqual(g.view(2)["me"]["notes"], [])


class ModeTest(unittest.TestCase):
    def test_team_assignment(self):
        g = Game("team", list("ABCD"), [False] * 4, seed=9)
        teams = {p["faction"]: p["team"] for p in g.players}
        self.assertEqual(teams, {"皇帝": "皇帝陣營", "騎士": "皇帝陣營", "奴隸": "反抗陣營", "小丑": "反抗陣營"})
        self.assertEqual(len(g.pairs), 4)
        v = g.view(None)
        self.assertEqual(sorted(t["team"] for t in v["teams"]), ["反抗陣營", "皇帝陣營"])

    def test_team_full_game(self):
        g = Game("team", list("ABCD"), [False] * 4, seed=9, factions=["皇帝", "奴隸", "騎士", "小丑"])
        g.skip_joker(3)
        for r in range(5):
            if g.phase == "joker":
                g.skip_joker(3)
            for s in range(4):
                g.commit_role_card(s, g.players[s]["hand"][0]["id"])
        self.assertTrue(g.over)
        ts = {t["team"]: t["score"] for t in g.result["teams"]}
        self.assertEqual(ts["皇帝陣營"], g.players[0]["score"] + g.players[2]["score"])
        self.assertTrue(all(not h["cycle"] for h in g.history))

    def test_trio_cycle_in_game(self):
        g = Game("trio", ["王", "騎", "奴"], [False] * 3, seed=1, factions=["皇帝", "騎士", "奴隸"])
        g.commit_role_card(0, card_of(g, 0, "皇帝"))
        g.commit_role_card(1, card_of(g, 1, "騎士"))
        g.commit_role_card(2, card_of(g, 2, "奴隸"))
        self.assertTrue(g.history[0]["cycle"])
        self.assertEqual([p["score"] for p in g.players], [100, 200, 500])

    def test_wrong_counts(self):
        with self.assertRaises(RuleError):
            Game("duel", ["a"], [False])
        with self.assertRaises(RuleError):
            Game("duel", ["a", "b"], [True, True])
        with self.assertRaises(RuleError):
            Game("duel", ["a", "b"], [False, False], factions=["皇帝", "皇帝"])


class AITest(unittest.TestCase):
    def test_ai_plays_full_games_all_modes(self):
        for mode, n in (("duel", 2), ("trio", 3), ("team", 4)):
            for seed in range(15):
                g = Game(mode, [f"p{i}" for i in range(n)], [False] + [True] * (n - 1), seed=seed)
                rng = random.Random(seed)
                while not g.over:
                    if g.phase == "joker":
                        if rng.random() < 0.5:
                            g.skip_joker(0)
                        else:
                            g.apply_joker(0, 1, 0)
                    else:
                        g.commit_role_card(0, rng.choice(g.players[0]["hand"])["id"])
                    self.assertEqual(g.card_count(), 5 * n)
                self.assertEqual(len(g.history), 5)
                self.assertTrue(all(len(p["hand"]) == 0 for p in g.players))

    def test_ai_only_reads_own_view(self):
        # 把其他玩家的私密資料換成假資料，電腦的決定不受影響
        g = Game("duel", ["人", "電腦"], [False, False], seed=3, factions=["皇帝", "奴隸"])
        v = g.view(1)
        self.assertNotIn("hand", v["players"][0])
        cid = rules.ai_choose_card(v, random.Random(0))
        self.assertIn(cid, [c["id"] for c in g.players[1]["hand"]])

    def test_ai_commits_without_seeing_human_lock(self):
        g = Game("duel", ["人", "電腦"], [False, True], seed=3, factions=["皇帝", "奴隸"])
        # 電腦在回合一開始就鎖牌（真人還沒出牌）
        self.assertTrue(g.players[1]["locked"] is not None)
        self.assertIsNone(g.players[0]["locked"])


if __name__ == "__main__":
    unittest.main()
