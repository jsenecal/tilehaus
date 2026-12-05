# Light change event — design

## Why

A room can run a dynamic scene from an automation, re-applying its colours
every minute. When someone changes a light from the panel, the scene's next
tick paints over it. An automation meant to hand the room back to a person
typically watches for scenes or scripts started by hand, never a light
command, so the panel is invisible to it.

The user wants a panel change to hold until they change it again or turn the
light off.

## Goal

Whenever a person changes a light from the panel, the panel tells Home
Assistant, so an automation can stop whatever would override it.

## Non-goals

- Deciding what an override does. That stays in the user's automations
  (stop the dynamic scene, turn off auto scenes, mark Adaptive Lighting
  manual, or nothing).
- Adaptive Lighting support. AL can't see commands sent to a Zigbee group
  light either, but that is a separate change, not needed now.
- Lights changed by anything other than the panel (a wall knob, HA
  dashboards).

## Anti-goals

- No per-tile setting and no deck format change: it works on every panel and
  every light tile as soon as the firmware is in.
- A slider drag must not flood HA with events (the automations run in
  `queued` mode, max 5).

## Approaches

- **A. Fire an event (picked).** The panel fires `esphome.tilehaus_light`
  with the light and what changed. The user's automation triggers on it. One
  generic panel feature; policy stays in HA; same pattern as the Action tile's
  `esphome.tilehaus_action`.
- **B. Per-tile "also run" script.** Each light tile names a script to run
  after a person changes it. Precise, but configured tile by tile, and the
  panel calls user scripts directly.
- **C. HA only.** The override automation watches the lights' state and guesses
  which changes were a person. The panel, a knob and bulb reports all arrive
  with no user or parent context, so telling them from the scene loop is
  fragile.

## Design

**The event.** `esphome.tilehaus_light`, with:

| Field | Value |
|---|---|
| `entity` | The light, e.g. `light.living_room` |
| `change` | `on`, `off`, `toggle`, `brightness`, `color` or `color_temp` |
| `panel` | The panel's ESPHome name, e.g. `tilehaus-office` |

HA's ESPHome integration also adds the device's `device_id`.

**When it fires.** Every panel command to an entity in the `light` domain: the
light tiles, the light popup (power, brightness, colour, colour temperature,
per-light levels), a Toggle tile bound to a light, and WLED's power button.
Detected in one place, in `ha.h`'s call helpers (`ha_call`, `ha_call_kv`,
`ha_call_rgb`), by the target entity starting with `light.`, so a future light
control is covered without remembering to add it. `change` comes from the
service and data key (`light.turn_off` → `off`, `color_temp_kelvin` →
`color_temp`, and so on).

**Order.** The event goes out before the light command on the same API
connection, so an automation that stops a scene can act before the command
lands.

**Throttle.** At most one event per light every 2 s (leading edge). A slider
drag sends many commands; the automation needs to hear once that a person
stepped in. A tap after a quiet 2 s fires again.

**Docs.** A "Light events" section in `docs/cards.md` beside Action events,
with an example override trigger.

## Home Assistant side (the user's, not part of this build)

The room's manual-override automation gets a trigger:

```yaml
- trigger: event
  event_type: esphome.tilehaus_light
  event_data:
    panel: tilehaus-office
  id: manual_panel
```

and its manual branch handles `manual_panel` like a scene started by hand: it
turns off the room's auto-scenes helper and stops the running dynamic scene.

## Left to the builder

- Where the throttle state lives (a small map in `ha.h` is fine) and its
  clock (`millis()` / `lv_tick_get()`).
- A pure, host-tested helper for "service + data key → change" and for the
  throttle decision.
- Firmware only, so the configurator doesn't change and no deck needs
  re-saving. Both panels need flashing.
