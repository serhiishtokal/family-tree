export function TreeMark({ large = false }: { large?: boolean }) {
  return (
    <span className={large ? 'tree-symbol' : 'mark'} aria-hidden="true">
      <svg viewBox="0 0 84 78" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        <path d="M42 67V37M42 53Q22 51 18 35M42 45Q61 44 66 29M42 65Q37 70 27 70M42 65Q47 70 57 70" />
        <path
          d="M42 37Q22 21 42 5Q62 21 42 37ZM28 43Q5 45 5 21Q27 19 28 43ZM56 37Q79 39 79 15Q57 13 56 37Z"
          fill="var(--card-focus)"
        />
      </svg>
    </span>
  );
}
