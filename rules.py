"""皇帝遊戲 3D｜規則核心（Flask 權威，與畫面無關，可單獨測試）

來源（TUE34 G 組）：
  期中報告 ＡＩ期中報告_(1).pdf  p2 牌組配置、p3 克制關係與小丑技能、p4 計分、p6 2v2 實測心得
  第一週學習單  create_players()（隨機分配陣營，手牌＝陣營牌＋4 張平民）、compare_cards()
  第二週學習單  BEATS 克制表、calculate_score()、joker_skill()、FACTIONS、ROUND_LIMIT = 5
來源沒有 .py 檔，本模組依上述片段重建；缺漏處見 PROVISIONAL_RULES。
"""
import random
import secrets

RULES_VERSION = "G-皇帝遊戲 v1.1（皇帝勝負規則確認版｜2026-12）"

# ---- 來源原樣資料（第二週學習單 程式碼3）----
FACTIONS = ["皇帝", "奴隸", "小丑", "騎士"]
ROUND_LIMIT = 5
# 勝負判定：皇帝勝騎士、小丑；皇帝敗給奴隸
BEATS = {
    "皇帝": ["騎士", "小丑"],
    "騎士": ["奴隸", "小丑"],
    "奴隸": ["皇帝", "小丑"],
    "小丑": ["平民"],
    "平民": ["奴隸"],
}
CARD_TYPES = ["皇帝", "騎士", "奴隸", "小丑", "平民"]
CARD_DESC = {
    "皇帝": "勝騎士、小丑；輸奴隸；遇平民互不相剋",
    "騎士": "勝奴隸、小丑；輸皇帝；遇平民互不相剋",
    "奴隸": "勝皇帝、小丑；輸騎士、平民",
    "小丑": "勝平民；輸皇帝、騎士、奴隸。持有者每局可發動一次換牌",
    "平民": "只勝奴隸；輸小丑；遇皇帝、騎士互不相剋；平民對平民為平局",
}

# ---- 計分（期中報告 p4）----
SCORE = {"win": 100, "tie": 50, "none": 0}
CYCLE_CARDS = {"皇帝", "騎士", "奴隸"}
CYCLE_BONUS = {"奴隸": 500, "皇帝": 100, "騎士": 200}

MODES = {
    "duel": {"players": 2, "label": "雙人對決"},
    "trio": {"players": 3, "label": "三人混戰（含三方互吃特殊計分）"},
    "team": {"players": 4, "label": "四人 2 對 2 陣營戰"},
}
TEAMS = {"皇帝陣營": ["皇帝", "騎士"], "反抗陣營": ["奴隸", "小丑"]}
TEAM_OF = {f: t for t, fs in TEAMS.items() for f in fs}

PROVISIONAL_RULES = [
    {"item": "卡名「國王」與「皇帝」",
     "source": "報告 p3／p5 寫「國王」；p2、學習單 FACTIONS、BEATS 寫「皇帝」",
     "adopted": "一律稱「皇帝」，兩者視為同一張牌",
     "basis": "程式（BEATS、FACTIONS）與遊戲名稱都用皇帝"},
    {"item": "平民對皇帝／騎士",
     "source": "報告 p3「平民只大於奴隸」，未寫皇帝、騎士是否大於平民；學習單 compare_cards() 兩邊都不在 BEATS 時回傳 \"none\"",
     "adopted": "互不相剋：雙方各得 0 分（不算平局）",
     "basis": "保留程式原行為 compare_cards → \"none\"，calculate_score 對 none 不加分"},
    {"item": "勝／平局分數",
     "source": "報告 p4：勝 +100、平局 +50；第二週 calculate_score()：勝 +1、same 雙方各 +1",
     "adopted": "勝 +100、平局（同牌）各 +50",
     "basis": "報告分數與三方互吃加分（500／200／100）同一尺度；程式的 +1 版本會讓平局等於勝利，與報告衝突，記為待組員確認"},
    {"item": "小丑換牌範圍",
     "source": "報告 p3「任意回合開始前…與其他三方的任意一張卡牌進行交換，交換後小丑牌將交給對方」；學習單 joker_skill(players, used) 只能用一次，並說明「隨機交換」",
     "adopted": "每局限一次；任一回合開始、出牌前；小丑牌仍在持有者手上才能發動；可選任一其他玩家（含隊友），從對方未出的牌中盲選一張（伺服器隨機對應），小丑牌交給對方",
     "basis": "依 used 旗標與「隨機交換」；盲選避免看見對手手牌"},
    {"item": "小丑牌換手後",
     "source": "報告只寫「交換後小丑牌將交給對方」",
     "adopted": "對方拿到的小丑牌照常作為小丑出牌（勝平民、輸三張身分牌），但不能再發動技能",
     "basis": "技能每局一次（used）"},
    {"item": "三人混戰的對戰方式",
     "source": "報告 p3 只寫「雙方各出一張牌」，p4 另有「若三方互吃」",
     "adopted": "三人同時出牌後兩兩比較（3 組），每組照勝 +100／平 +50／互不相剋 0 計",
     "basis": "最少補充即可讓三方都有對手"},
    {"item": "三方互吃（三人循環同勝）",
     "source": "報告 p4：若三方互吃 奴隸 +500、皇帝 +100、騎士 +200",
     "adopted": "只在三人模式、且本回合三張牌恰為皇帝、騎士、奴隸時觸發，以特殊分數取代該回合兩兩計分；小丑／平民／奴隸的循環不觸發",
     "basis": "報告只列這三張牌的分數；雙人與 2 對 2 模式不套用"},
    {"item": "2 對 2 陣營戰分隊與對戰",
     "source": "報告 p6：測試「4 人 2v2 陣營戰（皇帝陣營 vs 反抗陣營）」，反抗陣營有奴隸、隊友出小丑",
     "adopted": "皇帝陣營＝皇帝＋騎士，反抗陣營＝奴隸＋小丑；每回合每人與兩名對手各比一次（4 組交叉比較），個人得分加總為隊伍分，隊伍分高者勝",
     "basis": "報告描述的隊伍與隊友組成"},
    {"item": "平民方",
     "source": "報告 p2 列「平民方：4 張平民牌」；學習單 FACTIONS 只有皇帝、奴隸、小丑、騎士",
     "adopted": "不使用平民方，2～4 人從四個陣營隨機分配（create_players 洗牌）",
     "basis": "平民方只有 4 張牌，無法打滿五回合；程式 FACTIONS 不含平民方"},
    {"item": "角色單次技能（奴隸弒君 +1、皇帝君令）",
     "source": "報告 p6 心得提到，但沒有任何數值或觸發條件",
     "adopted": "不實作",
     "basis": "來源沒有可執行的定義，避免發明玩法"},
    {"item": "陣營是否公開",
     "source": "來源未寫；2v2 需要知道隊友",
     "adopted": "陣營公開、手牌與出牌選擇保密",
     "basis": "2v2 心得中玩家依隊友陣營配合出牌"},
    {"item": "同分",
     "source": "報告 p4「依積分排名」，未寫同分",
     "adopted": "同分並列同名次；2v2 隊伍同分為平手",
     "basis": "不另加決勝規則"},
]


class RuleError(Exception):
    def __init__(self, message, code="illegal"):
        super().__init__(message)
        self.message = message
        self.code = code


# ---------------------------------------------------------------- 純函式
def compare_cards(card_a, card_b):
    """第一、二週學習單原樣：回傳 same / a / b / none"""
    if card_a == card_b:
        return "same"
    if card_b in BEATS[card_a]:
        return "a"
    if card_a in BEATS[card_b]:
        return "b"
    return "none"


def resolve_matchup(card_a, card_b):
    """回傳 (結果, A 得分, B 得分)"""
    r = compare_cards(card_a, card_b)
    if r == "a":
        return r, SCORE["win"], 0
    if r == "b":
        return r, 0, SCORE["win"]
    if r == "same":
        return r, SCORE["tie"], SCORE["tie"]
    return r, SCORE["none"], SCORE["none"]


def is_three_way_cycle(cards):
    """三方互吃：恰為皇帝、騎士、奴隸三張"""
    return len(cards) == 3 and set(cards) == CYCLE_CARDS


def pairings(mode, seats_factions):
    """回傳本模式每回合要比較的座位對"""
    seats = [s for s, _ in seats_factions]
    if mode == "team":
        fac = dict(seats_factions)
        a = [s for s in seats if TEAM_OF[fac[s]] == "皇帝陣營"]
        b = [s for s in seats if TEAM_OF[fac[s]] == "反抗陣營"]
        return [(x, y) for x in a for y in b]
    return [(seats[i], seats[j]) for i in range(len(seats)) for j in range(i + 1, len(seats))]


def score_round(mode, played, pairs):
    """played: {seat: 牌}；回傳 (matchups, deltas, cycle)"""
    deltas = {s: 0 for s in played}
    matchups = []
    cycle = mode == "trio" and is_three_way_cycle(list(played.values()))
    for a, b in pairs:
        r, pa, pb = resolve_matchup(played[a], played[b])
        matchups.append({"a": a, "b": b, "ca": played[a], "cb": played[b], "result": r, "pa": pa, "pb": pb})
        if not cycle:
            deltas[a] += pa
            deltas[b] += pb
    if cycle:
        for s, c in played.items():
            deltas[s] = CYCLE_BONUS[c]
    return matchups, deltas, cycle


def rank(entries):
    """entries: [(key, score)] → [{key, score, rank}]，同分並列"""
    ordered = sorted(entries, key=lambda e: -e[1])
    out, prev, r = [], None, 0
    for i, (k, sc) in enumerate(ordered):
        if sc != prev:
            r = i + 1
            prev = sc
        out.append({"key": k, "score": sc, "rank": r})
    return out


# ---------------------------------------------------------------- 牌局
class Game:
    def __init__(self, mode, names, ai, seed=None, factions=None, joker_rng_seed=None):
        if mode not in MODES:
            raise RuleError("未知的模式", "bad_mode")
        n = MODES[mode]["players"]
        if len(names) != n or len(ai) != n:
            raise RuleError(f"{MODES[mode]['label']}需要 {n} 位玩家", "bad_players")
        if all(ai):
            raise RuleError("至少要有一位真人玩家", "bad_players")
        self.mode = mode
        self.rng = random.Random(seed)
        # create_players：隨機分配陣營
        if factions:
            if len(factions) != n or len(set(factions)) != n or any(f not in FACTIONS for f in factions):
                raise RuleError("指定陣營不合法", "bad_factions")
            facs = list(factions)
        elif mode == "team":
            facs = FACTIONS.copy()
            self.rng.shuffle(facs)
        else:
            facs = FACTIONS.copy()
            self.rng.shuffle(facs)
            facs = facs[:n]
        self.next_card_id = 1
        self.players = []
        for seat, (name, f, is_ai) in enumerate(zip(names, facs, ai)):
            hand = [self._card(f)] + [self._card("平民") for _ in range(4)]
            self.players.append({
                "seat": seat, "name": name, "faction": f, "team": TEAM_OF[f] if mode == "team" else None,
                "is_ai": bool(is_ai), "token": None if is_ai else secrets.token_urlsafe(16),
                "hand": hand, "score": 0, "locked": None, "notes": [],
            })
        self.pairs = pairings(mode, [(p["seat"], p["faction"]) for p in self.players])
        self.round = 1
        self.phase = "joker"
        self.joker_used = False
        self.history = []
        self.log = [f"開局：{MODES[mode]['label']}，" + "、".join(f"{p['name']}＝{p['faction']}" for p in self.players)]
        self.version = 1
        self.over = False
        self.result = None
        self._pending_events = []
        self._start_round(initial=True)

    # ---- 基本工具
    def _card(self, t):
        c = {"id": self.next_card_id, "type": t}
        self.next_card_id += 1
        return c

    def player_by_token(self, token):
        if not token:
            return None
        for p in self.players:
            if p["token"] and secrets.compare_digest(p["token"], str(token)):
                return p
        return None

    def joker_seat(self):
        for p in self.players:
            if p["faction"] == "小丑":
                return p["seat"]
        return None

    def joker_available(self):
        """check_joker_available：每局一次、小丑牌仍在小丑方手上"""
        js = self.joker_seat()
        if js is None or self.joker_used or self.over:
            return False
        return any(c["type"] == "小丑" for c in self.players[js]["hand"])

    def waiting(self):
        if self.phase == "joker":
            return [self.joker_seat()]
        if self.phase == "commit":
            return [p["seat"] for p in self.players if p["locked"] is None]
        return []

    def card_count(self):
        return sum(len(p["hand"]) for p in self.players) + sum(len(h["cards"]) for h in self.history)

    # ---- 回合流程
    def _start_round(self, initial=False):
        self.phase = "joker" if self.joker_available() else "commit"
        self._pending_events.append({"type": "round_start", "round": self.round, "phase": self.phase})
        self._run_ai()

    def _bump(self):
        self.version += 1

    def take_events(self):
        ev = self._pending_events
        self._pending_events = []
        return ev

    def apply_joker(self, seat, target, slot):
        """小丑換牌：從 target 未出的牌中盲選一張（slot 由伺服器隨機對應），小丑牌交給 target"""
        if self.over:
            raise RuleError("遊戲已結束", "over")
        if self.phase != "joker":
            raise RuleError("現在不是小丑換牌階段", "bad_phase")
        if seat != self.joker_seat():
            raise RuleError("只有小丑方可以發動換牌", "not_joker")
        if not isinstance(target, int) or not (0 <= target < len(self.players)) or target == seat:
            raise RuleError("請選擇另一位玩家作為交換對象", "bad_target")
        tgt = self.players[target]
        n = len(tgt["hand"])
        if not isinstance(slot, int) or not (0 <= slot < n):
            raise RuleError(f"請從對方 {n} 張牌背中選一張", "bad_slot")
        me = self.players[seat]
        order = list(range(n))
        self.rng.shuffle(order)
        taken = tgt["hand"].pop(order[slot])
        joker_card = next(c for c in me["hand"] if c["type"] == "小丑")
        me["hand"].remove(joker_card)
        me["hand"].append(taken)
        tgt["hand"].append(joker_card)
        self.joker_used = True
        me["notes"].append(f"第 {self.round} 回合：你用小丑牌和 {tgt['name']} 換到「{taken['type']}」")
        tgt["notes"].append(f"第 {self.round} 回合：{me['name']} 用小丑牌換走你的「{taken['type']}」")
        self.log.append(f"第 {self.round} 回合：{me['name']} 翻開小丑牌，與 {tgt['name']} 交換一張牌")
        self._pending_events.append({"type": "joker", "round": self.round, "joker": seat, "target": target,
                                     "private": {seat: {"got": taken["type"]}, target: {"lost": taken["type"]}}})
        self.phase = "commit"
        self._bump()
        self._run_ai()

    def skip_joker(self, seat):
        if self.over or self.phase != "joker":
            raise RuleError("現在不是小丑換牌階段", "bad_phase")
        if seat != self.joker_seat():
            raise RuleError("只有小丑方可以決定是否換牌", "not_joker")
        self._pending_events.append({"type": "joker_skip", "round": self.round, "joker": seat})
        self.phase = "commit"
        self._bump()
        self._run_ai()

    def commit_role_card(self, seat, card_id):
        """秘密出牌：鎖定後不可更改；全員鎖定才揭牌"""
        if self.over:
            raise RuleError("遊戲已結束", "over")
        if self.phase != "commit":
            raise RuleError("小丑方正在決定是否換牌，請稍候", "bad_phase")
        p = self.players[seat]
        if p["locked"] is not None:
            raise RuleError("你已經鎖牌，不能再更改", "already_locked")
        card = next((c for c in p["hand"] if c["id"] == card_id), None)
        if card is None:
            raise RuleError("這張牌不在你的手上", "bad_card")
        p["locked"] = card
        self._pending_events.append({"type": "lock", "round": self.round, "seat": seat})
        self._bump()
        if all(q["locked"] is not None for q in self.players):
            self._reveal()
        else:
            self._run_ai()

    def _reveal(self):
        played = {p["seat"]: p["locked"]["type"] for p in self.players}
        for p in self.players:
            p["hand"].remove(p["locked"])
        matchups, deltas, cycle = score_round(self.mode, played, self.pairs)
        for s, d in deltas.items():
            self.players[s]["score"] += d
        rec = {"round": self.round, "cards": [{"seat": s, "type": t, "id": self.players[s]["locked"]["id"]} for s, t in played.items()],
               "matchups": matchups, "deltas": deltas, "cycle": cycle}
        if self.mode == "team":
            rec["team_deltas"] = {t: sum(deltas[p["seat"]] for p in self.players if p["team"] == t) for t in TEAMS}
        self.history.append(rec)
        for p in self.players:
            p["locked"] = None
        self.log.append(f"第 {self.round} 回合揭牌：" + "、".join(f"{self.players[s]['name']}出{t}" for s, t in played.items())
                        + ("　→ 三方互吃！" if cycle else ""))
        self._pending_events.append({"type": "reveal", "round": self.round, "cards": rec["cards"]})
        self._pending_events.append({"type": "score", "round": self.round, "matchups": matchups, "deltas": deltas,
                                     "cycle": cycle, "team_deltas": rec.get("team_deltas"),
                                     "totals": {p["seat"]: p["score"] for p in self.players}})
        if self.round >= ROUND_LIMIT:
            self._finish()
        else:
            self.round += 1
            self._start_round()

    def _finish(self):
        """score_five_rounds：五回合結算"""
        self.over = True
        self.phase = "over"
        if self.mode == "team":
            team_scores = [(t, sum(p["score"] for p in self.players if p["team"] == t)) for t in TEAMS]
            tr = rank(team_scores)
            winner = "平手" if tr[0]["score"] == tr[1]["score"] else f"{tr[0]['key']}獲勝"
            self.result = {"teams": [{"team": e["key"], "score": e["score"], "rank": e["rank"]} for e in tr],
                           "ranking": self._player_ranking(), "headline": winner}
        else:
            pr = self._player_ranking()
            tops = [self.players[e["seat"]]["name"] for e in pr if e["rank"] == 1]
            headline = f"{tops[0]} 獲勝" if len(tops) == 1 else "、".join(tops) + " 並列第一"
            self.result = {"ranking": pr, "headline": headline}
        self.log.append("五回合結束：" + self.result["headline"])
        self._pending_events.append({"type": "game_over", "result": self.result})

    def _player_ranking(self):
        return [{"seat": e["key"], "score": e["score"], "rank": e["rank"]}
                for e in rank([(p["seat"], p["score"]) for p in self.players])]

    # ---- 電腦玩家：只拿自己的裁切視圖做決定
    def _run_ai(self):
        guard = 0
        while not self.over and guard < 20:
            guard += 1
            if self.phase == "joker":
                js = self.joker_seat()
                if not self.players[js]["is_ai"]:
                    return
                d = ai_joker_decision(self.view(js), self.rng)
                if d is None:
                    self.skip_joker(js)
                else:
                    self.apply_joker(js, d[0], d[1])
                return
            if self.phase == "commit":
                pending = [p for p in self.players if p["is_ai"] and p["locked"] is None]
                if not pending:
                    return
                p = pending[0]
                cid = ai_choose_card(self.view(p["seat"]), self.rng)
                self.commit_role_card(p["seat"], cid)
                return
            return

    # ---- 依身分裁切
    def view(self, viewer=None):
        js = self.joker_seat()
        players = []
        for p in self.players:
            players.append({"seat": p["seat"], "name": p["name"], "faction": p["faction"], "team": p["team"],
                            "is_ai": p["is_ai"], "score": p["score"], "hand_count": len(p["hand"]),
                            "locked": p["locked"] is not None,
                            # 小丑牌的位置是公開資訊（發動時翻開並交給對方，出牌時揭露）
                            "holds_joker_card": any(c["type"] == "小丑" for c in p["hand"])})
        v = {"version": self.version, "mode": self.mode, "mode_label": MODES[self.mode]["label"],
             "round": self.round, "round_limit": ROUND_LIMIT, "phase": self.phase, "waiting": self.waiting(),
             "players": players, "pairs": self.pairs, "history": self.history, "log": self.log[-30:],
             "joker": {"seat": js, "used": self.joker_used, "available": self.joker_available()},
             "over": self.over, "result": self.result, "rules_version": RULES_VERSION}
        if self.mode == "team":
            v["teams"] = [{"team": t, "members": [p["seat"] for p in self.players if p["team"] == t],
                           "score": sum(p["score"] for p in self.players if p["team"] == t)} for t in TEAMS]
        if viewer is not None and 0 <= viewer < len(self.players):
            p = self.players[viewer]
            order = {t: i for i, t in enumerate(CARD_TYPES)}
            v["me"] = {"seat": viewer, "hand": sorted([dict(c) for c in p["hand"]], key=lambda c: (order[c["type"]], c["id"])),
                       "locked": dict(p["locked"]) if p["locked"] else None, "notes": list(p["notes"]),
                       "can_joker": self.phase == "joker" and viewer == js}
        return v


def crop_events(events, viewer):
    out = []
    for e in events:
        e = dict(e)
        priv = e.pop("private", None)
        if priv and viewer in priv:
            e["mine"] = priv[viewer]
        out.append(e)
    return out


# ---------------------------------------------------------------- 電腦玩家
def _opponents(view):
    me = view["me"]["seat"]
    my_team = view["players"][me]["team"]
    return [p for p in view["players"] if p["seat"] != me and (my_team is None or p["team"] != my_team)]


def _unrevealed_special(view, seat):
    """只用公開資料推測：該玩家的陣營牌是否還沒亮過"""
    fac = view["players"][seat]["faction"]
    shown = [c["type"] for h in view["history"] for c in h["cards"] if c["seat"] == seat]
    return fac not in shown


def ai_choose_card(view, rng):
    """電腦只讀自己的視圖：手牌＋公開紀錄，估計每張牌的期望得分"""
    hand = view["me"]["hand"]
    opps = _opponents(view)
    best, best_val = [], None
    for c in hand:
        val = 0.0
        for o in opps:
            n = max(1, o["hand_count"])
            dist = {}
            specials = []
            if _unrevealed_special(view, o["seat"]):
                specials.append(o["faction"])
            if o["holds_joker_card"] and o["faction"] != "小丑":
                specials.append("小丑")
            for s in specials:
                dist[s] = dist.get(s, 0) + 1 / n
            dist["平民"] = max(0.0, 1 - sum(dist.values()))
            for t, pr in dist.items():
                _, a, _b = resolve_matchup(c["type"], t)
                val += pr * a
        # 留牌傾向：特殊牌越晚越該出（剩餘回合少時加權）
        if c["type"] != "平民" and len(hand) > 1:
            val *= 0.85
        val += rng.random() * 30
        if best_val is None or val > best_val:
            best, best_val = [c], val
    return best[0]["id"]


def ai_joker_decision(view, rng):
    """回傳 (target, slot) 或 None。只用公開資料挑還沒亮出陣營牌的對手"""
    rnd = view["round"]
    if rnd < 2 and rng.random() < 0.6:
        return None
    if rnd < 5 and rng.random() < 0.35:
        return None
    cands = [o for o in _opponents(view) if _unrevealed_special(view, o["seat"])] or _opponents(view)
    t = rng.choice(cands)
    return t["seat"], rng.randrange(t["hand_count"])
