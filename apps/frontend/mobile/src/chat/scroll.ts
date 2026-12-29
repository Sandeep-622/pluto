type ScrollMetrics = {
  contentOffset: { y: number };
  layoutMeasurement: { height: number };
  contentSize: { height: number };
};

// A reader within this many points of the end keeps following new text. Scrolling further up stops the follow.
export function isNearBottom(metrics: ScrollMetrics, threshold = 80): boolean {
  return metrics.contentSize.height - metrics.contentOffset.y - metrics.layoutMeasurement.height <= threshold;
}
