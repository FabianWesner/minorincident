"""Correctly rounded sin/cos for layout data that is written to JSON as doubles.

The platform libm is not correctly rounded everywhere: Blender's Python on macOS returns cos(5.560992490207637) one ulp away
from glibc and from the exact value, so a layout built on the Mac differed from the committed one in the last digit of a few
rotated visualAabb values (D-CURE: 4 trees). The exact value rounded once to a double is the same on every host, and it is
what D-CURE's committed layout holds. Other districts (D-CROSSING) were baked on the Mac and hold macOS libm digits, so this is
opt-in per district (Layout.exact_trig). Evaluated with Decimal at 70 digits after reducing by 2*pi.
"""
from decimal import Decimal, localcontext
import math

_PI = Decimal('3.14159265358979323846264338327950288419716939937510582097494459230781640628620899863')
_EPS = Decimal(10) ** -58


def _series(x, start, first):
    term, total, n = first, first, start
    while abs(term) > _EPS:
        term = -term * x * x / ((n + 1) * (n + 2))
        total += term
        n += 2
    return total


def _reduced(x):
    if not math.isfinite(x): return None
    d = Decimal(x)
    tau = 2 * _PI
    return d - tau * (d / tau).to_integral_value()


def sin(x):
    with localcontext() as ctx:
        ctx.prec = 70
        d = _reduced(x)
        return math.sin(x) if d is None else float(_series(d, 1, d))


def cos(x):
    with localcontext() as ctx:
        ctx.prec = 70
        d = _reduced(x)
        return math.cos(x) if d is None else float(_series(d, 0, Decimal(1)))
