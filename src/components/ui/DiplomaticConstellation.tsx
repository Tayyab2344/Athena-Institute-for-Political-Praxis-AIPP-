"use client";

interface DiplomaticConstellationProps {
  variant?: "light" | "dark";
  className?: string;
}

const HUB_NODES = [
  { cx: 185, cy: 135, label: "GENEVA" },
  { cx: 310, cy: 112, label: "VIENNA" },
  { cx: 112, cy: 205, label: "WASHINGTON" },
  { cx: 405, cy: 220, label: "ISLAMABAD" },
  { cx: 256, cy: 325, label: "MULTILATERAL HUB" },
];

export default function DiplomaticConstellation({
  variant = "light",
  className = "",
}: DiplomaticConstellationProps) {
  const isDark = variant === "dark";
  const ringStroke = isDark ? "rgba(176, 156, 75, 0.24)" : "rgba(13, 44, 73, 0.14)";
  const arcStroke = isDark ? "rgba(176, 156, 75, 0.42)" : "rgba(176, 156, 75, 0.48)";
  const guideStroke = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(13, 44, 73, 0.07)";
  const nodeFill = isDark ? "#B09C4B" : "#0D2C49";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    >
      <svg
        viewBox="0 0 520 520"
        fill="none"
        className="h-full w-full"
      >
        {/* Outer rotating azimuth degree track */}
        <g className="aipp-orbit-slow">
          <circle
            cx="260"
            cy="260"
            r="238"
            stroke={ringStroke}
            strokeWidth="1"
            strokeDasharray="3 10"
          />
          <circle cx="260" cy="22" r="2.5" fill="#B09C4B" opacity="0.7" />
          <circle cx="498" cy="260" r="2.5" fill="#B09C4B" opacity="0.5" />
          <circle cx="260" cy="498" r="2.5" fill="#B09C4B" opacity="0.7" />
        </g>

        {/* Counter-rotating treaty latitude orbit */}
        <g className="aipp-orbit-slow-reverse">
          <circle
            cx="260"
            cy="260"
            r="178"
            stroke={ringStroke}
            strokeWidth="1"
            strokeDasharray="18 8 4 8"
          />
          <ellipse
            cx="260"
            cy="260"
            rx="178"
            ry="74"
            transform="rotate(-22 260 260)"
            stroke={guideStroke}
            strokeWidth="1"
          />
        </g>

        {/* Static architectural meridian crosshairs */}
        <circle cx="260" cy="260" r="116" stroke={guideStroke} strokeWidth="1" />
        <line x1="20" y1="260" x2="500" y2="260" stroke={guideStroke} strokeWidth="1" />
        <line x1="260" y1="20" x2="260" y2="500" stroke={guideStroke} strokeWidth="1" />

        {/* Animated multilateral corridor arcs */}
        <path
          d="M 112 205 Q 200 108 310 112"
          stroke={arcStroke}
          strokeWidth="1.25"
          className="aipp-arc-flow"
        />
        <path
          d="M 185 135 Q 295 160 405 220"
          stroke={arcStroke}
          strokeWidth="1.25"
          className="aipp-arc-flow"
        />
        <path
          d="M 112 205 Q 190 295 256 325"
          stroke={guideStroke}
          strokeWidth="1.15"
        />
        <path
          d="M 256 325 Q 345 290 405 220"
          stroke={arcStroke}
          strokeWidth="1.2"
          className="aipp-arc-flow"
        />

        {/* Diplomatic hub nodes */}
        {HUB_NODES.map((node, index) => (
          <g key={node.label}>
            <circle
              cx={node.cx}
              cy={node.cy}
              r="9"
              fill="#B09C4B"
              opacity="0.22"
              className="aipp-signal-pulse"
              style={{ animationDelay: `${index * 0.55}s` }}
            />
            <circle cx={node.cx} cy={node.cy} r="3.2" fill={nodeFill} />
            <circle cx={node.cx} cy={node.cy} r="1.4" fill="#B09C4B" />
          </g>
        ))}
      </svg>
    </div>
  );
}

