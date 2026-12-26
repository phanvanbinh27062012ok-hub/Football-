import type { TeamData } from '../game/types';

interface TeamCrestProps {
  team: TeamData;
  size?: number;
}

export function TeamCrest({ team, size = 36 }: TeamCrestProps) {
  const clipId = `crest-${team.id}-${size}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 44"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <clipPath id={clipId}>
          <path d="M20 2 L36 7 V22 C36 32 28 38.5 20 42 C12 38.5 4 32 4 22 V7 Z" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="40" height="44" fill={team.primaryColor} />
        {team.badgeStyle === 'stripes' && (
          <>
            <rect x="8" y="0" width="6" height="44" fill={team.secondaryColor} />
            <rect x="20" y="0" width="6" height="44" fill={team.secondaryColor} />
            <rect x="32" y="0" width="6" height="44" fill={team.secondaryColor} />
          </>
        )}
        {team.badgeStyle === 'split' && (
          <rect x="20" y="0" width="20" height="44" fill={team.secondaryColor} />
        )}
        {team.badgeStyle === 'sash' && (
          <polygon points="0,36 34,0 40,6 6,42" fill={team.secondaryColor} />
        )}
        <rect x="0" y="0" width="40" height="10" fill="rgba(0,0,0,0.22)" />
      </g>
      <path
        d="M20 2 L36 7 V22 C36 32 28 38.5 20 42 C12 38.5 4 32 4 22 V7 Z"
        stroke={team.accentColor === '#0f172a' || team.accentColor === '#1e293b' ? '#cbd5e1' : team.accentColor}
        strokeWidth="2.2"
      />
      <text
        x="20"
        y="26"
        textAnchor="middle"
        fontSize="10.5"
        fontWeight="800"
        fill="#f8fafc"
        stroke="#070d16"
        strokeWidth="3"
        paintOrder="stroke fill"
      >
        {team.shortName}
      </text>
    </svg>
  );
}
