package main

import "slices"

func normalize(intervals [][2]int) [][2]int {
	slices.SortFunc(intervals, func(left, right [2]int) int {
		return left[0] - right[0]
	})
	count := 0
	for _, interval := range intervals {
		if count == 0 || interval[0] >= intervals[count-1][1] {
			intervals[count] = interval
			count++
		} else if interval[1] > intervals[count-1][1] {
			intervals[count-1][1] = interval[1]
		}
	}
	return intervals[:count]
}
