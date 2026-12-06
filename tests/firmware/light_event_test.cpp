#include <cassert>
#include <string>

#include "light_event.h"

using namespace tilehaus;

static std::string kind(const char *service, const char *entity, const char *key) {
  const char *k = light_change(service, entity, key);
  return k ? k : "(none)";
}

int main() {
  // What changed, from the service and the data key.
  assert(kind("light.turn_on", "light.a", nullptr) == "on");
  assert(kind("light.turn_off", "light.a", nullptr) == "off");
  assert(kind("light.toggle", "light.a", nullptr) == "toggle");
  assert(kind("homeassistant.toggle", "light.a", nullptr) == "toggle");
  assert(kind("homeassistant.turn_off", "light.a", nullptr) == "off");
  assert(kind("light.turn_on", "light.a", "brightness") == "brightness");
  assert(kind("light.turn_on", "light.a", "color_temp_kelvin") == "color_temp");
  assert(kind("light.turn_on", "light.a", "rgb_color") == "color");
  assert(kind("light.turn_on", "light.a", "effect") == "on");

  // Only lights.
  assert(kind("homeassistant.toggle", "switch.fan", nullptr) == "(none)");
  assert(kind("number.set_value", "number.vol", "value") == "(none)");
  assert(kind("light.turn_on", "", nullptr) == "(none)");
  assert(kind("light.turn_on", "lightish.x", nullptr) == "(none)");

  // At most one event per light every 2 s, leading edge.
  LightEventThrottle t;
  assert(t.allow("light.a", 1000));
  assert(!t.allow("light.a", 1500));  // a slider drag: muted
  assert(t.allow("light.b", 1500));   // each light on its own
  assert(!t.allow("light.a", 2999));
  assert(t.allow("light.a", 3000));   // the gap has passed
  assert(!t.allow("light.a", 3001));

  // millis() wrapping past 2^32 doesn't mute a light for good.
  LightEventThrottle w;
  assert(w.allow("light.a", 0xFFFFFF00u));
  assert(!w.allow("light.a", 0xFFFFFF00u + 1000u));  // wrapped, still within the gap
  assert(w.allow("light.a", 0xFFFFFF00u + 2000u));   // wrapped, gap passed
  return 0;
}
