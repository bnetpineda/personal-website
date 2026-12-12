"use client";

import { useEffect, useState } from "react";

const clock = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Manila",
});

export function LocalTime() {
  const [time, setTime] = useState("UTC+8");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      setTime(clock.format(Date.now()));
      timer = setTimeout(update, 60_000 - Date.now() % 60_000);
    }
    update();
    return () => clearTimeout(timer);
  }, []);
  return <span className="tabular-nums">{time}</span>;
}
