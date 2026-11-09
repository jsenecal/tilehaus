#include <cassert>

#include "posix_tz_parse.h"

using namespace tilehaus;

int main() {
  PosixTz tz;

  // No DST.
  assert(parse_posix_tz("UTC0", tz));
  assert(tz.std_offset_seconds == 0 && tz.dst_start.type == TzRule::None);
  assert(parse_posix_tz("HST10", tz) && tz.std_offset_seconds == 36000);
  assert(parse_posix_tz("<+07>-7", tz) && tz.std_offset_seconds == -25200);
  assert(parse_posix_tz("IST-5:30", tz) && tz.std_offset_seconds == -19800);
  assert(parse_posix_tz("<+0545>-5:45", tz) && tz.std_offset_seconds == -20700);

  // US Eastern: DST an hour ahead by default, 02:00 transitions.
  assert(parse_posix_tz("EST5EDT,M3.2.0,M11.1.0", tz));
  assert(tz.std_offset_seconds == 18000 && tz.dst_offset_seconds == 14400);
  assert(tz.dst_start.type == TzRule::MonthWeekDay);
  assert(tz.dst_start.month == 3 && tz.dst_start.week == 2 && tz.dst_start.day_of_week == 0);
  assert(tz.dst_start.time_seconds == 7200);
  assert(tz.dst_end.month == 11 && tz.dst_end.week == 1);

  // Europe: explicit transition times.
  assert(parse_posix_tz("CET-1CEST,M3.5.0,M10.5.0/3", tz));
  assert(tz.std_offset_seconds == -3600 && tz.dst_offset_seconds == -7200);
  assert(tz.dst_start.week == 5 && tz.dst_end.time_seconds == 10800);

  // Explicit DST offset; J and plain day rules; negative transition time.
  assert(parse_posix_tz("<+1030>-10:30<+11>-11,M10.1.0,M4.1.0", tz));
  assert(tz.std_offset_seconds == -37800 && tz.dst_offset_seconds == -39600);
  assert(parse_posix_tz("EST5EDT,J60,J300", tz) && tz.dst_start.type == TzRule::JulianNoLeap && tz.dst_start.day == 60);
  assert(parse_posix_tz("EST5EDT,60,300", tz) && tz.dst_end.type == TzRule::DayOfYear && tz.dst_end.day == 300);
  assert(parse_posix_tz("<-01>1<+00>,M3.5.0/0,M10.5.0/1", tz) && tz.dst_offset_seconds == 0);
  assert(parse_posix_tz("<-02>2<-01>,M3.5.0/-1,M10.5.0/0", tz) && tz.dst_start.time_seconds == -3600);

  // DST name without rules: no DST.
  assert(parse_posix_tz("EST5EDT", tz) && tz.dst_start.type == TzRule::None);

  // Rejected, and `out` left alone.
  PosixTz kept;
  kept.std_offset_seconds = 123;
  assert(!parse_posix_tz("", kept));
  assert(!parse_posix_tz(nullptr, kept));
  assert(!parse_posix_tz("ES5", kept));                       // name too short
  assert(!parse_posix_tz("EST", kept));                       // no offset
  assert(!parse_posix_tz("EST5,M3.2.0,M11.1.0", kept));       // rules, no DST name
  assert(!parse_posix_tz("EST5EDT,M13.2.0,M11.1.0", kept));   // month 13
  assert(!parse_posix_tz("EST5EDT,M3.6.0,M11.1.0", kept));    // week 6
  assert(!parse_posix_tz("EST5EDT,M3.2.7,M11.1.0", kept));    // weekday 7
  assert(!parse_posix_tz("EST5EDT,M3.2.0", kept));            // one rule
  assert(!parse_posix_tz("<+07-7", kept));                    // unterminated <
  assert(!parse_posix_tz("EST5EDT,J0,J300", kept));           // J is 1..365
  assert(kept.std_offset_seconds == 123);
  return 0;
}
