"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import bicycle

run("veh.parcel-cycle", __file__, recipe=bicycle, physics=False)
