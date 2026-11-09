#pragma once
#include <cctype>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <string>

namespace tilehaus {

// A tile's visibility condition (DECK v8): the tile shows only while the
// condition entity's state passes. Wire values, frozen.
enum CondOp : uint8_t {
  kCondNone = 0,   // always shown
  kCondIs = 1,     // state is one of the comma-separated values
  kCondIsNot = 2,  // state is none of them
  kCondAbove = 3,  // numeric state > value
  kCondBelow = 4,  // numeric state < value
};
inline constexpr uint8_t kCondOpMax = 4;

namespace cond_detail {

inline std::string trim_lower(const std::string &s, size_t from, size_t to) {
  while (from < to && std::isspace(static_cast<unsigned char>(s[from]))) ++from;
  while (to > from && std::isspace(static_cast<unsigned char>(s[to - 1]))) --to;
  std::string out;
  out.reserve(to - from);
  for (size_t i = from; i < to; ++i)
    out += static_cast<char>(std::tolower(static_cast<unsigned char>(s[i])));
  return out;
}

// True when `state` equals any of the comma-separated `values`, ignoring case
// and surrounding spaces.
inline bool state_in(const std::string &values, const std::string &state) {
  const std::string want = trim_lower(state, 0, state.size());
  size_t start = 0;
  while (start <= values.size()) {
    size_t comma = values.find(',', start);
    if (comma == std::string::npos) comma = values.size();
    if (trim_lower(values, start, comma) == want) return true;
    start = comma + 1;
  }
  return false;
}

// The whole string as a number; false for empty, "unavailable", "12abc".
inline bool parse_number(const std::string &s, float &out) {
  const char *begin = s.c_str();
  char *end = nullptr;
  out = std::strtof(begin, &end);
  if (end == begin || std::isnan(out)) return false;
  while (*end != '\0' && std::isspace(static_cast<unsigned char>(*end))) ++end;
  return *end == '\0';
}

}  // namespace cond_detail

// Whether a tile with this condition shows, given its entity's current state.
// A number comparison against a state that isn't a number (unavailable,
// unknown) fails, so the tile hides. Pure, so it is host-tested.
inline bool condition_met(int op, const std::string &value, const std::string &state) {
  using namespace cond_detail;
  switch (op) {
    case kCondNone: return true;
    case kCondIs: return state_in(value, state);
    case kCondIsNot: return !state_in(value, state);
    case kCondAbove:
    case kCondBelow: {
      float have = 0, limit = 0;
      if (!parse_number(state, have) || !parse_number(value, limit)) return false;
      return op == kCondAbove ? have > limit : have < limit;
    }
    default: return true;  // unknown op: never hide a tile by mistake
  }
}

}  // namespace tilehaus
