#pragma once
#include <cctype>
#include <cstddef>
#include <cstdint>

namespace tilehaus {

// A POSIX TZ rule ("EST5EDT,M3.2.0,M11.1.0"), parsed. The Clock card's world
// clock stores one per tile; the panel has no zone database.
//
// ESPHome 2026.10 moved its parser to Python (codegen), leaving the device
// only the conversion (epoch_to_local_tm), so the card parses for itself.
// Same fields, values and rules as aioesphomeapi's posix_tz.py, so
// clock_card.h copies the result straight into esphome::time::ParsedTimezone.
// Pure, so it is host-tested.
struct TzRule {
  enum Type : uint8_t { None = 0, MonthWeekDay = 1, JulianNoLeap = 2, DayOfYear = 3 };
  int32_t time_seconds = 0;  // after local midnight; 02:00 when not given
  uint16_t day = 0;          // JulianNoLeap 1..365, DayOfYear 0..365
  Type type = None;
  uint8_t month = 0;         // 1..12
  uint8_t week = 0;          // 1..5, 5 = last
  uint8_t day_of_week = 0;   // 0..6, 0 = Sunday
};

struct PosixTz {
  int32_t std_offset_seconds = 0;  // positive = west of UTC ("EST5" = 18000)
  int32_t dst_offset_seconds = 0;
  TzRule dst_start, dst_end;       // type None = no DST
};

namespace tz_detail {

inline bool is_digit(char c) { return std::isdigit(static_cast<unsigned char>(c)) != 0; }
inline bool is_alpha(char c) { return std::isalpha(static_cast<unsigned char>(c)) != 0; }

// A name: 3+ letters, or anything in <...> ("<+07>").
inline bool skip_name(const char *&p) {
  if (*p == '<') {
    while (*p != '\0' && *p != '>') ++p;
    if (*p != '>') return false;
    ++p;
    return true;
  }
  const char *start = p;
  while (is_alpha(*p)) ++p;
  return p - start >= 3;
}

inline bool parse_uint(const char *&p, int32_t &out) {
  if (!is_digit(*p)) return false;
  out = 0;
  while (is_digit(*p)) {
    if (out > 100000) return false;  // nonsense; also keeps it from overflowing
    out = out * 10 + (*p++ - '0');
  }
  return true;
}

// [+-]hh[:mm[:ss]] in seconds.
inline bool parse_offset(const char *&p, int32_t &out) {
  int32_t sign = 1;
  if (*p == '-') { sign = -1; ++p; }
  else if (*p == '+') ++p;
  int32_t h = 0, m = 0, s = 0;
  if (!parse_uint(p, h)) return false;
  if (*p == ':') {
    ++p;
    if (!parse_uint(p, m)) return false;
    if (*p == ':') {
      ++p;
      if (!parse_uint(p, s)) return false;
    }
  }
  out = sign * (h * 3600 + m * 60 + s);
  return true;
}

// Mm.w.d, Jn or n, then an optional /time.
inline bool parse_rule(const char *&p, TzRule &r) {
  int32_t v = 0;
  if (*p == 'M' || *p == 'm') {
    ++p;
    r.type = TzRule::MonthWeekDay;
    if (!parse_uint(p, v) || v < 1 || v > 12 || *p++ != '.') return false;
    r.month = static_cast<uint8_t>(v);
    if (!parse_uint(p, v) || v < 1 || v > 5 || *p++ != '.') return false;
    r.week = static_cast<uint8_t>(v);
    if (!parse_uint(p, v) || v > 6) return false;
    r.day_of_week = static_cast<uint8_t>(v);
  } else if (*p == 'J' || *p == 'j') {
    ++p;
    r.type = TzRule::JulianNoLeap;
    if (!parse_uint(p, v) || v < 1 || v > 365) return false;
    r.day = static_cast<uint16_t>(v);
  } else if (is_digit(*p)) {
    r.type = TzRule::DayOfYear;
    if (!parse_uint(p, v) || v > 365) return false;
    r.day = static_cast<uint16_t>(v);
  } else {
    return false;
  }
  r.time_seconds = 2 * 3600;
  if (*p == '/') {
    ++p;
    if (!parse_offset(p, r.time_seconds)) return false;
  }
  return true;
}

}  // namespace tz_detail

// Parses `s` into `out`. Returns false (out untouched) for a rule that can't
// be read, so the card falls back to the panel's own time.
inline bool parse_posix_tz(const char *s, PosixTz &out) {
  using namespace tz_detail;
  if (s == nullptr || *s == '\0') return false;
  PosixTz tz;
  const char *p = s;
  if (!skip_name(p)) return false;
  if (!is_digit(*p) && *p != '+' && *p != '-') return false;
  if (!parse_offset(p, tz.std_offset_seconds)) return false;
  if (*p == ',') return false;  // rules with no DST name
  if (!is_alpha(*p) && *p != '<') {
    out = tz;  // no DST (anything trailing is ignored, as in ESPHome)
    return true;
  }
  if (!skip_name(p)) return false;
  if (*p != ',' && (is_digit(*p) || *p == '+' || *p == '-')) {
    if (!parse_offset(p, tz.dst_offset_seconds)) return false;
  } else {
    tz.dst_offset_seconds = tz.std_offset_seconds - 3600;
  }
  if (*p != ',') {
    out = tz;  // a DST name without rules: no DST
    return true;
  }
  ++p;
  if (!parse_rule(p, tz.dst_start)) return false;
  if (*p++ != ',') return false;
  if (!parse_rule(p, tz.dst_end)) return false;
  out = tz;
  return true;
}

}  // namespace tilehaus
