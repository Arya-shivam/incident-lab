def normalize(intervals):
    intervals.sort(key=lambda pair: pair[0])
    count = 0
    for interval in intervals:
        if count == 0 or interval[0] >= intervals[count - 1][1]:
            intervals[count] = interval
            count += 1
        elif interval[1] > intervals[count - 1][1]:
            intervals[count - 1][1] = interval[1]
    del intervals[count:]
    return intervals
