# Light Change Event Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Whenever a person changes a light from the panel, fire the Home Assistant event `esphome.tilehaus_light` so an automation can stop whatever would override it.

**Architecture:** A pure header (`light_event.h`) maps a service call to a change kind and throttles per light; `ha.h`'s three call helpers ask it before sending, and fire the event first. Firmware only: no deck or configurator change.

**Tech Stack:** C++17 native headers (ESPHome 2026.10 / ESP-IDF), CMake host tests.

**Spec:** `planning/2026-12-05-light-change-event-design.md`

## Global Constraints

- Event name `esphome.tilehaus_light`; fields `entity`, `change`, `panel` (ESPHome name, `esphome::App.get_name()`).
- `change` is one of `on`, `off`, `toggle`, `brightness`, `color`, `color_temp`.
- Only entities whose id starts with `light.`.
- At most one event per light per 2000 ms, leading edge.
- The event is sent before the light command.
- No deck format change, no per-tile setting.
- Compile with the repo's job cap (`compile_process_limit: 8`); host builds at `-j4`.

## Review Focus

- A slider drag (dozens of calls in 2 s) sends one event, and a tap 2 s after the drag sends another.
- `millis()` wrapping past 2^32 does not mute a light forever (unsigned subtraction).
- A non-light call (`switch.`, `cover.`, `number.set_value` from the slider tile on a number entity) fires nothing.
- `homeassistant.toggle` from a Toggle tile on a light counts as `toggle`; on a switch, nothing.
- Two different lights changed together each get their own event (throttle is per entity).

---

### Task 1: Pure mapping and throttle

**Files:**
- Create: `firmware/native/light_event.h`
- Create: `tests/firmware/light_event_test.cpp`
- Modify: `tests/firmware/CMakeLists.txt` (add `light_event` to the `foreach` list)

**Interfaces:**
- Produces:
  - `inline constexpr char kLightEvent[] = "esphome.tilehaus_light";`
  - `inline constexpr uint32_t kLightEventGapMs = 2000;`
  - `const char *light_change(const std::string &service, const std::string &entity, const char *key)` returns the change kind, or `nullptr` when `entity` isn't `light.*`. `key` is the extra data key (`nullptr` when none; `"rgb_color"` for colour).
  - `struct LightEventThrottle { bool allow(const std::string &entity, uint32_t now_ms); };` true when this light hasn't fired within the gap, recording `now_ms` when it returns true.

- [ ] **Step 1: Write the failing test** `tests/firmware/light_event_test.cpp`:

```cpp
assert(std::string(light_change("light.turn_on", "light.a", nullptr)) == "on");
assert(std::string(light_change("light.turn_off", "light.a", nullptr)) == "off");
assert(std::string(light_change("light.toggle", "light.a", nullptr)) == "toggle");
assert(std::string(light_change("homeassistant.toggle", "light.a", nullptr)) == "toggle");
assert(std::string(light_change("light.turn_on", "light.a", "brightness")) == "brightness");
assert(std::string(light_change("light.turn_on", "light.a", "color_temp_kelvin")) == "color_temp");
assert(std::string(light_change("light.turn_on", "light.a", "rgb_color")) == "color");
assert(std::string(light_change("light.turn_on", "light.a", "effect")) == "on");
assert(light_change("homeassistant.toggle", "switch.fan", nullptr) == nullptr);
assert(light_change("number.set_value", "number.vol", "value") == nullptr);
assert(light_change("light.turn_on", "", nullptr) == nullptr);
LightEventThrottle t;
assert(t.allow("light.a", 1000));
assert(!t.allow("light.a", 1500));   // drag: muted
assert(t.allow("light.b", 1500));    // per light
assert(!t.allow("light.a", 2999));
assert(t.allow("light.a", 3000));    // gap elapsed
LightEventThrottle w;                // millis() wraps
assert(w.allow("light.a", 0xFFFFFF00u));
assert(t.allow("light.c", 5) && w.allow("light.a", 0xFFFFFF00u + 2000u));
```

- [ ] **Step 2: Run it to verify it fails**

Run: `uvx cmake -S tests/firmware -B <build> && uvx cmake --build <build> -j4`
Expected: compile error, `light_event.h` not found.

- [ ] **Step 3: Implement `light_event.h`** to the Interfaces above. Pure (no esphome includes), namespace `tilehaus`. `light.turn_off` / `homeassistant.turn_off` → `off`; `*.toggle` → `toggle`; otherwise by key (`brightness`, `color_temp_kelvin` → `color_temp`, `rgb_color` / `hs_color` / `xy_color` → `color`), else `on`. Throttle keeps `std::map<std::string, uint32_t>` and compares `now_ms - last < kLightEventGapMs` in unsigned arithmetic.

- [ ] **Step 4: Run the tests and verify they pass**

Run: `uvx --from cmake ctest --test-dir <build>`
Expected: `100% tests passed`, including `light_event_test`.

- [ ] **Step 5: Commit**

```bash
git add firmware/native/light_event.h tests/firmware/light_event_test.cpp tests/firmware/CMakeLists.txt
git commit -m "feat: light change kind and per-light event throttle"
```

### Task 2: Fire the event from the call helpers, and document it

**Files:**
- Modify: `firmware/native/ha.h` (`ha_call`, `ha_call_kv`, `ha_call_rgb`; include `light_event.h`, `esphome/core/application.h`, `esphome/core/hal.h`)
- Modify: `docs/cards.md` (new `## Light events` section after `## Action events`)
- Add: `planning/2026-12-05-light-change-event-design.md`, this plan

**Interfaces:**
- Consumes: Task 1's `light_change`, `LightEventThrottle`, `kLightEvent`.
- Produces: `inline void ha_note_light(const char *service, const std::string &entity, const char *key)` in `ha.h`, declared before `ha_call` and defined after `ha_fire_event` (or `ha_fire_event` moved above it). It fires `kLightEvent` with `{"entity", entity}, {"change", kind}, {"panel", esphome::App.get_name()}` when `light_change` is non-null and a static `LightEventThrottle` allows it at `esphome::millis()`.

- [ ] **Step 1: Call `ha_note_light(service, entity, nullptr)` first in `ha_call`, `ha_note_light(service, entity, key)` first in `ha_call_kv`, and `ha_note_light("light.turn_on", entity, "rgb_color")` first in `ha_call_rgb`.**

- [ ] **Step 2: Write the docs section**, matching Action events' format: the field table (spec's), the 2 s throttle, that it fires for every light command from the panel, and the override trigger example from the spec's "Home Assistant side".

- [ ] **Step 3: Verify**

Run: `npm run test:web` (unchanged, still passes); host tests as in Task 1; then `nice -n 10 .venv-esphome/bin/esphome compile firmware/tilehaus-office.yaml` (background).
Expected: tests pass; compile exits 0 with a `Flash:` line.

- [ ] **Step 4: Commit**

```bash
git add firmware/native/ha.h docs/cards.md planning/2026-12-05-light-change-event-design.md planning/2026-12-05-light-change-event.md
git commit -m "feat: fire esphome.tilehaus_light when a person changes a light"
```

### Task 3: Flash and confirm on the office panel

- [ ] **Step 1:** OTA the office panel (by IP if mDNS doesn't resolve), after confirming its deck is the office one.
- [ ] **Step 2:** After >60 s, confirm it serves (`deck_cli.js status`).
- [ ] **Step 3:** Ask the user to change a light from the panel, and have the HA-side session confirm an `esphome.tilehaus_light` event arrived with the right `entity`, `change` and `panel`. That is device testing, distinct from the compile.
- [ ] **Step 4:** The lobby is flashed once its IP is known.
