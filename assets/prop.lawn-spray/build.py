from sslib.street_frontages import run
from sslib.backyards import sprayer

run('prop.lawn-spray', __file__, recipe=sprayer)
