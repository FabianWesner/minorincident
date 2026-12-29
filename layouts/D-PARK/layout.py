"""Creekside Park: static layout. Gameplay tuning is in src/levels/districts/D-PARK.ts."""
from sslib.layout import Layout
l = Layout('D-PARK', 'Creekside Park', canopy='slab')  # decay canopy as shipped (sslib/layout.py)
# The shipped district was dressed before the entrance-hedge door lane (cfbf895be, 2026-10-08) and never re-dressed.
l.door_lane = False
# Baked before box surfaces carried a height.
l.surface_heights = False
# Asset dimensions the shipped dressing was drawn with (manifest of e18fef0c6, 2026-10-06); later model deliveries were not re-dressed.
l.dressed_dims = {'prop.flower': (0.6320115327835083, 0.39080512523651123, 0.22027122974395752), 'prop.tent': (3, 2, 3)}
l.building('bld.park-lodge', -14, -14, 'lodge-door', 'Creekside Lodge')
l.box('ball-diamond','sidewalk',[12,.08,12],[14,.02,-14])
for x,z in [(10,-10),(18,-10),(14,-18)]: l.box('base','picketWhite',[.65,.08,.65],[x,.09,z])
l.box('creek','backpackTeal',[20,.05,3],[14,.01,19])
l.box('footbridge','woodWarm',[3,.25,5],[14,.2,19])
for x in [-18,-12]: l.place('prop.picnic-table',[x,0,15])
l.place('prop.tent',[-20,0,20])
l.anchor('objective', [5,0,-8])
l.data['walkable']['excluded'] = [[[4, 17.5], [12.5, 17.5], [12.5, 20.5], [4, 20.5], [4, 17.5]], [[15.5, 17.5], [24, 17.5], [24, 20.5], [15.5, 20.5], [15.5, 17.5]]]
l.export()
