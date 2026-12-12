"use client";

/** Original Kairo spark: 8 uneven tapered petals, one orange. Content-intelligence mark. */
export function KairoSpark({ size = 96, className = "" }: { size?: number; className?: string }) {
  const petals = [0, 45, 90, 135, 180, 225, 270, 315];
  return (
    <svg className={`kairo-spark ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      {petals.map((deg, i) => (
        <g key={deg} transform={`rotate(${deg} 50 50)`}>
          <path className={i === 1 ? "kairo-spark-petal is-orange" : "kairo-spark-petal"}
            style={{ animationDelay: `${i * 0.14}s` }}
            d="M50 50 C46 38 46 22 50 6 C54 22 54 38 50 50 Z" />
        </g>
      ))}
      <circle cx="50" cy="50" r="4" className="kairo-spark-core" />
    </svg>
  );
}

/** Small animated spark inside a processing button, until the run ends. */
export function ProcessingSpark() {
  return <KairoSpark size={16} className="kairo-spark-button" />;
}
