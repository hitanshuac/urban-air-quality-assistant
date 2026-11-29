"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { AirQualitySnapshot } from "@/lib/schemas";

interface SmogForecastChartProps {
  snapshot: AirQualitySnapshot | null;
}

const PM25_SAFE_LIMIT_UGM3 = 60;
const PM10_SAFE_LIMIT_UGM3 = 100;

/**
 * 24-hour IST smog area chart (`PM2.5` / `PM10` toggle) highlighting the lowest
 * rolling 2-hour ventilation window and the CPCB 24h safe limit dashed threshold.
 */
export default function SmogForecastChart({ snapshot }: SmogForecastChartProps) {
  const [metric, setMetric] = useState<"pm25" | "pm10">("pm25");
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!snapshot || snapshot.hourly24h.length === 0) return null;

  const safeLimit = metric === "pm25" ? PM25_SAFE_LIMIT_UGM3 : PM10_SAFE_LIMIT_UGM3;
  const strokeColor = metric === "pm25" ? "#1D4ED8" : "#0F766E";
  const fillColor = metric === "pm25" ? "#DBEAFE" : "#CCFBF1";
  const win = snapshot.bestVentilationWindow;

  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] p-5" aria-label="24-hour smog curve">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-[#0F172A]">24-Hour Smog Forecast (IST)</h2>
          <p className="text-xs font-medium text-[#475569] tabular-nums">
            Morning {snapshot.periodAveragesPm25.morning} · Afternoon {snapshot.periodAveragesPm25.afternoon} · Evening{" "}
            {snapshot.periodAveragesPm25.evening} µg/m³
          </p>
        </div>

        <div className="inline-flex rounded-full border border-[#CBD5E1] bg-[#F8FAFC] p-0.5" role="group" aria-label="Pollutant series">
          {(["pm25", "pm10"] as const).map((key) => {
            const active = metric === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={active}
                onClick={() => setMetric(key)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  active ? "bg-[#1D4ED8] text-[#FFFFFF]" : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                {key === "pm25" ? "PM2.5" : "PM10"}
              </button>
            );
          })}
        </div>
      </div>

      <div className="h-[220px] w-full min-w-0">
        {mounted ? (
          <ResponsiveContainer width="100%" height={220} minWidth={240}>
            <AreaChart data={snapshot.hourly24h} margin={{ top: 10, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
              <ReferenceArea
                x1={win.startHour}
                x2={win.endHour}
                fill="#DCFCE7"
                stroke="#15803D"
                strokeDasharray="3 3"
              />
              <XAxis
                dataKey="hourLabel"
                interval={3}
                tick={{ fontSize: 11, fill: "#475569" }}
                axisLine={{ stroke: "#CBD5E1" }}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: "#475569" }}
                axisLine={false}
                tickLine={false}
                unit=""
              />
              <Tooltip
                wrapperStyle={{ zIndex: 20 }}
                contentStyle={{
                  backgroundColor: "#FFFFFF",
                  border: "1px solid #CBD5E1",
                  borderRadius: "10px",
                  fontSize: "12px",
                  color: "#0F172A",
                  boxShadow: "0 2px 0 0 #E2E8F0",
                }}
                formatter={(value) => [`${Number(value)} µg/m³`, metric === "pm25" ? "PM2.5" : "PM10"]}
                labelFormatter={(label) => `${String(label)} IST`}
              />
              <ReferenceLine
                y={safeLimit}
                stroke="#B91C1C"
                strokeDasharray="4 4"
                label={{ value: `CPCB ${safeLimit}`, position: "insideTopRight", fill: "#991B1B", fontSize: 10 }}
              />
              <Area
                type="monotone"
                dataKey={metric}
                stroke={strokeColor}
                strokeWidth={2.5}
                fill={fillColor}
                fillOpacity={0.7}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full w-full rounded-xl bg-[#F1F5F9]" />
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#475569]">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm border border-[#15803D] bg-[#DCFCE7]" aria-hidden="true" />
          Green band: Best 2-hr window (<span className="tabular-nums">{win.startHour}–{win.endHour}</span>)
        </span>
        <span className="tabular-nums">Red dashed line: CPCB 24h safe limit ({safeLimit} µg/m³)</span>
      </div>
    </section>
  );
}

