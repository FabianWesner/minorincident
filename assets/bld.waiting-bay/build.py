"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import stop

run("bld.waiting-bay", __file__, recipe=stop, physics=False)
