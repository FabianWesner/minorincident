"""Sunset Grove Civic Center: static layout. Gameplay tuning is in src/levels/districts/D-CIVIC.ts."""
from sslib.layout import Layout
l = Layout('D-CIVIC', 'Sunset Grove Civic Center', canopy='slab')  # decay canopy as shipped (sslib/layout.py)
# The shipped district was dressed before the entrance-hedge door lane (cfbf895be, 2026-10-08) and never re-dressed.
l.door_lane = False
# Baked before box surfaces carried a height.
l.surface_heights = False
# Asset dimensions the shipped dressing was drawn with (manifest of e18fef0c6, 2026-10-06); later model deliveries were not re-dressed.
l.dressed_dims = {'bld.hospital': (10, 7, 8), 'prop.flower': (0.6320115327835083, 0.39080512523651123, 0.22027122974395752), 'prop.tent': (3, 2, 3)}
l.building('bld.police', -14, -14, 'checkpoint-door', 'Grove Police')
l.building('bld.fire-station', 14, -14, 'station-door', 'Grove Fire Station')
l.building('bld.hospital', -14, 14, 'hospital-door', 'Grove Hospital')
for x in [12,18]: l.place('prop.tent',[x,0,16])
for x in [-3,3]: l.place('prop.traffic-cone',[x,0,12],tier=2,allowed=True)
l.box('checkpoint-barrier','picketWhite',[5,.7,.4],[0,.35,17],2)
l.anchor('objective', [5,0,-8])
l.export()
