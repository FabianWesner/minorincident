from sslib.street_frontages import run
from sslib.street_fixtures import hydrant

run('prop.standpipe', __file__, recipe=hydrant)
