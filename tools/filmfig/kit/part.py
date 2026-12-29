"""What every part of a figure hands over: body, face, garment, hair. Rules and examples: figures/SCHEMA.md.
All points in metres in Blender axes: x to his left, y to his BACK (the nose points to -y), z up, sole at 0."""
from dataclasses import dataclass, field
from typing import Any
import numpy as np


@dataclass
class Piece:
    """one mesh. Anything that has a value per point is a FUNCTION of points (n, 3), because the pipeline reduces meshes after they are made"""
    name: str                       # pieces of one name become one mesh; ends in L or R when there are two: 'sleeveL'
    V: Any                          # (n, 3) metres
    F: Any                          # faces, outward; kit.wear.Faces may carry .uv (one per corner) and .keep (do not recalculate the normals)
    mat: str                        # role in the part's `mats`
    weigh: Any = 'near'             # (P, near) -> {joint: (n,)}, near = rig.Weights of the skin; or a joint's name = rigid; or 'near' = weights of the nearest skin; or the finished dict when reduce = 1 and strip
    host: str = None                # film pass only: the game piece this detail is baked onto (stitches, loose threads)
    sub: int = 0                    # subdivision steps of the film model
    tint: Any = None                # None, '#rrggbb', or P -> (n, 3) linear colour (or that array when reduce = 1 and strip); it replaces the colour of the material
    press: Any = None               # film pass only: (P, N) -> P, fine relief after the subdivision
    attrs: dict = field(default_factory=dict)   # named values per point for the material: {'dirt': (n,)}; hair: 'normal', '_FLOW', '_SWAY' (n, 3), kept as they are
    strip: bool = False             # its uv layout is made by hand and stays (tubes, bands, eyes)
    reduce: float = 1.              # share of the triangles the game model keeps
    density: float = 1.             # texels against the average; 0 = no place in the atlas (hair on the shared strand sheet)
    moves: Any = None               # None; 'skin' = rides on the face skin through all shapes; P -> {shape: (n, 3) metres}; or that dict itself when reduce = 1 and strip
    area: int = 0                   # which colour of a palette it wears (kit/areas.py); 0 = always its own
    far: str = 'melt'               # distance models: 'melt' into the one skin, 'drop', or 'own' = Result.far brings its own


@dataclass
class Moving:
    """one hanging or soft part for filmmotion/life/rig.ts, which finds `on` through the vertex attribute _PIECE. Units of `more`: SCHEMA.md, 4"""
    kind: str                       # strand, own, ring, locks, flap, blob
    look: str                       # name in life/tune.ts: cord, hood, skirt, vest, sleeve, ribs ...
    name: str
    parent: str                     # joint
    on: tuple = ()                  # names of pieces of this part
    more: dict = field(default_factory=dict)    # joints, levels, columns, hits, root, tip, at, size, most, whorl, groups ...


@dataclass
class Result:
    pieces: list = field(default_factory=list)
    mats: dict = field(default_factory=dict)    # role -> dict(cloth='knit', color='#5b524d', **settings that differ from kit/materials.json)
    hides: Any = None               # bool per vertex of the body: skin nobody can see, in any pose
    skin: Any = None                # {joint: (n,)} -> the same: changes the weights of the body under this part
    under: Any = None               # (n,) metres per vertex of the body: how far the skin steps back below cloth
    stain: Any = None               # (share per body vertex 0..1, '#rrggbb'): colour of the skin under beard and hair
    moving: list = field(default_factory=list)
    solids: list = field(default_factory=list)  # bodies that hair and cloth cannot enter: (name, joint, end joint or point, names of pieces[, share of its measured width and depth])
    bones: list = field(default_factory=list)   # new joints: (name, parent, head, tail)
    outline: str = ''               # one word for the outline code, only parts that change the silhouette: 'hoodie', 'bun'
    far: dict = field(default_factory=dict)     # level 1, 2 -> list of Piece, when the part makes its own distance model (hair)
    tears: list = field(default_factory=list)   # skin shown on purpose, for the checks: (one end, other end, radius), metres, axes of the file
    notes: dict = field(default_factory=dict)   # numbers for the log and the checks


def check(r, n_body, film, what):
    """stops with a sentence instead of a broken figure half an hour later"""
    game = {p.name for p in r.pieces if not p.host}
    for p in r.pieces:
        say = lambda t: ValueError(f'{what}/{p.name}: {t}')
        V = np.asarray(p.V, float)
        if V.ndim != 2 or V.shape[1] != 3 or not np.isfinite(V).all(): raise say('points are not finite (n, 3)')
        if np.abs(V).max() > 4: raise say(f'{np.abs(V).max():.0f} m away: not in metres?')
        if len(p.F) and max(max(f) for f in p.F) >= len(V): raise say('a face names a point that does not exist')
        if p.host and p.host not in game: raise say(f'its host {p.host} does not exist')
        if p.host and not film: raise say('a detail with a host belongs to the film pass')
        if (isinstance(p.moves, dict) or isinstance(p.weigh, dict) or isinstance(p.tint, np.ndarray)) and not (p.strip and p.reduce == 1): raise say('arrays instead of functions need reduce=1 and strip')
        if p.mat not in r.mats: raise say(f'role {p.mat} is missing in mats')
    for m in r.moving:
        if not set(m.on) <= game: raise ValueError(f'{what}: moving part {m.name} hangs on {set(m.on) - game}')
    for n in ('hides', 'under'):
        a = getattr(r, n)
        if a is not None and len(a) != n_body: raise ValueError(f'{what}: {n} has {len(a)} values, the body has {n_body} points')
    return r
