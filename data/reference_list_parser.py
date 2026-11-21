"""Reference parser for Sigdex / Warhammer AoS app list exports. Port to TypeScript (Step 6).
parse(text, meta) returns a structured list; total(list) must equal list["points"].
"""
import re, json

PTS = re.compile(r'^(.*?)\s*\((\d+)(?:\s*points?)?\)\s*$', re.I)
HDR = re.compile(r'(\d{3,4})\s*/\s*(\d{3,4})\s*pts')

def pts_split(s):
    m = PTS.match(s)
    return (m.group(1).strip(), int(m.group(2))) if m else (s.strip(), None)

def split_tactics(s):
    s = s.strip()
    parts = [p.strip() for p in s.split(',')] if ',' in s else re.split(r'\s+and\s+', s)
    out = []
    for p in parts:
        out += [x.strip() for x in re.split(r'\s+and\s+', p)] if ' and ' in p and ',' not in s and False else [p]
    return [p for p in out if p]

def parse(text, meta):
    lines = [l.strip() for l in text.replace('\u200e', '').split('\n')]
    lines = [l for l in lines if l and not set(l) <= set('-')]
    hi = next(i for i, l in enumerate(lines) if HDR.search(l))
    m = HDR.search(lines[hi])
    L = dict(name=HDR.sub('', lines[hi]).strip(), points=int(m.group(1)),
             posted=meta['posted'], posted_by=meta['posted_by'], source=None,
             faction=None, battle_formation=None, battle_formation_points=None,
             army_of_renown=None, generals_handbook=None, drops=None, wounds=None,
             spell_lore=None, prayer_lore=None, manifestation_lore=None,
             manifestation_lore_points=None, battle_tactics=[], faction_terrain=None,
             regiments=[], regiments_of_renown=[], unparsed=[])
    rest = lines[hi + 1:]
    # footer / source
    for l in rest:
        if l.startswith('Created with'):
            L['source'] = 'Sigdex' if 'Sigdex' in l else 'Warhammer Age of Sigmar: The App'
    rest = [l for l in rest if not re.match(r'^(Created with|App( Version)?:|Server Version:|Data Version:)', l)]

    # faction / formation (first one or two lines)
    first = rest.pop(0)
    parts = [p.strip() for p in first.split('|')]
    if parts[0].startswith('Grand Alliance'):
        L['faction'], L['battle_formation'] = parts[1], parts[2]
    elif len(parts) == 2:
        L['faction'], L['army_of_renown'] = parts
        if rest and rest[0] == 'Army of Renown': rest.pop(0)
    else:
        L['faction'] = parts[0]
        L['battle_formation'], L['battle_formation_points'] = pts_split(rest.pop(0))

    section = 'header'; cur = None; unit = None
    def new_section(name):
        nonlocal cur, unit
        cur = dict(name=name, units=[]); unit = None
        L['regiments'].append(cur)
    for l in rest:
        if re.match(r"^General's Handbook", l):
            L['generals_handbook'] = l.replace("General's Handbook", '').strip(); continue
        mm = re.match(r'^Drops:\s*(\d+)', l)
        if mm: L['drops'] = int(mm.group(1)); continue
        mm = re.match(r'^Wounds:\s*(\d+)', l)
        if mm: L['wounds'] = int(mm.group(1)); continue
        mm = re.match(r'^Spell Lore\s*-\s*(.*)', l)
        if mm: L['spell_lore'] = mm.group(1).strip(); continue
        mm = re.match(r'^Prayer Lore\s*-\s*(.*)', l)
        if mm: L['prayer_lore'] = mm.group(1).strip(); continue
        mm = re.match(r'^Manifestation Lore\s*-\s*(.*)', l)
        if mm:
            L['manifestation_lore'], L['manifestation_lore_points'] = pts_split(mm.group(1)); continue
        mm = re.match(r'^Battle Tactics? Cards?:\s*(.*)', l, re.I)
        if mm:
            t = mm.group(1).strip()
            L['battle_tactics'] = [x.strip() for x in (t.split(',') if ',' in t else re.split(r'\s+and\s+', t)) if x.strip()]
            continue
        if l == "General's Regiment" or re.match(r'^Regiment \d+$', l):
            new_section(l); section = 'reg'; continue
        if l == 'Faction Terrain':
            section = 'terrain'; continue
        if l == 'Regiments of Renown':
            section = 'ror'; L['regiments_of_renown'] = []; continue
        if re.match(r'^Auxiliar', l):
            new_section(l); section = 'reg'; continue
        if section == 'header':
            L['unparsed'].append(l); continue
        if section == 'ror':
            n, p = pts_split(l)
            if p is not None: L['regiments_of_renown'].append(dict(name=n, points=p, units=[]))
            else: L['regiments_of_renown'][-1]['units'].append(n)
            continue
        if section == 'terrain':
            n, p = pts_split(l)
            L['faction_terrain'] = dict(name=n, points=p); continue
        # regiment content
        if l.startswith('•'):
            tag = l.lstrip('•').strip()
            if unit is None: L['unparsed'].append(l); continue
            if tag == 'General': unit['general'] = True
            elif tag == 'Reinforced': unit['reinforced'] = True
            else:
                en, ep = pts_split(tag); unit['enhancements'].append(dict(name=en, points=ep))
            continue
        n, p = pts_split(l)
        unit = dict(name=n, points=p, general=False, reinforced=False, enhancements=[])
        cur['units'].append(unit)
    return L

def total(L):
    t = sum((u['points'] or 0) + sum(e['points'] or 0 for e in u['enhancements']) for r in L['regiments'] for u in r['units'])
    t += sum(r['points'] for r in L['regiments_of_renown'])
    t += (L['faction_terrain'] or {}).get('points') or 0
    t += L['battle_formation_points'] or 0
    t += L['manifestation_lore_points'] or 0
    return t
