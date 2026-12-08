// A small gauge in the lesson strip: how your sureness has matched your
// results. Each dot is a recent check, sized by how sure you were, lit when
// you were right. Hover for the reliability chart and one honest sentence.
import React, { useEffect, useState } from "react";
import { calibrationLine, onCalibrationChange, readCalibration, summarise } from "../lib/calibration";

export const CalibrationBadge: React.FC = () => {
  const [entries, setEntries] = useState(readCalibration);
  useEffect(() => onCalibrationChange(() => setEntries(readCalibration())), []);
  const s = summarise(entries);
  if (!s) return null;

  return (
    <div className="calib" tabIndex={0} aria-label={`Calibration: ${calibrationLine(s)}`}>
      <span className="calib-k">Sureness</span>
      <span className="calib-dots" aria-hidden="true">
        {s.recent.map((e) => (
          <i
            key={e.at}
            className={e.correct ? "is-right" : "is-wrong"}
            style={{ ["--s" as string]: `${4 + e.confidence * 6}px` }}
          />
        ))}
      </span>
      <div className="calib-pop" role="tooltip">
        <p className="calib-pop-title">
          Said sure {Math.round(s.sure * 100)}% · right {Math.round(s.right * 100)}%
        </p>
        <svg viewBox="0 0 120 84" className="calib-chart" aria-hidden="true">
          <line x1="10" y1="74" x2="110" y2="4" className="calib-ideal" />
          {s.buckets.map((b, i) => (
            <g key={i}>
              <rect
                x={14 + i * 25}
                y={74 - b.right * 70}
                width="17"
                height={Math.max(1, b.right * 70)}
                rx="3"
                className={b.n ? "calib-bar" : "calib-bar is-empty"}
              />
              <text x={22.5 + i * 25} y="83" textAnchor="middle">
                {["guess", "unsure", "fair", "sure"][i]}
              </text>
            </g>
          ))}
        </svg>
        <p className="calib-pop-line">{calibrationLine(s)}</p>
      </div>
    </div>
  );
};
