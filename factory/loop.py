"""Bounded repair loop for the software factory (Station 2 -> 3 -> 4)."""

from typing import Callable, Tuple


def run(
    build: Callable[[str], None],
    prove: Callable[[], Tuple[bool, str]],
    review: Callable[[], Tuple[int, str]],
    rounds: int = 3,
) -> Tuple[int, str]:
    """Run build/prove/review up to ``rounds`` times, stopping on repeated failure."""
    notes = ""
    seen: set[str] = set()

    for n in range(1, rounds + 1):
        build(notes)
        ok, notes = prove()
        if ok:
            score, notes = review()
            if score == 5:
                return n, "ready for a person"
        if notes in seen:
            return n, "stuck: same problem twice"
        seen.add(notes)

    return rounds, "stop: out of rounds"
