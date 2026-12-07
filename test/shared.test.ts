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
