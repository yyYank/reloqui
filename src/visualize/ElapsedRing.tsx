const radius = 15;
const circumference = 2 * Math.PI * radius;

// 打ち切りに向けて埋まる輪。同じことを横の文字でも伝えるので、読み上げには出さない
export function ElapsedRing({ ratio }: { ratio: number }) {
  return (
    <svg className="elapsed-ring" viewBox="0 0 36 36" aria-hidden="true">
      <circle className="track" cx="18" cy="18" r={radius} />
      <circle
        className="arc"
        cx="18"
        cy="18"
        r={radius}
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - ratio)}
      />
      <g className="orbit">
        <circle cx="18" cy="3" r="2.6" />
      </g>
    </svg>
  );
}
