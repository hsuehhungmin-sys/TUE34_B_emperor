"""皇帝遊戲 3D｜Flask 權威伺服器

JSON API
  POST /api/new      開局 {mode, names, ai}；測試模式可加 seed、factions
  GET  /api/state    取狀態 ?game=&token=（沒有 token 只給公開視圖）
  POST /api/action   提交動作 {game, token, version, action_id, type: commit|joker|joker_skip, ...}
  POST /api/restart  同一批玩家重開 {game}
  GET  /api/rules    克制表、計分與版本說明
"""
import os
import secrets
import threading

from flask import Flask, jsonify, render_template, request

import rules
from rules import Game, RuleError, crop_events

app = Flask(__name__)
app.json.ensure_ascii = False
app.json.sort_keys = False
TEST_MODE = os.environ.get("EMPEROR_TEST") == "1"
PORT = int(os.environ.get("EMPEROR_PORT", "5113"))

GAMES = {}
SETUPS = {}
SEEN_ACTIONS = {}
LOCK = threading.Lock()


def err(message, code, status, game=None, viewer=None):
    body = {"ok": False, "error": message, "code": code}
    if game is not None:
        body["state"] = game.view(viewer)
    return jsonify(body), status


def _create(gid, setup):
    g = Game(setup["mode"], setup["names"], setup["ai"], seed=setup.get("seed"), factions=setup.get("factions"))
    GAMES[gid] = g
    SEEN_ACTIONS[gid] = set()
    tokens = {str(p["seat"]): p["token"] for p in g.players if p["token"]}
    return g, tokens


def _start_payload(gid, g, tokens):
    # 開局時電腦玩家可能已經鎖牌：只回傳公開事件
    return {"ok": True, "game": gid, "tokens": tokens, "state": g.view(None),
            "events": crop_events(g.take_events(), None)}


@app.get("/")
def index():
    return render_template("index.html", test_mode=TEST_MODE)


@app.get("/api/rules")
def api_rules():
    return jsonify({"beats": rules.BEATS, "cards": rules.CARD_TYPES, "desc": rules.CARD_DESC,
                    "score": rules.SCORE, "cycle_bonus": rules.CYCLE_BONUS, "teams": rules.TEAMS,
                    "modes": rules.MODES, "rounds": rules.ROUND_LIMIT,
                    "provisional": rules.PROVISIONAL_RULES, "version": rules.RULES_VERSION, "test_mode": TEST_MODE})


@app.post("/api/new")
def api_new():
    data = request.get_json(silent=True) or {}
    mode = data.get("mode", "duel")
    names = data.get("names") or []
    ai = data.get("ai") or [False] * len(names)
    if mode not in rules.MODES or not isinstance(names, list) or not isinstance(ai, list) or len(ai) != len(names):
        return err("開局資料格式錯誤", "bad_request", 400)
    setup = {"mode": mode, "names": [str(n).strip()[:10] or f"玩家{i + 1}" for i, n in enumerate(names)],
             "ai": [bool(x) for x in ai]}
    if TEST_MODE:
        for k in ("seed", "factions"):
            if k in data:
                setup[k] = data[k]
    gid = secrets.token_hex(6)
    with LOCK:
        try:
            g, tokens = _create(gid, setup)
        except RuleError as e:
            return err(e.message, e.code, 400)
        SETUPS[gid] = setup
        return jsonify(_start_payload(gid, g, tokens))


@app.post("/api/restart")
def api_restart():
    data = request.get_json(silent=True) or {}
    gid = data.get("game")
    with LOCK:
        if gid not in SETUPS:
            return err("找不到這一局", "no_game", 404)
        setup = dict(SETUPS[gid])
        if not (TEST_MODE and data.get("keep_seed")):
            setup.pop("seed", None)
            setup.pop("factions", None)
        g, tokens = _create(gid, setup)
        return jsonify(_start_payload(gid, g, tokens))


@app.get("/api/state")
def api_state():
    gid = request.args.get("game")
    with LOCK:
        g = GAMES.get(gid)
        if g is None:
            return err("找不到這一局", "no_game", 404)
        p = g.player_by_token(request.args.get("token"))
        return jsonify({"ok": True, "state": g.view(p["seat"] if p else None)})


@app.post("/api/action")
def api_action():
    data = request.get_json(silent=True) or {}
    gid = data.get("game")
    with LOCK:
        g = GAMES.get(gid)
        if g is None:
            return err("找不到這一局", "no_game", 404)
        p = g.player_by_token(data.get("token"))
        viewer = p["seat"] if p else None
        aid = data.get("action_id")
        if aid and aid in SEEN_ACTIONS[gid]:
            return err("這個動作已經送出過了", "duplicate", 409, g, viewer)
        if data.get("version") != g.version:
            return err("畫面不是最新狀態，已重新同步", "stale", 409, g, viewer)
        if p is None:
            return err("身分驗證失敗：請先交棒並確認身分", "bad_token", 403, g, None)
        typ = data.get("type")
        g.take_events()
        try:
            if typ == "commit":
                g.commit_role_card(p["seat"], data.get("card_id"))
            elif typ == "joker":
                g.apply_joker(p["seat"], data.get("target"), data.get("slot"))
            elif typ == "joker_skip":
                g.skip_joker(p["seat"])
            else:
                return err("未知的動作", "bad_request", 400, g, viewer)
        except RuleError as e:
            g.take_events()
            return err(e.message, e.code, 400, g, viewer)
        if aid:
            SEEN_ACTIONS[gid].add(aid)
        return jsonify({"ok": True, "events": crop_events(g.take_events(), viewer), "state": g.view(viewer)})


if TEST_MODE:
    @app.get("/api/test/peek_all")
    def api_test_peek():
        """測試專用（只在 EMPEROR_TEST=1 時存在）：核對牌數守恆"""
        g = GAMES.get(request.args.get("game"))
        if g is None:
            return err("找不到這一局", "no_game", 404)
        return jsonify({"hands": [[c["type"] for c in p["hand"]] for p in g.players], "total": g.card_count()})


if __name__ == "__main__":
    print(f"皇帝遊戲 3D：http://127.0.0.1:{PORT}  {'（測試模式）' if TEST_MODE else ''}")
    app.run(host="127.0.0.1", port=PORT, debug=False, threaded=True)
