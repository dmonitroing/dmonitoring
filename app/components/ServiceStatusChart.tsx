type Check = {
  id: string;
  status: "UP" | "DOWN" | "UNKNOWN";
  responseTimeMs: number | null;
  checkedAt: string | Date;
};

export function ServiceStatusChart({
  checks,
  large = false,
  label,
}: {
  checks: Check[];
  large?: boolean;
  label: string;
}) {
  const ordered = [...checks].reverse().slice(-24);
  const width = large ? 620 : 220;
  const height = large ? 220 : 54;
  const paddingX = large ? 18 : 2;
  const paddingY = large ? 18 : 3;
  const values = ordered.map((check) => check.responseTimeMs ?? 0);
  const maxValue = Math.max(100, ...values);
  const points = ordered.map((check, index) => {
    const x = ordered.length === 1
      ? width / 2
      : paddingX + (index / (ordered.length - 1)) * (width - paddingX * 2);
    const y = check.status === "DOWN"
      ? height - paddingY
      : paddingY + (1 - Math.min(check.responseTimeMs ?? 0, maxValue) / maxValue) * (height - paddingY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const downIndexes = ordered
    .map((check, index) => ({ check, index }))
    .filter(({ check }) => check.status === "DOWN");
  const upIndexes = ordered
    .map((check, index) => ({ check, index }))
    .filter(({ check }) => check.status !== "DOWN");

  return (
    <svg
      className={large ? "service-line-chart service-line-chart-large" : "service-line-chart"}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={label}
      preserveAspectRatio="none"
    >
      {large && (
        <>
          <line x1={paddingX} y1={height * 0.25} x2={width - paddingX} y2={height * 0.25} className="chart-grid-line" />
          <line x1={paddingX} y1={height * 0.5} x2={width - paddingX} y2={height * 0.5} className="chart-grid-line" />
          <line x1={paddingX} y1={height * 0.75} x2={width - paddingX} y2={height * 0.75} className="chart-grid-line" />
        </>
      )}
      {points.length > 1 && (
        <polyline className="chart-line chart-line-up" points={points.filter((_, index) => ordered[index].status !== "DOWN").join(" ")} />
      )}
      {downIndexes.map(({ check, index }) => {
        const point = points[index].split(",");
        return <circle key={check.id} cx={point[0]} cy={point[1]} r={large ? 5 : 3} className="chart-point-down" />;
      })}
      {upIndexes.map(({ check, index }) => {
        const point = points[index].split(",");
        return <circle key={check.id} cx={point[0]} cy={point[1]} r={large ? 4 : 2} className="chart-point-up" />;
      })}
    </svg>
  );
}
