#include <cassert>
#include <string>

#include "tile_condition.h"

using namespace tilehaus;

int main() {
  // No condition: always shown, whatever the state.
  assert(condition_met(kCondNone, "", ""));
  assert(condition_met(kCondNone, "on", "off"));

  // Is: any of a comma list, ignoring case and spaces.
  assert(condition_met(kCondIs, "on", "on"));
  assert(!condition_met(kCondIs, "on", "off"));
  assert(condition_met(kCondIs, "open, opening", "opening"));
  assert(condition_met(kCondIs, "Home", "home"));
  assert(!condition_met(kCondIs, "on", ""));  // no state yet: hidden

  // Is not: the opposite.
  assert(condition_met(kCondIsNot, "off", "on"));
  assert(!condition_met(kCondIsNot, "off,unavailable", "unavailable"));
  assert(condition_met(kCondIsNot, "not_home", "home"));

  // Above / below: numbers only; anything else hides.
  assert(condition_met(kCondAbove, "25", "25.5"));
  assert(!condition_met(kCondAbove, "25", "25"));
  assert(condition_met(kCondBelow, "20", "19.9"));
  assert(!condition_met(kCondBelow, "20", "unavailable"));
  assert(!condition_met(kCondAbove, "20", ""));
  assert(!condition_met(kCondAbove, "warm", "30"));
  assert(!condition_met(kCondAbove, "20", "30abc"));
  assert(condition_met(kCondBelow, " -5 ", "-10"));

  // An op from a newer deck never hides a tile.
  assert(condition_met(99, "x", "y"));
  return 0;
}
