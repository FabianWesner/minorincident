"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import tanker

run("veh.bulk-carrier", __file__, recipe=tanker, physics=False)
