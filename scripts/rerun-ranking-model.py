"""Offline step of scripts/apply-testing.mjs.
Reruns the Ritz Algorithm with real 2027 testing, then rebuilds Modified Consensus inputs and the
comparisons for Consensus, Modified Consensus, and the Ritz Algorithm.
Needs the private model files (DRAFT_MODEL_DIR, default: the draft-eligibility folder beside the repo).
Reads the databases read-only. Writes data/rankings.json and data/current/nfl_projections.json in the repo."""
import os, sys, json, pickle, copy, collections
sys.dont_write_bytecode = True
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL_DIR = os.environ.get('DRAFT_MODEL_DIR') or os.path.join(os.path.dirname(ROOT), 'draft-eligibility')
sys.path.insert(0, os.path.join(MODEL_DIR, 'comps'))
sys.path.insert(0, os.path.join(MODEL_DIR, 'own_board'))
import numpy as np
import model as m
from athscore import score as athletic_score

board = json.load(open(os.path.join(ROOT, 'data', 'board.json')))['players']
BM = {b['id']: b for b in board}
rankings_path = os.path.join(ROOT, 'data', 'rankings.json')
rankings = json.load(open(rankings_path))
W = float(rankings.get('modifiedModelWeight', 0.17))
ref = json.load(open(os.path.join(ROOT, 'data', 'current', 'athleticism_reference.json')))
G = {'S/CB': 'CB', 'LB/EDGE': 'EDGE', 'OT/IOL': 'IOL'}

tested = {}
for b in board:
    d = {'forty': b.get('forty'), 'vertical': b.get('vertical'), 'broad_jump': b.get('broadJump'), 'cone': b.get('cone'),
         'shuttle': b.get('shuttle'), 'bench': b.get('bench'), 'wt': b.get('weightLbs')}
    r = athletic_score(ref, G.get(b['posGroup'], b['posGroup']), d)
    if r:
        tested[b['id']] = r[0]
print('model: tested prospects on the board:', len(tested))

# ---------- Ritz Algorithm ----------
import rank_model as rm
D = copy.deepcopy(rm.D)
P = [p for p in D['pros'] if p['id'] in BM]
for p in P:
    b = BM[p['id']]
    p['ath'] = tested.get(p['id'])
    if b.get('heightIn'): p['ht'] = b['heightIn']
    if b.get('weightLbs'): p['wt'] = b['weightLbs']
weights = json.load(open(os.path.join(MODEL_DIR, 'own_board', 'backtest.json')))['weights']
mo = rm.Model([r for r in D['hist'] if 2001 <= r['year'] <= 2021])
pred = rm.blend(mo.predict(P), weights)
scores = {p['id']: float(pred[i] * rm.PREMIUM[p['group']]) for i, p in enumerate(P)}
for pid, s in scores.items():
    row = rankings['players'].setdefault(pid, {'baselineRank': None})
    row['score'] = round(s, 6)
missing = [b['name'] for b in board if b['id'] not in scores]
if missing:
    print('model: no model inputs for', len(missing), 'players:', ', '.join(missing[:10]))

# ---------- comparisons ----------
OUT = os.path.join(MODEL_DIR, 'own_board')
Dp = pickle.load(open(os.path.join(OUT, 'data_enriched.pkl'), 'rb'))
PP = {r['id']: r for r in Dp['pros']}
orig = {q['id']: q for q in m.prospects()}
OLD = {p['id']: p for p in json.load(open(m.PROSPECTS))['prospects']}
new_path = os.path.join(os.path.dirname(MODEL_DIR), 'draft-expand', 'new_model_prospects.json')
NEW = {p['id']: p for p in json.load(open(new_path))} if os.path.exists(new_path) else {}
enabled = set(json.load(open(os.path.join(MODEL_DIR, 'comps', 'work', 'model_out.json')))['enabled'])
enabled.discard('honors')

def query(pid):
    b = BM[pid]; p = PP.get(pid)
    if pid in orig:
        q = dict(orig[pid]); E = q['E']
    else:
        old = OLD.get(pid) or NEW.get(pid)
        x = dict(old['x']) if old and old.get('x') else dict((p or {}).get('x_original', (p or {}).get('x') or {}))
        x = {k: v for k, v in x.items() if not k.startswith('c_adv_')}
        E = b.get('aggregatedRank') or round(b.get('sortRank') or 200)
        if b.get('unranked'): E = m.unranked_slot(b)
        g = (p or {}).get('group') or b['posGroup']
        key = m.STYLE.get(g, (None,))[0]
        q = {'kind': 'prospect', 'id': pid, 'name': b['name'], 'group': g, 'ht': (p or {}).get('ht') or b.get('heightIn'),
             'wt': (p or {}).get('wt') or b.get('weightLbs'), 'x': x if x.get('has_college') else {},
             'cstyle': (p or {}).get('cstyle') or {}, 'nstyle': {}, 'ath': None, 'age': b.get('age'), 'E': E, 'arch': None,
             'align': None, 'honors': None,
             'ctx': {k: v for k, v in ((p or {}).get('ctx') or {}).items() if k in m.packs.CONTEXT_SCALES and v is not None} or None}
    q['ath'] = tested.get(pid)
    if b.get('heightIn'): q['ht'] = b['heightIn']
    if b.get('weightLbs'): q['wt'] = b['weightLbs']
    return q, E

Q, E0 = {}, {}
for b in board:
    Q[b['id']], E0[b['id']] = query(b['id'])

def run(order_ids, Emap, prod_w=None):
    saved = m.BLOCKS['prod']
    if prod_w is not None:
        m.BLOCKS['prod'] = (saved[0], prod_w)
    used = collections.Counter(); res = {}
    for pid in order_ids:
        q = Q[pid]; E = Emap[pid]
        pool = m.POOL[q['group']]
        pj = m.project(q, E, [c for c in pool if c['year'] <= 2021], enabled)
        rows = {}
        for kind in ('ceiling', 'floor'):
            avoid = {rows['ceiling']['name']} if kind == 'floor' and rows.get('ceiling') else set()
            ch = m.choose(q, E, pj, kind, pool, used, avoid, enabled)
            if not ch:
                rows[kind] = None; continue
            best, cands = ch; c = best[1]; used[c['name']] += 1
            st = m.strongest(q, best, cands)
            rows[kind] = {'name': c['name'], 'tip': m.comp_tip(kind, c['name'], st, set(best[2]) | {'slot'}, q['group'])}
        res[pid] = rows
    m.BLOCKS['prod'] = saved
    return res

def pair(rows, i):
    return ((rows[i]['ceiling'] or {}).get('name'), (rows[i]['floor'] or {}).get('name'))

ids = [b['id'] for b in board]
by_e0 = sorted(ids, key=lambda i: E0[i])
base = run(by_e0, E0)

proj_path = os.path.join(ROOT, 'data', 'current', 'nfl_projections.json')
proj = json.load(open(proj_path))
published = proj['prospects']
# Consensus comparisons change only for players with real testing; everyone else keeps the published comparison.
changed_consensus = 0
for pid in tested:
    if pid not in published or not base[pid]['ceiling'] or not base[pid]['floor']:
        continue
    row = published[pid]
    if (row.get('ceiling'), row.get('floor')) != pair(base, pid):
        changed_consensus += 1
    row['ceiling'], row['floor'] = base[pid]['ceiling']['name'], base[pid]['floor']['name']
    row['ceilingTip'], row['floorTip'] = base[pid]['ceiling']['tip'], base[pid]['floor']['tip']
json.dump(proj, open(proj_path, 'w'), ensure_ascii=False, separators=(',', ':'))

# Source ranks among the players on the board.
scored = sorted([i for i in ids if rankings['players'].get(i, {}).get('score') is not None],
                key=lambda i: (-rankings['players'][i]['score'], BM[i]['name']))
unscored = [i for i in ids if i not in set(scored)]
ritz = {pid: n for n, pid in enumerate(scored + unscored, 1)}
base_order = sorted(ids, key=lambda i: (rankings['players'].get(i, {}).get('baselineRank') or 9999, BM[i]['name']))
baseline = {pid: n for n, pid in enumerate(base_order, 1)}
blend = {i: (1 - W) * baseline[i] + W * ritz[i] for i in ids}
mod_order = sorted(ids, key=lambda i: (blend[i], baseline[i], BM[i]['name']))
modified = {pid: n for n, pid in enumerate(mod_order, 1)}

comps = rankings.setdefault('comps', {})
for label, ranks, pw in (('modified', modified, 1 - 0.5 * W), ('ritz', ritz, 0.5)):
    E = {i: min(257, ranks[i]) for i in ids}
    # Ties at the capped slot keep Ritz Algorithm order, matching the original export.
    order = sorted(ids, key=lambda i: (E[i], ritz[i]))
    rows = run(order, E, pw)
    badj = run(by_e0, E0, pw)
    out = {}
    for i in ids:
        if pair(rows, i) == pair(badj, i):
            continue  # same as the consensus comparison, so the site shows the published one
        out[i] = {'ceiling': rows[i]['ceiling']['name'], 'floor': rows[i]['floor']['name'],
                  'ceilingTip': rows[i]['ceiling']['tip'], 'floorTip': rows[i]['floor']['tip']}
    comps[label] = out
    print('model:', label, 'comparisons stored', len(out))
json.dump(rankings, open(rankings_path, 'w'), ensure_ascii=False, separators=(',', ':'))
print('model: consensus comparisons changed for tested players:', changed_consensus)
