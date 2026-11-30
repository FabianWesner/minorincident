#!/usr/bin/env python3
"""Weapon audio pass (PO bug 36, 10-15): adds the recorded weapon sources and cue recipes to assets/audio/imports.json (idempotent).
Usage: python3 tools/audio/weapons_recipes.py <dir with lib.7z, residue/r.zip, reload/*.wav> (for the source hashes)
Sources, all CC0 (the build tool downloads and hash-checks them):
  - The Free Firearm Sound Library (Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney; OGA user bart): real 1911, Walther PPQ, Model 12, Nova, AK-47, PPSh ... recordings
  - SpringySpringo "gun reload sounds": reload and shotgun pump
  - FacadeGaikan "Residue SFX": empty-clip click, barrel whir
Per-class loudness targets live in LEVEL (active-part RMS dBFS, see tools/audio/build.ts); tools/audio/weapon-loudness.ts measures LUFS / true peak."""
import hashlib, json, sys
root = sys.argv[1].rstrip('/')
path = 'assets/audio/imports.json'
d = json.load(open(path))
def sha(p): return hashlib.sha256(open(p, 'rb').read()).hexdigest()
CC0 = ('CC0', 'https://creativecommons.org/publicdomain/zero/1.0/')
FFL = 'Prepared SFX Library/'
FFL_URL = 'https://opengameart.org/content/the-free-firearm-sound-library'
def ffl(name):
    sid = 'fw-' + name.replace('/', '-').replace(' ', '_').replace('.wav', '')
    if sid not in d['sources']:
        d['sources'][sid] = dict(title=f'The Free Firearm Sound Library: {name.split("/")[1]} ({name.split("/")[0]})', author='Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney (OGA: bart)', license=CC0[0], licenseUrl=CC0[1],
            url=FFL_URL, pack='free-firearm-sound-library', downloadUrl='https://opengameart.org/sites/default/files/Prepared%20SFX%20Library.7z', downloadFile='Prepared SFX Library.7z',
            downloadSha256=sha(f'{root}/ffl/lib.7z'), member=FFL + name, sha256=sha(f'{root}/ffl/{FFL}{name}'))
    return sid
def single(sid, title, author, url, pack, dl, file, member, local, ):
    if sid not in d['sources']:
        d['sources'][sid] = dict(title=title, author=author, license=CC0[0], licenseUrl=CC0[1], url=url, pack=pack, downloadUrl=dl, downloadFile=file, downloadSha256=sha(local), member=member, sha256=sha(local))
    return sid
def reload_src(sid, title, f):
    return single(sid, f'gun reload sounds: {title}', 'SpringySpringo', 'https://opengameart.org/content/gun-reload-sounds', 'springyspringo-gun-reload',
        f'https://opengameart.org/sites/default/files/{f}', f, f, f'{root}/reload/{f}')
def residue(name):
    sid = f'residue-{name}'
    if sid not in d['sources']:
        d['sources'][sid] = dict(title=f'Residue SFX: {name}', author='FacadeGaikan', license=CC0[0], licenseUrl=CC0[1], url='https://opengameart.org/content/residue-sfx', pack='residue-sfx',
            downloadUrl='https://opengameart.org/sites/default/files/residue-sfx.zip', downloadFile='residue-sfx.zip', downloadSha256=sha(f'{root}/residue/r.zip'), member=f'residue-sfx/{name}', sha256=sha(f'{root}/residue/residue-sfx/{name}'))
    return sid
def up(r): return f'asetrate={int(48000 * r)},aresample=48000'
# Active-part RMS targets in dBFS (build.ts `level`; the gentle compressor evens the crest first). Louder class = higher number.
LEVEL = dict(melee=-19, handgun=-8, nail=-8, smg=-8, rifle=-8, mg=-8, hunting=-8, shotgun=-8, rocket=-8, minigun=-8, hmg=-8, throw=-21, thump=-18)
# Pre-limiter boost in dB per cue: raises the body and tail against the transient (a gunshot's crest is ~25 dB) so the class gets its loudness inside the -4.4 dBFS sprite ceiling.
BOOST = {'action.weapon.handgun': 22, 'action.weapon.pistol': 30, 'action.weapon.nail-gun': 12, 'action.weapon.firecracker-lure': 3, 'action.weapon.shotgun': 30, 'action.weapon.smg': 22, 'action.ability.turret': 28,
         'action.weapon.assault-rifle': 26, 'action.weapon.hunting-rifle': 30, 'action.weapon.machine-gun': 28, 'action.weapon.army-mg': 28, 'action.weapon.rotary-minigun': 22, 'weapon.hmg': 30, 'action.weapon.rocket-launcher': 7}
def lim(g): return f'volume={g}dB,asoftclip=type=tanh'
def fam(cue, items, level=None, n=4):
    """Four takes (cue, cue.v1..v3) from (source, start, filter) triples; fewer repeat cyclically."""
    for i in range(n):
        src, start, filt = items[i % len(items)]
        r = dict(source=src, start=round(max(0, start), 3))
        if BOOST.get(cue): filt = (filt + ',' if filt else '') + lim(BOOST[cue])
        if filt: r['filter'] = filt
        if level is not None: r['level'] = level
        d['cues'][cue if i == 0 else f'{cue}.v{i}'] = r
O = 0.02  # start a hair before the detected onset
def shots(file, onsets, filt=None): return [(ffl(file), t - O, filt) for t in onsets]
# Picker treatments: starts are measured from the selected recording. The first
# take reproduces the picker; later takes use other shots from the same master.
PUNCH = 'highpass=f=40,acompressor=threshold=-30dB:ratio=6:attack=0.3:release=90:makeup=12,bass=g=6:f=85:w=0.7,asoftclip=type=tanh,alimiter=limit=0.95'
# PO 11-30 (L10 "this sniper I cannot hear at all"): post-PUNCH drive in dB so every shot lands near the army MG (-24 LUFS sprite); see tools/audio/weapon-loudness.ts
DRIVE = {'handgun': 24, 'pistol': 24, 'smg': 13, 'assault-rifle': 9, 'hunting-rifle': 24, 'rotary-minigun': 12}
def picked(cue, file, starts, filt):
    source = ffl(file)
    if cue.split('.')[-1] in DRIVE: filt += f',volume={DRIVE[cue.split(".")[-1]]}dB,asoftclip=type=tanh'
    for i, start in enumerate(starts):
        d['cues'][cue + (f'.v{i}' if i else '')] = dict(source=source, start=start, filter=filt, level=-8)
sw_starts = [0.8013958333333333, 6.2147, 0.7974, 6.2107]
for name in ('handgun', 'pistol'):
    picked('action.weapon.' + name, 'Smith & Wesson 642/V_27P.wav', sw_starts, PUNCH)
# Keep the recorded nail-gun transient, and cut its long wind-down before it can
# read as an electric whine. The outer takes vary pitch by ±3%; the others vary
# only the recorded tail. All four remain 300 ms slices.
for i, (rate, tail) in enumerate([(1.0, 0.11), (0.97, 0.13), (1.03, 0.14), (1.0, 0.12)]):
    d['cues']['action.weapon.nail-gun' + (f'.v{i}' if i else '')] = dict(
        source='s184-nailgun', start=0.05,
        filter=f'highpass=f=120,{up(rate)},afade=t=out:st={tail}:d=0.04,volume=14dB,asoftclip=type=tanh', level=-27.5)
for i, level in enumerate((-24.5, -26.5, -26.8, -26.8)):
    d['cues']['action.weapon.nail-gun' + (f'.v{i}' if i else '')]['level'] = level
# Shotgun: the PO selected the earlier processing chain.
picked('action.weapon.shotgun', 'Model 12/K_22P.wav', [0.82, 7.4233, 0.824, 7.4273], 'bass=g=7:f=110:w=0.8,' + up(0.9) + ',volume=30dB,asoftclip=type=tanh')
d['cues']['weapon.pump'] = dict(source=reload_src('wp-shotguncock', 'shotguncock.wav', 'shotguncock_0.wav'), start=0, level=-17)
for i in range(1, 4): d['cues'][f'weapon.pump.v{i}'] = dict(source='wp-shotguncock', start=0, level=-17, filter=up([0.96, 1.04, 0.92][i - 1]))
# Selected sources and treatments for the remaining gunshots.
picked('action.weapon.smg', 'Carl Gustav M45/G_31P.wav', [0.3062916666666667, 3.4972, 6.7238, 0.3023], PUNCH)
picked('action.weapon.assault-rifle', 'AK-47/C_28P.wav', [0.6071666666666666, 3.2534, 6.0167, 9.1522], PUNCH)
picked('action.weapon.machine-gun', 'AK-47/C_28P.wav', [0.59, 3.2362, 5.9995, 9.135], 'bass=g=5:f=120,' + up(0.88) + ',volume=28dB,asoftclip=type=tanh')
picked('action.weapon.army-mg', 'AK-47/C_28P.wav', [0.58, 3.2262, 5.9895, 9.125], 'bass=g=5:f=110,' + up(0.9) + ',volume=28dB,asoftclip=type=tanh')
picked('action.weapon.hunting-rifle', 'Marlin 336/I_22P.wav', [0.7360208333333333, 6.9997, 0.732, 6.9957], PUNCH)
picked('action.weapon.rotary-minigun', 'PPSh/P_30P.wav', [0.9648541666666667, 4.3832, 8.2386, 11.4173], PUNCH)
fam('weapon.hmg', shots('AR-15/D_32P.wav', [0.70, 5.64], 'bass=g=9:f=90,' + up(0.78)) + shots('Savage 10 .300 Blackout/T_27P.wav', [0.95, 4.96], 'bass=g=9:f=90,' + up(0.78)), LEVEL['hmg'])
fam('action.ability.turret', shots('PPSh/P_30P.wav', [0.96, 4.38, 8.24, 11.42], 'highpass=f=150,' + up(1.1)), LEVEL['smg'])
# minigun barrel whir (looped; AudioService pitches it with the spin); empty click
d['cues']['weapon.minigun-whir'] = dict(source=residue('ventilator.wav'), start=0, level=-24, filter='lowpass=f=2400,bass=g=4:f=120')
# ---- rocket launcher: blast (boom slowed to half speed + shotgun blast under it); whoosh stays synthesized (self-made)
fam('action.weapon.rocket-launcher', [(residue('boom.ogg'), 0, 'bass=g=10:f=90,lowpass=f=2600,' + up(0.55)), (residue('boom.ogg'), 0, 'bass=g=10:f=90,lowpass=f=2200,' + up(0.5)),
    (residue('boom.ogg'), 0, 'bass=g=12:f=80,lowpass=f=2400,' + up(0.48)), (residue('boom.ogg'), 0, 'bass=g=12:f=80,lowpass=f=2100,' + up(0.52))], LEVEL['rocket'])
# ---- throwables: lobbed throw whoosh (existing CC0 bamboo swishes, slower and lower); molotov adds a glass clink
def sw_(i, r, extra=''): return ('swish-%d' % i, 0.0, up(r) + ',lowpass=f=3200' + extra)
fam('action.weapon.grenade', [sw_(0, 0.7), sw_(1, 0.66), sw_(2, 0.72), sw_(3, 0.68)], LEVEL['throw'])
fam('action.weapon.pipe-bomb', [sw_(2, 0.62), sw_(3, 0.6), sw_(0, 0.64), sw_(1, 0.62)], LEVEL['throw'])
fam('action.weapon.smoke-grenade', [sw_(1, 0.6), sw_(0, 0.62), sw_(3, 0.58), sw_(2, 0.6)], LEVEL['throw'])

fam('action.weapon.molotov', [('sfx2-r75-bfh1_glass_hit_01', 0.0, 'highpass=f=1200,' + up(0.9)), sw_(0, 0.66), ('sfx2-r75-bfh1_glass_hit_02', 0.0, 'highpass=f=1200,' + up(0.85)), sw_(1, 0.64)], LEVEL['throw'])
fam('action.weapon.firecracker-lure', shots('Ruger Mark III/R_35P.wav', [0.48, 4.48], 'highpass=f=900,' + up(1.5)), LEVEL['nail'])
# ---- melee swings: heavier tools slower/lower, light blades faster/higher (same CC0 swish takes)
for cue, takes, level in [('knife', [(0, 1.35), (3, 1.3), (1, 1.4), (2, 1.32)], LEVEL['melee'] - 3), ('katana', [(0, 1.5), (1, 1.45), (3, 1.55), (2, 1.5)], LEVEL['melee']),
                          ('nail-bat', [(2, 0.9), (3, 0.88), (1, 0.92), (0, 0.9)], LEVEL['melee']), ('shovel', [(3, 0.78), (2, 0.8), (1, 0.76), (0, 0.78)], LEVEL['melee']),
                          ('police-baton', [(1, 1.1), (0, 1.08), (3, 1.12), (2, 1.1)], LEVEL['melee']), ('fire-axe', [(3, 0.62), (3, 0.6), (3, 0.64), (3, 0.62)], LEVEL['melee'] + 2)]:
    fam(f'action.weapon.{cue}', [('swish-%d' % i, 0.03, up(r)) for i, r in takes], level)
fam('action.ability.ground-slam', [(f'sfx2-k-impactSoft_heavy_00{i}', 0.0, 'bass=g=6:f=80,' + up(0.7)) for i in range(4)], LEVEL['thump'])
# (The other melee weapons keep using the existing flesh.* hit takes through AudioService's fleshLike map: the L1 initial bank is at its 4 MB budget.)
for weapon in ('knife', 'katana', 'fire-axe', 'nail-bat', 'shovel', 'police-baton'):
    for suffix in ('', '.v1', '.v2', '.v3'): d['cues'].pop(f'flesh.{weapon}{suffix}', None)
# ---- reload / empty
d['cues']['weapon.reload'] = dict(source=reload_src('wp-gunreload1', 'gunreload1.wav', 'gunreload1.wav'), start=0.15, level=-24)
d['cues']['weapon.reload-rifle'] = dict(source=reload_src('wp-assaultriflereload1', 'assaultriflereload1.wav', 'assaultriflereload1_0.wav'), start=0.15, level=-24)
d['cues']['weapon.dry'] = dict(source=residue('emptyclip.wav'), start=0, level=-25)
# ---- ranged tails: the room's own decay, taken from the mid-distance Model 12 recording after the bang (street: short slap, interior/tunnel: long and dark, open: faint and short)
k17 = ffl('Model 12/K_17P.wav')
d['cues']['tail.street'] = dict(source=k17, start=1.0, filter='lowpass=f=3200,highpass=f=200', level=-31)
d['cues']['tail.interior'] = dict(source=k17, start=0.98, filter='lowpass=f=1800,aecho=0.8:0.6:45|90|140:0.4|0.3|0.2', level=-27)
d['cues']['tail.open'] = dict(source=k17, start=1.05, filter='lowpass=f=2200', level=-34)
json.dump(d, open(path, 'w'), indent=2); open(path, 'a').write('\n')
print('sources', len(d['sources']), 'cues', len(d['cues']))
