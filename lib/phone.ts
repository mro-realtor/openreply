export { sign, verify } from "./webhook-signature";
import { findPhoneNumbersInText } from "libphonenumber-js/max";
import { isInstagramWindowOpen } from "@/lib/sequences/rules";

export function phone(text: string) {
  for (const { number } of findPhoneNumbersInText(text, "US")) {
    if (
      number.country === "US" &&
      number.isValid() &&
      !/^\d{3}555/.test(number.nationalNumber)
    )
      return number.number;
  }
  return null;
}

export function step(state: string, text: string, at?: number) {
  if (state !== "waiting" && state !== "retry") return null;
  const number = phone(text);
  const open = isInstagramWindowOpen(at, Date.now());
  if (number)
    return {
      state: "captured",
      phone: number,
      handoff: true,
      send: open ? "confirm" : null,
    };
  const ask = open && state === "waiting";
  return {
    state: ask ? "retry" : "stopped",
    phone: null,
    handoff: false,
    send: ask ? "ask" : null,
  };
}

export function csvCell(value: unknown) {
  const s = String(value ?? "");
  return (
    '"' +
    (/^(?:[\t\r\n]|\s*[=+@\-＝＋＠－])/.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
