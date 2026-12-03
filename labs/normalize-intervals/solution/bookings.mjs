export function normalize(intervals) {
  intervals.sort((left, right) => left[0] - right[0]);
  let count = 0;
  for (const interval of intervals) {
    const last = intervals[count - 1];
    if (count === 0 || interval[0] >= last[1]) {
      intervals[count++] = interval;
    } else if (interval[1] > last[1]) {
      last[1] = interval[1];
    }
  }
  intervals.length = count;
  return intervals;
}
