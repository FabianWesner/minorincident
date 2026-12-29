from sslib.street_frontages import run
from sslib.habitats import feeder

run('prop.zoo-feeder', __file__, recipe=feeder, physics=False)
