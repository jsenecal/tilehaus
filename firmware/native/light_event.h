#pragma once
#include <cstdint>
#include <cstring>
#include <map>
#include <string>

namespace tilehaus {

// When a person changes a light from the panel, ha.h fires this event before
// sending the command, so a Home Assistant automation can stop whatever would
// override it (a dynamic scene, auto scenes). ESPHome may only fire events
// whose name starts with "esphome.".
inline constexpr char kLightEvent[] = "esphome.tilehaus_light";

// A slider drag sends a command every few frames; the automation only needs
// to hear once that a person stepped in.
inline constexpr uint32_t kLightEventGapMs = 2000;

// What a panel command changes on a light: on, off, toggle, brightness, color
// or color_temp. Null when the target isn't a light. `key` is the command's
// extra data key, or null. Pure, so it is host-tested.
inline const char *light_change(const std::string &service, const std::string &entity,
                                const char *key) {
  if (entity.compare(0, 6, "light.") != 0) return nullptr;
  const size_t dot = service.find('.');
  const std::string action = dot == std::string::npos ? service : service.substr(dot + 1);
  if (action == "turn_off") return "off";
  if (action == "toggle") return "toggle";
  if (key != nullptr) {
    if (std::strcmp(key, "brightness") == 0) return "brightness";
    if (std::strcmp(key, "color_temp_kelvin") == 0) return "color_temp";
    if (std::strcmp(key, "rgb_color") == 0 || std::strcmp(key, "hs_color") == 0 ||
        std::strcmp(key, "xy_color") == 0)
      return "color";
  }
  return "on";
}

// At most one event per light per kLightEventGapMs, leading edge. Unsigned
// arithmetic, so millis() wrapping doesn't mute a light for good.
struct LightEventThrottle {
  bool allow(const std::string &entity, uint32_t now_ms) {
    auto it = last_.find(entity);
    if (it != last_.end() && now_ms - it->second < kLightEventGapMs) return false;
    last_[entity] = now_ms;
    return true;
  }

 private:
  std::map<std::string, uint32_t> last_;
};

}  // namespace tilehaus
