"use client";

import { useState } from "react";

const monitorTypes = [
  ["HTTP", "HTTP / HTTPS"],
  ["TCP", "TCP port"],
  ["ICMP", "ICMP ping"],
  ["MAIL", "Mail server"],
  ["CUSTOM", "Custom output"],
] as const;

type MonitorType = (typeof monitorTypes)[number][0];

export function MonitorTypeFields({
  initialType,
  initialPort,
  initialCustomExpectedOutput,
}: {
  initialType: MonitorType;
  initialPort: number | null;
  initialCustomExpectedOutput: string | null;
}) {
  const [type, setType] = useState<MonitorType>(initialType);
  const [port, setPort] = useState(String(initialType === "TCP" ? initialPort ?? 443 : 443));
  const [customExpectedOutput, setCustomExpectedOutput] = useState(
    initialType === "CUSTOM" ? initialCustomExpectedOutput ?? "" : "",
  );

  return (
    <>
      <label className="field">
        Check type
        <select
          name="checkType"
          value={type}
          onChange={(event) => setType(event.currentTarget.value as MonitorType)}
        >
          {monitorTypes.map(([value, label]) => (
            <option value={value} key={value}>{label}</option>
          ))}
        </select>
      </label>
      {type === "TCP" && (
        <label className="field">
          TCP port
          <input
            name="port"
            type="number"
            min={1}
            max={65535}
            required
            value={port}
            onChange={(event) => setPort(event.currentTarget.value)}
          />
        </label>
      )}
      {type === "CUSTOM" && (
        <label className="field">
          Expected custom output
          <input
            name="customExpectedOutput"
            maxLength={4096}
            required
            value={customExpectedOutput}
            onChange={(event) => setCustomExpectedOutput(event.currentTarget.value)}
            placeholder='Required only for "Custom output"'
          />
        </label>
      )}
    </>
  );
}
