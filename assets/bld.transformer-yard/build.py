"""Three authored tiers. Blender +X forward, Z up."""
from sslib.street_frontages import run
from sslib.service_road import transformers

run("bld.transformer-yard", __file__, recipe=transformers, physics=False)
