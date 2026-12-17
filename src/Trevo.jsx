// Trevo de 4 folhas: quatro folhas em forma de coração giradas em X, com um cabinho.
const FOLHA = 'M0,-1.5 C-2,-4 -7,-7 -7,-12 A3.5,3.5 0 0 1 0,-13 A3.5,3.5 0 0 1 7,-12 C7,-7 2,-4 0,-1.5 Z';

export default function Trevo() {
  return (
    <span className="brand-ball" aria-hidden="true">
      <svg viewBox="-18 -18 36 36" width="24" height="24">
        <g fill="currentColor" transform="scale(0.85)">
          <path d="M0,0 Q1,10 7,17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          {[45, 135, 225, 315].map((a) => (
            <path key={a} d={FOLHA} transform={`rotate(${a})`} />
          ))}
        </g>
      </svg>
    </span>
  );
}
