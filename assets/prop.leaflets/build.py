"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import bills

run("prop.leaflets", __file__, recipe=bills, physics=False)
