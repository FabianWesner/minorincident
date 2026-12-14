"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import notices

run("prop.health-posts", __file__, recipe=notices, physics=False)
