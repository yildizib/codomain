/** Fictional sample-site artwork for the landing page (from Tanitim.dc.html). */
export type ArtStage = "draft" | "preview" | "live";

export type ArtText = {
  label: string;
  name: string;
  projects: string;
  studio: string;
  contact: string;
  headlineA: string;
  headlineB: string;
  since: string;
};

const font = "Instrument Sans Variable, Instrument Sans, Arial, sans-serif";

function Line({
  x,
  y,
  size,
  weight,
  fill = "#1D1B18",
  children,
}: {
  x: number;
  y: number;
  size: number;
  weight: number;
  fill?: string;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={size}
      fontWeight={weight}
      fill={fill}
      fontFamily={font}
      letterSpacing="-.4"
    >
      {children}
    </text>
  );
}

export function SiteArt({ stage, text }: { stage: ArtStage; text: ArtText }) {
  const draft = stage === "draft";
  const live = stage === "live";
  const navY = draft ? 23 : 21;
  return (
    <div className="aspect-[16/10] overflow-hidden rounded-[14px] border border-line bg-[#F1EFEA]">
      <svg
        viewBox="0 0 320 200"
        preserveAspectRatio="xMidYMin slice"
        role="img"
        aria-label={text.label}
        className="block h-full w-full"
      >
        <rect width="320" height="200" fill="#F1EFEA" />
        <Line x={16} y={draft ? 25 : 21} size={draft ? 16 : 9} weight={600}>
          atlas
        </Line>
        <Line x={206} y={navY} size={8} weight={500}>
          {text.projects}
        </Line>
        <Line x={243} y={navY} size={8} weight={500}>
          {text.studio}
        </Line>
        <Line x={274} y={navY} size={8} weight={500}>
          {text.contact}
        </Line>
        {live ? (
          <>
            <Line x={16} y={62} size={17} weight={600}>
              {text.name}
            </Line>
            <Line x={16} y={78} size={8} weight={400} fill="#5B564D">
              {text.since}
            </Line>
            <path d="M150 200V99L222 44V200z" fill="#B9B2A4" />
            <path d="M222 200V44L310 122V200z" fill="#8C8474" />
            <path d="M16 104h92M16 118h92M16 132h92" stroke="#CFC9BC" />
          </>
        ) : (
          <>
            <Line x={16} y={draft ? 64 : 62} size={25} weight={600}>
              {text.headlineA}
            </Line>
            <Line x={16} y={draft ? 91 : 89} size={25} weight={600}>
              {text.headlineB}
            </Line>
            {draft ? (
              <>
                <path d="M16 200V143L57 112V200z" fill="#C98B5E" />
                <path d="M57 200V112L108 156V200z" fill="#9C6238" />
                <path d="M114 200V138L155 104V200z" fill="#8FA3AB" />
                <path d="M155 200V104L206 152V200z" fill="#5F7680" />
                <rect x="212" y="104" width="92" height="96" fill="#1D1B18" />
                <Line x={222} y={124} size={11} weight={600} fill="#F1EFEA">
                  {text.contact}
                </Line>
                <path d="M222 140h72M222 156h72" stroke="#8C8474" />
                <rect
                  x="222"
                  y="170"
                  width="40"
                  height="14"
                  rx="2"
                  fill="#C98B5E"
                />
              </>
            ) : (
              <g>
                <path d="M16 200V147L57 118V200z" fill="#C98B5E" />
                <path d="M57 200V118L108 159V200z" fill="#9C6238" />
                <path d="M114 200V140L155 108V200z" fill="#8FA3AB" />
                <path d="M155 200V108L206 154V200z" fill="#5F7680" />
                <path d="M212 200V151L253 124V200z" fill="#B9B2A4" />
                <path d="M253 200V124L304 162V200z" fill="#8C8474" />
              </g>
            )}
          </>
        )}
      </svg>
    </div>
  );
}
