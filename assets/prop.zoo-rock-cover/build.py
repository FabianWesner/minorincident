from sslib.street_frontages import run
from sslib.habitats import rock_cover

run('prop.zoo-rock-cover', __file__, recipe=rock_cover, physics=False)
