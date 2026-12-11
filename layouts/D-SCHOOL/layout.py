"""Sunset Grove Elementary: static layout. Gameplay tuning is in src/levels/districts/D-SCHOOL.ts."""
from sslib.layout import Layout
l = Layout('D-SCHOOL', 'Sunset Grove Elementary', canopy='stripped')  # decay canopy as shipped (sslib/layout.py)
# The shipped district was dressed before the entrance-hedge door lane (cfbf895be, 2026-10-08) and never re-dressed.
l.door_lane = False
# Baked before box surfaces carried a height.
l.surface_heights = False
# Asset dimensions the shipped dressing was drawn with (manifest of e18fef0c6, 2026-10-06); later model deliveries were not re-dressed.
l.dressed_dims = {'bld.school': (12, 6, 8), 'bld.gym': (10, 5, 8), 'prop.flower': (0.6320115327835083, 0.39080512523651123, 0.22027122974395752)}
l.building('bld.school', -14, -14, 'school-entrance', 'Sunset Grove Elementary')
l.building('bld.gym', 14, -14, 'gym-door', 'Sunset Grove Gym')
l.box('playground','sidewalk',[16,.08,13],[-14,.01,15])
for x in [-18,-10]:
    l.box('swing-upright','policeBlue',[.25,3,.25],[x,1.5,15])
l.box('swing-beam','schoolBusYellow',[8.4,.3,.3],[-14,3,15])
l.box('slide','survivorRed',[2,.25,5],[-14,1.1,17])
l.box('basketball-court','backpackTeal',[14,.06,14],[15,.025,15])
l.anchor('objective', [5,0,-8])
l.export()
