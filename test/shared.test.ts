import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addMonths,
  daysUntil,
  formatCountdown,
  isDateString,
  relativeDayLabel,
  upcomingBucket,
} from "../shared/dates.ts";
import { detectPlatform, extractProblemName } from "../shared/problems.ts";
import { daysSoFar, heatmapLayout, streaks } from "../shared/activity.ts";

describe("activity", () => {
  it("counts current and longest streaks", () => {
    const done = new Set(["2030-01-01", "2030-01-02", "2030-01-03", "2030-01-08", "2030-01-09"]);
    assert.deepEqual(streaks(done, "2030-01-09"), { current: 2, longest: 3 });
    // Today not ticked yet: yesterday's run still counts.
    assert.deepEqual(streaks(done, "2030-01-10"), { current: 2, longest: 3 });
    assert.deepEqual(streaks(done, "2030-01-11"), { current: 0, longest: 3 });
    // Across a month boundary.
    assert.equal(streaks(new Set(["2030-01-31", "2030-02-01"]), "2030-02-01").current, 2);
    assert.deepEqual(streaks(new Set(), "2030-01-01"), { current: 0, longest: 0 });
  });

  it("lays a year out in Monday-first week columns", () => {
    const { weeks, months } = heatmapLayout(2026); // Jan 1 2026 is a Thursday
    assert.deepEqual(weeks[0], [null, null, null, "2026-01-01", "2026-01-02", "2026-01-03", "2026-01-04"]);
    assert.equal(weeks.flat().filter(Boolean).length, 365);
    assert.equal(weeks.at(-1)!.filter(Boolean).at(-1), "2026-12-31");
    assert.equal(months.length, 12);
    assert.equal(months[0].week, 0);
    assert.equal(heatmapLayout(2028).weeks.flat().filter(Boolean).length, 366);
  });

  it("counts the days of a month so far", () => {
    assert.equal(daysSoFar(2030, 0, "2030-01-16"), 16);
    assert.equal(daysSoFar(2029, 1, "2030-01-16"), 28);
    assert.equal(daysSoFar(2030, 1, "2030-01-16"), 0);
  });
});

describe("dates", () => {
  it("validates calendar dates", () => {
    assert.equal(isDateString("2030-02-28"), true);
    assert.equal(isDateString("2030-02-30"), false);
    assert.equal(isDateString("2030-2-3"), false);
  });

  it("counts days and labels them", () => {
    assert.equal(daysUntil("2030-01-10", "2030-01-01"), 9);
    assert.equal(relativeDayLabel("2030-01-01", "2030-01-01"), "Today");
    assert.equal(relativeDayLabel("2030-01-02", "2030-01-01"), "Tomorrow");
    assert.equal(relativeDayLabel("2029-12-29", "2030-01-01"), "3 days overdue");
  });

  it("buckets upcoming dates", () => {
    assert.equal(upcomingBucket("2030-01-05", "2030-01-01"), "This week");
    assert.equal(upcomingBucket("2030-01-20", "2030-01-01"), "Next 30 days");
    assert.equal(upcomingBucket("2030-06-01", "2030-01-01"), "Later");
  });

  it("clamps month arithmetic to the end of short months", () => {
    assert.equal(addMonths(1, new Date(2030, 0, 31)), "2030-02-28");
    assert.equal(addMonths(3, new Date(2030, 10, 30)), "2031-02-28");
  });

  it("formats contest countdowns", () => {
    const now = Date.parse("2030-01-01T12:00:00Z");
    assert.equal(formatCountdown("2030-01-01T12:30:00Z", now), "in 30m");
    assert.equal(formatCountdown("2030-01-01T11:00:00Z", now), "Live now");
    assert.equal(formatCountdown("2029-12-31T00:00:00Z", now), "Ended");
  });
});

describe("problem URLs", () => {
  it("extracts names and platforms", () => {
    assert.equal(extractProblemName("https://leetcode.com/problems/longest-common-subsequence/description/"), "Longest Common Subsequence");
    assert.equal(detectPlatform("https://codeforces.com/problemset/problem/1/A"), "codeforces");
    assert.equal(extractProblemName("https://atcoder.jp/contests/abc300/tasks/abc300_d"), "ABC300 D");
    assert.equal(detectPlatform("not a url"), "other");
    assert.equal(extractProblemName("https://codeforces.com/problemset/problem/1872/E"), "1872E");
    assert.equal(extractProblemName("https://codeforces.com/contest/2000/problem/c"), "2000C");
    assert.equal(extractProblemName("https://www.geeksforgeeks.org/problems/rotten-oranges2536/1"), "Rotten Oranges");
    assert.equal(extractProblemName("https://www.geeksforgeeks.org/problems/subset-sum-problem-1611555638/1"), "Subset Sum");
  });
});
