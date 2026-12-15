type CountPoint = { label: string; value: number };

export function CountLineChart({ points, label }: { points: CountPoint[]; label: string }) {
  const width = 620;
  const height = 180;
  const padding = 18;
  const maxValue = Math.max(1, ...points.map((point) => point.value));
  const chartPoints = points.map((point, index) => {
    const x = points.length === 1
      ? width / 2
      : padding + (index / (points.length - 1)) * (width - padding * 2);
    const y = height - padding - (point.value / maxValue) * (height - padding * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  return (
    <svg className="count-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} preserveAspectRatio="none">
      <line x1={padding} y1={height * 0.25} x2={width - padding} y2={height * 0.25} className="chart-grid-line" />
      <line x1={padding} y1={height * 0.5} x2={width - padding} y2={height * 0.5} className="chart-grid-line" />
      <line x1={padding} y1={height * 0.75} x2={width - padding} y2={height * 0.75} className="chart-grid-line" />
      {chartPoints.length > 1 && <polyline className="chart-line chart-line-down" points={chartPoints.join(" ")} />}
      {chartPoints.map((point, index) => {
        const [cx, cy] = point.split(",");
        return <circle key={points[index].label} cx={cx} cy={cy} r={4} className="chart-point-down" />;
      })}
    </svg>
  );
}
