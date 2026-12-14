from sslib.street_frontages import run
from sslib.habitats import shelter

run('prop.zoo-shelter', __file__, recipe=shelter, physics=False)
