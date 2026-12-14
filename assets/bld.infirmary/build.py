"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import infirmary

run("bld.infirmary", __file__, recipe=infirmary, physics=False)
